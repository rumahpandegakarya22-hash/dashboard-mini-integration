/* Mesin poin pelanggaran. Murni: poin aktif selalu dihitung ulang dari catatan, tidak ada saldo tersimpan.
   Angka aturan (hangus, hari bersih, pengurangan) disalin ke tiap catatan, jadi mengubah aturan tidak mengubah riwayat. */

export interface Catatan {
  id: number;
  tanggal: string;
  kode: string;
  poin: number;
  /** Salinan aturan eskalasi saat dicatat. Tambahannya sendiri tidak disimpan, tetapi dihitung ulang. */
  jendelaEskalasiHari: number;
  poinEskalasi: number;
  masaHangusHari: number;
  hariBersih: number;
  poinTurun: number;
  status: 'dicatat' | 'berlaku' | 'dibatalkan';
  void: boolean;
}

export interface Tingkat {
  ambang: number;
  nama: string;
  denda: number;
  akhiriSewa: boolean;
}

export interface RencanaSanksi {
  jenis: 'tangga' | 'langsung' | 'satuan';
  /** 0 untuk jenis 'satuan'. */
  ambang: number;
  nama: string;
  denda: number;
}

const HARI = 86_400_000;
const ms = (tanggal: string) => Date.parse(`${tanggal}T00:00:00Z`);
const iso = (v: number) => new Date(v).toISOString().slice(0, 10);
const tambahHari = (tanggal: string, n: number) => iso(ms(tanggal) + n * HARI);
const selisihHari = (dari: string, sampai: string) => Math.round((ms(sampai) - ms(dari)) / HARI);
const urut = (a: { tanggal: string; id: number }, b: { tanggal: string; id: number }) => a.tanggal.localeCompare(b.tanggal) || a.id - b.id;
const sah = (c: Catatan) => c.status === 'berlaku' && !c.void;

export function catatanDihitung(c: Catatan[], pada: string, berlakuSejak: string | null): Catatan[] {
  return c.filter((x) => sah(x) && x.tanggal <= pada && (!berlakuSejak || x.tanggal >= berlakuSejak)).sort(urut);
}

/**
 * Tambahan poin untuk `x` bila kode yang sama sudah diberi poin dalam jendelanya sebelum `x`. Dihitung dari
 * `dihitung` (hasil `catatanDihitung`), jadi urutan admin memproses catatan tidak berpengaruh dan void ikut membatalkannya.
 */
export function eskalasiUntuk(dihitung: Catatan[], x: Catatan): number {
  if (x.poin <= 0) return 0;
  const mengulang = dihitung.some(
    (y) => y.kode === x.kode && y.poin > 0 && urut(y, x) < 0 && selisihHari(y.tanggal, x.tanggal) <= x.jendelaEskalasiHari,
  );
  return mengulang ? x.poinEskalasi : 0;
}

export function poinAktif(c: Catatan[], pada: string, berlakuSejak: string | null) {
  let aktif: { id: number; sisa: number; hangusPada: string }[] = [];
  let terakhir: Catatan | null = null;
  const buangHangus = (tanggal: string) => {
    aktif = aktif.filter((a) => a.sisa > 0 && tanggal < a.hangusPada);
  };
  /** Satu pengurangan untuk tiap `hariBersih` hari penuh sejak pelanggaran terakhir, sampai `tujuan`. */
  const turunkan = (tujuan: string) => {
    if (!terakhir || terakhir.hariBersih <= 0) return;
    for (let k = 1; aktif.length; k++) {
      const langkah = tambahHari(terakhir.tanggal, k * terakhir.hariBersih);
      if (langkah > tujuan) return;
      buangHangus(langkah);
      let sisaTurun = terakhir.poinTurun;
      for (const a of aktif) {
        const ambil = Math.min(a.sisa, Math.max(0, sisaTurun));
        a.sisa -= ambil;
        sisaTurun -= ambil;
      }
      aktif = aktif.filter((a) => a.sisa > 0);
    }
  };

  const dihitung = catatanDihitung(c, pada, berlakuSejak);
  for (const x of dihitung) {
    turunkan(x.tanggal);
    buangHangus(x.tanggal);
    // Daftar tetap berurutan menurut umur karena catatan diproses dari yang tertua.
    aktif.push({ id: x.id, sisa: x.poin + eskalasiUntuk(dihitung, x), hangusPada: tambahHari(x.tanggal, x.masaHangusHari + 1) });
    terakhir = x;
  }
  turunkan(pada);
  buangHangus(pada);
  return { total: aktif.reduce((s, a) => s + a.sisa, 0), rincian: aktif };
}

export function sanksiBaru(x: {
  sebelum: number;
  sesudah: number;
  tangga: Tingkat[];
  suratLangsung: number | null;
  dendaSatuan: number;
  jumlahSatuan: number;
  namaPelanggaran: string;
}): RencanaSanksi[] {
  const hasil: RencanaSanksi[] = [];
  const dilewati = x.tangga.filter((t) => t.ambang > x.sebelum && t.ambang <= x.sesudah).sort((a, b) => b.ambang - a.ambang);
  // Hanya satu surat (tingkat tertinggi), tetapi semua denda tingkat yang dilewati tetap ditagih.
  dilewati.forEach((t, i) => {
    if (i === 0) hasil.push({ jenis: 'tangga', ambang: t.ambang, nama: t.nama, denda: t.denda });
    else if (t.denda > 0) hasil.push({ jenis: 'tangga', ambang: t.ambang, nama: `Denda tingkat ${t.ambang}`, denda: t.denda });
  });
  const surat = x.tangga.find((t) => t.ambang === x.suratLangsung);
  // hasil[0] satu-satunya baris tangga yang berupa surat; baris sesudahnya hanya denda.
  if (surat && !(dilewati[0] && hasil[0].ambang === surat.ambang)) hasil.push({ jenis: 'langsung', ambang: surat.ambang, nama: surat.nama, denda: 0 });
  const satuan = x.dendaSatuan * x.jumlahSatuan;
  if (satuan > 0) hasil.push({ jenis: 'satuan', ambang: 0, nama: x.namaPelanggaran, denda: satuan });
  return hasil;
}

/** Hanya usulan; keputusan mengakhiri sewa tetap di owner. `catatan` sudah disaring `catatanDihitung`. */
export function usulAkhiriSewa(x: { catatan: Catatan[]; batasUlang: Record<string, number | null>; total: number; tangga: Tingkat[] }): boolean {
  const jumlah = new Map<string, number>();
  for (const c of x.catatan) if (sah(c)) jumlah.set(c.kode, (jumlah.get(c.kode) ?? 0) + 1);
  if ([...jumlah].some(([kode, n]) => !!x.batasUlang[kode] && n >= x.batasUlang[kode]!)) return true;
  const akhir = x.tangga.filter((t) => t.akhiriSewa).map((t) => t.ambang);
  return akhir.length > 0 && x.total >= Math.min(...akhir);
}
