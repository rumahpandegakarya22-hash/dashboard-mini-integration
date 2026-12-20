import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jalankanJatuhTempo, susunPesanJatuhTempo, type BarisJatuhTempo } from './jatuh-tempo';

const b = (o: Partial<BarisJatuhTempo>): BarisJatuhTempo => ({ nama: 'Ani', kamar: '1', jatuh_tempo: null, tarif: 850_000, sisa: 0, dicicil: 0, ...o });

test('tanpa baris tidak ada pesan', () => {
  assert.deepEqual(susunPesanJatuhTempo([], 7, '2026-12-20'), []);
});

test('baris dikelompokkan: lewat, hari ini, dekat, sisa tagihan, belum ada invoice', () => {
  const [p] = susunPesanJatuhTempo([
    b({ kamar: '1', jatuh_tempo: '2026-12-18' }),
    b({ kamar: '2', jatuh_tempo: '2026-12-20' }),
    b({ kamar: '3', jatuh_tempo: '2026-12-23' }),
    b({ kamar: '4', jatuh_tempo: '2027-02-01', sisa: 300_000, dicicil: 200_000 }),
    b({ kamar: '5', nama: 'A<B>&C', jatuh_tempo: null, sisa: 100_000 })
  ], 7, '2026-12-20');
  assert.match(p, /<b>🔴 Sudah lewat \(1\)<\/b>\n• Kamar 1 — Ani — 18-12-2026 \(telat 2 hari\)/);
  assert.match(p, /🟠 Hari ini \(1\)/);
  assert.match(p, /\(H-3\)/);
  assert.match(p, /🧾 Masih ada sisa tagihan \(1\)[\s\S]*sisa tagihan Rp 300\.000 \(sudah dicicil Rp 200\.000\)/);
  assert.match(p, /⚪ Belum ada invoice terbayar \(1\)[\s\S]*A&lt;B&gt;&amp;C/);
  assert.match(p, /4 kamar · estimasi tagihan Rp 2\.950\.000/);
});

test('tanggal di pesan berformat DD-MM-YYYY', () => {
  const [p] = susunPesanJatuhTempo([b({ jatuh_tempo: '2026-12-23' })], 7, '2026-12-20');
  assert.match(p, /Jatuh Tempo Sewa — 20-12-2026/);
  assert.match(p, /23-12-2026 \(H-3\)/);
});

test('pesan panjang dipecah di bawah 3800 karakter', () => {
  const baris = Array.from({ length: 120 }, (_, i) => b({ kamar: String(i), jatuh_tempo: '2026-12-19', nama: 'Penghuni dengan nama yang cukup panjang' }));
  const pesan = susunPesanJatuhTempo(baris, 7, '2026-12-20');
  assert.ok(pesan.length > 1);
  assert.ok(pesan.every((p) => p.length <= 3800));
});

test('jalankanJatuhTempo mengirim tiap pesan', async () => {
  const kirim: string[] = [];
  const db = { execute: async () => ({ rows: [{ nama: 'Ani', kamar: '1', jatuh_tempo: '2026-12-21', tarif: 850000, sisa: 0, dicicil: 0 }] }) } as never;
  const r = await jalankanJatuhTempo(db, async (t) => { kirim.push(t); }, '2026-12-20', 7);
  assert.deepEqual(r, { baris: 1, pesan: 1 });
  assert.equal(kirim.length, 1);
});
