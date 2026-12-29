// Measuring a picture and checking clay against it: a red disc of a known size, then a ball that fits it and one that doesn't.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-match-')), tool = path.resolve(import.meta.dirname, '../skills/claymation/scripts/match.mjs'), run = (...a) => { const r = spawnSync(process.execPath, [tool, ...a], { cwd: dir, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout, err: r.stderr }; };
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const has = spawnSync('ffmpeg', ['-version']).status === 0, w = 400, h = 300, d = Buffer.alloc(w * h * 3, 255);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.hypot(x - 180, y - 150) < 100) { d[(y * w + x) * 3] = 219; d[(y * w + x) * 3 + 1] = d[(y * w + x) * 3 + 2] = 50; }
fs.writeFileSync(path.join(dir, 'disc.ppm'), Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), d])); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
const ball = (x, r) => fs.writeFileSync(path.join(dir, 'scene.js'), `export const meta = { size: [640, 480], seconds: 1 };
export function build({ THREE, kit, scene }) { const g = new THREE.Group(); g.name = 'ball'; g.add(kit.piece(kit.sd.sphere(${x}, 1, 0, ${r}), [-2, -1, -2, 2, 3, 2], 0xdb3f28, { lumps: 0, dents: 0, detail: 24, floor: null })); scene.add(g); return { update() {} }; }\n`);
const score = (o) => Number(o.match(/agree (\d+)%/)[1]);

test('a picture is measured, and clay is scored against it where it belongs', { skip: !has && 'no ffmpeg here' }, () => {
  const plan = run('plan', 'disc.ppm'); assert.ok(plan.ok, plan.err); const { window, plain, subject } = JSON.parse(fs.readFileSync(path.join(dir, 'plan.json'))); assert.ok(plain); assert.ok(Math.abs(subject.width - 2) < 0.03); assert.ok(Math.abs(window[0] + 1.8) < 0.03, 'x = 0 is the middle of the subject');
  ball(0, 1); const good = run('check', 'scene.js', '--only', 'ball'); assert.ok(good.ok, good.err); assert.ok(score(good.out) >= 97, good.out);
  ball(0.5, 0.7); const off = run('check', 'scene.js'); assert.ok(score(off.out) < 60, off.out); assert.match(off.out, /clay is missing at x -/);
  assert.match(run('check', 'scene.js', '--only', 'cat').err, /nothing in the scene is called cat.*ball/); assert.ok(run('check', 'scene.js', '--zoom', '0,0.5,1,1.5').ok);
  assert.ok(run('turn', 'scene.js').ok); assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.match')), [], 'and cleans up after itself');
});
