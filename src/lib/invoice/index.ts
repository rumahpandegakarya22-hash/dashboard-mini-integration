import { kirimEmail } from '../core/email';
import { getCcInvoice } from '../app-config';
import { arsipkanInvoice } from './arsip';
import { getInvoiceDp, getInvoiceSewa, getInvoiceTagihan } from './data';
import { htmlKePdf } from './pdf';
import { renderInvoiceDp, renderInvoiceSewa, renderInvoiceTagihan, renderKwitansi, tanggalId, type StatusBayar } from './template';
import { turso } from '../core/turso';
import { bukuBaru } from '../laporan/sumber';
import { MEREK } from '@/config/merek';

export type HasilKirimInvoice = { terkirim: boolean; email?: string; pesan: string };

/** Aturan pemilik: dokumen baru keluar kalau sudah ada pembayaran; sebelum itu tagihan hanya tercatat. */
const BELUM_DIBAYAR: HasilKirimInvoice = { terkirim: false, pesan: 'Belum ada pembayaran, jadi invoice belum dikirim.' };

/**
 * Ambil invoice dari Turso → render HTML → ubah jadi PDF → kirim sebagai
 * lampiran email. Menggantikan pemanggilan Web App Apps Script; tidak ada
 * layanan luar selain Gmail API.
 *
 * Sengaja TIDAK melempar error: pemanggilnya (submit pembayaran) memperlakukan
 * pengiriman invoice sebagai best-effort — pembayaran tetap tercatat walau email gagal.
 */
export async function kirimInvoice(
  noInv: string,
  jenis: 'DP' | 'Sewa',
  opts: { revisi?: boolean; batal?: { alasan: string } } = {}
): Promise<HasilKirimInvoice> {
  try {
    const inv = jenis === 'Sewa' ? await getInvoiceSewa(noInv) : await getInvoiceDp(noInv);
    if (!inv) {
      return { terkirim: false, pesan: `Invoice ${noInv} tidak ditemukan di database — invoice tidak dikirim.` };
    }
    if (!inv.email) {
      return { terkirim: false, pesan: `Email penghuni ${inv.nama} kosong di database — invoice tidak dikirim.` };
    }

    const alasanBatal = opts.batal?.alasan ?? undefined;
    const saldo = jenis === 'Sewa' && bukuBaru() ? await saldoInvoice(noInv) : undefined;
    if (saldo?.dibayar === 0 && !opts.batal) return BELUM_DIBAYAR;
    const html = jenis === 'Sewa' ? renderInvoiceSewa(inv as any, alasanBatal, saldo) : renderInvoiceDp(inv as any, alasanBatal);
    const pdf = await htmlKePdf(html);
    // Format: NoInv-IdPenghuni-NamaLengkap.pdf (karakter tidak sah diganti '-')
    const sanitize = (v: string) => String(v ?? '').replace(/[/\\:*?"<>|]+/g, '-').trim();
    const bagian = [sanitize(inv.no_inv), sanitize(inv.id_penghuni ?? ''), sanitize(inv.nama)].filter(Boolean).join('-');
    const namaFile = `${bagian}${opts.batal ? '-VOID' : ''}.pdf`;

    await kirimEmail({
      to: inv.email,
      subject: `${opts.batal ? 'DIBATALKAN ' : opts.revisi ? 'REVISI ' : ''}Invoice ${jenis} ${MEREK.namaLengkap} — ${inv.no_inv}`,
      html: badanEmail(
        inv.nama,
        jenis === 'Sewa' ? (inv as any).periode_awal : null,
        jenis === 'Sewa' ? (inv as any).periode_akhir : null,
        !!opts.revisi,
        opts.batal?.alasan,
        saldo?.sisa
      ),
      lampiran: [{ namaFile, mime: 'application/pdf', isi: pdf }],
      cc: await getCcInvoice()
    });

    // Arsip setelah email: penghuni lebih penting daripada salinan internal.
    const peringatanArsip = await arsipkanInvoice(jenis, noInv, !!opts.batal, namaFile, pdf);

    return {
      terkirim: true,
      email: inv.email,
      pesan: `Invoice ${inv.no_inv} terkirim ke ${inv.email}.${peringatanArsip ? ` ${peringatanArsip}` : ''}`
    };
  } catch (e: any) {
    console.error('[invoice] gagal kirim:', e?.message);
    return { terkirim: false, pesan: `Gagal mengirim invoice: ${e?.message || 'unknown error'} — kirim ulang dari menu invoice.` };
  }
}

async function saldoInvoice(noInv: string): Promise<StatusBayar | undefined> {
  const db = turso();
  const r = (await db.execute({ sql: 'SELECT tagihan_id, dibayar, sisa, jatuh_tempo_cicilan AS jt FROM akt_tagihan_saldo WHERE nomor = ?', args: [noInv] })).rows[0];
  if (!r) return undefined;
  const c = await db.execute({ sql: 'SELECT jenis, tanggal, nominal FROM akt_cicilan WHERE nomor = ? ORDER BY id', args: [noInv] });
  const j = await db.execute({ sql: 'SELECT ke, nominal, jatuh_tempo FROM akt_jadwal_cicilan WHERE tagihan_id = ? ORDER BY ke', args: [r.tagihan_id] });
  return {
    dibayar: Number(r.dibayar), sisa: Number(r.sisa), jatuhTempo: r.jt == null ? null : String(r.jt),
    riwayat: c.rows.map((x) => ({ jenis: String(x.jenis), tanggal: String(x.tanggal), nominal: Number(x.nominal) })),
    jadwal: j.rows.map((x) => ({ ke: Number(x.ke), nominal: Number(x.nominal), jatuhTempo: String(x.jatuh_tempo) }))
  };
}

/** Invoice listrik, selisih kamar, dan tagihan lain. Tidak pernah melempar, sama seperti kirimInvoice. */
export async function kirimInvoiceTagihan(nomor: string): Promise<HasilKirimInvoice> {
  try {
    const inv = await getInvoiceTagihan(nomor);
    const saldo = await saldoInvoice(nomor);
    if (!inv || !saldo) return { terkirim: false, pesan: `Invoice ${nomor} tidak ditemukan — tidak dikirim.` };
    if (saldo.dibayar === 0) return BELUM_DIBAYAR;
    if (!inv.email) return { terkirim: false, pesan: `Email penghuni ${inv.nama} kosong di database — invoice tidak dikirim.` };
    const pdf = await htmlKePdf(renderInvoiceTagihan(inv, saldo));
    await kirimEmail({
      to: inv.email,
      subject: `Invoice ${MEREK.namaLengkap} — ${nomor}`,
      html: badanEmail(inv.nama, inv.periode_awal, inv.periode_akhir, false, undefined, saldo.sisa),
      lampiran: [{ namaFile: `${nomor.replace(/[/\\:*?"<>|]+/g, '-')}.pdf`, mime: 'application/pdf', isi: pdf }],
      cc: await getCcInvoice()
    });
    return { terkirim: true, email: inv.email, pesan: `Invoice ${nomor} terkirim ke ${inv.email}.` };
  } catch (e) {
    console.error('[invoice] gagal kirim:', e);
    return { terkirim: false, pesan: 'Gagal mengirim invoice; tagihan tetap tercatat.' };
  }
}

/** Kwitansi satu pembayaran; sekaligus dokumen lunas bila ini yang terakhir. Tidak pernah melempar. */
export async function kirimKwitansi(noInv: string, transaksiId: string): Promise<HasilKirimInvoice> {
  try {
    const inv = (await getInvoiceSewa(noInv)) ?? (await getInvoiceTagihan(noInv));
    const saldo = await saldoInvoice(noInv);
    const r = (await turso().execute({
      sql: `SELECT t.tanggal,
                   (SELECT COUNT(*) FROM akt_alokasi x JOIN akt_transaksi xt ON xt.id = x.transaksi_id
                    WHERE x.tagihan_id = a.tagihan_id AND xt.jenis = 'terima_tagihan' AND x.id <= a.id) AS ke
            FROM akt_alokasi a JOIN akt_transaksi t ON t.id = a.transaksi_id JOIN akt_tagihan g ON g.id = a.tagihan_id
            WHERE a.transaksi_id = ? AND g.nomor = ?`,
      args: [transaksiId, noInv]
    })).rows[0];
    if (!inv || !saldo || !r) return { terkirim: false, pesan: 'Kwitansi tidak dikirim: invoice tidak ditemukan.' };
    if (!inv.email) return { terkirim: false, pesan: `Email penghuni ${inv.nama} kosong di database — kwitansi tidak dikirim.` };
    const nomor = `${noInv}-K${r.ke}`; // sama dengan nomor di jurnal dan daftar tagihan
    const pdf = await htmlKePdf(renderKwitansi(inv, saldo, { nomor, tanggal: String(r.tanggal), ke: Number(r.ke) }));
    await kirimEmail({
      to: inv.email,
      subject: `Kwitansi ${MEREK.namaLengkap} — ${nomor}`,
      html: `<p>Halo Kak ${escHtml(inv.nama)}, terlampir kwitansi pembayaran untuk invoice ${escHtml(noInv)}.</p><p>Salam,<br>Pengelola ${MEREK.namaLengkap}</p>`,
      lampiran: [{ namaFile: `${nomor.replace(/[/\\:*?"<>|]+/g, '-')}.pdf`, mime: 'application/pdf', isi: pdf }],
      cc: await getCcInvoice()
    });
    // Arsip invoice sewa selalu berisi dokumen terakhir; tanpa ini yang dibayar belakangan tidak pernah terarsip.
    const peringatan = 'jumlah_bulan' in inv ? await arsipkanInvoice('Sewa', noInv, false, `${nomor.replace(/[/\\:*?"<>|]+/g, '-')}.pdf`, pdf) : undefined;
    return { terkirim: true, email: inv.email, pesan: `Kwitansi ${nomor} terkirim ke ${inv.email}.${peringatan ? ` ${peringatan}` : ''}` };
  } catch (e) {
    console.error('[kwitansi] gagal kirim:', e);
    return { terkirim: false, pesan: 'Gagal mengirim kwitansi; pembayaran tetap tercatat.' };
  }
}

/**
 * Badan email — sekadar pengantar, karena invoicenya ada di lampiran PDF.
 * Kalimat periode hanya muncul untuk invoice Sewa; DP tidak punya periode.
 */
function badanEmail(nama: string, periodeAwal: string | null, periodeAkhir: string | null, revisi: boolean, alasanBatal?: string, sisa?: number): string {
  const periode =
    periodeAwal && periodeAkhir
      ? ` untuk periode ${tanggalId(periodeAwal)} s.d ${tanggalId(periodeAkhir)}`
      : '';

  return `<!DOCTYPE html><html lang="id"><body style="margin:0;padding:0;">
  <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#3a3635;max-width:560px;padding:16px;">
    <p style="margin:0 0 16px;">Halo Kak ${escHtml(nama)} !</p>
    <p style="margin:0 0 16px;">${
      alasanBatal !== undefined
        ? `Invoice${escHtml(periode)} dibatalkan oleh pengelola (alasan: ${escHtml(alasanBatal)}). Terlampir salinan invoice bertanda DIBATALKAN; mohon abaikan invoice tersebut. Bila ada pertanyaan, silakan hubungi kami.`
        : revisi
        ? `Ada penyesuaian data pada invoice Kakak. Terlampir invoice revisi${escHtml(periode)}; mohon gunakan invoice ini dan abaikan invoice sebelumnya.`
        : sisa
        ? `Terlampir tagihan${escHtml(periode)} dengan sisa Rp ${sisa.toLocaleString('id-ID')}. Mohon diselesaikan ya, Kak.`
        : `Terima kasih atas pembayarannya ya! Terlampir invoice resmi${escHtml(periode)}. Mohon disimpan ya, Kak, siapa tahu suatu saat dibutuhkan.`
    }</p>
    <p style="margin:0;">Salam,<br>Pengelola ${MEREK.namaLengkap}</p>
  </div>
</body></html>`;
}

function escHtml(v: string): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
