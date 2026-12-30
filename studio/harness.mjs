// Claude Code and Codex, each run through its own command line with the account you are already signed in to. This file
// knows how to start them, what they may do, and how to read what they say while they work.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { EFFORT, brief as words, spent, thinking, thought } from './brief.js';

const found = (bin) => (process.env.PATH ?? '').split(path.delimiter).some((d) => { try { fs.accessSync(path.join(d, bin), fs.constants.X_OK); return true; } catch { return false; } });
// Started from inside a Claude Code session, a new one would take itself for part of that session.
const SESSION = ['CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_EFFORT', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_CHILD_NOTES_DIR', 'CLAUDE_CODE_EXECPATH'];
export const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !SESSION.includes(k)));

// The models Codex offers this account are in a list it keeps itself.
export function codexModels(home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')) {
  try { return JSON.parse(fs.readFileSync(path.join(home, 'models_cache.json'), 'utf8')).models.filter((m) => m.visibility === 'list').map((m) => ({ id: m.slug, name: m.display_name || m.slug })); } catch { return []; }
}

const said = (text) => ({ kind: 'say', text });
// What a command or a file means to somebody watching clay being made, with the command itself as the detail for the log.
function doing({ command = '', file = '', about = '' }) {
  const step = (text) => ({ kind: 'step', text, detail: (command || file).slice(0, 1500) });
  if (/match\.mjs\S* plan/.test(command)) return step('Measuring the picture');
  if (/match\.mjs\S* check/.test(command)) return step('Comparing it with the picture');
  if (/match\.mjs\S* turn/.test(command)) return step('Turning it round');
  if (/render\.mjs/.test(command)) return step('Taking a still');
  if (/scene\.js$/.test(file)) return step('Shaping the clay');
  if (/plan\.png$/.test(file)) return step('Reading sizes off the grid');
  if (/(look|match|turn)[^/]*\.png$/i.test(file)) return step('Checking the still');
  if (/\.(png|jpe?g|webp|gif)$/i.test(file)) return step('Looking at the picture');
  if (/SKILL\.md|references\/|skills\/claymation/.test(file + command)) return step('Reading the clay guide');
  return step(about || (file ? `Opening ${path.basename(file)}` : command ? 'Running a command' : 'Working'));
}
// What a talk with Claude has come to so far, for one that is stopped before it can say so itself. Dollars for a million
// tokens in and out, on the high side, as this is for keeping within a limit.
const PRICES = { opus: [5, 25], sonnet: [3, 15], haiku: [1, 5], fable: [10, 50] };
function count(was, e) {
  if (e.message?.model) was.model = e.message.model;
  const [i, o] = PRICES[Object.keys(PRICES).find((k) => was.model?.includes(k))] ?? PRICES.fable, u = e.type === 'message_start' ? e.message?.usage : e.usage;
  if (e.type === 'message_start') { was.paid = was.cost ?? 0; was.wrote = 0; was.put = (((u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) * 2 + (u?.cache_read_input_tokens ?? 0) * 0.1) * i) / 1e6; }
  if (e.type === 'content_block_delta') was.wrote = (was.wrote ?? 0) + (e.delta?.partial_json ?? e.delta?.text ?? e.delta?.thinking ?? '').length / 3;
  if (e.type === 'message_delta' && u?.output_tokens) was.wrote = u.output_tokens;
  if (was.put !== undefined) was.cost = was.paid + was.put + (Math.max(was.wrote ?? 0, e.type === 'message_delta' ? 0 : was.thought ?? 0) * o) / 1e6;
  if (e.type === 'message_delta' || e.type === 'message_start') was.thought = 0;
}
const plain = (c) => (typeof c === 'string' ? c : (c ?? []).map((x) => x.text ?? '').join(' ')).trim();

// What a command answered: the end of it, where the numbers are.
const gave = (text) => (text.trim() && !/^\(Bash completed with no output\)$/.test(text.trim()) ? [{ kind: 'result', text: 'It answered', detail: text.trim().slice(-500) }] : []);
const linesOf = (s) => String(s ?? '').split('\n').length, lines = (s) => `${linesOf(s)} ${linesOf(s) === 1 ? 'line' : 'lines'}`;
function use({ id, name, input: i = {} }, was) {
  if (name === 'Bash') (was.runs ??= new Set()).add(id); const d = doing({ command: i.command, file: i.file_path, about: i.description });
  if (i.content !== undefined) d.detail += `, ${lines(i.content)}`; if (i.new_string !== undefined) d.detail += `, ${lines(i.old_string)} replaced with ${linesOf(i.new_string)}`; return d;
}

export const HARNESSES = {
  claude: {
    name: 'Claude', bin: 'claude',
    models: () => [{ id: 'opus', name: 'Opus' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'haiku', name: 'Haiku' }, { id: 'fable', name: 'Fable' }],
    // It may read, write files and run the clay renderer. Anything else that would need a yes is refused, as nobody is there to give it.
    args: ({ model, session, skill, render, care, purse }) => ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', 'acceptEdits', '--strict-mcp-config', '--settings', JSON.stringify({ showThinkingSummaries: true, ...(purse && { apiKeyHelper: `cat '${purse.key.replaceAll("'", "'\\''")}'` }) }), ...(purse ? ['--max-budget-usd', String(purse.most)] : []), '--tools', 'Read,Write,Edit,Glob,Grep,Bash', '--effort', EFFORT[care] ?? 'medium', '--add-dir', skill,
      '--allowedTools', `Read,Write,Edit,Glob,Grep,Bash(node ${render} *),Bash(node ${path.join(path.dirname(render), 'match.mjs')} *)`, ...(model ? ['--model', model] : []), ...(session ? ['--resume', session] : [])],
    read(e, was = {}) {
      // Thinking and writing a whole scene take the longest and are only reported when they are over. These are the parts as they come.
      if (e.type === 'stream_event') {
        count(was, e.event ?? {});
        const { type, content_block: b, delta } = e.event ?? {};
        if (type === 'content_block_start') { was.lines = 0; was.writes = b?.type === 'tool_use' && /^(Write|Edit)$/.test(b.name); if (b?.type === 'thinking') was.since = Date.now(); return b?.type === 'thinking' ? [thinking()] : was.writes ? [{ kind: 'live', text: 'Writing the scene' }] : []; }
        if (type === 'content_block_delta' && was.writes && delta?.partial_json) { const n = was.lines; was.lines += delta.partial_json.split('\\n').length - 1; return Math.floor(was.lines / 10) > Math.floor(n / 10) ? [{ kind: 'live', text: `Writing the scene, ${was.lines} lines` }] : []; }
        return [];
      }
      if (e.type === 'user') return (Array.isArray(e.message?.content) ? e.message.content : []).filter((c) => c.type === 'tool_result').flatMap((c) => (c.is_error ? [{ kind: 'trouble', text: plain(c.content).slice(0, 600) }] : was.runs?.has(c.tool_use_id) ? gave(plain(c.content)) : []));
      if (e.type === 'system' && e.subtype === 'init') return [{ kind: 'session', id: e.session_id }, ...(e.model ? [{ kind: 'note', text: `Started with ${e.model}` }] : [])];
      if (e.type === 'system' && e.subtype === 'thinking_tokens') { was.thought = e.estimated_tokens; return [thinking(e.estimated_tokens)]; }
      if (e.type === 'system' && e.subtype === 'status' && e.status === 'requesting') return [{ kind: 'live', text: 'Waiting for Claude to answer' }];
      if (e.type === 'system' && e.subtype === 'api_retry') return [{ kind: 'note', text: 'Claude could not be reached or is busy. Trying again.' }];
      if (e.type === 'assistant') return (e.message?.content ?? []).flatMap((c) => (c.type === 'text' && c.text.trim() ? [said(c.text.trim())] : c.type === 'thinking' ? thought(was.since ?? Date.now(), c.thinking) : c.type === 'tool_use' ? [use(c, was)] : []));
      if (e.type === 'result') return [e.subtype === 'error_max_budget_usd' ? { kind: 'error', cost: e.total_cost_usd, text: 'It reached the most you let one piece cost, or what was left for today. What it made so far is kept.' } : e.is_error ? { kind: 'error', cost: e.total_cost_usd, text: String(e.result || e.errors?.join(' ') || 'Claude stopped with an error.') } : { kind: 'end', cost: e.total_cost_usd }, ...(e.usage && !e.is_error ? [{ kind: 'note', text: `Finished: ${spent((e.usage.input_tokens ?? 0) + (e.usage.cache_read_input_tokens ?? 0) + (e.usage.cache_creation_input_tokens ?? 0), e.usage.output_tokens ?? 0)}` }] : [])];
      return [];
    },
  },
  codex: {
    name: 'Codex', bin: 'codex', models: () => codexModels(),
    // Its own sandbox lets it write in the piece's folder and nowhere else.
    args: ({ model, session, care, images = [] }) => ['exec', ...(session ? ['resume'] : []), '--json', '--skip-git-repo-check', '-c', 'sandbox_mode="workspace-write"', '-c', `model_reasoning_effort="${EFFORT[care] ?? 'medium'}"`, ...(model ? ['-m', model] : []), ...images.flatMap((f) => ['-i', f]), ...(session ? [session] : []), '-'],
    read(e, was = {}) {
      if (e.type === 'thread.started') return [{ kind: 'session', id: e.thread_id }];
      const i = e.item;
      if (e.type === 'item.completed' && i?.type === 'agent_message') return [said(i.text)];
      if (e.type === 'item.started' && i?.type === 'command_execution') return [doing({ command: i.command })];
      if (e.type === 'item.completed' && i?.type === 'command_execution' && i.exit_code) return [{ kind: 'trouble', text: (i.aggregated_output ?? '').trim().slice(-600) || `The command ended with ${i.exit_code}.` }];
      if (e.type === 'item.completed' && i?.type === 'command_execution') { was.since = Date.now(); return gave(i.aggregated_output ?? ''); }
      if (e.type === 'turn.started') { was.since = Date.now(); return [{ kind: 'live', text: 'Thinking' }]; }
      if (e.type === 'item.started' && i?.type === 'reasoning') { was.since = Date.now(); return [{ kind: 'live', text: 'Thinking' }]; }
      if (e.type === 'item.completed' && i?.type === 'reasoning') { const t = thought(was.since ?? Date.now(), i.text); was.since = Date.now(); return t; }
      if (e.type === 'item.completed' && i?.type === 'file_change') return [doing({ file: i.changes?.[0]?.path })];
      if (e.type === 'turn.completed') return [{ kind: 'end' }, ...(e.usage ? [{ kind: 'note', text: `Finished: ${spent(e.usage.input_tokens ?? 0, e.usage.output_tokens ?? 0)}` }] : [])];
      if (e.type === 'turn.failed' || e.type === 'error') return [{ kind: 'error', text: e.error?.message ?? e.message ?? 'Codex stopped with an error.' }];
      return [];
    },
  },
};

let known;
export const available = () => (known ??= Object.entries(HARNESSES).map(([id, h]) => ({ id, name: h.name, installed: found(h.bin), models: h.models() })));
export const version = (id) => spawnSync(HARNESSES[id].bin, ['--version'], { encoding: 'utf8', timeout: 8000 }).stdout?.trim();

// What the agent is asked, with the commands it has here.
export function brief({ skill, render, ...ask }) {
  const match = `node ${path.join(path.dirname(render), 'match.mjs')}`;
  return words({ ...ask, how: {
    where: 'in this folder', pictures: 'Open and look at each one first.', last: 'If the subject is small or has fine parts, crop nothing: use --zoom below.',
    plan: (f) => `${match} plan ${f}   writes plan.png: the picture on a numbered grid in scene units. In a photo it needs --box left,top,right,bottom for the subject.`, list: 'Open plan.png and write a list',
    check: `${match} check scene.js --at 0 --only <group names>   renders the clay on the same grid and writes match.png: picture, clay, and the clay's outline over the picture. Open it.`, zoom: '--zoom x0,y0,x1,y1',
    turn: `${match} turn scene.js --only <group names>   and open turn.png`, edit: 'Change files with your edit tool. Shell commands other than the ones given here are refused.',
    read: `Read ${path.join(skill, 'SKILL.md')} and references/shapes.md beside it first, both at once. They and this message have all you need: don't read the kit's or the scripts' source, unless a call fails and you can't tell why. Work only in the current folder.`,
    write: 'Write the scene to scene.js here', look: `node ${render} scene.js --still 1 --fast --out look\n  Then open look.png. No video and no other files: the studio makes those.`,
  } });
}

// Said when a paused turn goes on.
export const GO_ON = 'The user paused you and now wants you to go on. Look at what is in this folder, then finish what you were asked, by the same rules.\n';

// Runs one turn. on() hears { kind: 'session' | 'say' | 'step' | 'trouble' | 'live', ... }: live is what it is doing this
// moment and is not kept. Returns { stop, done }.
export function run(id, { cwd, text, ...options }, on) {
  const h = HARNESSES[id], child = spawn(h.bin, h.args(options), { cwd, env: options.purse ? { ...cleanEnv(), ANTHROPIC_API_KEY: undefined, ANTHROPIC_AUTH_TOKEN: undefined } : cleanEnv(), detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
  const was = {}; let rest = '', errors = '', ended = null, stopped = false;
  const hear = (line) => { let e; try { e = JSON.parse(line); } catch { return; } for (const m of h.read(e, was)) { if (m.kind === 'end' || m.kind === 'error') ended = m; else on(m); } };
  child.stdout.setEncoding('utf8').on('data', (d) => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); lines.forEach(hear); });
  child.stderr.setEncoding('utf8').on('data', (d) => { errors = (errors + d).slice(-2000); });
  child.stdin.on('error', () => {}); child.stdin.end(text);
  const done = new Promise((ok) => {
    child.on('error', (e) => ok({ kind: 'error', text: `Could not start ${h.name}: ${e.message}`, cost: 0 }));
    child.on('close', (code) => { if (rest) hear(rest); ok(stopped ? { kind: 'stopped', cost: ended?.cost ?? was.cost ?? 0 } : ended ?? (code === 0 ? { kind: 'end' } : { kind: 'error', text: errors.trim().split('\n').slice(-3).join(' ') || `${h.name} stopped (${code}).`, cost: was.cost ?? 0 })); });
  });
  const stop = () => { stopped = true; try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGTERM'); } catch { child.kill(); } };
  return { stop, done };
}
