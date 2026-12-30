// The line button and the sticker box go wherever they are dragged, and what each one opens goes with it. Until then
// they stand where the stylesheet puts them. A place is remembered as a share of the room there is, so it holds when
// the phone is turned.
const { max, min, hypot } = Math, clamp = (v, lo, hi) => max(lo, min(v, hi)), HEAD = 56, EDGE = 8;

export function pad(button, panel, { beside = false } = {}) {
  const table = button.parentElement, bench = table.querySelector('.bench'), key = `claymation.pad.${button.id}`;
  let at = null, drag = null, dragged = false;
  try { const v = JSON.parse(localStorage.getItem(key)); if (v?.length === 2 && v.every(Number.isFinite)) at = v.map((n) => clamp(n, 0, 1)); } catch { /* nothing kept */ }
  const room = () => ({ x: max(1, table.clientWidth - button.offsetWidth - EDGE * 2), y: max(1, table.clientHeight - bench.offsetHeight - button.offsetHeight - HEAD) });
  function place() {
    if (!at || !button.offsetWidth) return;
    const r = room(), x = EDGE + at[0] * r.x, y = HEAD + at[1] * r.y, w = button.offsetWidth, h = button.offsetHeight, W = table.clientWidth, low = table.clientHeight - bench.offsetHeight;
    button.classList.add('moved'); Object.assign(button.style, { left: `${x}px`, top: `${y}px`, right: 'auto' });
    Object.assign(panel.style, { left: '', right: '', top: '', bottom: '', width: '', maxHeight: '' });
    if (panel.hidden || !panel.offsetWidth) return;
    const pw = panel.offsetWidth, set = (left, top, more) => Object.assign(panel.style, { left: `${clamp(left, EDGE, W - pw - EDGE)}px`, top: `${top}px`, right: 'auto', bottom: 'auto', width: `${pw}px`, ...more });
    if (beside) {
      const ph = panel.offsetHeight, left = x - pw - EDGE, right = x + w + EDGE, fits = left >= EDGE ? left : right + pw <= W - EDGE ? right : null;
      set(fits ?? x + (w - pw) / 2, fits === null ? (y + h + ph + 6 < low ? y + h + 6 : y - ph - 6) : y + (h - ph) / 2);
    } else {                                                          // under the button, or over it where there is more room
      const tall = panel.scrollHeight, below = low - y - h - 6, above = y - HEAD - 6, under = below >= tall || below >= above, most = max(120, under ? below : above);
      set(x + (w - pw) / 2, under ? y + h + 6 : max(EDGE, y - 6 - min(tall, most)), { maxHeight: `${most}px` });
    }
  }
  for (const el of beside ? [button, panel] : [button]) el.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('input')) return; dragged = false;
    drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY, left: button.offsetLeft, top: button.offsetTop };
  });
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!dragged && hypot(dx, dy) < 7) return; if (!dragged) { dragged = true; try { drag.el.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ } }
    const r = room(); at = [clamp((drag.left + dx - EDGE) / r.x, 0, 1), clamp((drag.top + dy - HEAD) / r.y, 0, 1)]; place();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return; drag = null; if (!dragged) return;
    try { localStorage.setItem(key, JSON.stringify(at)); } catch { /* not kept */ }
    setTimeout(() => { dragged = false; }, 60);                       // the click that ends a drag is not a tap
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  button.addEventListener('click', (e) => { if (dragged) e.stopImmediatePropagation(); }, true);
  const seen = new ResizeObserver(place); for (const el of [table, button, panel]) seen.observe(el);
}
