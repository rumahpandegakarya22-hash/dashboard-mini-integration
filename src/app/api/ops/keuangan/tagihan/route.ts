import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { hariIniIso } from '@/lib/format-tanggal';
import { getActiveTenants } from '@/lib/master';
import { kirimInvoice, kirimKwitansi } from '@/lib/invoice';
import { previewPembayaranSewa } from '@/lib/modules/handlers/pembayaran-sewa-preview';
import { balasanGalat, jagaPenghuni, TANGGAL } from '@/lib/akuntansi/http';
import { AkuntansiError, dalamTransaksi } from '@/lib/akuntansi/posting';
import { saldoTagihan, terbitTagihan, terimaPembayaran, voidKwitansi, voidTagihan } from '@/lib/akuntansi/tagihan';
import { catatDp, periodeBerikutnya, terbitSewa, type RawDp, type RawSewa } from '@/lib/akuntansi/terbit-sewa';
import { kembalikanDepositBaru, terimaDepositBaru } from '@/lib/akuntansi/titipan';

const tanggal = z.string().regex(TANGGAL);
const uang = z.number().int().min(1).max(1_000_000_000);
const lampiranId = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/);
const kas = z.number().int();
const teks = z.string().trim().max(200);
const nol = z.number().int().min(0).default(0);
const sewa = {
  penghuni: teks.min(1), jumlahBulan: z.number().int().min(1).max(36), periodeAwal: tanggal, tanggal,
  diskon: nol, pajak: nol, jumlahDenda: nol, dendaPerUnit: nol
};

const skema = z.discriminatedUnion('aksi', [
  z.object({ aksi: z.literal('hitung_sewa'), ...sewa }),
  z.object({ aksi: z.literal('sewa'), ...sewa, dpInvoice: teks.optional(), bayar: z.object({ id: z.string().uuid(), kas, nominal: uang, lampiranId }).optional() }),
  z.object({ aksi: z.literal('dp'), nama: teks.min(1), noHp: teks.min(1), email: teks.min(1), noKamar: teks.min(1), tglMasuk: tanggal, tanggal, diskon: nol, pajak: nol, kas, lampiranId }),
  z.object({ aksi: z.literal('lain'), id: z.string().uuid(), idPenghuni: teks.min(1), jenis: z.enum(['selisih_kamar', 'tambahan']), nominal: uang, tanggal }),
  z.object({ aksi: z.literal('bayar'), id: z.string().uuid(), tagihanId: z.number().int(), kas, nominal: uang, tanggal, lampiranId }),
  z.object({ aksi: z.literal('void_kwitansi'), transaksiId: teks.min(1), alasan: teks.min(1) }),
  z.object({ aksi: z.literal('void_tagihan'), tagihanId: z.number().int(), alasan: teks.min(1) }),
  z.object({ aksi: z.literal('deposit_terima'), noBooking: teks.min(1), nominal: uang, kas, tanggal, lampiranId }),
  z.object({ aksi: z.literal('deposit_kembali'), kkId: z.number().int(), kas, tanggal, lampiranId })
]);

export async function GET() {
  const user = await jagaPenghuni();
  if (user instanceof NextResponse) return user;
  try {
    const db = turso();
    const q = async (sql: string) => (await db.execute(sql)).rows;
    const [semua, kamar, kwitansi, tenants, akunKas, booking, pengembalian, dpBebas] = await Promise.all([
      saldoTagihan(db),
      q('SELECT id_penghuni, nama, no_kamar FROM occupancy_history'),
      q(`SELECT a.transaksi_id, a.tagihan_id, a.nominal, t.tanggal, t.jenis FROM akt_alokasi a JOIN akt_transaksi t ON t.id = a.transaksi_id
         WHERE NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id) ORDER BY t.tanggal`),
      getActiveTenants(),
      q('SELECT kode, nama FROM akt_akun WHERE kas_bank = 1 AND aktif = 1 ORDER BY kode'),
      q("SELECT no_booking, nama_penyewa, kamar_no, deposit FROM booking WHERE status_booking IN ('Konfirmasi', 'Check-in') ORDER BY kamar_no"),
      q(`SELECT k.id, k.nama_penghuni, k.no_kamar, k.deposit_dikembalikan AS nominal FROM kondisi_kamar k
         WHERE k.status_checkout = 'Disetujui' AND k.deposit_dikembalikan > 0
           AND NOT EXISTS (SELECT 1 FROM akt_transaksi t WHERE t.id = 'DEPKEM-' || k.id) ORDER BY k.id`),
      q('SELECT no_inv, nama, no_kamar, grand_total FROM invoice_dp WHERE id_penghuni IS NULL AND void_pada IS NULL ORDER BY id DESC')
    ]);
    const orang = new Map(kamar.map((r) => [String(r.id_penghuni), r]));
    const penghuni = await Promise.all(tenants.map(async (t) => ({ id: t.id, label: t.label, kamar: t.kamar, periodeBerikutnya: await periodeBerikutnya(db, t.id) })));
    return NextResponse.json({
      // Tagihan terbuka dulu; yang sudah selesai cukup 50 terakhir.
      tagihan: [...semua.filter((t) => t.sisa > 0 && !t.voidPada), ...semua.filter((t) => t.sisa === 0 || t.voidPada).reverse().slice(0, 50)]
        .map((t) => ({ ...t, nama: String(orang.get(t.idPenghuni)?.nama ?? t.idPenghuni), noKamar: String(orang.get(t.idPenghuni)?.no_kamar ?? '-') })),
      kwitansi: kwitansi.map((r) => ({ transaksiId: String(r.transaksi_id), tagihanId: Number(r.tagihan_id), nominal: Number(r.nominal), tanggal: String(r.tanggal), jenis: String(r.jenis) })),
      penghuni,
      akunKas: akunKas.map((r) => ({ kode: Number(r.kode), nama: String(r.nama) })),
      booking: booking.map((r) => ({ noBooking: String(r.no_booking), nama: String(r.nama_penyewa ?? ''), kamar: String(r.kamar_no ?? ''), deposit: Number(r.deposit ?? 0) })),
      pengembalian: pengembalian.map((r) => ({ id: Number(r.id), nama: String(r.nama_penghuni ?? ''), kamar: String(r.no_kamar), nominal: Number(r.nominal) })),
      dpBebas: dpBebas.map((r) => ({ noInv: String(r.no_inv), nama: String(r.nama), kamar: String(r.no_kamar), nominal: Number(r.grand_total) }))
    });
  } catch (e) {
    return balasanGalat(e);
  }
}

/** Angka invoice dari hitungan yang sama dengan form lama. Galat hitungan adalah salah isian. */
async function hitung(values: Record<string, unknown>) {
  try {
    return await previewPembayaranSewa(values, {} as Parameters<typeof previewPembayaranSewa>[1]);
  } catch (e) {
    throw new AkuntansiError('INVALID', e instanceof Error ? e.message : 'Isian tidak valid.');
  }
}

export async function POST(req: NextRequest) {
  const user = await jagaPenghuni();
  if (user instanceof NextResponse) return user;
  const p = skema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: 'Isian belum lengkap atau tidak sesuai.', kode: 'INVALID' }, { status: 400 });
  const d = p.data;
  const db = turso();
  const oleh = user.username;
  const hariIni = hariIniIso();
  const audit = { user, moduleId: 'keuangan-tagihan', requestId: `tagihan-${d.aksi}-${Date.now()}`, action: 'CREATE' as const, target: 'Turso → akt_tagihan' };
  try {
    if ('tanggal' in d && d.tanggal > hariIni) throw new AkuntansiError('INVALID', 'Tanggal tidak boleh melewati hari ini.');
    let hasil: object = {};
    if (d.aksi === 'hitung_sewa' || d.aksi === 'sewa') {
      const h = await hitung({
        jenisPembayaran: 'Sewa', penghuni: d.penghuni, jumlahBulan: d.jumlahBulan, periodeAwalSewa: d.periodeAwal, tanggalBayar: d.tanggal,
        diskon: d.diskon, pajak: d.pajak, jumlahDenda: d.jumlahDenda, biayaDendaPerUnit: d.dendaPerUnit
      });
      const raw = h.raw as unknown as RawSewa;
      if (d.aksi === 'hitung_sewa') return NextResponse.json({ noInv: raw.noInv, total: raw.grandTotal, rincian: h.fields });
      const tenant = (await getActiveTenants()).find((t) => t.label === d.penghuni);
      if (!tenant) throw new AkuntansiError('INVALID', 'Penghuni tidak ditemukan.');
      hasil = await terbitSewa(db, raw, { idPenghuni: tenant.id, oleh, tanggal: d.tanggal, hariIni, dp: d.dpInvoice, bayar: d.bayar });
      hasil = { ...hasil, email: (await kirimInvoice(raw.noInv, 'Sewa')).pesan };
    } else if (d.aksi === 'dp') {
      const h = await hitung({
        jenisPembayaran: 'DP', namaDp: d.nama, noHpDp: d.noHp, emailDp: d.email, kamarDp: d.noKamar, tglMasukDp: d.tglMasuk,
        tanggalBayar: d.tanggal, diskon: d.diskon, pajak: d.pajak
      });
      const raw = h.raw as unknown as RawDp;
      await catatDp(db, raw, { oleh, tanggal: d.tanggal, kas: d.kas, lampiranId: d.lampiranId });
      hasil = { email: (await kirimInvoice(raw.noInv, 'DP')).pesan };
    } else if (d.aksi === 'lain') {
      const o = (await db.execute({ sql: 'SELECT no_kamar FROM occupancy_history WHERE id_penghuni = ?', args: [d.idPenghuni] })).rows[0];
      if (!o) throw new AkuntansiError('INVALID', 'Penghuni tidak ditemukan.');
      await dalamTransaksi(db, (tx) => terbitTagihan(tx, {
        nomor: `LAIN-${d.id.slice(0, 8)}`, idPenghuni: d.idPenghuni, noKamar: String(o.no_kamar), jenis: d.jenis, sewa: d.nominal, tanggal: d.tanggal, oleh
      }));
    } else if (d.aksi === 'bayar') {
      const r = await terimaPembayaran(db, { ...d, oleh, hariIni });
      const inv = (await db.execute({ sql: 'SELECT nomor, invoice_sewa_id FROM akt_tagihan WHERE id = ?', args: [d.tagihanId] })).rows[0];
      hasil = { ...r, email: !r.sudahAda && inv?.invoice_sewa_id != null ? (await kirimKwitansi(String(inv.nomor), d.id)).pesan : undefined };
    } else if (d.aksi === 'void_kwitansi') {
      await voidKwitansi(db, { transaksiId: d.transaksiId, alasan: d.alasan, oleh, hariIni });
    } else if (d.aksi === 'void_tagihan') {
      await voidTagihan(db, { tagihanId: d.tagihanId, alasan: d.alasan, oleh, hariIni });
    } else if (d.aksi === 'deposit_terima') {
      await terimaDepositBaru(db, { ...d, oleh });
    } else {
      await kembalikanDepositBaru(db, { ...d, oleh });
    }
    await writeAudit({ ...audit, newData: d, status: 'sukses' });
    return NextResponse.json({ ok: true, ...hasil });
  } catch (e) {
    if (!(e instanceof AkuntansiError)) await writeAudit({ ...audit, status: 'gagal', error: String(e) });
    return balasanGalat(e);
  }
}
