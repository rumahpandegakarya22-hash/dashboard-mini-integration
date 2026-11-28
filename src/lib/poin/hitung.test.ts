import test from 'node:test';
import assert from 'node:assert/strict';
import { catatanDihitung, eskalasiUntuk, poinAktif, sanksiBaru, usulAkhiriSewa, type Catatan, type Tingkat } from './hitung';

const c = (id: number, tanggal: string, kode: string, poin: number, lain: Partial<Catatan> = {}): Catatan => ({
  id, tanggal, kode, poin, jendelaEskalasiHari: 7, poinEskalasi: 1, masaHangusHari: 90, hariBersih: 30, poinTurun: 1, status: 'berlaku', void: false, ...lain,
});

// Tabel tangga bagian 3 draf sanksi.
const TANGGA: Tingkat[] = [1, 2, 3, 4, 5, 6].map((ambang) => ({
  ambang, nama: `Tingkat ${ambang}`, denda: ambang === 4 ? 100_000 : 0, akhiriSewa: ambang === 6,
}));
const sanksi = (x: Partial<Parameters<typeof sanksiBaru>[0]>) =>
  sanksiBaru({ sebelum: 0, sesudah: 0, tangga: TANGGA, suratLangsung: null, dendaSatuan: 0, jumlahSatuan: 0, namaPelanggaran: 'X', ...x });
const total = (xs: Catatan[], pada: string) => poinAktif(xs, pada, null).total;

/* ---- simulasi draf, disesuaikan dengan tabel tangga ---- */

test('Dina: R1 sekali = 1 poin, pengingat tingkat 1', () => {
  assert.equal(total([c(1, '2026-03-03', 'R1', 1)], '2026-03-03'), 1);
  assert.deepEqual(sanksi({ sebelum: 0, sesudah: 1 }).map((s) => [s.jenis, s.ambang, s.denda]), [['tangga', 1, 0]]);
});

test('Rani: R1 tanggal 3 dan 6 = 3 poin dengan eskalasi', () => {
  assert.equal(total([c(1, '2026-03-03', 'R1', 1), c(2, '2026-03-06', 'R1', 1)], '2026-03-06'), 3);
});

test('Sari: S1 = 2, hari ke-29 masih 2, hari ke-30 jadi 1', () => {
  const xs = [c(1, '2026-03-01', 'S1', 2)];
  assert.equal(total(xs, '2026-03-30'), 2);
  assert.equal(total(xs, '2026-03-31'), 1);
});

test('Maya: naik bertahap sampai 5, total denda hanya Rp100.000', () => {
  const semua = [...sanksi({ sebelum: 0, sesudah: 2 }), ...sanksi({ sebelum: 2, sesudah: 4 }), ...sanksi({ sebelum: 4, sesudah: 5 })];
  assert.equal(semua.reduce((s, x) => s + x.denda, 0), 100_000);
  assert.deepEqual(semua.map((x) => x.ambang), [2, 4, 5]);
});

test('Tika: tamu 2 malam = satu sanksi satuan Rp600.000, tanpa tangga', () => {
  assert.deepEqual(sanksi({ dendaSatuan: 300_000, jumlahSatuan: 2, namaPelanggaran: 'Teman menginap' }), [
    { jenis: 'satuan', ambang: 0, nama: 'Teman menginap', denda: 600_000 },
  ]);
});

test('Nina: dibatalkan = 0 poin', () => {
  assert.equal(total([c(1, '2026-03-03', 'S1', 2, { status: 'dibatalkan' })], '2026-03-03'), 0);
});

test('Lala: S3 lalu meminjamkan kunci = 3 poin, hanya satu SP I', () => {
  assert.equal(total([c(1, '2026-03-01', 'S3', 2), c(2, '2026-03-08', 'B3', 1)], '2026-03-08'), 3);
  const r = sanksi({ sebelum: 2, sesudah: 3, suratLangsung: 3 });
  assert.deepEqual(r.map((x) => [x.jenis, x.ambang]), [['tangga', 3]]);
});

/* ---- batas ---- */

test('surat langsung dibuat bila tangga tidak memberi surat yang sama, tanpa denda', () => {
  const r = sanksi({ sebelum: 0, sesudah: 0, suratLangsung: 4 });
  assert.deepEqual(r, [{ jenis: 'langsung', ambang: 4, nama: 'Tingkat 4', denda: 0 }]);
});

test('hangus: umur 90 hari masih dihitung, 91 hari tidak', () => {
  const xs = [c(1, '2026-01-01', 'S1', 2, { hariBersih: 0 })];
  assert.equal(total(xs, '2026-04-01'), 2);
  assert.equal(total(xs, '2026-04-02'), 0);
  assert.equal(poinAktif(xs, '2026-04-01', null).rincian[0].hangusPada, '2026-04-02');
});

test('pengurangan mengambil dari catatan aktif tertua', () => {
  const xs = [c(1, '2026-03-01', 'R1', 1), c(2, '2026-03-10', 'S1', 2)];
  assert.deepEqual(poinAktif(xs, '2026-04-09', null).rincian.map((x) => [x.id, x.sisa]), [[2, 2]]);
});

test('lompat 3 ke 5: surat tingkat 5 dan denda tingkat 4 tetap ditagih', () => {
  const r = sanksi({ sebelum: 3, sesudah: 5 });
  assert.deepEqual(r.map((x) => [x.ambang, x.nama, x.denda]), [[5, 'Tingkat 5', 0], [4, 'Denda tingkat 4', 100_000]]);
});

test('turun lalu naik lagi ke 4: didenda lagi', () => {
  assert.equal(sanksi({ sebelum: 3, sesudah: 4 })[0].denda, 100_000);
  assert.deepEqual(sanksi({ sebelum: 4, sesudah: 4 }), []);
});

test('urutan input tidak mengubah hasil, termasuk catatan yang diinput mundur', () => {
  const xs = [c(3, '2026-03-20', 'S1', 2), c(1, '2026-01-05', 'R1', 1), c(2, '2026-02-25', 'R2', 1)];
  assert.deepEqual(poinAktif(xs, '2026-04-30', null), poinAktif([...xs].reverse(), '2026-04-30', null));
});

test('hari sama, kode sama: hanya yang kedua kena eskalasi', () => {
  const a = c(1, '2026-03-03', 'R1', 1);
  const b = c(2, '2026-03-03', 'R1', 1);
  assert.equal(eskalasiUntuk([b, a], a), 0);
  assert.equal(eskalasiUntuk([b, a], b), 1);
});

test('eskalasi: tepat 7 hari masih kena, 8 hari tidak; kode lain dan pelanggaran tanpa poin tidak', () => {
  const a = c(1, '2026-03-01', 'R1', 1);
  const kedua = (tanggal: string, kode = 'R1', poin = 1) => total([a, c(9, tanggal, kode, poin)], tanggal);
  assert.equal(kedua('2026-03-08'), 3);
  assert.equal(kedua('2026-03-09'), 2);
  assert.equal(kedua('2026-03-02', 'R2'), 2);
  assert.equal(kedua('2026-03-02', 'R1', 0), 1);
});

test('eskalasi tidak bergantung urutan catatan diproses', () => {
  const awal = c(1, '2026-03-03', 'R1', 1, { status: 'dicatat' });
  const akhir = c(2, '2026-03-06', 'R1', 1);
  assert.equal(total([awal, akhir], '2026-03-06'), 1, 'yang pertama masih masa keberatan');
  assert.equal(total([{ ...awal, status: 'berlaku' }, akhir], '2026-03-06'), 3);
});

test('catatan pertama di-void atau dibatalkan: tambahan di catatan kedua ikut hilang', () => {
  const akhir = c(2, '2026-03-06', 'R1', 1);
  assert.equal(total([c(1, '2026-03-03', 'R1', 1, { void: true }), akhir], '2026-03-06'), 1);
  assert.equal(total([c(1, '2026-03-03', 'R1', 1, { status: 'dibatalkan' }), akhir], '2026-03-06'), 1);
});

test('angka eskalasi diambil dari salinan di catatan yang mengulang', () => {
  const a = c(1, '2026-03-01', 'R1', 1);
  assert.equal(total([a, c(2, '2026-03-12', 'R1', 1, { jendelaEskalasiHari: 14 })], '2026-03-12'), 3);
  assert.equal(total([a, c(2, '2026-03-02', 'R1', 1, { poinEskalasi: 0 })], '2026-03-02'), 2);
});

test('sebelum tanggal berlaku, void, status dicatat, dan tanggal sesudah acuan tidak dihitung', () => {
  const xs = [
    c(1, '2026-02-28', 'R1', 1), c(2, '2026-03-02', 'R2', 1, { void: true }),
    c(3, '2026-03-02', 'R3', 1, { status: 'dicatat' }), c(4, '2026-03-20', 'R4', 1), c(5, '2026-03-02', 'R5', 1),
  ];
  assert.deepEqual(catatanDihitung(xs, '2026-03-10', '2026-03-01').map((x) => x.id), [5]);
});

test('catatan berpoin 0 mengulang hitungan hari bersih', () => {
  const xs = [c(1, '2026-03-01', 'S1', 2), c(2, '2026-03-21', 'B1', 0)];
  assert.equal(total(xs, '2026-04-19'), 2);
  assert.equal(total(xs, '2026-04-20'), 1);
});

test('hariBersih 0 atau negatif tidak membuat perulangan tanpa henti', () => {
  assert.equal(total([c(1, '2026-03-01', 'S1', 2, { hariBersih: 0 })], '2026-05-01'), 2);
  assert.equal(total([c(1, '2026-03-01', 'S1', 2, { hariBersih: -5 })], '2026-05-01'), 2);
});

test('tangga kosong: tidak ada sanksi tangga maupun surat', () => {
  assert.deepEqual(sanksi({ sebelum: 0, sesudah: 4, tangga: [], suratLangsung: 3 }), []);
});

test('usul akhiri sewa: kejadian ke-3 teman menginap, atau total mencapai tingkat akhir', () => {
  const tamu = [1, 2, 3].map((i) => c(i, `2026-03-0${i}`, 'B1', 0));
  const batasUlang = { B1: 3, R1: null };
  assert.equal(usulAkhiriSewa({ catatan: tamu.slice(0, 2), batasUlang, total: 0, tangga: TANGGA }), false);
  assert.equal(usulAkhiriSewa({ catatan: tamu, batasUlang, total: 0, tangga: TANGGA }), true);
  assert.equal(usulAkhiriSewa({ catatan: [], batasUlang, total: 5, tangga: TANGGA }), false);
  assert.equal(usulAkhiriSewa({ catatan: [], batasUlang, total: 6, tangga: TANGGA }), true);
  assert.equal(usulAkhiriSewa({ catatan: [], batasUlang, total: 99, tangga: [] }), false);
});

test('catatan sebelum tanggal berlaku tidak memicu eskalasi', () => {
  const xs = [c(1, '2026-02-27', 'R1', 1), c(2, '2026-03-01', 'R1', 1)];
  assert.equal(poinAktif(xs, '2026-03-01', '2026-03-01').total, 1);
  assert.equal(poinAktif(xs, '2026-03-01', '2026-02-01').total, 3);
});

test('surat langsung yang lebih rendah tidak hilang karena baris yang hanya berisi denda', () => {
  const r = sanksi({ sebelum: 2, sesudah: 5, suratLangsung: 4 });
  assert.deepEqual(r.map((x) => [x.jenis, x.ambang, x.denda]), [['tangga', 5, 0], ['tangga', 4, 100_000], ['langsung', 4, 0]]);
});
