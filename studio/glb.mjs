// Puts the animations of several GLB files of one and the same model into the first, so that a game engine finds them all
// in one file, each under its name.
const read = (b) => { const n = b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, 20 + n).toString()), bin: b.subarray(28 + n, 28 + n + b.readUInt32LE(20 + n)) }; };
const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4, fill)]);
const write = (json, bin) => {
  json.buffers[0].byteLength = bin.length; const text = pad(Buffer.from(JSON.stringify(json)), 0x20), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16); mid.writeUInt32LE(bin.length, 0); mid.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, mid, bin]);
};
// Directions in one byte a side and colours in two, where the exporter writes four: a third less, and nothing to see.
export function slim(file) {
  const { json, bin } = read(file), how = new Map(), views = [], parts = []; let at = 0;
  for (const m of json.meshes ?? []) for (const { attributes: a } of m.primitives) { if (a.NORMAL !== undefined) how.set(a.NORMAL, 'n'); if (a.COLOR_0 !== undefined) how.set(a.COLOR_0, 'c'); }
  const put = (v, piece) => { views.push({ ...v, byteOffset: at, byteLength: piece.length }); const p = pad(piece, 0); parts.push(p); at += p.length; return views.length - 1; }, moved = new Map();
  json.accessors.forEach((acc, i) => {
    if (acc.bufferView === undefined) return; const v = json.bufferViews[acc.bufferView], from = (v.byteOffset ?? 0) + (acc.byteOffset ?? 0), kind = acc.componentType === 5126 && acc.type === 'VEC3' && (v.byteStride ?? 12) === 12 && how.get(i);
    if (!kind) { if (!moved.has(acc.bufferView)) moved.set(acc.bufferView, put(v, bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))); acc.bufferView = moved.get(acc.bufferView); return; }
    const stride = kind === 'n' ? 4 : 8, out = Buffer.alloc(acc.count * stride);
    for (let k = 0; k < acc.count; k++) for (let c = 0; c < 3; c++) { const x = bin.readFloatLE(from + (k * 3 + c) * 4); if (kind === 'n') out.writeInt8(Math.round(Math.max(-1, Math.min(1, x)) * 127), k * stride + c); else out.writeUInt16LE(Math.round(Math.max(0, Math.min(1, x)) * 65535), k * stride + c * 2); }
    acc.bufferView = put({ buffer: 0, target: v.target, byteStride: stride }, out); acc.byteOffset = 0; acc.componentType = kind === 'n' ? 5120 : 5123; acc.normalized = true; delete acc.min; delete acc.max;
  });
  json.bufferViews = views; for (const k of ['extensionsUsed', 'extensionsRequired']) json[k] = [...new Set([...(json[k] ?? []), 'KHR_mesh_quantization'])];
  return write(json, Buffer.concat(parts));
}
export function together(files) {                       // [[name, Buffer], ...]
  const [first, ...more] = files.map(([name, b]) => ({ name, ...read(b) })), { json } = first, bins = [pad(first.bin, 0)]; let at = bins[0].length;
  const byName = new Map(json.nodes.map((n, i) => [n.name, i])); json.animations ??= []; for (const a of json.animations) a.name = first.name;
  for (const { name, json: j, bin } of more) for (const a of j.animations ?? []) {
    const moved = new Map(), take = (i) => {
      if (moved.has(i)) return moved.get(i); const acc = j.accessors[i], v = j.bufferViews[acc.bufferView], from = (v.byteOffset ?? 0), piece = pad(Buffer.from(bin.subarray(from, from + v.byteLength)), 0);
      json.bufferViews.push({ ...v, buffer: 0, byteOffset: at }); bins.push(piece); at += piece.length; json.accessors.push({ ...acc, bufferView: json.bufferViews.length - 1 }); moved.set(i, json.accessors.length - 1); return json.accessors.length - 1;
    };
    // The same scene is built in the same order each time, so a piece has the same place in the list; its name is the check.
    const node = (i) => (json.nodes[i]?.name === j.nodes[i].name ? i : byName.get(j.nodes[i].name));
    json.animations.push({ name, samplers: a.samplers.map((s) => ({ ...s, input: take(s.input), output: take(s.output) })), channels: a.channels.map((c) => ({ ...c, target: { ...c.target, node: node(c.target.node) } })).filter((c) => c.target.node !== undefined) });
  }
  if (!json.animations.length) delete json.animations;
  return write(json, Buffer.concat(bins));
}
