'use client';

import { useEffect, useRef, useState } from 'react';
import { animate, useInView } from 'framer-motion';
import { trendBadge } from '@/lib/dashboard/format';

/** Ubah warna hex dalam string gradien jadi rgba dengan alpha — verbatim `glassify()`. */
const glassify = (grad: string, a: number): string =>
  String(grad).replace(/#([0-9a-fA-F]{6})/g, (_m, h: string) => {
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  });

/** Pecah string angka terformat ("Rp1,2 Jt", "82 %", "24") jadi prefix/angka/suffix
 *  supaya bisa dihitung naik dari 0 tanpa kehilangan format aslinya (item 5 UAT). */
function splitFormattedNumber(v: string): { prefix: string; suffix: string; target: number; decimals: number } | null {
  const m = v.match(/-?\d[\d.,]*/);
  if (!m || m.index == null) return null;
  const numStr = m[0];
  const commaIdx = numStr.lastIndexOf(',');
  const decimals = commaIdx >= 0 ? numStr.length - commaIdx - 1 : 0;
  const target = parseFloat(numStr.replace(/\./g, '').replace(',', '.'));
  if (isNaN(target)) return null;
  return { prefix: v.slice(0, m.index), suffix: v.slice(m.index + numStr.length), target, decimals };
}

/** Nilai scorecard yang menghitung naik dari 0 ke nilai akhir saat masuk (item 5 UAT). */
function CountUpValue({ value, delay }: { value: string | number; delay: number }) {
  const str = String(value);
  const parts = splitFormattedNumber(str);
  const fmt = (n: number) =>
    parts
      ? parts.prefix +
        n.toLocaleString('id-ID', { minimumFractionDigits: parts.decimals, maximumFractionDigits: parts.decimals }) +
        parts.suffix
      : str;

  const ref = useRef<HTMLSpanElement>(null);
  const terlihat = useInView(ref, { once: true });

  const [display, setDisplay] = useState(() => (parts ? fmt(0) : str));

  useEffect(() => {
    if (!parts) {
      setDisplay(str);
      return;
    }
    setDisplay(fmt(0));
    if (!terlihat) return;
    const controls = animate(0, parts.target, {
      duration: 1.4,
      delay,
      ease: [0.22, 0.61, 0.36, 1],
      onUpdate: (n) => setDisplay(fmt(n))
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [str, terlihat]);

  return <span ref={ref}>{display}</span>;
}

export interface StatCardData {
  label: string;
  value: string | number;
  /** Deret untuk sparkline + perhitungan tren. */
  spark?: number[];
  /** Badge manual, dipakai hanya bila `spark` tidak cukup panjang. */
  badge?: string;
  dir?: 'up' | 'down';
  /** Gradien latar kartu. */
  bg: string;
  onDark?: boolean;
  /** Baris keterangan di bawah nilai (target, satuan kedua, konteks). */
  sub?: string;
  /** Penanda kelompok kerja (Admin / Finance) untuk kartu satu halaman multi-divisi. */
  grp?: 'admin' | 'finance';
  /** 0-100: bar pencapaian tipis di dasar kartu. */
  progress?: number | null;
}

function StatCard(c: StatCardData & { index?: number }) {
  const hasSeries = Array.isArray(c.spark) && c.spark.length > 1;
  const t = hasSeries ? trendBadge(c.spark) : c.badge ? { badge: c.badge, dir: c.dir || 'up' } : null;

  const up = t ? t.dir !== 'down' : true;
  const arrow = up ? '▲' : '▼';

  return (
    <article
      className={`stat-card${c.onDark ? ' on-dark' : ''}${c.grp ? ` grp grp-${c.grp}` : ''}${t ? ' has-badge' : ''}`}
      style={{ background: glassify(c.bg, 0.58), position: 'relative' }}
    >
      <span className="stat-card__head">
        <span className="stat-card__label">{c.label}</span>
        {t && (
          <span className={`stat-card__badge ${up ? 'up' : 'down'}`} title="Dibanding periode sebelumnya">
            {arrow} {t.badge}
          </span>
        )}
      </span>
      <span
        className="stat-card__value"
      >
        <CountUpValue value={c.value} delay={Math.min((c.index ?? 0) * 0.04, 0.32) + 0.08} />
      </span>
      {c.sub && <span className="stat-card__sub">{c.sub}</span>}
      {c.progress != null && (
        <span className="stat-card__bar" aria-hidden>
          <i style={{ width: `${Math.max(0, Math.min(100, c.progress))}%` }} />
        </span>
      )}
    </article>
  );
}

export function StatGrid({ cards, cols }: { cards: StatCardData[]; cols: number }) {
  return (
    <section className="stat-grid" style={{ ['--cols' as any]: cols }}>
      {cards.map((c, i) => (
        <StatCard key={i} index={i} {...c} />
      ))}
    </section>
  );
}

export default StatCard;
