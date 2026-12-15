/* Jurnal dari database Inventory: pembelian, pelengkapan, pemakaian, nilai awal, edit nota.
   Dua database terpisah: Inventory ditulis dulu, lalu dijurnal dengan id turunan sehingga aman diulang. */
import type { Client, Transaction } from '@libsql/client';
import { parseDateISO } from '../core/validate';
import { daftarNota, siapkanSkemaNota } from '../inventory-nota';
import { invalidateInventoryCache } from '../dashboard/inventory';
import { pastikanAkunAnak } from './akun-anak';
import { AkuntansiError, dalamTransaksi, saldoAkun, tanggalTerbuka, tulisTransaksi } from './posting';

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };
const WIB = (detik: number) => new Date((detik + 7 * 3600) * 1000).toISOString().slice(0, 10);

export interface BelumBernilai { id: number; nama: string; tanpaHarga: number }

const mulaiInventory = async (db: Client) =>
  String((await db.execute("SELECT value FROM app_config WHERE key = 'inventory_mulai'")).rows[0]?.value ?? '');

/** Angka bertanda: positif = debit, negatif = kredit. */
const jadiBaris = (nilai: Map<number, number>) =>
  [...nilai].map(([akun, n]) => ({ akun, debit: Math.max(n, 0), kredit: Math.max(-n, 0) }));
const tambah = (m: Map<number, number>, akun: number, n: number) => m.set(akun, (m.get(akun) ?? 0) + n);

async function posting(
  tx: Transaction,
  t: { id: string; tanggal: string; jenis: string; keterangan: string; oleh: string; lampiranId?: string },
  nilai: Map<number, number>
) {
  return tulisTransaksi(tx, { ...t, tanggal: await tanggalTerbuka(tx, t.tanggal), baris: jadiBaris(nilai) });
}

export async function sinkronInventory(db: Client, inv: Client, oleh: string): Promise<{ diposting: number; belumBernilai: BelumBernilai[] }> {
  const mulai = await mulaiInventory(db);
  if (!mulai) return { diposting: 0, belumBernilai: [] };
  await siapkanSkemaNota(inv);
  const ada = new Set((await db.execute("SELECT id FROM akt_transaksi WHERE id LIKE 'INV-%' OR id LIKE 'AWAL-%'")).rows.map((r) => String(r.id)));
  let diposting = 0;

  for (const n of await daftarNota(inv)) {
    const id = `INV-PO-${n.id}`;
    if (n.tanggal < mulai || ada.has(id)) continue;
    const baru = await dalamTransaksi(db, async (tx) => {
      const nilai = new Map<number, number>();
      for (const b of n.baris) {
        const akun = b.materialId != null
          ? await pastikanAkunAnak(tx, 1004, `bahan:${b.materialId}`, b.nama)
          : await pastikanAkunAnak(tx, 1503, `alat:${b.alatId}`, b.nama);
        tambah(nilai, akun, b.total);
        tambah(nilai, 2009, -b.total);
      }
      return posting(tx, { id, tanggal: n.tanggal, jenis: 'pembelian', keterangan: `Pembelian nota ${n.id.slice(0, 8)}`, oleh: n.oleh, lampiranId: n.lampiranId }, nilai);
    });
    if (baru) diposting++;
  }

  const mutasi = (await inv.execute({
    sql: `SELECT t.id, t.material_id, t.type, t.total_cost, t.created_at, m.name FROM inventory_transactions t
          JOIN materials m ON m.id = t.material_id
          WHERE t.type IN ('USAGE', 'CORRECTION') AND t.quantity < 0 AND t.total_cost > 0 AND t.created_at >= ? ORDER BY t.id`,
    args: [Date.parse(`${mulai}T00:00:00+07:00`) / 1000]
  })).rows;
  for (const x of mutasi) {
    const id = `INV-${x.id}`;
    if (ada.has(id)) continue;
    const n = Math.round(Number(x.total_cost));
    const baru = await dalamTransaksi(db, async (tx) => {
      const akun = await pastikanAkunAnak(tx, 1004, `bahan:${x.material_id}`, String(x.name));
      return posting(tx, {
        id, tanggal: WIB(Number(x.created_at)), jenis: 'pemakaian', oleh,
        keterangan: `${x.type === 'USAGE' ? 'Pemakaian' : 'Koreksi stok'} ${x.name}`
      }, new Map([[5013, n], [akun, -n]]));
    });
    if (baru) diposting++;
  }

  // Butuh nilai awal: masih ada stok tanpa harga, atau batch dari sebelum inventory_mulai yang belum dibukukan.
  const stok = (await inv.execute({
    sql: `SELECT m.id, m.name, m.current_stock, COALESCE(SUM(b.remaining_qty), 0) AS berharga,
                 COALESCE(SUM(CASE WHEN date(b.purchase_date, 'unixepoch', '+7 hours') < ? THEN b.remaining_qty END), 0) AS lama
          FROM materials m LEFT JOIN purchase_batches b ON b.material_id = m.id
          WHERE m.current_stock > 0 GROUP BY m.id ORDER BY m.name`,
    args: [mulai]
  })).rows;
  const belumBernilai = stok
    .map((r) => ({ id: Number(r.id), nama: String(r.name), tanpaHarga: Math.max(0, Number(r.current_stock) - Number(r.berharga)), lama: Number(r.lama) }))
    .filter((r) => !ada.has(`AWAL-bahan-${r.id}`) && (r.tanpaHarga > 0 || r.lama > 0))
    .map(({ id, nama, tanpaHarga }) => ({ id, nama, tanpaHarga }));
  return { diposting, belumBernilai };
}

export async function lengkapiPembelian(
  db: Client,
  p: { notaId: string; sumber: number | 'belum_dibayar' | 'pribadi'; tanggal: string; lampiranId: string; oleh: string; hariIni: string }
): Promise<void> {
  if (!parseDateISO(p.tanggal) || p.tanggal > p.hariIni) tolak('Tanggal tidak valid.');
  if (!p.lampiranId) tolak('Lampiran bukti wajib.');
  await dalamTransaksi(db, async (tx) => {
    const akun = p.sumber === 'belum_dibayar' ? 2001 : p.sumber === 'pribadi' ? 3002 : p.sumber;
    if (typeof p.sumber === 'number') {
      const a = await tx.execute({ sql: 'SELECT 1 FROM akt_akun WHERE kode = ? AND kas_bank = 1 AND aktif = 1', args: [akun] });
      if (!a.rows.length) tolak('Pilih akun kas atau bank.');
    }
    const awal = `INV-PO-${p.notaId}`;
    const total = Number((await tx.execute({
      sql: 'SELECT COALESCE(SUM(kredit - debit), 0) AS n FROM akt_jurnal WHERE akun_kode = 2009 AND (transaksi_id = ? OR substr(transaksi_id, 1, ?) = ?)',
      args: [awal, awal.length + 1, `${awal}#`]
    })).rows[0].n);
    const id = `LKP-${p.notaId}`;
    if ((await tx.execute({ sql: 'SELECT 1 FROM akt_transaksi WHERE id = ?', args: [id] })).rows.length) tolak('Nota ini sudah dilengkapi.');
    if (total <= 0) tolak('Nota belum dijurnal.');
    await tulisTransaksi(tx, {
      id, tanggal: p.tanggal, jenis: 'lengkapi_beli', oleh: p.oleh, lampiranId: p.lampiranId,
      keterangan: `Pelunasan nota ${p.notaId.slice(0, 8)}`,
      baris: [{ akun: 2009, debit: total, kredit: 0 }, { akun, debit: 0, kredit: total }]
    });
  });
}

export async function pembelianBelumLengkap(db: Client): Promise<{ notaId: string; tanggal: string; total: number }[]> {
  const r = await db.execute(`
    SELECT substr(t.id, 8) AS nota, t.tanggal,
           (SELECT SUM(j.kredit - j.debit) FROM akt_jurnal j
            WHERE j.akun_kode = 2009 AND (j.transaksi_id = t.id OR substr(j.transaksi_id, 1, length(t.id) + 1) = t.id || '#')) AS total
    FROM akt_transaksi t
    WHERE t.jenis = 'pembelian' AND instr(t.id, '#') = 0
      AND NOT EXISTS (SELECT 1 FROM akt_transaksi l WHERE l.id = 'LKP-' || substr(t.id, 8))
    ORDER BY t.tanggal, t.id`);
  return r.rows.map((x) => ({ notaId: String(x.nota), tanggal: String(x.tanggal), total: Number(x.total) }));
}

/** Nilai stok atau alat yang sudah ada sebelum inventory_mulai; dikredit ke Laba Ditahan. */
export async function isiNilaiAwal(
  db: Client,
  inv: Client,
  p: { materialId?: number; alatId?: number; hargaSatuan: number; tanggalBeli?: string; umurBulan?: number; asetTetapId?: number; tanggal: string; oleh: string }
): Promise<void> {
  await siapkanSkemaNota(inv);
  const id = p.materialId != null ? `AWAL-bahan-${p.materialId}` : `AWAL-alat-${p.alatId}`;
  const cekBelum = async () => {
    if ((await db.execute({ sql: 'SELECT 1 FROM akt_transaksi WHERE id = ?', args: [id] })).rows.length) tolak('Nilai awal sudah diisi.');
  };
  await cekBelum();
  const harga = () => (Number.isSafeInteger(p.hargaSatuan) && p.hargaSatuan > 0 ? p.hargaSatuan : tolak('Harga harus lebih dari Rp0.'));

  if (p.materialId != null) {
    await sinkronInventory(db, inv, p.oleh);
    const m = (await inv.execute({
      sql: `SELECT name, current_stock, (SELECT COALESCE(SUM(remaining_qty), 0) FROM purchase_batches b WHERE b.material_id = m.id) AS berharga
            FROM materials m WHERE id = ?`,
      args: [p.materialId]
    })).rows[0] ?? tolak('Bahan tidak ditemukan.');
    const kurang = Number(m.current_stock) - Number(m.berharga);
    if (kurang > 0) {
      const h = harga();
      await inv.execute({
        sql: `INSERT INTO purchase_batches (material_id, user_id, purchase_date, quantity, remaining_qty, total_price, price_per_unit, notes, created_at)
              VALUES (?, ?, 0, ?, ?, ?, ?, 'AWAL', unixepoch())`,
        args: [p.materialId, 'svc-miniapp', kurang, kurang, Math.round(kurang * h), h]
      });
      invalidateInventoryCache();
    }
    const nilai = Math.round(Number((await inv.execute({
      sql: 'SELECT COALESCE(SUM(remaining_qty * price_per_unit), 0) AS n FROM purchase_batches WHERE material_id = ?', args: [p.materialId]
    })).rows[0].n));
    await dalamTransaksi(db, async (tx) => {
      const akun = await pastikanAkunAnak(tx, 1004, `bahan:${p.materialId}`, String(m.name));
      // Selisih, bukan nilai penuh: saldo akun barang = nilai sisa batch, apa pun yang sudah dijurnal.
      const n = nilai - (await saldoAkun(tx, akun));
      await posting(tx, { id, tanggal: p.tanggal, jenis: 'nilai_awal', keterangan: `Nilai awal ${m.name}`, oleh: p.oleh }, new Map([[akun, n], [3004, -n]]));
    });
    return;
  }

  const cari = async () => (await inv.execute({ sql: 'SELECT nama, jumlah, harga_beli, tanggal_beli, umur_bulan FROM alat_inventaris WHERE id = ?', args: [p.alatId!] })).rows[0]
    ?? tolak('Alat tidak ditemukan.');
  let a = await cari();
  if (p.asetTetapId) {
    await inv.execute({ sql: 'UPDATE alat_inventaris SET aset_tetap_id = ? WHERE id = ? AND harga_beli IS NULL', args: [p.asetTetapId, p.alatId!] });
    return;
  }
  if (a.harga_beli == null) {
    if (!p.tanggalBeli || !parseDateISO(p.tanggalBeli) || p.tanggalBeli > p.tanggal) tolak('Tanggal beli tidak valid.');
    if (!Number.isInteger(p.umurBulan) || p.umurBulan! < 1) tolak('Umur pakai (bulan) wajib.');
    await inv.execute({
      sql: 'UPDATE alat_inventaris SET harga_beli = ?, tanggal_beli = ?, umur_bulan = ? WHERE id = ? AND aset_tetap_id IS NULL',
      args: [harga() * Number(a.jumlah ?? 1), p.tanggalBeli!, p.umurBulan!, p.alatId!]
    });
    a = await cari();
  }
  const total = Number(a.harga_beli);
  const umur = Number(a.umur_bulan);
  const [y1, m1] = String(a.tanggal_beli).split('-').map(Number);
  const [y2, m2] = p.tanggal.split('-').map(Number);
  const lalu = Math.min(umur, Math.max(0, (y2 - y1) * 12 + m2 - m1));
  const akum = lalu === umur ? total : Math.floor(total / umur) * lalu;
  await dalamTransaksi(db, async (tx) => {
    const akun = await pastikanAkunAnak(tx, 1503, `alat:${p.alatId}`, String(a.nama));
    await posting(tx, { id, tanggal: p.tanggal, jenis: 'nilai_awal', keterangan: `Nilai awal ${a.nama}`, oleh: p.oleh },
      new Map([[akun, total], [1592, -akum], [3004, -(total - akum)]]));
  });
}

/** Ubah jumlah atau harga baris nota. Bagian yang sudah terpakai tidak bisa dikurangi; selisih harganya jadi beban. */
export async function editNota(
  db: Client,
  inv: Client,
  p: { notaId: string; baris: { urut: number; jumlah: number; total: number }[]; oleh: string; tanggal: string }
): Promise<void> {
  const [n] = await daftarNota(inv, { id: p.notaId });
  if (!n) tolak('Nota tidak ditemukan.');
  // Pemakaian yang sudah terjadi dijurnal dulu dengan harga lama.
  await sinkronInventory(db, inv, p.oleh);
  if (!(await db.execute({ sql: 'SELECT 1 FROM akt_transaksi WHERE id = ?', args: [`INV-PO-${p.notaId}`] })).rows.length) {
    tolak('Nota belum dijurnal (tanggalnya sebelum pencatatan inventory dimulai).');
  }

  const nilai = new Map<number, number>();
  const tulis: { sql: string; args: (string | number)[] }[] = [];
  const akunBaris: { baris: (typeof n.baris)[number]; anak: number; beban: number }[] = [];
  let totalBaru = 0;
  for (const b of n.baris) {
    const u = p.baris.find((x) => x.urut === b.urut) ?? b;
    totalBaru += u.total;
    if (u.jumlah === b.jumlah && u.total === b.total) continue;
    if (!Number.isSafeInteger(u.total) || u.total <= 0 || !(u.jumlah > 0)) tolak('Jumlah dan harga harus lebih dari 0.');
    let beban = 0;
    if (b.batchId != null) {
      const x = (await inv.execute({ sql: 'SELECT quantity, remaining_qty, price_per_unit FROM purchase_batches WHERE id = ?', args: [b.batchId] })).rows[0];
      const terpakai = Number(x.quantity) - Number(x.remaining_qty);
      if (u.jumlah < terpakai) tolak(`Jumlah di bawah yang sudah terpakai (${terpakai}).`);
      const satuan = u.total / u.jumlah;
      beban = Math.round(terpakai * (satuan - Number(x.price_per_unit)));
      tulis.push(
        { sql: 'UPDATE purchase_batches SET quantity = ?, remaining_qty = ?, total_price = ?, price_per_unit = ? WHERE id = ?', args: [u.jumlah, u.jumlah - terpakai, u.total, satuan, b.batchId] },
        { sql: "UPDATE inventory_transactions SET quantity = ?, unit_price = ?, total_cost = ? WHERE batch_id = ? AND type = 'PURCHASE'", args: [u.jumlah, satuan, u.total, b.batchId] },
        { sql: 'UPDATE materials SET current_stock = current_stock + ? WHERE id = ?', args: [u.jumlah - b.jumlah, b.materialId!] }
      );
    } else {
      if (u.jumlah !== 1) tolak('Satu baris alat = satu unit.');
      const susut = Number((await db.execute({
        sql: "SELECT COALESCE(SUM(kredit), 0) AS n FROM akt_jurnal WHERE akun_kode = 1592 AND substr(transaksi_id, 1, ?) = ?",
        args: [`SUSUT-ALAT-${b.alatId}-`.length, `SUSUT-ALAT-${b.alatId}-`]
      })).rows[0].n);
      if (u.total < susut) tolak('Harga di bawah penyusutan yang sudah dibukukan.');
      tulis.push({ sql: 'UPDATE alat_inventaris SET harga_beli = ? WHERE id = ?', args: [u.total, b.alatId!] });
    }
    tulis.push({ sql: 'UPDATE nota_baris SET jumlah = ?, total = ? WHERE rowid = ?', args: [u.jumlah, u.total, b.urut] });
    akunBaris.push({ baris: b, anak: u.total - b.total - beban, beban });
  }
  if (!tulis.length) return;
  tulis.push({ sql: 'UPDATE nota_pembelian SET total = ? WHERE id = ?', args: [totalBaru, n.id] });

  await dalamTransaksi(db, async (tx) => {
    for (const x of akunBaris) {
      const akun = x.baris.materialId != null
        ? await pastikanAkunAnak(tx, 1004, `bahan:${x.baris.materialId}`, x.baris.nama)
        : await pastikanAkunAnak(tx, 1503, `alat:${x.baris.alatId}`, x.baris.nama);
      tambah(nilai, akun, x.anak);
      tambah(nilai, 5013, x.beban);
    }
    const selisih = totalBaru - n.total;
    // Nota yang sudah dilengkapi: selisihnya lewat sumber dana yang sama, jadi 2009 tetap nol.
    const bayar = await tx.execute({ sql: 'SELECT akun_kode FROM akt_jurnal WHERE transaksi_id = ? AND kredit > 0', args: [`LKP-${n.id}`] });
    tambah(nilai, bayar.rows.length ? Number(bayar.rows[0].akun_kode) : 2009, -selisih);
    if ([...nilai.values()].some((v) => v !== 0)) {
      const awalan = `INV-PO-${n.id}#`;
      const ke = Number((await tx.execute({ sql: 'SELECT COUNT(*) AS c FROM akt_transaksi WHERE substr(id, 1, ?) = ?', args: [awalan.length, awalan] })).rows[0].c) + 1;
      await posting(tx, { id: `${awalan}${ke}`, tanggal: p.tanggal, jenis: 'pembelian', keterangan: `Koreksi pembelian nota ${n.id.slice(0, 8)}`, oleh: p.oleh, lampiranId: n.lampiranId }, nilai);
    }
    // Inventory ditulis sebelum jurnal di-commit: gagal di sini membatalkan jurnalnya juga.
    await inv.batch(tulis, 'write');
  });
  invalidateInventoryCache();
}
