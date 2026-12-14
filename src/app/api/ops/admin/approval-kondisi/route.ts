import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { hitungTunggakan } from '@/lib/tunggakan';
import { jurnalPotongan } from '@/lib/deposit';
import { potongCheckout } from '@/lib/akuntansi/titipan';
import { bukuBaru } from '@/lib/laporan/sumber';
import { dalamTransaksi } from '@/lib/koreksi';
import { checkinSetelahInspeksi, checkoutSetelahInspeksi } from '@/lib/otomasi-inspeksi';

const ALLOWED_ROLES = ['owner', 'admin'] as const;

function canAccess(role: string): boolean {
  return (ALLOWED_ROLES as readonly string[]).includes(role);
}

const tanggalCek = (v: unknown) => String(v ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);

const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
const ITEM_NUMS = Array.from({ length: 26 }, (_, i) => String(i + 1).padStart(2, '0'));

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const fase = searchParams.get('fase');
  if (fase !== 'awal' && fase !== 'akhir') {
    return NextResponse.json({ error: 'Parameter fase harus awal atau akhir' }, { status: 400 });
  }

  let sql: string;
  if (fase === 'awal') {
    const itemCols = ITEM_NUMS.map((n) => `kk.item${n}_awal`).join(', ');
    sql = `SELECT kk.id, kk.id_penghuni, kk.nama_penghuni, kk.no_kamar, kk.pic,
                  kk.tanggal_cek_awal, kk.status_checkin,
                  ${itemCols},
                  kk.catatan_awal,
                  GROUP_CONCAT(f.url, '|') as foto_urls
           FROM kondisi_kamar kk
           LEFT JOIN kondisi_kamar_foto f ON f.kondisi_kamar_id = kk.id AND f.fase = 'awal'
           WHERE kk.status_checkin = 'Menunggu'
           GROUP BY kk.id
           ORDER BY kk.tanggal_cek_awal ASC`;
  } else {
    const itemCols = ITEM_NUMS.map((n) => `kk.item${n}_akhir`).join(', ');
    sql = `SELECT kk.id, kk.id_penghuni, kk.nama_penghuni, kk.no_kamar, kk.pic,
                  kk.tanggal_cek_akhir, kk.status_checkout,
                  ${itemCols},
                  kk.catatan_akhir,
                  kk.deposit_dikembalikan, kk.catatan_deposit,
                  (SELECT b.deposit FROM booking b WHERE b.id_penghuni = kk.id_penghuni
                   ORDER BY b.tanggal_booking DESC LIMIT 1) AS deposit_nominal,
                  GROUP_CONCAT(f.url, '|') as foto_urls
           FROM kondisi_kamar kk
           LEFT JOIN kondisi_kamar_foto f ON f.kondisi_kamar_id = kk.id AND f.fase = 'akhir'
           WHERE kk.status_checkout = 'Menunggu'
           GROUP BY kk.id
           ORDER BY kk.tanggal_cek_akhir ASC`;
  }

  const result = await turso().execute({ sql, args: [] });
  if (fase === 'awal') return NextResponse.json({ data: result.rows });
  const data = await Promise.all(result.rows.map(async (r) => ({
    ...r,
    tunggakan: await hitungTunggakan(String(r.id_penghuni ?? ''), tanggalCek(r.tanggal_cek_akhir)),
  })));
  return NextResponse.json({ data });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  }

  const body = await req.json() as {
    id?: number;
    fase?: 'awal' | 'akhir';
    action?: 'setujui' | 'tolak';
    deposit_dikembalikan?: number;
    catatan_deposit?: string;
  };
  const { id, fase, action } = body;

  if (!id || (fase !== 'awal' && fase !== 'akhir') || (action !== 'setujui' && action !== 'tolak')) {
    return NextResponse.json({ error: 'Parameter tidak lengkap' }, { status: 400 });
  }

  const newStatus = action === 'setujui' ? 'Disetujui' : 'Ditolak';
  const by = user.name;

  let sql: string;
  if (fase === 'awal') {
    sql = `UPDATE kondisi_kamar
           SET status_checkin = ?, approved_checkin_by = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND status_checkin = 'Menunggu'`;
  } else {
    sql = `UPDATE kondisi_kamar
           SET status_checkout = ?, approved_checkout_by = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND status_checkout = 'Menunggu'`;
  }

  let args: (string | number | null)[] = [newStatus, by, id];

  let ringkasanDeposit = '';
  let potongan: Parameters<typeof jurnalPotongan>[1] | null = null;
  let baru: Parameters<typeof potongCheckout>[1] | null = null;

  /* Check-out disetujui = keputusan deposit ikut disimpan. Nominal deposit dibaca dari
     database, bukan dari klien, supaya pengembalian tidak bisa melebihi deposit asli. */
  if (fase === 'akhir' && action === 'setujui') {
    const dep = await turso().execute({
      sql: `SELECT COALESCE((SELECT b.deposit FROM booking b WHERE b.id_penghuni = kk.id_penghuni
                             ORDER BY b.tanggal_booking DESC LIMIT 1), 0) AS deposit,
                   kk.id_penghuni, kk.tanggal_cek_akhir
            FROM kondisi_kamar kk WHERE kk.id = ?`,
      args: [id],
    });
    if (dep.rows.length === 0) return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    const deposit = Number(dep.rows[0].deposit ?? 0);

    const dikembalikan = deposit > 0 ? Math.round(Number(body.deposit_dikembalikan ?? deposit)) : 0;
    if (!Number.isFinite(dikembalikan) || dikembalikan < 0 || dikembalikan > deposit) {
      return NextResponse.json({ error: `Pengembalian deposit harus antara Rp0 dan Rp${deposit.toLocaleString('id-ID')}.` }, { status: 400 });
    }
    const catatanDeposit = String(body.catatan_deposit ?? '').trim().slice(0, 300);
    if (dikembalikan < deposit && catatanDeposit.length < 5) {
      return NextResponse.json({ error: 'Alasan potongan deposit wajib diisi (minimal 5 karakter).' }, { status: 400 });
    }

    // Tunggakan dipotong dari nominal yang diputuskan admin, paling kecil Rp0.
    const t = await hitungTunggakan(String(dep.rows[0].id_penghuni ?? ''), tanggalCek(dep.rows[0].tanggal_cek_akhir));
    const potong = Math.min(dikembalikan, t.total);
    const catatan = potong > 0
      ? [catatanDeposit, `Potong tunggakan ${rupiah(potong)} (sewa ${rupiah(t.sewa)}, denda ${rupiah(t.denda)}).`].filter(Boolean).join(' ')
      : catatanDeposit;

    sql = `UPDATE kondisi_kamar
           SET status_checkout = ?, approved_checkout_by = ?, deposit_dikembalikan = ?, catatan_deposit = ?,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = ? AND status_checkout = 'Menunggu'`;
    args = [newStatus, by, dikembalikan - potong, catatan || null, id];
    if (bukuBaru()) {
      baru = {
        kkId: id, idPenghuni: String(dep.rows[0].id_penghuni ?? ''), tanggal: tanggalCek(dep.rows[0].tanggal_cek_akhir), oleh: by,
        prorata: t.prorata ?? 0, potong: deposit > 0 ? potong : 0, kerusakan: deposit > 0 ? deposit - dikembalikan : 0,
      };
    } else if (deposit > 0) {
      const sewa = Math.min(potong, t.sewa);
      potongan = {
        kkId: id, idPenghuni: String(dep.rows[0].id_penghuni ?? ''), tanggal: tanggalCek(dep.rows[0].tanggal_cek_akhir),
        sewa, denda: potong - sewa, kerusakan: deposit - dikembalikan,
      };
    }
    if (t.total > 0) {
      ringkasanDeposit = ` Tunggakan ${rupiah(t.total)}, dipotong dari deposit ${rupiah(potong)}, sisa belum dibayar ${rupiah(t.total - potong)}. Deposit dikembalikan ${rupiah(dikembalikan - potong)}.`;
    }
  }

  // Status dan jurnal potongan disimpan bersama: gagal salah satu, batal semua.
  const berubah = await dalamTransaksi(async (tx) => {
    const r = await tx.execute({ sql, args });
    if (r.rowsAffected > 0 && potongan) await jurnalPotongan(tx, potongan);
    if (r.rowsAffected > 0 && baru) await potongCheckout(tx, baru);
    return r.rowsAffected;
  });
  if (berubah === 0) {
    return NextResponse.json({ error: 'Bukan status Menunggu' }, { status: 409 });
  }

  if (action !== 'setujui') return NextResponse.json({ ok: true });
  // Approval sudah tersimpan; kegagalan otomasi hanya jadi pesan, bisa diulang lewat Daftar Booking / Checkout.
  let pesan: string;
  try {
    pesan = fase === 'awal' ? await checkinSetelahInspeksi(id) : await checkoutSetelahInspeksi(id, user);
  } catch (e) {
    console.error('[approval-kondisi] otomasi gagal:', e instanceof Error ? e.message : e);
    pesan = fase === 'awal'
      ? 'Disetujui, tapi check-in otomatis gagal. Selesaikan lewat Daftar Booking.'
      : 'Disetujui, tapi checkout otomatis gagal. Selesaikan lewat modul Checkout.';
  }
  return NextResponse.json({ ok: true, pesan: pesan + ringkasanDeposit });
}
