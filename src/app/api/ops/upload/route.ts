import { NextRequest, NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import { getSessionUser } from '@/lib/core/auth';
import { driveClient } from '@/lib/core/google';
import { rateLimitOk } from '@/lib/core/redis';
import { bolehUpload } from '@/lib/core/akses-berkas';

/**
 * Upload file (bukti foto WO / dokumen) ke Google Drive via Service Account
 * (Mini App Improvement §3). File TIDAK dibuat publik — hanya bisa dibuka akun
 * yang punya akses folder (share folder ke anggota organisasi + service account).
 * Maks 2 MB; dokumen: jpg / pdf, bukti: png / jpg.
 */

const MAX_BYTES = 2 * 1024 * 1024;

// Dokumen (identitas, kontrak): JPG/PDF. Selain itu dianggap bukti dan wajib gambar.
// 'penghuni' juga menampung foto kondisi kamar (kamera, JPG).
const KIND_DOKUMEN = ['penghuni', 'kontrak', 'work-order-dokumen'];
const MIME_DOKUMEN: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg' };
const MIME_BUKTI: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

/** kind → env folder Drive. Folder baru cukup ditambah di env tanpa ubah kode. */
const KIND_FOLDERS: Record<string, string | undefined> = {
  'work-order': process.env.DRIVE_FOLDER_WORK_ORDER || process.env.DRIVE_FOLDER_MAINTENANCE,
  'work-order-dokumen': process.env.DRIVE_FOLDER_WORK_ORDER || process.env.DRIVE_FOLDER_MAINTENANCE,
  'maintenance': process.env.DRIVE_FOLDER_MAINTENANCE,
  // Foto kegiatan harian Cleaning; belum ada folder khusus → ikut folder Maintenance.
  'cleaning': process.env.DRIVE_FOLDER_CLEANING || process.env.DRIVE_FOLDER_MAINTENANCE,
  'penghuni': process.env.DRIVE_FOLDER_PENGHUNI,
  'kontrak': process.env.DRIVE_FOLDER_KONTRAK,
  // Bukti bayar dipisah per jenis, dan SATU FOLDER dengan arsip PDF invoice-nya:
  // folder invoice Sewa/DP menampung invoice sekaligus bukti bayarnya.
  'pembayaran-dp': process.env.DRIVE_FOLDER_INVOICE_DP,
  'pembayaran-sewa': process.env.DRIVE_FOLDER_INVOICE_SEWA,
  'nota': process.env.DRIVE_FOLDER_NOTA,
  'feedback': process.env.DRIVE_FOLDER_FEEDBACK,
  'kondisi-kamar': process.env.DRIVE_FOLDER_KONDISI_KAMAR,
  // Bukti pelanggaran memuat data pribadi: bila belum ada folder khusus, ikut folder dokumen penghuni yang aksesnya terbatas.
  'pelanggaran': process.env.DRIVE_FOLDER_PELANGGARAN || process.env.DRIVE_FOLDER_PENGHUNI,
};

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (!(await rateLimitOk(`upload:${user.id}`, 80, 300))) {
    return NextResponse.json({ error: 'Terlalu banyak upload. Tunggu beberapa menit.' }, { status: 429 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const kind = String(form?.get('kind') || '');
  if (!(file instanceof File)) return NextResponse.json({ error: 'File tidak ditemukan di request.' }, { status: 400 });

  if (!bolehUpload(user.role, kind)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });

  const folderId = KIND_FOLDERS[kind];
  if (!folderId) {
    return NextResponse.json(
      { error: `Folder Drive untuk "${kind || '(kosong)'}" belum dikonfigurasi di environment.` },
      { status: 400 }
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Ukuran file melebihi 2 MB.' }, { status: 400 });
  }
  const dokumen = KIND_DOKUMEN.includes(kind);
  const ext = (dokumen ? MIME_DOKUMEN : MIME_BUKTI)[file.type];
  if (!ext) {
    return NextResponse.json({ error: dokumen ? 'Dokumen harus JPG atau PDF.' : 'Bukti harus berupa gambar (JPG atau PNG).' }, { status: 400 });
  }

  // Jangan percaya MIME dari client: verifikasi magic bytes.
  const buf = Buffer.from(await file.arrayBuffer());
  const sigOk =
    (file.type === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ||
    (file.type === 'image/png' && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) ||
    (file.type === 'application/pdf' && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46);
  if (!sigOk) return NextResponse.json({ error: 'Tipe file tidak valid.' }, { status: 400 });

  const safeBase = (file.name.replace(/\.[^.]*$/, '') || 'file').replace(/[^\w\-. ]+/g, '_').slice(0, 80);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `${stamp}_${user.username}_${safeBase}.${ext}`;

  try {
    const res = await driveClient().files.create({
      requestBody: { name, parents: [folderId] },
      media: { mimeType: file.type, body: Readable.from(buf) },
      fields: 'id, webViewLink',
      supportsAllDrives: true
    });
    return NextResponse.json({ ok: true, url: res.data.webViewLink, fileId: res.data.id, fileName: file.name });
  } catch (e: any) {
    console.error('[upload]', e);
    return NextResponse.json({ error: 'Terjadi kesalahan. Coba lagi.' }, { status: 500 });
  }
}
