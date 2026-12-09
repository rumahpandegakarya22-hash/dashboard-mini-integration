import http from 'node:http';
const m = new Map();
const now = () => Date.now();
const get = (k) => { const e = m.get(k); if (!e) return null; if (e.x && e.x < now()) { m.delete(k); return null; } return e; };
function exec(cmd) {
  const [op, k, ...r] = cmd; let out = null; const O = String(op).toUpperCase();
  if (O === 'SET') { const nx = r.some((x) => String(x).toUpperCase() === 'NX'); const i = r.findIndex((x) => String(x).toUpperCase() === 'EX'); if (nx && get(k)) out = null; else { m.set(k, { v: r[0], x: i >= 0 ? now() + r[i + 1] * 1000 : 0 }); out = 'OK'; } }
  else if (O === 'PING') out = 'PONG';
  else if (O === 'GET') out = get(k)?.v ?? null;
  else if (O === 'INCR') { const e = get(k); const v = (e ? Number(e.v) : 0) + 1; m.set(k, { v, x: e?.x || 0 }); out = v; }
  else if (O === 'EXPIRE') { const e = get(k); if (e) e.x = now() + r[0] * 1000; out = e ? 1 : 0; }
  else if (O === 'DEL') { out = m.delete(k) ? 1 : 0; }
  return { result: out };
}
http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    let cmd; try { cmd = JSON.parse(b); } catch { cmd = []; }
    const body = Array.isArray(cmd[0]) ? cmd.map(exec) : exec(cmd);
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body));
  });
}).listen(8788, () => console.log('redis mock 8788'));
