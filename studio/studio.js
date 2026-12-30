// The desk beside the drawing table: what you ask for, who makes it, and the clay that comes back.
const $ = (s) => document.querySelector(s), make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const kept = (k) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
// The hosted page has no server: the same requests are answered in the browser (web/backend.js).
const house = 'house' in document.documentElement.dataset;       // a copy that lends its own key (web/host.mjs)
const hosted = 'hosted' in document.documentElement.dataset ? await import('./web/backend.js') : null;
const api = hosted?.api ?? (async (where, data) => { const r = await fetch(`/api/${where}`, data && { method: 'POST', headers: { 'content-type': 'application/json', 'x-studio': '1' }, body: JSON.stringify(data) }).catch(() => { throw new Error('The studio has stopped. Start it again with npm run studio.'); }), v = await r.json(); if (!r.ok) throw new Error(v.error); return v; });
const listen = hosted?.listen ?? ((id, hear) => { const s = new EventSource(`/api/works/${id}/events`); s.onmessage = ({ data }) => hear(JSON.parse(data)); return s; });
const fileOf = (w, f) => (hosted ? w.urls[f] : `/work/${w.id}/${f}`);
const keepIn = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let live = '', logs = kept('logs') !== '0', skew = 0, piece = null, events = null, pics = [], makers = [], shown = '', frame = null, withDrawing = false;

// ---- the canvas: the drawing table, or the clay that was made
let act = '';                                         // the animation that is playing: '' is the scene's own loop
let on = 'draw', paper = 'draw';                     // the tab in view, and the last one you can draw on
// Among the films a film is what you are likely to want, unless you chose for yourself.
let leant = false;
function lean(on) { const k = $('#kind'); if (on && !piece && k.value === 'loop') { k.value = 'short'; leant = true; } else if (!on && leant) { if (!piece) k.value = 'loop'; leant = false; } else return; if (!piece) talk(); }
function tab(name) {
  on = name; if (name === 'draw' || name === 'sketch') paper = name; $('#films').hidden = name !== 'films'; if (name === 'films') showFilms(); lean(name === 'films'); if (name !== 'films') for (const v of document.querySelectorAll('#films video')) v.pause(); $('#clay').hidden = name !== 'clay'; $('#sketch-tab').hidden = name !== 'sketch'; $('#table').inert = name !== 'draw';
  for (const [id, n] of [['#tabSketch', 'sketch'], ['#tabDraw', 'draw'], ['#tabClay', 'clay'], ['#tabFilms', 'films']]) $(id).setAttribute('aria-selected', String(n === name));
  if (name === 'draw') window.draw?.stage.play(); else window.draw?.stage.pause();
}
$('#tabSketch').onclick = () => { tab('sketch'); offer(); }; $('#tabDraw').onclick = () => { tab('draw'); offer(); }; $('#tabClay').onclick = () => tab('clay'); $('#tabFilms').onclick = () => tab('films');
const wait = (text) => { $('#wait').hidden = !text; if (text) $('#waitSay').textContent = text; };
// A new version is built out of sight and takes the old one's place once it stands. One that does not build is left out.
function play(w) {
  const key = `${w.id}/${w.scene}`; if (!w.scene || key === shown) return; shown = key; $('#frame .next')?.remove();
  const next = make('iframe', { className: 'next', title: 'The clay scene', src: hosted ? '/studio/view.html' : `/studio/view.html?scene=${encodeURIComponent(`/work/${w.id}/scene.js?v=${w.scene}`)}` }); next.code = w.code; next.setAttribute('sandbox', 'allow-scripts'); $('#frame').append(next); next.dataset.key = key;
}
const strike = () => { $('#frame').replaceChildren(); frame = null; shown = ''; $('#tools').hidden = $('#tip').hidden = true; act = ''; pop(''); };
const nameTools = (on) => { $('#pause').textContent = on ? 'Hold still' : 'Move again'; };
addEventListener('message', ({ source, data }) => {
  const from = [...$('#frame').children].find((f) => f.contentWindow === source); if (!from || !data?.clay) return;
  if (data.kind === 'waiting' && from.code) from.contentWindow.postMessage({ do: 'scene', code: from.code }, '*');
  if (data.kind === 'ready') { for (const f of [...$('#frame').children]) if (f !== from) f.remove(); from.classList.remove('next'); frame = from; wait(''); nameTools(true); $('#tools').hidden = false; offerActs(data.actions ?? []); $('#tip').hidden = Boolean(data.film || kept('played')); $('#reset').textContent = data.film ? 'From the start' : 'Put it back'; for (const b of [$('#move'), ...document.querySelectorAll('[data-zoom]')]) b.hidden = Boolean(data.film); }
  if (data.kind === 'broken' && from !== frame) { from.remove(); if (!frame && !piece?.busy) wait('This version did not come out. Tell it what you see.'); }
  if (data.kind === 'touched') { keepIn('played', '1'); $('#tip').hidden = true; }
  if (data.kind === 'playing') nameTools(data.going);
  if (data.kind === 'acting') { act = data.name; for (const b of $('#acts').children) b.setAttribute('aria-pressed', String(b.dataset.act === act)); $('#saveTitle').textContent = act ? `Download “${title(act)}”` : 'Download'; }
});
$('#pause').onclick = () => frame?.contentWindow.postMessage({ do: 'pause' }, '*'); $('#reset').onclick = () => frame?.contentWindow.postMessage({ do: 'reset' }, '*');
for (const b of document.querySelectorAll('[data-zoom]')) b.onclick = () => frame?.contentWindow.postMessage({ do: 'zoom', by: Number(b.dataset.zoom) }, '*');
// ---- animations: play one, or ask for another
const title = (s) => (s[0].toUpperCase() + s.slice(1)).replace(/([a-z])([A-Z])|[-_]/g, (m, a, b) => (a ? `${a} ${b.toLowerCase()}` : ' '));
const pop = (id) => { if (piece) Object.assign($('#code-file'), { href: fileOf(piece, 'scene.js') ?? '', download: 'scene.js' }); for (const [b, p] of [['#move', '#moves'], ['#save', '#saves']]) { const show = p === id && $(p).hidden; $(p).hidden = !show; $(b).setAttribute('aria-expanded', String(show)); } };
$('#move').onclick = () => pop('#moves'); $('#save').onclick = () => pop('#saves');
addEventListener('keydown', (e) => { if (e.key === 'Escape') pop(''); });
const MOVES = { Wave: 'waves hello', Jump: 'crouches, jumps and lands with a squash', Dance: 'dances on the spot', Walk: 'walks on the spot', Spin: 'spins round once', Sleep: 'falls asleep and breathes slowly' };
function offerActs(names) {
  const chip = (name) => { const b = make('button', { type: 'button', textContent: name ? title(name) : 'Main loop', onclick: () => frame?.contentWindow.postMessage({ do: 'act', name }, '*') }); b.dataset.act = name; b.setAttribute('aria-pressed', String(name === act)); return b; };
  if (!names.includes(act)) act = ''; $('#acts').replaceChildren(...['', ...names].map(chip)); if (act) frame.contentWindow.postMessage({ do: 'act', name: act }, '*');
  $('#add-acts').replaceChildren(...Object.entries(MOVES).filter(([n]) => !names.includes(n.toLowerCase())).map(([n, how]) => make('button', { type: 'button', textContent: n, onclick: () => { if (piece?.busy) return; $('#prompt').value = `Add an animation called ${n.toLowerCase()}: it ${how}.`; pop(''); $('#prompt').focus(); } })));
}
for (const b of document.querySelectorAll('[data-as]')) b.onclick = async () => {
  if (!piece || b.ariaDisabled === 'true') return; const say = b.querySelector('span'), was = say.textContent; b.ariaDisabled = 'true'; say.textContent = 'Making it'; $('#problem').textContent = '';
  try { const { url, name } = await api(`works/${piece.id}/export`, { as: b.dataset.as, act }); make('a', { href: url, download: name }).click(); } catch (e) { $('#problem').textContent = e.message; }
  b.ariaDisabled = null; say.textContent = was;
};

// ---- films that are there to watch: one made in this studio, and those that come with claymation
const FILMS = [
  ['/studio/films/strawberry', 'The last strawberry', 'A snail wants the last strawberry, but a small bird has seen it too. In the end they share it.', 'short'],
  ['/showcase/media/pad-hop', 'Pad Hop', 'A frog crosses an endless pond by hopping onto drifting lily pads.'],
  ['/showcase/media/race', 'Snail against turtle', 'A snail racing a turtle across a garden path, 5 second loop.'],
  ['/showcase/media/lily-pond', 'Lily pond', 'A frog hopping between lily pads on a little clay pond, stop-motion, seamless loop.'],
  ['/showcase/media/balloon-hill', 'Balloon island', 'A hot-air balloon bobbing beside a little floating clay island with a cottage and a tree, birds and clouds drifting by. Loops.'],
  ['/showcase/media/breakfast', 'Breakfast', 'A clay breakfast on a wooden table: fried egg on toast, strawberries, a mug of coffee with steam, jam and daisies.'],
  ['/showcase/media/balloons', 'Balloon festival', 'A hot air balloon festival over hills, wide 16:9 loop.'],
  ['/showcase/media/ramen', 'Ramen', 'A bowl of ramen with steam, chopsticks lifting noodles, 3 second loop.'],
];
function showFilms() {
  if ($('#reel').children.length) return;
  $('#reel').append(...FILMS.map(([file, name, words, kind = 'loop'], i) => {
    const film = make('video', { src: `${file}.mp4`, poster: `${file}.jpg`, controls: true, loop: true, muted: true, playsInline: true, preload: 'none', ariaLabel: name }); film.onplay = () => { for (const v of document.querySelectorAll('#films video')) if (v !== film) v.pause(); };
    return make('article', {}, film, make('h3', { textContent: name }), make('p', { textContent: `“${words}”` }), make('p', { className: 'by', textContent: i ? 'From claymation, by fournarin' : 'Made in this studio, 15 seconds' }),
      make('button', { type: 'button', className: 'add', textContent: 'Make one like this', onclick: () => { if (piece?.busy) return; if (piece) $('#fresh').click(); $('#prompt').value = words; $('#kind').value = kind; leant = false; $('#prompt').focus(); } }));
  }));
}

// ---- the talk: what was asked and what happened, or the shelf of earlier pieces
const maker = (id) => makers.find((m) => m.id === id), modelName = (t) => maker(t.harness)?.models.find((m) => m.id === t.model)?.name ?? t.model;
const took = (ms) => (ms < 90000 ? `${Math.round(ms / 1000)} seconds` : `${Math.round(ms / 60000)} minutes`);
const LONG = { short: 1, long: 1 };
function talk() {
  const box = $('#talk'), low = box.scrollHeight - box.scrollTop - box.clientHeight < 60; box.replaceChildren(); $('#title').textContent = piece ? (piece.turns.at(-1)?.kind in LONG ? 'Your film' : 'Your piece') : 'Clay studio'; $('#fresh').hidden = !piece;
  $('#prompt').placeholder = piece ? 'Make it ginger, and give it a hat' : $('#kind').value in LONG ? 'A snail wants the last strawberry, but a bird has seen it too' : 'A fat orange cat asleep on a stack of books';
  for (const t of piece?.turns ?? []) {
    box.append(make('p', { className: 'asked', textContent: t.prompt || 'Make what is in the picture.' }));
    if (t.images?.length) box.append(make('p', {}, ...t.images.map((f) => make('img', { src: fileOf(piece, f), alt: 'The picture you gave' }))));
    const steps = t.log.filter((l) => l.kind === 'step'), says = t.log.filter((l) => l.kind === 'say'), doing = t.state === 'paused' ? 'Paused' : live || steps.at(-1)?.text || `Handing it to ${maker(t.harness)?.name ?? t.harness}`;
    if (t.state === 'working' || t.state === 'paused') {
      if (says.length) box.append(make('p', { textContent: says.at(-1).text }));
      box.append(make('p', { className: 'step now' }, make('span', { className: 'doing', textContent: doing }), ' ', make('span', { className: 'clock' })));
    }
    else {
      if (t.state === 'done' && says.length) box.append(make('p', { textContent: says.at(-1).text }));
      if (t.state === 'failed') box.append(make('p', { className: 'wrong', textContent: t.error })); if (t.state === 'stopped') box.append(make('p', { textContent: 'Stopped.' }));
      box.append(make('p', { className: 'by', textContent: `${[maker(t.harness)?.name ?? t.harness, modelName(t)].filter(Boolean).join(' ')}${t.took ? `, ${took(t.took)}` : ''}${t.tokens ? `, ${t.cost ? `about $${t.cost.toFixed(2)}` : `${Math.round((t.tokens.fresh + t.tokens.cached + t.tokens.out) / 1000)}k tokens`}` : ''}` }));
    }
    box.append(...logOf(t));
  }
  tick(); if (low) box.scrollTop = box.scrollHeight; if (!piece) shelf(); button();
}
async function shelf() {
  const list = await api('works').catch(() => []); if (piece) return; const box = $('#talk');
  if (!list.length) return box.replaceChildren(make('p', { textContent: `Say what you want, or add a picture of it: your cat, your car, a drawing. ${house ? 'Claude' : hosted ? 'Claude or OpenAI' : 'Claude or Codex'} sculpts it, and it lands on the canvas for you to play with.${house ? ' What you make stays in this browser.' : hosted ? ' It uses your own API key, and what you make stays in this browser.' : ''}` }));
  box.replaceChildren(make('ul', { className: 'shelfs' }, ...list.map((w) => make('li', {}, make('button', { type: 'button', onclick: () => open(w) }, w.title, make('small', { textContent: w.busy ? 'Being made now' : new Date(w.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) }))))));
}
// The same step over and over is one line, and a path is its last part: the whole of it is in the tooltip.
const folded = (log) => log.reduce((out, l) => { const last = out.at(-1); if (l.kind === 'step' && last?.kind === 'step' && last.text === l.text && last.detail === l.detail) last.times++; else out.push({ ...l, times: 1 }); return out; }, []);
const short = (s) => s.replace(/(?:\/[\w.@-]+)+\/([\w.@-]+)/g, '$1');
// Every line of what it did, with the command or the file, for whoever wants to see.
function logOf(t) {
  if (!t.log.length) return [];
  const peep = make('button', { type: 'button', className: 'peep', textContent: logs ? 'Hide the log' : `Show the log (${t.log.length})`, onclick: () => { logs = !logs; keepIn('logs', logs ? '1' : '0'); talk(); } }); peep.setAttribute('aria-expanded', String(logs));
  return logs ? [peep, make('ol', { className: 'log' }, ...folded(t.log).map((l) => { const li = make('li', { className: `log-${l.kind}` }, l.at ? make('time', { textContent: clock(l.at - t.at) }) : '', l.times > 1 ? `${l.text}, ${l.times} times` : l.text); if (l.detail) li.append(make(l.kind === 'think' ? 'p' : 'code', { textContent: l.kind === 'think' ? l.detail : short(l.detail), title: l.kind === 'think' ? '' : l.detail })); return li; }))] : [peep];
}
const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function tick() { const t = piece?.turns.at(-1), e = $('#talk .clock'); if (e && t) e.textContent = clock((t.took ?? 0) + (piece.busy ? Date.now() + skew - (t.since ?? t.at) : 0)); }
setInterval(tick, 1000);
const button = () => { const busy = Boolean(piece?.busy), paused = !busy && piece?.turns.at(-1)?.state === 'paused'; $('#make').hidden = busy || paused; $('#run').hidden = !(busy || paused); $('#hold').textContent = paused ? 'Continue' : 'Pause'; $('#make').textContent = piece ? 'Change it' : 'Make it in clay'; };
async function order(what) {
  const id = piece?.id; if (!id || $('#hold').disabled) return; $('#hold').disabled = $('#stop').disabled = true; $('#problem').textContent = '';
  try { const w = await api(`works/${id}/${what}`, {}); if (piece?.id === id && !(w.busy && what !== 'continue')) open(w); } catch (e) { $('#problem').textContent = e.message; } $('#hold').disabled = $('#stop').disabled = false;
}
$('#hold').onclick = () => order(piece?.busy ? 'pause' : 'continue'); $('#stop').onclick = () => order('stop');
function open(w) {
  events?.close(); if (piece?.id !== w.id) { strike(); $('#kind').value = w.turns.at(-1)?.kind ?? 'loop'; } piece = w; live = ''; skew = (w.now ?? Date.now()) - Date.now(); $('#tabClay').disabled = false; tab('clay'); if (!frame) wait(w.scene ? 'Setting it up' : w.busy ? 'Rolling the clay' : 'Nothing was made here yet'); play(w); talk(); location.hash === '' || window.history.replaceState(null, '', location.pathname);
  if (w.busy) follow(w);
}
let heard = 0;
function follow(w) {
  events?.close(); heard = Date.now(); events = listen(w.id, (m) => {
    heard = Date.now(); if (m.kind === 'ping') return;
    if (m.kind === 'now' || m.kind === 'over') piece = m.work; else if (m.kind === 'scene') Object.assign(piece, m, { kind: undefined }); else if (m.kind === 'live') { live = m.text; const at = $('#talk .doing'); if (at) { at.textContent = live; return; } } else { live = ''; piece.turns.at(-1).log.push(m); }
    if (m.kind === 'over') { events.close(); showBudget(); if (!frame && !$('#frame .next')) wait(piece.scene ? 'This version did not come out. Tell it what you see.' : 'Nothing was made this time'); } play(piece); talk();
  });
}
// The studio says something every few seconds. When it goes quiet the line is dead, and the page asks how things stand
// and listens anew: without this it would say Thinking for ever, long after the clay was done.
const QUIET = window.clayQuiet?.page ?? 25000;
if (!hosted) setInterval(async () => {
  if (!piece?.busy || Date.now() - heard < QUIET) return; heard = Date.now(); const { id } = piece;
  try { const w = await api(`works/${id}`); if (piece?.id !== id) return; piece = w; skew = (w.now ?? Date.now()) - Date.now(); live = ''; if (w.busy) follow(w); else events?.close(); play(w); }
  catch (e) { live = e.message; } talk();
}, Math.min(5000, QUIET));
$('#fresh').onclick = () => { events?.close(); piece = null; strike(); $('#tabClay').disabled = true; tab(paper); offer(); talk(); $('#prompt').focus(); };

// ---- pictures: chosen, dropped or pasted. Made small first, as an agent sees no more in a big one.
async function take(files) {
  $('#problem').textContent = '';
  for (const f of files) { if (!f.type.startsWith('image/')) continue; if (pics.length >= 3) { $('#problem').textContent = 'Three pictures at most.'; break; }
    try { const bmp = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), c = make('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); pics.push(c.toDataURL('image/jpeg', 0.9)); }
    catch { $('#problem').textContent = `${f.name || 'That picture'} could not be opened. Try a JPEG or PNG.`; } }
  showPics();
}
function showPics() { $('#pics').hidden = !pics.length; $('#pics').replaceChildren(...pics.map((p, i) => { const b = make('button', { type: 'button', onclick: () => { pics.splice(i, 1); showPics(); } }, make('img', { src: p, alt: '' })); b.setAttribute('aria-label', `Take away picture ${i + 1}`); return b; })); }
$('#add').onclick = () => $('#file').click(); $('#file').onchange = (e) => { take([...e.target.files]); e.target.value = ''; };
addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); take(f); } });
addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.documentElement.classList.add('dropping'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.documentElement.classList.remove('dropping'); });
addEventListener('drop', (e) => { document.documentElement.classList.remove('dropping'); if (e.dataTransfer.files.length) { e.preventDefault(); take([...e.dataTransfer.files]); } });
// The drawing on the table, as a picture: the clay with the crayon over it.
function drawing() { if (paper === 'sketch') return window.sketch.picture(); const { stage } = window.draw, set = $('#set'), c = make('canvas', { width: set.width, height: set.height }), g = c.getContext('2d'); stage.redraw(); g.drawImage(set, 0, 0); g.drawImage($('#ink'), 0, 0, c.width, c.height); const out = make('canvas', { width: Math.round(c.width * 0.6), height: Math.round(c.height * 0.52) }); out.getContext('2d').drawImage(c, 0, 0, c.width, c.height * 0.87, 0, 0, out.width, out.height); return out.toDataURL('image/jpeg', 0.9); }
const drawn = () => (paper === 'sketch' ? Boolean(window.sketch?.marks) : Boolean(window.draw && (window.draw.beings.length || window.draw.sheet.length)));
const useDrawing = (on) => { withDrawing = on; $('#mine').setAttribute('aria-pressed', String(on)); $('#mine').textContent = on ? 'Using my drawing' : 'Use my drawing'; };
function offer() { const d = drawn(); $('#mine').hidden = !d; if (!d && withDrawing) useDrawing(false); }
// Something just sketched is there to be made, so it goes along unless you say not.
addEventListener('sketched', () => { if (paper === 'sketch') { offer(); useDrawing(drawn()); } });
$('#mine').onclick = () => useDrawing(!withDrawing); setInterval(() => { offer(); if (on !== 'draw') window.draw?.stage.pause(); }, 500);

// ---- who makes it
function models() { const id = $('#harness').value, list = maker(id)?.models ?? []; $('#model').replaceChildren(new Option('Default', ''), ...list.map((m) => new Option(m.name, m.id))); $('#model').value = house ? '' : kept(`model-${id}`); if ($('#model').selectedIndex < 0) $('#model').value = ''; }
$('#harness').onchange = () => { keepIn('harness', $('#harness').value); models(); hosted?.showKey(); showBudget(); }; $('#model').onchange = () => keepIn(`model-${$('#harness').value}`, $('#model').value);
hosted?.keys($, { changed: async () => { makers = await api('harnesses'); models(); }, who: () => $('#harness').value });
if (kept('care')) $('#care').value = kept('care'); $('#care').onchange = () => keepIn('care', $('#care').value);
$('#kind').onchange = () => { leant = false; if (!piece) talk(); };
$('#prompt').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!$('#make').hidden) $('#ask').requestSubmit(); } };
// With a key of your own on this computer: what today has come to.
const showBudget = async () => { const b = $('#harness').value === 'claude' ? await api('budget').catch(() => null) : null; $('#budget').hidden = !b; if (b) $('#budget').textContent = `${hosted ? 'Everyone here' : 'Your API key'}: $${b.spent.toFixed(2)} of $${b.day.toFixed(2)} used today`; };
let asking = false;
$('#ask').onsubmit = async (e) => {
  e.preventDefault(); if (asking || piece?.busy) return; asking = true; $('#problem').textContent = '';
  try {
    { const w = await api('make', { id: piece?.id, prompt: $('#prompt').value, harness: $('#harness').value, model: $('#model').value, care: $('#care').value, kind: $('#kind').value, images: pics, ...(withDrawing && drawn() && { drawing: drawing() }) }); $('#prompt').value = ''; pics = []; showPics(); useDrawing(false); open(w); }
  } catch (err) { $('#problem').textContent = err.message; } asking = false;
};
tab('draw'); offer(); useDrawing(false);
makers = await api('harnesses').catch((e) => { $('#problem').textContent = e.message; return []; });
$('#harness').replaceChildren(...makers.map((m) => Object.assign(new Option(m.installed ? m.name : `${m.name} (not installed)`, m.id), { disabled: !m.installed })));
$('#harness').value = makers.find((m) => m.installed && m.id === kept('harness'))?.id ?? makers.find((m) => m.installed)?.id ?? ''; models(); hosted?.showKey(); showBudget();
if (makers.length && !makers.some((m) => m.installed)) { $('#problem').textContent = 'Install Claude Code or Codex to make things here. Drawing works without them.'; $('#make').disabled = true; }
const busy = (await api('works').catch(() => [])).find((w) => w.busy); if (busy) open(busy); else talk();
window.studio = { get piece() { return piece; }, get frame() { return frame; } };
