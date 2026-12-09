export type HasilProses = { ok: true; data: unknown } | { ok: false; error: string };

/** Menjalankan proses cron berurutan; satu yang gagal tidak menghentikan yang lain. */
export async function jalankanBeruntun(
  proses: Record<string, () => Promise<unknown>>
): Promise<{ hasil: Record<string, HasilProses>; gagal: boolean }> {
  const hasil: Record<string, HasilProses> = {};
  for (const [nama, jalankan] of Object.entries(proses)) {
    try {
      hasil[nama] = { ok: true, data: await jalankan() };
    } catch (e) {
      console.error(`[cron ${nama}]`, e instanceof Error ? e.message : e);
      hasil[nama] = { ok: false, error: e instanceof Error ? e.message : 'Gagal.' };
    }
  }
  return { hasil, gagal: Object.values(hasil).some((h) => !h.ok) };
}
