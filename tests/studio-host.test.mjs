// The studio lent out in an office: the key stays with the host, the day has a limit, and nobody is asked for a key. The
// API is a stand-in on this computer. Nothing is sent anywhere.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { purse } from '../studio/purse.mjs';
import { host } from '../studio/web/host.mjs';
import { findChrome, launch, wait } from './chrome.mjs';

const repo = path.resolve(import.meta.dirname, '..'), skip = !fs.existsSync(path.join(repo, 'studio/web/node_modules/esbuild')) ? 'npm install --prefix studio/web first' : !findChrome() && 'no Chrome here';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-host-')), KEY = `sk-ant-${'k'.repeat(30)}`, shut = [];
after(() => { for (const f of shut) f(); fs.rmSync(tmp, { recursive: true, force: true }); });
const scene = `export const meta = { size: [640, 480], seconds: 1 };
export function build({ THREE, kit, scene, camera, aspect }) {
  const fit = (a) => kit.frame(camera, a, { target: [0, 1, 0], dir: [0, 0.3, 1], width: 3, height: 3 }); fit(aspect);
  const ball = new THREE.Group(); ball.name = 'ball'; ball.add(kit.piece(kit.sd.sphere(0, 1, 0, 1), [-1.2, -0.2, -1.2, 1.2, 2.2, 1.2], 0xdb3f28, { detail: 24 })); scene.add(ball); return { resize: fit, update() {} };
}\n`;
// Answers with a scene, then with a word. 40000 tokens out of Opus come to a dollar.
const heard = []; let out = 400, script = [];
const api = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; heard.push({ url: q.url, head: q.headers, body: b && JSON.parse(b) });
  if (q.url.includes('/models')) { r.writeHead(200, { 'content-type': 'application/json' }); const can = { image_input: { supported: true }, effort: { supported: true }, thinking: { types: { adaptive: { supported: true } } } }; return r.end(JSON.stringify({ data: ['claude-opus-5-6', 'claude-fable-5-2'].map((id) => ({ type: 'model', id, display_name: id, max_tokens: 128000, capabilities: can })), has_more: false, first_id: 'a', last_id: 'b' })); }
  const [text, tool] = script.shift() ?? ['Done.'], block = tool ? { type: 'tool_use', id: 'toolu_1', name: tool[0], input: {} } : { type: 'text', text: '' };
  r.writeHead(200, { 'content-type': 'text/event-stream' }); for (const e of [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, usage: { input_tokens: 0, output_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: block }, { type: 'content_block_delta', index: 0, delta: tool ? { type: 'input_json_delta', partial_json: JSON.stringify(tool[1]) } : { type: 'text_delta', text } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn' }, usage: { output_tokens: out } }, { type: 'message_stop' }]) r.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); r.end();
});
await new Promise((ok) => api.listen(0, '127.0.0.1', ok)); shut.push(() => { api.closeAllConnections(); api.close(); }); const up = `http://127.0.0.1:${api.address().port}`;
const open = async (dir, name, o = {}) => { const money = purse(path.join(tmp, name)); money.keep(KEY); money.limit({ day: 5, piece: 2 }); const s = await host(dir, { base: '/clay/', up, purse: money, ...o }); shut.push(() => { s.closeAllConnections(); s.close(); }); return { money, at: `http://127.0.0.1:${s.address().port}` }; };
const good = { model: 'claude-opus-5-6', max_tokens: 64000, stream: true, messages: [{ role: 'user', content: 'a ball' }] };
const post = (at, body, head = {}) => fetch(`${at}/clay/api/claude/v1/messages?beta=true`, { method: 'POST', headers: { origin: at, 'x-piece': 'abcdefgh12', ...head }, body: JSON.stringify(body) }), said = async (r) => [r.status, (await r.json()).error.message];

test('only what the studio asks is passed on, and only from its own page', async () => {
  const dir = path.join(tmp, 'plain'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'index.html'), 'hello'); const { at, money } = await open(dir, 'a'); heard.length = 0;
  for (const origin of ['null', 'http://evil.example', '']) assert.equal((await post(at, good, { origin })).status, 403, `not from ${origin || 'nowhere'}`);
  for (const bad of [{ model: 'claude-fable-5-2' }, { model: 'other' }, { stream: false }, { tools: [{ type: 'web_search_20260318', name: 'web_search' }] }, { fallbacks: [{ model: 'claude-fable-5-2' }] }]) assert.equal((await post(at, { ...good, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal(heard.length, 0); assert.equal(money.spent(), 0, 'and a refusal costs nothing');
  const r = await post(at, { ...good, speed: 'fast', mcp_servers: [] }, { 'x-api-key': 'theirs', 'anthropic-beta': 'fast-mode-2026-02-01,thinking-token-count-2026-05-13' }); assert.match(await r.text(), /Done\./); const [h] = heard;
  assert.equal(h.head['x-api-key'], KEY); assert.equal(h.head['anthropic-beta'], 'thinking-token-count-2026-05-13'); assert.deepEqual(Object.keys(h.body).sort(), ['max_tokens', 'messages', 'model', 'stream']); await wait(50); assert.equal(money.spent(), 0.01, '400 tokens of Opus');
  assert.equal((await post(at, { ...good, max_tokens: 4000 })).status, 200, 'a short answer may be asked for');
  const list = await fetch(`${at}/clay/api/claude/v1/models?limit=100`).then((x) => x.json()); assert.deepEqual(list.data.map((m) => m.id), ['claude-opus-5-6'], 'the dearest is not lent');
  for (const [u, status] of [['/clay/', 200], ['/clay', 200], ['/', 404], ['/clay/../a/key', 404], ['/clay/%2e%2e/a/key', 404], ['/clay/api/other', 404]]) { const x = await fetch(at + u); assert.equal(x.status, status, u); assert.ok(!(await x.text()).includes(KEY)); }
  const port = new URL(at).port, other = await new Promise((ok) => http.get({ host: '127.0.0.1', port, path: '/clay/', headers: { host: `evil.example:${port}` } }, (x) => { x.resume(); ok(x.statusCode); })); assert.equal(other, 421);
  const far = await open(dir, 'far', { from: '10.9.8.0/24', address: '127.0.0.2' }); assert.equal((await fetch(`http://127.0.0.2:${new URL(far.at).port}/clay/`)).status, 403, 'another network');
});

test('a piece and a day have a limit', async () => {
  const { at, money } = await open(path.join(tmp, 'plain'), 'b'); out = 40000; heard.length = 0;
  for (const spent of [1, 2]) { await (await post(at, good)).text(); await wait(50); assert.equal(money.spent(), spent); }
  assert.deepEqual(await said(await post(at, good)), [402, 'This piece has used the $2.00 one piece may cost here. Start a new one.']);
  for (const piece of ['bbbbbbbbbb', 'bbbbbbbbbb', 'cccccccccc']) { await (await post(at, good, { 'x-piece': piece })).text(); await wait(50); }
  assert.ok(heard.at(-1).body.max_tokens <= 40000, 'near the end an answer is cut to what is left'); const [status, why] = await said(await post(at, good, { 'x-piece': 'dddddddddd' })); assert.equal(status, 402); assert.match(why, /^Today's limit of \$5\.00 is used up\. It starts again tomorrow\.$/); assert.ok(money.spent() <= 5); assert.equal(heard.length, 5); out = 400;
});

test('in the page nobody is asked for a key, and a prompt lands on the canvas', { skip, timeout: 180000 }, async () => {
  const { build } = await import('../studio/web/build.mjs'), { at } = await open(await build(path.join(tmp, 'site'), '/clay/', { house: true }), 'c'); const chrome = await launch(); shut.push(() => chrome.close());
  const p = await chrome.open(); await p.size(1290, 860); await p.go(`${at}/clay/`); assert.notEqual(await p.until('Boolean(window.studio) && !document.querySelector("#budget").hidden', 40000), -1, JSON.stringify(p.logs));
  assert.ok(await p.js('document.querySelector("#key").hidden')); assert.deepEqual(await p.js('[...document.querySelector("#harness").options].map((o) => o.value)'), ['claude']); assert.equal(await p.js('document.querySelector("#budget").textContent'), 'Everyone here: $0.00 of $5.00 used today');
  // The films: each is there, a part of one can be asked for, and one can be the start of your own.
  const make = () => p.js('document.querySelector("#kind").value'), go = (id) => p.js(`document.querySelector("${id}").click()`);
  assert.deepEqual(await p.js('[...document.querySelectorAll(".pick label")].filter((l) => l.offsetParent).map((l) => l.firstChild.textContent)'), ['Make', 'Care'], 'always Claude, with its best model');
  await go('#tabFilms'); assert.equal(await make(), 'short', 'a film, among the films'); await go('#tabDraw'); assert.equal(await make(), 'loop'); await go('#tabFilms'); const films = await p.js('[...document.querySelectorAll("#reel video")].flatMap((v) => [v.src, v.poster])'); assert.ok(films.length >= 16);
  assert.deepEqual((await Promise.all(films.map(async (f) => { const r = await fetch(f, { headers: { range: 'bytes=0-9' } }); return [f, f.endsWith('mp4') ? r.status === 206 && (await r.arrayBuffer()).byteLength === 10 : r.status === 200]; }))).filter(([, ok]) => !ok), []);
  if (process.env.SHOTS) { await wait(800); await p.shot(path.join(process.env.SHOTS, 'films.png')); await p.size(390, 844); await wait(500); await p.shot(path.join(process.env.SHOTS, 'films-phone.png')); await p.size(1290, 860); }
  await p.js('document.querySelector("#reel button").click()'); assert.match(await p.js('document.querySelector("#kind").value + document.querySelector("#prompt").value'), /^shortA snail wants/); await p.js('document.querySelector("#kind").value = "loop"');
  script = [['', ['write_scene', { code: scene }]], ['A ball.']]; await p.js('document.querySelector("#prompt").value = "a ball"; document.querySelector("#make").click()');
  assert.notEqual(await p.until('studio.piece?.turns.length === 1 && !studio.piece.busy && Boolean(document.querySelector("#frame iframe"))', 90000), -1, await p.js('JSON.stringify([studio.piece?.turns, document.querySelector("#problem").textContent])')); assert.equal(await p.js('studio.piece.turns[0].state'), 'done');
  assert.ok(!(await p.js('document.documentElement.outerHTML + JSON.stringify(localStorage)')).includes(KEY)); await wait(600); assert.match(await p.js('document.querySelector("#budget").textContent'), /\$0\.02 of/); assert.deepEqual(p.logs, []);
});
