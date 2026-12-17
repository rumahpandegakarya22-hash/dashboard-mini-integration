import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dbUjiBi, dbUjiOps, klienBerkasUji } from '../db-uji';
import { KONTRAK } from './sumber';
import { periksaKontrak } from './kontrak';
import { jalankanLangkah, LANGKAH } from './jalankan';

process.env.BI_SALT = 'garam-uji';
const HARI_INI = '2026-12-17';
const siap = async () => ({ src: await dbUjiOps(), bi: await dbUjiBi(), sumberId: 1, hariIni: HARI_INI });

test('periksaKontrak mendeteksi kolom dan tabel hilang', async () => {
  const db = klienBerkasUji('kontrak');
  await db.execute('CREATE TABLE t (a, b)');
  assert.deepEqual(await periksaKontrak(db, { t: ['a', 'c'], hilang: ['x', 'y'] }), { t: ['c'], hilang: ['x', 'y'] });
});

test('KONTRAK cocok dengan skema operasional saat ini', async () => {
  assert.deepEqual(await periksaKontrak(await dbUjiOps(), KONTRAK), {});
});

test('langkah berhenti dan mencatat dq_check bila kolom sumber hilang', async () => {
  const o = await siap();
  await o.src.execute('ALTER TABLE kamar DROP COLUMN luas_m2');
  const h = await jalankanLangkah('dim', o);
  assert.equal(h.status, 'berhenti');
  assert.match(h.pesan ?? '', /luas_m2/);
  const dq = (await o.bi.execute('SELECT lulus, detail FROM dq_check')).rows;
  assert.equal(Number(dq[0].lulus), 0);
  assert.match(String(dq[0].detail), /kamar.*luas_m2/);
  assert.equal(Number((await o.bi.execute('SELECT COUNT(*) n FROM dim_room')).rows[0].n), 0);
  assert.equal((await o.bi.execute('SELECT status FROM etl_run')).rows[0].status, 'berhenti');
});

test('etl_run tertutup dengan status ok', async () => {
  const o = await siap();
  const h = await jalankanLangkah('dim', o);
  assert.equal(h.status, 'ok');
  const r = (await o.bi.execute('SELECT status, selesai, langkah FROM etl_run')).rows[0];
  assert.deepEqual([r.status, r.langkah, r.selesai !== null], ['ok', 'dim', true]);
});

test('berikut menunjuk langkah berikutnya, null di langkah terakhir', async () => {
  const o = await siap();
  assert.deepEqual(LANGKAH.map((l) => l.id), ['dim', 'harga', 'okupansi', 'sewa', 'keuangan', 'maintenance', 'funnel', 'agregat']);
  assert.equal((await jalankanLangkah('dim', o)).berikut, 'harga');
  assert.equal((await jalankanLangkah('agregat', o)).berikut, null);
});

test('galat langkah dicatat gagal dan etl_run ditutup', async () => {
  const o = await siap();
  const asli = LANGKAH[0].jalan;
  LANGKAH[0].jalan = async () => { throw new Error('boom'); };
  try {
    const h = await jalankanLangkah('dim', o);
    assert.deepEqual([h.status, h.pesan, h.berikut], ['gagal', 'boom', null]);
  } finally {
    LANGKAH[0].jalan = asli;
  }
  const r = (await o.bi.execute('SELECT status, selesai, pesan FROM etl_run')).rows[0];
  assert.deepEqual([r.status, r.selesai !== null, r.pesan], ['gagal', true, 'boom']);
});

test('langkah tak dikenal ditolak', async () => {
  await assert.rejects(jalankanLangkah('xyz', await siap()), /tidak dikenal/);
});

test('sumber.ts satu-satunya berkas ETL yang menyebut tabel warisan', () => {
  const dir = 'src/lib/bi/etl';
  const re = /\b(payment|jurnal_transaksi|coa|income_non_rent)\b/;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.ts') || f.endsWith('.test.ts') || f === 'sumber.ts') continue;
    const kode = fs.readFileSync(`${dir}/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(kode, re, `${f} menyebut tabel warisan`);
  }
});
