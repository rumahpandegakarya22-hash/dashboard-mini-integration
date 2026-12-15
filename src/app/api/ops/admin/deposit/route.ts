import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { getConfig, setConfig } from '@/lib/app-config';
import { writeAudit } from '@/lib/core/audit';
import { nowWib } from '@/lib/core/validate';
import { GalatAturan } from '@/lib/poin/db';
import * as D from '@/lib/deposit';
import { bilaSudahDiganti } from '@/lib/modules/sudah-diganti';
import { turso } from '@/lib/core/turso';

function canAccess(role: string) {
  return role === 'owner' || role === 'finance';
}

export async function GET() {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });

  const enabled = (await getConfig('deposit_enabled')) ?? '0';
  const nominal = (await getConfig('deposit_nominal')) ?? '0';
  const [akunKas, booking, pengembalian, denda] = await Promise.all([
    D.daftarAkunKas(), D.bookingDeposit(), D.depositBelumDikembalikan(), D.dendaTerbuka(turso()),
  ]);
  return NextResponse.json({ enabled: enabled === '1', nominal: Number(nominal), akunKas, booking, pengembalian, denda });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || !canAccess(user.role)) return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });

  const body = await req.json() as {
    enabled?: boolean; nominal?: number; aksi?: string; noBooking?: string; id?: number; akunKas?: number; alasan?: string;
  };
  if (body.aksi) {
    const mati = bilaSudahDiganti();
    if (mati) return mati;
    const tanggal = nowWib().slice(0, 10);
    try {
      if (body.aksi === 'terima') await D.terimaDeposit({ noBooking: String(body.noBooking), nominal: Number(body.nominal), akunKas: Number(body.akunKas), tanggal });
      else if (body.aksi === 'batal') await D.batalkanDeposit(String(body.noBooking), String(body.alasan ?? ''));
      else if (body.aksi === 'kembalikan') await D.kembalikanDeposit(Number(body.id), Number(body.akunKas), tanggal);
      else if (body.aksi === 'bayar-denda') await D.bayarDendaTunai(Number(body.id), Number(body.akunKas), tanggal);
      else return NextResponse.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
    } catch (e) {
      if (e instanceof GalatAturan) return NextResponse.json({ error: e.message }, { status: 409 });
      console.error('[api/ops/admin/deposit]', e);
      return NextResponse.json({ error: 'Terjadi kesalahan pada server.' }, { status: 500 });
    }
    await writeAudit({ requestId: `deposit-${body.aksi}-${Date.now()}`, user, moduleId: 'deposit', action: 'UPDATE', target: `Turso → jurnal_transaksi (${body.aksi})`, newData: body, status: 'sukses' });
    return NextResponse.json({ ok: true });
  }
  if (typeof body.enabled === 'boolean') await setConfig('deposit_enabled', body.enabled ? '1' : '0', user.name);
  if (typeof body.nominal === 'number' && body.nominal >= 0) await setConfig('deposit_nominal', String(body.nominal), user.name);

  return NextResponse.json({ ok: true });
}
