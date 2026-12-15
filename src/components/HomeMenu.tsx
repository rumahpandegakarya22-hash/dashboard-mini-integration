'use client';

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { NAV_LANDING_PAGE } from './module-icons';
import { buildSections, type NavModule } from './nav-sections';

interface Props {
  isOwner: boolean;
  canKelola: boolean;
  canFinance?: boolean;
  canPenerimaan?: boolean;
  tanpaRiwayat?: boolean;
  canLandingPage?: boolean;
  canRiwayatBayar?: boolean;
  canInspeksi?: boolean;
  canKamar?: boolean;
  canTagihan?: boolean;
  canRisiko?: boolean;
  canPreForm?: boolean;
  modules: NavModule[];
}

const EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

export default function HomeMenu({ isOwner, canKelola, canFinance, canPenerimaan, tanpaRiwayat, canLandingPage, canRiwayatBayar, canInspeksi, canKamar, canTagihan, canRisiko, canPreForm, modules }: Props) {
  const sections = buildSections(modules, { isOwner, canKelola, canFinance, canPenerimaan, canRiwayatBayar, tanpaRiwayat, canInspeksi, canKamar, canTagihan, canRisiko, canPreForm });

  let cardIndex = 0;

  function ModuleCard({ id, title, href, icon: Icon, external }: NavModule & { href: string; icon: LucideIcon; external?: boolean }) {
    const i = cardIndex++;
    const isi = (
      <>
        <span className="icon-tile" aria-hidden>
          <Icon size={20} />
        </span>
        <span className="module-card-title">{title}</span>
      </>
    );
    return (
      <motion.div
        key={id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: Math.min(i * 0.03, 0.3), ease: EASE }}
        whileTap={{ scale: 0.97 }}
      >
        {external ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="module-card border-beam">
            {isi}
          </a>
        ) : (
          <Link href={href} className="module-card border-beam">
            {isi}
          </Link>
        )}
      </motion.div>
    );
  }

  return (
    <>
      {modules.length === 0 && !isOwner && (
        <div className="card">
          <p className="muted">Tidak ada modul untuk role ini. Hubungi Owner jika ini tidak sesuai.</p>
        </div>
      )}

      {sections.map((sec) => (
        <section key={sec.key} aria-label={sec.label}>
          <h2 className="section-title">{sec.label}</h2>
          <div className="module-grid">
            {sec.items.map((n) => (
              <ModuleCard key={n.href} id={n.href} title={n.label} href={n.href} icon={n.icon} />
            ))}
          </div>
        </section>
      ))}

      {canLandingPage && (
        <section aria-label="Website">
          <h2 className="section-title">Website</h2>
          <div className="module-grid">
            <ModuleCard id="landing-page" title={NAV_LANDING_PAGE.label} href={NAV_LANDING_PAGE.href} icon={NAV_LANDING_PAGE.icon} external />
          </div>
        </section>
      )}
    </>
  );
}
