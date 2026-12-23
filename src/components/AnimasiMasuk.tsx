'use client';

import { useEffect } from 'react';

const KARTU =
  'article, .card, .sec-card, .pl-kotak, .wo-pengajuan-baris, .glass-panel, .glass-card, .bento-card, .module-card, .bg-card, .receipt-row, .user-row, .upload-card';
const GRAFIK = '.chart > svg, .donut__chart > svg, .funnel svg';
const TARGET = `${KARTU}, ${GRAFIK}, tbody tr, .page-head, .banner, main > *`;

const SUDUT = ['left top', 'right top', 'left bottom', 'right bottom'];
const PEGAS = 'cubic-bezier(0.34, 1.4, 0.64, 1)';
const HALUS = 'cubic-bezier(0.22, 0.61, 0.36, 1)';

/** Gerak isi kartu; dipakai bergiliran antar kartu supaya tidak monoton. */
const ISI: Keyframe[] = [
  { opacity: 0, translate: '0 14px' },
  { opacity: 0, translate: '-18px 0' },
  { opacity: 0, filter: 'blur(8px)' },
  { opacity: 0, scale: 0.85 }
];

/** translate/scale/rotate dipakai, bukan transform, agar tidak menimpa framer-motion dan hover. */
function gerak(el: Element, dari: Keyframe, durasi: number, easing = HALUS, delay = 0) {
  const ke: Keyframe = { opacity: 1, translate: '0 0', scale: 1, rotate: '0deg' };
  const akhir = Object.fromEntries(Object.keys(dari).map((k) => [k, ke[k] ?? dari[k]]));
  if (dari.filter) akhir.filter = 'blur(0)';
  if (dari.clipPath) akhir.clipPath = 'inset(0 0 0 0)';
  // fill backwards: tidak menyisakan style, jadi dropdown/modal fixed tidak terpotong.
  return el.animate([dari, akhir], { duration: durasi, easing, delay, fill: 'backwards' });
}

export default function AnimasiMasuk() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const sudah = new WeakSet<Element>();
    const antre = new Map<Element, Animation[]>();
    let urutan = 0;

    const sisaSplash = () => {
      const a = document.querySelector('.splash')?.getAnimations()[0];
      return a && a.playState === 'running' ? Math.max(0, 800 - Number(a.currentTime ?? 0)) : 0;
    };

    const siapkan = (el: Element) => {
      // Pembungkus yang berisi kartu tidak dianimasikan: kartunya sendiri yang bergerak.
      if (!el.matches(`${KARTU}, ${GRAFIK}, tbody tr, .page-head, .banner`) && el.querySelector(TARGET)) return;
      const i = urutan++;
      let anim: Animation[];
      if (el.matches(GRAFIK)) {
        anim = el.closest('.donut__chart')
          ? [gerak(el, { opacity: 0, rotate: '-120deg', scale: 0.6 }, 900, PEGAS)]
          : [gerak(el, { clipPath: 'inset(0 100% 0 0)' }, 900)];
      } else if (el.matches(KARTU)) {
        const sudut = SUDUT[i % SUDUT.length];
        anim = [gerak(el, { opacity: 0, scale: 0.72, transformOrigin: sudut }, 550, PEGAS)];
        Array.from(el.children)
          .filter((c) => !c.matches(KARTU))
          .forEach((c, n) => anim.push(gerak(c, ISI[(i + n) % ISI.length], 450, HALUS, 180 + Math.min(n, 5) * 90)));
      } else if (el.matches('tbody tr')) {
        anim = [gerak(el, { opacity: 0, translate: '-24px 0' }, 400)];
      } else if (el.matches('.banner')) {
        anim = [gerak(el, { opacity: 0, clipPath: 'inset(0 50% 0 50%)' }, 500)];
      } else {
        anim = [gerak(el, { opacity: 0, translate: '0 24px', filter: 'blur(6px)' }, 500)];
      }
      anim.forEach((a) => a.pause());
      antre.set(el, anim);
      io.observe(el);
    };

    // Dimainkan saat terlihat di layar, bukan saat mount, supaya grafik di bawah lipatan ikut terlihat.
    const io = new IntersectionObserver(
      (entries) => {
        const tunggu = sisaSplash();
        entries
          .filter((e) => e.isIntersecting)
          .forEach((e, i) => {
            const jeda = tunggu + Math.min(i * 90, 900);
            antre.get(e.target)?.forEach((a) => {
              const dasar = Number(a.effect?.getTiming().delay ?? 0);
              a.effect?.updateTiming({ delay: dasar + jeda });
              a.play();
            });
            if (e.target.matches(GRAFIK)) {
              e.target.querySelectorAll<SVGElement>('rect:not(.line-hit), polygon').forEach((bentuk, n) => {
                bentuk.style.transformBox = 'fill-box';
                gerak(bentuk, { scale: '1 0', transformOrigin: 'center bottom' }, 650, PEGAS, jeda + 150 + Math.min(n * 60, 700));
              });
            }
            antre.delete(e.target);
            io.unobserve(e.target);
          });
      },
      { rootMargin: '0px 0px -24px 0px' }
    );

    const pindai = (akar: Element) => {
      const daftar = [...(akar.matches(TARGET) ? [akar] : []), ...akar.querySelectorAll(TARGET)];
      for (const el of daftar) {
        if (sudah.has(el)) continue;
        sudah.add(el);
        siapkan(el);
      }
    };

    pindai(document.body);
    const mo = new MutationObserver((daftar) => {
      for (const m of daftar) m.addedNodes.forEach((n) => n instanceof Element && pindai(n));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    const tampilkanSemua = () => antre.forEach((anim) => anim.forEach((a) => a.cancel()));
    window.addEventListener('beforeprint', tampilkanSemua);

    return () => {
      mo.disconnect();
      io.disconnect();
      tampilkanSemua();
      window.removeEventListener('beforeprint', tampilkanSemua);
    };
  }, []);

  return null;
}
