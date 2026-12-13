import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { pindahBerkas, terapkanTautan } from './pindah-berkas';

const D = 'https://drive.google.com/file/d/';

test('pindah berkas lama: uji coba tidak menulis, commit mengubah tautan unggahan saja, bisa dibatalkan', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pindah-'));
  process.env.BERKAS_DIR = path.join(dir, 'r2');
  const db = createClient({ url: `file:${path.join(dir, 'db.sqlite').replace(/\\/g, '/')}` });
  try {
    await db.executeMultiple(`
      CREATE TABLE dokumen (id_dokumen TEXT PRIMARY KEY, judul TEXT, role TEXT, link_drive TEXT);
      CREATE TABLE active_tenant (id_penghuni TEXT PRIMARY KEY, link_identitas TEXT);
      INSERT INTO dokumen VALUES ('A','Bukti Pembayaran Sewa — X','Admin','${D}bukti00001/view'),
        ('B','SOP Sales','Sales','${D}sop0000001/view'), ('C','Nota Pengeluaran — Y','Admin','${D}hilang0001/view');
      INSERT INTO active_tenant VALUES ('P1','${D}ktp0000001/view'), ('P2','/api/berkas/ktp0000002');`);
    const ambil = async (id: string) => {
      if (id.startsWith('hilang')) throw new Error('File not found');
      return { isi: Buffer.from(id), mime: 'image/jpeg' };
    };
    const semua = async () => (await db.execute('SELECT link_drive v FROM dokumen UNION ALL SELECT link_identitas FROM active_tenant')).rows.map((r) => String(r.v));
    const awal = await semua();

    const uji = await pindahBerkas(db, ambil, false);
    assert.equal(uji.perubahan.length, 3);
    assert.equal(uji.gagal.length, 1);
    assert.deepEqual(await semua(), awal);
    await assert.rejects(fs.access(process.env.BERKAS_DIR));

    const jalan = await pindahBerkas(db, ambil, true);
    assert.equal(await terapkanTautan(db, jalan.perubahan), 3);
    const akhir = await semua();
    assert.match(akhir[0], /^\/api\/ops\/berkas\/r2_pembayaran-sewa_[0-9a-f]{32}$/);
    assert.equal(akhir[1], awal[1]); // SOP tetap di Drive
    assert.match(akhir[4], /^\/api\/berkas\/r2_penghuni_/); // awalan lama dipertahankan
    assert.equal((await pindahBerkas(db, ambil, true)).perubahan.length, 0);

    assert.equal(await terapkanTautan(db, jalan.perubahan, true), 3);
    assert.deepEqual(await semua(), awal);
  } finally {
    db.close();
    delete process.env.BERKAS_DIR;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});
