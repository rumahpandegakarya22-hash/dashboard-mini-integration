/** Nomor item checklist (1–26) yang belum punya foto. Item N/A tidak ada bendanya, jadi dikecualikan. */
export function itemTanpaFoto(items: Record<string, string>, fotos: { item_no: number; url: string }[] | undefined): number[] {
  const ada = new Set((fotos ?? []).filter((f) => f?.url).map((f) => f.item_no));
  return Array.from({ length: 26 }, (_, i) => i + 1).filter(
    (n) => items[`item${String(n).padStart(2, '0')}`] !== 'N/A' && !ada.has(n)
  );
}
