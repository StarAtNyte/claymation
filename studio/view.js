// Plays one scene and lets you play with it: tap a thing and it hops, pick it up and let it fall, drag the paper to
// look around. It runs in a frame of its own and only talks to the studio in messages.
import * as THREE from 'three';
import { mountStage } from '../stage/stage.js';
import { performer } from './actions.js';

const canvas = document.querySelector('#clay'), tell = (m) => parent.postMessage({ clay: true, ...m }, '*');
const { min, max } = Math; let src = new URLSearchParams(location.search).get('scene');
addEventListener('error', (e) => tell({ kind: 'broken', text: e.message })); addEventListener('unhandledrejection', (e) => tell({ kind: 'broken', text: e.reason?.message ?? String(e.reason) }));

// On the hosted page a scene is kept in the browser and not on a server, so the page hands it over as text.
if (!src) src = await new Promise((ok) => { addEventListener('message', function take(e) { if (e.source !== parent || e.data?.do !== 'scene') return; removeEventListener('message', take); ok(URL.createObjectURL(new Blob([e.data.code], { type: 'text/javascript' }))); }); tell({ kind: 'waiting' }); });
// A film has a camera of its own, so there the hand stays off it and off the things.
const mod = await import(src), film = Boolean(mod.meta?.film), stage = await mountStage({ scene: mod, canvas, keys: false, params: new URLSearchParams(film ? '' : 'orbit') });
const { scene, camera, set, live } = stage, controls = stage.controls ?? { target: new THREE.Vector3(), update() {} }, home = { p: camera.position.clone(), t: controls.target.clone() };
// Some air round the piece, as the buttons lie over the edges of the canvas.
if (film) canvas.style.cursor = 'default'; else { camera.zoom = 0.84; camera.updateProjectionMatrix(); }
controls.enablePan = false; controls.minDistance = home.p.distanceTo(home.t) * 0.35; controls.maxDistance = home.p.distanceTo(home.t) * 1.6;

// What stays put: the paper, the lights, whatever is called ground or set-..., and anything as big as the set.
const box = new THREE.Box3(), size = new THREE.Vector3(), wide = 2 * home.p.distanceTo(home.t) * Math.tan(camera.fov * Math.PI / 360) * max(1, camera.aspect);
const things = new Map();
const fixed = (o) => o.isLight || Object.values(set).includes(o) || /^(ground|floor|set\b|wall|sky|backdrop)/i.test(o.name) || (box.setFromObject(o).isEmpty() || max(...box.getSize(size).toArray()) > wide * 0.8);
if (!film) for (const o of scene.children) if (!fixed(o)) things.set(o, { x: 0, y: 0, z: 0, v: 0, spin: 0, act: null, was: null });

// The scene poses its things first, then what your hand did to them is added on top, and taken off again before the
// next pose, so its own animation never notices.
const HOP = [[0.72, 0], [0.86, 0], [1.22, 0.24], [1.12, 0.42], [1.02, 0.46], [1.1, 0.3], [1.16, 0.1], [0.7, 0], [1.14, 0], [0.94, 0], [1.02, 0]];
const LAND = [[0.74, 0], [1.13, 0], [0.94, 0], [1.02, 0]];
let held = null; const tall = wide / 3.4;
const acts = performer(live, scene, mod.meta?.actions); let act = '', since = 0, last = -1;
live.update = (t, frame, clock) => {
  for (const [o, s] of things) if (s.was) { o.position.copy(s.was.p); o.scale.copy(s.was.s); o.rotation.y = s.was.r; }
  if (act && frame !== last) since++; last = frame; acts.pose(act, act ? since / clock.fps : t, frame, clock);
  for (const [o, s] of things) {
    s.was = { p: o.position.clone(), s: o.scale.clone(), r: o.rotation.y };
    if (held?.o !== o && s.y > 0) { s.v += 0.035 * tall; s.y = max(0, s.y - s.v); if (!s.y) { s.v = 0; s.act = { poses: LAND, i: 0 }; tell({ kind: 'thud' }); } }
    let k = held?.o === o ? 1.06 : 1, up = 0; if (s.act) { const p = s.act.poses[s.act.i++]; if (p) { k = p[0]; up = p[1] * tall; if (s.act.poses === HOP) s.spin += s.act.turn / HOP.length; } else s.act = null; }
    if (!s.x && !s.y && !s.z && !s.spin && k === 1 && !up) continue;
    const foot = k === 1 ? 0 : box.setFromObject(o).min.y - o.position.y;                    // squash onto the table, wherever its middle is
    o.scale.set(s.was.s.x / Math.sqrt(k), s.was.s.y * k, s.was.s.z / Math.sqrt(k)); o.rotation.y += s.spin;
    o.position.x += s.x; o.position.z += s.z; o.position.y += s.y + up + (k === 1 ? 0 : foot * (1 - k));
  }
};

const ray = new THREE.Raycaster(), at = new THREE.Vector2(), plane = new THREE.Plane(), hit = new THREE.Vector3();
const aim = (e) => { const r = canvas.getBoundingClientRect(); at.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(at, camera); };
// Only what the ray could meet at all: going through every triangle of a set is what made the hand feel slow.
const span = new THREE.Box3(), near = () => scene.children.filter((o) => !o.isLight && o.visible && (!things.has(o) || ray.ray.intersectsBox(span.setFromObject(o))));
let peeked = 0;
const touch = (e) => { aim(e); for (const h of ray.intersectObjects(near(), true)) { let o = h.object; if (!o.visible) continue; while (o.parent !== scene) o = o.parent; if (o === set.backdrop && h.object === set.backdrop) return null; return things.has(o) ? { o, point: h.point } : null; } return null; };
canvas.addEventListener('pointerdown', (e) => {
  if (film || e.button || held) return; const h = touch(e); if (!h) return;
  e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); controls.enabled = false; const s = things.get(h.o);
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), h.point);
  held = { o: h.o, id: e.pointerId, from: h.point.clone(), x: s.x, y: s.y, z: s.z, far: 0, px: e.clientX, py: e.clientY }; s.v = 0; canvas.classList.add('held'); stage.play(); tell({ kind: 'touched' });
}, { capture: true });
canvas.addEventListener('pointermove', (e) => {
  if (!held) { if (!film && e.pointerType === 'mouse' && !e.buttons && e.timeStamp - peeked > 90) { peeked = e.timeStamp; canvas.classList.toggle('over', Boolean(touch(e))); } return; }
  if (e.pointerId !== held.id) return; held.far = max(held.far, Math.hypot(e.clientX - held.px, e.clientY - held.py)); if (held.far < 6) return;
  aim(e); if (!ray.ray.intersectPlane(plane, hit)) return; const s = things.get(held.o), d = hit.sub(held.from), most = wide * 0.7;
  s.x = max(-most, min(most, held.x + d.x)); s.z = max(-most, min(most, held.z + d.z)); s.y = max(0, min(most, held.y + d.y));
});
const drop = (e) => {
  if (!held || e.pointerId !== held.id) return; const { o, far } = held, s = things.get(o); held = null; controls.enabled = true; canvas.classList.remove('held');
  if (far < 6) { s.act = { poses: HOP, i: 0, turn: things.size && Math.random() < 0.35 ? Math.PI * 2 : 0 }; tell({ kind: 'hop' }); }
};
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);

let going = true;
addEventListener('message', (e) => {
  if (e.source !== parent) return; const what = e.data?.do;
  if (what === 'pause') { going = !going; going ? stage.play() : stage.pause(); tell({ kind: 'playing', going }); }
  if (what === 'act') { for (const s of things.values()) if (s.was) { s.was = null; } acts.back(); act = acts.names.includes(e.data.name) ? e.data.name : ''; since = 0; stage.play(); going = true; tell({ kind: 'playing', going }); tell({ kind: 'acting', name: act }); }
  if (film && what === 'reset') { stage.shoot(0); stage.play(); going = true; tell({ kind: 'playing', going }); }
  if (film) return;
  if (what === 'zoom') { camera.zoom = min(3, max(0.35, camera.zoom * e.data.by)); camera.updateProjectionMatrix(); stage.redraw(); }
  if (what === 'reset') { camera.zoom = 0.84; camera.updateProjectionMatrix(); for (const s of things.values()) Object.assign(s, { x: 0, y: 0, z: 0, v: 0, spin: 0, act: null }); camera.position.copy(home.p); controls.target.copy(home.t); controls.update(); stage.play(); going = true; tell({ kind: 'playing', going }); }
});
window.view = { stage, things };                    // for the tests and the console
tell({ kind: 'ready', film, things: things.size, actions: acts.names });
