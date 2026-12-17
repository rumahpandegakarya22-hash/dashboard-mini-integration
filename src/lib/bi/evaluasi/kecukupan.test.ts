import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUjiBi } from '../db-uji';
import { cekKecukupanData } from './kecukupan';

test('lokasi tanpa data: semua nol tanpa galat', async () => {
  const r = await cekKecukupanData(await dbUjiBi(), 1);
  assert.deepEqual(r, { bulanAgregat: 0, bulanPertama: null, perubahanHargaPerTipe: [], prospekDenganBudget: 0, prospekTanpaBudget: 0, prospekPerTipe: [], segmenTerisi: 0, segmenKosong: 0 });
});

test('menghitung bulan agregat, asal harga, prospek, dan segmen', async () => {
  const bi = await dbUjiBi();
  for (let m = 1; m <= 14; m++) {
    const bulan = m <= 12 ? `2026-${String(m).padStart(2, '0')}` : `2027-${String(m - 12).padStart(2, '0')}`;
    await bi.execute({ sql: 'INSERT INTO agg_bulanan (location_key, bulan) VALUES (1, ?)', args: [bulan] });
  }
  const h = (asal: string, dari: string) => bi.execute({ sql: "INSERT INTO harga_kamar_riwayat (location_key, tipe_kamar, tier, nominal, valid_from, asal, keyakinan) VALUES (1, 'Standar', '1', 1500000, ?, ?, 'sedang')", args: [dari, asal] });
  await h('log', '2026-03-01'); await h('rekonstruksi_invoice', '2026-01-01'); await h('rekonstruksi_booking', '2026-02-01');
  const lead = (ref: string, budget: number | null) => bi.execute({ sql: "INSERT INTO fact_funnel (tanggal, tahap, tipe_kamar, budget, location_key, sumber_id, ref) VALUES ('2026-06-01', 'lead', 'Standar', ?, 1, 1, ?)", args: [budget, ref] });
  await lead('a', 900000); await lead('b', 1000000); await lead('c', null); await lead('d', 0);
  await bi.execute("INSERT INTO dim_tenant (tenant_hash, customer_segment) VALUES ('x', 'Mahasiswi'), ('y', NULL)");
  const r = await cekKecukupanData(bi, 1);
  assert.deepEqual([r.bulanAgregat, r.bulanPertama], [14, '2026-01']);
  assert.deepEqual(r.perubahanHargaPerTipe, [{ tipe: 'Standar', log: 1, snapshot: 0, rekonstruksi: 2 }]);
  assert.deepEqual([r.prospekDenganBudget, r.prospekTanpaBudget], [2, 2]);
  assert.deepEqual(r.prospekPerTipe, [{ tipe: 'Standar', jumlah: 4 }]);
  assert.deepEqual([r.segmenTerisi, r.segmenKosong], [1, 1]);
});
