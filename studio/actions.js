// A scene can know more than one animation: its own loop, and the ones that were asked for later. meta.actions says how
// long each is, { jump: 2 }, and build() returns how it goes, actions: { jump(t) {} }. Each is posed from the way things stood when they were built, so
// one never leaves an arm in the air for the next.
export function performer(live, scene, lengths = {}) {
  const rest = [], own = live.update?.bind(live), actions = live.actions ?? {}, names = Object.keys(lengths).filter((n) => typeof actions[n] === 'function');
  scene.traverse((o) => { if (!o.isCamera && !o.isLight) rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone(), o.visible]); });
  return {
    names,
    pose(name, t, frame, clock) {
      if (!names.includes(name)) return own?.(t, frame, clock);
      for (const [o, p, q, s, v] of rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); o.visible = v; }
      own?.(0, 0, clock); actions[name](t % (Number(lengths[name]) || 2), frame, clock);
    },
    back() { for (const [o, p, q, s, v] of rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); o.visible = v; } },
  };
}
// The scene as a module for the renderer: with one of its actions as the loop, or in coarser clay, for a lighter
// model. What was sculpted finely stays so: a thin line in coarse clay breaks into crumbs.
export const solo = (scene, here, name, detail = 1) => `import * as own from ${JSON.stringify(scene)}; import { performer } from ${JSON.stringify(here)};
const name = ${JSON.stringify(name)}, detail = ${Number(detail)}, coarse = (make) => (shape, bounds, ...rest) => { const o = rest.at(-1) && typeof rest.at(-1) === 'object' && !rest.at(-1).isColor ? rest.pop() : {}; const d = o.detail ?? 48; return make(shape, bounds, ...rest, { ...o, detail: d > 105 ? d : d * detail }); };
export const meta = { ...own.meta, ...(name && { loop: true, seconds: Number(own.meta.actions?.[name]) || 2 }) };
export async function build(ctx) {
  const live = await own.build(detail === 1 ? ctx : { ...ctx, kit: { ...ctx.kit, piece: coarse(ctx.kit.piece), sculpt: coarse(ctx.kit.sculpt) } }); if (!name) return live;
  const p = performer(live, ctx.scene, own.meta.actions); if (!p.names.includes(name)) throw new Error('there is no animation called ' + name); return { ...live, update: (t, f, c) => p.pose(name, t, f, c) };
}
`;
