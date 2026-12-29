// What was made, kept in this browser: the pieces, their pictures and the talk with the model. API keys are never in here.
const opened = new Promise((ok, no) => { const r = indexedDB.open('clay-studio', 1); r.onupgradeneeded = () => { for (const s of ['works', 'talks', 'files']) r.result.createObjectStore(s); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(new Error('This browser does not let the page keep anything. A private window can do that.')); });
const act = async (store, mode, make) => { const db = await opened; return new Promise((ok, no) => { const t = db.transaction(store, mode), r = make(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error?.name === 'QuotaExceededError' ? new Error('This browser has no room left for more clay.') : t.error); }); };
export const get = (store, key) => act(store, 'readonly', (s) => s.get(key));
export const all = (store) => act(store, 'readonly', (s) => s.getAll());
export const put = (store, key, value) => act(store, 'readwrite', (s) => s.put(value, key));
