// The claymation studio, on your own machine: npm run studio, then open the address it prints.
//
// It serves the drawing table, and passes what you type to Claude Code or Codex, which writes a clay scene into a folder
// of its own under out/studio/. An agent runs with your account, so the server listens on this computer only and takes
// orders only from its own page.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { execFile, execFileSync } from 'node:child_process';
import { FILMS } from './brief.js';
import { solo } from './actions.js';
import { slim, together } from './glb.mjs';
import { zip } from './zip.mjs';
import { purse as own } from './purse.mjs';
import { GO_ON, HARNESSES, available, brief, run } from './harness.mjs';

const repo = path.resolve(import.meta.dirname, '..'), skill = path.join(repo, 'skills/claymation'), render = path.join(skill, 'scripts/render.mjs');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', zip: 'application/zip', mp4: 'video/mp4', glb: 'model/gltf-binary' };
const PICTURE = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const EXPORTS = { mp4: ['mp4', '--mp4'], gif: ['gif', '--gif', '--width', '640'], sticker: ['webp', '--webp', '--clear', '--width', '640'], png: ['png', '--still', '1', '--ss', '3'], cutout: ['png', '--still', '1', '--ss', '3', '--clear'], glb: ['glb', '--glb'], light: ['glb', '--glb'] };
const NAMES = { mp4: 'video', gif: 'animation', sticker: 'see-through', png: 'picture', cutout: 'see-through', glb: '3d-model', light: '3d-model-light' };
const ID = /^[a-z0-9]{20}$/;

export async function studio({ port = 5178, works = path.join(repo, 'out/studio'), site = path.join(repo, 'out/.studio-site'), start = run, purse = own() } = {}) {
  fs.rmSync(site, { recursive: true, force: true }); fs.mkdirSync(works, { recursive: true });
  execFileSync(process.execPath, [path.join(repo, 'site/build.mjs'), site], { stdio: 'ignore' });
  // The table and the film card are the front page's own, so they are taken from it rather than kept twice.
  const front = fs.readFileSync(path.join(site, 'index.html'), 'utf8'), part = (re) => { const m = front.match(re); if (!m) throw new Error(`the front page no longer has ${re}`); return m[0]; };
  const map = part(/<script type="importmap">[\s\S]*?<\/script>/), card = part(/<dialog id="shelf"[\s\S]*?<\/dialog>/);
  const page = (f) => fs.readFileSync(path.join(import.meta.dirname, f), 'utf8').replace('<!-- importmap -->', () => map).replace('<!-- card -->', () => card);

  const jobs = new Map(), folder = (id) => path.join(works, id), noteOf = (id) => path.join(folder(id), 'work.json');
  const read = (id) => { try { return JSON.parse(fs.readFileSync(noteOf(id), 'utf8')); } catch { return null; } };
  const write = (w) => fs.writeFileSync(noteOf(w.id), JSON.stringify(w, null, 2));
  const stamp = (id) => { try { return Math.round(fs.statSync(path.join(folder(id), 'scene.js')).mtimeMs); } catch { return 0; } };
  const view = (w) => ({ ...w, turns: w.turns.map((t) => ({ ...t, text: undefined })), session: undefined, now: Date.now(), scene: stamp(w.id), busy: jobs.has(w.id) });
  const all = () => fs.readdirSync(works).filter((id) => ID.test(id)).map(read).filter(Boolean).sort((a, b) => b.at - a.at);
  // A turn the server did not live to see the end of is not still going, but it can go on.
  for (const w of all()) if (w.turns.at(-1)?.state === 'working') { w.turns.at(-1).state = 'paused'; write(w); }

  function make({ id, prompt = '', harness, model = '', images = [], drawing, care = 'balanced', kind = 'loop' }) {
    const h = HARNESSES[harness]; if (!h) throw bad('Choose Claude or Codex.');
    if (!available().find((a) => a.id === harness).installed) throw bad(`${h.name} is not installed on this computer.`);
    if (typeof prompt !== 'string' || typeof model !== 'string' || !/^[\w.:[\]-]{0,80}$/.test(model) || model.startsWith('-')) throw bad('That model name does not look right.');
    if (!['quick', 'balanced', 'careful'].includes(care)) throw bad('Care is quick, balanced or careful.');
    if (kind !== 'loop' && !Object.hasOwn(FILMS, kind)) throw bad('It makes a loop or a film.');
    prompt = prompt.trim().slice(0, 8000); if (!prompt && !images.length && !drawing) throw bad('Say what to make, or add a picture.');
    if (!Array.isArray(images) || images.length > 4) throw bad('Four pictures at most.');
    if (id && jobs.has(id)) throw bad('It is still working on that one.', 409); if (jobs.size >= 2) throw bad('Two are being made already. Wait for one, or stop it.', 409);
    const pictures = [...images, ...(drawing ? [drawing] : [])].map((url) => { const [, type, data] = /^data:([\w/+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(url) ?? []; if (!PICTURE[type]) throw bad('Pictures can be PNG, JPEG, WebP or GIF.'); return { ext: PICTURE[type], data: Buffer.from(data, 'base64') }; });

    const old = id && ID.test(id) ? read(id) : null; if (id && !old) throw bad('That piece is gone.', 404);
    const w = old ?? { id: randomBytes(16).toString('hex').slice(0, 20), at: Date.now(), title: (prompt || 'From a picture').split('\n')[0].slice(0, 80), turns: [] }, dir = folder(w.id), n = w.turns.length;
    fs.mkdirSync(dir, { recursive: true }); if (!old) fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
    const files = pictures.map(({ ext, data }, i) => { const f = `${drawing && i === pictures.length - 1 ? 'drawing' : 'picture'}-${n + 1}-${i + 1}.${ext}`; fs.writeFileSync(path.join(dir, f), data); return f; });
    // The other one can take over a piece: it has not heard what went before, but the scene is there to read.
    const paid = pay(harness), session = w.harness === harness ? w.session : undefined, again = Boolean(old && stamp(w.id));
    const turn = { prompt, images: files, harness, model, care, kind, state: 'working', log: [], at: Date.now(), took: 0 }; w.turns.push(turn); w.harness = harness; w.session = session;
    turn.text = brief({ prompt, images: files, drawn: drawing ? files.at(-1) : null, skill, render, again, care, kind });
    return begin(w, turn, turn.text, files, paid);
  }

  // A pause ends the agent and keeps its talk, so it costs nothing while it waits, however long that is.
  function goOn(w) {
    const turn = w.turns.at(-1); if (jobs.has(w.id) || turn?.state !== 'paused') throw bad('There is nothing to go on with.', 409); if (jobs.size >= 2) throw bad('Two are being made already. Wait for one, or stop it.', 409);
    return begin(w, turn, w.session ? GO_ON : turn.text ?? turn.prompt, w.session ? [] : turn.images);
  }

  // With a key of your own, a piece may only start while there is money left for today.
  const pay = (harness) => { if (harness !== 'claude' || !purse.has()) return null; try { return purse.take(); } catch (e) { throw bad(e.message, 409); } };

  function begin(w, turn, text, files, paid = pay(turn.harness)) {
    const { harness, model } = turn, dir = folder(w.id), session = w.session, since = Date.now(); turn.state = 'working'; turn.since = since; write(w);

    const job = { heard: new Set() }; jobs.set(w.id, job); let seen = stamp(w.id);
    const tell = (m) => { for (const f of job.heard) f(m); };
    const look = () => { const s = stamp(w.id); if (s && s !== seen) { seen = s; tell({ kind: 'scene', scene: s }); } };
    const watch = setInterval(look, 700);
    const child = start(harness, { cwd: dir, text, model, care: turn.care, session, skill, render, images: files, ...(paid && { purse: paid }) }, (m) => {
      if (m.kind === 'session') { w.session = m.id; return write(w); }
      if (m.kind === 'live') { job.live = m; return tell(m); }
      const line = { kind: m.kind, text: m.text, detail: m.detail || undefined, at: Date.now() }; job.live = null; turn.log.push(line); write(w); tell(line);
    });
    job.stop = (why) => { job.why = why; child.stop(); };
    child.done.then((end) => {
      clearInterval(watch); look(); paid?.done(end.cost);
      if (end.kind === 'end' && !seen) end = { kind: 'error', text: 'It finished without making a scene. Try saying it another way.' };
      turn.state = { end: 'done', stopped: job.why ?? 'stopped', error: 'failed' }[end.kind]; if (end.kind === 'error') turn.error = end.text.slice(0, 600); if (end.cost) turn.cost = (turn.cost ?? 0) + end.cost; turn.took = (turn.took ?? 0) + Date.now() - since;
      write(w); jobs.delete(w.id); tell({ kind: 'over', work: view(w) });
    });
    return view(w);
  }

  const bad = (message, status = 400) => Object.assign(new Error(message), { status });
  const body = async (q) => { const parts = []; let n = 0; for await (const c of q) { n += c.length; if (n > 40e6) throw bad('Those pictures are too big.', 413); parts.push(c); } try { return JSON.parse(Buffer.concat(parts).toString() || '{}'); } catch { throw bad('That did not arrive in one piece.'); } };
  const json = (r, v, status = 200) => { r.writeHead(status, { 'content-type': TYPES.json, 'cache-control': 'no-store' }); r.end(JSON.stringify(v)); };
  function file(r, root, rel, head = {}) {
    const f = path.resolve(root, `.${path.sep}${rel}`), type = TYPES[path.extname(f).slice(1)];
    if (!f.startsWith(root + path.sep) || !type || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end('Not here.'); }
    r.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache', ...head }); fs.createReadStream(f).pipe(r);
  }

  const exporting = new Map(), here = pathToFileURL(path.join(import.meta.dirname, 'actions.js')).href;
  const node = (args, cwd) => new Promise((ok, no) => execFile(process.execPath, args, { cwd, timeout: 1200000, maxBuffer: 1 << 24 }, (e, out, err) => (e ? no(bad(err.match(/Error: .*/)?.[0] ?? 'The renderer stopped.', 500)) : ok(out))));
  async function save(id, as, move, name) {
    const dir = folder(id), scene = pathToFileURL(path.join(dir, 'scene.js')).href, made = [], temp = (f) => { made.push(path.join(dir, f)); return f; }, [ext, ...flags] = EXPORTS[as], tag = `.save-${randomBytes(4).toString('hex')}`;
    const shoot = async (act, n) => {
      let from = 'scene.js'; if (act || as === 'light') { from = temp(`${tag}-${n}.mjs`); fs.writeFileSync(path.join(dir, from), solo(scene, here, act, as === 'light' ? 0.5 : 1)); }
      await node([render, from, ...flags, '--out', `${tag}-${n}`], dir); return path.join(dir, temp(`${tag}-${n}.${ext}`));
    };
    try {
      let file; if (ext !== 'glb') file = await shoot(move, 0);
      else {
        // Asked of a process of its own, as a scene is an agent's code and has no business in this one.
        const list = await node(['--input-type=module', '-e', `import(${JSON.stringify(scene)}).then((m) => console.log('\\n' + JSON.stringify(Object.keys(m.meta?.actions ?? {}))))`], dir), acts = JSON.parse(list.trim().split('\n').at(-1)), files = []; for (const [n, a] of ['', ...acts].entries()) files.push([a || 'main', fs.readFileSync(await shoot(a, n))]); file = path.join(dir, temp(`${tag}-all.glb`)); fs.writeFileSync(file, as === 'light' ? slim(together(files)) : together(files)); }
      fs.renameSync(file, path.join(dir, name));
    } finally { for (const f of made) fs.rmSync(f, { force: true }); }
  }
  async function api(q, r, url) {
    const [, , what, id, act] = url.pathname.split('/'), post = q.method === 'POST';
    if (post && q.headers['x-studio'] !== '1') throw bad('Not from this page.', 403);           // a header no other site can send here without being asked first
    if (what === 'harnesses') return json(r, available());
    if (what === 'budget') return json(r, purse.view());
    if (what === 'make' && post) return json(r, make(await body(q)));
    if (what !== 'works') throw bad('Not here.', 404);
    if (!id) return json(r, all().map(view));
    const w = ID.test(id) && read(id); if (!w) throw bad('That piece is gone.', 404);
    if (!act) return json(r, view(w));
    if ((act === 'stop' || act === 'pause') && post) {
      const job = jobs.get(id); if (job) job.stop(act === 'stop' ? 'stopped' : 'paused'); else if (act === 'stop' && w.turns.at(-1)?.state === 'paused') { w.turns.at(-1).state = 'stopped'; write(w); }
      return json(r, view(read(id)));
    }
    if (act === 'continue' && post) return json(r, goOn(w));
    if (act === 'events') {
      const job = jobs.get(id); r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      const send = (m) => { if (r.writableEnded) return; r.write(`data: ${JSON.stringify(m)}\n\n`); if (m.kind === 'over') r.end(); };
      if (!job) return send({ kind: 'over', work: view(w) });
      send({ kind: 'now', work: view(w) }); if (job.live) send(job.live); job.heard.add(send); const beat = setInterval(() => send({ kind: 'ping' }), 8000); r.on('close', () => { clearInterval(beat); job.heard.delete(send); }); return;
    }
    if (act === 'export' && post) {
      const { as, act: move = '' } = await body(q); if (as !== 'zip' && !Object.hasOwn(EXPORTS, as)) throw bad('Not a kind of file it makes.'); if (!stamp(id)) throw bad('There is no clay yet.');
      if (typeof move !== 'string' || !/^[\p{L}\p{N} _-]{0,40}$/u.test(move)) throw bad('That is not the name of an animation.');
      const slug = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40), title = slug(w.title) || 'clay', v = stamp(id);
      // A model carries every animation, the other kinds show one.
      const get = async (kind) => {
        const [ext] = EXPORTS[kind], one = ext === 'glb' ? '' : move, name = `clay-${v}-${kind}${one && `-${one.replace(/ /g, '_')}`}.${ext}`, key = id + name;
        if (!fs.existsSync(path.join(folder(id), name))) await (exporting.get(key) ?? exporting.set(key, save(id, kind, one, name).finally(() => exporting.delete(key))).get(key));
        return { file: name, name: `${title}${one && `-${slug(one)}`}-${NAMES[kind]}.${ext}` };
      };
      if (as !== 'zip') { const { file: f, name } = await get(as); return json(r, { url: `/work/${id}/${f}`, name }); }
      // Everything, one after another, as each takes a renderer of its own.
      const all = [[`${title}-scene.js`, fs.readFileSync(path.join(folder(id), 'scene.js'))]]; for (const kind of Object.keys(EXPORTS)) { const { file: f, name } = await get(kind); all.push([name, fs.readFileSync(path.join(folder(id), f))]); }
      const f = `clay-${v}-all${move && `-${move.replace(/ /g, '_')}`}.zip`; fs.writeFileSync(path.join(folder(id), f), zip(all)); return json(r, { url: `/work/${id}/${f}`, name: `${title}.zip` });
    }
    throw bad('Not here.', 404);
  }

  const server = http.createServer(async (q, r) => {
    try {
      // Another site could point its own name at this computer, or send a form here. Neither gets in.
      const here = [`localhost:${server.address().port}`, `127.0.0.1:${server.address().port}`], url = new URL(q.url, 'http://localhost'), { host, origin } = q.headers;
      if (!here.includes(host)) throw bad('This studio is only for the computer it runs on.', 403);
      if (url.pathname.startsWith('/api/')) { if (origin && !here.some((h) => origin === `http://${h}`)) throw bad('Not from this page.', 403); return await api(q, r, url); }
      if (q.method !== 'GET' && q.method !== 'HEAD') throw bad('Not here.', 405);
      const at = decodeURIComponent(url.pathname);
      if (at === '/') { r.writeHead(200, { 'content-type': TYPES.html, 'cache-control': 'no-cache' }); return r.end(page('index.html')); }
      // Scenes are code an agent wrote, so they play in a frame with an origin of its own, which cannot reach /api. Such a
      // frame may only load modules that are open to every origin.
      const open = { 'access-control-allow-origin': '*' };
      if (at === '/studio/view.html') { r.writeHead(200, { 'content-type': TYPES.html, 'cache-control': 'no-cache', 'content-security-policy': 'sandbox allow-scripts' }); return r.end(page('view.html')); }
      if (at.startsWith('/studio/')) return file(r, path.join(repo, 'studio'), at.slice(8), open);
      if (at.startsWith('/work/')) { const [, , id, f = ''] = at.split('/'); if (!ID.test(id) || f === 'work.json') throw bad('Not here.', 404); return file(r, folder(id), f, open); }
      return file(r, site, at.endsWith('/') ? `${at}index.html` : at, open);
    } catch (e) { if (r.headersSent) return r.end(); json(r, { error: e.status ? e.message : 'Something went wrong in the studio.' }, e.status ?? 500); if (!e.status) console.error(e); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  const close = () => { for (const j of jobs.values()) j.stop?.('paused'); server.closeAllConnections(); server.close(); };
  return { server, close, address: `http://localhost:${server.address().port}/` };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const s = await studio({ port: Number(process.env.PORT) || 5178 }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'Something is already on that port. Try PORT=5200 npm run studio' : e.message); process.exit(1); });
  console.log(`The studio is open at ${s.address}`);
  for (const h of available()) console.log(`  ${h.name}: ${h.installed ? 'ready' : 'not installed'}`);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { s.close(); setTimeout(() => process.exit(0), 1500).unref(); });      // time for a piece that is stopped to say what it cost
}
