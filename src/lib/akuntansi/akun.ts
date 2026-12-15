/* Daftar akun (COA): tambah, ubah, hapus. Pagar akun terpakai ada di trigger database. */
import type { Client } from '@libsql/client';
import { AkuntansiError } from './posting';

export type Kelompok = 'Aset' | 'Liabilitas' | 'Ekuitas' | 'Pendapatan' | 'Beban';
export type ArusKas = 'Operasi' | 'Investasi' | 'Pendanaan';
export interface Akun {
  kode: number; nama: string; kelompok: Kelompok; arusKas: ArusKas;
  kasBank: boolean; aktif: boolean; sistem: boolean; indukKode: number | null; terpakai: boolean;
}

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };
const saldoNormal = (k: Kelompok) => (k === 'Aset' || k === 'Beban' ? 'Debit' : 'Kredit');

function rentang(kelompok: Kelompok, arusKas: ArusKas): [number, number] {
  switch (kelompok) {
    case 'Aset': return arusKas === 'Investasi' ? [1500, 1590] : [1000, 1499];
    case 'Liabilitas': return arusKas === 'Pendanaan' ? [2500, 2999] : [2000, 2499];
    case 'Ekuitas': return [3000, 3999];
    case 'Pendapatan': return [4000, 4899];
    case 'Beban': return [5000, 5999];
  }
}

export async function listAkun(db: Client): Promise<Akun[]> {
  const r = await db.execute(`SELECT a.*, EXISTS (SELECT 1 FROM akt_jurnal j WHERE j.akun_kode = a.kode) AS terpakai
                              FROM akt_akun a ORDER BY a.kode`);
  return r.rows.map((x) => ({
    kode: Number(x.kode), nama: String(x.nama), kelompok: x.kelompok as Kelompok, arusKas: x.arus_kas as ArusKas,
    kasBank: !!x.kas_bank, aktif: !!x.aktif, sistem: !!x.sistem,
    indukKode: x.induk_kode == null ? null : Number(x.induk_kode), terpakai: !!x.terpakai
  }));
}

async function namaBebas(db: Client, nama: string, kecuali = 0): Promise<string> {
  const n = nama.trim();
  if (!n) tolak('Nama akun wajib.');
  const r = await db.execute({ sql: 'SELECT 1 FROM akt_akun WHERE lower(nama) = lower(?) AND kode <> ?', args: [n, kecuali] });
  if (r.rows.length) tolak(`Akun "${n}" sudah ada.`);
  return n;
}

/** Pesan trigger dan constraint dijadikan galat yang bisa dibaca. */
async function jalankan(kerja: () => Promise<unknown>) {
  try {
    await kerja();
  } catch (e) {
    const pesan = /(Akun [^:]*|Kode dan jenis[^:]*)$/.exec(e instanceof Error ? e.message : '')?.[1];
    if (pesan) tolak(pesan);
    throw e;
  }
}

export async function tambahAkun(db: Client, p: Pick<Akun, 'nama' | 'kelompok' | 'arusKas' | 'kasBank'>): Promise<number> {
  const nama = await namaBebas(db, p.nama);
  if (p.kasBank && p.kelompok !== 'Aset') tolak('Hanya akun aset yang bisa jadi kas atau bank.');
  const [dari, sampai] = rentang(p.kelompok, p.arusKas);
  const r = await db.execute({ sql: 'SELECT MAX(kode) AS m FROM akt_akun WHERE kode BETWEEN ? AND ?', args: [dari, sampai] });
  const kode = r.rows[0].m == null ? dari + 1 : Number(r.rows[0].m) + 1;
  if (kode > sampai) tolak('Nomor akun di kelompok ini sudah habis.');
  await jalankan(() => db.execute({
    sql: 'INSERT INTO akt_akun (kode, nama, kelompok, saldo_normal, arus_kas, kas_bank) VALUES (?, ?, ?, ?, ?, ?)',
    args: [kode, nama, p.kelompok, saldoNormal(p.kelompok), p.arusKas, p.kasBank ? 1 : 0]
  }));
  return kode;
}

export async function ubahAkun(db: Client, kode: number, p: Partial<Pick<Akun, 'nama' | 'kelompok' | 'arusKas' | 'kasBank' | 'aktif'>>): Promise<void> {
  const set: string[] = [];
  const args: (string | number)[] = [];
  const isi = (kolom: string, nilai: string | number) => { set.push(`${kolom} = ?`); args.push(nilai); };
  if (p.nama !== undefined) isi('nama', await namaBebas(db, p.nama, kode));
  if (p.kelompok !== undefined) { isi('kelompok', p.kelompok); isi('saldo_normal', saldoNormal(p.kelompok)); }
  if (p.arusKas !== undefined) isi('arus_kas', p.arusKas);
  if (p.kasBank !== undefined) isi('kas_bank', p.kasBank ? 1 : 0);
  if (p.aktif !== undefined) isi('aktif', p.aktif ? 1 : 0);
  if (!set.length) return;
  await jalankan(() => db.execute({ sql: `UPDATE akt_akun SET ${set.join(', ')} WHERE kode = ?`, args: [...args, kode] }));
}

export async function hapusAkun(db: Client, kode: number): Promise<void> {
  await jalankan(() => db.execute({ sql: 'DELETE FROM akt_akun WHERE kode = ?', args: [kode] }));
}
