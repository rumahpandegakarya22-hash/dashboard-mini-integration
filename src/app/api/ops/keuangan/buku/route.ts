import { NextRequest, NextResponse } from 'next/server';
import { turso } from '@/lib/core/turso';
import { bukuBesar, jurnalUmum, neracaSaldo } from '@/lib/akuntansi/buku';
import { balasanGalat, jagaKeuangan, TANGGAL } from '@/lib/akuntansi/http';

export async function GET(req: NextRequest) {
  const user = await jagaKeuangan();
  if (user instanceof NextResponse) return user;
  const q = req.nextUrl.searchParams;
  const lihat = q.get('lihat');
  const dari = q.get('dari') ?? '';
  const sampai = q.get('sampai') ?? '';
  const akun = Number(q.get('akun'));
  const salah = () => NextResponse.json({ error: 'Permintaan tidak valid.' }, { status: 400 });
  if (!TANGGAL.test(sampai) || (lihat !== 'neraca' && !TANGGAL.test(dari))) return salah();
  try {
    if (lihat === 'neraca') return NextResponse.json(await neracaSaldo(turso(), sampai));
    if (lihat === 'jurnal') return NextResponse.json({ transaksi: await jurnalUmum(turso(), { dari, sampai }) });
    if (lihat === 'besar' && akun > 0) return NextResponse.json(await bukuBesar(turso(), akun, { dari, sampai }));
    return salah();
  } catch (e) {
    return balasanGalat(e);
  }
}
