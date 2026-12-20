import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderInvoiceSewa, renderInvoiceTagihan, renderKwitansi, tanggalId } from './template';

const inv = {
  no_inv: 'INV-1', id_penghuni: 'KTD-1', nama: 'Tes', email: 'a@b.c', tanggal_pembayaran: '2026-11-01', periode_awal: '2026-11-01',
  periode_akhir: '2026-12-01', no_kamar: '5', tipe_kamar: 'Eco', jumlah_bulan: 1, jumlah_denda: 0, harga_sewa: 1000, tambahan_listrik: 0,
  denda: 0, total_sewa: 1000, total_listrik: 0, total_denda: 0, diskon: 0, pajak: 0, subtotal: 1000, grand_total: 1000
};

test('lunas tanpa cap status', () => {
  const html = renderInvoiceSewa(inv as never, undefined, { dibayar: 1000, sisa: 0 });
  assert.equal(html, renderInvoiceSewa(inv as never));
});

test('belum lunas dan cicilan bercap', () => {
  assert.ok(renderInvoiceSewa(inv as never, undefined, { dibayar: 0, sisa: 1000 }).includes('BELUM LUNAS'));
  const cicil = renderInvoiceSewa(inv as never, undefined, { dibayar: 400, sisa: 600, riwayat: [{ jenis: 'terima_tagihan', tanggal: '2026-11-01', nominal: 400 }] });
  assert.ok(cicil.includes('CICILAN'));
  assert.ok(cicil.includes('Rp 600'));
});

test('kwitansi: komponen invoice, catatan pembayaran, dan Note tanpa angka yang sudah dibayar', () => {
  const bayar = { dibayar: 400, sisa: 600, jatuhTempo: '2026-12-05', riwayat: [{ jenis: 'terima_tagihan', tanggal: '2026-11-03', nominal: 400 }],
    jadwal: [{ ke: 1, nominal: 400, jatuhTempo: '2026-11-03' }, { ke: 2, nominal: 300, jatuhTempo: '2026-12-05' }, { ke: 3, nominal: 300, jatuhTempo: '2027-01-05' }] };
  const html = renderKwitansi(inv as never, bayar, { nomor: 'INV-1-K1', tanggal: '2026-11-03', ke: 1 });
  for (const teks of ['KWITANSI', 'INV-1-K1', 'Sewa Kamar', 'Biaya Listrik Tambahan', 'Denda', '>CICILAN 1 LUNAS<', '(cicilan ke-1 dari 3)', `Cicilan 1 · ${tanggalId('2026-11-03')} · Lunas`,
    'Sudah dibayar', 'Sisa tagihan', 'Jatuh tempo cicilan berikutnya']) assert.ok(html.includes(teks), teks);
  assert.ok(!html.includes('Belum dibayar') && !html.includes('Cicilan 2 ·'), 'cicilan yang belum dibayar tidak dicantumkan');
  const note = html.slice(html.indexOf('class="note-isi"'), html.indexOf('class="rekap"'));
  assert.ok(!note.includes('Rp'), note);
});

test('invoice tagihan lain: item sesuai keterangan, cicilan dan jatuh temponya', () => {
  const tagihan = { no_inv: 'SLSH-1', id_penghuni: 'P1', nama: 'Uji', email: null, no_kamar: '5', jenis: 'selisih_kamar', keterangan: 'Upgrade kamar', tanggal: '2026-11-03',
    periode_awal: '2026-11-01', periode_akhir: '2027-02-01', subtotal: 600, diskon: 0, pajak: 0, grand_total: 600 };
  const html = renderInvoiceTagihan(tagihan, { dibayar: 200, sisa: 400, jatuhTempo: '2026-12-05' });
  for (const teks of ['INVOICE', 'SLSH-1', 'Upgrade kamar', 'CICILAN', 'Rp 600', '>3<', 'Jatuh tempo cicilan', tanggalId('2026-12-05')]) assert.ok(html.includes(teks), teks);
});

test('rincian pembayaran hanya untuk cicilan, dan cap LUNAS bila seluruhnya sudah dibayar', () => {
  const riwayat = [{ jenis: 'terima_tagihan', tanggal: '2026-11-03', nominal: 400 }, { jenis: 'terima_tagihan', tanggal: '2026-12-02', nominal: 600 }];
  const penuh = renderInvoiceSewa(inv as never, undefined, { dibayar: 1000, sisa: 0, riwayat });
  for (const teks of ['Cicilan 2', 'Rp 400', 'Rp 600', '>LUNAS<']) assert.ok(penuh.includes(teks), teks);
  // Sekali bayar penuh bukan cicilan.
  assert.ok(!renderInvoiceSewa(inv as never, undefined, { dibayar: 1000, sisa: 0, riwayat: [riwayat[1]] }).includes('Sudah dibayar'));
});

test('invoice sewa pertama yang dipotong DP menampilkan potongan DP walau lunas sekali bayar', () => {
  const riwayat = [{ jenis: 'potong_dp', tanggal: '2026-11-01', nominal: 400 }, { jenis: 'terima_tagihan', tanggal: '2026-11-01', nominal: 600 }];
  const html = renderInvoiceSewa(inv as never, undefined, { dibayar: 1000, sisa: 0, riwayat });
  for (const teks of ['Potong DP', 'Rp 400', 'Rp 600', 'Sudah dibayar', 'Sisa tagihan']) assert.ok(html.includes(teks), teks);
  assert.ok(!html.includes('>LUNAS<') && !html.includes('Cicilan'), 'bukan cicilan, jadi tanpa cap dan label cicilan');
});

test('invoice yang dicicil bertanggal pembayaran terakhir, bukan "-"', () => {
  const html = renderInvoiceSewa({ ...inv, tanggal_pembayaran: null } as never, undefined,
    { dibayar: 400, sisa: 600, riwayat: [{ jenis: 'terima_tagihan', tanggal: '2026-11-01', nominal: 400 }] });
  assert.ok(html.split(tanggalId('2026-11-01')).length > 2, 'tanggal di kepala dokumen dan di tabel');
});
