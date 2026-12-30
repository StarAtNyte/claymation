// The page of things other people made: pictures stay with their makers unless they allow a copy, a piece taken
// down is gone everywhere, and the committed page matches what site/made/build.mjs makes from pieces.mjs.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PIECES, ROW } from '../site/made/pieces.mjs';
import { votes, count, comment } from '../site/made/votes.mjs';

const dir = path.resolve(import.meta.dirname, '../site/made');

test('every piece names its maker and links to the original', () => {
  assert.equal(new Set(PIECES.map((p) => p.id)).size, PIECES.length, 'each id is used once');
  for (const p of PIECES) {
    for (const k of ['title', 'what', 'by', 'seeLabel']) assert.ok(p[k], `${p.id}: ${k}`);
    for (const k of ['who', 'see', ...(p.code ? ['code'] : [])]) assert.match(p[k], /^https:\/\//, `${p.id}: ${k}`);
  }
});

test('a picture comes from its maker\'s own address, or is a copy they allow', () => {
  const allowed = new Set();
  for (const { id, picture: p } of PIECES) {
    if (!p) continue;
    assert.ok(p.alt && p.aspect, `${id}: alt and aspect`);
    for (const f of [p.still, p.clip, p.moving, ...(p.bag ?? [])].filter(Boolean)) {
      if (f.startsWith('https://')) continue;
      assert.match(p.yes || '', /^https:\/\//, `${id}: a copy needs the address of the maker's yes`);
      allowed.add(f); assert.ok(fs.existsSync(path.join(dir, 'media', f)), `${id}: ${f}`);
    }
  }
  assert.deepEqual(fs.readdirSync(path.join(dir, 'media')).filter((f) => !allowed.has(f)), [], 'no copy without a piece that allows it');
});

test('the front page and the README show only pieces that are on the list, so one that is taken down is gone everywhere', () => {
  const listed = new Set(PIECES.map((p) => p.see));
  const row = (file, from, to) => fs.readFileSync(path.join(dir, '../..', file), 'utf8').split(from)[1].split(to)[0];
  const front = [...row('site/index.html', '<section id="made">', '</section>').matchAll(/<li><a href="(https:[^"]+)"/g)];
  const readme = [...row('README.md', '## Look what people made', '\n## ').matchAll(/<a href="([^"]+)"><img/g)];
  assert.ok(front.length && readme.length);
  for (const [, href] of [...front, ...readme]) assert.ok(listed.has(href), href);
  const pictures = new Set(PIECES.map((p) => p.picture?.still).filter(Boolean).flatMap((f) => [f, `made/media/${f}`]));
  const peek = [...row('site/index.html', '<span class="peek"', '</span>').matchAll(/<img src="([^"]+)"/g)];
  assert.ok(peek.length);
  const cards = row('site/index.html', '<section id="made">', '</section>').split('<li>');
  for (const p of PIECES.filter((p) => p.post)) for (const c of cards.filter((c) => c.includes(p.see))) assert.match(c, /seen in a post/, `${p.id}: the page says when all we have seen is the post`);
  for (const [, src] of peek) assert.ok(pictures.has(src), src);
});

const build = (env = {}) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'made-')); fs.copyFileSync(path.join(dir, '../index.html'), path.join(tmp, 'index.html'));
  if (env.votes) fs.writeFileSync(path.join(tmp, 'votes.json'), JSON.stringify(env.votes));
  try {
    execFileSync(process.execPath, [path.join(dir, 'build.mjs'), path.join(tmp, 'made')], { env: { ...process.env, GITHUB_REPOSITORY: 'fournarin/claymation', VOTES: env.votes ? path.join(tmp, 'votes.json') : '' } });
    return { page: fs.readFileSync(path.join(tmp, 'made/index.html'), 'utf8'), home: fs.readFileSync(path.join(tmp, 'index.html'), 'utf8') };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};

test('the committed page and the row on the front page are up to date (npm run made rebuilds them)', () => {
  const { page, home } = build();
  assert.equal(page, fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
  assert.equal(home, fs.readFileSync(path.join(dir, '../index.html'), 'utf8'));
  assert.ok(!page.includes('class="give"'), 'no like button that leads nowhere');
});

test('the pieces with the most likes come first, and even ones keep the order of the list', () => {
  const last = PIECES.filter((p) => p.picture && !p.pin && !p.post).at(-1), given = Object.fromEntries(PIECES.map((p, i) => [p.id, { likes: p === last ? 5 : 0, url: `https://github.com/x#${i}`, comment: i }]));
  const { page, home } = build({ votes: given });
  assert.deepEqual([...page.matchAll(/<article class="card" id="([^"]+)"/g)].map((m) => m[1]), [...PIECES.filter((p) => p.pin), last, ...PIECES.filter((p) => p !== last && !p.pin)].map((p) => p.id).concat('yours'));
  assert.equal([...page.matchAll(/class="give"/g)].length, PIECES.length);
  const row = home.split('<section id="made">')[1], picked = [...row.matchAll(/<li><a href="(https:[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(picked, ROW.map((id) => PIECES.find((p) => p.id === id).see), 'likes leave the picked row alone');
});

test('a piece that plays live comes from one commit of its maker\'s repository, in a closed frame', () => {
  for (const p of PIECES.filter((p) => p.live)) {
    assert.match(p.live.from, new RegExp(`^https://cdn\\.jsdelivr\\.net/gh/${p.code.split('/')[3]}/[^/@]+@[0-9a-f]{40}/$`), p.id); assert.ok(p.live.alt);
    if (p.live.stage.startsWith('https:')) assert.match(p.live.stage, /^https:\/\/cdn\.jsdelivr\.net\/npm\/claymation@\d+\.\d+\.\d+\//, `${p.id}: one version of our own stage`);
  }
  for (const id of ROW) { const p = PIECES.find((p) => p.id === id); assert.ok(p.picture || p.live || p.embed, `${id} has something to show`); }
  for (const p of PIECES.filter((p) => p.embed)) { assert.match(p.embed.url, /^https:\/\/www\.linkedin\.com\/embed\//, p.id); assert.ok(p.embed.alt); }
  assert.match(fs.readFileSync(path.join(dir, 'alive.js'), 'utf8'), /sandbox = 'allow-scripts';/);
});

test('likes: one issue, one comment for each piece, and nobody else can add or count for one', async () => {
  const me = { login: 'github-actions[bot]' }, issues = [{ number: 1, user: { login: 'someone' }, body: '<!-- made: likes -->' }], comments = [], calls = [];
  const api = async (where, method = 'GET', body) => {
    if (method !== 'GET') calls.push(`${method} ${where}`);
    if (method === 'POST' && where === 'issues') { issues.push({ number: 2, user: me, ...body }); return issues.at(-1); }
    if (method === 'POST' && where.endsWith('/comments')) { comments.push({ id: comments.length + 1, user: me, html_url: 'https://github.com/c', reactions: { '+1': 0 }, ...body }); return comments.at(-1); }
    if (method === 'POST') return {};
    if (method === 'DELETE') { comments.splice(comments.findIndex((c) => where.endsWith(`/${c.id}`)), 1); return null; }
    if (method === 'PATCH') { Object.assign(comments.find((c) => where.endsWith(`/${c.id}`)), body); return {}; }
    return Number(new URLSearchParams(where.split('?')[1]).get('page')) > 1 ? [] : where.startsWith('issues?') ? issues : where.startsWith('issues/2/') ? comments : assert.fail(where);
  };
  assert.deepEqual(Object.values(await votes(api)).map((v) => v.likes), PIECES.map(() => 0));
  assert.equal(issues.length, 2); assert.equal(comments.length, PIECES.length);
  comments[0].reactions['+1'] = 4;                                                              // ours and three more
  comments.push({ id: 99, user: { login: 'someone' }, body: comment(PIECES[1]), reactions: { '+1': 500 } });
  comments.push({ id: 98, user: me, body: '<!-- made: gone -->', reactions: { '+1': 2 } }); calls.length = 0;
  const again = await votes(api);
  assert.equal(again[PIECES[0].id].likes, 3); assert.equal(again[PIECES[1].id].likes, 0); assert.equal(count({}), 0);
  assert.deepEqual(calls.filter((c) => !c.endsWith('/reactions')), ['DELETE issues/comments/98']);
});

test('the menu shows the star count when the site is published with one, and says just GitHub without', async () => {
  const { stars, short } = await import('../site/stars.mjs');
  assert.deepEqual([987, 1000, 1156, 9999, 12345].map(short), ['987', '1k', '1.1k', '9.9k', '12k']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-stars-')), page = path.join(dir, 'index.html');
  try {
    const html = fs.readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'); fs.writeFileSync(page, html);
    for (const none of ['', 'null', undefined]) { assert.equal(stars(dir, none), 0); assert.equal(fs.readFileSync(page, 'utf8'), html); }
    assert.equal(stars(dir, '1156'), 1); assert.equal(fs.readFileSync(page, 'utf8').split('aria-label="1.1k stars"').length, 3, 'in the menu and in the card');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the README pictures say what was looked up, and claim nothing when nothing was', async () => {
  const { facts } = await import('../site/proof/facts.mjs'), { proof } = await import('../site/proof/draw.mjs');
  const look = (conclusion) => facts(async () => ({ workflow_runs: [{ conclusion: 'cancelled' }, { conclusion }] }), async () => ({ version: '1.5.0' }));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-proof-')), file = path.join(dir, 'f.json'), said = (name) => ['light', 'dark'].map((mode) => fs.readFileSync(path.join(dir, `${name}-${mode}.svg`), 'utf8').match(/<title>(.*)<\/title>/)[1]);
  try {
    for (const [conclusion, tests] of [['success', 'Tests are passing'], ['failure', 'Tests are failing'], ['cancelled', 'Tests']]) {
      fs.writeFileSync(file, JSON.stringify(await look(conclusion))); proof(dir, file);
      assert.deepEqual([said('tests'), said('npm')], [[tests, tests], ['Version 1.5.0 on npm', 'Version 1.5.0 on npm']]);
    }
    proof(dir, path.join(dir, 'missing.json')); assert.deepEqual([said('tests')[0], said('npm')[0]], ['Tests', 'On npm']);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'npm-dark.svg'), 'utf8'), /NaN|undefined/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a link that leaves the site opens in a new tab, on every page, and ours stay in the same one', async () => {
  const { newTab } = await import('../site/tabs.mjs');
  assert.equal(newTab('<a class="x" href="https://github.com/a">a</a>'), '<a class="x" href="https://github.com/a" target="_blank" rel="noopener">a</a>');
  for (const same of ['<a href="made/">a</a>', '<a href="https://fournarin.github.io/claymation/made/">a</a>', '<a href="https://x.com" target="_blank" rel="noopener">a</a>']) assert.equal(newTab(same), same);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'clay-tabs-'));
  try {
    execFileSync(process.execPath, [path.join(dir, '../build.mjs'), out], { stdio: 'ignore' });
    let away = 0;
    for (const f of fs.readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith('.html'))) {
      for (const [a, href] of fs.readFileSync(path.join(out, f), 'utf8').matchAll(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>/g)) {
        const leaves = /^https?:/.test(href) && !href.startsWith('https://fournarin.github.io/claymation/');
        if (leaves) { away++; assert.match(a, /target="_blank"[^>]*rel="noopener"/, `${f}: ${a}`); }
      }
    }
    assert.ok(away > 50);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
