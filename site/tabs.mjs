// Run by site/build.mjs on the finished pages: a link that leaves this site opens in a new tab, so nobody loses their
// drawing or their place. Links between our own pages stay in the same one. Nobody has to remember it when writing a page.
import fs from 'node:fs';
import path from 'node:path';

export const newTab = (html, own = 'https://fournarin.github.io/claymation/') => html.replace(/<a\b[^>]*?\bhref="https?:\/\/[^>]*>/g, (a) => {
  if (a.includes(`href="${own}`) || /\starget=/.test(a)) return a;
  return a.replace(/>$/, ' target="_blank" rel="noopener">');
});

export function tabs(out) {
  for (const f of fs.readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith('.html'))) {
    const page = path.join(out, f), html = fs.readFileSync(page, 'utf8'), done = newTab(html);
    if (done !== html) fs.writeFileSync(page, done);
  }
}
