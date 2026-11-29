/* Management by exception: hanya yang melewati batas yang ditampilkan. Dipakai Overview owner dan Owner Review.
   Murni, tanpa database. Batas dibaca dari Target KPI (kunci mbe_*). */

import type { TargetMap } from '../dashboard/targets';

export interface MentahMbe {
  komplain: { judul: string; tipe: string; status: string; lapor: string; respons: string | null; selesai: string | null }[];
  cm: TiketMbe[];
  pm: TiketMbe[];
  /** `bulan` = lama sewa yang ditagih invoice tersebut. */
  invoice: { id: string; akhir: string; bayar: string | null; bulan: number }[];
  hunian: { id: string; nama: string; kamar: string; mulai: string; selesai: string | null }[];
  pelanggaran: { id: string; tanggal: string }[];
  kecelakaan: { tanggal: string; lokasi: string }[];
  /** Kalimat siap tampil untuk KPI yang belum tercapai; null = gagal dihitung. */
  kpiBelum: string[] | null;
  kpiLabel: string;
}

export interface TiketMbe {
  id: string;
  item: string;
  status: string;
  /** Tanggal lapor (korektif) atau jadwal (preventif). */
  tanggal: string;
  laporPada: string | null;
  ditindakPada: string | null;
  selesai: string | null;
}

export interface Pengecualian {
  id: string;
  judul: string;
  batas: string;
  status: 'lewat' | 'aman' | 'tak-dinilai';
  jumlah: number;
  rincian: string[];
  catatan?: string;
  href?: string;
}

const JAM = 3_600_000;
const HARI = 86_400_000;
const MAKS_RINCIAN = 5;

/**
 * Waktu teks -> epoch. Tanpa zona dibaca memakai `zona`. Hanya tanggal = akhir hari itu,
 * supaya laporan tanpa jam tidak dianggap lebih tua dari yang sebenarnya.
 */
function waktu(s: string | null | undefined, zona: 'Z' | '+07:00'): number | null {
  const t = String(s ?? '').trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    const v = Date.parse(`${t}T23:59:59+07:00`);
    return Number.isNaN(v) ? null : v;
  }
  const iso = t.replace(' ', 'T');
  const v = Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(iso) ? iso : `${iso}${zona}`);
  return Number.isNaN(v) ? null : v;
}

const hariWib = (ms: number) => new Date(ms + 7 * JAM).toISOString().slice(0, 10);
const selisihHari = (dari: string, sampai: string) => Math.round((Date.parse(sampai.slice(0, 10)) - Date.parse(dari.slice(0, 10))) / HARI);
const batal = (s: string) => /batal|cancel/i.test(s);
const tutup = (s: string) => /selesai|complete/i.test(s);

export function susunPengecualian(m: MentahMbe, T: TargetMap, acuan: Date): Pengecualian[] {
  const kini = acuan.getTime();
  const hariIni = hariWib(kini);
  const sudah = (tanggal: string | null) => !!tanggal && tanggal.slice(0, 10) <= hariIni;

  const buat = (
    p: Omit<Pengecualian, 'status' | 'jumlah' | 'rincian'>,
    temuan: string[],
    opsi: { batasJumlah?: number; takDinilai?: boolean } = {},
  ): Pengecualian => {
    const lewat = temuan.length > (opsi.batasJumlah ?? 0);
    return {
      ...p,
      status: opsi.takDinilai ? 'tak-dinilai' : lewat ? 'lewat' : 'aman',
      jumlah: temuan.length,
      rincian: temuan.length > MAKS_RINCIAN ? [...temuan.slice(0, MAKS_RINCIAN), `dan ${temuan.length - MAKS_RINCIAN} lainnya`] : temuan,
    };
  };

  /* ---- kecelakaan kerja ---- */
  const kecelakaan = m.kecelakaan
    .filter((k) => sudah(k.tanggal) && selisihHari(k.tanggal, hariIni) < 31)
    .map((k) => `${k.tanggal.slice(0, 10)} · ${k.lokasi}`);

  /* ---- pengaduan belum ditanggapi (reported_at dari database memakai UTC) ---- */
  const pengaduan = m.komplain
    .filter((k) => (!k.tipe || k.tipe === 'Komplain') && !batal(k.status))
    .flatMap((k) => {
      const lapor = waktu(k.lapor, 'Z');
      if (lapor == null || lapor > kini) return [];
      const respons = waktu(k.respons, 'Z');
      if (respons != null && respons <= kini) return [];
      // Ditutup tanpa tanggapan tertulis tetap dianggap sudah ditangani.
      if (tutup(k.status) && (!k.selesai || sudah(k.selesai))) return [];
      const jam = (kini - lapor) / JAM;
      return jam > T.mbe_pengaduan_jam ? [{ jam, teks: `${k.judul} · ${Math.floor(jam / 24)} hari ${Math.floor(jam % 24)} jam` }] : [];
    })
    .sort((a, b) => b.jam - a.jam)
    .map((x) => x.teks);

  /* ---- tiket ---- */
  const masihTerbuka = (t: TiketMbe) => !batal(t.status) && (t.selesai ? !sudah(t.selesai) : !tutup(t.status)) && sudah(t.tanggal);

  const belumDitindak = m.cm.filter(masihTerbuka).flatMap((t) => {
    const ditindak = waktu(t.ditindakPada, '+07:00');
    if (ditindak != null && ditindak <= kini) return [];
    if (ditindak == null && /proses|progress/i.test(t.status)) return [];
    const lapor = waktu(t.laporPada || t.tanggal, '+07:00');
    if (lapor == null) return [];
    const jam = (kini - lapor) / JAM;
    return jam > T.mbe_tiket_tindak_jam ? [`${t.id} · ${t.item} · ${Math.floor(jam)} jam`] : [];
  });

  const lewatHari = (xs: TiketMbe[], batasHari: number) =>
    xs
      .filter(masihTerbuka)
      .map((t) => ({ t, umur: selisihHari(t.tanggal, hariIni) }))
      .filter((x) => x.umur > batasHari)
      .sort((a, b) => b.umur - a.umur)
      .map((x) => `${x.t.id} · ${x.t.item} · ${x.umur} hari`);

  /* ---- sewa: akhir masa sewa terakhir tiap penghuni yang aktif pada waktu acuan ---- */
  const aktif = m.hunian.filter((h) => sudah(h.mulai) && (!h.selesai || h.selesai.slice(0, 10) > hariIni));
  const sewaTerakhir = new Map<string, { akhir: string; bulan: number }>();
  for (const i of m.invoice) {
    if (i.bayar && !sudah(i.bayar)) continue;
    const akhir = i.akhir.slice(0, 10);
    const lama = sewaTerakhir.get(i.id);
    // Dua invoice berakhir di hari yang sama: ambil masa sewa yang paling panjang.
    if (akhir && (!lama || akhir > lama.akhir || (akhir === lama.akhir && i.bulan > lama.bulan))) sewaTerakhir.set(i.id, { akhir, bulan: i.bulan });
  }
  const berinvoice = aktif
    .filter((h) => sewaTerakhir.has(h.id))
    .map((h) => ({ ...h, sisa: selisihHari(hariIni, sewaTerakhir.get(h.id)!.akhir), bulan: sewaTerakhir.get(h.id)!.bulan }));
  const tanpaInvoice = aktif.length - berinvoice.length;
  const catatanSewa = tanpaInvoice ? `${tanpaInvoice} penghuni aktif tanpa invoice tidak ikut dinilai.` : undefined;
  const tunggakan = berinvoice
    .filter((h) => -h.sisa > T.mbe_tunggakan_hari)
    .sort((a, b) => a.sisa - b.sisa)
    .map((h) => `${h.nama} (kamar ${h.kamar}) · telat ${-h.sisa} hari`);
  // Sewa bulanan selalu "akan berakhir", jadi tidak memberi sinyal apa pun; mereka tetap masuk aturan tunggakan.
  const bulanan = berinvoice.filter((h) => h.bulan <= 1).length;
  const catatanKontrak = [bulanan ? `${bulanan} penyewa bulanan tidak dihitung.` : '', catatanSewa ?? ''].filter(Boolean).join(' ') || undefined;
  const berakhir = berinvoice
    .filter((h) => h.bulan > 1 && h.sisa >= 0 && h.sisa <= T.mbe_kontrak_hari)
    .sort((a, b) => a.sisa - b.sisa)
    .map((h) => `${h.nama} (kamar ${h.kamar}) · ${h.sisa} hari lagi`);

  /* ---- pelanggaran berulang ---- */
  const perPenghuni = new Map<string, number>();
  for (const p of m.pelanggaran) {
    if (sudah(p.tanggal) && selisihHari(p.tanggal, hariIni) < T.mbe_pelanggaran_hari) perPenghuni.set(p.id, (perPenghuni.get(p.id) ?? 0) + 1);
  }
  const berulang = [...perPenghuni]
    .filter(([, n]) => n >= T.mbe_pelanggaran_kali)
    .sort((a, b) => b[1] - a[1])
    .map(([id, n]) => {
      const h = m.hunian.find((x) => x.id === id);
      return `${h ? `${h.nama} (kamar ${h.kamar})` : id}: ${n} kali`;
    });

  return [
    buat({ id: 'kecelakaan', judul: 'Kecelakaan kerja', batas: `lebih dari ${T.mbe_kecelakaan_max} kejadian dalam 31 hari` }, kecelakaan, { batasJumlah: T.mbe_kecelakaan_max }),
    buat({ id: 'pengaduan', judul: 'Pengaduan belum ditanggapi', batas: `lebih dari ${T.mbe_pengaduan_jam} jam`, href: '/ops/m/feedback' }, pengaduan),
    buat({ id: 'tiket-tindak', judul: 'Tiket perbaikan belum ditindak', batas: `lebih dari ${T.mbe_tiket_tindak_jam} jam`, href: '/dashboard/tiket' }, belumDitindak),
    buat({ id: 'sla', judul: 'Tiket perbaikan melewati SLA', batas: `belum selesai lebih dari ${T.sla_hari} hari`, href: '/dashboard/tiket' }, lewatHari(m.cm, T.sla_hari)),
    buat({ id: 'tunggakan', judul: 'Tunggakan sewa', batas: `telat lebih dari ${T.mbe_tunggakan_hari} hari`, catatan: catatanSewa, href: '/dashboard/pembayaran' }, tunggakan, { takDinilai: !berinvoice.length }),
    buat({ id: 'preventif', judul: 'Perawatan preventif terlambat', batas: `lewat jadwal lebih dari ${T.mbe_preventif_hari} hari`, catatan: m.pm.length ? undefined : 'Belum ada jadwal perawatan yang tercatat.', href: '/dashboard/tiket' },
      lewatHari(m.pm, T.mbe_preventif_hari), { takDinilai: !m.pm.length }),
    buat({ id: 'kontrak', judul: 'Sewa berakhir tanpa perpanjangan', batas: `lebih dari ${T.mbe_kontrak_kamar} kamar sewa lebih dari 1 bulan berakhir dalam ${T.mbe_kontrak_hari} hari`, catatan: catatanKontrak, href: '/dashboard/penghuni' },
      berakhir, { batasJumlah: T.mbe_kontrak_kamar, takDinilai: !berinvoice.length }),
    buat({ id: 'pelanggaran', judul: 'Pelanggaran berulang', batas: `${T.mbe_pelanggaran_kali} kali atau lebih dalam ${T.mbe_pelanggaran_hari} hari` }, berulang),
    buat({ id: 'kpi', judul: `KPI di luar target (${m.kpiLabel})`, batas: 'tidak memenuhi Target KPI', href: '/dashboard/target', catatan: m.kpiBelum ? 'KPI tanpa data tidak dinilai.' : 'KPI gagal dihitung.' },
      m.kpiBelum ?? [], { takDinilai: !m.kpiBelum }),
  ];
}
