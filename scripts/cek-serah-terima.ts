/* Memeriksa bahwa paket yang diserahkan ke pembeli tidak membawa data atau rahasia pemilik.
   Memeriksa semua berkas yang dilacak git. Pakai: npx tsx scripts/cek-serah-terima.ts */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

// Dokumen internal pemilik dan berkas uji; tidak ikut paket pembeli.
const ABAIKAN = /^(docs\/superpowers\/|docs\/CATATAN-TEKNIS\.md|docs\/Catatan-Audit|\.env\.test|e2e\/|scripts\/cek-serah-terima\.ts|package-lock\.json)|\.test\.ts$/;

const POLA: [string, RegExp][] = [
  ['nama usaha pemilik', /Tiga Dara|TIGA DARA|Pandega|rumahpandega/],
  ['kunci rahasia', /sk_live_|sk_test_[A-Za-z0-9]{10,}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|AIza[0-9A-Za-z_-]{30,}/],
  ['token Turso', /libsql:\/\/[a-z0-9-]+\.turso\.io/i],
  ['nomor rekening', /\b\d{4}-\d{4}-\d{4}-\d{3}\b/]
];
const BERKAS_TERLARANG = /(^|\/)(\.env(\.local|\.example)?|backups\/.*|.*\.(db|sqlite|dump))$/;

const berkas = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
const temuan: string[] = [];
for (const f of berkas) {
  if (BERKAS_TERLARANG.test(f)) temuan.push(`berkas terlarang: ${f}`);
  if (ABAIKAN.test(f) || !fs.existsSync(f)) continue;
  if (!/\.(ts|tsx|js|mjs|cjs|json|md|sql|css|yml|yaml|html|template)$/.test(f)) continue;
  const isi = fs.readFileSync(f, 'utf8');
  for (const [nama, re] of POLA) if (re.test(isi)) temuan.push(`${nama}: ${f}`);
}
if (temuan.length) {
  console.log(temuan.join('\n'));
  console.log(`\n${temuan.length} temuan. Bersihkan sebelum menyerahkan paket.`);
  process.exit(1);
}
console.log('Bersih: tidak ada nama usaha, kunci, atau data pemilik di berkas terlacak.');
