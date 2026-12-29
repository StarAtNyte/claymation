// Runs a scene out of sight and hands back what it looks like. A scene is code a model wrote, so it only ever runs in a
// frame with an origin of its own: no key, no saved pieces, no network.
export function lab(code, job, { signal, frame = () => {}, patience = 120000 } = {}) {
  return new Promise((ok, no) => {
    const f = Object.assign(document.createElement('iframe'), { src: '/studio/web/shoot.html', title: '', tabIndex: -1 }); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;left:0;bottom:0;width:64px;height:48px;border:0;opacity:0;pointer-events:none;z-index:-1';      // drawn, or the browser would put it to sleep
    let timer = 0; const end = (f2, v) => { clearTimeout(timer); removeEventListener('message', hear); signal?.removeEventListener('abort', stop); f.remove(); f2(v); };
    const stop = () => end(no, new DOMException('stopped', 'AbortError')), wait = () => { clearTimeout(timer); timer = setTimeout(() => end(no, new Error('The scene took too long to build. Use less detail or fewer pieces, and look for a loop that never ends.')), patience); };
    async function hear({ source, data }) {
      if (source !== f.contentWindow || !data?.clay) return; wait();
      if (data.kind === 'waiting') f.contentWindow.postMessage({ do: 'job', code, job }, '*');
      if (data.kind === 'frame') try { await frame(data.picture, data); f.contentWindow?.postMessage({ do: 'next' }, '*'); } catch (e) { end(no, e); }
      if (data.kind === 'done') end(ok, data.result); if (data.kind === 'broken') end(no, new Error(String(data.text).slice(0, 900)));
    }
    if (signal?.aborted) return stop(); addEventListener('message', hear); signal?.addEventListener('abort', stop); wait(); document.body.append(f);
  });
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export const pixels = (src, w = src.width, h = src.height) => { const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h); return { w, h, d: g.getImageData(0, 0, w, h).data }; };
export const jpeg = (im) => { const c = canvas(im.w, im.h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.d), im.w, im.h), 0, 0); return c.toDataURL('image/jpeg', 0.9); };
export async function open(blob, longest) { const b = await createImageBitmap(blob), k = Math.min(1, longest / Math.max(b.width, b.height)); return pixels(b, Math.round(b.width * k), Math.round(b.height * k)); }
// shoot(view) for measure.mjs
export const shooter = (code, extra, signal) => async (view) => { const got = []; await lab(code, { kind: 'frames', view: { ...view, ...extra }, times: view.views ? view.views.map((_, i) => i) : [0], clear: view.clear }, { signal, frame: (p) => { got.push(pixels(p)); p.close(); } }); return view.views ? got : got[0]; };
