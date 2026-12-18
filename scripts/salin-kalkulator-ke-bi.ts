/* Salin skenario Kalkulator Bisnis dari DB operasional ke DB BI. Tabel lama tidak dihapus.
   Pakai: npx tsx scripts/salin-kalkulator-ke-bi.ts            (dry-run: hanya menghitung)
          npx tsx scripts/salin-kalkulator-ke-bi.ts --commit    (menyalin) */
import './_env';
import { turso } from '../src/lib/core/turso';
import { biDb } from '../src/lib/bi/db';
import { salinKalkulator } from '../src/lib/bi/kalkulator/salin';

async function main() {
  const ops = turso();
  const bi = biDb();
  if (!process.argv.includes('--commit')) {
    const lama = Number((await ops.execute('SELECT COUNT(*) n FROM kalkulator_skenario')).rows[0].n);
    const sudah = Number((await bi.execute("SELECT COUNT(*) n FROM skenario WHERE sumber_ref LIKE 'kalkulator_skenario:%'")).rows[0].n);
    console.log(`DRY-RUN. Skenario di DB lama: ${lama}; sudah di BI: ${sudah}. Jalankan dengan --commit untuk menyalin.`);
    return;
  }
  console.log('Hasil:', await salinKalkulator(ops, bi));
}
main().finally(() => process.exit());
