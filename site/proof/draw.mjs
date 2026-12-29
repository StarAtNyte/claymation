// The gold line under the README's laurel, which keeps itself up to date: npm and the tests. Each comes for light and for
// dark pages, and the lettering is the laurel's own.
//   node site/proof/draw.mjs out [facts.json]     without facts the pictures only say "On npm" and "Tests"
import fs from 'node:fs';
import path from 'node:path';

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')), here = import.meta.dirname, LETTERS = read(path.join(here, 'letters.json'));
const LOOK = {
  light: { ink: '#2a2013', gold: ['#8a5a10', '#c98f2b', '#9a6714'] },
  dark: { ink: '#f8ecd0', gold: ['#c58a2c', '#f7dc93', '#d9a03a'] },
};
const n1 = (v) => +v.toFixed(1);

// A line of capitals: its outline as one path, and how wide it is. `size` is the size of the type, capitals are 0.7 of it.
function words(say, size, track = 0.12) {
  let x = 0, d = ''; const k = size / 1000;
  for (const ch of say) { const [w, p] = LETTERS[ch] ?? LETTERS[' ']; if (p) d += `<path transform="translate(${n1(x)})" d="${p}"/>`; x += w + track * 1000; }
  const wide = (x - track * 1000) * k;
  return { wide, at: (px, py, fill) => `<g fill="${fill}" transform="translate(${n1(px)} ${n1(py)}) scale(${+k.toFixed(4)} ${-+k.toFixed(4)})">${d}</g>` };
}
const gold = (c) => `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c.gold[0]}"/><stop offset=".5" stop-color="${c.gold[1]}"/><stop offset="1" stop-color="${c.gold[2]}"/></linearGradient>`;
const svg = (w, h, title, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n1(w)} ${n1(h)}" width="${n1(w)}" height="${n1(h)}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>\n`;

// One small fact: a gold mark and a few letters.
const MARKS = {
  yes: '<path d="M1 7.5 5.5 12 14 2.5" fill="none" stroke="url(#g)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  no: '<path d="M2 2 13 13M13 2 2 13" fill="none" stroke="#d1442f" stroke-width="2.2" stroke-linecap="round"/>',
  gem: '<path d="M7.5 .5 14 7.5 7.5 14.5 1 7.5Z" fill="url(#g)"/>',
};
function fact(c, say, mark, title) {
  const w = words(say, 15, 0.11);
  return svg(w.wide + 24, 24, title, `<defs>${gold(c)}</defs><g transform="translate(1 4.5)">${MARKS[mark]}</g>${w.at(23, 17.3, c.ink)}`);
}

export function proof(out, facts) {
  const f = facts && fs.existsSync(facts) ? read(facts) : { npm: null, tests: null };
  fs.mkdirSync(out, { recursive: true });
  for (const [mode, c] of Object.entries(LOOK)) {
    const pictures = {
      npm: fact(c, f.npm ? `NPM ${f.npm}` : 'ON NPM', 'gem', f.npm ? `Version ${f.npm} on npm` : 'On npm'),
      tests: f.tests === null ? fact(c, 'TESTS', 'gem', 'Tests') : fact(c, f.tests ? 'TESTS PASSING' : 'TESTS FAILING', f.tests ? 'yes' : 'no', f.tests ? 'Tests are passing' : 'Tests are failing'),
    };
    for (const [name, text] of Object.entries(pictures)) fs.writeFileSync(path.join(out, `${name}-${mode}.svg`), text);
  }
  return f;
}
if (import.meta.main ?? process.argv[1]?.endsWith('draw.mjs')) proof(path.resolve(process.argv[2] || 'out/proof'), process.argv[3]);
