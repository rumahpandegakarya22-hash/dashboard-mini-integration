import test from 'node:test';
import assert from 'node:assert/strict';
import { normalisasiNamaTipe, validasiTarif, DURASI_TARIF } from './susun';

const lengkap = {
  harga_bulan: 1_000_000,
  harga_2bulan: 1_900_000,
  harga_3bulan: 2_800_000,
  harga_6bulan: 5_500_000,
  harga_9bulan: 8_000_000,
  harga_tahun: 10_000_000
};

test('normalisasi nama: spasi di ujung dan di tengah dirapikan', () => {
  assert.equal(normalisasiNamaTipe('  Tipe   A '), 'Tipe A');
});

test('validasi menolak harga_bulan 0', () => {
  const r = validasiTarif({ ...lengkap, harga_bulan: 0 });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.error, /lebih dari 0/);
});

test('validasi menolak nilai negatif dan nilai tidak masuk akal', () => {
  const neg = validasiTarif({ ...lengkap, harga_3bulan: -1 });
  assert.deepEqual(neg, { ok: false, error: 'Tarif 3 bulan tidak valid.' });
  const besar = validasiTarif({ ...lengkap, harga_tahun: 1_000_000_001 });
  assert.deepEqual(besar, { ok: false, error: 'Tarif 12 bulan tidak masuk akal (terlalu besar).' });
  const nan = validasiTarif({ ...lengkap, harga_2bulan: 'abc' });
  assert.deepEqual(nan, { ok: false, error: 'Tarif 2 bulan tidak valid.' });
});

test('validasi menerima enam tarif lengkap dan mengembalikan angka bulat', () => {
  assert.equal(DURASI_TARIF.length, 6);
  const r = validasiTarif({ ...lengkap, harga_bulan: '1000000.4' });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.nilai.harga_bulan, 1_000_000);
    assert.deepEqual(Object.keys(r.nilai), DURASI_TARIF.map((d) => d.kolom));
  }
});
