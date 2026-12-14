import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { turso } from '@/lib/core/turso';
import { writeAudit } from '@/lib/core/audit';
import { hariIniIso } from '@/lib/format-tanggal';
import { getInventoryClient, isInventoryConfigured } from '@/lib/dashboard/inventory';
import { balasanGalat, jagaKeuangan, TANGGAL } from '@/lib/akuntansi/http';
import { editNota, isiNilaiAwal, lengkapiPembelian, pembelianBelumLengkap, sinkronInventory } from '@/lib/akuntansi/inventory';
import { alatBelumLengkap } from '@/lib/akuntansi/susut';
import { daftarNota } from '@/lib/inventory-nota';
import { bukuBaru } from '@/lib/laporan/sumber';
import { listAset } from '@/lib/laporan/penyusutan';

const tanggal = z.string().regex(TANGGAL);
const id = z.number().int().positive();
const skema = z.discriminatedUnion('aksi', [
  z.object({
    aksi: z.literal('lengkapi'), notaId: z.string().min(1).max(100), tanggal, lampiranId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
    sumber: z.union([z.number().int(), z.enum(['belum_dibayar', 'pribadi'])])
  }),
  z.object({
    aksi: z.literal('nilai_awal'), materialId: id.optional(), alatId: id.optional(), hargaSatuan: z.number().int().min(0).max(1_000_000_000),
    tanggalBeli: tanggal.optional(), umurBulan: z.number().int().min(1).max(600).optional(), asetTetapId: id.optional()
  }),
  z.object({ aksi: z.literal('edit'), notaId: z.string().min(1).max(100), baris: z.array(z.object({ urut: z.number().int(), jumlah: z.number().positive(), total: id })).min(1) })
]);

const jaga = async () => {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  return bukuBaru() ? user : NextResponse.json({ error: 'Menu pembelian belum diaktifkan.' }, { status: 409 });
};

export async function GET() {
  const user = await jaga();
  if (user instanceof NextResponse) return user;
  if (!isInventoryConfigured()) return NextResponse.json({ aktif: false });
  try {
    const db = turso();
    const inv = getInventoryClient();
    const { belumBernilai } = await sinkronInventory(db, inv, user.username);
    const mulai = (await db.execute("SELECT 1 FROM app_config WHERE key = 'inventory_mulai'")).rows.length > 0;
    const akunKas = (await db.execute('SELECT kode, nama FROM akt_akun WHERE kas_bank = 1 AND aktif = 1 ORDER BY kode')).rows;
    const sudahAwal = new Set((await db.execute("SELECT id FROM akt_transaksi WHERE id LIKE 'AWAL-alat-%'")).rows.map((r) => String(r.id)));
    return NextResponse.json({
      aktif: mulai,
      belumLengkap: await pembelianBelumLengkap(db),
      belumBernilai,
      alatBelum: (await alatBelumLengkap(inv)).filter((a) => !sudahAwal.has(`AWAL-alat-${a.id}`)),
      aset: (await listAset()).filter((a) => a.aktif === 1).map((a) => ({ id: a.id, nama: a.nama })),
      akunKas: akunKas.map((r) => ({ kode: Number(r.kode), nama: String(r.nama) })),
      nota: (await daftarNota(inv)).slice(-30).reverse()
    });
  } catch (e) {
    return balasanGalat(e);
  }
}

export async function POST(req: NextRequest) {
  const user = await jaga();
  if (user instanceof NextResponse) return user;
  const b = skema.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: 'Isian belum lengkap.' }, { status: 400 });
  if (!isInventoryConfigured()) return NextResponse.json({ error: 'Database Inventory belum diatur.' }, { status: 409 });
  try {
    const db = turso();
    const inv = getInventoryClient();
    const d = b.data;
    const hariIni = hariIniIso();
    if (d.aksi === 'lengkapi') {
      await lengkapiPembelian(db, { ...d, oleh: user.username, hariIni });
    } else if (d.aksi === 'nilai_awal') {
      if ((d.materialId == null) === (d.alatId == null)) return NextResponse.json({ error: 'Pilih satu barang.' }, { status: 400 });
      await isiNilaiAwal(db, inv, { ...d, tanggal: hariIni, oleh: user.username });
    } else {
      await editNota(db, inv, { notaId: d.notaId, baris: d.baris, tanggal: hariIni, oleh: user.username });
    }
    await writeAudit({
      user, moduleId: 'keuangan', target: 'Turso → akt_transaksi', status: 'sukses', action: d.aksi === 'edit' ? 'UPDATE' : 'CREATE',
      requestId: d.aksi === 'nilai_awal' ? `awal-${d.materialId ?? d.alatId}` : d.notaId, newData: d
    });
    return NextResponse.json({ success: true });
  } catch (e) {
    return balasanGalat(e);
  }
}
