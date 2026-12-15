import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji } from './db-uji';
import { arsipNota, nomorNota } from './nota-beban';

test('nomor nota naik per divisi dan bulan, dan lampiran R2 tersimpan dengan nomor itu', async () => {
  const db = await dbUji();
  assert.equal(await nomorNota(db, '2026-12-10', 'Admin'), 'NOTA-2612-Admin-001');
  const r2 = 'r2_nota_' + 'a'.repeat(32);
  assert.equal(await arsipNota(db, { tanggal: '2026-12-10', divisi: 'Admin', lampiranId: r2, keterangan: 'Token listrik' }), 'NOTA-2612-Admin-001');
  assert.equal(await arsipNota(db, { tanggal: '2026-12-11', divisi: 'Admin', lampiranId: 'DriveId_1234567890', keterangan: 'Sapu' }), 'NOTA-2612-Admin-002');
  assert.equal(await nomorNota(db, '2026-12-12', 'Cleaning'), 'NOTA-2612-Cleaning-001');
  assert.equal(await nomorNota(db, '2027-01-02', 'Admin'), 'NOTA-2701-Admin-001');
  const d = (await db.execute('SELECT id_dokumen, link_drive, judul FROM dokumen ORDER BY id_dokumen')).rows;
  assert.deepEqual(d.map((x) => [x.id_dokumen, x.link_drive]), [['NOTA-2612-Admin-001', `/api/ops/berkas/${r2}`], ['NOTA-2612-Admin-002', 'https://drive.google.com/file/d/DriveId_1234567890/view']]);
});

test('divisi di luar daftar ditolak', async () => {
  const db = await dbUji();
  await assert.rejects(() => nomorNota(db, '2026-12-10', 'Hantu'), /Divisi/);
});
