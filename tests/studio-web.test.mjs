// The hosted studio in a real Chrome, with stand-ins for the two APIs: a key and a model are picked, a scene comes back
// through the tools, the clay lands on the canvas, and every kind of file can be taken home. Nothing is sent anywhere.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { findChrome, launch, wait } from './chrome.mjs';

const repo = path.resolve(import.meta.dirname, '..'), skip = !fs.existsSync(path.join(repo, 'studio/web/node_modules/esbuild')) ? 'npm install --prefix studio/web first' : !findChrome() && 'no Chrome here';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-web-')); let server, chrome, at;
after(() => { chrome?.close(); server?.close(); server?.closeAllConnections(); fs.rmSync(tmp, { recursive: true, force: true }); });
const scene = `export const meta = { size: [640, 480], seconds: 1, actions: { hop: 0.5 } };
export function build({ THREE, kit, scene, camera, aspect }) {
  const fit = (a) => kit.frame(camera, a, { target: [0, 1, 0], dir: [0, 0.3, 1], width: 3, height: 3 }); fit(aspect);
  const ball = new THREE.Group(); ball.name = 'ball'; ball.add(kit.piece(kit.sd.sphere(0, 1, 0, 1), [-1.2, -0.2, -1.2, 1.2, 2.2, 1.2], 0xdb3f28, { lumps: 0, dents: 0, detail: 24 })); scene.add(ball);
  return { resize: fit, update(t) { ball.rotation.y = t * Math.PI * 2; }, actions: { hop(t) { ball.position.y = Math.sin(t * Math.PI * 2); } } };
}\n`;
// What each API would answer, in its own kind of stream. A script is a list of answers: [says, [tool, input], ...].
const standIn = (script) => `(() => {
  const script = ${JSON.stringify(script)}, real = window.fetch; window.asked = []; window.clayQuiet = { claude: 5000 };
  const sse = (events, hold) => new Response(new ReadableStream({ async start(c) { for (const e of events) { c.enqueue(new TextEncoder().encode('event: ' + e.type + '\\ndata: ' + JSON.stringify(e) + '\\n\\n')); } if (hold) await new Promise(() => {}); c.close(); } }), { headers: { 'content-type': 'text/event-stream' } });
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (where, o = {}) => {
    const url = String(where?.url ?? where); if (!/^https:\\/\\/api\\./.test(url)) return real(where, o);
    const head = new Headers(o.headers), key = head.get('x-api-key') ?? head.get('authorization')?.slice(7), claude = url.includes('anthropic');
    if (!/good/.test(key)) return json({ error: { type: 'authentication_error', message: 'invalid key' } }, 401);
    const can = { image_input: { supported: true }, effort: { supported: true }, thinking: { supported: true, types: { adaptive: { supported: true } } } };
    if (url.includes('/models')) return json(claude ? { data: [{ type: 'model', id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6', max_tokens: 128000, capabilities: can }, { type: 'model', id: 'claude-haiku-5-5', display_name: 'Claude Haiku 5.5', max_tokens: 128000, capabilities: can }], has_more: false } : { object: 'list', data: ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-4o', 'gpt-realtime-2.1', 'gpt-6.2-sol-2026-11-17'].map((id) => ({ id, object: 'model' })) });
    const n = asked.push({ url, body: JSON.parse(o.body), beta: head.get('anthropic-beta') }), [says, ...uses] = script[n - 1] ?? ['Done.'];
    if (says === 'quiet') return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('event: message_start\\ndata: ' + JSON.stringify({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }) + '\\n\\n')); o.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError'))); } }), { headers: { 'content-type': 'text/event-stream' } });
    if (says === 'hold') { const s = new Promise((ok, no) => o.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError')))); return s; }
    if (claude) {
      const blocks = [...(n === 1 ? [{ type: 'thinking', thinking: 'A ball is round.', signature: 's' }] : []), ...(says ? [{ type: 'text', text: says }] : []), ...uses.map(([name, input], i) => ({ type: 'tool_use', id: 'toolu_' + n + i, name, input }))];
      return sse([{ type: 'message_start', message: { id: 'm' + n, type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, usage: { input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 1 } } },
        ...blocks.flatMap((b, index) => [{ type: 'content_block_start', index, content_block: b.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } }, ...(b.type === 'thinking' ? [{ type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: 's' } }] : []), { type: 'content_block_delta', index, delta: b.type === 'thinking' ? { type: 'thinking_delta', thinking: b.thinking, estimated_tokens: 50 } : b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }, { type: 'content_block_stop', index }]),
        { type: 'message_delta', delta: { stop_reason: uses.length ? 'tool_use' : 'end_turn' }, usage: { output_tokens: 500 } }, { type: 'message_stop' }]);
    }
    const output = [{ type: 'reasoning', id: 'rs_' + n, summary: [], encrypted_content: 'secret' + n }, ...(says ? [{ type: 'message', id: 'msg_' + n, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: says, annotations: [] }] }] : []), ...uses.map(([name, input], i) => ({ type: 'function_call', id: 'fc_' + n + i, call_id: 'call_' + n + i, name, arguments: JSON.stringify(input), status: 'completed' }))];
    return sse([...output.map((item, output_index) => ({ type: 'response.output_item.added', output_index, item })), { type: 'response.completed', response: { id: 'r' + n, object: 'response', status: 'completed', model: 'gpt-6.2-sol', output, usage: { input_tokens: 1100, input_tokens_details: { cached_tokens: 1000, cache_write_tokens: 0 }, output_tokens: 500, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 1600 } } }]);
  };
})()`;
async function page(script, size = [1290, 860]) {
  if (!server) { const { build, serve } = await import('../studio/web/build.mjs'); server = await serve(await build(path.join(tmp, 'site'))); at = `http://localhost:${server.address().port}/`; chrome = await launch(); }
  const p = await chrome.open(); await p.size(...size); await p.go(at, { init: standIn(script) }); assert.notEqual(await p.until('Boolean(window.studio) && !document.querySelector("#key").hidden', 40000), -1, JSON.stringify(p.logs)); return p;
}
const type = (p, sel, v) => p.js(`{ const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('change')); }`);
const press = (p, sel) => p.js(`document.querySelector(${JSON.stringify(sel)}).click()`);
const settled = async (p, n) => { const t = await p.until(`studio.piece?.turns.length === ${n} && !studio.piece.busy`, 90000); assert.notEqual(t, -1, await p.js('JSON.stringify([studio.piece?.turns, document.querySelector("#problem").textContent])')); return p.js('studio.piece.turns.at(-1)'); };
const withKey = async (p, key) => { await type(p, '#keyIn', key); await press(p, '#keySave'); };

test('built for a folder of a host, nothing is asked for from the top of it', { skip: skip && skip.startsWith('npm') && skip, timeout: 120000 }, async () => {
  const { build, serve } = await import('../studio/web/build.mjs'), out = await build(path.join(tmp, 'based'), '/clay/');
  const ours = fs.readdirSync(out, { recursive: true }).filter((f) => /^(index\.html|studio[\\/].*\.(html|js))$/.test(f));
  for (const f of ours) assert.doesNotMatch(fs.readFileSync(path.join(out, f), 'utf8'), /["'`]\/(studio|draw)\/|<base href="\/">/, f);
  const s = await serve(out, 0, '/clay/'), from = `http://localhost:${s.address().port}`;
  try { assert.deepEqual(await Promise.all(['/clay/', '/clay/studio/view.html', '/'].map(async (u) => (await fetch(from + u)).status)), [200, 200, 404]); } finally { s.close(); s.closeAllConnections(); }
});

test('Claude: a key, a model, a picture measured, clay on the canvas, and a change to it', { skip, timeout: 240000 }, async () => {
  const p = await page([['Measuring first.', ['measure_picture', { picture: 'picture-1-1.jpg' }]], ['', ['write_scene', { code: scene }], ['look', {}], ['compare', { only: 'ball' }], ['turn_around', {}]], ['', ['edit_scene', { edits: [{ find: 'not there', replace: 'x' }] }], ['look', { action: 'hop', times: [0.1, 0.2] }], ['write_scene', { nonsense: 1 }]], ['A red ball.'],
    ['', ['edit_scene', { edits: [{ find: '0xdb3f28', replace: '0x3b84cc' }] }]], ['Blue now.'], ['hold']]);
  await type(p, '#prompt', 'a ball'); await press(p, '#make'); assert.notEqual(await p.until('/Add your Claude API key/.test(document.querySelector("#problem").textContent)'), -1, 'nothing is asked without a key');
  await withKey(p, 'sk-ant-wrong-key'); assert.notEqual(await p.until('/did not accept/.test(document.querySelector("#problem").textContent)'), -1); assert.ok(await p.js('document.querySelector("#keyHave").hidden'));
  await withKey(p, 'sk-ant-good-1234'); assert.notEqual(await p.until('/1234, for this tab only/.test(document.querySelector("#keySay").textContent)'), -1); assert.deepEqual(await p.js('[...document.querySelector("#model").options].map((o) => o.text)'), ['Default', 'Opus 5.6', 'Haiku 5.5']);
  assert.equal(await p.js('JSON.stringify(localStorage).includes("good")'), false, 'not kept unless they say so');
  await p.js(`{ const c = Object.assign(document.createElement('canvas'), { width: 400, height: 300 }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#db3228'; g.arc(180, 150, 100, 0, 7); g.fill(); c.toBlob((b) => { const d = new DataTransfer(); d.items.add(new File([b], 'ball.png', { type: 'image/png' })); document.querySelector('#file').files = d.files; document.querySelector('#file').dispatchEvent(new Event('change')); }); }`);
  await p.until('!document.querySelector("#pics").hidden'); await press(p, '#make');
  const one = await settled(p, 1), asked = await p.js('asked'); assert.equal(one.state, 'done', one.error); assert.equal(one.model, 'claude-opus-5-6'); assert.ok(one.cost > 0.04 && one.cost < 0.05, `${one.cost}`);
  for (const [kind, what] of [['say', /round/], ['result', /agree/], ['note', /Answer 1: read 1.1k tokens/]]) assert.ok(one.log.some((l) => l.kind === kind && what.test(`${l.text} ${l.detail}`)), `the log has no ${kind}`);
  const [first] = asked, results = (i) => asked[i].body.messages.at(-1).content; assert.match(first.beta, /server-side-fallback/); assert.deepEqual(first.body.thinking, { type: 'adaptive', display: 'summarized' }); assert.equal(first.body.output_config.effort, 'medium'); assert.equal(first.body.messages[0].content[1].type, 'image'); assert.match(first.body.system[0].text, /When the user gives a picture/);
  assert.equal(results(1)[0].content[1].type, 'image', 'the picture on its grid'); assert.deepEqual(results(2).map((r) => [Boolean(r.is_error), r.content.length]), [[false, 1], [false, 2], [false, 2], [false, 2]], JSON.stringify(results(2).map((r) => r.content[0].text)));
  assert.ok(Number(results(2)[2].content[0].text.match(/agree (\d+)%/)?.[1]) >= 95, results(2)[2].content[0].text); if (process.env.SHOTS) results(2).forEach((r, i) => r.content[1] && fs.writeFileSync(path.join(process.env.SHOTS, `tool-${i}.jpg`), Buffer.from(r.content[1].source.data, 'base64')));
  assert.deepEqual(results(3).map((r) => Boolean(r.is_error)), [true, false, true]); assert.match(results(3)[0].content[0].text, /0 times/);
  for (let i = 1; i < asked.length; i++) { const was = asked[i - 1].body, now = asked[i].body; assert.deepEqual(now.messages.slice(0, was.messages.length), was.messages, 'the past is never changed'); assert.deepEqual([now.system, now.tools], [was.system, was.tools]); }
  assert.notEqual(await p.until('Boolean(studio.frame) && !document.querySelector("#tools").hidden', 60000), -1, JSON.stringify(p.logs)); if (process.env.SHOTS) await p.shot(path.join(process.env.SHOTS, 'web.png'));
  // The frame a scene plays in is another origin: no key, no storage, no way out.
  assert.equal(await p.js('(() => { try { return Boolean(studio.frame.contentWindow.document); } catch { return false; } })()'), false);
  await type(p, '#prompt', 'blue'); await press(p, '#make'); const two = await settled(p, 2); assert.equal(two.state, 'done', two.error); assert.match(await p.js('studio.piece.code'), /0x3b84cc/); assert.equal((await p.js('asked[4].body.messages.length')), 8 + 1);
  await type(p, '#prompt', 'more'); await press(p, '#make'); await p.until('studio.piece.busy'); await p.until('asked.length === 7'); await press(p, '#hold'); assert.equal((await settled(p, 3)).state, 'paused');
  await press(p, '#hold'); await p.until('asked.length === 8'); assert.equal((await settled(p, 3)).state, 'done', 'and it goes on from there');
  await p.js('location.reload()'); await wait(1500); assert.notEqual(await p.until('document.querySelectorAll(".shelfs button").length === 1', 30000), -1, 'still on the shelf after a reload');
  assert.deepEqual(p.logs.filter(([, t]) => !/401|WebGL|GPU stall/.test(t)), []);
});

test('a connection that goes quiet is given up, and the piece can go on', { skip, timeout: 120000 }, async () => {
  const p = await page([['quiet'], ['', ['write_scene', { code: scene }]], ['A ball.']]); await withKey(p, 'sk-ant-good-1234'); await p.until('!document.querySelector("#keyHave").hidden');
  await type(p, '#prompt', 'a ball'); await press(p, '#make'); const one = await settled(p, 1); assert.equal(one.state, 'paused'); assert.match(one.log.at(-1).text, /Nothing came from Anthropic[\s\S]*Continue/);
  await press(p, '#hold'); await p.until('asked.length === 3'); assert.equal((await settled(p, 1)).state, 'done');
});

test('OpenAI: the same through its API, and every kind of file', { skip, timeout: 400000 }, async () => {
  const p = await page([['', ['write_scene', { code: scene }], ['look', {}]], ['A ball.']], [390, 844]); await type(p, '#harness', 'openai');
  assert.match(await p.js('document.querySelector("#keyNote").textContent'), /straight to OpenAI/); await p.js('document.querySelector("#keyKeep").checked = true'); await withKey(p, 'sk-good-9876'); assert.notEqual(await p.until('/remembered in this browser/.test(document.querySelector("#keySay").textContent)'), -1);
  assert.deepEqual(await p.js('[...document.querySelector("#model").options].map((o) => o.text)'), ['Default', 'GPT-6.2 Sol', 'GPT-6 Luna']);
  await type(p, '#prompt', 'a ball'); await press(p, '#make'); const one = await settled(p, 1); assert.equal(one.state, 'done', one.error);
  const [a, b] = await p.js('asked.map((x) => x.body)'); assert.equal(a.store, false); assert.equal(a.model, 'gpt-6.2-sol'); assert.deepEqual(b.input.slice(0, a.input.length), a.input); assert.ok(b.input.some((i) => i.type === 'reasoning' && i.encrypted_content)); assert.equal(b.input.at(-1).output[1].type, 'input_image');
  // One animation by itself, then the folder with everything in it. The page is asked now and then, since it takes a while.
  const take = async (as, act = '') => {
    await p.js(`{ window.got = null; (async () => { const { api } = await import('/studio/web/backend.js'), { url, name } = await api('works/' + studio.piece.id + '/export', { as: '${as}', act: '${act}' }), bytes = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { name, data: btoa(s) }; })().catch((e) => ({ wrong: e.message })).then((v) => { window.got = v; }); 0; }`);
    assert.notEqual(await p.until('Boolean(window.got)', 150000), -1, `${as} never came`); const { wrong, name, data } = await p.js('got'); assert.ok(data, `${as}: ${wrong}`); return { name, d: Buffer.from(data, 'base64') };
  };
  const hop = await take('gif', 'hop'); assert.equal(hop.name, 'a-ball-hop-animation.gif'); assert.equal(hop.d.toString('latin1', 0, 6), 'GIF89a');
  const all = await take('zip'), file = {}; assert.equal(all.name, 'a-ball.zip');
  for (let i = 0; all.d.readUInt32LE(i) === 0x04034b50;) { const n = all.d.readUInt16LE(i + 26), at = i + 30 + n + all.d.readUInt16LE(i + 28), size = all.d.readUInt32LE(i + 18); file[all.d.toString('utf8', i + 30, i + 30 + n).split('/').pop()] = all.d.subarray(at, at + size); i = at + size; }
  if (process.env.SHOTS) for (const [n, d] of Object.entries(file)) fs.writeFileSync(path.join(process.env.SHOTS, n), d);
  const video = Object.keys(file).find((n) => /^a-ball-video\.(mp4|webm)$/.test(n)); assert.deepEqual(Object.keys(file).sort(), ['a-ball-3d-model-light.glb', 'a-ball-3d-model.glb', 'a-ball-animation.gif', 'a-ball-picture.png', 'a-ball-scene.js', 'a-ball-see-through.png', 'a-ball-see-through.webp', video].sort(), String(file['not-made.txt'] ?? ''));
  const webp = file['a-ball-see-through.webp'], model = (d) => JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString()); assert.equal(webp.toString('latin1', 8, 12), 'WEBP'); assert.equal(webp.readUInt32LE(4) + 8, webp.length); assert.equal(file['a-ball-picture.png'].toString('latin1', 1, 4), 'PNG');
  assert.deepEqual(model(file['a-ball-3d-model.glb']).animations.map((x) => x.name), ['main', 'hop']); assert.ok(file['a-ball-3d-model-light.glb'].length < file['a-ball-3d-model.glb'].length);
  const zipped = path.join(tmp, 'all.zip'); fs.writeFileSync(zipped, all.d); if (spawnSync('unzip', ['-v']).status === 0) { const r = spawnSync('unzip', ['-t', zipped], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout); assert.equal(r.stdout.match(/OK/g).length, 8); }
});

test('a film: it is asked for as one, keeps its own camera, and comes home as a video of its full length', { skip, timeout: 240000 }, async () => {
  const film = scene.replace("size: [640, 480], seconds: 1, actions: { hop: 0.5 }", 'film: true, size: [640, 360], seconds: 2').replace(/fit\(aspect\);/, 'let shape = aspect; fit(aspect);')
    .replace(/return \{ resize[^]*$/, 'return { resize(a) { shape = a; }, update(t) { ball.rotation.y = t; kit.frame(camera, shape, { target: [0, 1, 0], dir: t < 1 ? [0, 0.3, 1] : [1, 0.3, 0], width: t < 1 ? 8 : 3, height: t < 1 ? 5 : 3 }); } };\n}\n');
  const p = await page([['', ['write_scene', { code: film }], ['look', { times: [0.5, 1.5] }]], ['A film.'], ['Slower now.']]); await withKey(p, 'sk-ant-good-1234'); assert.notEqual(await p.until('/1234/.test(document.querySelector("#keySay").textContent)'), -1);
  await p.js(`addEventListener('message', (e) => { if (e.data?.kind === 'ready') window.ready = e.data; }); 0`); await type(p, '#kind', 'short'); assert.match(await p.js('document.querySelector("#prompt").placeholder'), /snail/); await type(p, '#prompt', 'a ball rolls'); await press(p, '#make');
  const one = await settled(p, 1); assert.equal(one.state, 'done', one.error); assert.equal(one.kind, 'short'); assert.match(await p.js('JSON.stringify(asked[0].body.messages[0].content)'), /film of about 15 seconds.*Cut from shot to shot/);
  assert.equal(await p.js('JSON.stringify(asked[0].body.messages[0].content).includes("loop of 3 to 6 seconds")'), false); assert.notEqual(await p.until('Boolean(studio.frame) && !document.querySelector("#tools").hidden', 40000), -1);
  assert.deepEqual(await p.js('[document.querySelector("#move").hidden, document.querySelector("#reset").textContent, document.querySelector("#title").textContent, window.ready.things]'), [true, 'From the start', 'Your film', 0]);
  // The two moments it was shown, side by side: the ball is far bigger after the cut.
  const [wide, close] = await p.js(`(async () => { const { source } = asked[1].body.messages.at(-1).content.at(-1).content[1], im = await createImageBitmap(await (await fetch('data:' + source.media_type + ';base64,' + source.data)).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data, n = [0, 0], tall = im.height > im.width; for (let i = 0; i < d.length; i += 4) { const x = (i / 4) % im.width, y = Math.floor(i / 4 / im.width); if (d[i] > 2 * d[i + 2] && d[i] > 90) n[tall ? +(y > im.height / 2) : +(x > im.width / 2)]++; } return n; })()`);
  assert.ok(wide > 500 && close > 1.8 * wide, JSON.stringify([wide, close]));
  await p.js(`{ window.got = null; (async () => { const { api } = await import('/studio/web/backend.js'), { url, name } = await api('works/' + studio.piece.id + '/export', { as: 'mp4', act: '' }), v = Object.assign(document.createElement('video'), { src: url }); await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('it does not play')); }); if (v.duration === Infinity) { v.currentTime = 1e6; await new Promise((ok) => { v.ondurationchange = ok; }); } return { name, long: v.duration, w: v.videoWidth }; })().catch((e) => ({ wrong: e.message })).then((v) => { window.got = v; }); 0; }`);
  assert.notEqual(await p.until('Boolean(window.got)', 120000), -1, 'the video never came'); const got = await p.js('got'); assert.match(got.name ?? got.wrong, /^a-ball-rolls-video\.(mp4|webm)$/); assert.ok(Math.abs(got.long - 2) < 0.5, JSON.stringify(got)); assert.equal(got.w, 640);
  await type(p, '#prompt', 'slower'); await press(p, '#make'); assert.equal((await settled(p, 2)).kind, 'short', 'a change to a film is still a film');
  if (process.env.SHOTS) await p.shot(path.join(process.env.SHOTS, 'film.png'));
});
