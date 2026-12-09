import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

const MAGIC = Buffer.from('KTDB1');

function kunci(hex: string | undefined): Buffer {
  if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) throw new Error('BACKUP_KEY harus 64 karakter heksadesimal (32 byte).');
  return Buffer.from(hex, 'hex');
}

/** gzip lalu AES-256-GCM. Format: MAGIC | iv(12) | tag(16) | ciphertext. */
export function enkripsi(teks: string, hexKey = process.env.BACKUP_KEY): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', kunci(hexKey), iv);
  const isi = Buffer.concat([c.update(gzipSync(Buffer.from(teks, 'utf8'))), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), isi]);
}

export function dekripsi(data: Buffer, hexKey = process.env.BACKUP_KEY): string {
  if (!data.subarray(0, 5).equals(MAGIC)) throw new Error('Bukan berkas backup yang dikenal.');
  const d = createDecipheriv('aes-256-gcm', kunci(hexKey), data.subarray(5, 17));
  d.setAuthTag(data.subarray(17, 33));
  return gunzipSync(Buffer.concat([d.update(data.subarray(33)), d.final()])).toString('utf8');
}
