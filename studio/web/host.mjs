// The hosted studio for an office or a classroom: gives out the built page, and lends it one Claude key that stays here.
//   node studio/web/build.mjs out/web --base /clay/ --house
//   node studio/purse.mjs                       asks for the key; --day and --piece set what may be spent
//   node studio/web/host.mjs out/web --base /clay/ --host 192.168.1.20 --port 8797 --from 192.168.1.0/24
// Whoever can open the page can spend up to the day's limit, so it answers one address, and only the network named by --from.
// The page may ask for what the studio needs and nothing else: a listed kind of model, its own tools, a streamed answer.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { PRICES, count, purse as own } from '../purse.mjs';

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', txt: 'text/plain' };
const MODEL = /^claude-(opus|sonnet|haiku)-[\w-]{1,40}$/, KEEP = ['model', 'max_tokens', 'messages', 'system', 'tools', 'thinking', 'output_config', 'cache_control', 'stream', 'fallbacks'], BETAS = ['server-side-fallback-2026-07-01', 'thinking-token-count-2026-05-13'];
const no = (message, status = 400) => Object.assign(new Error(message), { status });

// What is passed on, and the most it can cost.
export function checked(b) {
  if (!b || typeof b !== 'object' || !MODEL.test(b.model)) throw no('That model is not lent here.'); if (b.stream !== true || !Array.isArray(b.messages)) throw no('Not something the studio asks.');
  if (b.fallbacks !== undefined && b.fallbacks !== 'default') throw no('Not something the studio asks.');
  if (!(b.tools ?? []).every((t) => t && t.input_schema && (t.type === undefined || t.type === 'custom'))) throw no('Only the studio\'s own tools are lent here.');
  let pictures = 0; const text = JSON.stringify(b, (k, v) => (k === 'data' && typeof v === 'string' && v.length > 2000 ? (pictures++, '') : v)).length, [i, o] = PRICES[MODEL.exec(b.model)[1]];
  return { body: Object.fromEntries(KEEP.filter((k) => b[k] !== undefined).map((k) => [k, b[k]])), most: Math.min(64000, Math.max(1, Math.floor(Number(b.max_tokens)) || 1)), read: ((text / 3 + pictures * 5000) * 1.25 * i) / 1e6, out: o / 1e6 };
}

export async function host(out, { base = '/', address = '127.0.0.1', port = 0, from = '127.0.0.0/8', purse = own(), up = 'https://api.anthropic.com', headers = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../vercel.json'), 'utf8')).headers } = {}) {
  out = path.resolve(out); const near = new net.BlockList(), [range, bits] = from.split('/'); near.addSubnet(range, Number(bits ?? 32)); near.addAddress(address);
  const pieces = new Map(); let listed = null;
  const json = (r, v, status = 200) => { r.writeHead(status, { 'content-type': TYPES.json, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); r.end(JSON.stringify(v)); };
  const key = () => { if (!purse.has()) throw no('No key is kept on this computer.', 503); return { 'x-api-key': fs.readFileSync(purse.file, 'utf8'), 'anthropic-version': '2023-06-01' }; };

  async function models(r) {
    if (!listed || Date.now() - listed.at > 6e5) { const a = await fetch(`${up}/v1/models?limit=100`, { headers: key(), signal: AbortSignal.timeout(20000) }), v = await a.json(); if (!a.ok) return json(r, v, a.status); listed = { at: Date.now(), v: { ...v, data: v.data.filter((m) => MODEL.test(m.id)), has_more: false } }; }
    json(r, listed.v);
  }
  async function ask(q, r) {
    const parts = []; let n = 0; for await (const c of q) { if ((n += c.length) > 40e6) throw no('Those pictures are too big.', 413); parts.push(c); } let sent; try { sent = JSON.parse(Buffer.concat(parts)); } catch { throw no('That did not arrive in one piece.'); }
    const { body, most, read, out: each } = checked(sent), head = key(), piece = /^[a-z0-9]{8,40}$/.test(q.headers['x-piece'] ?? '') ? q.headers['x-piece'] : 'unnamed', limit = purse.limits().piece;
    if ((pieces.get(piece) ?? 0) >= limit) throw no(`This piece has used the $${limit.toFixed(2)} one piece may cost here. Start a new one.`, 402);
    let paid; try { paid = purse.take(read + most * each); } catch (e) { throw no(e.message.split(', or change')[0].replace(/\.?$/, '.'), 402); }
    body.max_tokens = Math.min(most, Math.floor((paid.most - read) / each)); const was = {}, gone = new AbortController(); let cost = 0;
    try {
      if (body.max_tokens < Math.min(most, 4000) * 0.9) throw no('What is left for today is too little for another answer.', 402);
      r.on('close', () => gone.abort()); const betas = (q.headers['anthropic-beta'] ?? '').split(',').map((b) => b.trim()).filter((b) => BETAS.includes(b));
      const a = await fetch(`${up}/v1/messages`, { method: 'POST', headers: { ...head, 'content-type': 'application/json', ...(betas.length && { 'anthropic-beta': betas.join(',') }) }, body: JSON.stringify(body), signal: gone.signal });
      if (!a.ok) { const text = await a.text(); r.writeHead(a.status, { 'content-type': TYPES.json, 'x-should-retry': a.headers.get('x-should-retry') ?? 'false' }); return void r.end(text); }
      r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); let rest = ''; const text = new TextDecoder(); cost = read;             // until it says what it has read
      for await (const c of a.body) { r.write(c); rest += text.decode(c, { stream: true }); const lines = rest.split('\n'); rest = lines.pop(); for (const l of lines) if (l.startsWith('data:')) { try { count(was, JSON.parse(l.slice(5))); } catch { /* not ours to mend */ } cost = was.cost ?? cost; } }
      r.end();
    } finally { paid.done(cost); pieces.set(piece, (pieces.get(piece) ?? 0) + cost); if (pieces.size > 5000) pieces.delete(pieces.keys().next().value); }
  }

  const server = http.createServer(async (q, r) => {
    try {
      if (!near.check((q.socket.remoteAddress ?? '').replace(/^::ffff:/, ''))) throw no('This studio is only for the network it is in.', 403);
      const here = `${address}:${server.address().port}`; if (q.headers.host !== here) throw no('Not here.', 421);
      const asked = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (`${asked}/` === base) { r.writeHead(301, { location: base }); return r.end(); } if (!asked.startsWith(base)) throw no('Not here.', 404); const at = asked.slice(base.length - 1);
      if (at.startsWith('/api/')) {
        if (q.headers.origin ? q.headers.origin !== `http://${here}` : q.method !== 'GET') throw no('Not from this page.', 403);        // scenes play in a frame whose origin is null
        if (at === '/api/budget' && q.method === 'GET') return json(r, purse.view()); if (at === '/api/claude/v1/models' && q.method === 'GET') return await models(r); if (at === '/api/claude/v1/messages' && q.method === 'POST') return await ask(q, r); throw no('Not here.', 404);
      }
      if (q.method !== 'GET' && q.method !== 'HEAD') throw no('Not here.', 405); const f = path.join(out, at.endsWith('/') ? `${at}index.html` : at), type = TYPES[path.extname(f).slice(1)], head = {};
      if (!f.startsWith(out + path.sep) || !type || !fs.existsSync(f) || !fs.statSync(f).isFile()) throw no('Not here.', 404);
      for (const h of headers) if (new RegExp(`^${h.source}$`).test(at)) for (const { key: k, value } of h.headers) head[k.toLowerCase()] = value;
      // Safari plays a video only from a host that can hand out a part of it.
      const size = fs.statSync(f).size, [, a, b] = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '') ?? [], end = Math.min(b ? Number(b) : size, size - 1);
      if (type === 'video/mp4') head['accept-ranges'] = 'bytes';
      if (type === 'video/mp4' && a && Number(a) <= end) { r.writeHead(206, { 'content-type': type, 'cache-control': 'no-cache', ...head, 'content-range': `bytes ${a}-${end}/${size}`, 'content-length': end - a + 1 }); return void (q.method === 'HEAD' ? r.end() : fs.createReadStream(f, { start: Number(a), end }).pipe(r)); }
      r.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', ...head }); if (q.method === 'HEAD') r.end(); else fs.createReadStream(f).pipe(r);
    } catch (e) { if (!e.status && e.name !== 'AbortError') console.error(e.message); if (r.headersSent) return r.end(); json(r, { type: 'error', error: { type: 'studio', message: e.status ? e.message : 'Claude could not be reached from this computer.' } }, e.status ?? 502); }
  });
  await new Promise((ok, bad) => { server.once('error', bad); server.listen(port, address, ok); }); return server;
}

if (process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2), take = (name, or) => { const i = args.indexOf(`--${name}`); return i < 0 ? or : args.splice(i, 2)[1]; }, base = take('base', '/'), address = take('host', '127.0.0.1'), port = Number(take('port', 8797)), from = take('from', '127.0.0.0/8');
  const s = await host(args[0] ?? 'out/web', { base, address, port, from }); console.log(`The studio is open at http://${address}:${s.address().port}${base} for ${from}`); process.on('SIGTERM', () => { s.closeAllConnections(); s.close(); setTimeout(() => process.exit(0), 1000).unref(); });
}
