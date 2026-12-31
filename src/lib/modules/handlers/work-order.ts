import { ASAL_PENGAJUAN } from '../../core/roles';
import { turso } from '../../core/turso';
import { normalizeRoomId, parseDateISO, required } from '../../core/validate';
import { pastikanSkema, sinkronMaintenanceWo } from '../../kamar-maintenance';
import type { SubmitHandler } from '../types';
import { tautanUnggahan } from '@/lib/url-berkas';

// Kategori work order = jenis pekerjaan (bukan kategori teknis perawatan yang dipakai untuk pelaporan).
const KATEGORI = ['Pekerjaan', 'Dokumen', 'Keuangan', 'Laporan'];
const TUJUAN_SEMUA = ['Admin', 'Finance', 'Owner', 'Cleaning', 'Maintenance', 'Inspeksi', 'Sales', 'Marketing'];
const PRIORITAS = ['Tinggi', 'Sedang', 'Rendah', 'Darurat'];

/**
 * Work Order (Mini App Improvement §2) → Turso work_orders, status awal Pending.
 * Muncul di joblist + notif divisi tujuan di home. Satu factory utk semua divisi
 * asal — beda hanya divisi_asal & pilihan tujuan valid.
 */
function makeWorkOrderHandler(
  asal: 'Inspeksi' | 'Cleaning' | 'Admin' | 'Owner' | 'Pengajuan', tujuanValid: string[], kategoriValid: string[] = KATEGORI
): SubmitHandler {
  return async (values, ctx) => {
    const divisiAsal = asal === 'Pengajuan' ? ASAL_PENGAJUAN[ctx.user.role]
      : asal === 'Admin' && ['finance', 'sales', 'marketing'].includes(ctx.user.role) ? ASAL_PENGAJUAN[ctx.user.role] : asal;
    if (!divisiAsal) throw new Error('Role ini tidak bisa mengajukan ke Owner.');
    const tanggalInput = parseDateISO(String(values.tanggalInput ?? ''));
    const petugas = required(values.petugas, 'Petugas');
    const lokasiItem = required(values.lokasiItem, 'Lokasi/Item');
    const kategori = required(values.kategori, 'Kategori');
    const deskripsi = required(values.deskripsi, 'Deskripsi');
    const prioritas = required(values.prioritas, 'Prioritas');
    const tujuanDivisi = required(values.tujuanDivisi, 'Tujuan Divisi');
    const targetDeadline = parseDateISO(String(values.targetDeadline ?? ''));
    const catatan = String(values.catatan ?? '').trim();
    const buktiFotoUrl = String(values.buktiFoto ?? '').trim();
    if (buktiFotoUrl && !tautanUnggahan(buktiFotoUrl)) throw new Error('Foto/tautan harus berkas hasil unggahan aplikasi.');
    const kamarRaw = String(values.kamar ?? '').trim();
    const noKamar = kamarRaw ? normalizeRoomId(kamarRaw) : null;

    if (!kategoriValid.includes(kategori)) throw new Error(`Kategori tidak valid: "${kategori}".`);
    if (!PRIORITAS.includes(prioritas)) throw new Error(`Prioritas tidak valid: "${prioritas}".`);
    if (!tujuanValid.includes(tujuanDivisi)) throw new Error(`Tujuan divisi tidak valid: "${tujuanDivisi}".`);

    await pastikanSkema(); // kolom work_orders.no_kamar
    const res = await turso().execute({
      sql: `INSERT INTO work_orders
              (tanggal_input, petugas, divisi_asal, lokasi_item, kategori, deskripsi, prioritas,
               tujuan_divisi, target_deadline, catatan, bukti_foto_url, status, created_by, no_kamar)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      args: [
        tanggalInput,
        petugas,
        divisiAsal,
        lokasiItem,
        kategori,
        deskripsi,
        prioritas,
        tujuanDivisi,
        targetDeadline,
        catatan,
        buktiFotoUrl,
        ctx.user.username,
        noKamar
      ]
    });

    // WO ke Maintenance yang menyangkut satu kamar → kamar jadi Maintenance sampai WO Complete.
    const id = Number(res.lastInsertRowid ?? -1);
    let warning: string | undefined;
    try {
      await sinkronMaintenanceWo({ id, noKamar, tujuanDivisi, status: 'Pending', oleh: ctx.user.username });
    } catch (e) {
      console.error('[work-order] gagal set Maintenance kamar:', e instanceof Error ? e.message : e);
      warning = `Work order tersimpan, tapi status Maintenance kamar ${noKamar} gagal diubah — set lewat halaman Status Kamar.`;
    }

    return {
      target: `Turso → work_orders (${divisiAsal} → ${tujuanDivisi})`,
      row: id,
      data: values,
      ...(warning ? { warning } : {})
    };
  };
}

export const submitWoInspeksi = makeWorkOrderHandler('Inspeksi', TUJUAN_SEMUA);
export const submitWoCleaning = makeWorkOrderHandler('Cleaning', TUJUAN_SEMUA);
// Form berlampiran dokumen untuk Admin, Finance, Sales, Marketing; asal mengikuti role pengisi.
export const submitWoAdmin = makeWorkOrderHandler('Admin', TUJUAN_SEMUA);
// Owner: kirim ke semua divisi (bukan ke dirinya sendiri), kategori khusus Owner.
export const submitWoOwner = makeWorkOrderHandler('Owner', ['Admin', 'Finance', 'Cleaning', 'Maintenance', 'Inspeksi', 'Sales', 'Marketing'], ['Persetujuan', 'Dokumen', 'Keuangan']);

const ajukan = makeWorkOrderHandler('Pengajuan', ['Owner'], ['Keuangan', 'Dokumen', 'Laporan']);
/** Tujuan selalu Owner, jadi form tidak menanyakannya. */
export const submitPengajuanOwner: SubmitHandler = (values, ctx) => ajukan({ ...values, tujuanDivisi: 'Owner' }, ctx);
