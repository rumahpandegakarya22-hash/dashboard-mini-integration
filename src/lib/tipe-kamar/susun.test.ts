import test from 'node:test';
import assert from 'node:assert/strict';
import { normalisasiNamaTipe, validasiTarif, petakanHargaTipe, ringkasRentang, DURASI_TARIF } from './susun';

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

test('master invoice: tarif diambil dari tipe, bukan dari baris kamar pertama', () => {
  const harga = petakanHargaTipe([
    { tipe: 'Eco', harga: { ...lengkap, harga_bulan: 850_000, harga_3bulan: 2_400_000 } },
    { tipe: 'Classic', harga: lengkap }
  ]);
  assert.equal(harga.Eco[1], 850_000);
  assert.equal(harga.Eco[3], 800_000);
  assert.equal(harga.Classic[2], 950_000);
  assert.equal(harga.Classic[12], Math.round(10_000_000 / 12));
});

test('kamar tanpa tipe_id tidak ikut daftar tarif', () => {
  const harga = petakanHargaTipe([
    { tipe: '', harga: lengkap },
    { tipe: 'Eco', harga: { ...lengkap, harga_9bulan: 0 } }
  ]);
  assert.deepEqual(Object.keys(harga), ['Eco']);
  assert.equal(harga.Eco[9], undefined);
  assert.equal(harga.Eco[6], Math.round(5_500_000 / 6));
});

test('ringkasRentang menggabungkan nomor berurutan', () => {
  assert.equal(ringkasRentang([1, 2, 3, 5, 7, 8]), '1–3, 5, 7–8');
  assert.equal(ringkasRentang([8, 2, 1, 2, 3]), '1–3, 8');
  assert.equal(ringkasRentang([4]), '4');
  assert.equal(ringkasRentang([]), '');
});
