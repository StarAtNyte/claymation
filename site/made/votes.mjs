// The likes on the page of things people made. A like is a 👍 on GitHub: one issue in this repo holds one comment for each
// piece, and the Pages workflow makes both, so a new piece in pieces.mjs gets its comment by itself. Our own 👍 is there so the
// button is ready to press, and it is never counted. The workflow keeps the numbers in a file for build.mjs:
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/name node site/made/votes.mjs votes.json
import fs from 'node:fs';
import { PIECES } from './pieces.mjs';

const BOT = 'github-actions[bot]', ISSUE = '<!-- made: likes -->';
const mark = (id) => `<!-- made: ${id} -->`;

const intro = `${ISSUE}
Here is everything on [the page of things people made](https://fournarin.github.io/claymation/made/). Press 👍 under the ones you like. The pieces with the most come first on the page.

Made something yourself? [Show us](https://github.com/fournarin/claymation/issues/new?template=made.yml).`;

export const comment = (p) => {
  const { still, bag, alt } = p.picture ?? {}, at = (f) => f.startsWith('https://') ? f : `https://fournarin.github.io/claymation/made/media/${f}`;
  const show = (f, wide, says) => `<img src="${at(f)}" width="${wide}" alt="${says.replace(/"/g, '&quot;')}">`;
  const picture = bag ? bag.map((f, i) => show(f, 100, i ? '' : alt) + (i === 3 ? '<br>' : '')).join('') : still && show(still, 420, alt);
  return `${mark(p.id)}
**[${p.title}](${p.see})** by [${p.by}](${p.who})
${picture ? `\n${picture}\n` : ''}
${p.what}`;
};

// What people pressed, without our own.
export const count = (c) => Math.max(0, (c.reactions?.['+1'] ?? 0) - 1);

// `api(path, method, body)` answers with GitHub's JSON. Only what the bot wrote counts, since anybody can write in the issue.
export async function votes(api, pieces = PIECES) {
  const all = async (path) => {
    const rows = [];
    for (let page = 1; ; page++) { const got = await api(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`); rows.push(...got); if (got.length < 100) return rows; }
  };
  const ours = (x, start) => x.user?.login === BOT && (x.body || '').startsWith(start);
  const issue = (await all(`issues?state=all&sort=created&direction=asc&creator=${encodeURIComponent(BOT)}`)).find((i) => ours(i, ISSUE))
    ?? await api('issues', 'POST', { title: 'Like the things people made', body: intro });
  const there = (await all(`issues/${issue.number}/comments`)).filter((c) => ours(c, '<!-- made: '));
  // Taken off the page is taken off here too.
  for (const c of there) if (!pieces.some((p) => ours(c, mark(p.id)))) await api(`issues/comments/${c.id}`, 'DELETE');
  const out = {};
  for (const p of pieces) {
    let c = there.find((x) => ours(x, mark(p.id)));
    if (!c) c = await api(`issues/${issue.number}/comments`, 'POST', { body: comment(p) });
    else if (c.body.replace(/\r/g, '') !== comment(p)) await api(`issues/comments/${c.id}`, 'PATCH', { body: comment(p) });
    await api(`issues/comments/${c.id}/reactions`, 'POST', { content: '+1' });      // no second one if it is there already
    out[p.id] = { likes: count(c), url: c.html_url, comment: c.id };
  }
  return out;
}

if (process.argv[1] === import.meta.filename) {
  const { GH_TOKEN, GITHUB_REPOSITORY } = process.env;
  const api = async (path, method = 'GET', body) => {
    const r = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${path}`, { method, body: body && JSON.stringify(body), headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`);
    return r.status === 204 ? null : r.json();
  };
  const got = await votes(api);
  fs.writeFileSync(process.argv[2], JSON.stringify(got, null, 2));
  console.log(Object.entries(got).map(([id, v]) => `${id} ${v.likes}`).join(', '));
}
