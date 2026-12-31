import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { itemTanpaFoto } from '@/lib/foto-kondisi';
import { ambilUploadNonaktif, PRE_CHECKIN } from '@/lib/upload-wajib';
import { MEREK } from '@/config/merek';
import { tautanUnggahan } from '@/lib/url-berkas';

const ALLOWED_ROLES = ['owner', 'operasional'] as const;

function canAccess(role: string): boolean {
  return (ALLOWED_ROLES as readonly string[]).includes(role);
}

// 26 item column names for _awal
const ITEM_COLS_AWAL = Array.from({ length: 26 }, (_, i) => `item${String(i + 1).padStart(2, '0')}_awal`);

export async function GET() {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  }

  const itemSelect = ITEM_COLS_AWAL.map((c) => `kk.${c}`).join(', ');

  const result = await turso().execute({
    // id_penghuni baru dibuat trigger saat Check-in; sebelum itu inspeksi dikunci pakai no_booking.
    sql: `SELECT b.no_booking, COALESCE(NULLIF(b.id_penghuni, ''), b.no_booking) AS id_penghuni,
                 b.nama_penyewa, b.kamar_no, b.tgl_masuk, b.no_hp,
                 kk.id as kk_id, kk.status_checkin,
                 ${itemSelect},
                 kk.catatan_awal, kk.tanggal_cek_awal, kk.pic
          FROM booking b
          LEFT JOIN kondisi_kamar kk ON kk.id = (
            SELECT MAX(k2.id) FROM kondisi_kamar k2
            WHERE k2.id_penghuni = COALESCE(NULLIF(b.id_penghuni, ''), b.no_booking))
          WHERE b.status_booking = 'Konfirmasi'
          ORDER BY b.tgl_masuk ASC`,
    args: [],
  });

  return NextResponse.json({ data: result.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
  }

  type ItemKey = `item${string}`;
  const body = await req.json() as {
    kk_id?: number | null;
    id_penghuni: string;
    no_kamar: number;
    nama_penghuni: string;
    items: Record<ItemKey, string>;
    catatan_awal: string;
    tanggal_cek_awal: string;
    pic: string;
    fotos?: string[];
    item_fotos?: { item_no: number; url: string }[];
  };

  const {
    kk_id,
    id_penghuni,
    no_kamar,
    nama_penghuni,
    items,
    catatan_awal,
    tanggal_cek_awal,
    pic,
    fotos,
    item_fotos,
  } = body;

  if ([...(fotos ?? []), ...(item_fotos ?? []).map((f) => f?.url)].some((u) => u && !tautanUnggahan(String(u)))) {
    return NextResponse.json({ error: 'Foto/tautan harus berkas hasil unggahan aplikasi.' }, { status: 400 });
  }

  const VALID_KONDISI = new Set(['Baik', 'Perlu Perbaikan', 'Rusak', 'N/A']);
  for (const val of Object.values(items)) {
    if (!VALID_KONDISI.has(val)) {
      return NextResponse.json({ error: 'Nilai item kondisi tidak valid.' }, { status: 400 });
    }
  }

  // Build item args in order item01..item26
  const itemArgs = ITEM_COLS_AWAL.map((col) => {
    const key = col.replace('_awal', '') as ItemKey;
    return items[key] ?? 'Baik';
  });

  const fotoWajib = !(await ambilUploadNonaktif()).has(PRE_CHECKIN);
  if (fotoWajib && !fotos?.some((u) => String(u ?? '').trim())) {
    return NextResponse.json({ error: 'Foto kamar wajib diunggah.' }, { status: 400 });
  }

  const tanpaFoto = itemTanpaFoto(items, item_fotos);
  if (fotoWajib && tanpaFoto.length > 0) {
    return NextResponse.json({ error: `Foto wajib untuk ${tanpaFoto.length} item checklist yang belum difoto (nomor ${tanpaFoto.join(', ')}).` }, { status: 400 });
  }

  let kondisiKamarId: number;

  if (kk_id != null) {
    const res = await turso().execute({
      sql: `UPDATE kondisi_kamar SET
              ${ITEM_COLS_AWAL.map((c) => `${c}=?`).join(', ')},
              catatan_awal=?, tanggal_cek_awal=?, pic=?,
              status_checkin='Menunggu', updated_at=CURRENT_TIMESTAMP
            WHERE id=? AND status_checkin NOT IN ('Menunggu','Disetujui')`,
      args: [...itemArgs, catatan_awal, tanggal_cek_awal, pic, kk_id],
    });

    if (res.rowsAffected === 0) {
      return NextResponse.json({ error: 'Sudah diajukan atau disetujui' }, { status: 409 });
    }
    kondisiKamarId = kk_id;
  } else {
    const id_kamar = `${MEREK.awalanId}-${no_kamar}`;
    const res = await turso().execute({
      sql: `INSERT INTO kondisi_kamar
              (id_kamar, no_kamar, id_penghuni, nama_penghuni,
               ${ITEM_COLS_AWAL.join(', ')},
               catatan_awal, tanggal_cek_awal, pic, status_checkin, created_at, updated_at)
            VALUES (?, ?, ?, ?, ${ITEM_COLS_AWAL.map(() => '?').join(', ')}, ?, ?, ?, 'Menunggu', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      args: [id_kamar, no_kamar, id_penghuni, nama_penghuni, ...itemArgs, catatan_awal, tanggal_cek_awal, pic],
    });
    kondisiKamarId = Number(res.lastInsertRowid);
  }

  // Foto per-item (fase awal). Hapus foto awal per-item lama supaya tidak dobel saat re-submit.
  if (item_fotos && item_fotos.length > 0) {
    await turso().execute({
      sql: `DELETE FROM kondisi_kamar_foto WHERE kondisi_kamar_id=? AND fase='awal' AND item_no IS NOT NULL`,
      args: [kondisiKamarId],
    });
    for (const f of item_fotos) {
      if (!f?.url || !(f.item_no >= 1 && f.item_no <= 26)) continue;
      await turso().execute({
        sql: `INSERT INTO kondisi_kamar_foto (kondisi_kamar_id, fase, item_no, url, created_at)
              VALUES (?, 'awal', ?, ?, CURRENT_TIMESTAMP)`,
        args: [kondisiKamarId, f.item_no, f.url],
      });
    }
  }

  // Insert foto jika ada (item_no NULL = foto umum kamar, bukan per-item)
  if (fotos && fotos.length > 0) {
    for (const url of fotos) {
      await turso().execute({
        sql: `INSERT INTO kondisi_kamar_foto (kondisi_kamar_id, fase, item_no, url, created_at)
              VALUES (?, 'awal', NULL, ?, CURRENT_TIMESTAMP)`,
        args: [kondisiKamarId, url],
      });
    }
  }

  return NextResponse.json({ ok: true, id: kondisiKamarId });
}
