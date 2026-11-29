import test from 'node:test';
import assert from 'node:assert/strict';
import { susunPengecualian, type MentahMbe } from './susun';
import { targetBawaan } from '../dashboard/targets';

// Acuan: 28 Nov 2026 12:00 WIB.
const acuan = new Date('2026-11-28T05:00:00Z');
const kosong = (): MentahMbe => ({ komplain: [], cm: [], pm: [], invoice: [], hunian: [], pelanggaran: [], kecelakaan: [], kpiBelum: [], kpiLabel: 'Oktober 2026' });
const ambil = (m: MentahMbe, id: string, T = targetBawaan()) => susunPengecualian(m, T, acuan).find((x) => x.id === id)!;
const aduan = (lapor: string, x: Partial<MentahMbe['komplain'][number]> = {}) => ({ judul: 'Air mati', tipe: 'Komplain', status: 'Menunggu', lapor, respons: null, selesai: null, ...x });
const tiket = (x: Partial<MentahMbe['cm'][number]>) => ({ id: 'K-1', item: 'AC kamar 5', status: 'Pending', tanggal: '2026-11-20', laporPada: null, ditindakPada: null, selesai: null, ...x });

test('tanpa data: tidak ada yang lewat; yang tidak bisa dinilai tidak disebut aman', () => {
  const r = susunPengecualian(kosong(), targetBawaan(), acuan);
  assert.equal(r.filter((x) => x.status === 'lewat').length, 0);
  for (const id of ['tunggakan', 'preventif', 'kontrak']) assert.equal(r.find((x) => x.id === id)!.status, 'tak-dinilai', id);
});

test('pengaduan: waktu database dibaca UTC; yang sudah ditanggapi, saran, dan batal diabaikan', () => {
  const m = kosong();
  m.komplain = [
    aduan('2026-11-27 04:00:00'), // 25 jam
    aduan('2026-11-27 06:00:00'), // 23 jam
    aduan('2026-11-20 00:00:00', { respons: '2026-11-20T05:00:00.000Z' }),
    aduan('2026-11-20 00:00:00', { tipe: 'Saran' }),
    aduan('2026-11-20 00:00:00', { status: 'Dibatalkan' }),
  ];
  assert.equal(ambil(m, 'pengaduan').jumlah, 1);
});

test('pengaduan tanpa jam dihitung sejak akhir hari lapor, supaya tidak ada alarm palsu', () => {
  const m = kosong();
  m.komplain = [aduan('2026-11-27')];
  assert.equal(ambil(m, 'pengaduan').status, 'aman');
  m.komplain = [aduan('2026-11-26')];
  assert.equal(ambil(m, 'pengaduan').status, 'lewat');
});

test('laporan bulan lalu: tanggapan sesudah waktu acuan belum dihitung', () => {
  const m = kosong();
  m.komplain = [aduan('2026-11-20 00:00:00', { status: 'Selesai', respons: '2026-12-02T00:00:00.000Z', selesai: '2026-12-02' })];
  assert.equal(ambil(m, 'pengaduan').jumlah, 1);
});

test('tiket belum ditindak dan melewati SLA', () => {
  const m = kosong();
  m.cm = [
    tiket({ tanggal: '2026-11-27', laporPada: '2026-11-27 10:00' }), // 26 jam, belum ditindak, belum lewat SLA 3 hari
    tiket({ id: 'K-2', status: 'Proses', tanggal: '2026-11-20' }), // sudah ditindak, lewat SLA
    tiket({ id: 'K-3', status: 'Selesai', selesai: '2026-11-21' }),
  ];
  assert.equal(ambil(m, 'tiket-tindak').jumlah, 1);
  assert.deepEqual(ambil(m, 'sla').rincian.map((x) => x.split(' ')[0]), ['K-2']);
});

test('tunggakan: hanya penghuni aktif, memakai invoice terakhir; tanpa invoice dicatat', () => {
  const m = kosong();
  m.hunian = ['A', 'B', 'C', 'D'].map((id) => ({ id, nama: `Nama ${id}`, kamar: id, mulai: '2026-01-01', selesai: id === 'D' ? '2026-10-01' : null }));
  m.invoice = [
    { id: 'A', akhir: '2026-10-01', bayar: '2026-09-01', bulan: 1 },
    { id: 'A', akhir: '2026-11-25', bayar: '2026-10-28', bulan: 1 }, // telat 3 hari
    { id: 'B', akhir: '2026-11-10', bayar: '2026-10-10', bulan: 1 }, // telat 18 hari
    { id: 'D', akhir: '2026-09-01', bayar: '2026-08-01', bulan: 1 }, // sudah keluar
  ];
  const r = ambil(m, 'tunggakan');
  assert.equal(r.jumlah, 1);
  assert.match(r.rincian[0], /Nama B/);
  assert.match(r.catatan!, /1 penghuni aktif tanpa invoice/);
});

test('sewa berakhir: baru jadi peringatan bila melewati jumlah kamar yang diatur', () => {
  const m = kosong();
  m.hunian = ['A', 'B'].map((id) => ({ id, nama: id, kamar: id, mulai: '2026-01-01', selesai: null }));
  m.invoice = [{ id: 'A', akhir: '2026-12-15', bayar: null, bulan: 6 }, { id: 'B', akhir: '2027-06-01', bayar: null, bulan: 12 }];
  assert.equal(ambil(m, 'kontrak').status, 'aman');
  assert.equal(ambil(m, 'kontrak', { ...targetBawaan(), mbe_kontrak_kamar: 0 }).status, 'lewat');
});

test('preventif terlambat, pelanggaran berulang, kecelakaan, dan KPI mengikuti batas dari menu', () => {
  const m = kosong();
  m.pm = [tiket({ tanggal: '2026-11-01' }), tiket({ tanggal: '2026-11-20' })];
  m.hunian = [{ id: 'A', nama: 'Rina', kamar: '5', mulai: '2026-01-01', selesai: null }];
  m.pelanggaran = ['2026-09-01', '2026-10-01', '2026-11-01', '2026-01-01'].map((tanggal) => ({ id: 'A', tanggal }));
  m.kecelakaan = [{ tanggal: '2026-11-10', lokasi: 'Dapur' }, { tanggal: '2026-09-10', lokasi: 'Tangga' }];
  m.kpiBelum = ['Sales · Renewal Rate: 50 % (target ≥ 100 %)'];
  assert.equal(ambil(m, 'preventif').jumlah, 1);
  assert.match(ambil(m, 'pelanggaran').rincian[0], /Rina \(kamar 5\): 3 kali/);
  assert.equal(ambil(m, 'kecelakaan').jumlah, 1);
  assert.equal(ambil(m, 'kpi').jumlah, 1);
  assert.equal(ambil(m, 'pelanggaran', { ...targetBawaan(), mbe_pelanggaran_kali: 4 }).status, 'aman');
  assert.equal(ambil(m, 'kecelakaan', { ...targetBawaan(), mbe_kecelakaan_max: 1 }).status, 'aman');
});

test('rincian dipotong 5 baris dan sisanya dihitung', () => {
  const m = kosong();
  m.komplain = Array.from({ length: 8 }, () => aduan('2026-11-01 00:00:00'));
  const r = ambil(m, 'pengaduan');
  assert.equal(r.jumlah, 8);
  assert.equal(r.rincian.length, 6);
  assert.equal(r.rincian[5], 'dan 3 lainnya');
});

test('sewa berakhir: penyewa yang invoice terakhirnya 1 bulan tidak dihitung, tetapi tetap bisa menunggak', () => {
  const m = kosong();
  m.hunian = ['A', 'B', 'C'].map((id) => ({ id, nama: id, kamar: id, mulai: '2026-01-01', selesai: null }));
  m.invoice = [
    { id: 'A', akhir: '2026-12-10', bayar: null, bulan: 1 },
    { id: 'B', akhir: '2026-09-01', bayar: null, bulan: 6 }, // invoice lama 6 bulan ...
    { id: 'B', akhir: '2026-12-10', bayar: null, bulan: 1 }, // ... yang terakhir bulanan
    { id: 'C', akhir: '2026-11-01', bayar: null, bulan: 1 }, // telat 27 hari
  ];
  const r = ambil(m, 'kontrak', { ...targetBawaan(), mbe_kontrak_kamar: 0 });
  assert.equal(r.jumlah, 0);
  assert.equal(r.status, 'aman');
  assert.match(r.catatan!, /3 penyewa bulanan tidak dihitung/);
  assert.equal(ambil(m, 'tunggakan').jumlah, 1);
});

