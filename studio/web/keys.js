// The visitor's own API keys. A key is kept for this tab, or in this browser if they say so, and is only ever given to
// the API client of the company it belongs to. The clay plays in a frame with another origin, which cannot read it.
// house: whoever runs this copy lends it their key (host.mjs), so nobody is asked for one.
export const house = 'house' in document.documentElement.dataset;
export const WHO = {
  claude: { name: 'Claude', by: 'Anthropic', get: 'https://platform.claude.com/settings/keys', like: 'sk-ant-…' },
  ...(!house && { openai: { name: 'OpenAI', by: 'OpenAI', get: 'https://platform.openai.com/api-keys', like: 'sk-…' } }),
};
const from = (box, id) => { try { return box().getItem(`key-${id}`) || ''; } catch { return ''; } }, tab = () => sessionStorage, long = () => localStorage;
export const keyOf = (id) => (house ? 'house' : from(tab, id) || from(long, id));
export function setKey(id, key, keep) { for (const box of [tab, long]) try { box().removeItem(`key-${id}`); } catch {} if (key) try { (keep ? long : tab)().setItem(`key-${id}`, key); } catch { throw new Error('This browser does not let the page keep a key.'); } }

let show = () => {};
export const showKey = () => show();
export function keys($, { changed, who, test }) {
  if (house) return; let asking = false; $('#key').hidden = false;
  show = () => {
    const id = who(), w = WHO[id]; if (!w) return; const key = keyOf(id), ask = asking || !key; $('#keyHave').hidden = ask; $('#keyAsk').hidden = !ask;
    $('#keySay').textContent = `Your ${w.name} key ending ${key.slice(-4)}, ${from(long, id) ? 'remembered in this browser' : 'for this tab only'}.`;
    $('#keyName').textContent = `Your ${w.name} API key`; $('#keyIn').placeholder = w.like; $('#keySave').textContent = asking && key ? 'Save' : 'Use it';
    const a = Object.assign(document.createElement('a'), { href: w.get, target: '_blank', rel: 'noopener', textContent: 'Get a key' });
    $('#keyNote').replaceChildren(`It goes from this page straight to ${w.by} and nowhere else, and ${w.by} bills you for what you make. `, a);
  };
  $('#keyChange').onclick = () => { asking = true; $('#keyIn').value = ''; $('#keyKeep').checked = Boolean(from(long, who())); show(); $('#keyIn').focus(); };
  const save = async () => {
    const id = who(), key = $('#keyIn').value.trim(), was = keyOf(id); $('#problem').textContent = '';
    if (!key) { if (was) setKey(id, ''); asking = false; show(); return changed(); }                 // saved empty, it is forgotten
    $('#keySave').disabled = true;
    try { if (!/^[\x21-\x7e]{12,400}$/.test(key)) throw new Error('That does not look like an API key.'); await test(id, key); setKey(id, key, $('#keyKeep').checked); $('#keyIn').value = ''; asking = false; show(); await changed(); }
    catch (e) { $('#problem').textContent = e.message; } $('#keySave').disabled = false;
  };
  $('#keySave').onclick = save; $('#keyIn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
}
