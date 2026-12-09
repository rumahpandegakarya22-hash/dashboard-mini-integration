import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KELOMPOK, SUBKATEGORI, isianKategori, keCategory, susunKategori, teksKategori } from './kategori-pengaduan';
import { MODULES } from './modules/registry';
import { resetTersembunyi, terlihat } from './modules/show-if';

const CHECK_CATEGORY = ['Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya'];

test('semua subkategori terpetakan ke category yang lolos CHECK', () => {
  for (const k of KELOMPOK) {
    for (const s of SUBKATEGORI[k]) assert.ok(CHECK_CATEGORY.includes(keCategory(s)!), s);
  }
  assert.equal(keCategory('Furniture Kamar'), 'Fasilitas');
  assert.equal(keCategory('Kebersihan'), 'kebersihan');
  assert.equal(keCategory('Parkir'), null);
});

test('Komplain Furniture Kamar masuk category Fasilitas', () => {
  assert.deepEqual(susunKategori({ kelompok: 'Fasilitas Kamar', subKamar: 'Furniture Kamar' }, 'Komplain'), {
    category: 'Fasilitas', kelompok: 'Fasilitas Kamar', subkategori: 'Furniture Kamar', kategori_lainnya: null
  });
});

test('pasangan kelompok dan subkategori tidak sah ditolak', () => {
  assert.throws(() => susunKategori({ kelompok: 'Fasilitas Umum', subUmum: 'AC' }, 'Komplain'), /kategori/i);
  assert.throws(() => susunKategori({ subKamar: 'AC' }, 'Komplain'), /kelompok/i);
  assert.throws(() => susunKategori({ kategoriTerkait: 'Parkir' }, 'Saran'), /kategori/i);
});

test('Lainnya wajib diisi 3 sampai 100 karakter', () => {
  const dasar = { kelompok: 'Fasilitas Kamar', subKamar: 'Lainnya' };
  assert.throws(() => susunKategori(dasar, 'Komplain'), /3/);
  assert.throws(() => susunKategori({ ...dasar, lainnyaKamar: ' ab ' }, 'Komplain'), /3/);
  assert.throws(() => susunKategori({ ...dasar, lainnyaKamar: 'a'.repeat(101) }, 'Komplain'), /100/);
  assert.equal(susunKategori({ ...dasar, lainnyaKamar: ' Pintu ' }, 'Komplain').kategori_lainnya, 'Pintu');
  assert.equal(susunKategori({ kategoriTerkait: 'Lainnya', lainnyaMasukan: 'Parkir' }, 'Kritik').kategori_lainnya, 'Parkir');
});

test('sisa isian cabang lain diabaikan', () => {
  assert.deepEqual(
    susunKategori(
      { kelompok: 'Fasilitas Umum', subKamar: 'AC', subUmum: 'Air', lainnyaKamar: 'sisa', kategoriTerkait: 'Internet' },
      'Komplain'
    ),
    { category: 'Air', kelompok: 'Fasilitas Umum', subkategori: 'Air', kategori_lainnya: null }
  );
});

test('Saran tidak punya kelompok, subkategori = label category', () => {
  assert.deepEqual(
    susunKategori({ kategoriTerkait: 'kebersihan', kelompok: 'Fasilitas Kamar', subKamar: 'AC', lainnyaMasukan: 'sisa' }, 'Saran'),
    { category: 'kebersihan', kelompok: null, subkategori: 'Kebersihan', kategori_lainnya: null }
  );
});

test('teksKategori', () => {
  assert.equal(
    teksKategori({ category: 'Lainnya', kelompok: 'Fasilitas Kamar', subkategori: 'Lainnya', kategori_lainnya: 'Pintu' }),
    'Fasilitas Kamar · Lainnya: Pintu'
  );
  assert.equal(teksKategori({ category: 'kebersihan', kelompok: null, subkategori: 'Kebersihan' }), 'Kebersihan');
  assert.equal(teksKategori({ category: 'kebersihan', subkategori: null }), 'Kebersihan');
});

test('isianKategori mengisi ulang form; baris lama dikosongkan', () => {
  const row = { category: 'Lainnya', kelompok: 'Fasilitas Umum', subkategori: 'Lainnya', kategori_lainnya: 'Parkir' };
  assert.deepEqual(susunKategori(isianKategori(row, 'Komplain'), 'Komplain'), row);
  const saran = { category: 'kebersihan', kelompok: null, subkategori: 'Kebersihan', kategori_lainnya: null };
  assert.deepEqual(susunKategori(isianKategori(saran, 'Saran'), 'Saran'), saran);
  assert.deepEqual(isianKategori({ category: 'AC', kelompok: null, subkategori: null, kategori_lainnya: null }, 'Komplain'), {});
});

const fields = MODULES.find((m) => m.id === 'feedback')!.fields!;
const tampil = (v: Record<string, string>) =>
  fields.filter((f) => f.showIf && terlihat(f, v)).map((f) => f.name);

test('form feedback: cabang kategori sesuai jenis', () => {
  assert.deepEqual(tampil({ kategoriFeedback: 'Komplain' }), ['kelompok']);
  assert.deepEqual(tampil({ kategoriFeedback: 'Saran' }), ['kategoriTerkait']);
  assert.deepEqual(tampil({ kategoriFeedback: 'Komplain', kelompok: 'Fasilitas Kamar', subKamar: 'Lainnya' }),
    ['kelompok', 'subKamar', 'lainnyaKamar']);
});

test('ganti jenis atau kelompok mereset seluruh turunan', () => {
  const awal = { kategoriFeedback: 'Komplain', kelompok: 'Fasilitas Kamar', subKamar: 'Lainnya', lainnyaKamar: 'Pintu' };

  const jadiSaran = resetTersembunyi(fields, { ...awal, kategoriFeedback: 'Saran' }, 'kategoriFeedback');
  assert.equal(jadiSaran.kelompok, '');
  assert.equal(jadiSaran.subKamar, '');
  assert.equal(jadiSaran.lainnyaKamar, '');
  assert.deepEqual(tampil(jadiSaran), ['kategoriTerkait']);

  const gantiKelompok = resetTersembunyi(fields, { ...awal, kelompok: 'Fasilitas Umum' }, 'kelompok');
  assert.equal(gantiKelompok.subKamar, '');
  assert.equal(gantiKelompok.lainnyaKamar, '');
  assert.deepEqual(tampil(gantiKelompok), ['kelompok', 'subUmum']);
});
