/* Geometri grafik analitik (posisi batang, garis, sumbu). Satu sumber untuk komponen dashboard
   dan SVG PDF; keduanya tinggal menggambar. */

import { teksNilai, type SpekGrafik } from './susun';
import { angkaBagus } from './statistik';

/** Palet kategorikal acuan yang sudah lolos uji buta warna; urutannya tetap. */
export const WARNA_TERANG = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300'];

/** Peran warna: 'utama' = satu seri (warna brand), 'garis' = garis kumulatif Pareto, angka = slot kategorikal. */
export type PeranWarna = 'utama' | 'garis' | number;

export const warnaBatang = (s: SpekGrafik, i: number): PeranWarna => (s.batang.length > 1 ? i : 'utama');
export const warnaGaris = (s: SpekGrafik, i: number): PeranWarna => (s.paretoPersen ? 'garis' : s.garis.length > 1 ? i : 'utama');

export function legenda(s: SpekGrafik): { nama: string; warna: PeranWarna; garis: boolean }[] {
  const item = [
    ...s.batang.map((x, i) => ({ nama: x.nama, warna: warnaBatang(s, i), garis: false })),
    ...s.garis.map((x, i) => ({ nama: x.nama, warna: warnaGaris(s, i), garis: true })),
  ];
  return item.length > 1 ? item : [];
}

export function tataLetak(s: SpekGrafik, w: number, h: number) {
  const n = Math.max(1, s.kategori.length);
  const padL = 58;
  const padR = s.paretoPersen ? 40 : 10;
  const padT = 16;
  const slot = (w - padL - padR) / n;
  const panjang = Math.max(0, ...s.kategori.map((k) => k.length));
  const putarX = panjang * 5.6 > slot - 4;
  const padB = putarX ? 30 + Math.min(52, panjang * 3.3) : 36;
  const plot = { x0: padL, x1: w - padR, y0: padT, y1: h - padB };
  const tinggi = plot.y1 - plot.y0;

  const tumpukan = s.kategori.map((_, i) => s.batang.reduce((t, x) => t + Math.max(0, x.nilai[i] ?? 0), 0));
  const semua = [...tumpukan, ...s.garis.flatMap((x) => x.nilai.map((v) => v ?? 0))];
  const maks = Math.max(0, ...semua) || 1;
  let langkah: number;
  let atas: number;
  if (s.maksY) {
    atas = s.maksY;
    langkah = atas / 5;
  } else {
    langkah = angkaBagus(maks / 4);
    if (semua.every((v) => Number.isInteger(v))) langkah = Math.max(1, Math.ceil(langkah));
    atas = Math.ceil(maks / langkah - 1e-9) * langkah;
  }
  const Y = (v: number) => plot.y1 - (Math.min(atas, Math.max(0, v)) / atas) * tinggi;
  const X = (i: number) => padL + slot * (i + 0.5);
  const satuanSumbu = s.satuan === 'persen' ? 'angka' : s.satuan;
  const jumlahTik = Math.round(atas / langkah);
  const tikY = Array.from({ length: jumlahTik + 1 }, (_, i) => ({
    y: Y(langkah * i),
    kiri: teksNilai(langkah * i, satuanSumbu),
    kanan: s.paretoPersen ? `${Math.round((100 * i) / jumlahTik)}%` : undefined,
  }));

  const lompat = Math.max(1, Math.ceil((putarX ? 15 : 1) / slot));
  const tikX = s.kategori
    .map((teks, i) => ({ x: X(i), teks: teks.length > 18 ? `${teks.slice(0, 17)}…` : teks, i }))
    // Dihitung dari belakang supaya kategori terbaru selalu berlabel.
    .filter((t) => (n - 1 - t.i) % lompat === 0);

  const lebar = s.rapat ? slot : Math.min(slot * 0.68, 46);
  const batang: { x: number; y: number; w: number; h: number; seri: number; kat: number; nilai: number }[] = [];
  for (let i = 0; i < s.kategori.length; i++) {
    let dasar = 0;
    s.batang.forEach((x, seri) => {
      const v = x.nilai[i] ?? 0;
      if (v <= 0) return;
      const y = Y(dasar + v);
      batang.push({ x: X(i) - lebar / 2, y, w: lebar, h: Y(dasar) - y, seri, kat: i, nilai: v });
      dasar += v;
    });
  }

  const garis = s.garis.map((x, seri) => {
    const segmen: string[][] = [[]];
    const titik: { x: number; y: number; kat: number; nilai: number }[] = [];
    x.nilai.forEach((v, i) => {
      if (v == null) {
        if (segmen[segmen.length - 1].length) segmen.push([]);
        return;
      }
      segmen[segmen.length - 1].push(`${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
      titik.push({ x: X(i), y: Y(v), kat: i, nilai: v });
    });
    return { seri, segmen: segmen.filter((g) => g.length).map((g) => g.join(' ')), titik };
  });

  // Label nilai hanya bila terbaca: satu seri dan jarak antar kategori cukup. Selebihnya ada di tabel dan tooltip.
  const adaRuang = slot >= (s.satuan === 'angka' ? 24 : 40);
  const label = !adaRuang
    ? []
    : s.batang.length === 1
      ? batang.map((b) => ({ x: b.x + b.w / 2, y: b.y - (s.paretoPersen ? 8 : 4), teks: teksNilai(b.nilai, s.satuan) }))
      : !s.batang.length && s.garis.length === 1
        ? garis[0].titik.map((t) => ({ x: t.x, y: t.y - 7, teks: teksNilai(t.nilai, s.satuan) }))
        : [];

  return { plot, putarX, tikY, tikX, batang, garis, label, y80: s.paretoPersen ? Y(atas * 0.8) : undefined };
}
