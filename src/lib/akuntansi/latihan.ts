import type { Client } from '@libsql/client';
import { bandingkan, bandingkanBaris } from './salin';
import { bandingkanTagihan } from './salin-tagihan';
import { AkuntansiError, dalamTransaksi } from './posting';

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };

/** Pesan penolakan bila target latihan tidak aman; null bila boleh. */
export function periksaTarget(p: { url: string; remote: boolean; produksi?: string }): string | null {
  const host = (u: string) => u.replace(/^[a-z+]+:\/\//i, '').replace(/[/?#].*$/, '').toLowerCase();
  if (!p.remote) return p.url.startsWith('file:') ? null : 'Latihan hanya jalan di berkas file:. Untuk Turso sementara pakai --remote-sementara.';
  if (!/^(libsql|https|wss):\/\//i.test(p.url)) return 'Target jarak jauh harus URL libsql:// atau https://.';
  if (p.produksi && host(p.url) === host(p.produksi)) return 'Target ini database produksi. Latihan memakai database sementara.';
  return null;
}

/** Total sewa lunas tiap penghuni: invoice lama vs tagihan buku baru. Kosong = sama. */
export async function selisihPenghuni(db: Pick<Client, 'execute'>): Promise<{ idPenghuni: string; lama: number; baru: number }[]> {
  const r = await db.execute(`
    WITH lama AS (SELECT id_penghuni, SUM(grand_total) n FROM invoice_sewa WHERE void_pada IS NULL AND tanggal_pembayaran IS NOT NULL GROUP BY id_penghuni),
         baru AS (SELECT id_penghuni, SUM(dibayar) n FROM akt_tagihan_saldo WHERE jenis = 'sewa' AND void_pada IS NULL AND invoice_sewa_id IS NOT NULL GROUP BY id_penghuni)
    SELECT COALESCE(l.id_penghuni, b.id_penghuni) AS id, COALESCE(l.n, 0) AS lama, COALESCE(b.n, 0) AS baru
    FROM lama l LEFT JOIN baru b ON b.id_penghuni = l.id_penghuni
    UNION SELECT b.id_penghuni, 0, b.n FROM baru b WHERE b.id_penghuni NOT IN (SELECT id_penghuni FROM lama)
    ORDER BY 1`);
  return r.rows.filter((x) => Number(x.lama) !== Number(x.baru)).map((x) => ({ idPenghuni: String(x.id), lama: Number(x.lama), baru: Number(x.baru) }));
}

/**
 * Kunci semua bulan dari data tertua sampai `sampai`, hanya bila salinan sama persis dengan data lama.
 * Bulan lama tidak punya rekonsiliasi bank; buktinya adalah perbandingan dengan buku lama.
 */
export async function kunciBulanLama(db: Client, p: { sampai: string; oleh: string; hariIni: string }): Promise<{ terkunci: string[] }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.sampai)) tolak('Format bulan YYYY-MM.');
  if (p.sampai >= p.hariIni.slice(0, 7)) tolak('Bulan berjalan tidak boleh dikunci.');
  const selisih = [...(await bandingkan(db)), ...(await bandingkanBaris(db)), ...(await bandingkanTagihan(db))];
  const timpang = (await db.execute('SELECT 1 FROM akt_transaksi_timpang LIMIT 1')).rows.length;
  if (selisih.length || timpang) tolak('Masih ada selisih antara buku lama dan baru. Tidak ada bulan yang dikunci.');
  const awal = String((await db.execute('SELECT MIN(substr(tanggal, 1, 7)) AS m FROM akt_transaksi')).rows[0].m ?? '');
  if (!awal || awal > p.sampai) return { terkunci: [] };
  const sudah = new Set((await db.execute('SELECT periode FROM akt_periode_tutup')).rows.map((r) => String(r.periode)));
  const bulan: string[] = [];
  for (let [y, m] = awal.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= p.sampai; m === 12 ? (y++, (m = 1)) : m++) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    if (!sudah.has(k)) bulan.push(k);
  }
  await dalamTransaksi(db, async (tx) => {
    for (const k of bulan) await tx.execute({ sql: 'INSERT INTO akt_periode_tutup (periode, dikunci_oleh) VALUES (?, ?)', args: [k, p.oleh] });
  });
  return { terkunci: bulan };
}
