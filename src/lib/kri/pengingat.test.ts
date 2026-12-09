import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@libsql/client';
import { simpanAturan } from './db';
import { dbUjiKri, pastikanFasilitas } from './db-uji';
import { bacaKri } from './db';
import { jalankanPengingatKri, susunPesanKri } from './pengingat';

const tambahHari = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const TAUTAN = 'https://contoh.test/ops/admin/risiko-perawatan';

/** Aturan interval 90 hari yang jatuh temponya `selisih` hari dari `hari` (negatif = lewat). */
async function aturan(db: Client, nama: string, hari: string, selisih: number, aktif = true) {
  await pastikanFasilitas(db, nama);
  await simpanAturan(db, {
    nama, fasilitas: nama, jenisPerawatan: null, intervalHari: 90, akanDatangHari: 14,
    tanggalAwal: tambahHari(hari, selisih - 90), aktif,
  }, 'uji');
}
const pengirim = () => {
  const pesan: string[] = [];
  return { pesan, kirim: async (t: string) => void pesan.push(t) };
};

test('akan datang terkirim sekali, jalankan ulang tidak mengirim lagi', async () => {
  const db = await dbUjiKri();
  await aturan(db, 'Servis AC', '2026-12-09', 5);
  const a = pengirim();
  assert.equal((await jalankanPengingatKri(db, a.kirim, '2026-12-09', TAUTAN)).terkirim, 1);
  assert.equal(a.pesan.length, 1);
  assert.match(a.pesan[0], /Servis AC/);
  const b = pengirim();
  assert.equal((await jalankanPengingatKri(db, b.kirim, '2026-12-09', TAUTAN)).terkirim, 0);
  assert.equal(b.pesan.length, 0);
});

test('lewat: terkirim hari pertama, diulang tiap 7 hari saja', async () => {
  const db = await dbUjiKri();
  await aturan(db, 'Servis AC', '2026-12-09', -3);
  const jumlah = async (hari: string) => (await jalankanPengingatKri(db, async () => {}, hari, TAUTAN)).terkirim;
  assert.equal(await jumlah('2026-12-09'), 1); // lewat 3 hari
  assert.equal(await jumlah('2026-12-10'), 0); // 4
  assert.equal(await jumlah('2026-12-12'), 0); // 6
  assert.equal(await jumlah('2026-12-13'), 1); // 7
  assert.equal(await jumlah('2026-12-14'), 0); // 8
  assert.equal(await jumlah('2026-12-20'), 1); // 14
});

test('kirim gagal: klaim dilepas dan dicoba lagi pada jalankan berikutnya', async () => {
  const db = await dbUjiKri();
  await aturan(db, 'Servis AC', '2026-12-09', -3);
  await assert.rejects(jalankanPengingatKri(db, async () => { throw new Error('Telegram mati'); }, '2026-12-09', TAUTAN), /Telegram mati/);
  const ok = pengirim();
  assert.equal((await jalankanPengingatKri(db, ok.kirim, '2026-12-09', TAUTAN)).terkirim, 1);
  assert.equal(ok.pesan.length, 1);
});

test('dua proses bersamaan tidak mengirim ganda', async () => {
  const db = await dbUjiKri();
  await aturan(db, 'AC', '2026-12-09', -3);
  await aturan(db, 'Listrik', '2026-12-09', 5);
  const a = pengirim();
  const b = pengirim();
  const [x, y] = await Promise.all([
    jalankanPengingatKri(db, a.kirim, '2026-12-09', TAUTAN),
    jalankanPengingatKri(db, b.kirim, '2026-12-09', TAUTAN),
  ]);
  assert.equal(x.terkirim + y.terkirim, 2);
  const semua = [...a.pesan, ...b.pesan].join('\n');
  assert.equal(semua.split('• AC').length - 1, 1);
  assert.equal(semua.split('• Listrik').length - 1, 1);
});

test('aturan aman dan nonaktif tidak dikirim', async () => {
  const db = await dbUjiKri();
  await aturan(db, 'Aman', '2026-12-09', 60);
  await aturan(db, 'Mati', '2026-12-09', -10, false);
  const a = pengirim();
  assert.equal((await jalankanPengingatKri(db, a.kirim, '2026-12-09', TAUTAN)).terkirim, 0);
  assert.equal(a.pesan.length, 0);
});

test('tiket Selesai menutup peringatan lewat', async () => {
  const db = await dbUjiKri();
  await aturan(db, 'AC', '2026-12-09', -3);
  await db.execute({ sql: "INSERT INTO maintenance_pm VALUES ('P-1', 'AC', 'Pembersihan Berkala', 'Selesai', '2026-12-08')", args: [] });
  assert.equal((await jalankanPengingatKri(db, async () => {}, '2026-12-09', TAUTAN)).terkirim, 0);
});

test('susunPesanKri: 80 aturan dipecah, tiap pesan <= 4096, semua muncul sekali; HTML di-escape', async () => {
  const db = await dbUjiKri();
  for (let i = 0; i < 80; i++) await aturan(db, `Aturan nomor ${String(i).padStart(2, '0')} <b>&`, '2026-12-09', -(i + 1));
  const hasil = await bacaKri(db, '2026-12-09');
  const pesan = susunPesanKri(hasil, TAUTAN);
  assert.ok(pesan.length > 1);
  for (const p of pesan) assert.ok(p.teks.length <= 4096, `panjang ${p.teks.length}`);
  assert.equal(pesan.flatMap((p) => p.isi).length, 80);
  const gabung = pesan.map((p) => p.teks).join('\n');
  for (let i = 0; i < 80; i++) assert.equal(gabung.split(`• Aturan nomor ${String(i).padStart(2, '0')} &lt;b&gt;&amp; —`).length - 1, 1);
  assert.ok(!gabung.includes('<b>&'));
});
