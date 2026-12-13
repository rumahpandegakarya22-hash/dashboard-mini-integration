import test from 'node:test';
import assert from 'node:assert/strict';
import { daftarBulan, susunAnalitik, type Mentah } from './susun';

const kosong = (): Mentah => ({ jumlahKamar: 4, hunian: [], komplain: [], cm: [], pm: [], beban: [], inspeksi: [], wo: [], aktif: [] });
const bulan = daftarBulan('2026-03', 3);
const ambil = (m: Mentah, id: string, hariIni = '2026-11-28') => susunAnalitik(m, bulan, hariIni).find((g) => g.id === id)!;

test('daftarBulan mundur melewati pergantian tahun', () => {
  assert.deepEqual(daftarBulan('2026-01', 3).map((b) => [b.kode, b.sampai]), [['2025-11', '2025-11-30'], ['2025-12', '2025-12-31'], ['2026-01', '2026-01-31']]);
  assert.equal(bulan[1].label, 'Feb 26');
});

test('data kosong: 12 grafik, semuanya ditandai kosong', () => {
  const g = susunAnalitik(kosong(), bulan, '2026-11-28');
  assert.equal(g.length, 12);
  assert.ok(g.every((x) => x.kosong));
});

test('okupansi akhir bulan; sebelum catatan pertama kosong, bukan nol', () => {
  const m = kosong();
  m.hunian = [
    { kamar: '1', mulai: '2026-02-05', selesai: null },
    { kamar: '2', mulai: '2026-02-05', selesai: '2026-03-31' },
  ];
  assert.deepEqual(ambil(m, 'okupansi').garis[0].nilai, [null, 50, 25]);
});

test('okupansi bulan berjalan dihitung per hari ini', () => {
  const m = kosong();
  m.hunian = [{ kamar: '1', mulai: '2026-01-01', selesai: '2026-03-20' }];
  assert.equal(ambil(m, 'okupansi', '2026-03-10').garis[0].nilai[2], 25);
});

test('pareto komplain: hanya tipe Komplain, tidak Dibatalkan, dalam rentang', () => {
  const m = kosong();
  const k = (kategori: string, tipe: string, status = 'Selesai', lapor = '2026-02-01') => ({ kategori, tipe, status, lapor, respons: null });
  m.komplain = [k('Air', 'Komplain'), k('Air', ''), k('kebersihan', 'Komplain'), k('AC', 'Saran'), k('AC', 'Komplain', 'Dibatalkan'), k('AC', 'Komplain', 'Selesai', '2025-12-31')];
  const g = ambil(m, 'pareto-komplain');
  assert.deepEqual(g.kategori, ['Air', 'Kebersihan']);
  assert.deepEqual(g.batang[0].nilai, [2, 1]);
  assert.deepEqual(g.garis[0].nilai, [2, 3]);
  assert.equal(g.maksY, 3);
});

test('beban: 5 akun terbesar lalu Lainnya, per bulan', () => {
  const m = kosong();
  m.beban = [1, 2, 3, 4, 5, 6, 7].map((i) => ({ bulan: '2026-02', kode: 5100 + i, nama: `Akun ${i}`, nilai: i * 100 }));
  const g = ambil(m, 'beban');
  assert.deepEqual(g.batang.map((s) => s.nama), ['Akun 7', 'Akun 6', 'Akun 5', 'Akun 4', 'Akun 3', 'Lainnya']);
  assert.deepEqual(g.batang[5].nilai, [0, 300, 0]);
});

test('produktivitas: output = joblist operasional selesai; WO Admin tidak dihitung; tanpa biaya = kosong', () => {
  const m = kosong();
  m.cm = [{ kategori: 'AC', biaya: 0, tanggal: '2026-02-01', laporPada: null, ditindakPada: null, selesai: '2026-02-03', status: 'Selesai' }];
  m.inspeksi = ['2026-02-04', '2026-02-05', '2026-03-05'];
  const wo = (tanggal: string, tujuan: string) => ({ tanggal, tujuan, status: 'Complete' });
  m.wo = [wo('2026-02-03', 'Maintenance'), wo('2026-02-04', 'Inspeksi'), wo('2026-02-05', 'Inspeksi'), wo('2026-03-05', 'Inspeksi'), wo('2026-02-06', 'Cleaning'), wo('2026-02-06', 'Admin')];
  m.beban = [
    { bulan: '2026-02', kode: 5104, nama: 'Gaji', nilai: 2_000_000 },
    { bulan: '2026-02', kode: 5101, nama: 'Listrik', nilai: 3_000_000 },
    { bulan: '2026-02', kode: 5107, nama: 'Bunga', nilai: 9_000_000 },
  ];
  assert.deepEqual(ambil(m, 'output').batang.map((s) => s.nilai[1]), [1, 2, 1]);
  const p = ambil(m, 'produktivitas');
  assert.deepEqual(p.garis[0].nilai, [null, 2, null]);
  assert.deepEqual(p.garis[1].nilai, [null, 0.8, null]);
});

test('histogram respons dalam jam dan lama tinggal dalam bulan penuh', () => {
  const m = kosong();
  m.cm = [{ kategori: 'AC', biaya: 0, tanggal: '2026-02-01', laporPada: '2026-02-01 08:00', ditindakPada: '2026-02-01 11:00', selesai: null, status: 'Proses' }];
  m.komplain = [{ kategori: 'Air', tipe: 'Komplain', status: 'Selesai', lapor: '2026-02-01 08:00:00', respons: '2026-02-01T13:00:00.000Z' }];
  m.hunian = [{ kamar: '1', mulai: '2025-01-01', selesai: null }];
  assert.equal(ambil(m, 'hist-respons-perbaikan').statistik!.mean, 3);
  assert.equal(ambil(m, 'hist-respons-pengaduan').statistik!.mean, 5);
  assert.equal(ambil(m, 'hist-lama-tinggal').statistik!.max, 14);
});

test('histogram usia: format tanggal campuran dibaca, tanggal tidak masuk akal dilewati dan dicatat', () => {
  const m = kosong();
  m.aktif = [
    { lahir: '2005-04-01', masuk: '2025-03-31' },
    { lahir: '15/06/2003', masuk: '2024-07-01' },
    { lahir: '', masuk: '2025-01-01' },
    { lahir: '2026-01-01', masuk: '2025-01-01' },
    { lahir: '2000-01-01', masuk: '2026-05-01' }, // masuk setelah rentang
  ];
  const g = ambil(m, 'hist-usia');
  assert.equal(g.statistik!.n, 2);
  assert.equal(g.statistik!.min, 20);
  assert.equal(g.statistik!.max, 22);
  assert.match(g.catatan!, /2 penghuni/);
  assert.equal(ambil(m, 'hist-usia-masuk').statistik!.min, 19);
});
