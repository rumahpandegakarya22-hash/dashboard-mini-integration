import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATE } from './template';
import { parseInput } from './skema';
import { hitungSemua } from './hitung';
import { terapkanAngkaAwal } from './angka-awal';

test('template kosong menghasilkan arus nol dan metrik null tanpa NaN', () => {
  const h = hitungSemua(TEMPLATE.kosong, [], { iterasi: 100, seed: 1 });
  for (const n of ['optimistis', 'dasar', 'pesimistis'] as const) {
    const m = h.skenario[n];
    assert.ok(m.arus.every((x) => x === 0));
    assert.deepEqual([m.npv, m.irrTahunan, m.paybackBulan, m.roiPct], [0, null, null, null]);
  }
  assert.equal(h.monteCarlo, null);
  const semuaHingga = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : v && typeof v === 'object' ? Object.values(v).every(semuaHingga) : true);
  assert.ok(semuaHingga(h), 'ada NaN atau Infinity');
});

test('semua template lolos parseInput', () => {
  for (const t of Object.values(TEMPLATE)) assert.equal(parseInput(t).ok, true);
});

test('reposisi_kost: horizon 60, diskonto 12, item sesuai rencana', () => {
  const t = TEMPLATE.reposisi_kost;
  assert.deepEqual([t.horizonBulan, t.diskontoTahunanPct], [60, 12]);
  assert.deepEqual(t.modal.map((x) => x.nama), ['Renovasi kamar', 'Perabot dan fasilitas', 'Perizinan dan lain-lain']);
  assert.equal(t.pendapatan[0].rampUpBulan, 6);
  assert.equal(t.biaya.length, 4);
});

test('terapkanAngkaAwal tidak mengubah modal dan menambah tepat satu item per daftar', () => {
  const a = { jumlahKamar: 30, hargaRata: 1500000, pendapatanBulanan: 40000000, bebanBulanan: 15000000, okupansiPct: 95, bulanDipakai: 3 };
  const t = TEMPLATE.reposisi_kost;
  const r = terapkanAngkaAwal(t, a);
  assert.deepEqual(r.modal, t.modal);
  assert.equal(r.pendapatan.length, t.pendapatan.length + 1);
  assert.equal(r.biaya.length, t.biaya.length + 1);
  assert.equal(r.pendapatan.at(-1)!.nilaiBulanan, 40000000);
  assert.equal(r.biaya.at(-1)!.nilaiBulanan, 15000000);
  assert.equal(t.pendapatan.length, TEMPLATE.reposisi_kost.pendapatan.length);
});
