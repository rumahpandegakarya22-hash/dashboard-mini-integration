'use client';

import { motion } from 'framer-motion';
import { teksNilai, teksStatistik, type SpekGrafik } from '@/lib/analitik/susun';
import { legenda, tataLetak, warnaBatang, warnaGaris, type PeranWarna } from '@/lib/analitik/tata-letak';
import ChartCard, { ChartLegend, EmptyCard } from './ChartCard';
import { useBox } from './useBox';

const warna = (p: PeranWarna) => (typeof p === 'number' ? `var(--an-${p + 1})` : `var(--an-${p})`);

/** Digambar 1:1 dengan lebar kartu, jadi teks tidak mengecil di HP. */
function Gambar({ s }: { s: SpekGrafik }) {
  const { ref, w, h } = useBox(520, 280);
  const t = tataLetak(s, w, h);
  const { x0, x1, y0, y1 } = t.plot;
  return (
    <div className="chart an-chart" ref={ref}>
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={s.judul}>
        {t.tikY.map((k, i) => (
          <g key={i}>
            <line x1={x0} x2={x1} y1={k.y} y2={k.y} stroke="var(--rail)" />
            <text className="chart-axis" x={x0 - 6} y={k.y + 3} textAnchor="end">{k.kiri}</text>
            {k.kanan && <text className="chart-axis" x={x1 + 6} y={k.y + 3}>{k.kanan}</text>}
          </g>
        ))}
        {t.y80 != null && <line x1={x0} x2={x1} y1={t.y80} y2={t.y80} stroke="var(--an-garis)" strokeDasharray="4 4" opacity=".6" />}
        {t.batang.map((b) => (
          <motion.rect
            key={`${b.kat}-${b.seri}`}
            x={b.x}
            width={b.w}
            fill={warna(warnaBatang(s, b.seri))}
            // Celah 1px warna latar memisahkan batang menempel dan segmen tumpukan.
            stroke="var(--an-celah)"
            strokeWidth={1}
            initial={{ y: y1, height: 0 }}
            animate={{ y: b.y, height: b.h }}
            transition={{ duration: 0.5, ease: [0.22, 0.61, 0.36, 1] }}
            data-tip-label={`${s.kategori[b.kat]}${s.batang.length > 1 ? ` · ${s.batang[b.seri].nama}` : ''}`}
            data-tip-value={teksNilai(b.nilai, s.satuan)}
            data-tip-color={warna(warnaBatang(s, b.seri))}
          />
        ))}
        {t.garis.map((g) => {
          const c = warna(warnaGaris(s, g.seri));
          return (
            <g key={g.seri}>
              {g.segmen.map((p, i) => <polyline key={i} points={p} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" />)}
              {g.titik.map((p) => (
                <g key={p.kat}>
                  <circle cx={p.x} cy={p.y} r={3.5} fill={c} />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={11}
                    fill="transparent"
                    data-tip-label={`${s.kategori[p.kat]} · ${s.garis[g.seri].nama}`}
                    data-tip-value={s.paretoPersen ? s.tabel.baris[p.kat]?.[3] : teksNilai(p.nilai, s.satuan)}
                    data-tip-color={c}
                  />
                </g>
              ))}
            </g>
          );
        })}
        {t.label.map((l, i) => <text key={i} className="chart-val" x={l.x} y={l.y} textAnchor="middle">{l.teks}</text>)}
        <line x1={x0} x2={x1} y1={y1} y2={y1} stroke="var(--text-3)" />
        <line x1={x0} x2={x0} y1={y0} y2={y1} stroke="var(--text-3)" />
        {t.tikX.map((k) =>
          t.putarX ? (
            <text key={k.i} className="chart-cat" x={k.x} y={y1 + 12} textAnchor="end" transform={`rotate(-35 ${k.x} ${y1 + 12})`}>{k.teks}</text>
          ) : (
            <text key={k.i} className="chart-cat" x={k.x} y={y1 + 14} textAnchor="middle">{k.teks}</text>
          ),
        )}
        <text className="chart-axis an-judul-sumbu" x={(x0 + x1) / 2} y={h - 4} textAnchor="middle">{s.sumbuX}</text>
        <text className="chart-axis an-judul-sumbu" transform={`translate(11 ${(y0 + y1) / 2}) rotate(-90)`} textAnchor="middle">{s.sumbuY}</text>
      </svg>
    </div>
  );
}

export default function GrafikAnalitik({ s }: { s: SpekGrafik }) {
  if (s.kosong) return <EmptyCard title={s.judul} msg={s.catatan && s.statistik == null ? `Tidak ada data. ${s.catatan}` : undefined} />;
  const item = legenda(s);
  return (
    <ChartCard title={s.judul}>
      <Gambar s={s} />
      {item.length > 0 && <ChartLegend items={item.map((l) => ({ t: l.nama, c: warna(l.warna) }))} />}
      {s.statistik && <p className="an-stat">{teksStatistik(s.statistik)}</p>}
      {s.catatan && <p className="an-catatan">{s.catatan}</p>}
      <details className="an-tabel">
        <summary>{s.statistik ? 'Tabel distribusi frekuensi' : 'Lihat tabel data'}</summary>
        <div className="an-tabel__gulir">
          <table>
            <thead><tr>{s.tabel.kolom.map((k, i) => <th key={i}>{k}</th>)}</tr></thead>
            <tbody>{s.tabel.baris.map((b, i) => <tr key={i}>{b.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </ChartCard>
  );
}
