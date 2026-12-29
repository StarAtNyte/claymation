// The sketch paper: real brushes, for showing an agent what you mean. It always is the same size inside, however big it
// is on the screen, so a line keeps its place and its width when the window changes.
const W = 1600, H = 1200, $ = (s) => document.querySelector(s);
const paper = $('#paper'), g = paper.getContext('2d', { willReadFrequently: true }), ring = $('#ring'), sizer = $('#size');
const COLOURS = ['#211d1b', '#ffffff', '#db3f28', '#ee8a1d', '#f4c531', '#3f9a3a', '#2f7fd0', '#7c4bb0', '#ef8fb0', '#8a5a38', '#e7c9a0', '#9a9a98'];
const kept = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let tool = 'brush', colour = kept('ink', COLOURS[0]), size = Number(kept('size', 14)), past = [], next = [], stroke = null, marks = 0;

const wipe = () => { g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); };
const shot = () => g.getImageData(0, 0, W, H);
const changed = () => { $('#back').disabled = !past.length; $('#forth').disabled = !next.length; $('#sketchHint').hidden = marks > 0; dispatchEvent(new Event('sketched')); };
const remember = () => { past.push({ was: shot(), marks }); if (past.length > 24) past.shift(); next = []; };
const step = (from, to) => { const s = from.pop(); if (!s) return; to.push({ was: shot(), marks }); g.putImageData(s.was, 0, 0); marks = s.marks; changed(); store(); };
// Kept over a reload, as a drawing takes longer to make than anything else on the page.
let later; const store = () => { clearTimeout(later); later = setTimeout(() => keep('sketch', marks ? paper.toDataURL('image/webp', 0.92) : ''), 600); };

function pick(what) { tool = what; for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === what)); paper.dataset.tool = what; }
function resize(n) { size = Math.max(2, Math.min(160, Math.round(n))); sizer.value = Math.round(Math.sqrt((size - 2) / 158) * 100); $('#sizeSay').textContent = size; keep('size', size); const k = paper.clientWidth / W; ring.style.width = ring.style.height = `${Math.max(4, size * k)}px`; }
function dip(c) { colour = c; keep('ink', c); $('#own').value = c; for (const b of document.querySelectorAll('#inks [data-ink]')) b.setAttribute('aria-checked', String(b.dataset.ink === c)); if (tool === 'eraser') pick('brush'); }

const at = (e) => { const r = paper.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H, w: size * (e.pointerType === 'pen' && e.pressure ? 0.35 + e.pressure * 1.1 : 1) }; };
const ink = () => { g.strokeStyle = g.fillStyle = tool === 'eraser' ? '#fff' : colour; g.lineCap = g.lineJoin = 'round'; };
// A curve through the middles of the points, so a fast hand still draws a round line.
function brush(p) {
  const s = stroke, a = s.last, m = { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2 }; ink(); g.lineWidth = p.w; g.beginPath(); g.moveTo(s.mid.x, s.mid.y); g.quadraticCurveTo(a.x, a.y, m.x, m.y); g.stroke(); s.mid = m; s.last = p;
}
function shape(p, even) {
  const { from, was } = stroke; g.putImageData(was, 0, 0); ink(); g.lineWidth = size; let dx = p.x - from.x, dy = p.y - from.y;
  if (even && tool !== 'line') { const d = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * d; dy = Math.sign(dy || 1) * d; } else if (even) { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * Math.PI / 12, d = Math.hypot(dx, dy); dx = Math.cos(a) * d; dy = Math.sin(a) * d; }
  g.beginPath(); if (tool === 'line') { g.moveTo(from.x, from.y); g.lineTo(from.x + dx, from.y + dy); } else if (tool === 'oval') g.ellipse(from.x + dx / 2, from.y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, 7); else g.rect(from.x, from.y, dx, dy); g.stroke();
}
// Fills up to a line, and a little into its soft edge so no pale rim is left.
function fill(p) {
  const im = shot(), d = im.data, X = Math.floor(p.x), Y = Math.floor(p.y), i0 = (Y * W + X) * 4, to = [1, 3, 5].map((k) => parseInt(colour.slice(k, k + 2), 16)), was = [d[i0], d[i0 + 1], d[i0 + 2]]; if (was.every((v, k) => Math.abs(v - to[k]) < 3)) return false;
  const like = (i) => Math.abs(d[i * 4] - was[0]) + Math.abs(d[i * 4 + 1] - was[1]) + Math.abs(d[i * 4 + 2] - was[2]) < 90, seen = new Uint8Array(W * H), go = [Y * W + X], rim = []; seen[go[0]] = 1;
  while (go.length) { const i = go.pop(), x = i % W; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !seen[j]) { seen[j] = 1; if (like(j)) go.push(j); else rim.push(j); } d[i * 4] = to[0]; d[i * 4 + 1] = to[1]; d[i * 4 + 2] = to[2]; }
  for (const i of rim) for (let k = 0; k < 3; k++) d[i * 4 + k] = (d[i * 4 + k] + to[k]) / 2; g.putImageData(im, 0, 0); return true;
}

paper.addEventListener('pointerdown', (e) => {
  if (e.button || stroke) return; e.preventDefault(); const p = at(e);
  if (tool === 'fill') { remember(); if (fill(p)) { marks++; store(); } else past.pop(); return changed(); }
  remember(); paper.setPointerCapture(e.pointerId); stroke = { id: e.pointerId, from: p, last: p, mid: p, was: past.at(-1).was };
  if (tool === 'brush' || tool === 'eraser') { ink(); g.beginPath(); g.arc(p.x, p.y, p.w / 2, 0, 7); g.fill(); }
});
paper.addEventListener('pointermove', (e) => {
  const r = paper.parentElement.getBoundingClientRect(); ring.style.translate = `${e.clientX - r.left}px ${e.clientY - r.top}px`; ring.hidden = e.pointerType === 'touch' || tool === 'fill';
  if (!stroke || e.pointerId !== stroke.id) return;
  if (tool === 'brush' || tool === 'eraser') for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) brush(at(c)); else shape(at(e), e.shiftKey);
});
const lift = (e) => { if (!stroke || e.pointerId !== stroke.id) return; if (tool === 'brush' || tool === 'eraser') { const { mid, last } = stroke; ink(); g.lineWidth = last.w; g.beginPath(); g.moveTo(mid.x, mid.y); g.lineTo(last.x, last.y); g.stroke(); } stroke = null; if (tool !== 'eraser') marks++; changed(); store(); };
paper.addEventListener('pointerup', lift); paper.addEventListener('pointercancel', lift); paper.addEventListener('pointerleave', () => { ring.hidden = true; });

$('#inks').prepend(...COLOURS.map((c) => { const b = document.createElement('button'); Object.assign(b, { type: 'button' }); b.dataset.ink = c; b.style.setProperty('--c', c); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', ['Black', 'White', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown', 'Skin', 'Grey'][COLOURS.indexOf(c)]); b.onclick = () => dip(c); return b; }));
$('#own').oninput = (e) => dip(e.target.value);
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => pick(b.dataset.tool);
sizer.oninput = () => resize(2 + (sizer.value / 100) ** 2 * 158);
$('#back').onclick = () => step(past, next); $('#forth').onclick = () => step(next, past); $('#wipe').onclick = () => { if (!marks) return; remember(); wipe(); marks = 0; changed(); store(); };
addEventListener('keydown', (e) => {
  if ($('#sketch-tab').hidden || /^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target !== sizer)) return; const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return e.shiftKey ? step(next, past) : step(past, next); } if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); return step(next, past); }
  if (e.ctrlKey || e.metaKey || e.altKey) return; if (k === '[') resize(size * 0.8 - 1); if (k === ']') resize(size * 1.25 + 1); const t = { b: 'brush', e: 'eraser', f: 'fill', l: 'line', o: 'oval', r: 'box' }[k]; if (t) pick(t);
});
paper.width = W; paper.height = H; wipe(); pick('brush'); dip(colour); resize(size); new ResizeObserver(() => resize(size)).observe(paper); changed();
const old = kept('sketch', ''); if (old) { const im = new Image(); im.onload = () => { if (marks) return; g.drawImage(im, 0, 0, W, H); marks = 1; changed(); }; im.src = old; }
window.sketch = { get marks() { return marks; }, get size() { return size; }, picture: () => paper.toDataURL('image/png'), pixel: (x, y) => [...g.getImageData(x, y, 1, 1).data] };
