// Puts the hosted studio together in one folder that any host of plain files can serve. Vercel runs it (vercel.json).
//   npm run setup && npm install --prefix studio/web
//   node studio/web/build.mjs out/web [--serve]      --serve opens it on this machine, with the headers of vercel.json
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const here = import.meta.dirname, repo = path.resolve(here, '../..');
export async function build(out) {
  const { build: bundle } = await import('esbuild'); fs.rmSync(out, { recursive: true, force: true });
  execFileSync(process.execPath, [path.join(repo, 'site/build.mjs'), out], { stdio: ['ignore', 'ignore', 'inherit'] });
  const front = fs.readFileSync(path.join(out, 'index.html'), 'utf8'), part = (re) => { const m = front.match(re); if (!m) throw new Error(`the front page no longer has ${re}`); return m[0]; };
  const map = part(/<script type="importmap">[\s\S]*?<\/script>/), card = part(/<dialog id="shelf"[\s\S]*?<\/dialog>/);
  for (const d of ['gallery', 'showcase', 'made', 'playground', '404.html']) fs.rmSync(path.join(out, d), { recursive: true, force: true });      // the project's own site has these
  const to = path.join(out, 'studio'); fs.mkdirSync(path.join(to, 'web'), { recursive: true });
  for (const f of ['actions.js', 'sketch.js', 'studio.js', 'studio.css', 'view.js', 'web/shoot.js']) fs.cpSync(path.join(repo, 'studio', f), path.join(to, f));
  fs.cpSync(path.join(repo, 'skills/claymation/scripts/measure.mjs'), path.join(to, 'web/measure.mjs')); fs.cpSync(path.join(repo, 'LICENSE'), path.join(out, 'LICENSE.txt'));
  const source = process.env.VERCEL_GIT_REPO_OWNER ? `https://github.com/${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}` : 'https://github.com/fournarin/claymation';
  const page = (f) => fs.readFileSync(path.join(repo, 'studio', f), 'utf8').replace('<!-- importmap -->', () => map).replace('<!-- card -->', () => card);
  fs.writeFileSync(path.join(out, 'index.html'), page('index.html').replace('<html lang="en">', '<html lang="en" data-hosted>').replace('<!-- credit -->', `<p class="credit">Made with <a href="https://github.com/fournarin/claymation">claymation</a> by fournarin. <a href="${source}">Source</a></p>`));
  for (const f of ['view.html', 'web/shoot.html']) fs.writeFileSync(path.join(to, f), page(f));
  await bundle({ entryPoints: [path.join(here, 'backend.js')], outdir: path.join(to, 'web'), bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', platform: 'browser', legalComments: 'linked', chunkNames: 'part-[hash]', loader: { '.md': 'text' }, external: ['/draw/*'], alias: { 'node:zlib': path.join(here, 'crc.js') }, inject: [path.join(here, 'buffer.js')], logLevel: 'warning' });
  return out;
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', txt: 'text/plain' };
export function serve(out, port = 0) {
  const { headers } = JSON.parse(fs.readFileSync(path.join(repo, 'vercel.json'), 'utf8'));
  const server = http.createServer((q, r) => {
    const at = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(out, at.endsWith('/') ? `${at}index.html` : at), head = {}; for (const h of headers) if (new RegExp(`^${h.source}$`).test(at)) for (const { key, value } of h.headers) head[key.toLowerCase()] = value;
    if (!f.startsWith(out + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end('Not here.'); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-cache', ...head }); fs.createReadStream(f).pipe(r);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] === import.meta.filename) {
  const out = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'out/web'); await build(out); console.log(`The studio is in ${out}`);
  if (process.argv.includes('--serve')) console.log(`Open http://localhost:${(await serve(out, Number(process.env.PORT) || 5179)).address().port}/`);
}
