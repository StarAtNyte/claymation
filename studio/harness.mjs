// Claude Code and Codex, each run through its own command line with the account you are already signed in to. This file
// knows how to start them, what they may do, and how to read what they say while they work.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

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
const plain = (c) => (typeof c === 'string' ? c : (c ?? []).map((x) => x.text ?? '').join(' ')).trim();

// How long it may think. Shapes come from measuring, so more thought buys less here than another look does.
const EFFORT = { quick: 'low', balanced: 'medium', careful: 'high' };

export const HARNESSES = {
  claude: {
    name: 'Claude', bin: 'claude',
    models: () => [{ id: 'opus', name: 'Opus' }, { id: 'sonnet', name: 'Sonnet' }, { id: 'haiku', name: 'Haiku' }, { id: 'fable', name: 'Fable' }],
    // It may read, write files and run the clay renderer. Anything else that would need a yes is refused, as nobody is there to give it.
    args: ({ model, session, skill, render, care }) => ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', 'acceptEdits', '--strict-mcp-config', '--tools', 'Read,Write,Edit,Glob,Grep,Bash', '--effort', EFFORT[care] ?? 'medium', '--add-dir', skill,
      '--allowedTools', `Read,Write,Edit,Glob,Grep,Bash(node ${render} *),Bash(node ${path.join(path.dirname(render), 'match.mjs')} *)`, ...(model ? ['--model', model] : []), ...(session ? ['--resume', session] : [])],
    read(e, was = {}) {
      // Thinking and writing a whole scene take the longest and are only reported when they are over. These are the parts as they come.
      if (e.type === 'stream_event') {
        const { type, content_block: b, delta } = e.event ?? {};
        if (type === 'content_block_start') { was.lines = 0; was.writes = b?.type === 'tool_use' && /^(Write|Edit)$/.test(b.name); return b?.type === 'thinking' ? [{ kind: 'live', text: 'Thinking' }] : was.writes ? [{ kind: 'live', text: 'Writing the scene' }] : []; }
        if (type === 'content_block_delta' && was.writes && delta?.partial_json) { const n = was.lines; was.lines += delta.partial_json.split('\\n').length - 1; return Math.floor(was.lines / 10) > Math.floor(n / 10) ? [{ kind: 'live', text: `Writing the scene, ${was.lines} lines` }] : []; }
        return [];
      }
      if (e.type === 'user') return (Array.isArray(e.message?.content) ? e.message.content : []).filter((c) => c.type === 'tool_result' && c.is_error).map((c) => ({ kind: 'trouble', text: plain(c.content).slice(0, 600) }));
      if (e.type === 'system' && e.subtype === 'init') return [{ kind: 'session', id: e.session_id }];
      if (e.type === 'assistant') return (e.message?.content ?? []).flatMap((c) => (c.type === 'text' && c.text.trim() ? [said(c.text.trim())] : c.type === 'tool_use' ? [doing({ command: c.input?.command, file: c.input?.file_path, about: c.input?.description })] : []));
      if (e.type === 'result') return [e.is_error ? { kind: 'error', text: String(e.result || e.errors?.join(' ') || 'Claude stopped with an error.') } : { kind: 'end', cost: e.total_cost_usd }];
      return [];
    },
  },
  codex: {
    name: 'Codex', bin: 'codex', models: () => codexModels(),
    // Its own sandbox lets it write in the piece's folder and nowhere else.
    args: ({ model, session, care, images = [] }) => ['exec', ...(session ? ['resume'] : []), '--json', '--skip-git-repo-check', '-c', 'sandbox_mode="workspace-write"', '-c', `model_reasoning_effort="${EFFORT[care] ?? 'medium'}"`, ...(model ? ['-m', model] : []), ...images.flatMap((f) => ['-i', f]), ...(session ? [session] : []), '-'],
    read(e) {
      if (e.type === 'thread.started') return [{ kind: 'session', id: e.thread_id }];
      const i = e.item;
      if (e.type === 'item.completed' && i?.type === 'agent_message') return [said(i.text)];
      if (e.type === 'item.started' && i?.type === 'command_execution') return [doing({ command: i.command })];
      if (e.type === 'item.completed' && i?.type === 'command_execution' && i.exit_code) return [{ kind: 'trouble', text: (i.aggregated_output ?? '').trim().slice(-600) || `The command ended with ${i.exit_code}.` }];
      if (e.type === 'item.started' && i?.type === 'reasoning') return [{ kind: 'live', text: 'Thinking' }];
      if (e.type === 'item.completed' && i?.type === 'file_change') return [doing({ file: i.changes?.[0]?.path })];
      if (e.type === 'turn.completed') return [{ kind: 'end' }];
      if (e.type === 'turn.failed' || e.type === 'error') return [{ kind: 'error', text: e.error?.message ?? e.message ?? 'Codex stopped with an error.' }];
      return [];
    },
  },
};

let known;
export const available = () => (known ??= Object.entries(HARNESSES).map(([id, h]) => ({ id, name: h.name, installed: found(h.bin), models: h.models() })));
export const version = (id) => spawnSync(HARNESSES[id].bin, ['--version'], { encoding: 'utf8', timeout: 8000 }).stdout?.trim();

// What the agent is asked. The first time it gets the whole brief; after that it is the same conversation.
export function brief({ prompt, images, skill, render, again, care = 'balanced', drawn }) {
  const match = path.join(path.dirname(render), 'match.mjs');
  const quick = care === 'quick', looks = `${{ quick: 'Be quick: at most two rounds of looking and fixing the biggest fault.', balanced: 'Look, then fix everything you saw in one go, for up to four rounds. Stop as soon as it is right: small things that nobody would notice are not worth a round.', careful: 'Look, fix what is wrong and look again, for up to eight rounds. After the whole is right, go over the parts one at a time.' }[care]} Every round costs the user time and money, so in each one make all the edits together and run the checks you need side by side, in one message.`;
  const seen = images.length ? `
Pictures from the user, in this folder: ${images.join(', ')}. Open and look at each one first.${drawn ? ` ${drawn} is what they drew in the studio. Its shapes, sizes, places and colours are what they want: make that thing properly in 3D, and read a wobbly line as the smooth one they meant.` : ''}
Make what is in the picture and match its shapes. Work from measurements, not from a feeling for it:
- node ${match} plan ${images.at(-1)}   writes plan.png: the picture on a numbered grid in scene units. In a photo it needs --box left,top,right,bottom for the subject. If the subject is small or has fine parts, crop nothing: use --zoom below.
- Open plan.png and write a list at the top of scene.js: every part you can see, with its middle, width and height in those units, its tilt, its colour, and which part is in front of which. Count things: fingers, toes, spots, petals. Then model at those numbers, with the subject standing on y = 0 and x = 0 where the grid says.
- node ${match} check scene.js --at 0 --only <group names>   renders the clay on the same grid and writes match.png: picture, clay, and the clay's outline over the picture. Open it. It also says where clay is missing or too much. Correct by the distance that you read from the grid.${!quick ? `
- Aim for outlines that agree over 90% on a plain background. Then --zoom x0,y0,x1,y1 on the face, then on the hands and each marking, and fix what differs in place, size, tilt or number.` : ''}
- The pose at t = 0 is the one in the picture, seen from the front (z toward the camera). The motion starts and ends there and stays small enough to keep the likeness.
- Add nothing that is not in the picture or the request: a plain ground and backdrop, no extra props.
For people and characters keep to what the skill says under "When the user gives a picture".
` : '';
  const acts = `- Animations: the scene's own loop is one. When the user asks for another animation (a wave, a jump, a dance), keep the loop and every animation that is there, and add it under a short lowercase name: its length in meta, meta.actions = { jump: 2 }, and how it goes in what build() returns, actions: { jump(t) { ... } }. Everything stands as at t = 0 of the loop before each frame of it, so set only what moves, and end where it began. Give joints groups with their origin at the joint, so arms, legs and head can turn. Animate as clay: anticipate, overshoot, settle, squash about the feet. Look at two or three moments of it before you finish: for that only, let update(t) call it, then put update back. If they ask to change the loop itself, change the loop.`;
  const form = `- ${images.length ? 'Then check' : 'Before you model, list the real parts of each thing with their sizes against each other (a head is so many eyes wide, a leg so long), and what makes its outline unmistakable. Model those, not a general blob. Check'} the form all round with: node ${match} turn scene.js --only <group names>   and open turn.png. Nothing may be flat, float, or stick through.
- Shapes: blend a part from several primitives where its outline changes, taper limbs, and give small parts a detail of 100 to 200 so that edges stay crisp. Keep lumps at 0.3 to 0.5 and dents low on faces and small parts, or they lose their shape.
- Change files with your edit tool. Shell commands other than the ones given here are refused.
${acts}`;
  if (again) return `The user looked at the clay and says:\n\n${prompt}\n${seen}\nChange scene.js in this folder to match and leave everything they did not mention as it is.\n${form}\n${looks} Then say in one or two plain sentences what you changed.\n`;
  return `Make a clay scene for somebody who is watching in the claymation studio. They asked for:\n\n${prompt || 'Make what is in the picture.'}\n${seen}
Read ${path.join(skill, 'SKILL.md')} and references/shapes.md beside it first, both at once. They and this message have all you need: don't read the kit's or the scripts' source, unless a call fails and you can't tell why. Work only in the current folder.

- Write the scene to scene.js here, as one self-contained module with no imports. Write a first complete version early: the user sees every version that you save.
- It is a loop of 3 to 6 seconds, meta.size [1280, 960], and build() returns resize as well as update. Leave air round the subject: it fills about three quarters of the height.
- The user can pick things up and throw them about. Give each character and each loose thing one THREE.Group of its own, with a name, added straight to the scene. Name the ground, the walls and anything that must stay put "ground" or "set-...".
${form}
- Take a still of the finished framing with: node ${render} scene.js --still 1 --fast --out look
  Then open look.png. No video and no other files: the studio makes those.
- ${looks}
- Don't ask questions: nobody can answer until you are done.

When it is good, say in one or two plain sentences what you made.
`;
}

// Said when a paused turn goes on.
export const GO_ON = 'The user paused you and now wants you to go on. Look at what is in this folder, then finish what you were asked, by the same rules.\n';

// Runs one turn. on() hears { kind: 'session' | 'say' | 'step' | 'trouble' | 'live', ... }: live is what it is doing this
// moment and is not kept. Returns { stop, done }.
export function run(id, { cwd, text, ...options }, on) {
  const h = HARNESSES[id], child = spawn(h.bin, h.args(options), { cwd, env: cleanEnv(), detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
  const was = {}; let rest = '', errors = '', ended = null, stopped = false;
  const hear = (line) => { let e; try { e = JSON.parse(line); } catch { return; } for (const m of h.read(e, was)) { if (m.kind === 'end' || m.kind === 'error') ended = m; else on(m); } };
  child.stdout.setEncoding('utf8').on('data', (d) => { rest += d; const lines = rest.split('\n'); rest = lines.pop(); lines.forEach(hear); });
  child.stderr.setEncoding('utf8').on('data', (d) => { errors = (errors + d).slice(-2000); });
  child.stdin.on('error', () => {}); child.stdin.end(text);
  const done = new Promise((ok) => {
    child.on('error', (e) => ok({ kind: 'error', text: `Could not start ${h.name}: ${e.message}` }));
    child.on('close', (code) => { if (rest) hear(rest); ok(stopped ? { kind: 'stopped' } : ended ?? (code === 0 ? { kind: 'end' } : { kind: 'error', text: errors.trim().split('\n').slice(-3).join(' ') || `${h.name} stopped (${code}).` })); });
  });
  const stop = () => { stopped = true; try { process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGTERM'); } catch { child.kill(); } };
  return { stop, done };
}
