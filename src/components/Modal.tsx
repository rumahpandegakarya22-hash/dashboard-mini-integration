'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

const tanpaLangganan = () => () => {};

export default function Modal({
  open,
  title,
  onClose,
  children,
  lebar
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Lebar maksimum panel (px) untuk isi lebar seperti preview dokumen. */
  lebar?: number;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Portal hanya ada di browser. false saat hydration agar hasilnya sama dengan render server.
  const diBrowser = useSyncExternalStore(tanpaLangganan, () => true, () => false);
  // onClose dari induk berupa fungsi baru tiap render. Jika masuk dependency efek,
  // efek jalan ulang tiap ketikan dan focus() merebut fokus dari input.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);

    const overflowLama = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    panelRef.current?.focus();

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflowLama;
    };
  }, [open]);

  if (!diBrowser) return null;

  return createPortal(
    <div data-app="ops">
      <AnimatePresence>
        {open && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {

              if (e.target === e.currentTarget) onClose();
            }}
          >
            <motion.div
              ref={panelRef}
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-label={title}
              tabIndex={-1}
              style={lebar ? { width: `min(${lebar}px, 94vw)`, maxWidth: 'none' } : undefined}
              initial={{ opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.25, ease: [0.22, 0.61, 0.36, 1] }}
            >
              <div className="modal-head">
                <h2 className="modal-title">{title}</h2>
                <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup">
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">{children}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}
