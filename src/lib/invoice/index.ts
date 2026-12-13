import { kirimEmail } from '../core/email';
import { getCcInvoice } from '../app-config';
import { arsipkanInvoice } from './arsip';
import { getInvoiceDp, getInvoiceSewa } from './data';
import { htmlKePdf } from './pdf';
import { renderInvoiceDp, renderInvoiceSewa, tanggalId } from './template';
import { MEREK } from '@/config/merek';

export type HasilKirimInvoice = { terkirim: boolean; email?: string; pesan: string };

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
    const html = jenis === 'Sewa' ? renderInvoiceSewa(inv as any, alasanBatal) : renderInvoiceDp(inv as any, alasanBatal);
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
        opts.batal?.alasan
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

/**
 * Badan email — sekadar pengantar, karena invoicenya ada di lampiran PDF.
 * Kalimat periode hanya muncul untuk invoice Sewa; DP tidak punya periode.
 */
function badanEmail(nama: string, periodeAwal: string | null, periodeAkhir: string | null, revisi: boolean, alasanBatal?: string): string {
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
        : `Terima kasih atas pembayarannya ya! Terlampir invoice resmi${escHtml(periode)}. Mohon disimpan ya, Kak, siapa tahu suatu saat dibutuhkan.`
    }</p>
    <p style="margin:0;">Salam,<br>Pengelola ${MEREK.namaLengkap}</p>
  </div>
</body></html>`;
}

function escHtml(v: string): string {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
