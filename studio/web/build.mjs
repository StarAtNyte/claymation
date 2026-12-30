// Puts the hosted studio together in one folder that any host of plain files can serve. Vercel runs it (vercel.json).
//   npm run setup && npm install --prefix studio/web
//   node studio/web/build.mjs out/web [--serve]      --serve opens it on this machine, with the headers of vercel.json
//   node studio/web/build.mjs out/web --house        for host.mjs beside it, which lends its own key
//   node studio/web/build.mjs out/web --base /clay/  for a host that has it in a folder rather than at the top
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const here = import.meta.dirname, repo = path.resolve(here, '../..');
export async function build(out, base = '/', { house = false } = {}) {
  // The studio asks for some of its files from the top of the host. Under another base those addresses are moved there.
  const moved = (s) => (base === '/' ? s : s.replace(/(["'`])\/(studio|draw|showcase)\//g, `$1${base}$2/`).replace('<base href="/">', `<base href="${base}">`));
  const { build: bundle } = await import('esbuild'); fs.rmSync(out, { recursive: true, force: true });
  execFileSync(process.execPath, [path.join(repo, 'site/build.mjs'), out], { stdio: ['ignore', 'ignore', 'inherit'] });
  const front = fs.readFileSync(path.join(out, 'index.html'), 'utf8'), part = (re) => { const m = front.match(re); if (!m) throw new Error(`the front page no longer has ${re}`); return m[0]; };
  const map = part(/<script type="importmap">[\s\S]*?<\/script>/), card = part(/<dialog id="shelf"[\s\S]*?<\/dialog>/);
  const films = [...fs.readFileSync(path.join(repo, 'studio/studio.js'), 'utf8').matchAll(/'\/showcase\/media\/([\w-]+)'/g)].flatMap(([, n]) => [`${n}.mp4`, `${n}.jpg`]).map((f) => [f, fs.readFileSync(path.join(repo, 'site/showcase/media', f))]);
  for (const d of ['gallery', 'showcase', 'made', 'playground', '404.html']) fs.rmSync(path.join(out, d), { recursive: true, force: true });      // the project's own site has these
  fs.mkdirSync(path.join(out, 'showcase/media'), { recursive: true }); for (const [f, data] of films) fs.writeFileSync(path.join(out, 'showcase/media', f), data);                                          // but for the films in the studio's tab
  const to = path.join(out, 'studio'); fs.mkdirSync(path.join(to, 'web'), { recursive: true });
  for (const f of ['actions.js', 'sketch.js', 'studio.js', 'studio.css', 'view.js', 'web/shoot.js']) fs.writeFileSync(path.join(to, f), moved(fs.readFileSync(path.join(repo, 'studio', f), 'utf8')));
  fs.cpSync(path.join(repo, 'studio/films'), path.join(to, 'films'), { recursive: true });
  fs.cpSync(path.join(repo, 'skills/claymation/scripts/measure.mjs'), path.join(to, 'web/measure.mjs')); fs.cpSync(path.join(repo, 'LICENSE'), path.join(out, 'LICENSE.txt'));
  const source = process.env.VERCEL_GIT_REPO_OWNER ? `https://github.com/${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}` : 'https://github.com/fournarin/claymation';
  const page = (f) => moved(fs.readFileSync(path.join(repo, 'studio', f), 'utf8')).replace('<!-- importmap -->', () => map).replace('<!-- card -->', () => card);
  fs.writeFileSync(path.join(out, 'index.html'), page('index.html').replace('<html lang="en">', `<html lang="en" data-hosted${house ? ' data-house' : ''}>`).replace('<meta charset="utf-8">', (m) => (base === '/' ? m : `${m}<base href="${base}">`)).replace('<!-- credit -->', `<p class="credit">Made with <a href="https://github.com/fournarin/claymation">claymation</a> by fournarin. <a href="${source}">Source</a></p>`));
  for (const f of ['view.html', 'web/shoot.html']) fs.writeFileSync(path.join(to, f), page(f));
  const rebase = { name: 'base', setup: (b) => b.onLoad({ filter: /\.js$/ }, (a) => (path.dirname(a.path) === here ? { contents: moved(fs.readFileSync(a.path, 'utf8')), loader: 'js' } : undefined)) };
  await bundle({ entryPoints: [path.join(here, 'backend.js')], outdir: path.join(to, 'web'), bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', platform: 'browser', legalComments: 'linked', chunkNames: 'part-[hash]', loader: { '.md': 'text' }, external: [`${base}draw/*`], plugins: base === '/' ? [] : [rebase], alias: { 'node:zlib': path.join(here, 'crc.js') }, inject: [path.join(here, 'buffer.js')], logLevel: 'warning' });
  return out;
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', mp4: 'video/mp4', txt: 'text/plain' };
export function serve(out, port = 0, base = '/') {
  const { headers } = JSON.parse(fs.readFileSync(path.join(repo, 'vercel.json'), 'utf8'));
  const server = http.createServer((q, r) => {
    const asked = decodeURIComponent(new URL(q.url, 'http://x').pathname), at = asked.startsWith(base) ? asked.slice(base.length - 1) : '', f = path.join(out, at.endsWith('/') ? `${at}index.html` : at), head = {}; for (const h of headers) if (new RegExp(`^${h.source}$`).test(at)) for (const { key, value } of h.headers) head[key.toLowerCase()] = value;
    if (!f.startsWith(out + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end('Not here.'); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-cache', ...head }); fs.createReadStream(f).pipe(r);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2), i = args.indexOf('--base'), given = i < 0 ? '' : args.splice(i, 2)[1];
  if (i >= 0 && !/^\/?[\w.-]+(\/[\w.-]+)*\/?$/.test(given ?? '')) throw new Error('--base takes a folder such as /clay/');
  const base = `/${given.replace(/^\/|\/$/g, '')}/`.replace('//', '/'), out = path.resolve(args.find((a) => !a.startsWith('--')) ?? 'out/web'); await build(out, base, { house: args.includes('--house') }); console.log(`The studio is in ${out}`);
  if (args.includes('--serve')) console.log(`Open http://localhost:${(await serve(out, Number(process.env.PORT) || 5179, base)).address().port}${base}`);
}
