import type { Client } from '@libsql/client';
import { normalisasiNamaTipe, validasiTarif } from './susun';

export type TipeKamar = {
  id: number;
  nama: string;
  hargaBulan: number;
  harga2bulan: number;
  harga3bulan: number;
  harga6bulan: number;
  harga9bulan: number;
  hargaTahun: number;
  luasM2: number | null;
  fasilitas: string | null;
  jumlahKamar: number;
};

export type InputTipe = Omit<TipeKamar, 'id' | 'jumlahKamar'>;
type Gagal = { ok: false; error: string };

const NAMA_GANDA = 'Nama tipe sudah dipakai.';

function siapkanInput(input: InputTipe): { ok: true; nama: string; args: (string | number | null)[] } | Gagal {
  const nama = normalisasiNamaTipe(input.nama);
  if (!nama) return { ok: false, error: 'Nama tipe wajib diisi.' };
  const t = validasiTarif({
    harga_bulan: input.hargaBulan,
    harga_2bulan: input.harga2bulan,
    harga_3bulan: input.harga3bulan,
    harga_6bulan: input.harga6bulan,
    harga_9bulan: input.harga9bulan,
    harga_tahun: input.hargaTahun,
  });
  if (!t.ok) return t;
  const n = t.nilai;
  const luas = input.luasM2 == null ? null : Number(input.luasM2);
  if (luas != null && (!Number.isFinite(luas) || luas < 0)) return { ok: false, error: 'Luas tidak valid.' };
  const fasilitas = input.fasilitas?.trim() || null;
  return {
    ok: true,
    nama,
    args: [nama, n.harga_bulan, n.harga_2bulan, n.harga_3bulan, n.harga_6bulan, n.harga_9bulan, n.harga_tahun, luas, fasilitas],
  };
}

const adalahNamaGanda = (e: unknown) => /UNIQUE constraint failed/i.test(String((e as Error)?.message ?? e));

export async function listTipe(db: Client): Promise<TipeKamar[]> {
  const r = await db.execute(`
    SELECT t.*, (SELECT COUNT(*) FROM kamar k WHERE k.tipe_id = t.id) AS jumlah_kamar
    FROM tipe_kamar t ORDER BY t.nama COLLATE NOCASE`);
  return r.rows.map((x) => ({
    id: Number(x.id),
    nama: String(x.nama),
    hargaBulan: Number(x.harga_bulan),
    harga2bulan: Number(x.harga_2bulan),
    harga3bulan: Number(x.harga_3bulan),
    harga6bulan: Number(x.harga_6bulan),
    harga9bulan: Number(x.harga_9bulan),
    hargaTahun: Number(x.harga_tahun),
    luasM2: x.luas_m2 == null ? null : Number(x.luas_m2),
    fasilitas: x.fasilitas == null ? null : String(x.fasilitas),
    jumlahKamar: Number(x.jumlah_kamar),
  }));
}

export async function buatTipe(db: Client, input: InputTipe): Promise<{ ok: true; id: number } | Gagal> {
  const p = siapkanInput(input);
  if (!p.ok) return p;
  try {
    const r = await db.execute({
      sql: `INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun, luas_m2, fasilitas)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: p.args,
    });
    return { ok: true, id: Number(r.lastInsertRowid) };
  } catch (e) {
    if (adalahNamaGanda(e)) return { ok: false, error: NAMA_GANDA };
    throw e;
  }
}

export async function ubahTipe(
  db: Client,
  id: number,
  input: InputTipe
): Promise<{ ok: true; kamarTerdampak: number } | Gagal> {
  const p = siapkanInput(input);
  if (!p.ok) return p;
  const lama = await db.execute({ sql: 'SELECT nama FROM tipe_kamar WHERE id = ?', args: [id] });
  if (lama.rows.length === 0) return { ok: false, error: 'Tipe tidak ditemukan.' };
  const namaBerubah = String(lama.rows[0].nama) !== p.nama;
  try {
    const stmts = [
      {
        sql: `UPDATE tipe_kamar SET nama = ?, harga_bulan = ?, harga_2bulan = ?, harga_3bulan = ?, harga_6bulan = ?,
              harga_9bulan = ?, harga_tahun = ?, luas_m2 = ?, fasilitas = ? WHERE id = ?`,
        args: [...p.args, id],
      },
    ];
    if (namaBerubah) stmts.push({ sql: 'UPDATE kamar SET tipe_kamar = ? WHERE tipe_id = ?', args: [p.nama, id] });
    await db.batch(stmts, 'write');
  } catch (e) {
    if (adalahNamaGanda(e)) return { ok: false, error: NAMA_GANDA };
    throw e;
  }
  const n = await db.execute({ sql: 'SELECT COUNT(*) c FROM kamar WHERE tipe_id = ?', args: [id] });
  return { ok: true, kamarTerdampak: Number(n.rows[0].c) };
}

export async function hapusTipe(db: Client, id: number): Promise<{ ok: true } | Gagal> {
  const n = Number((await db.execute({ sql: 'SELECT COUNT(*) c FROM kamar WHERE tipe_id = ?', args: [id] })).rows[0].c);
  if (n > 0) return { ok: false, error: `Tipe masih dipakai oleh ${n} kamar.` };
  await db.execute({ sql: 'DELETE FROM tipe_kamar WHERE id = ?', args: [id] });
  return { ok: true };
}
