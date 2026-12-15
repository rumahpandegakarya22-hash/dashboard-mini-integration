import test from 'node:test';
import assert from 'node:assert/strict';
import { pastikanAkunAnak } from './akun-anak';
import { dbUji } from './db-uji';
import { dalamTransaksi } from './posting';

test('akun anak berurutan, tetap per ref, dan nama bentrok diberi nomor', async () => {
  const db = await dbUji();
  const buat = (induk: 1004 | 1503, ref: string, nama: string) => dalamTransaksi(db, (tx) => pastikanAkunAnak(tx, induk, ref, nama));
  assert.equal(await buat(1004, 'bahan:1', 'Sapu'), 1004001);
  assert.equal(await buat(1004, 'bahan:2', 'Sapu'), 1004002);
  assert.equal(await buat(1004, 'bahan:1', 'Nama lain'), 1004001);
  assert.equal(await buat(1503, 'alat:1', 'Persediaan'), 1503001);
  const r = await db.execute('SELECT nama, kelompok, arus_kas, induk_kode FROM akt_akun WHERE kode IN (1004002, 1503001) ORDER BY kode');
  assert.deepEqual(r.rows.map((x) => [x.nama, x.kelompok, x.arus_kas, x.induk_kode]), [['Sapu (2)', 'Aset', 'Operasi', 1004], ['Persediaan (2)', 'Aset', 'Investasi', 1503]]);
});
