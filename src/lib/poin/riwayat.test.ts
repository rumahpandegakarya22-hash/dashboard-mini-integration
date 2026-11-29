import test from 'node:test';
import assert from 'node:assert/strict';
import { cocokkan, harapanSanksi, jatuhBerlaku, type CatatanLengkap } from './riwayat';
import type { Tingkat } from './hitung';

const c = (id: number, tanggal: string, kode: string, poin: number, lain: Partial<CatatanLengkap> = {}): CatatanLengkap => ({
  id, tanggal, kode, poin, jendelaEskalasiHari: 7, poinEskalasi: 1, masaHangusHari: 90, hariBersih: 30, poinTurun: 1,
  status: 'berlaku', void: false, nama: kode, suratLangsung: null, dendaSatuan: 0, jumlahSatuan: 0, ...lain,
});
const TANGGA: Tingkat[] = [1, 2, 3, 4, 5, 6].map((a) => ({ ambang: a, nama: `T${a}`, denda: a === 4 ? 100_000 : 0, akhiriSewa: a === 6 }));
const MULAI = '2026-01-01';
const harap = (xs: CatatanLengkap[]) => harapanSanksi(xs, MULAI, TANGGA);
const kunci = (xs: { id: number; jenis: string; ambang: number }[]) => xs.map((x) => `${x.id}:${x.jenis}:${x.ambang}`).sort();

test('harapan: total sebelum dan sesudah tiap catatan, urut tanggal', () => {
  const r = harap([c(2, '2026-03-20', 'S1', 2), c(1, '2026-03-10', 'R1', 1)]);
  assert.deepEqual(r.map((x) => [x.id, x.sebelum, x.sesudah]), [[1, 0, 1], [2, 1, 3]]);
  assert.deepEqual(r[1].sanksi.map((s) => s.ambang), [3]);
});

test('tanggal berlaku kosong: tidak ada yang dihitung', () => {
  assert.deepEqual(harapanSanksi([c(1, '2026-03-10', 'S1', 2)], '', TANGGA), []);
  assert.deepEqual(harapanSanksi([c(1, '2026-03-10', 'S1', 2)], '2026-04-01', TANGGA), []);
});

/** Baris sanksi tersimpan: [rowId, catatan, jenis, ambang, status?, dipertahankan?] */
const baris = (...xs: [number, number, 'tangga' | 'langsung' | 'satuan', number, string?, boolean?][]) =>
  xs.map(([rowId, id, jenis, ambang, status = 'belum_dilaksanakan', dipertahankan = false]) => ({ rowId, id, jenis, ambang, status, dipertahankan }));
const ringkas = (r: ReturnType<typeof cocokkan>) => ({
  berlebih: r.berlebih.map((x) => `${x.id}:${x.ambang}:${x.pindahKe ?? '-'}`).sort(),
  kurang: r.kurang.map((x) => `${x.id}:${x.jenis}:${x.ambang}`).sort(),
});

test('cocokkan: catatan terbaru hanya kekurangan sanksinya sendiri', () => {
  const h = harap([c(1, '2026-03-10', 'S1', 2), c(2, '2026-03-12', 'S2', 2)]);
  assert.deepEqual(ringkas(cocokkan(h, baris([1, 1, 'tangga', 2]))), { berlebih: [], kurang: ['2:tangga:4'] });
});

test('cocokkan: tingkat yang berpindah tidak dianggap kurang, surat maupun denda', () => {
  // 1 dan 2 sudah punya tingkat 2 dan 4; catatan mundur 3 membuat 3 mencapai 2, 1 mencapai 4, 2 mencapai 6.
  const h = harap([c(1, '2026-03-20', 'S1', 2), c(2, '2026-03-22', 'S2', 2), c(3, '2026-03-05', 'S3', 2)]);
  const r = cocokkan(h, baris([1, 1, 'tangga', 2], [2, 2, 'tangga', 4]));
  assert.deepEqual(ringkas(r), { berlebih: ['1:2:3', '2:4:1'], kurang: ['2:tangga:6'] });
});

test('cocokkan: sanksi berlebih yang dipertahankan tetap menutup tingkatnya dan tidak ditanya lagi', () => {
  const h = harap([c(1, '2026-03-20', 'S1', 2), c(3, '2026-03-05', 'S3', 2)]);
  const r = cocokkan(h, baris([1, 1, 'tangga', 2, 'belum_dilaksanakan', true]));
  assert.deepEqual(ringkas(r), { berlebih: [], kurang: ['1:tangga:4'] });
});

test('cocokkan: baris dibatalkan = sudah diputuskan, tidak dianggap kurang dan tidak menutup catatan lain', () => {
  const h = harap([c(1, '2026-03-10', 'S1', 2)]);
  assert.deepEqual(ringkas(cocokkan(h, baris([1, 1, 'tangga', 2, 'dibatalkan']))), { berlebih: [], kurang: [] });
  assert.deepEqual(ringkas(cocokkan(h, baris([9, 8, 'tangga', 2, 'dibatalkan']))), { berlebih: [], kurang: ['1:tangga:2'] });
});

test('harapan memakai tangga yang disalin ke catatan, bukan tangga sekarang', () => {
  const salinan = TANGGA.map((t) => ({ ...t, denda: t.ambang === 2 ? 5000 : 0 }));
  assert.equal(harap([c(1, '2026-03-10', 'S1', 2, { tangga: salinan })])[0].sanksi[0].denda, 5000);
});

test('denda per satuan dan surat langsung ikut diharapkan', () => {
  const r = harap([c(1, '2026-03-10', 'B1', 0, { dendaSatuan: 300_000, jumlahSatuan: 2 }), c(2, '2026-03-11', 'B2', 0, { suratLangsung: 3 })]);
  assert.deepEqual(r.flatMap((x) => x.sanksi.map((s) => [x.id, s.jenis, s.ambang, s.denda])), [[1, 'satuan', 0, 600_000], [2, 'langsung', 3, 0]]);
});

test('jatuh berlaku: hanya yang sudah diberitahu, tanpa keberatan, dan masa keberatan habis', () => {
  const dasar = { status: 'dicatat' as const, void: false, diberitahuPada: '2026-03-10 10:00', keberatanPada: null };
  assert.equal(jatuhBerlaku(dasar, 48, '2026-03-12 09:59'), null);
  assert.equal(jatuhBerlaku(dasar, 48, '2026-03-12 10:00'), '2026-03-12 10:00');
  assert.equal(jatuhBerlaku({ ...dasar, diberitahuPada: null }, 48, '2026-04-01 00:00'), null);
  assert.equal(jatuhBerlaku({ ...dasar, keberatanPada: '2026-03-10 12:00' }, 48, '2026-04-01 00:00'), null);
  assert.equal(jatuhBerlaku({ ...dasar, void: true }, 48, '2026-04-01 00:00'), null);
  assert.equal(jatuhBerlaku({ ...dasar, status: 'dibatalkan' }, 48, '2026-04-01 00:00'), null);
});
