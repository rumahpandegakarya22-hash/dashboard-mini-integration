import { Card, CardContent } from '@/components/bi/ui/card';

export const KORELASI = 'Korelasi bukan sebab-akibat: angka ini menunjukkan pola yang terjadi bersamaan, bukan bukti bahwa satu hal menyebabkan yang lain.';

export function Catatan({ teks }: { teks: string }) {
  return <p className="text-xs text-muted-foreground">{teks}</p>;
}

export function Kartu({ label, nilai, sub }: { label: string; nilai: string; sub?: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className="tabular text-xl font-semibold tracking-tight">{nilai}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </CardContent>
    </Card>
  );
}
