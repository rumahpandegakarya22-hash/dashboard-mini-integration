import { NextResponse } from 'next/server';
import { bukuBaru } from '@/lib/laporan/sumber';
import { PESAN_MODUL_LAMA } from './modul-lama';

/** Balasan 410 untuk jalur pencatatan lama; null bila jalur itu masih hidup. */
export const bilaSudahDiganti = (mati = bukuBaru()): NextResponse | null =>
  mati ? NextResponse.json({ error: PESAN_MODUL_LAMA }, { status: 410 }) : null;
