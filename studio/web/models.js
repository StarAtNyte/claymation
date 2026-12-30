// Claude and OpenAI, each through its own client, called from this page with the visitor's key. Both keep the talk in
// their own form, which is only ever added to: a changed past would throw away what the model thought and what is cached.
import { house } from './keys.js';
import { thinking, thought } from '../brief.js';
const tidy = (e, by) => {
  if (e?.name === 'AbortError' || /abort/i.test(e?.constructor?.name ?? '')) return e; const said = e?.error?.error?.message ?? e?.error?.message ?? e?.message ?? String(e);
  if (e?.status === 402 && house) return new Error(said);
  if (e?.status === 401) return new Error(`${by} did not accept that key. ${said}`);
  if (e?.status === 429) return new Error(`${by} says to slow down, or the credit is used up. ${said}`);
  if (e?.status === undefined && /connection|fetch/i.test(said)) return new Error(`${by} could not be reached. Check the connection, and any blocker in the browser.`);
  return new Error(`${by}: ${said}`);
};
// A connection can die without a word, and then the answer never ends. After this long with nothing at all the call is
// given up, and the piece is paused so that it can go on. OpenAI may think for minutes and send nothing.
export function watched(signal, ms, by) {
  const own = new AbortController(), stop = () => own.abort(signal.reason); let timer, late = false; if (signal.aborted) stop(); signal.addEventListener('abort', stop);
  const heard = () => { clearTimeout(timer); timer = setTimeout(() => { late = true; own.abort(); }, ms); }; heard();
  return { signal: own.signal, heard, wrong: (e) => (late ? Object.assign(new Error(`Nothing came from ${by} for ${Math.round(ms / 60000)} minutes, so the connection was probably lost. Press Continue to go on from here.`), { rest: true }) : e), end() { clearTimeout(timer); signal.removeEventListener('abort', stop); } };
}
const QUIET = { claude: 120000, openai: 360000, ...globalThis.clayQuiet };
const lines = (on) => { let n = 0; return (part) => { const was = n; n += part.split('\\n').length - 1; if (Math.floor(n / 10) > Math.floor(was / 10)) on({ kind: 'live', text: `Writing the scene, ${n} lines` }); }; };
const WRITES = /^(write|edit)_scene$/, live = (on, name) => on({ kind: 'live', text: name === undefined ? 'Thinking' : WRITES.test(name) ? 'Writing the scene' : 'Working' });

// Dollars for a million tokens: read, read again from the cache, written to the cache, answered. From the two price lists in
// December 2026. A model that is not here is shown in tokens.
const PRICES = {
  'claude-fable-5-2': [8, 0.2, 10, 40], 'claude-opus-5-6': [4, 0.2, 5, 20], 'claude-opus-5-5': [4, 0.2, 5, 20], 'claude-sonnet-5-6': [2, 0.1, 2.5, 10], 'claude-sonnet-5-5': [2, 0.1, 2.5, 10],
  'gpt-6.3-astra': [8, 0.4, 10, 40], 'gpt-6.2-sol': [2, 0.1, 2.5, 10], 'gpt-6-luna': [0.1, 0.01, 0.125, 0.5],
};
export const costOf = (model, t) => { const p = PRICES[model]; return p && (t.fresh * p[0] + t.cached * p[1] + t.stored * p[2] + t.out * p[3]) / 1e6; };

const claude = {
  by: 'Anthropic', first: 'claude-opus-5-6',
  client: async (key) => { const { default: Anthropic } = await import('@anthropic-ai/sdk'); return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, ...(house && { baseURL: new URL('api/claude', document.baseURI).href }) }); },
  async models(key) {
    const out = []; for await (const m of (await this.client(key)).models.list({ limit: 100 })) if (m.capabilities?.image_input?.supported !== false) out.push({ id: m.id, name: m.display_name.replace(/^Claude /, ''), most: m.max_tokens, thinks: Boolean(m.capabilities?.thinking?.types?.adaptive?.supported), effort: Boolean(m.capabilities?.effort?.supported) }); return out;
  },
  ask: (text, pictures = []) => ({ role: 'user', content: [...pictures.flatMap((p) => [{ type: 'text', text: `${p.name}:` }, picture(p.url)]), { type: 'text', text }] }),
  answer: (done) => [{ role: 'user', content: done.map(({ call, text, image, bad }) => ({ type: 'tool_result', tool_use_id: call.id, ...(bad && { is_error: true }), content: [{ type: 'text', text }, ...(image ? [picture(image)] : [])] })) }],
  pending: (talk) => { const m = talk.at(-1); return m?.role === 'assistant' ? m.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input })) : []; },
  async next({ key, model, about, system, tools, talk, effort, signal, on, id }) {
    const client = await this.client(key), rescue = /^claude-(fable-5-[12]|opus-5|sonnet-5-[56])/.test(model), thinks = about?.thinks !== false;
    const params = {
      model, max_tokens: Math.min(64000, about?.most ?? 64000), cache_control: { type: 'ephemeral' }, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: talk,
      tools: tools.map(({ name, description, schema }) => ({ name, description, input_schema: schema, eager_input_streaming: true })),
      ...(thinks && { thinking: { type: 'adaptive', display: 'summarized' } }), ...(about?.effort !== false && { output_config: { effort } }),
      // Where a safety check stops a harmless request by mistake, another Claude model answers it in the same call.
      betas: [...(rescue ? ['server-side-fallback-2026-07-01'] : []), ...(thinks ? ['thinking-token-count-2026-05-13'] : [])], ...(rescue && { fallbacks: 'default' }),
    };
    for (let go = 0; ; go++) { const line = watched(signal, QUIET.claude, this.by); try {
      const stream = client.beta.messages.stream(params, { signal: line.signal, ...(house && { headers: { 'x-piece': id } }) }); let count = null, since = 0, tokens = 0, idea = null;
      for await (const e of stream) {
        line.heard(); if (e.type === 'content_block_start') { const b = e.content_block; count = b.type === 'tool_use' && WRITES.test(b.name) ? lines(on) : null; idea = b.type === 'thinking' ? '' : null; if (idea !== null) { since = Date.now(); tokens = 0; live(on); } if (b.type === 'tool_use') live(on, b.name); }
        if (e.type === 'content_block_delta' && e.delta.type === 'input_json_delta') count?.(e.delta.partial_json);
        if (e.type === 'content_block_delta' && e.delta.type === 'thinking_delta') { idea += e.delta.thinking ?? ''; if (e.delta.estimated_tokens) on(thinking(tokens += e.delta.estimated_tokens)); }
        if (e.type === 'content_block_stop' && idea !== null) { thought(since, idea).forEach(on); idea = null; }
      }
      const m = await stream.finalMessage(), u = m.usage, used = { fresh: u.input_tokens, cached: u.cache_read_input_tokens ?? 0, stored: u.cache_creation_input_tokens ?? 0, out: u.output_tokens };
      if (m.stop_reason === 'refusal') return { used, wrong: `Claude would not do this one. ${m.stop_details?.explanation ?? 'Try asking for it another way.'}` };
      // What a stopped model had begun is left out where another one took over; the mark between them stays.
      const cut = m.content.findLastIndex((b) => b.type === 'fallback'), content = m.content.filter((b, i) => i >= cut || b.type === 'text');
      for (const b of content) { const t = b.type === 'text' && b.text.trim(); if (t) on({ kind: 'say', text: t }); }
      const calls = content.some((b) => b.type === 'tool_use'); if (!content.length) return { used, wrong: 'Claude gave an empty answer. Try again.' };
      return { used, add: [{ role: 'assistant', content }], calls, cut: m.stop_reason === 'max_tokens' };
    } catch (e) { const why = line.wrong(e); if (why.rest) throw why; if (signal.aborted || e?.status !== undefined || go >= 2 || !/json|terminated|network/i.test(e?.message ?? '')) throw tidy(e, this.by); } finally { line.end(); } }        // a call that came out broken is asked for once more
  },
};
const picture = (url) => { const [, type, data] = /^data:([^;]+);base64,(.*)$/s.exec(url); return { type: 'image', source: { type: 'base64', media_type: type, data } }; };

const openai = {
  by: 'OpenAI', first: 'gpt-6.2-sol',
  client: async (key) => { const { default: OpenAI } = await import('openai'); return new OpenAI({ apiKey: key, dangerouslyAllowBrowser: true }); },
  async models(key) {
    // The list has every model there ever was and does not say what they do, so it is cut down to the ones that see and use tools.
    const out = []; for await (const m of (await this.client(key)).models.list()) { const [, v, kind = ''] = /^gpt-(\d+(?:\.\d+)?)(?:-(astra|sol|terra|luna|mini))?$/.exec(m.id) ?? []; if (Number(v) >= 5) out.push({ id: m.id, name: `GPT-${v}${kind && ` ${kind[0].toUpperCase()}${kind.slice(1)}`}`, v: Number(v) }); }
    return out.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id)).slice(0, 14);
  },
  ask: (text, pictures = []) => ({ role: 'user', content: [...pictures.flatMap((p) => [{ type: 'input_text', text: `${p.name}:` }, { type: 'input_image', image_url: p.url, detail: 'high' }]), { type: 'input_text', text }] }),
  answer: (done) => done.map(({ call, text, image }) => ({ type: 'function_call_output', call_id: call.id, output: image ? [{ type: 'input_text', text }, { type: 'input_image', image_url: image, detail: 'high' }] : text })),
  pending(talk) { const had = new Set(talk.filter((i) => i.type === 'function_call_output').map((i) => i.call_id)); return talk.filter((i) => i.type === 'function_call' && !had.has(i.call_id)).map((i) => { let input = null; try { input = JSON.parse(i.arguments); } catch {} return { id: i.call_id, name: i.name, input }; }); },
  async next({ key, model, system, tools, talk, effort, signal, on, id }) {
    const line = watched(signal, QUIET.openai, this.by); try {
      const { toResponseInputItems } = await import('openai/lib/responses/ResponseInputItems'), client = await this.client(key); let end = null, count = null, since = Date.now(), idea = '';
      const ask = (summary) => client.responses.create({ model, instructions: system, input: talk, store: false, reasoning: { effort, ...(summary && { summary }) }, max_output_tokens: 64000, prompt_cache_key: `clay-${id}`, stream: true, tools: tools.map(({ name, description, schema }) => ({ type: 'function', name, description, parameters: schema, strict: false })) }, { signal: line.signal });
      // OpenAI only sums up its thinking for organisations that it has verified. The others go without.
      const stream = await ask('auto').catch((e) => { if (e?.status === 400 && /summar|verif/i.test(e.message)) return ask(); throw e; });
      for await (const e of stream) {
        line.heard(); if (e.type === 'response.output_item.added') { count = null; if (e.item.type === 'reasoning') { since = Date.now(); idea = ''; live(on); } if (e.item.type === 'function_call') { live(on, e.item.name); if (WRITES.test(e.item.name)) count = lines(on); } }
        if (e.type === 'response.function_call_arguments.delta') count?.(e.delta);
        if (e.type === 'response.reasoning_summary_text.done') idea += `${e.text}\n\n`;
        if (e.type === 'response.output_item.done' && e.item.type === 'reasoning') thought(since, idea.replaceAll('**', '')).forEach(on);
        if (e.type === 'error') throw new Error(e.message);
        if (/^response\.(completed|incomplete|failed)$/.test(e.type)) end = e.response;
      }
      if (!end) throw new Error('the answer broke off. Press Continue or ask again.');
      if (end.status === 'failed') throw new Error(end.error?.message ?? 'the answer failed.');
      const u = end.usage, cached = u?.input_tokens_details?.cached_tokens ?? 0, stored = u?.input_tokens_details?.cache_write_tokens ?? 0, used = { fresh: (u?.input_tokens ?? 0) - cached - stored, cached, stored, out: u?.output_tokens ?? 0 };
      const said = end.output.filter((i) => i.type === 'message').flatMap((i) => i.content); for (const c of said) { const t = (c.text ?? '').trim(); if (t) on({ kind: 'say', text: t }); }
      const no = said.find((c) => c.type === 'refusal'); if (no) return { used, wrong: `OpenAI would not do this one. ${no.refusal}` }; if (!end.output.length) return { used, wrong: 'OpenAI gave an empty answer. Try again.' };
      if (end.incomplete_details?.reason === 'content_filter') return { used, wrong: 'OpenAI would not do this one. Try asking for it another way.' };
      return { used, add: toResponseInputItems(end.output), calls: end.output.some((i) => i.type === 'function_call'), cut: end.status === 'incomplete' };
    } catch (e) { const why = line.wrong(e); throw signal.aborted || why.rest ? why : tidy(e, this.by); } finally { line.end(); }
  },
};
export const MODELS = { claude, openai };
export const testKey = (id, key) => MODELS[id].models(key).catch((e) => { throw tidy(e, MODELS[id].by); });
