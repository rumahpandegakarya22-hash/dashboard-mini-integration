import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrasi } from '../db/migrasi';
import { turso } from '../core/turso';
import { catatTransaksi } from '../akuntansi/posting';
import { buildCalk } from './calk';
import { buildPerubahanEkuitas } from './ekuitas';
import { buildNeraca, type Baris } from './generator';
import { htmlCalk } from './template';

process.env.TURSO_DATABASE_URL = `file:${path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'eku-')), 'uji.db').split(path.sep).join('/')}`;
process.env.BUKU_BARU = '1';

const nilai = (baris: Baris[], label: string) => baris.find((b) => b.label === label)?.nilai ?? 0;
const meta = (id: string, tanggal: string) => ({ id, tanggal, keterangan: 'uji', lampiranId: 'f1', oleh: 'u', hariIni: '2026-12-14' });

before(async () => {
  const db = turso();
  await migrasi(db);
  await catatTransaksi(db, { jenis: 'modal', akun: 3001, kas: 1002, nominal: 5_000_000 }, meta('a', '2026-09-05'));
  await catatTransaksi(db, { jenis: 'beban', akun: 5001, sumber: 1002, nominal: 200_000 }, meta('b', '2026-09-20'));
  await catatTransaksi(db, { jenis: 'modal', akun: 3002, kas: 1002, nominal: 1_000_000 }, meta('c', '2026-10-05'));
  await catatTransaksi(db, { jenis: 'pendapatan_lain', akun: 4006, kas: 1002, nominal: 750_000 }, meta('d', '2026-10-10'));
  await catatTransaksi(db, { jenis: 'prive', kas: 1002, nominal: 300_000 }, meta('e', '2026-10-25'));
});

test('ekuitas akhir sama dengan neraca; awal periode berikut = akhir periode ini', async () => {
  const sep = (await buildPerubahanEkuitas('2026-09-01', '2026-09-30')).baris;
  const okt = (await buildPerubahanEkuitas('2026-10-01', '2026-10-31')).baris;
  assert.equal(nilai(okt, 'Ekuitas awal'), nilai(sep, 'Ekuitas akhir'));
  assert.equal(nilai(okt, 'Tambahan modal'), 1_000_000);
  assert.equal(nilai(okt, 'Laba bersih'), 750_000);
  assert.equal(nilai(okt, 'Prive'), -300_000);
  assert.equal(nilai(okt, 'Ekuitas akhir'), 6_250_000);
  assert.equal(nilai(okt, 'Ekuitas akhir'), nilai((await buildNeraca('2026-10-31')).sisi.kanan, 'Total Ekuitas'));
});

test('CALK: teks kebijakan di-escape, rincian memuat utang', async () => {
  await turso().execute("INSERT INTO app_config (key, value) VALUES ('calk_kebijakan', 'Akrual <script>alert(1)</script>')");
  const calk = await buildCalk('2026-10-31');
  const html = htmlCalk(calk, '2026-10', 'uji');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>alert'));
  assert.deepEqual(calk.rincian.map((r) => r.judul), ['Aset tetap', 'Utang', 'Deposit jaminan per penghuni']);
});
