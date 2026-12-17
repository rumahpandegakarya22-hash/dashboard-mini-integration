'use client';

import { useState } from 'react';

export default function EvaluasiTabs({ tab }: { tab: { id: string; judul: string; isi: React.ReactNode }[] }) {
  const [aktif, setAktif] = useState(tab[0].id);
  return (
    <div>
      <div role="tablist" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {tab.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={aktif === t.id} className={`kalk-btn${aktif === t.id ? '' : ' ghost'}`} onClick={() => setAktif(t.id)}>{t.judul}</button>
        ))}
      </div>
      {tab.map((t) => <div key={t.id} role="tabpanel" hidden={aktif !== t.id}>{t.isi}</div>)}
    </div>
  );
}
