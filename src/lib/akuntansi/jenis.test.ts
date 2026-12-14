import test from 'node:test';
import assert from 'node:assert/strict';
import { inputDariBaris, ringkasan, skemaTransaksi, susunBaris, type InputTransaksi } from './jenis';

const semua: InputTransaksi[] = [
  { jenis: 'beban', akun: 5001, sumber: 1002, nominal: 10 },
  { jenis: 'bayar_utang', akun: 2001, kas: 1002, nominal: 10 },
  { jenis: 'cicilan_pinjaman', kas: 1002, pokok: 10, bunga: 2 },
  { jenis: 'prive', kas: 1002, nominal: 10 },
  { jenis: 'modal', akun: 3001, kas: 1002, nominal: 10 },
  { jenis: 'pinjaman', kas: 1002, nominal: 10 },
  { jenis: 'pendapatan_lain', akun: 4002, kas: 1002, nominal: 10 },
  { jenis: 'pindah_kas', dari: 1001, ke: 1002, nominal: 10 },
  { jenis: 'saldo_awal', kas: 1002, nominal: 10 }
];

test('tiap jenis seimbang dan lolos skema', () => {
  for (const i of semua) {
    assert.equal(skemaTransaksi.safeParse(i).success, true, i.jenis);
    const b = susunBaris(i);
    assert.equal(b.reduce((s, x) => s + x.debit, 0), b.reduce((s, x) => s + x.kredit, 0), i.jenis);
  }
});

test('beban belum dibayar masuk utang usaha', () => {
  assert.deepEqual(susunBaris({ jenis: 'beban', akun: 5001, sumber: 'belum_dibayar', nominal: 500000 }),
    [{ akun: 5001, debit: 500000, kredit: 0 }, { akun: 2001, debit: 0, kredit: 500000 }]);
});

test('beban dari uang pribadi masuk tambahan modal', () => {
  assert.equal(susunBaris({ jenis: 'beban', akun: 5001, sumber: 'pribadi', nominal: 1 })[1].akun, 3002);
});

test('pindah kas: tujuan debit, asal kredit', () => {
  assert.deepEqual(susunBaris({ jenis: 'pindah_kas', dari: 1001, ke: 1002, nominal: 5 }),
    [{ akun: 1002, debit: 5, kredit: 0 }, { akun: 1001, debit: 0, kredit: 5 }]);
});

test('cicilan tanpa bunga tidak membuat baris nol', () => {
  assert.equal(susunBaris({ jenis: 'cicilan_pinjaman', kas: 1002, pokok: 1000000, bunga: 0 }).length, 2);
});

test('nominal harus integer lebih dari nol', () => {
  for (const nominal of [0, -1, 1.5, 'Rp1.500.000'])
    assert.equal(skemaTransaksi.safeParse({ jenis: 'prive', kas: 1002, nominal }).success, false, String(nominal));
});

test('pindah kas ke akun yang sama ditolak', () => {
  assert.equal(skemaTransaksi.safeParse({ jenis: 'pindah_kas', dari: 1001, ke: 1001, nominal: 1 }).success, false);
});

test('ringkasan berbahasa biasa', () => {
  const nama = (k: number) => ({ 5001: 'Beban Listrik', 1002: 'Bank Operasional', 2001: 'Utang Usaha' }[k] ?? String(k));
  assert.equal(ringkasan({ jenis: 'beban', akun: 5001, sumber: 1002, nominal: 500000 }, nama),
    'Beban Listrik Rp500.000. Bank Operasional berkurang Rp500.000.');
  assert.equal(ringkasan({ jenis: 'beban', akun: 5001, sumber: 'belum_dibayar', nominal: 500000 }, nama),
    'Beban Listrik Rp500.000. Utang Usaha bertambah Rp500.000.');
});

test('baris jurnal kembali menjadi isian yang sama', () => {
  const lain: InputTransaksi[] = [
    { jenis: 'beban', akun: 5001, sumber: 'belum_dibayar', nominal: 3 },
    { jenis: 'beban', akun: 5001, sumber: 'pribadi', nominal: 3 },
    { jenis: 'cicilan_pinjaman', kas: 1002, pokok: 10, bunga: 0 }
  ];
  for (const i of [...semua, ...lain]) assert.deepEqual(inputDariBaris(i.jenis, susunBaris(i)), i, i.jenis);
  assert.equal(inputDariBaris('riwayat', susunBaris(semua[0])), null);
});
