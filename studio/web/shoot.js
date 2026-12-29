// Inside the frame: builds the scene it is given, and sends back pictures of it or the model. See lab.js.
import * as THREE from 'three';
import { createStage } from '../../lib/claystage.js';
import { framed } from './measure.mjs';
import { performer, solo } from '../actions.js';

const tell = (m, move = []) => parent.postMessage({ clay: true, ...m }, '*', move), blob = (text) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
// Where in the scene it went wrong, as a line that the model can find.
const said = (e, own) => { const at = own && String(e?.stack ?? '').split(own)[1]?.match(/^:(\d+)/); return `${e?.name ?? 'Error'}: ${e?.message ?? e}${at ? ` (line ${at[1]} of scene.js)` : ''}`; };
let turn = null; const hear = (what) => new Promise((ok) => { turn = (d) => { if (d.do === what) { turn = null; ok(d); } }; });
addEventListener('message', (e) => { if (e.source === parent && e.data) turn?.(e.data); });

async function stand(mod, { w, h, ss = 1, clear = false }) {
  const canvas = document.createElement('canvas'), renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true }), lens = mod.meta?.lens !== false;
  ss = Math.max(1, Math.min(ss, Math.floor(Math.min(renderer.capabilities.maxTextureSize, 8192) / Math.max(w, h)))); renderer.setPixelRatio(1); renderer.setSize(w * ss, h * ss, false);
  const overrides = lens && (clear || ss > 1) ? { lens: { ...(clear && { clear: true, vignette: 0 }), ...(ss > 1 && { samples: 0 }) } } : {};
  const stage = await createStage(mod, { renderer, width: w, height: h, headless: true, overrides });
  if (clear) { renderer.setClearColor(0, 0); stage.scene.background = null; for (const o of [...stage.set.root.children.filter((c) => c.isMesh), ...[stage.live?.bleeds ?? []].flat()]) o.visible = false; }
  const small = Object.assign(document.createElement('canvas'), { width: w, height: h }), pen = small.getContext('2d'); pen.imageSmoothingQuality = 'high';
  return { stage, renderer, async picture(t) { stage.shoot(t); if (ss === 1) return createImageBitmap(canvas); pen.clearRect(0, 0, w, h); pen.drawImage(canvas, 0, 0, w, h); return createImageBitmap(small); }, done() { renderer.dispose(); renderer.forceContextLoss(); } };
}

const asked = hear('job'); tell({ kind: 'waiting' }); const { code, job } = await asked, url = blob(code), helper = new URL('/studio/actions.js', location.href).href; let own = url;
try {
  const mod = await import(url); if (typeof mod.build !== 'function') throw new Error('scene.js has to export meta and build()');
  const acts = Object.keys(mod.meta?.actions ?? {}), one = async (act, detail) => (act || detail ? import(blob(solo(url, helper, act ?? '', detail ?? 1))) : mod);
  if (job.act && !acts.includes(job.act)) throw new Error(`there is no animation called ${job.act}. There is: ${acts.join(', ') || 'none'}`);
  if (job.kind === 'frames') {
    const [W, H] = job.view ? [job.view.w, job.view.h] : mod.meta?.size ?? [1280, 720], w = 2 * Math.round((job.width ?? W) / 2), h = 2 * Math.round(H * w / W / 2);
    const set = await stand(job.view ? framed(mod, job.view) : await one(job.act), { w, h, ss: job.ss, clear: job.clear }), { fps, seconds } = set.stage.meta;
    const times = job.times ?? Array.from({ length: Math.max(1, Math.round(seconds * fps)) }, (_, i) => i / fps);
    for (const [i, t] of times.entries()) { const picture = await set.picture(t), go = hear('next'); tell({ kind: 'frame', picture, i, of: times.length, fps, w, h }, [picture]); await go; }
    set.done(); tell({ kind: 'done', result: { fps, w, h, frames: times.length, actions: acts } });
  }
  if (job.kind === 'glb') {
    const { toGLB } = await import('../../lib/clayexport.js'), out = [];
    for (const act of ['', ...acts]) { const set = await stand(await one(act, job.light ? 0.5 : undefined), { w: 64, h: 48 }); out.push([act || 'main', await toGLB(set.stage.scene, { stage: set.stage, name: 'clay' })]); set.done(); tell({ kind: 'going' }); }
    tell({ kind: 'done', result: out }, out.map(([, b]) => b));
  }
} catch (e) { tell({ kind: 'broken', text: said(e, own) }); }
