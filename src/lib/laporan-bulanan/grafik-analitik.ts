/* Bab Analitik Visual untuk PDF: SVG dari geometri yang sama dengan dashboard (analitik/tata-letak). Murni. */

import { teksStatistik, type SpekGrafik } from '@/lib/analitik/susun';
import { legenda, tataLetak, warnaBatang, warnaGaris, WARNA_TERANG, type PeranWarna } from '@/lib/analitik/tata-letak';
import { esc } from './format';
import { PALET } from './palet';

const warna = (p: PeranWarna) => (typeof p === 'number' ? WARNA_TERANG[p] : p === 'garis' ? '#33302f' : PALET.owner.bar[0]);
const f = (v: number) => v.toFixed(1);

function svg(s: SpekGrafik): string {
  const W = 640;
  const H = 250;
  const t = tataLetak(s, W, H);
  const { x0, x1, y0, y1 } = t.plot;
  const teks = (x: number, y: number, isi: string, jangkar = 'middle', ekstra = '') =>
    `<text x="${f(x)}" y="${f(y)}" font-size="9" text-anchor="${jangkar}" fill="#33302f" ${ekstra}>${esc(isi)}</text>`;
  const garis = (a: number, b: number, c: number, d: number, w: string, ekstra = '') =>
    `<line x1="${f(a)}" y1="${f(b)}" x2="${f(c)}" y2="${f(d)}" stroke="${w}" ${ekstra}/>`;
  const isi = [
    ...t.tikY.map((k) => garis(x0, k.y, x1, k.y, '#e3d9d7', 'stroke-width="0.6"') + teks(x0 - 5, k.y + 3, k.kiri, 'end') + (k.kanan ? teks(x1 + 5, k.y + 3, k.kanan, 'start') : '')),
    t.y80 != null ? garis(x0, t.y80, x1, t.y80, '#7a7170', 'stroke-dasharray="4 3"') : '',
    ...t.batang.map((b) => `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" fill="${warna(warnaBatang(s, b.seri))}" stroke="#fff" stroke-width="1"/>`),
    ...t.garis.map((g) => {
      const c = warna(warnaGaris(s, g.seri));
      return g.segmen.map((p) => `<polyline points="${p}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>`).join('') +
        g.titik.map((p) => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="2.6" fill="${c}"/>`).join('');
    }),
    ...t.label.map((l) => teks(l.x, l.y, l.teks, 'middle', 'font-weight="700"')),
    garis(x0, y1, x1, y1, '#7a7170') + garis(x0, y0, x0, y1, '#7a7170'),
    ...t.tikX.map((k) =>
      t.putarX ? teks(k.x, y1 + 11, k.teks, 'end', `transform="rotate(-35 ${f(k.x)} ${f(y1 + 11)})"`) : teks(k.x, y1 + 13, k.teks)),
    teks((x0 + x1) / 2, H - 3, s.sumbuX, 'middle', 'font-weight="700"'),
    teks(0, 0, s.sumbuY, 'middle', `font-weight="700" transform="translate(10 ${f((y0 + y1) / 2)}) rotate(-90)"`),
  ].join('');
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" font-family="Lato, Arial, sans-serif">${isi}</svg>`;
}

function kartu(s: SpekGrafik, nomor: number): string {
  const judul = `<div class="c-judul">8.${nomor} ${esc(s.judul)}</div>`;
  const catatan = s.catatan ? `<div class="catatan">${esc(s.catatan)}</div>` : '';
  if (s.kosong) return `<div class="blok-analitik"><div class="chart">${judul}<div class="c-kosong">Belum ada data pada rentang ini</div>${catatan}</div></div>`;
  const item = legenda(s);
  const keterangan = item.length
    ? `<div class="ch-leg">${item.map((l) => `<span><i style="background:${warna(l.warna)}"></i>${esc(l.nama)}</span>`).join('')}</div>`
    : '';
  const statistik = s.statistik ? `<div class="catatan">${esc(teksStatistik(s.statistik))}</div>` : '';
  const baris = s.tabel.baris.map((b) => `<tr>${b.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  const tabel = `<table class="padat"><tr>${s.tabel.kolom.map((k) => `<th>${esc(k)}</th>`).join('')}</tr>${baris}</table>`;
  return `<div class="blok-analitik"><div class="chart">${judul}${svg(s)}${keterangan}${statistik}${catatan}</div>${tabel}</div>`;
}

export function analitikHtml(grafik: SpekGrafik[]): string {
  const css = '.blok-analitik { page-break-inside: avoid; margin-bottom: 10pt; } .blok-analitik * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .blok-analitik .ch-leg { flex-wrap: wrap; }';
  return `<style>${css}</style>${grafik.map((g, i) => kartu(g, i + 1)).join('')}`;
}
