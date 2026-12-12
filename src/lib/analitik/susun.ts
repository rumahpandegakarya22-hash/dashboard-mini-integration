/* Baris mentah database -> spesifikasi grafik analitik. Dipakai dashboard Owner dan PDF Owner Review,
   jadi angka keduanya berasal dari fungsi yang sama. Murni, tanpa database. */

import { selisihMenit } from '../core/validate';
import { parseDate } from '../dashboard/format';
import { bulatkan, distribusi, pareto, teksAngka, type Distribusi } from './statistik';

export interface Bulan {
  kode: string;
  dari: string;
  sampai: string;
  label: string;
}

export interface Mentah {
  jumlahKamar: number;
  hunian: { kamar: string; mulai: string; selesai: string | null }[];
  komplain: { kategori: string; tipe: string; status: string; lapor: string; respons: string | null }[];
  cm: Tiket[];
  pm: Tiket[];
  /** Beban per akun per bulan (debit - kredit), tanpa Beban Diskon. */
  beban: { bulan: string; kode: number; nama: string; nilai: number }[];
  inspeksi: string[];
  wo: { tanggal: string; tujuan: string; status: string }[];
  aktif: { lahir: string; masuk: string }[];
}

export interface Tiket {
  kategori: string;
  biaya: number;
  /** Tanggal acuan tiket: kerusakan (korektif) atau lapor/jadwal (preventif). */
  tanggal: string;
  laporPada: string | null;
  ditindakPada: string | null;
  selesai: string | null;
  status: string;
}

export interface Seri {
  nama: string;
  nilai: (number | null)[];
}

export type Satuan = 'angka' | 'rupiah' | 'persen';

export interface SpekGrafik {
  id: string;
  judul: string;
  kategori: string[];
  /** Lebih dari satu seri = batang bertumpuk. */
  batang: Seri[];
  garis: Seri[];
  /** Histogram: batang menempel tanpa celah. */
  rapat?: boolean;
  /** Pareto: sumbu kiri 0..maksY, sumbu kanan 0..100 % pada skala yang sama, garis bantu 80 %. */
  paretoPersen?: boolean;
  /** Batas atas sumbu kiri bila tetap. */
  maksY?: number;
  sumbuX: string;
  sumbuY: string;
  satuan: Satuan;
  statistik?: Distribusi;
  tabel: { kolom: string[]; baris: string[][] };
  catatan?: string;
  kosong: boolean;
}

const BULAN3 = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dua = (n: number) => String(n).padStart(2, '0');
const KODE_GAJI = 5104;
const KODE_BUNGA = 5107;
const HARI_PER_BULAN = 30.4375;

/** `n` bulan berurutan yang berakhir di `akhirKode` (YYYY-MM). */
export function daftarBulan(akhirKode: string, n: number): Bulan[] {
  const [y, m] = akhirKode.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    const th = d.getUTCFullYear();
    const bl = d.getUTCMonth() + 1;
    const akhir = new Date(Date.UTC(th, bl, 0)).getUTCDate();
    const kode = `${th}-${dua(bl)}`;
    return { kode, dari: `${kode}-01`, sampai: `${kode}-${dua(akhir)}`, label: `${BULAN3[bl - 1]} ${String(th).slice(2)}` };
  });
}

export function rupiahPendek(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${teksAngka(v / 1e9)} M`;
  if (a >= 1e6) return `${teksAngka(v / 1e6)} jt`;
  if (a >= 1e3) return `${teksAngka(v / 1e3)} rb`;
  return teksAngka(v);
}

export function teksNilai(v: number | null, satuan: Satuan): string {
  if (v == null) return '–';
  return satuan === 'rupiah' ? rupiahPendek(v) : satuan === 'persen' ? `${teksAngka(v)}%` : teksAngka(v);
}

const hariKe = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 86_400_000;
const jumlah = (xs: (number | null)[]) => xs.reduce<number>((s, v) => s + (v ?? 0), 0);
const adaNilai = (seri: Seri[]) => seri.some((s) => s.nilai.some((v) => v != null && v !== 0));
const kapital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : 'Lainnya');
const selesaiTiket = (t: { status: string }) => /selesai|complete/i.test(t.status);

/** Tabel dengan satu baris per kategori dan satu kolom per seri. */
function tabelSeri(kepala: string, kategori: string[], seri: Seri[], satuan: Satuan, total = false) {
  return {
    kolom: [kepala, ...seri.map((s) => s.nama), ...(total ? ['Total'] : [])],
    baris: kategori.map((k, i) => [
      k,
      ...seri.map((s) => teksNilai(s.nilai[i], satuan)),
      ...(total ? [teksNilai(jumlah(seri.map((s) => s.nilai[i])), satuan)] : []),
    ]),
  };
}

function grafikPareto(id: string, judul: string, sumbuX: string, namaNilai: string, satuan: Satuan, entri: Map<string, number>): SpekGrafik {
  const p = pareto(entri);
  const total = p.at(-1)?.kumulatif ?? 0;
  return {
    id, judul, sumbuX, sumbuY: namaNilai, satuan,
    kategori: p.map((x) => x.label),
    batang: [{ nama: namaNilai, nilai: p.map((x) => x.nilai) }],
    garis: [{ nama: 'Kumulatif %', nilai: p.map((x) => x.kumulatif) }],
    paretoPersen: true,
    maksY: total || 1,
    tabel: {
      kolom: [sumbuX, namaNilai, 'Persen', 'Kumulatif %'],
      baris: p.map((x) => [x.label, teksNilai(x.nilai, satuan), `${teksAngka(x.persen)}%`, `${teksAngka(x.persenKumulatif)}%`]),
    },
    kosong: !p.length,
  };
}

function grafikHistogram(id: string, judul: string, sumbuX: string, sumbuY: string, data: number[], bulat: boolean, catatan?: string): SpekGrafik {
  const d = distribusi(data, bulat);
  let kum = 0;
  return {
    id, judul, sumbuX, sumbuY, satuan: 'angka', rapat: true,
    kategori: d?.kelas.map((k) => k.label) ?? [],
    batang: [{ nama: 'Frekuensi', nilai: d?.kelas.map((k) => k.f) ?? [] }],
    garis: [],
    statistik: d ?? undefined,
    tabel: {
      kolom: ['Kelas', 'Frekuensi', 'Relatif', 'Kumulatif'],
      baris: d?.kelas.map((k) => {
        kum += k.f;
        return [k.label, String(k.f), `${teksAngka(bulatkan((k.f / d.n) * 100, 1))}%`, `${teksAngka(bulatkan((kum / d.n) * 100, 1))}%`];
      }) ?? [],
    },
    catatan,
    kosong: !d,
  };
}

export function susunAnalitik(m: Mentah, bulan: Bulan[], hariIni: string): SpekGrafik[] {
  const awal = bulan[0].dari;
  const ujung = bulan[bulan.length - 1].sampai;
  const akhir = hariIni < ujung ? hariIni : ujung;
  const dalam = (t: string | null | undefined) => !!t && t.slice(0, 10) >= awal && t.slice(0, 10) <= akhir;
  const labels = bulan.map((b) => b.label);
  const perBulan = <T>(xs: T[], tanggal: (x: T) => string | null, nilai: (x: T) => number = () => 1): number[] =>
    bulan.map((b) => xs.filter((x) => dalam(tanggal(x)) && tanggal(x)!.slice(0, 7) === b.kode).reduce((s, x) => s + nilai(x), 0));

  /* ---- okupansi ---- */
  const pertama = m.hunian.map((h) => h.mulai.slice(0, 10)).filter(Boolean).sort()[0];
  const okupansi: Seri = {
    nama: 'Okupansi',
    nilai: bulan.map((b) => {
      const t = b.sampai < akhir ? b.sampai : akhir;
      if (!pertama || !m.jumlahKamar || b.dari > akhir || t < pertama) return null;
      const terisi = new Set(
        m.hunian.filter((h) => h.mulai.slice(0, 10) <= t && (!h.selesai || h.selesai.slice(0, 10) > t)).map((h) => h.kamar),
      ).size;
      return bulatkan((terisi / m.jumlahKamar) * 100, 1);
    }),
  };

  /* ---- Pareto ---- */
  const hitung = <T>(xs: T[], kunci: (x: T) => string, nilai: (x: T) => number) => {
    const peta = new Map<string, number>();
    for (const x of xs) peta.set(kunci(x), (peta.get(kunci(x)) ?? 0) + nilai(x));
    return peta;
  };
  const komplain = m.komplain.filter((k) => (!k.tipe || k.tipe === 'Komplain') && k.status !== 'Dibatalkan' && dalam(k.lapor));
  const cm = m.cm.filter((t) => dalam(t.tanggal));
  const pm = m.pm.filter((t) => dalam(t.tanggal));

  /* ---- beban ---- */
  const beban = m.beban.filter((b) => bulan.some((x) => x.kode === b.bulan));
  const akunUrut = [...hitung(beban, (b) => b.nama, (b) => b.nilai)].sort((a, b) => b[1] - a[1]).map(([nama]) => nama);
  const utama = akunUrut.slice(0, 5);
  const seriBeban: Seri[] = [...utama, ...(akunUrut.length > 5 ? ['Lainnya'] : [])].map((nama) => ({
    nama,
    nilai: bulan.map((b) =>
      beban
        .filter((x) => x.bulan === b.kode && (nama === 'Lainnya' ? !utama.includes(x.nama) : x.nama === nama))
        .reduce((s, x) => s + x.nilai, 0),
    ),
  }));

  /* ---- histogram ---- */
  const lamaTinggal = m.hunian
    .filter((h) => h.mulai.slice(0, 10) <= akhir && (!h.selesai || h.selesai.slice(0, 10) >= awal))
    .map((h) => {
      const selesai = h.selesai && h.selesai.slice(0, 10) < akhir ? h.selesai : akhir;
      return Math.floor((hariKe(selesai) - hariKe(h.mulai)) / HARI_PER_BULAN);
    })
    .filter((v) => Number.isFinite(v) && v >= 0);

  const jamRespons = (xs: { dari: string | null; sampai: string | null }[]) => {
    const jam = xs
      .map((x) => selisihMenit(x.dari?.slice(0, 16), x.sampai?.slice(0, 16)))
      .filter((v): v is number => v != null)
      .map((v) => v / 60);
    return { jam, catatan: xs.length > jam.length ? `${xs.length - jam.length} dari ${xs.length} data tidak punya waktu lapor dan waktu respons yang lengkap, tidak dihitung.` : undefined };
  };
  const respCm = jamRespons(cm.map((t) => ({ dari: t.laporPada, sampai: t.ditindakPada })));
  const respAduan = jamRespons(komplain.map((k) => ({ dari: k.lapor, sampai: k.respons })));

  const penghuni = m.aktif.filter((a) => {
    const masuk = parseDate(a.masuk);
    return !masuk || iso(masuk) <= akhir;
  });
  const usia = (acuan: (a: { lahir: string; masuk: string }) => Date | null) => {
    const nilai = penghuni
      .map((a) => umur(parseDate(a.lahir), acuan(a)))
      .filter((v): v is number => v != null && v >= 10 && v <= 80);
    const lewat = penghuni.length - nilai.length;
    return {
      nilai,
      catatan: `Hanya penghuni yang masih aktif (data penghuni keluar tidak menyimpan tanggal lahir).${lewat ? ` ${lewat} penghuni dilewati karena tanggalnya kosong atau tidak wajar.` : ''}`,
    };
  };
  const usiaKini = usia(() => parseDate(akhir));
  const usiaMasuk = usia((a) => parseDate(a.masuk));

  /* ---- produktivitas (Kuliah Manajemen Jilid 2 Bab 5.2) ---- */
  const tiketSelesai = (xs: Tiket[]) => perBulan(xs.filter(selesaiTiket), (t) => t.selesai);
  const output: Seri[] = [
    { nama: 'Perbaikan', nilai: tiketSelesai(m.cm) },
    { nama: 'Perawatan', nilai: tiketSelesai(m.pm) },
    { nama: 'Inspeksi', nilai: perBulan(m.inspeksi, (t) => t) },
    { nama: 'Work order', nilai: perBulan(m.wo.filter((w) => w.tujuan !== 'Admin' && w.tujuan !== 'Finance' && selesaiTiket(w)), (w) => w.tanggal) },
  ];
  const totalOutput = bulan.map((_, i) => jumlah(output.map((s) => s.nilai[i])));
  const biaya = (saring: (kode: number) => boolean) =>
    bulan.map((b) => beban.filter((x) => x.bulan === b.kode && saring(x.kode)).reduce((s, x) => s + x.nilai, 0));
  const rasio = (input: number[]) =>
    input.map((v, i) => (v > 0 && totalOutput[i] > 0 ? bulatkan(totalOutput[i] / (v / 1e6)) : null));
  const biayaTk = biaya((k) => k === KODE_GAJI);
  const biayaSemua = biaya((k) => k !== KODE_BUNGA);
  const prodTk: Seri = { nama: 'Tenaga kerja', nilai: rasio(biayaTk) };
  const prodMulti: Seri = { nama: 'Multifaktor', nilai: rasio(biayaSemua) };
  const tumbuh = (s: Seri, i: number) => {
    const kini = s.nilai[i];
    const lalu = i > 0 ? s.nilai[i - 1] : null;
    if (kini == null || !lalu) return '–';
    const p = bulatkan(((kini - lalu) / lalu) * 100, 1);
    return `${p > 0 ? '+' : ''}${teksAngka(p)}%`;
  };

  return [
    {
      id: 'okupansi', judul: 'Tren Okupansi', kategori: labels, batang: [], garis: [okupansi], maksY: 100,
      sumbuX: 'Bulan', sumbuY: 'Okupansi (%)', satuan: 'persen',
      tabel: tabelSeri('Bulan', labels, [okupansi], 'persen'),
      kosong: okupansi.nilai.every((v) => v == null),
    },
    grafikPareto('pareto-komplain', 'Pareto Jenis Komplain', 'Jenis komplain', 'Jumlah komplain', 'angka', hitung(komplain, (k) => kapital(k.kategori), () => 1)),
    grafikPareto('pareto-perbaikan', 'Pareto Biaya Perbaikan', 'Kategori', 'Biaya (Rp)', 'rupiah', hitung(cm, (t) => t.kategori || 'Lainnya', (t) => t.biaya)),
    grafikPareto('pareto-perawatan', 'Pareto Biaya Perawatan', 'Kategori', 'Biaya (Rp)', 'rupiah', hitung(pm, (t) => t.kategori || 'Lainnya', (t) => t.biaya)),
    {
      id: 'beban', judul: 'Struktur Beban Bulanan', kategori: labels, batang: seriBeban, garis: [],
      sumbuX: 'Bulan', sumbuY: 'Beban (Rp)', satuan: 'rupiah',
      tabel: tabelSeri('Bulan', labels, seriBeban, 'rupiah', true),
      kosong: !adaNilai(seriBeban),
    },
    grafikHistogram('hist-lama-tinggal', 'Histogram Lama Tinggal', 'Lama tinggal (bulan)', 'Frekuensi (penghuni)', lamaTinggal, true,
      'Termasuk penghuni yang masih tinggal; lama tinggal mereka dihitung sampai akhir rentang.'),
    grafikHistogram('hist-respons-perbaikan', 'Histogram Waktu Respons Perbaikan', 'Waktu respons (jam)', 'Frekuensi (tiket)', respCm.jam, false, respCm.catatan),
    grafikHistogram('hist-respons-pengaduan', 'Histogram Waktu Respons Pengaduan', 'Waktu respons (jam)', 'Frekuensi (pengaduan)', respAduan.jam, false, respAduan.catatan),
    grafikHistogram('hist-usia', 'Histogram Usia Penghuni', 'Usia (tahun)', 'Frekuensi (penghuni)', usiaKini.nilai, true, usiaKini.catatan),
    grafikHistogram('hist-usia-masuk', 'Histogram Usia Saat Mulai Tinggal', 'Usia saat masuk (tahun)', 'Frekuensi (penghuni)', usiaMasuk.nilai, true, usiaMasuk.catatan),
    {
      id: 'output', judul: 'Output Operasional Selesai', kategori: labels, batang: output, garis: [],
      sumbuX: 'Bulan', sumbuY: 'Pekerjaan selesai', satuan: 'angka',
      tabel: tabelSeri('Bulan', labels, output, 'angka', true),
      kosong: !adaNilai(output),
    },
    {
      id: 'produktivitas', judul: 'Produktivitas Operasional', kategori: labels, batang: [], garis: [prodTk, prodMulti],
      sumbuX: 'Bulan', sumbuY: 'Pekerjaan per Rp1 juta', satuan: 'angka',
      tabel: {
        kolom: ['Bulan', 'Output', 'Beban gaji', 'Tenaga kerja', 'Pertumbuhan', 'Beban total', 'Multifaktor', 'Pertumbuhan'],
        baris: labels.map((l, i) => [
          l, String(totalOutput[i]),
          rupiahPendek(biayaTk[i]), teksNilai(prodTk.nilai[i], 'angka'), tumbuh(prodTk, i),
          rupiahPendek(biayaSemua[i]), teksNilai(prodMulti.nilai[i], 'angka'), tumbuh(prodMulti, i),
        ]),
      },
      catatan: 'Pekerjaan per Rp1 juta input. Tenaga kerja = beban gaji; multifaktor = seluruh beban tanpa diskon dan bunga. Setiap pekerjaan dihitung 1, besar maupun kecil. Jam kerja staf belum dicatat.',
      kosong: !adaNilai([prodTk, prodMulti]),
    },
  ];
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
}

function umur(lahir: Date | null, pada: Date | null): number | null {
  if (!lahir || !pada) return null;
  const belumUlangTahun = pada.getMonth() < lahir.getMonth() || (pada.getMonth() === lahir.getMonth() && pada.getDate() < lahir.getDate());
  return pada.getFullYear() - lahir.getFullYear() - (belumUlangTahun ? 1 : 0);
}

/** Ringkasan histogram satu baris: n, mean, median, min, maks, lebar kelas. */
export function teksStatistik(d: Distribusi): string {
  return `n = ${d.n} · mean ${teksAngka(d.mean)} · median ${teksAngka(d.median)} · min ${teksAngka(d.min)} · maks ${teksAngka(d.max)} · ${d.kelas.length} kelas, lebar ${teksAngka(d.lebar)}`;
}
