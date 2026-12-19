'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, Calculator, ClipboardCheck, LayoutDashboard, TrendingUp, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export const MENU: { href: string; label: string; judul: string; deskripsi: string; ikon: LucideIcon }[] = [
  { href: '/bi', label: 'Ringkasan', judul: 'Ringkasan', deskripsi: 'Kinerja bulanan: okupansi, pendapatan, beban, dan NOI.', ikon: LayoutDashboard },
  { href: '/bi/kalkulator', label: 'Kalkulator', judul: 'Kalkulator Bisnis', deskripsi: 'Hitung titik impas dan proyeksi untuk usaha apa pun.', ikon: Calculator },
  { href: '/bi/kelayakan', label: 'Studi Kelayakan', judul: 'Studi Kelayakan', deskripsi: 'NPV, IRR, balik modal, skenario, dan simulasi risiko.', ikon: ClipboardCheck },
  { href: '/bi/evaluasi', label: 'Evaluasi', judul: 'Evaluasi', deskripsi: 'Pertumbuhan tahunan, harga terhadap segmen, dan elastisitas.', ikon: TrendingUp }
];

export const halamanAktif = (path: string) => MENU.find((m) => (m.href === '/bi' ? path === '/bi' : path.startsWith(m.href))) ?? MENU[0];

export default function BiNav() {
  const path = usePathname();
  const aktif = halamanAktif(path);
  return (
    <nav aria-label="Menu Business Analytics" className="flex flex-1 flex-col gap-1 p-3">
      {MENU.map((m) => (
        <Link
          key={m.href}
          href={m.href}
          aria-current={aktif.href === m.href ? 'page' : undefined}
          className={cn(
            'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-200',
            aktif.href === m.href ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <m.ikon className="size-4 shrink-0" aria-hidden />
          {m.label}
        </Link>
      ))}
      <Link href="/dashboard" className="mt-auto flex h-10 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground">
        <ArrowLeft className="size-4 shrink-0" aria-hidden />
        Kembali ke Dashboard
      </Link>
    </nav>
  );
}
