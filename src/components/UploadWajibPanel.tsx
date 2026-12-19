'use client';

import { useEffect, useState } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';

interface Item {
  id: string;
  label: string;
  wajib: boolean;
}

export default function UploadWajibPanel() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/ops/admin/upload-wajib')
      .then(async (res) => {
        const json = (await res.json()) as { items?: Item[]; error?: string };
        if (!res.ok) throw new Error(json.error || 'Gagal memuat.');
        setItems(json.items ?? []);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Gagal memuat.'));
  }, []);

  // Tersimpan langsung saat saklar digeser; dikembalikan bila gagal.
  async function ubah(id: string, wajib: boolean) {
    setBusy(id);
    setError('');
    try {
      const res = await fetch('/api/ops/admin/upload-wajib', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, wajib })
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      setItems((prev) => prev?.map((i) => (i.id === id ? { ...i, wajib } : i)) ?? null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="form-col" style={{ maxWidth: 640 }}>
      {error && (
        <div className="banner error" role="alert">
          <CircleAlert size={16} />
          <span>{error}</span>
        </div>
      )}
      {items === null && !error && (
        <div className="card" aria-busy="true">
          <div className="skeleton" style={{ height: 20, width: '50%' }} />
        </div>
      )}
      {items && (
        <div className="card form-col">
          <span className="muted" style={{ fontSize: '0.8rem' }}>
            Aktif = berkas wajib diunggah. Nonaktif = kolom upload tetap ada tapi boleh dikosongkan. Berlaku langsung untuk semua user.
          </span>
          {items.map((i) => (
            <div className="switch-row" key={i.id}>
              <div>
                <div className="switch-label">{i.label}</div>
                <span className="muted" style={{ fontSize: '0.75rem' }}>
                  <code>{i.id}</code>
                </span>
              </div>
              <label className="switch" aria-label={`Upload wajib: ${i.label}`}>
                <input type="checkbox" checked={i.wajib} disabled={busy !== null} onChange={(e) => ubah(i.id, e.target.checked)} />
                <span className="track" />
                <span className="thumb" />
              </label>
              {busy === i.id && <LoaderCircle size={18} className="spin" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
