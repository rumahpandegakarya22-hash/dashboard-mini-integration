import type { Client } from '@libsql/client';
import { normalisasiNamaTipe, validasiDetail, validasiTarif } from './susun';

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
  ukuran: string;
  kasur: string;
  spesifikasi: string[];
  catatan: string | null;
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
  const detail = validasiDetail(input);
  if (!detail.ok) return detail;
  const spesifikasi = input.spesifikasi.map((x) => x.trim()).filter(Boolean);
  const catatan = input.catatan?.trim() || null;
  return {
    ok: true,
    nama,
    args: [
      nama, n.harga_bulan, n.harga_2bulan, n.harga_3bulan, n.harga_6bulan, n.harga_9bulan, n.harga_tahun, luas, fasilitas,
      input.ukuran.trim(), input.kasur.trim(),
      JSON.stringify(spesifikasi), catatan,
    ],
  };
}

function bacaDaftar(v: unknown): string[] {
  try {
    const x = JSON.parse(String(v ?? '[]'));
    return Array.isArray(x) ? x.map(String) : [];
  } catch {
    return [];
  }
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
    ukuran: String(x.ukuran ?? ''),
    kasur: String(x.kasur ?? ''),
    spesifikasi: bacaDaftar(x.spesifikasi),
    catatan: x.catatan == null ? null : String(x.catatan),
    jumlahKamar: Number(x.jumlah_kamar),
  }));
}

export async function buatTipe(db: Client, input: InputTipe): Promise<{ ok: true; id: number } | Gagal> {
  const p = siapkanInput(input);
  if (!p.ok) return p;
  try {
    const r = await db.execute({
      sql: `INSERT INTO tipe_kamar (nama, harga_bulan, harga_2bulan, harga_3bulan, harga_6bulan, harga_9bulan, harga_tahun, luas_m2, fasilitas,
                                    ukuran, kasur, spesifikasi, catatan)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
  let ada: number;
  try {
    const hasil = await db.batch(
      [
        {
          sql: `UPDATE tipe_kamar SET nama = ?, harga_bulan = ?, harga_2bulan = ?, harga_3bulan = ?, harga_6bulan = ?,
                harga_9bulan = ?, harga_tahun = ?, luas_m2 = ?, fasilitas = ?,
                ukuran = ?, kasur = ?, spesifikasi = ?, catatan = ? WHERE id = ?`,
          args: [...p.args, id],
        },
        { sql: 'UPDATE kamar SET tipe_kamar = ? WHERE tipe_id = ? AND tipe_kamar IS NOT ?', args: [p.nama, id, p.nama] },
      ],
      'write'
    );
    ada = hasil[0].rowsAffected;
  } catch (e) {
    if (adalahNamaGanda(e)) return { ok: false, error: NAMA_GANDA };
    throw e;
  }
  if (ada === 0) return { ok: false, error: 'Tipe tidak ditemukan.' };
  const n = await db.execute({ sql: 'SELECT COUNT(*) c FROM kamar WHERE tipe_id = ?', args: [id] });
  return { ok: true, kamarTerdampak: Number(n.rows[0].c) };
}

export async function hapusTipe(db: Client, id: number): Promise<{ ok: true } | Gagal> {
  const n = Number((await db.execute({ sql: 'SELECT COUNT(*) c FROM kamar WHERE tipe_id = ?', args: [id] })).rows[0].c);
  if (n > 0) return { ok: false, error: `Tipe masih dipakai oleh ${n} kamar.` };
  await db.execute({ sql: 'DELETE FROM tipe_kamar WHERE id = ?', args: [id] });
  return { ok: true };
}

/** Ubah enam tarif saja; nama, luas, fasilitas, dan detail tipe tidak disentuh. */
export async function ubahTarifTipe(
  db: Client,
  id: number,
  tarif: Record<string, unknown>
): Promise<{ ok: true; kamarTerdampak: number } | Gagal> {
  const t = validasiTarif(tarif);
  if (!t.ok) return t;
  const n = t.nilai;
  const r = await db.execute({
    sql: `UPDATE tipe_kamar SET harga_bulan = ?, harga_2bulan = ?, harga_3bulan = ?, harga_6bulan = ?,
          harga_9bulan = ?, harga_tahun = ? WHERE id = ?`,
    args: [n.harga_bulan, n.harga_2bulan, n.harga_3bulan, n.harga_6bulan, n.harga_9bulan, n.harga_tahun, id],
  });
  if (r.rowsAffected === 0) return { ok: false, error: 'Tipe tidak ditemukan.' };
  const c = await db.execute({ sql: 'SELECT COUNT(*) c FROM kamar WHERE tipe_id = ?', args: [id] });
  return { ok: true, kamarTerdampak: Number(c.rows[0].c) };
}

export type PerubahanKamar = { noKamar: number; tipeId: number | null };

/** Atur tipe banyak kamar sekaligus. Semua valid atau tidak ada yang tersimpan. Nomor kembar: yang terakhir dipakai. */
export async function aturTipeKamar(
  db: Client,
  perubahan: PerubahanKamar[]
): Promise<{ ok: true; jumlah: number; lama: Record<string, unknown>[] } | Gagal> {
  const peta = new Map<number, number | null>();
  for (const p of perubahan) {
    const no = Number(p.noKamar);
    const tipe = p.tipeId == null ? null : Number(p.tipeId);
    if (!Number.isInteger(no) || no <= 0) return { ok: false, error: 'Nomor kamar wajib diisi.' };
    if (tipe !== null && (!Number.isInteger(tipe) || tipe <= 0)) return { ok: false, error: 'Tipe kamar tidak valid.' };
    peta.set(no, tipe);
  }
  if (peta.size === 0) return { ok: false, error: 'Tidak ada perubahan.' };

  const namaTipe = new Map<number, string>();
  const idTipe = [...new Set([...peta.values()].filter((t): t is number => t !== null))];
  if (idTipe.length) {
    const r = await db.execute({
      sql: `SELECT id, nama FROM tipe_kamar WHERE id IN (${idTipe.map(() => '?').join(',')})`,
      args: idTipe,
    });
    for (const x of r.rows) namaTipe.set(Number(x.id), String(x.nama));
    if (namaTipe.size !== idTipe.length) return { ok: false, error: 'Tipe kamar tidak ditemukan.' };
  }

  const nomor = [...peta.keys()];
  const lama = await db.execute({
    sql: `SELECT no_kamar, tipe_id, tipe_kamar FROM kamar WHERE no_kamar IN (${nomor.map(() => '?').join(',')})`,
    args: nomor,
  });
  const ada = new Set(lama.rows.map((x) => Number(x.no_kamar)));
  const hilang = nomor.find((n) => !ada.has(n));
  if (hilang !== undefined) return { ok: false, error: `Kamar ${hilang} tidak ditemukan.` };

  await db.batch(
    nomor.map((no) => {
      const tipe = peta.get(no) ?? null;
      return {
        sql: 'UPDATE kamar SET tipe_id = ?, tipe_kamar = ? WHERE no_kamar = ?',
        args: [tipe, tipe === null ? null : (namaTipe.get(tipe) as string), no],
      };
    }),
    'write'
  );
  return { ok: true, jumlah: nomor.length, lama: lama.rows.map((x) => ({ ...x })) };
}
