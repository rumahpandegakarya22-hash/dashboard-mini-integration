import test from 'node:test';
import assert from 'node:assert/strict';
import { dbUji } from './db-uji';
import { bacaAturan, simpanParameter } from './db';
import { batalkanCatatan, beritahu, catat, daftar, keberatan, pratinjau, putuskan, selesaikanSanksi, sinkron, tutupTinjauan, type Masukan } from './layanan';

async function siap(berlakuSejak = '2026-01-01') {
  const db = await dbUji();
  const { parameter } = await bacaAturan(db);
  await simpanParameter({ ...parameter, berlakuSejak }, 'owner', db);
  await db.execute("INSERT INTO occupancy_history (id_penghuni, nama, no_kamar, tanggal_mulai) VALUES ('A', 'Rina', '5', '2026-01-01'), ('B', 'Sari', '7', '2026-01-01')");
  return db;
}
const isi = (x: Partial<Masukan> = {}): Masukan => ({
  idPenghuni: 'A', kode: 'S1', tanggal: '2026-03-10', jam: '', area: 'Dapur', deskripsi: 'uji', tindakan: '', buktiUrl: '', saksi: 'Dewi', jumlahSatuan: 0, ...x,
});
const sanksi = async (db: Awaited<ReturnType<typeof dbUji>>) =>
  (await db.execute('SELECT pelanggaran_id, jenis, ambang, denda, status, jatuh_tempo FROM sanksi_penghuni ORDER BY pelanggaran_id, ambang')).rows
    .map((r) => ({ ...r }));
const status = async (db: Awaited<ReturnType<typeof dbUji>>, id: number) =>
  (await db.execute({ sql: 'SELECT status FROM pelanggaran_peraturan WHERE id = ?', args: [id] })).rows[0].status;
/** Catat, beritahu, lalu lewati masa keberatan. */
async function jadiBerlaku(db: Awaited<ReturnType<typeof dbUji>>, x: Partial<Masukan>, hari: string) {
  const id = await catat(isi(x), 'admin', { db, kini: `${hari} 09:00` });
  await beritahu(id, { db, kini: `${hari} 10:00` });
  return id;
}

test('catat: menyalin angka aturan; belum berpoin sebelum berlaku', async () => {
  const db = await siap();
  const id = await catat(isi(), 'admin', { db, kini: '2026-03-10 09:00' });
  const r = (await db.execute({ sql: 'SELECT * FROM pelanggaran_peraturan WHERE id = ?', args: [id] })).rows[0];
  assert.deepEqual([r.kode, r.poin, r.poin_eskalasi, r.jendela_eskalasi_hari, r.masa_hangus_hari, r.status], ['S1', 2, 1, 7, 90, 'dicatat']);
  assert.match(String(r.jenis), /alat\/bahan milik penghuni lain/i);
  const d = await daftar({ db, kini: '2026-03-10 09:05' });
  assert.equal(d.penghuni.find((p) => p.id === 'A')!.total, 0);
  assert.deepEqual(await sanksi(db), []);
});

test('catat: bukti wajib, tanggal tidak boleh di depan, kode harus aktif, denda satuan butuh jumlah', async () => {
  const db = await siap();
  const ctx = { db, kini: '2026-03-10 09:00' };
  await assert.rejects(catat(isi({ saksi: ' ', buktiUrl: '' }), 'a', ctx), /bukti/i);
  await assert.rejects(catat(isi({ buktiUrl: 'javascript:alert(1)', saksi: '' }), 'a', ctx), /bukti/i);
  await assert.rejects(catat(isi({ tanggal: '2026-03-11' }), 'a', ctx), /depan/i);
  await assert.rejects(catat(isi({ tanggal: '2026-02-30' }), 'a', ctx), /tanggal/i);
  await assert.rejects(catat(isi({ kode: 'Z9' }), 'a', ctx), /kode/i);
  await assert.rejects(catat(isi({ idPenghuni: 'X' }), 'a', ctx), /penghuni/i);
  await assert.rejects(catat(isi({ kode: 'B1', jumlahSatuan: 0 }), 'a', ctx), /malam/i);
});

test('berlaku otomatis setelah masa keberatan; sinkron dua kali tidak menggandakan sanksi', async () => {
  const db = await siap();
  const id = await jadiBerlaku(db, {}, '2026-03-10');
  await sinkron({ db, kini: '2026-03-12 09:59' });
  assert.equal(await status(db, id), 'dicatat');
  await Promise.all([sinkron({ db, kini: '2026-03-12 10:00' }), sinkron({ db, kini: '2026-03-12 10:00' })]);
  await sinkron({ db, kini: '2026-03-13 10:00' });
  assert.equal(await status(db, id), 'berlaku');
  assert.deepEqual((await sanksi(db)).map((s) => [s.jenis, s.ambang, s.denda]), [['tangga', 2, 0]]);
});

test('dua catatan: yang kedua mencapai 4 poin, denda sekali dengan jatuh tempo', async () => {
  const db = await siap();
  await jadiBerlaku(db, {}, '2026-03-10');
  await jadiBerlaku(db, { kode: 'S2', tanggal: '2026-03-12' }, '2026-03-12');
  await sinkron({ db, kini: '2026-03-20 00:00' });
  const s = await sanksi(db);
  assert.deepEqual(s.map((x) => [x.ambang, x.denda]), [[2, 0], [4, 100000]]);
  assert.equal(s[1].jatuh_tempo, '2026-03-27');
});

test('belum diberlakukan: boleh dicatat, tetapi tanpa poin dan sanksi', async () => {
  const db = await siap('');
  await jadiBerlaku(db, { kode: 'B6' }, '2026-03-10');
  await sinkron({ db, kini: '2026-03-20 00:00' });
  assert.deepEqual(await sanksi(db), []);
  const d = await daftar({ db, kini: '2026-03-20 00:00' });
  assert.equal(d.penghuni.find((p) => p.id === 'A')!.total, 0);
});

test('keberatan: hanya sesudah diberitahu dan selama masa keberatan; menahan sampai diputuskan', async () => {
  const db = await siap();
  const id = await catat(isi(), 'admin', { db, kini: '2026-03-10 09:00' });
  await assert.rejects(keberatan(id, 'bukan saya', { db, kini: '2026-03-10 09:10' }), /diberitahu/i);
  await beritahu(id, { db, kini: '2026-03-10 10:00' });
  await assert.rejects(beritahu(id, { db, kini: '2026-03-10 11:00' }), /sudah/i);
  await keberatan(id, 'bukan saya', { db, kini: '2026-03-11 10:00' });
  await sinkron({ db, kini: '2026-03-30 00:00' });
  assert.equal(await status(db, id), 'dicatat');
  await putuskan(id, 'dibatalkan', 'owner', { db, kini: '2026-03-30 00:00' });
  assert.equal(await status(db, id), 'dibatalkan');
  assert.deepEqual(await sanksi(db), []);
  await assert.rejects(putuskan(id, 'berlaku', 'owner', { db, kini: '2026-03-30 00:00' }), /keberatan|sudah/i);

  const terlambat = await jadiBerlaku(db, { idPenghuni: 'B' }, '2026-03-10');
  await assert.rejects(keberatan(terlambat, 'x', { db, kini: '2026-03-12 10:00' }), /lewat|berlaku/i);
});

test('keberatan ditolak owner: catatan berlaku dan sanksi dibuat', async () => {
  const db = await siap();
  const id = await jadiBerlaku(db, {}, '2026-03-10');
  await keberatan(id, 'x', { db, kini: '2026-03-10 11:00' });
  await putuskan(id, 'berlaku', 'owner', { db, kini: '2026-03-11 11:00' });
  assert.equal(await status(db, id), 'berlaku');
  assert.equal((await sanksi(db)).length, 1);
});

type Db = Awaited<ReturnType<typeof dbUji>>;
const KINI = '2026-05-01 00:00';
const lihat = async (db: Db, id = 'A') => (await daftar({ db, kini: KINI })).penghuni.find((p) => p.id === id)!;
/** Ringkasan layar: sanksi aktif, yang perlu ditinjau, dan yang seharusnya ada. */
async function layar(db: Db) {
  const c = (await lihat(db)).catatan;
  const aktif = c.flatMap((x) => x.sanksi.filter((s) => s.status !== 'dibatalkan').map((s) => ({ catatan: x.id, ...s })));
  return {
    aktif,
    tinjau: aktif.filter((s) => s.perluDitinjau),
    kurang: c.flatMap((x) => x.kurang.map((k) => ({ catatan: x.id, ...k }))),
  };
}
const berlaku = async (db: Db, kode: string, tanggal: string, diinput = tanggal) => {
  const id = await jadiBerlaku(db, { kode, tanggal }, diinput);
  await sinkron({ db, kini: KINI });
  return id;
};

test('catatan mundur: tidak ada denda atau surat ganda; yang berpindah ditandai untuk ditinjau', async () => {
  const db = await siap();
  await berlaku(db, 'S1', '2026-03-20');
  await berlaku(db, 'S2', '2026-03-22');
  await berlaku(db, 'S3', '2026-03-05', '2026-03-25');
  const l = await layar(db);
  assert.equal(l.aktif.filter((x) => x.denda > 0).length, 1);
  assert.equal(new Set(l.aktif.map((x) => x.nama)).size, l.aktif.length, 'tidak ada surat yang sama dua kali');
  assert.ok(l.tinjau.some((x) => x.denda > 0));
});

test('semua sanksi yang seharusnya ada tetap terlihat (tidak saling menimpa) dan bisa dibuat Owner', async () => {
  const db = await siap();
  await berlaku(db, 'R1', '2026-03-10');
  const kedua = await berlaku(db, 'S1', '2026-03-20');
  await berlaku(db, 'S2', '2026-03-15', '2026-03-25');
  let l = await layar(db);
  const milik = l.kurang.filter((k) => k.catatan === kedua).map((k) => k.ambang).sort();
  assert.deepEqual(milik, [4, 5], 'denda tingkat 4 dan SP III sama-sama tampil');
  for (const k of l.kurang) await tutupTinjauan({ jenis: 'kurang', id: k.catatan, sanksiJenis: k.jenis, ambang: k.ambang, buat: true }, { db, kini: KINI });
  l = await layar(db);
  assert.deepEqual(l.kurang, []);
  assert.equal(l.aktif.filter((x) => x.denda > 0).length, 1);
  assert.ok(l.aktif.some((x) => /SP III/.test(x.nama)));
  await assert.rejects(tutupTinjauan({ jenis: 'kurang', id: kedua, sanksiJenis: 'tangga', ambang: 5, buat: true }, { db, kini: KINI }), /tidak/i);
});

test('denda yang berpindah tidak hilang diam-diam ketika catatan asalnya di-void', async () => {
  const db = await siap();
  await berlaku(db, 'S1', '2026-03-10');
  const asal = await berlaku(db, 'S2', '2026-03-20');
  const mundur = await berlaku(db, 'S3', '2026-03-15', '2026-03-25');
  const denda = (await layar(db)).tinjau.find((x) => x.denda > 0)!;
  await tutupTinjauan({ jenis: 'sanksi', id: denda.id, batalkan: false }, { db, kini: KINI });
  assert.ok(!(await layar(db)).kurang.some((k) => k.denda > 0), 'selama dipertahankan, tingkat 4 sudah terpenuhi');
  await batalkanCatatan(asal, 'salah orang', 'owner', { db, kini: KINI });
  assert.ok((await layar(db)).kurang.some((k) => k.catatan === mundur && k.ambang === 4 && k.denda === 100000));
});

test('tanggal berlaku dimundurkan atau dimajukan sesudahnya: tidak ada denda kedua tanpa keputusan Owner', async () => {
  const db = await siap();
  await berlaku(db, 'S1', '2026-03-01');
  await berlaku(db, 'S2', '2026-03-05');
  const { parameter } = await bacaAturan(db);
  await simpanParameter({ ...parameter, berlakuSejak: '2026-03-10' }, 'owner', db);
  await berlaku(db, 'S3', '2026-03-12');
  await berlaku(db, 'S4', '2026-03-14');
  const l = await layar(db);
  assert.equal(l.aktif.filter((x) => x.denda > 0).length, 1);
  assert.ok(l.tinjau.some((x) => x.denda > 0));
});

test('catatan yang berlaku sebelum tanggal diisi memunculkan sanksi yang seharusnya ada', async () => {
  const db = await siap('');
  await berlaku(db, 'S1', '2026-03-01');
  await berlaku(db, 'S2', '2026-03-05');
  const { parameter } = await bacaAturan(db);
  await simpanParameter({ ...parameter, berlakuSejak: '2026-01-01' }, 'owner', db);
  const l = await layar(db);
  assert.deepEqual(l.aktif, []);
  assert.deepEqual(l.kurang.map((k) => k.ambang).sort(), [2, 4]);
});

test('mengubah tangga sanksi tidak memunculkan tinjauan pada riwayat lama', async () => {
  const db = await siap();
  await berlaku(db, 'S1', '2026-03-01');
  await db.execute('DELETE FROM tangga_sanksi WHERE ambang = 2');
  const l = await layar(db);
  assert.deepEqual([l.kurang, l.tinjau], [[], []]);
});

test('void: sanksinya batal; sanksi catatan lain hanya ditandai dan Owner bisa membatalkannya', async () => {
  const db = await siap();
  const pertama = await berlaku(db, 'S1', '2026-03-10');
  const kedua = await berlaku(db, 'S2', '2026-03-12');
  await assert.rejects(batalkanCatatan(pertama, ' ', 'owner', { db, kini: KINI }), /alasan/i);
  await batalkanCatatan(pertama, 'salah orang', 'owner', { db, kini: KINI });
  await assert.rejects(batalkanCatatan(pertama, 'lagi', 'owner', { db, kini: KINI }), /sudah/i);
  assert.equal((await sanksi(db)).find((x) => x.pelanggaran_id === pertama)!.status, 'dibatalkan');
  const lain = (await layar(db)).tinjau.find((x) => x.catatan === kedua)!;
  assert.equal(lain.status, 'belum_dilaksanakan');
  await tutupTinjauan({ jenis: 'sanksi', id: lain.id, batalkan: true }, { db, kini: KINI });
  assert.equal((await sanksi(db)).find((x) => x.pelanggaran_id === kedua && x.ambang === 4)!.status, 'dibatalkan');
});

test('jatuh tempo denda dihitung sejak sanksi dibuat, tidak lahir sudah terlambat', async () => {
  const db = await siap();
  await jadiBerlaku(db, { kode: 'B6' }, '2026-03-10');
  await sinkron({ db, kini: '2026-04-20 08:00' });
  assert.equal((await sanksi(db)).find((x) => Number(x.denda) > 0)!.jatuh_tempo, '2026-04-27');
});

test('pemberlakuan otomatis tercatat di audit_log', async () => {
  const db = await siap();
  const id = await berlaku(db, 'S1', '2026-03-10');
  const r = (await db.execute("SELECT username, row_ref, new_data FROM audit_log WHERE module_id = 'pelanggaran-peraturan'")).rows;
  assert.deepEqual([r.length, r[0].username, Number(r[0].row_ref)], [1, 'otomatis', id]);
  assert.match(String(r[0].new_data), /tangga/);
});

test('void ditolak bila dendanya sudah dibayar; surat bisa ditandai selesai, denda tidak', async () => {
  const db = await siap();
  const id = await jadiBerlaku(db, { kode: 'B6' }, '2026-03-10');
  await sinkron({ db, kini: '2026-03-20 00:00' });
  const rows = (await db.execute('SELECT id, denda FROM sanksi_penghuni ORDER BY ambang')).rows;
  const denda = Number(rows.find((r) => Number(r.denda) > 0)!.id);
  await assert.rejects(selesaikanSanksi(denda, { db, kini: '2026-03-20 00:00' }), /denda/i);
  await db.execute({ sql: "UPDATE sanksi_penghuni SET dibayar_pada = '2026-03-15' WHERE id = ?", args: [denda] });
  await assert.rejects(batalkanCatatan(id, 'x', 'owner', { db, kini: '2026-03-20 00:00' }), /dibayar/i);
});

test('pratinjau dan pesan WA: total menjadi, sanksi, denda, dan masa keberatan', async () => {
  const db = await siap();
  await jadiBerlaku(db, {}, '2026-03-10');
  await sinkron({ db, kini: '2026-03-12 10:00' });
  const p = await pratinjau(isi({ kode: 'S2', tanggal: '2026-03-12' }), { db, kini: '2026-03-12 11:00' });
  assert.deepEqual([p.sebelum, p.sesudah, p.sanksi.map((s) => s.denda)], [2, 4, [100000]]);
  const id = await catat(isi({ kode: 'S2', tanggal: '2026-03-12' }), 'admin', { db, kini: '2026-03-12 11:00' });
  const d = await daftar({ db, kini: '2026-03-12 11:05' });
  const pesan = d.penghuni.find((x) => x.id === 'A')!.catatan.find((c) => c.id === id)!.pesanWa!;
  assert.match(pesan, /Rina/);
  assert.match(pesan, /Total poin aktif 4/);
  assert.match(pesan, /Rp100\.000/);
  assert.match(pesan, /48 jam/);
  assert.ok(!/\{[a-z]+\}/.test(pesan), 'tidak ada penanda tersisa');
});

test('catatan lama (tanpa poin) tampil sebagai riwayat dan tidak ikut dihitung', async () => {
  const db = await siap();
  await db.execute("INSERT INTO pelanggaran_peraturan (tanggal, id_penghuni, jenis, deskripsi) VALUES ('2026-03-01', 'A', 'Kegaduhan', 'lama')");
  await sinkron({ db, kini: '2026-03-30 00:00' });
  const a = (await daftar({ db, kini: '2026-03-30 00:00' })).penghuni.find((p) => p.id === 'A')!;
  assert.deepEqual([a.total, a.catatan.length, a.catatan[0].status], [0, 1, 'lama']);
});

test('void tidak mengubah surat yang sudah diserahkan menjadi batal', async () => {
  const db = await siap();
  const id = await berlaku(db, 'S1', '2026-03-10');
  const idSurat = Number((await db.execute('SELECT id FROM sanksi_penghuni')).rows[0].id);
  await selesaikanSanksi(idSurat, { db, kini: KINI });
  await batalkanCatatan(id, 'salah', 'owner', { db, kini: KINI });
  assert.equal((await sanksi(db))[0].status, 'selesai');
});

test('pesan WA tanpa tingkat sanksi baru tidak memakai teks pengingat tingkat 1', async () => {
  const db = await siap();
  await catat(isi({ kode: 'B1', jumlahSatuan: 2 }), 'admin', { db, kini: '2026-03-10 09:00' });
  const pesan = (await lihat(db)).catatan[0].pesanWa!;
  assert.match(pesan, /Rp600\.000/);
  assert.ok(!/\(0 poin\)|Total poin aktif 0\b/.test(pesan), pesan);
  assert.match(pesan, /48 jam/);
});

test('tautan bukti hanya dari Google Drive', async () => {
  const db = await siap();
  const ctx = { db, kini: '2026-03-10 09:00' };
  await assert.rejects(catat(isi({ saksi: '', buktiUrl: 'https://contoh-jahat.example/x' }), 'a', ctx), /Drive/);
  await assert.rejects(catat(isi({ saksi: '', buktiUrl: 'https://drive.google.com.jahat.example/x' }), 'a', ctx), /Drive/);
  await catat(isi({ saksi: '', buktiUrl: 'https://drive.google.com/file/d/abc/view' }), 'a', ctx);
});

test('pratinjau menyebut catatan lain yang belum berlaku, karena belum ikut dihitung', async () => {
  const db = await siap();
  await catat(isi(), 'admin', { db, kini: '2026-03-10 09:00' });
  const p = await pratinjau(isi({ kode: 'S2', tanggal: '2026-03-10' }), { db, kini: '2026-03-10 09:05' });
  assert.deepEqual([p.sebelum, p.menunggu], [0, 1]);
});
