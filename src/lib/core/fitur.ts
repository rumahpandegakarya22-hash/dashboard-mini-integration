import { NextResponse } from 'next/server';

/** Respons untuk fitur yang dimatikan lewat env (mis. integrasi Teman Rara). */
export const fiturMati = () => NextResponse.json({ error: 'Fitur ini tidak aktif.' }, { status: 404 });
