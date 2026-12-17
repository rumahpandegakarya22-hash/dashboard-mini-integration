'use client';

import { useState } from 'react';
import type { RingkasanSkenario } from '@/lib/bi/kelayakan/simpan';
import { teksMetrik } from './format';

export default function BandingSkenario({ daftar }: { daftar: RingkasanSkenario[] }) {
  const [a, setA] = useState<number | ''>('');
  const [b, setB] = useState<number | ''>('');
  const ada = daftar.filter((s) => s.hasil);
  const dua = [a, b].map((id) => ada.find((s) => s.id === id));
  if (ada.length < 2) return <p className="muted">Simpan minimal dua skenario untuk membandingkan.</p>;
  const pilih = (v: number | '', set: (x: number | '') => void, label: string) => (
    <label className="kalk-field">
      <span className="kalk-field__label">{label}</span>
      <select value={v} onChange={(e) => set(e.target.value ? Number(e.target.value) : '')}>
        <option value="">— pilih —</option>
        {ada.map((s) => <option key={s.id} value={s.id}>{s.nama}</option>)}
      </select>
    </label>
  );
  return (
    <div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{pilih(a, setA, 'Skenario A')}{pilih(b, setB, 'Skenario B')}</div>
      {dua[0] && dua[1] && (
        <table style={{ width: '100%', marginTop: 12, borderCollapse: 'collapse' }}>
          <thead><tr><th style={{ textAlign: 'left' }}>Dasar</th><th>{dua[0].nama}</th><th>{dua[1].nama}</th></tr></thead>
          <tbody>
            {([['NPV', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.npv, 'rp')],
              ['IRR tahunan', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.irrTahunan === null ? null : s.hasil!.skenario.dasar.irrTahunan * 100, 'persen')],
              ['Balik modal', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.paybackBulan, 'bulan')],
              ['ROI', (s: RingkasanSkenario) => teksMetrik(s.hasil!.skenario.dasar.roiPct, 'persen')]] as const).map(([nama, f]) => (
              <tr key={nama}><td>{nama}</td><td style={{ textAlign: 'right' }}>{f(dua[0]!)}</td><td style={{ textAlign: 'right' }}>{f(dua[1]!)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
