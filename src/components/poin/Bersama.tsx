'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, CircleCheck } from 'lucide-react';

export const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
export const HALUS = [0.22, 0.61, 0.36, 1] as const;

export function Tab<T extends string>({ label, daftar, aktif, pilih }: {
  label: string;
  daftar: readonly { id: T; teks: string; jumlah?: number }[];
  aktif: T;
  pilih: (id: T) => void;
}) {
  const id = useId();
  return (
    <div className="pn-tabs" role="group" aria-label={label}>
      {daftar.map((d) => (
        <button key={d.id} type="button" aria-pressed={aktif === d.id} onClick={() => pilih(d.id)}>
          {aktif === d.id && <motion.span layoutId={id} className="pn-pil" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span>
            {d.teks}
            {!!d.jumlah && <span className="pn-hitung">{d.jumlah}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Lipat({ buka, ubah, kepala, className, gaya, children }: {
  buka: boolean;
  ubah: () => void;
  kepala: React.ReactNode;
  className: string;
  gaya?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section className={className} style={gaya} data-open={buka}>
      <button type="button" className="pn-kepala" aria-expanded={buka} aria-controls={id} onClick={ubah}>
        {kepala}
        <ChevronDown size={18} className="pn-chevron" aria-hidden />
      </button>
      <motion.div
        id={id}
        inert={!buka || undefined}
        initial={false}
        animate={{ height: buka ? 'auto' : 0, opacity: buka ? 1 : 0 }}
        transition={{ duration: 0.28, ease: HALUS }}
        style={{ overflow: 'hidden' }}
      >
        {children}
      </motion.div>
    </section>
  );
}

/** Pemberitahuan sukses singkat di atas layar. */
export function useToast() {
  const [teks, setTeks] = useState<string | null>(null);
  const jeda = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(jeda.current), []);
  const tampil = useCallback((t: string) => {
    clearTimeout(jeda.current);
    setTeks(t);
    jeda.current = setTimeout(() => setTeks(null), 2800);
  }, []);
  const toast = (
    <AnimatePresence>
      {teks && (
        <motion.div className="pn-toast" role="status" initial={{ opacity: 0, y: -14, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, x: '-50%' }}>
          <CircleCheck size={16} aria-hidden />
          <span>{teks}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return [toast, tampil] as const;
}
