import { BarChart3 } from 'lucide-react';

export default function Merek({ judul = false }: { judul?: boolean }) {
  const Teks = judul ? 'h1' : 'p';
  return (
    <div className="flex h-16 items-center gap-3 border-b px-5">
      <span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary"><BarChart3 className="size-5" aria-hidden /></span>
      <Teks className="text-sm font-semibold leading-tight">Business Analytics</Teks>
    </div>
  );
}
