// WAJIB sama dengan teman-rara/src/lib/kategori.ts — kedua aplikasi menulis tenant_complain yang sama.
// Dipakai server maupun klien. Jangan tambahkan impor server-only di sini.

// Persis sama dengan CHECK(category) di tabel tenant_complain.
export const KATEGORI = [
  'Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya'
] as const;
type Kategori = (typeof KATEGORI)[number];

export const LABEL_KATEGORI: Record<Kategori, string> = {
  Internet: 'Internet',
  Listrik: 'Listrik',
  Air: 'Air',
  AC: 'AC',
  kebersihan: 'Kebersihan',
  Keamanan: 'Keamanan',
  Fasilitas: 'Fasilitas',
  Pelayanan: 'Pelayanan',
  Lainnya: 'Lainnya'
};

export const KELOMPOK = ['Fasilitas Umum', 'Fasilitas Kamar'] as const;
export type Kelompok = (typeof KELOMPOK)[number];

export const SUBKATEGORI: Record<Kelompok, readonly string[]> = {
  'Fasilitas Umum': ['Listrik', 'Air', 'Keamanan', 'Kebersihan', 'Pelayanan', 'Lainnya'],
  'Fasilitas Kamar': ['Listrik', 'Internet', 'AC', 'Furniture Kamar', 'Lainnya']
};

export function keCategory(subkategori: string): Kategori | null {
  if (!KELOMPOK.some((k) => SUBKATEGORI[k].includes(subkategori))) return null;
  if (subkategori === 'Furniture Kamar') return 'Fasilitas';
  if (subkategori === 'Kebersihan') return 'kebersihan';
  return subkategori as Kategori;
}

export function teksKategori(r: {
  kelompok?: string | null;
  subkategori?: string | null;
  kategori_lainnya?: string | null;
  category: string;
}): string {
  if (!r.subkategori) return LABEL_KATEGORI[r.category as Kategori] ?? r.category;
  const sub =
    r.subkategori === 'Lainnya' && r.kategori_lainnya ? `Lainnya: ${r.kategori_lainnya}` : r.subkategori;
  return [r.kelompok, sub].filter(Boolean).join(' · ');
}

/** Label laporan: `kategori` untuk statistik (tanpa isian bebas Lainnya), `kategoriLengkap` untuk lampiran. */
export function kategoriLaporan(r: Record<string, unknown>): { kategori: string; kategoriLengkap: string } {
  const k = r as unknown as Parameters<typeof teksKategori>[0];
  return { kategori: teksKategori({ ...k, kategori_lainnya: null }), kategoriLengkap: teksKategori(k) };
}

const isKomplain = (jenis: string) => /komplain|complain/i.test(jenis);

/** Nama field form untuk cabang yang aktif (lihat modul 'feedback' di registry). */
function fieldCabang(kelompok: string | null) {
  if (kelompok === 'Fasilitas Kamar') return { sub: 'subKamar', lainnya: 'lainnyaKamar' };
  if (kelompok === 'Fasilitas Umum') return { sub: 'subUmum', lainnya: 'lainnyaUmum' };
  return { sub: 'kategoriTerkait', lainnya: 'lainnyaMasukan' };
}

export function susunKategori(
  values: Record<string, unknown>,
  jenis: string
): { category: string; kelompok: string | null; subkategori: string; kategori_lainnya: string | null } {
  const isi = (nama: string) => String(values[nama] ?? '').trim();

  let kelompok: Kelompok | null = null;
  if (isKomplain(jenis)) {
    kelompok = KELOMPOK.find((k) => k === isi('kelompok')) ?? null;
    if (!kelompok) throw new Error('Kelompok fasilitas wajib dipilih.');
  }

  const f = fieldCabang(kelompok);
  const pilihan = isi(f.sub);
  const category = kelompok
    ? SUBKATEGORI[kelompok].includes(pilihan) ? keCategory(pilihan) : null
    : KATEGORI.find((k) => k === pilihan) ?? null;
  if (!category) throw new Error('Pilih kategori yang sesuai.');
  const subkategori = kelompok ? pilihan : LABEL_KATEGORI[category];

  let kategori_lainnya: string | null = null;
  if (subkategori === 'Lainnya') {
    kategori_lainnya = isi(f.lainnya);
    if (kategori_lainnya.length < 3 || kategori_lainnya.length > 100) {
      throw new Error('Sebutkan kategori lainnya (3-100 karakter).');
    }
  }
  return { category, kelompok, subkategori, kategori_lainnya };
}

/** Kebalikan susunKategori. Baris lama tanpa subkategori → kosong, admin memilih ulang. */
export function isianKategori(
  r: Record<string, unknown>,
  jenis: string
): Record<string, string> {
  if (!r.subkategori) return {};
  const kelompok = isKomplain(jenis) ? String(r.kelompok ?? '') : null;
  const f = fieldCabang(kelompok);
  const out: Record<string, string> = {
    [f.sub]: String((kelompok === null ? r.category : r.subkategori) ?? ''),
    [f.lainnya]: String(r.kategori_lainnya ?? '')
  };
  if (kelompok !== null) out.kelompok = kelompok;
  return out;
}
