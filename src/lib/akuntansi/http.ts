/* Penjaga peran dan penerjemahan galat untuk route /api/ops/keuangan/*. */
import { NextResponse } from 'next/server';
import { getSessionUser, type SessionUser } from '../core/auth';
import { isAdmin, isFinance } from '../core/roles';
import { bukuBaru } from '../laporan/sumber';
import { AkuntansiError } from './posting';

export async function jagaKeuangan(): Promise<SessionUser | NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (!isFinance(user.role)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!bukuBaru()) return NextResponse.json({ error: 'Menu keuangan baru belum diaktifkan.' }, { status: 409 });
  return user;
}

/** Uang penghuni (tagihan, DP, deposit): Owner, Admin, Finance. Hanya hidup di buku baru. */
export async function jagaPenghuni(): Promise<SessionUser | NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Belum login.' }, { status: 401 });
  if (!isAdmin(user.role) && !isFinance(user.role)) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!bukuBaru()) return NextResponse.json({ error: 'Menu tagihan belum diaktifkan.' }, { status: 409 });
  return user;
}

export function balasanGalat(e: unknown): NextResponse {
  if (e instanceof AkuntansiError) {
    const status = e.kode === 'MIRIP' || e.kode === 'SUDAH_BATAL' ? 409 : 400;
    return NextResponse.json({ error: e.message, kode: e.kode }, { status });
  }
  console.error('[keuangan]', e);
  return NextResponse.json({ error: 'Terjadi kesalahan. Coba lagi.' }, { status: 500 });
}

export const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
