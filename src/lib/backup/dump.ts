import type { Client } from '@libsql/client';

function lit(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
    const b = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array((v as ArrayBufferView).buffer, (v as ArrayBufferView).byteOffset, (v as ArrayBufferView).byteLength);
    return `X'${Buffer.from(b).toString('hex')}'`;
  }
  return `'${String(v).replace(/'/g, "''")}'`;
}

/** Dump penuh (skema + data) sebagai skrip SQL satu transaksi. Hanya membaca. */
export async function dumpSql(client: Client, nama: string): Promise<{ sql: string; tabel: number; baris: number }> {
  const schema = await client.execute(
    `SELECT type, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'
     ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 WHEN 'trigger' THEN 2 ELSE 3 END, name`
  );
  const tabelRows = (await client.execute(`SELECT name FROM sqlite_master WHERE type='table' AND sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY name`)).rows;
  const out = [`-- Backup: ${nama}`, `-- Dibuat: ${new Date().toISOString()}`, 'PRAGMA foreign_keys=OFF;', 'BEGIN TRANSACTION;'];
  for (const r of schema.rows) if (r.type === 'table') out.push(`${String(r.sql).trim()};`);
  let baris = 0;
  for (const { name } of tabelRows) {
    // Kolom hitungan (GENERATED) tidak boleh di-INSERT; kalau ikut, backup gagal dipulihkan.
    const kolom = await client.execute({ sql: 'SELECT name FROM pragma_table_xinfo(?) WHERE hidden = 0', args: [String(name)] });
    const res = await client.execute(`SELECT ${kolom.rows.map((k) => `"${k.name}"`).join(', ')} FROM "${name}"`);
    if (!res.rows.length) continue;
    const cols = res.columns.map((c) => `"${c}"`).join(', ');
    for (const row of res.rows) {
      out.push(`INSERT INTO "${name}" (${cols}) VALUES (${res.columns.map((c) => lit((row as Record<string, unknown>)[c])).join(', ')});`);
    }
    baris += res.rows.length;
  }
  for (const r of schema.rows) if (r.type !== 'table') out.push(`${String(r.sql).trim()};`);
  out.push('COMMIT;', 'PRAGMA foreign_keys=ON;', '');
  return { sql: out.join('\n'), tabel: tabelRows.length, baris };
}
