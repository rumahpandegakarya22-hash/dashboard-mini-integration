/* Penyimpanan berkas di Cloudflare R2. Selama variabel R2 kosong, berkasAktif() false dan aplikasi tetap memakai Drive.
   BERKAS_DIR (hanya di luar produksi) menggantikan R2 dengan folder lokal untuk pengujian. */
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { jenisDariId } from '../url-berkas';

const folderUji = () => (process.env.NODE_ENV === 'production' ? '' : (process.env.BERKAS_DIR ?? ''));

const r2Lengkap = () =>
  Boolean(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);

export const berkasAktif = (): boolean => Boolean(folderUji()) || r2Lengkap();

function klien() {
  return new S3Client({
    region: 'auto',
    // R2_ENDPOINT hanya perlu diisi untuk bucket berjurisdiksi khusus (mis. EU).
    endpoint: process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
    // R2 belum mendukung checksum bawaan SDK versi baru.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED'
  });
}

/** ID arsip invoice diturunkan dari nomornya, jadi bisa dibuka lagi tanpa dicatat di database.
    Kirim ulang menimpa versi sebelumnya; salinan VOID disimpan terpisah. */
export function idArsipInvoice(jenis: 'DP' | 'Sewa', noInv: string, batal = false): string {
  return `r2_invoice_${createHash('sha256').update(`${jenis}|${noInv}|${batal ? 'void' : ''}`).digest('hex').slice(0, 32)}`;
}

/** Simpan berkas; mengembalikan ID-nya. Kunci objek di bucket: <jenis>/<ID>. */
export async function simpanBerkas(jenis: string, isi: Buffer, mime: string, id = `r2_${jenis}_${randomBytes(16).toString('hex')}`): Promise<string> {
  if (!jenisDariId(id)) throw new Error(`Jenis berkas tidak valid: "${jenis}".`);
  const dir = folderUji();
  if (dir) {
    await fs.mkdir(path.join(dir, jenis), { recursive: true });
    await fs.writeFile(path.join(dir, jenis, id), isi);
    await fs.writeFile(path.join(dir, jenis, `${id}.mime`), mime);
  } else {
    await klien().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: `${jenis}/${id}`, Body: isi, ContentType: mime }));
  }
  return id;
}

/** null bila berkas tidak ada. */
export async function ambilBerkas(id: string): Promise<{ isi: Buffer; mime: string } | null> {
  const jenis = jenisDariId(id);
  if (!jenis) return null;
  const dir = folderUji();
  try {
    if (dir) {
      return { isi: await fs.readFile(path.join(dir, jenis, id)), mime: await fs.readFile(path.join(dir, jenis, `${id}.mime`), 'utf8') };
    }
    const r = await klien().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: `${jenis}/${id}` }));
    return { isi: Buffer.from(await r.Body!.transformToByteArray()), mime: r.ContentType || 'application/octet-stream' };
  } catch (e) {
    const err = e as { name?: string; code?: string };
    if (err.name === 'NoSuchKey' || err.code === 'ENOENT') return null;
    throw e;
  }
}
