/* Daftar lisensi dependensi produksi (langsung dan turunan) ke docs/LISENSI-PIHAK-KETIGA.md.
   Menandai lisensi copyleft yang perlu ditinjau sebelum dijual. Pakai: npx tsx scripts/lisensi-dependensi.ts */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const pohon = JSON.parse(execSync('npm ls --omit=dev --all --json --long', { encoding: 'utf8', maxBuffer: 1 << 28 }));
const hasil = new Map<string, string>();
const jalan = (d: any) => {
  for (const [nama, info] of Object.entries<any>(d.dependencies ?? {})) {
    const p = info.path as string | undefined;
    if (!p || !fs.existsSync(path.join(p, 'package.json'))) continue; // paket opsional platform lain, tidak terpasang
    const pkg = JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8'));
    const lic = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? (pkg.licenses?.map((l: any) => l.type).join(' OR ') || 'TIDAK DIKETAHUI');
    hasil.set(`${nama}@${info.version ?? pkg.version}`, lic);
    jalan(info);
  }
};
jalan(pohon);

const urut = [...hasil].sort((a, b) => a[0].localeCompare(b[0]));
const copyleft = urut.filter(([, l]) => /GPL|AGPL|LGPL|MPL|SSPL|EUPL|TIDAK DIKETAHUI/i.test(l));
const ringkas = new Map<string, number>();
for (const [, l] of urut) ringkas.set(l, (ringkas.get(l) ?? 0) + 1);

const md = [
  '# Lisensi pihak ketiga',
  '',
  `Dibuat otomatis oleh \`scripts/lisensi-dependensi.ts\` (${new Date().toISOString().slice(0, 10)}). ${urut.length} paket produksi.`,
  '',
  '## Ringkasan',
  ...[...ringkas].sort((a, b) => b[1] - a[1]).map(([l, n]) => `- ${l}: ${n}`),
  '',
  `## Perlu ditinjau (copyleft atau tidak diketahui): ${copyleft.length}`,
  ...(copyleft.length ? copyleft.map(([p, l]) => `- ${p}: ${l}`) : ['- tidak ada']),
  '',
  '## Daftar lengkap',
  ...urut.map(([p, l]) => `- ${p}: ${l}`),
  ''
].join('\n');
fs.writeFileSync('docs/LISENSI-PIHAK-KETIGA.md', md);
console.log(`${urut.length} paket, ${copyleft.length} perlu ditinjau -> docs/LISENSI-PIHAK-KETIGA.md`);
