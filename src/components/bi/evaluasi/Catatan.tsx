export const KORELASI = 'Korelasi bukan sebab-akibat: angka ini menunjukkan pola yang terjadi bersamaan, bukan bukti bahwa satu hal menyebabkan yang lain.';

export function Catatan({ teks }: { teks: string }) {
  return <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>{teks}</p>;
}

export function Kartu({ label, nilai, sub }: { label: string; nilai: string; sub?: string }) {
  return (
    <article className="stat-card">
      <span className="stat-card__head"><span className="stat-card__label">{label}</span></span>
      <span className="stat-card__value">{nilai}</span>
      {sub && <span className="stat-card__sub">{sub}</span>}
    </article>
  );
}
