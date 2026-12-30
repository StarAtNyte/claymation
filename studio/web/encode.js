// The files people take home, made in the page out of the pictures that the frame sends.
import { Buffer } from 'buffer';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { slim, together } from '../glb.mjs';
import { zip as pack } from '../zip.mjs';
import { lab, pixels } from './lab.js';

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), blobOf = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b?.type === type ? ok(b) : no(new Error(`This browser cannot write ${type.split('/')[1].toUpperCase()} files. Chrome, Edge and Firefox can.`))), type, q));
async function still(code, act, clear) { let out; await lab(code, { kind: 'frames', act, times: [1], ss: 3, clear }, { frame: async (p) => { const c = canvas(p.width, p.height); c.getContext('2d').drawImage(p, 0, 0); out = await blobOf(c, 'image/png'); } }); return { blob: out, ext: 'png' }; }

async function film(code, act) {
  const FPS = 24; let enc = null, muxer = null, failed = null, n = 0, target;
  const kept = []; let size = null, rate = 12;
  await lab(code, { kind: 'frames', act }, { frame: async (p, { fps, w, h }) => {
    rate = fps; size = [w, h];
    if (!muxer && !kept.length && typeof VideoEncoder === 'function') {
      const config = { codec: 'avc1.640028', width: w, height: h, bitrate: 6e6, framerate: FPS };
      if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) { const { Muxer, ArrayBufferTarget } = await import('/draw/vendor/mp4-muxer.js'); target = new ArrayBufferTarget(); muxer = new Muxer({ target, video: { codec: 'avc', width: w, height: h, frameRate: FPS }, fastStart: 'in-memory' }); enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failed = e; } }); enc.configure(config); }
    }
    if (!enc) { const c = canvas(w, h); c.getContext('2d').drawImage(p, 0, 0); p.close(); return void kept.push(await blobOf(c, 'image/jpeg', 0.95)); }        // small, as a film has hundreds
    if (failed) throw failed; const hold = Math.max(1, Math.round(FPS / fps));
    for (let i = 0; i < hold; i++, n++) { const f = new VideoFrame(p, { timestamp: Math.round(n * 1e6 / fps / hold), duration: Math.round(1e6 / fps / hold) }); enc.encode(f, { keyFrame: n % 48 === 0 }); f.close(); } p.close();
    while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 10));
  } });
  if (enc) { await enc.flush(); enc.close(); if (failed) throw failed; muxer.finalize(); return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4' }; }
  // No H.264 to write with, so the browser records it as it plays, in whichever kind it has.
  const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported(t)); if (!type) throw new Error('This browser cannot write video. Take the GIF instead.');
  const c = canvas(...size), g = c.getContext('2d'), parts = []; g.drawImage(await createImageBitmap(kept[0]), 0, 0); const rec = new MediaRecorder(c.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 9e6 }), ended = new Promise((r) => { rec.onstop = r; }); rec.ondataavailable = (e) => parts.push(e.data); rec.start();
  const t0 = performance.now(); for (const [i, b] of kept.entries()) { const p = await createImageBitmap(b); g.drawImage(p, 0, 0); p.close(); await new Promise((r) => setTimeout(r, Math.max(0, t0 + (i + 1) * 1000 / rate - performance.now()))); }
  rec.stop(); await ended; return { blob: new Blob(parts, { type: type.split(';')[0] }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
}
async function gif(code, act) {
  const g = GIFEncoder(); await lab(code, { kind: 'frames', act, width: 640, ss: 2 }, { frame: (p, { fps }) => { const { d, w, h } = pixels(p); p.close(); const palette = quantize(d, 256); g.writeFrame(applyPalette(d, palette), w, h, { palette, delay: 1000 / fps }); } });
  g.finish(); return { blob: new Blob([g.bytes()], { type: 'image/gif' }), ext: 'gif' };
}
// Animated WebP: the browser packs each picture, and this puts the pictures behind one another in one file.
const u24 = (n) => [n & 255, n >> 8 & 255, n >> 16 & 255], u32 = (n) => [...u24(n), n >>> 24], tag = (s) => [...s].map((c) => c.charCodeAt(0));
const chunk = (name, ...parts) => { const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(8 + n + n % 2); out.set(tag(name)); out.set(u32(n), 4); let at = 8; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
export function webp(files, w, h, ms) {
  const frames = files.map((f) => {
    const keep = [], v = new DataView(f.buffer, f.byteOffset, f.byteLength); for (let i = 12; i + 8 <= f.length;) { const name = String.fromCharCode(...f.subarray(i, i + 4)), n = v.getUint32(i + 4, true); if (/^(ALPH|VP8 |VP8L)$/.test(name)) keep.push(chunk(name, f.subarray(i + 8, i + 8 + n))); i += 8 + n + n % 2; }
    return chunk('ANMF', [...u24(0), ...u24(0), ...u24(w - 1), ...u24(h - 1), ...u24(Math.round(ms)), 3], ...keep);        // 3: laid down as it is, and cleared before the next
  });
  return new Blob([chunk('RIFF', tag('WEBP'), chunk('VP8X', [0x12, 0, 0, 0, ...u24(w - 1), ...u24(h - 1)]), chunk('ANIM', [0, 0, 0, 0, 0, 0]), ...frames)], { type: 'image/webp' });
}
async function sticker(code, act) {
  const files = []; let info; await lab(code, { kind: 'frames', act, width: 640, ss: 2, clear: true }, { frame: async (p, i) => { info = i; const c = canvas(i.w, i.h); c.getContext('2d').drawImage(p, 0, 0); p.close(); files.push(new Uint8Array(await (await blobOf(c, 'image/webp', 0.9)).arrayBuffer())); } });
  return { blob: webp(files, info.w, info.h, 1000 / info.fps), ext: 'webp' };
}
async function glb(code, light) { const all = (await lab(code, { kind: 'glb', light })).map(([n, b]) => [n, Buffer.from(b)]), file = together(all); return { blob: new Blob([light ? slim(file) : file], { type: 'model/gltf-binary' }), ext: 'glb' }; }

export const KINDS = { mp4: film, gif, sticker, png: (c, a) => still(c, a, false), cutout: (c, a) => still(c, a, true), glb: (c) => glb(c, false), light: (c) => glb(c, true) };
export const zip = async (files) => new Blob([pack(await Promise.all(files.map(async ([n, b]) => [n, Buffer.from(await b.arrayBuffer())])))], { type: 'application/zip' });
