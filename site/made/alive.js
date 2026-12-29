// Shows a piece that has no picture of its own, straight from where its maker published it (`live` and `embed` in pieces.mjs).
// A scene plays from the maker's repository at the one version we have read, so nothing is copied here and what plays never
// changes by itself; a post comes from the site it was posted on, through that site's own page for showing posts elsewhere.
// Both run in a closed frame: no access to this page, no storage, no links. Until there is something to see, or when it can't
// play, the title stays.
const film = ({ from, stage, scene }, three) => `<!doctype html><style>html,body,canvas{display:block;width:100%;height:100%;margin:0;overflow:hidden}</style>
<script type="importmap">${JSON.stringify({ imports: three })}<\/script><canvas></canvas><script type="module">
import { mountStage } from '${new URL(stage, from)}';
const read = async (url) => {                                    // a scene in TypeScript, once its notes on types are out, is plain JavaScript
  if (!url.endsWith('.ts')) return import(url);
  const r = await fetch(url); if (!r.ok) throw new Error(r.status);
  return import(URL.createObjectURL(new Blob([(await r.text()).replace(${NOTES}, '')], { type: 'text/javascript' })));
};
const canvas = document.querySelector('canvas'), scene = await read('${from}${scene}');
const clay = await mountStage({ canvas, scene, maxPixels: 1.1e6 });
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) new IntersectionObserver(([e]) => e.isIntersecting ? clay.play() : clay.pause()).observe(canvas);
requestAnimationFrame(() => parent.postMessage('alive', '*'));
<\/script>`;
const NOTES = /: (?:any(?:\[\])?|number|Array<[^=]*>)(?=[ ,)=])/g;

const three = JSON.parse(document.querySelector('script[type=importmap]').textContent).imports;
for (const k in three) three[k] = new URL(three[k], document.baseURI).href;
const start = (box) => {
  const frame = document.createElement('iframe'), { embed, wide, crop } = box.dataset, show = () => box.classList.add('alive');
  frame.sandbox = 'allow-scripts'; frame.tabIndex = -1; frame.ariaHidden = 'true'; frame.referrerPolicy = 'no-referrer';
  if (embed) {                                                   // the post's picture alone, however wide the card is
    const [left, top, width] = crop.split(',');
    frame.style.cssText = `width: ${wide}px; height: 1400px; transform-origin: 0 0`;
    new ResizeObserver(() => { frame.style.transform = `scale(${box.clientWidth / width}) translate(-${left}px, -${top}px)`; }).observe(box);
    frame.onload = () => setTimeout(show, 1500); frame.src = embed;
  } else {
    frame.srcdoc = film(box.dataset, three);
    addEventListener('message', (e) => { if (e.source === frame.contentWindow && e.data === 'alive') show(); });
  }
  box.append(frame);
};
// Only for people who scroll down to it, and not for those who ask to save data.
if (!navigator.connection?.saveData) for (const box of document.querySelectorAll('.onair')) {
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); start(box); } }, { rootMargin: '200px' }).observe(box);
}
