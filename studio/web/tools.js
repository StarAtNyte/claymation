// What the model can do here, in place of the shell and the files it would have on a computer.
import { check, plan, turn } from '../../skills/claymation/scripts/measure.mjs';
import motion from '../../skills/claymation/references/motion.md';
import light from '../../skills/claymation/references/set-light-lens.md';
import { jpeg, lab, open, pixels, shooter } from './lab.js';

const text = (description) => ({ type: 'string', description }), number = (description) => ({ type: 'number', description }), four = (description) => ({ type: 'array', items: { type: 'number' }, minItems: 4, maxItems: 4, description });
const tool = (name, description, properties = {}, required = []) => ({ name, description, schema: { type: 'object', properties, required, additionalProperties: false } });
const only = text('Names of the groups that are the subject, with commas between them'), at = number('The moment, in seconds. 0 when left out');
export const TOOLS = [
  tool('write_scene', 'Saves the whole of scene.js. The user sees every version. For a change to a scene that is there, edit_scene costs less.', { code: text('The whole module') }, ['code']),
  tool('edit_scene', 'Changes parts of scene.js. Every find has to be in the file exactly once. All of the edits are made, in order, or none.', { edits: { type: 'array', minItems: 1, items: { type: 'object', properties: { find: text('The text as it stands'), replace: text('What takes its place') }, required: ['find', 'replace'], additionalProperties: false } } }, ['edits']),
  tool('read_scene', 'Gives scene.js as it is now.'),
  tool('look', 'Renders the scene with its own framing and shows you the picture, or says what is wrong with the code.', { times: { type: 'array', items: { type: 'number' }, maxItems: 4, description: 'Up to four moments, in seconds. [1] when left out' }, action: text('Look at this animation from meta.actions instead of the loop') }),
  tool('measure_picture', 'Shows a picture from the user on a numbered grid in scene units: the subject stands on y = 0 with its middle at x = 0. Do this before compare.', { picture: text('Its name, as picture-1-1.jpg'), box: four('Left, top, right, bottom of the subject as parts of the picture, 0 to 1. Needed in a photo, where the background is not plain'), height: number('How many units tall the subject is. 2 when left out'), tilt: number('How many degrees the picture looks down on it') }, ['picture']),
  tool('compare', 'Renders the clay on the grid of the picture you measured. Shows the picture, the clay and the outline of the clay over the picture, and says how well they agree and where they do not.', { only, at, zoom: four('Look closer at one part of both, in scene units: x0, y0, x1, y1') }),
  tool('turn_around', 'Shows the clay from the front, three-quarter, side and back in one picture.', { only, at }),
  tool('read_guide', 'Gives another page of the clay guide.', { page: { type: 'string', enum: ['motion', 'set-light-lens'] } }, ['page']),
];
export const HOW = {
  shots: 'look({ times: [1, 4, 8, 12] }), up to four moments in one picture, and again for the rest',
  where: 'in this message', pictures: 'Look at each one first.', last: 'If the subject is small or has fine parts, use zoom in compare below.',
  plan: (f) => `measure_picture({ picture: "${f}" }) shows you the picture on a numbered grid in scene units. In a photo it needs the box of the subject.`, list: 'Write a list',
  check: 'compare({ only: "<group names>" }) renders the clay on the same grid and shows you picture, clay, and the outline of the clay over the picture.', zoom: 'compare with zoom: [x0, y0, x1, y1]',
  turn: 'turn_around({ only: "<group names>" })', edit: 'Change a scene that is there with edit_scene, not by writing all of it again.', act: 'Look at two or three moments of it before you finish: look({ action: "jump", times: [0.3, 0.8, 1.4] }).',
  read: 'The clay guide is in your instructions. It and this message have all you need.', write: 'Write the scene with write_scene', look: 'look()',
};
const STEP = { write_scene: 'Shaping the clay', edit_scene: 'Shaping the clay', read_scene: 'Reading the scene', look: 'Taking a still', measure_picture: 'Measuring the picture', compare: 'Comparing it with the picture', turn_around: 'Turning it round', read_guide: 'Reading the clay guide' };
export const stepOf = ({ name, input }) => ({ kind: 'step', text: STEP[name] ?? 'Working', detail: name === 'write_scene' ? `${String(input?.code ?? '').split('\n').length} lines` : name === 'edit_scene' ? `${input?.edits?.length ?? 0} ${input?.edits?.length === 1 ? 'change' : 'changes'}` : Object.entries(input ?? {}).map(([k, v]) => `${k} ${v}`).join(', ') });

// A call that was cut off or made up can look whole, so it is held against what the tool takes before it runs.
const fits = (v, s) => (s.type === 'array' ? Array.isArray(v) && v.length >= (s.minItems ?? 0) && v.length <= (s.maxItems ?? 1e9) && v.every((x) => fits(x, s.items)) : s.type === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v) && s.required.every((k) => k in v) && Object.entries(v).every(([k, x]) => s.properties[k] && fits(x, s.properties[k])) : s.type === 'number' ? Number.isFinite(v) : typeof v === 'string' && (!s.enum || s.enum.includes(v)));

// piece: { code, plan, file(name), save({ code, plan }) }
export async function use({ name, input }, piece, signal) {
  const t = TOOLS.find((x) => x.name === name); if (!t) throw new Error(`There is no tool called ${name}.`); if (!fits(input, t.schema)) throw new Error(`That call does not fit ${name}, or it was cut off. It takes ${JSON.stringify(t.schema)}`);
  const need = () => { if (!piece.code) throw new Error('There is no scene.js yet. Write it first.'); return piece.code; }, sheet = (r) => ({ text: r.text, image: jpeg(r.sheet) });
  if (name === 'write_scene') { await piece.save({ code: input.code }); return { text: 'Saved, and the user sees it. look() says whether it runs.' }; }
  if (name === 'edit_scene') {
    let code = need(); for (const [i, { find, replace }] of input.edits.entries()) { const n = find ? code.split(find).length - 1 : 0; if (n !== 1) throw new Error(`Nothing was changed. The text of edit ${i + 1} is in scene.js ${n} times and has to be there once.`); code = code.replace(find, () => replace); }
    await piece.save({ code }); return { text: 'Saved, and the user sees it.' };
  }
  if (name === 'read_scene') return { text: need() };
  if (name === 'read_guide') return { text: input.page === 'motion' ? motion : light };
  if (name === 'look') {
    const times = input.times?.length ? input.times : [1], got = []; await lab(need(), { kind: 'frames', times, act: input.action, width: times.length > 1 ? 640 : 960 }, { signal, frame: (p) => { got.push(p); } });
    const { width: w, height: h } = got[0], across = Math.min(2, got.length), c = Object.assign(document.createElement('canvas'), { width: across * w, height: Math.ceil(got.length / across) * h }), g = c.getContext('2d'); got.forEach((p, i) => { g.drawImage(p, i % across * w, Math.floor(i / across) * h); p.close(); });
    return { text: `The scene at ${times.map((x) => `${x} s`).join(', ')}.`, image: jpeg(pixels(c)) };
  }
  if (name === 'measure_picture') {
    const file = await piece.file(input.picture); if (!file) throw new Error(`There is no picture called ${input.picture}.`);
    const r = plan(await open(file, 1400), { box: input.box, height: input.height || 2, tilt: input.tilt || 0, how: 'box: [left, top, right, bottom] as parts of the picture, for example [0.2, 0.1, 0.85, 0.95]' }); await piece.save({ plan: { picture: input.picture, ...r.info } }); return sheet(r);
  }
  const shoot = shooter(need(), { at: input.at ?? 0, only: input.only ?? '' }, signal);
  if (name === 'turn_around') return sheet(await turn(shoot));
  if (!piece.plan) throw new Error('Measure the picture first, with measure_picture.'); const file = await piece.file(piece.plan.picture);
  return sheet(await check(piece.plan, (longest) => open(file, longest), shoot, input.zoom ?? null));
}
