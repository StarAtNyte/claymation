// Builds the page of things other people made, and the row of them on the front page, from pieces.mjs. Written next to this
// file and committed, like the films page; tests/made.test.mjs fails when it is out of date. The published site is built once
// more with the likes in (VOTES is the file votes.mjs writes), so the order there follows them.
// After changing pieces.mjs or this file:  npm run made
import fs from 'node:fs';
import path from 'node:path';
import { PIECES, ROW, SHARED } from './pieces.mjs';
import { site, repo, esc, page } from '../showcase/shell.mjs';

const here = import.meta.dirname;
const out = path.resolve(process.argv[2] || here);
const send = `${repo}/issues/new?template=made.yml`;

// Without a picture the title is the picture.
const tile = (href, colour, text) => `<h2><a class="media tile ${colour}" href="${href}">${esc(text)}</a></h2>`;
const votes = process.env.VOTES && fs.existsSync(process.env.VOTES) ? JSON.parse(fs.readFileSync(process.env.VOTES, 'utf8')) : {};
const likesOf = (p) => votes[p.id]?.likes ?? 0;
const pieces = PIECES.toSorted((a, b) => !!b.pin - !!a.pin || likesOf(b) - likesOf(a));      // pinned ones first, and even ones stay in the order of pieces.mjs
const src = (f) => f.startsWith('https://') ? f : `media/${f}`;
const face = ({ picture: p }) => {
  if (p.bag) return `<span class="bag" role="img" aria-label="${esc(p.alt)}">${p.bag.map((f) => `<img src="${f}" alt="" loading="lazy">`).join('')}</span>`;
  if (!p.clip) return `<img src="${src(p.still)}" alt="${esc(p.alt)}" loading="lazy"${p.from ? ` style="object-position: ${p.from}"` : ''}>`;
  return `<video muted loop playsinline preload="none" poster="${src(p.still)}" data-src="${src(p.clip)}" aria-label="${esc(p.alt)}"></video>`;
};

// Nothing to point an <img> at: made/alive.js plays the scene, or shows the post, on top of the title.
const onair = ({ live, embed, title }) => `<div class="onair"${Object.entries(live ?? { embed: esc(embed.url), wide: embed.wide, crop: embed.crop }).filter(([k]) => k !== 'alt').map(([k, v]) => ` data-${k}="${v}"`).join('')}${embed ? ` style="aspect-ratio: ${embed.aspect}"` : ''} role="img" aria-label="${esc((live ?? embed).alt)}">${esc(title)}</div>`;

const card = (s) => `
  <article class="card" id="${s.id}">
    ${s.picture ? `<a class="media" href="${s.see}" style="aspect-ratio: ${s.picture.aspect}" tabindex="-1">${face(s)}</a>
    <h2><a href="${s.see}">${esc(s.title)}</a></h2>` : s.live || s.embed ? `<a class="media" href="${s.see}" tabindex="-1">${onair(s)}</a>
    <h2><a href="${s.see}">${esc(s.title)}</a></h2>` : tile(s.see, s.colour, s.title)}
    <p class="by">by <a href="${s.who}">${esc(s.by)}</a>${s.pin ? `, ${esc(s.pin)} <span class="pin">Pinned</span>` : ''}</p>
    <p class="how">${esc(s.what)}${s.post ? ' <i>We have the post, not the code.</i>' : ''}</p>${s.ask ? `
    <p class="how">Made from one sentence: “${esc(s.ask)}”</p>` : ''}
    <div class="actions">${votes[s.id] ? `
      <a class="give" href="${votes[s.id].url}" target="_blank" rel="noopener" data-comment="${votes[s.id].comment}" aria-label="Like ${esc(s.title)} on GitHub">👍 Like <b>${likesOf(s) || ''}</b></a>` : ''}
      <a href="${s.see}">${s.seeLabel}</a>${s.code ? `<a href="${s.code}">The code</a>` : ''}${s.ask ? `
      <button type="button" data-copy="${esc(s.ask)}">Copy the sentence</button>` : ''}
    </div>
  </article>`;

const css = `
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(330px, 100%), 1fr)); align-items: start; columns: auto; } .grid .card { margin: 0 0 20px; }   /* row by row, so the most liked come first to the eye too */
.pinned { display: flex; flex-wrap: wrap; align-items: center; gap: 0 14px; min-height: 56px; margin: 0 0 32px; padding: 6px 18px; border-radius: 6px; background: var(--ink); color: #fbf5ea; font-weight: 700; text-decoration: none; } .pinned:hover { text-decoration: underline; } .pin { display: inline-block; padding: 0 .6em; border-radius: 99px; background: #f0c453; color: #2b2422; font-size: 13px; line-height: 1.7; font-weight: 800; }
.lead b { color: var(--ink); font-weight: 700; }
.card h2:has(.tile) { margin: 0 0 14px; }
.card h2 .tile, .card h2 .tile:hover { display: flex; align-items: flex-end; min-height: 250px; padding: 22px 24px; font-stretch: 62.5%; font-weight: 900; font-size: clamp(50px, 5.4vw, 76px); line-height: .88; letter-spacing: -.01em; text-wrap: balance; text-decoration: none; }
.sea { background: #a9d3dc; } .butter { background: #f0c453; } .night { background: #2f3350; color: #ffd48a; } .lilac { background: #c9bce6; } .leaf { background: #9fc37a; } .you { background: #d8452e; color: #fff6ea; }
.media:has(.onair) { text-decoration: none; }
.onair { position: relative; display: flex; align-items: flex-end; overflow: hidden; aspect-ratio: 16/9; padding: 18px 20px; border-radius: inherit; background: #f0c453; color: var(--ink); font-stretch: 62.5%; font-weight: 900; font-size: clamp(40px, 4.4vw, 60px); line-height: .88; }
.onair iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0; pointer-events: none; transition: opacity .6s; } .onair.alive iframe { opacity: 1; }
.media .bag { display: grid; grid-template: repeat(2, 1fr) / repeat(4, 1fr); gap: 2%; width: 100%; height: 100%; padding: 3% 4%; box-sizing: border-box; background: radial-gradient(circle at 50% 45%, #a8703c, #56321f 60%, #2f1b14); } .media .bag img { width: 100%; height: 100%; min-height: 0; object-fit: contain; }
.media { transition: transform .25s; } a.media:hover { transform: rotate(-.6deg) scale(1.01); }
.card h2 { font-size: 22px; line-height: 1.25; } .by { margin: 2px 0 0; font-weight: 700; } .by a { text-decoration-thickness: 2px; text-decoration-color: #2b242244; } .by a:hover { text-decoration-color: currentColor; }
.actions .give { min-height: 34px; margin: 5px 0; padding: 0 14px; border-radius: 99px; background: #fffaf0; box-shadow: inset 0 0 0 2px #2b2422; text-decoration: none; font-variant-numeric: tabular-nums; } .actions .give:hover { background: #f0c453; } .give b { margin-left: .4em; } .give b:empty { display: none; }
@media (prefers-reduced-motion: reduce) { .media { transition: none; } a.media:hover { transform: none; } }
`;

// Back from GitHub after a like, the button asks for its new number. Until somebody presses one, the page asks GitHub nothing.
const JS = `<script>
let pressed;
document.addEventListener('click', (e) => { pressed = e.target.closest('.give') || pressed; });
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !pressed) return;
  const a = pressed; pressed = null;
  try { const r = await fetch('https://api.github.com/repos/${repo.slice(19)}/issues/comments/' + a.dataset.comment, { cache: 'no-store' }); if (r.ok) a.querySelector('b').textContent = Math.max(0, (await r.json()).reactions['+1'] - 1) || ''; } catch {}
});
</script>`;

// The row on the front page: the ones picked by hand (ROW in pieces.mjs), then a card for the rest.
const front = ROW.map((id) => PIECES.find((p) => p.id === id)), rest = pieces.filter((p) => !front.includes(p));
const names = new Intl.ListFormat('en').format(rest.length > 3 ? [...rest.slice(0, 2).map((p) => p.by), 'others'] : rest.map((p) => p.by));
const show = (s) => {
  const p = s.picture; if (!p) return onair(s);
  if (p.clip) return `<video src="${p.clip.startsWith('https://') ? '' : 'made/media/'}${p.clip}" poster="${p.still.startsWith('https://') ? '' : 'made/media/'}${p.still}" muted loop playsinline preload="none" aria-label="${esc(p.alt)}"></video>`;      // draw.js plays it while it is on screen
  return `<img src="${p.still.startsWith('https://') ? '' : 'made/media/'}${p.still}" alt="${esc(p.alt)}" loading="lazy"${p.from ? ` style="object-position: ${p.from}"` : ''}>`;
};
const row = front.map((p) => `      <li><a href="${p.see}">${show(p)}<p>${esc(p.front ?? p.title)}<small>by ${esc(p.by)}${p.ask ? ', from that one sentence' : ''}${p.post ? ', seen in a post' : ''}${likesOf(p) ? ` · 👍 ${likesOf(p)}` : ''}</small></p></a></li>\n`
).join('') + `      <li><a href="made/"><span class="more">See them all</span><p>And ${rest.length} more<small>by ${esc(names)}</small></p></a></li>\n`;
const home = path.join(out, '../index.html');
if (fs.existsSync(home)) fs.writeFileSync(home, fs.readFileSync(home, 'utf8').replace(/(<section id="made">[^]*?<ul class="films">\n)[^]*?(    <\/ul>)/, (_, a, b) => a + row + b));

fs.mkdirSync(out, { recursive: true });
if (out !== here) fs.cpSync(path.join(here, 'media'), path.join(out, 'media'), { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), page({
  title: 'Made by you: things people made with claymation',
  desc: 'Films, games, stickers and web pages that people made in clay with claymation, each with its maker and a link to the original.',
  image: `${site}gallery/social-preview.jpg`, url: `${site}made/`, here: 'made', css,
  footer: `Each piece belongs to the person who made it, and most pictures here come straight from their own pages. <a href="${repo}/blob/main/site/made/CREDITS.md">The few copies</a> keep their makers' licences. Made something with claymation? We love showing it off, so it may turn up here with your name and a link back. Rather not, or want something changed? <a href="${repo}/issues/new">Tell us</a> and we'll take it down or put it right.`,
  body: `
  <header>
    <h1>Made by you</h1>
    <p class="lead">Clay that other people made with claymation. Take an idea, read the code, then make one of your own.${pieces.some((p) => votes[p.id]) ? ' <b>Like a piece and it moves up.</b> Likes are kept on GitHub: press the 👍 there.' : ''}</p>
  </header>${SHARED.map((s) => `
  <a class="pinned" href="${s.see}"><span class="pin">Pinned</span><span>${esc(s.by)} ${esc(s.what)}</span><span aria-hidden="true">→</span></a>`).join('')}
  <div class="grid">${pieces.map(card).join('')}
  <article class="card" id="yours">
    ${tile(send, 'you', 'Yours goes here')}
    <p class="how">A film, a page, a game, a still, half of something. A link is enough, and you say whether we may show a picture.</p>
    <div class="actions"><a href="${send}">Send it</a><a href="${repo}/discussions/32">Only a drawing? Post it here</a></div>
  </article>
  </div>
  <script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.162.0/build/three.module.min.js", "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.162.0/examples/jsm/" } }</script>
  <script type="module" src="alive.js"></script>${pieces.some((p) => votes[p.id]) ? JS : ''}`,
}));
console.log(`made: ${PIECES.length} pieces in ${path.relative(process.cwd(), out) || out}`);
