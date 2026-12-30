// An API key of your own for the studio on this computer, and how much it may spend in a day.
//   npm run studio:key             asks for the key, without showing it, and keeps it for this computer
//   npm run studio:key -- --day 5 --piece 2     dollars a day, and for one piece
//   npm run studio:key -- --forget              back to the account Claude Code is signed in to
// It is kept outside the project, in a file only you can read. Claude Code is told where that file is, so the key is in no
// command line and not in the surroundings of the scenes it runs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'claymation'), LIMITS = { day: 5, piece: 2 };
const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const cents = (n) => Math.round(n * 1e4) / 1e4, money = (n) => `$${n.toFixed(2)}`;

// What a talk with Claude has come to so far, for one that is stopped before it can say so itself. Dollars for a million
// tokens in and out, on the high side, as this is for keeping within a limit.
export const PRICES = { opus: [5, 25], sonnet: [3, 15], haiku: [1, 5], fable: [10, 50] };
// Kept in the cache for five minutes a token costs a quarter more, for an hour twice as much.
const stored = (u) => { const n = u?.cache_creation_input_tokens ?? 0, five = Math.min(n, u?.cache_creation?.ephemeral_5m_input_tokens ?? 0); return five * 1.25 + (n - five) * 2; };
export function count(was, e) {
  if (e.message?.model) was.model = e.message.model;
  const [i, o] = PRICES[Object.keys(PRICES).find((k) => was.model?.includes(k))] ?? PRICES.fable, u = e.type === 'message_start' ? e.message?.usage : e.usage;
  if (e.type === 'message_start') { was.paid = was.cost ?? 0; was.wrote = 0; was.put = (((u?.input_tokens ?? 0) + stored(u) + (u?.cache_read_input_tokens ?? 0) * 0.1) * i) / 1e6; }
  if (e.type === 'content_block_delta') was.wrote = (was.wrote ?? 0) + (e.delta?.estimated_tokens ?? (e.delta?.partial_json ?? e.delta?.text ?? e.delta?.thinking ?? '').length / 3);
  if (e.type === 'message_delta' && u?.output_tokens) was.wrote = u.output_tokens;
  if (was.put !== undefined) was.cost = was.paid + was.put + (Math.max(was.wrote ?? 0, e.type === 'message_delta' ? 0 : was.thought ?? 0) * o) / 1e6;
  if (e.type === 'message_delta' || e.type === 'message_start') was.thought = 0;
}

export function purse(dir = HOME, now = () => new Date()) {
  const at = (f) => path.join(dir, f), held = new Set(), today = () => day(now());
  const read = (f, other) => { let s; try { s = fs.readFileSync(at(f), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return other; throw e; } return JSON.parse(s); };      // a broken file stops the studio from spending, rather than starting the day again
  const write = (f, s) => { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const t = at(`.${f}.${process.pid}`); fs.writeFileSync(t, s, { mode: 0o600 }); fs.renameSync(t, at(f)); };
  const limits = () => ({ ...LIMITS, ...read('limits.json', {}) }), spent = () => read('spent.json', {})[today()] ?? 0;
  const add = (d, n) => { const all = read('spent.json', {}); all[d] = cents(Math.max(0, (all[d] ?? 0) + n)); write('spent.json', JSON.stringify(Object.fromEntries(Object.entries(all).sort().slice(-30)))); };
  return {
    file: at('key'), limits, spent,
    has: () => fs.existsSync(at('key')),
    keep(key) { if (!/^sk-ant-[\w-]{20,}$/.test(key)) throw new Error('That does not look like a Claude API key.'); write('key', key); },
    forget() { fs.rmSync(at('key'), { force: true }); },
    limit(more) { for (const n of Object.values(more)) if (!(n > 0)) throw new Error('A limit is a number of dollars above 0.'); write('limits.json', JSON.stringify({ ...limits(), ...more })); },
    // Counts the most a piece may cost before it starts, so that two at once cannot spend the same dollar and a studio that
    // is cut off has not spent in secret. done(cost) gives back what was not used.
    take(want) {
      const { day: a, piece } = limits(), left = a - spent();
      if (left < 0.05) throw new Error(held.size ? 'What is left for today is set aside for the piece being made. Wait for it to finish.' : `Today's limit of ${money(a)} is used up. It starts again tomorrow, or change it with: npm run studio:key -- --day 10`);
      const h = { most: cents(Math.min(want ?? piece, left)), d: today() }; held.add(h); add(h.d, h.most);
      return { most: h.most, key: at('key'), done(cost) { if (held.delete(h)) add(h.d, (cost ?? h.most) - h.most); } };
    },
    view() { return this.has() ? { spent: cents(Math.max(0, spent() - [...held].reduce((n, h) => n + (h.d === today() ? h.most : 0), 0))), ...limits() } : null; },
  };
}

// Reads one line without showing it.
const ask = (what) => new Promise((ok, no) => {
  const i = process.stdin; process.stdout.write(what); let s = ''; if (i.isTTY) i.setRawMode(true); i.setEncoding('utf8');
  const end = (f, v) => { if (i.isTTY) i.setRawMode(false); i.pause(); process.stdout.write('\n'); f(v); };
  i.on('end', () => end(ok, s.trim())); i.on('data', (d) => { for (const c of d) { if (c === '\r' || c === '\n') return end(ok, s.trim()); if (c === '\u0003') return end(no, new Error('Nothing was changed.')); s = c === '\u007f' ? s.slice(0, -1) : s + c; } });
});

if (import.meta.main ?? process.argv[1] === import.meta.filename) try {
  const p = purse(), args = process.argv.slice(2), more = {}; for (let i = 0; i < args.length; i++) { if (args[i] === '--forget') continue; if (!/^--(day|piece)$/.test(args[i])) throw new Error('Use it with nothing, or with --day 5, --piece 2 or --forget. Never put the key itself in the command.'); more[args[i].slice(2)] = Number(args[++i]); }
  if (Object.keys(more).length) p.limit(more);
  if (args.includes('--forget')) p.forget(); else if (!args.length) p.keep(await ask('Paste your Claude API key (it will not show): '));
  const { day, piece } = p.limits(); console.log(p.has() ? `The studio uses your key: at most ${money(day)} a day and ${money(piece)} for one piece. Today so far: ${money(p.spent())}.` : 'No key is kept. The studio uses the account Claude Code is signed in to.');
} catch (e) { console.error(e.message); process.exitCode = 1; }
