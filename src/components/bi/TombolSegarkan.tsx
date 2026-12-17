'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

async function panggil(langkah?: string): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const r = await fetch('/api/bi/segarkan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(langkah ? { langkah } : {}) });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

export default function TombolSegarkan() {
  const router = useRouter();
  const [jalan, setJalan] = useState(false);
  const [info, setInfo] = useState('');
  const [galat, setGalat] = useState('');

  async function mulai() {
    setJalan(true);
    setGalat('');
    try {
      const daftar = await panggil();
      if (!daftar.ok) throw new Error(String(daftar.data.error ?? 'Gagal memulai pembaruan.'));
      const langkah = daftar.data.langkah as string[];
      for (const [i, id] of langkah.entries()) {
        setInfo(`Memuat ${i + 1} dari ${langkah.length} (${id})`);
        const r = await panggil(id);
        if (!r.ok) throw new Error(String(r.data.error ?? `Langkah ${id} gagal.`));
        if (r.data.status !== 'ok') throw new Error(String(r.data.pesan ?? `Langkah ${id} ${r.data.status}.`));
      }
      setInfo('Selesai.');
    } catch (e) {
      setGalat(e instanceof Error ? e.message : 'Pembaruan gagal.');
    } finally {
      setJalan(false);
      router.refresh();
    }
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
      <button type="button" className="btn" onClick={mulai} disabled={jalan}>
        {jalan ? 'Memperbarui…' : 'Segarkan data'}
      </button>
      {info && !galat && <span aria-live="polite">{info}</span>}
      {galat && <span role="alert" style={{ color: 'var(--danger, #c0392b)' }}>{galat}</span>}
    </div>
  );
}
