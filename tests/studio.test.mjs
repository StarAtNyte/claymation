// The studio on your own machine: what it passes to Claude and Codex, what it hears back, who may give it orders, and,
// in a real Chrome, that a scene an agent wrote lands on the canvas and can be picked up. No agent is run here: a
// stand-in writes the scene.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HARNESSES, brief, cleanEnv, codexModels } from '../studio/harness.mjs';
import { purse } from '../studio/purse.mjs';
import { studio } from '../studio/server.mjs';
import { findChrome, launch, circle, wait } from './chrome.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-studio-')), bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
for (const b of ['claude', 'codex']) fs.writeFileSync(path.join(bin, b), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
const scene = (color) => `export const meta = { size: [1280, 960], seconds: 2, lens: false, actions: { hop: 1 } };
export function build({ THREE, kit, scene, camera, aspect }) {
  const fit = (a) => kit.frame(camera, a, { target: [0, 0.4, 0], dir: [0, 0.3, 1], width: 3, height: 2.4 }); fit(aspect);
  const ball = new THREE.Group(); ball.name = 'ball'; ball.add(kit.piece(kit.sd.sphere(0, 0.4, 0, 0.4), [-0.5, -0.1, -0.5, 0.5, 0.9, 0.5], ${color})); scene.add(ball);
  return { resize: fit, update(t) { ball.rotation.y = t * Math.PI; }, actions: { hop(t) { ball.position.y = Math.sin(t * Math.PI); } } };
}\n`;
const turns = [], money = purse(path.join(tmp, 'purse'));         // never the key of whoever runs the tests
const start = (id, options, on) => {
  let end; const done = new Promise((r) => { end = r; }), turn = { id, options, end, on }; turns.push(turn);
  on({ kind: 'session', id: 'abc' }); on({ kind: 'step', text: 'Shaping the clay' }); on({ kind: 'say', text: 'Having a look.' });
  if (!/slow/.test(options.text)) setTimeout(() => { fs.writeFileSync(path.join(options.cwd, 'scene.js'), scene(turns.length > 1 ? '0x3b84cc' : '0xdb3f28')); on({ kind: 'say', text: 'A ball of clay.' }); end({ kind: 'end' }); }, 300);
  return { done, stop: () => end({ kind: 'stopped' }) };
};
const s = await studio({ port: 0, works: path.join(tmp, 'works'), site: path.join(tmp, 'site'), start, purse: money }), at = s.address;
let browser; after(() => { browser?.close(); s.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const post = (where, data, headers = {}) => fetch(`${at}api/${where}`, { method: 'POST', headers: { 'x-studio': '1', ...headers }, body: JSON.stringify(data) });
const settled = async (id) => { for (let i = 0; i < 100; i++) { const w = await fetch(`${at}api/works/${id}`).then((r) => r.json()); if (!w.busy) return w; await wait(50); } throw new Error('still busy'); };

test('Claude and Codex are started with the model that was picked, and go on with the same talk', () => {
  const o = { model: 'opus', session: 'abc', skill: '/s', render: '/s/render.mjs', images: ['a.png'] }, claude = HARNESSES.claude.args(o), codex = HARNESSES.codex.args(o);
  assert.equal(claude[claude.indexOf('--model') + 1], 'opus'); assert.equal(claude[claude.indexOf('--resume') + 1], 'abc');
  assert.ok(!claude.some((a) => /bypass|dangerously/.test(a))); assert.match(claude[claude.indexOf('--allowedTools') + 1], /Bash\(node \/s\/render\.mjs \*\)/);
  assert.deepEqual(codex.slice(0, 2), ['exec', 'resume']); assert.deepEqual(codex.slice(-2), ['abc', '-']); assert.equal(codex[codex.indexOf('-m') + 1], 'opus'); assert.ok(codex.includes('sandbox_mode="workspace-write"')); assert.ok(!codex.some((a) => /bypass|dangerously/.test(a)));
  assert.ok(!HARNESSES.claude.args({ ...o, model: '', session: undefined }).some((a) => a === '--model' || a === '--resume'), 'your own default model when none is picked');
  assert.deepEqual(cleanEnv({ CLAUDECODE: '1', HOME: '/h', CLAUDE_CONFIG_DIR: '/c' }), { HOME: '/h', CLAUDE_CONFIG_DIR: '/c' });
});

test('what they say while they work becomes a few plain words', () => {
  const c = HARNESSES.claude.read, x = HARNESSES.codex.read;
  assert.deepEqual(c({ type: 'system', subtype: 'init', session_id: 'q' }), [{ kind: 'session', id: 'q' }]);
  assert.deepEqual(c({ type: 'assistant', message: { content: [{ type: 'text', text: ' Hi ' }, { type: 'tool_use', name: 'Write', input: { file_path: '/w/scene.js' } }] } }), [{ kind: 'say', text: 'Hi' }, { kind: 'step', text: 'Shaping the clay', detail: '/w/scene.js' }]);
  assert.deepEqual(c({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'wc -l x', description: 'Count the lines' } }] } }), [{ kind: 'step', text: 'Count the lines', detail: 'wc -l x' }], 'a command says what it is for');
  assert.deepEqual(c({ type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content: 'needs approval' }] } }), [{ kind: 'trouble', text: 'needs approval' }]);
  const was = {}; assert.deepEqual(c({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'tool_use', name: 'Write' } } }, was), [{ kind: 'live', text: 'Writing the scene' }]); assert.deepEqual(c({ type: 'stream_event', event: { type: 'content_block_delta', delta: { partial_json: 'a\\n'.repeat(12) } } }, was), [{ kind: 'live', text: 'Writing the scene, 12 lines' }]);
  assert.deepEqual(c({ type: 'system', subtype: 'thinking_tokens', estimated_tokens: 3400 }), [{ kind: 'live', text: 'Thinking, about 3.4k tokens so far' }], 'a long think is seen to go on');
  assert.deepEqual(c({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'The hips lead.' }] } }, { since: Date.now() - 221000 }), [{ kind: 'think', text: 'Thought for 3 min 41 s', detail: 'The hips lead.' }]);
  const ran = {}; c({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'node match.mjs check' } }, { type: 'tool_use', id: 'r', name: 'Read', input: {} }] } }, ran); assert.deepEqual(c({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b', content: 'agree 93%' }, { type: 'tool_result', tool_use_id: 'r', content: 'a whole file' }] } }, ran), [{ kind: 'result', text: 'It answered', detail: 'agree 93%' }]);
  assert.deepEqual(c({ type: 'result', total_cost_usd: 1, usage: { input_tokens: 2, cache_read_input_tokens: 300000, output_tokens: 1200 } }), [{ kind: 'end', cost: 1 }, { kind: 'note', text: 'Finished: read 300k tokens, wrote 1.2k' }]);
  assert.equal(x({ type: 'item.completed', item: { type: 'reasoning', text: 'Feet first.' } }, { since: Date.now() - 9000 })[0].detail, 'Feet first.');
  assert.equal(x({ type: 'item.completed', item: { type: 'command_execution', exit_code: 1, aggregated_output: 'no such file' } })[0].kind, 'trouble');
  assert.equal(c({ type: 'result', is_error: true, result: 'Out of credit' })[0].text, 'Out of credit');
  assert.deepEqual(x({ type: 'thread.started', thread_id: 't' }), [{ kind: 'session', id: 't' }]);
  assert.equal(x({ type: 'item.started', item: { type: 'command_execution', command: 'node /s/render.mjs scene.js' } })[0].text, 'Taking a still');
  assert.deepEqual(x({ type: 'turn.failed', error: { message: 'no' } }), [{ kind: 'error', text: 'no' }]); assert.deepEqual(x({ type: 'something.new' }), []);
  const home = path.join(tmp, 'codex'); fs.mkdirSync(home); fs.writeFileSync(path.join(home, 'models_cache.json'), JSON.stringify({ models: [{ slug: 'a', display_name: 'A', visibility: 'list' }, { slug: 'b', visibility: 'hide' }] }));
  assert.deepEqual(codexModels(home), [{ id: 'a', name: 'A' }]); assert.deepEqual(codexModels('/nowhere'), []);
  assert.match(brief({ prompt: 'a cat', images: ['picture-1-1.jpg'], skill: '/s', render: '/r' }), /a cat[\s\S]*picture-1-1\.jpg/);
});

test('a key of your own is kept to yourself, and the day has a limit', () => {
  let now = new Date(2026, 0, 5, 12); const dir = path.join(tmp, 'own'), p = purse(dir, () => now), key = `sk-ant-${'x'.repeat(30)}`; assert.equal(p.view(), null); assert.throws(() => p.keep('hello')); p.keep(key);
  assert.equal(fs.statSync(p.file).mode & 0o777, 0o600); assert.equal(fs.readFileSync(p.file, 'utf8'), key); p.limit({ day: 5, piece: 2 }); assert.throws(() => p.limit({ day: NaN }));
  const a = p.take(), b = p.take(), c = p.take(); assert.deepEqual([a.most, b.most, c.most], [2, 2, 1], 'two at once cannot spend the same dollar'); assert.throws(() => p.take(), /set aside/); assert.equal(purse(dir, () => now).spent(), 5, 'one that is cut off still counts');
  a.done(0.5); a.done(0); b.done(); c.done(1); assert.equal(p.view().spent, 3.5); p.take().done(1.5); assert.throws(() => p.take(), /used up/); now = new Date(2026, 0, 6, 0, 1); assert.equal(p.take().most, 2, 'the next day starts afresh');
  const args = HARNESSES.claude.args({ skill: '/s', render: '/r', purse: { key: "/it's/key", most: 1.5 } }), set = JSON.parse(args[args.indexOf('--settings') + 1]); assert.equal(set.apiKeyHelper, "cat '/it'\\''s/key'"); assert.equal(args[args.indexOf('--max-budget-usd') + 1], '1.5'); assert.ok(!HARNESSES.claude.args({ skill: '/s', render: '/r' }).includes('--max-budget-usd'));
  const was = {}, say = (event) => HARNESSES.claude.read({ type: 'stream_event', event }, was); say({ type: 'message_start', message: { model: 'claude-opus-5-6', usage: { input_tokens: 1e5 } } }); say({ type: 'message_delta', usage: { output_tokens: 1e4 } }); assert.ok(Math.abs(was.cost - 0.75) < 1e-9, 'one that is stopped has a cost too');
  assert.equal(HARNESSES.claude.read({ type: 'result', subtype: 'error_max_budget_usd', is_error: true, total_cost_usd: 2 })[0].cost, 2);
});

test('a piece is not started once the day is used up', async () => {
  money.keep(`sk-ant-${'y'.repeat(30)}`); money.limit({ day: 1, piece: 1 }); const h = money.take(); h.done(1); const before = turns.length, r = await post('make', { prompt: 'too much', harness: 'claude' });
  assert.equal(r.status, 409); assert.match((await r.json()).error, /limit of \$1\.00 is used up/); assert.equal(turns.length, before); assert.deepEqual(await fetch(`${at}api/budget`).then((x) => x.json()), { spent: 1, day: 1, piece: 1 }); money.forget(); assert.equal(await fetch(`${at}api/budget`).then((x) => x.json()), null);
});

test('only its own page may give it orders', async () => {
  assert.equal((await post('make', { prompt: 'x', harness: 'claude' }, { 'x-studio': '' })).status, 403, 'a form on another site');
  assert.equal((await post('make', { prompt: 'x', harness: 'claude' }, { origin: 'https://example.com' })).status, 403); assert.equal((await post('make', { prompt: 'x', harness: 'claude' }, { origin: 'null' })).status, 403, 'the frame a scene plays in');
  const port = new URL(at).port, other = await new Promise((ok) => http.get({ host: '127.0.0.1', port, path: '/api/works', headers: { host: `evil.example:${port}` } }, (r) => { r.resume(); ok(r.statusCode); })); assert.equal(other, 403, 'another name for this computer');
  for (const p of ['work/..%2f..%2fpackage.json', 'studio/..%2fpackage.json', '..%2f..%2fpackage.json']) assert.ok((await fetch(at + p)).status >= 400, p);
  for (const [data, why] of [[{ harness: 'rm', prompt: 'x' }, /Claude or Codex/], [{ harness: 'claude' }, /Say what/], [{ harness: 'claude', prompt: 'x', model: '--dangerously-skip-permissions' }, /model/], [{ harness: 'claude', prompt: 'x', images: ['data:text/html;base64,aGk='] }, /PNG/], [{ harness: 'claude', prompt: 'x', id: '../../etc' }, /gone/]]) { const r = await post('make', data); assert.ok(r.status >= 400); assert.match((await r.json()).error, why); }
  assert.equal(turns.length, 0, 'and no agent was started');
});

test('a prompt becomes a scene, a second one changes it, and it can be stopped', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=', w = await post('make', { prompt: 'a ball', harness: 'claude', model: 'opus', images: [png], drawing: png }).then((r) => r.json()), one = await settled(w.id), dir = path.join(tmp, 'works', w.id);
  assert.equal(one.turns[0].state, 'done'); assert.ok(one.scene); assert.deepEqual(one.turns[0].images, ['picture-1-1.png', 'drawing-1-2.png']); assert.ok(fs.existsSync(path.join(dir, 'drawing-1-2.png'))); assert.equal(turns[0].options.session, undefined);
  await post('make', { id: w.id, prompt: 'blue', harness: 'claude' }); await settled(w.id); assert.equal(turns[1].options.session, 'abc'); assert.match(turns[1].options.text, /Change scene\.js/);
  await post('make', { id: w.id, prompt: 'slow', harness: 'codex' }); assert.equal(turns[2].options.session, undefined, 'the other one starts a talk of its own'); assert.equal((await post('make', { id: w.id, prompt: 'x', harness: 'codex' })).status, 409);
  await post(`works/${w.id}/stop`, {}); assert.equal((await settled(w.id)).turns[2].state, 'stopped');
  // Paused, it keeps its talk and goes on with it. Stopped while paused, it is over.
  assert.equal((await post(`works/${w.id}/continue`, {})).status, 409, 'nothing is paused');
  await post('make', { id: w.id, prompt: 'slow again', harness: 'codex' }); await post(`works/${w.id}/pause`, {}); assert.equal((await settled(w.id)).turns[3].state, 'paused');
  const on = await post(`works/${w.id}/continue`, {}).then((r) => r.json()); assert.ok(on.busy); assert.equal(on.turns.length, 4, 'the same turn'); assert.equal(turns.at(-1).options.session, 'abc'); assert.match(turns.at(-1).options.text, /go on/); assert.equal((await settled(w.id)).turns[3].state, 'done');
  await post('make', { id: w.id, prompt: 'slow', harness: 'codex' }); await post(`works/${w.id}/pause`, {}); await settled(w.id); assert.equal((await post(`works/${w.id}/stop`, {}).then((r) => r.json())).turns[4].state, 'stopped');
  const { url } = await post(`works/${w.id}/export`, { as: 'glb' }).then((r) => r.json()); const glb = Buffer.from(await fetch(new URL(url, at)).then((r) => r.arrayBuffer())); assert.equal(glb.toString('latin1', 0, 4), 'glTF'); assert.equal(glb.readUInt32LE(8), glb.length);
  const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()); assert.deepEqual(model.animations.map((a) => a.name), ['main', 'hop'], 'every animation, by name');
  const up = model.animations[1].channels.find((c) => c.target.path === 'translation'); assert.ok(up, 'the hop moves it'); const acc = model.accessors[model.animations[1].samplers[up.sampler].output]; assert.equal(acc.type, 'VEC3'); assert.ok(model.bufferViews.every((v) => (v.byteOffset ?? 0) + v.byteLength <= model.buffers[0].byteLength));
  // One animation at a time in the flat kinds, and nothing left lying about.
  const { url: cut } = await post(`works/${w.id}/export`, { as: 'cutout', act: 'hop' }).then((r) => r.json()); assert.match(cut, /cutout-hop\.png$/); assert.equal((await fetch(new URL(cut, at))).status, 200);
  // Every kind is the kind it says, and they all come together in one ZIP.
  const magic = { mp4: [4, 'ftyp'], gif: [0, 'GIF8'], sticker: [8, 'WEBP'], png: [1, 'PNG'], cutout: [1, 'PNG'], glb: [0, 'glTF'], light: [0, 'glTF'], zip: [0, 'PK'] };
  for (const [as, [from, word]] of Object.entries(magic)) { const got = await post(`works/${w.id}/export`, { as }).then((r) => r.json()); assert.ok(got.url, `${as}: ${got.error}`); const b = Buffer.from(await fetch(new URL(got.url, at)).then((r) => r.arrayBuffer())); assert.equal(b.toString('latin1', from, from + word.length), word, as); if (as === 'zip') { fs.writeFileSync(path.join(tmp, 'all.zip'), b); const l = spawnSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), len(set(z.namelist())))', path.join(tmp, 'all.zip')], { encoding: 'utf8' }); if (!l.error) assert.equal(l.stdout.trim(), 'None 8'); } }
  // The light model is a good deal smaller, and opens in three.js with both animations.
  const [full, light] = await Promise.all(['glb', 'light'].map(async (as) => { const { url } = await post(`works/${w.id}/export`, { as }).then((r) => r.json()); return fetch(new URL(url, at)).then((r) => r.arrayBuffer()); })); assert.ok(light.byteLength < full.byteLength * 0.45, `${light.byteLength} of ${full.byteLength}`);
  const { GLTFLoader } = await import('../skills/claymation/node_modules/three/examples/jsm/loaders/GLTFLoader.js'); globalThis.self ??= globalThis; const g = await new GLTFLoader().parseAsync(light, ''); assert.deepEqual(g.animations.map((a) => a.name), ['main', 'hop']); let n; g.scene.traverse((o) => { if (o.isMesh) n ??= o.geometry.attributes; }); assert.ok(n.normal.normalized && n.color.normalized); assert.ok(Math.abs(Math.hypot(n.normal.getX(5), n.normal.getY(5), n.normal.getZ(5)) - 1) < 0.03);
  assert.ok((await post(`works/${w.id}/export`, { as: 'png', act: "x';" })).status >= 400); assert.ok((await post(`works/${w.id}/export`, { as: 'png', act: 'nope' })).status >= 400); assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.save')), []);
});

test('in the page: drawing still works, a prompt lands on the canvas, and the clay can be thrown about', { skip: findChrome() ? false : 'no Chrome here (set CHROME to its path)', timeout: 180000 }, async () => {
  browser = await launch(); const t = await browser.open(); await t.size(1280, 800); await t.go(at);
  assert.ok((await t.until(`!!document.querySelector('.live') && !!window.studio`)) >= 0, 'the table is up');
  assert.deepEqual(await t.js(`[...document.querySelectorAll('.tabs button')].map((b) => [b.textContent, b.getAttribute('aria-selected')])`), [['Instant clay', 'true'], ['Sketch', 'false'], ['Clay', 'false'], ['Films', 'false']]); await t.click('#tabSketch'); await wait(200);
  // The sketch paper: a wide red stroke, thinner, undone, filled, and sent along by itself.
  const [px, py, pw] = await t.js(`(() => { const r = document.querySelector('#paper').getBoundingClientRect(); return [r.x, r.y, r.width]; })()`), on = (x, y) => [px + x / 1600 * pw, py + y / 1600 * pw], red = (p) => p[0] > 180 && p[1] < 100;
  await t.click('[data-ink="#db3f28"]'); await t.js(`(() => { const s = document.querySelector('#size'); s.value = 60; s.dispatchEvent(new Event('input')); })()`); const wide = await t.js('sketch.size'); assert.ok(wide > 40);
  await t.stroke([on(300, 600), on(600, 600), on(900, 600)]); assert.ok(red(await t.js(`sketch.pixel(600, ${600 + Math.round(wide / 2) - 6})`)), 'as wide as the brush'); assert.ok(!red(await t.js(`sketch.pixel(600, ${600 + Math.round(wide / 2) + 8})`)), 'and no wider');
  assert.equal(await t.js(`document.querySelector('#mine').textContent`), 'Using my drawing'); await t.click('#back'); assert.equal(await t.js('sketch.marks'), 0); assert.ok(!red(await t.js('sketch.pixel(600, 600)')), 'undone'); await t.click('#forth'); assert.ok(red(await t.js('sketch.pixel(600, 600)')));
  await t.click('[data-tool=fill]'); await t.click('[data-ink="#2f7fd0"]'); await t.stroke([on(100, 100)]); assert.ok((await t.js('sketch.pixel(1500, 1100)'))[2] > 180, 'filled'); if (process.env.SHOT) await t.shot(process.env.SHOT.replace('.png', '-sketch.png')); await t.click('#wipe'); assert.equal(await t.js('sketch.marks'), 0);
  await t.click('#tabDraw'); await wait(300); await t.stroke(circle(400, 420, 80)); assert.ok((await t.until(`window.draw.beings.length === 1`, 15000)) >= 0, 'a circle comes alive');
  const table = () => t.js('draw.beings.map((b) => [b.d.eyes.length, b.ops[0].width ?? 1])'); assert.deepEqual(await table(), [[2, 1]]); await t.click('#faces');
  await t.js(`(() => { const s = document.querySelector('#thick'); s.value = 30; s.dispatchEvent(new Event('input')); })()`); await t.stroke([[620, 300], [630, 340], [640, 380], [650, 420]]); assert.ok((await t.until(`window.draw.beings.length === 2`, 15000)) >= 0); assert.deepEqual(await table(), [[2, 1], [0, 3]], 'a fat line without a face, and the first keeps its own');
  await t.click('#undo'); await t.click('#faces'); await t.js(`(() => { const s = document.querySelector('#thick'); s.value = 10; s.dispatchEvent(new Event('input')); })()`); assert.ok((await t.until(`!document.querySelector('#mine').hidden`, 3000)) >= 0);
  await t.click('#mine'); await t.js(`document.querySelector('#prompt').value = 'a ball'; document.querySelector('#ask').requestSubmit()`);
  assert.ok((await t.until(`!document.querySelector('#tools').hidden`, 40000)) >= 0, 'the clay is on the canvas'); assert.match(turns.at(-1).options.text, /drawing-1-1\.jpg is what they drew/);
  // The frame has an origin of its own, so it is watched through what it tells the page.
  await t.js(`window.heard = []; addEventListener('message', (e) => heard.push(e.data.kind))`);
  const [x, y] = await t.js(`(() => { const r = document.querySelector('#clay').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await t.mouse('mouseMoved', x, y, 0); await t.mouse('mousePressed', x, y); await t.mouse('mouseReleased', x, y); assert.ok((await t.until(`heard.includes('hop')`, 5000)) >= 0, 'a tap makes it hop');
  await t.mouse('mousePressed', x, y); await t.mouse('mouseMoved', x, y - 80); await t.mouse('mouseMoved', x + 60, y - 160); await wait(400); await t.mouse('mouseReleased', x + 60, y - 160); assert.ok((await t.until(`heard.includes('thud')`, 8000)) >= 0, 'let go, it falls');
  await t.js(`document.querySelector('#prompt').value = 'slow'; document.querySelector('#ask').requestSubmit()`); assert.ok((await t.until(`!document.querySelector('#run').hidden && document.querySelector('#talk .step.now')`, 5000)) >= 0, 'while it works there is a Pause and a Stop');
  assert.match(await t.js(`document.querySelector('.log').textContent`), /Shaping the clay/, 'the log is open until it is hidden');
  assert.equal(await t.js(`[...document.querySelectorAll('.log li')].filter((li) => { const r = li.getBoundingClientRect(), l = li.parentElement.getBoundingClientRect(); return r.left < l.left || r.right > l.right || !li.offsetHeight || getComputedStyle(li).position !== 'static'; }).length`), 0, 'every line of the log stays in the log');
  await t.click('#move'); await t.js(`document.querySelector('#acts [data-act=hop]').click()`); assert.ok((await t.until(`document.querySelector('#acts [data-act=hop]').getAttribute('aria-pressed') === 'true'`, 3000)) >= 0, 'the animation plays'); if (process.env.SHOT) await t.shot(process.env.SHOT.replace('.png', '-moves.png'));
  await t.click('#save'); assert.match(await t.js(`document.querySelector('#saveTitle').textContent`), /Hop/); if (process.env.SHOT) await t.shot(process.env.SHOT.replace('.png', '-save.png')); await t.click('#save');
  if (process.env.SHOT) await t.shot(process.env.SHOT);
  await t.click('#hold'); assert.ok((await t.until(`document.querySelector('#hold').textContent === 'Continue' && !document.querySelector('#hold').disabled`, 5000)) >= 0, 'paused'); await t.click('#stop'); assert.ok((await t.until(`document.querySelector('#run').hidden && !document.querySelector('#make').hidden`, 5000)) >= 0, 'stopped');
  assert.equal(await t.js(`(() => { try { return document.querySelector('#frame iframe').contentDocument; } catch { return null; } })()`), null, 'the scene cannot reach the page'); assert.deepEqual(t.logs, []); await t.close();
});

test('a page that lost its line to the studio catches up by itself', { skip: findChrome() ? false : 'no Chrome here (set CHROME to its path)', timeout: 90000 }, async () => {
  browser ??= await launch(); const t = await browser.open(); await t.size(1280, 800);
  // A line that is open and says nothing more, as after a sleep or a dropped connection.
  await t.go(at, { init: `window.clayQuiet = { page: 1500 }; window.EventSource = class { close() {} };` }); assert.ok((await t.until('!!window.studio')) >= 0);
  await t.js(`document.querySelector('#prompt').value = 'slow'; document.querySelector('#ask').requestSubmit()`); assert.ok((await t.until(`document.querySelector('.log')?.textContent.includes('Having a look')`, 8000)) >= 0, 'the log comes all the same');
  const { options, end, on } = turns.at(-1); fs.writeFileSync(path.join(options.cwd, 'scene.js'), scene('0xdb3f28')); on({ kind: 'say', text: 'A slow ball.' }); end({ kind: 'end' });
  assert.ok((await t.until(`document.querySelector('#run').hidden && !document.querySelector('#talk .now') && /A slow ball/.test(document.querySelector('#talk').textContent)`, 8000)) >= 0, 'and it sees the end'); await t.close();
});
