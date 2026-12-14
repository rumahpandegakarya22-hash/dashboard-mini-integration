import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderInvoiceSewa, renderKwitansi } from './template';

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
  const cicil = renderInvoiceSewa(inv as never, undefined, { dibayar: 400, sisa: 600 });
  assert.ok(cicil.includes('CICILAN'));
  assert.ok(cicil.includes('Rp 600'));
});

test('kwitansi memuat nomor, nominal, dan sisa', () => {
  const html = renderKwitansi(inv as never, { nomor: 'INV-1-B1', nominal: 400, tanggal: '2026-11-03', sisa: 600 });
  for (const teks of ['KWITANSI', 'INV-1-B1', 'Rp 400', 'Rp 600']) assert.ok(html.includes(teks), teks);
});
