import type { Pengecualian } from '@/lib/pengecualian/susun';
import { esc } from './format';

/** Blok peringatan di awal Owner Review. Murni. */
export function pengecualianHtml({ daftar, per }: { daftar: Pengecualian[]; per: string }): string {
  const lewat = daftar.filter((x) => x.status === 'lewat');
  const takDinilai = daftar.filter((x) => x.status === 'tak-dinilai');
  const aman = daftar.length - lewat.length - takDinilai.length;
  const tabel = lewat.length
    ? `<table class="padat"><tr><th style="width:30%">Peringatan</th><th style="width:8%">Jumlah</th><th>Rincian</th></tr>${lewat
        .map((x) => `<tr><td><b>${esc(x.judul)}</b><br><span class="k-ket">Batas: ${esc(x.batas)}</span></td><td>${x.jumlah}</td><td>${x.rincian.map(esc).join('<br>')}${x.catatan ? `<br><span class="k-ket">${esc(x.catatan)}</span>` : ''}</td></tr>`)
        .join('')}</table>`
    : '<p><span class="pil pil-baik">Tidak ada pengecualian</span> Semua yang bisa dinilai masih dalam batas.</p>';
  return `<h2>Peringatan (Management by Exception)</h2>
<p class="catatan">Kondisi per ${esc(per)} · ${lewat.length} peringatan lewat batas · ${aman} dalam batas · ${takDinilai.length} belum bisa dinilai.</p>
${tabel}
${takDinilai.length ? `<p class="catatan">Belum bisa dinilai: ${takDinilai.map((x) => esc(x.judul)).join(', ')}.</p>` : ''}`;
}
