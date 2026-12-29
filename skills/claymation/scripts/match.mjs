#!/usr/bin/env node
// Measure a picture and check clay against it, so that shapes come out right by numbers and not by eye.
//
//   node match.mjs plan picture.jpg [--box 0.1,0.05,0.9,0.95] [--height 2] [--tilt 0]
//       Lays a grid over the picture in scene units and writes plan.png and plan.json. y = 0 is the bottom of the subject,
//       x = 0 its middle, and the subject is --height units tall. Read where things are from it and model at those numbers.
//       The subject is found by itself on a plain background. In a photo, give --box: left, top, right, bottom of the
//       subject as parts of the picture. --tilt is how many degrees the picture looks down on it.
//   node match.mjs check scene.js [--at 0] [--only cat,ball] [--zoom -0.5,1.2,0.5,2]
//       Renders the clay from the front on the same grid and writes match.png: the picture, the clay, and the picture
//       with the clay's outline over it. Says how well the outlines agree and where they don't. --only names the groups
//       that are the subject. --zoom looks closer at one part of both, in scene units: x0,y0,x1,y1.
//   node match.mjs turn scene.js [--at 0] [--only cat]
//       Front, three-quarter, side and back in one picture, turn.png: what looks right from the front is often flat.
//
// Needs ffmpeg on PATH, to read pictures.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { check, plan, turn } from './measure.mjs';

const [what, file, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const die = (m) => { console.error(m); process.exit(1); };
const numbers = (k, n) => { const v = opt(k); if (v === undefined) return null; const a = v.split(',').map(Number); if (a.length !== n || a.some((x) => !Number.isFinite(x))) die(`--${k} takes ${n} numbers with commas between them`); return a; };
if (!['plan', 'check', 'turn'].includes(what) || !file) die('node match.mjs plan picture.jpg | check scene.js | turn scene.js   (the top of this file says more)');
if (!fs.existsSync(file)) die(`There is no ${file} here.`);
const at = Number(opt('at', 0)) || 0, only = opt('only', '');

// ---- pictures as plain RGBA
const ff = (args, input) => { const r = spawnSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 1 << 29 }); if (r.error) die('ffmpeg is needed to read pictures, and it is not on PATH.'); if (r.status) die(String(r.stderr).trim().slice(-400)); return r.stdout; };
function load(f, longest) {
  // Through a PNG, whose header says the size after any turn that a phone photo asks for.
  const png = ff(['-i', f, '-frames:v', '1', ...(longest ? ['-vf', `scale=w='min(${longest},iw)':h='min(${longest},ih)':force_original_aspect_ratio=decrease`] : []), '-pix_fmt', 'rgba', '-f', 'image2pipe', '-c:v', 'png', '-']);
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20); return { w, h, d: ff(['-f', 'png_pipe', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], png) };
}
const save = (im, f) => ff(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${im.w}x${im.h}`, '-i', '-', '-frames:v', '1', f], im.d);

// ---- the clay, seen from where the picture was
const dir = path.dirname(path.resolve(file)), made = [];
process.on('exit', () => { for (const f of made) fs.rmSync(f, { recursive: true, force: true }); });
let shots = 0;
function shoot(view) {
  const { views = null, clear = false } = view, base = path.join(dir, `.match-${process.pid}-${shots++}`), wrap = `${base}.mjs`; made.push(wrap, `${base}.png`, `${base}-frames`);
  fs.writeFileSync(wrap, `import * as own from ${JSON.stringify(pathToFileURL(path.resolve(file)).href)};
import { framed } from ${JSON.stringify(new URL('./measure.mjs', import.meta.url).href)};
export const { meta, build } = framed(own, ${JSON.stringify({ ...view, at, only })});\n`);
  const args = [path.join(import.meta.dirname, 'render.mjs'), wrap, ...(views ? ['--frames', '--workers', '1'] : ['--still', '0']), ...(clear ? ['--clear'] : []), '--nolens', '--grain', '0', '--ss', '1', '--fast', '--out', base];
  return new Promise((ok) => { const p = spawn(process.execPath, args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; p.stderr.on('data', (d) => { e += d; }); p.on('close', (code) => (code ? die(e.match(/Error: .*/)?.[0] ?? e.slice(-600)) : ok(views ? fs.readdirSync(`${base}-frames`).filter((f) => f.endsWith('.png')).sort().map((f) => load(path.join(`${base}-frames`, f))) : load(`${base}.png`)))); });
}

const show = (name, { sheet, text }) => { save(sheet, name); console.log(`${name}: ${text}`); };
try {
  if (what === 'plan') {
    const p = plan(load(file, 1400), { box: numbers('box', 4), height: Number(opt('height', 2)) || 2, tilt: Number(opt('tilt', 0)) || 0 });
    fs.writeFileSync('plan.json', JSON.stringify({ picture: path.resolve(file), ...p.info }, null, 2)); show('plan.png', p);
  }
  if (what === 'check') {
    const info = fs.existsSync('plan.json') ? JSON.parse(fs.readFileSync('plan.json', 'utf8')) : die('Make the plan first: node match.mjs plan picture.jpg');
    show('match.png', await check(info, (longest) => load(info.picture, longest), shoot, numbers('zoom', 4)));
  }
  if (what === 'turn') show('turn.png', await turn(shoot));
} catch (e) { die(e.message); }
