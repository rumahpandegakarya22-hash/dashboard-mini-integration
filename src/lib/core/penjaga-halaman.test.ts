import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// layout.tsx tidak cukup: isi page tetap terkirim walau layout menolak. Tiap page wajib memeriksa sendiri.
for (const [grup, penjaga] of [['(bi)', 'guardBi('], ['(dashboard)', 'guardDashboard(']] as const) {
  const akar = path.join('src', 'app', grup);
  for (const f of readdirSync(akar, { recursive: true }) as string[]) {
    if (path.basename(f) !== 'page.tsx') continue;
    test(`${grup}/${f} memeriksa akses sendiri`, () => assert.ok(readFileSync(path.join(akar, f), 'utf8').includes(penjaga)));
  }
}
