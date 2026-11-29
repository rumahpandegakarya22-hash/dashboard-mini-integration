import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { ambilKomplain, susunKinerjaAdmin } from './admin';
import { komplainAnonimUntukLaporan } from '../../masukan-anonim-db';

const periode = { dari: '2026-06-01', sampai: '2026-06-30' } as Parameters<typeof ambilKomplain>[0];
const KOLOM = 'category TEXT, kelompok TEXT, subkategori TEXT, kategori_lainnya TEXT';

test('lampiran memakai kelompok dan subkategori; statistik tanpa isian bebas Lainnya', async () => {
  const db = createClient({ url: ':memory:' });
  await db.execute(`CREATE TABLE tenant_complain (id_complain TEXT, id_penghuni TEXT, reported_at TEXT, description TEXT, status TEXT, ${KOLOM})`);
  await db.execute('CREATE TABLE active_tenant (id_penghuni TEXT, no_kamar TEXT)');
  await db.execute(`CREATE TABLE tr_masukan_anonim (id TEXT, jenis TEXT, periode TEXT, isi TEXT, status TEXT, ${KOLOM})`);
  await db.execute(`INSERT INTO tenant_complain VALUES
    ('1', 'G1', '2026-06-02', 'a', 'Menunggu', 'Lainnya', 'Fasilitas Kamar', 'Lainnya', 'Pintu macet'),
    ('2', 'G1', '2026-06-03', 'b', 'Menunggu', 'kebersihan', NULL, NULL, NULL)`);
  await db.execute(`INSERT INTO tr_masukan_anonim VALUES
    ('x', 'Komplain', '2026-06', 'c', 'Menunggu', 'Lainnya', 'Fasilitas Kamar', 'Lainnya', 'Jendela'),
    ('y', 'Komplain', '2026-06', 'd', 'Menunggu', 'Air', 'Fasilitas Umum', 'Air', NULL)`);

  const feedback = [...(await ambilKomplain(periode, db)), ...(await komplainAnonimUntukLaporan(db, periode))];
  const d = susunKinerjaAdmin(periode, new Date('2026-07-01'), feedback, [], []);

  assert.deepEqual(d.lampiran.feedback.map((b) => b[2]), [
    'Fasilitas Kamar · Lainnya: Pintu macet',
    'Kebersihan',
    'Fasilitas Kamar · Lainnya: Jendela',
    'Fasilitas Umum · Air'
  ]);
  assert.equal(d.feedback.kategori, 'Fasilitas Kamar · Lainnya (2)');
  assert.doesNotMatch(JSON.stringify(d.grafik.kategoriFeedback), /Pintu|Jendela/);
});
