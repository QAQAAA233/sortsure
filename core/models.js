// Talking to the models. `run(modelId, input)` is env.AI.run inside the Worker and a REST call in the
// evaluation harness. Nothing here decides what is right: it asks, parses, and reports usage.

export const MODELS = {
  text: { id: '@cf/google/gemma-4-26b-a4b-it', extra: { chat_template_kwargs: { enable_thinking: false } } },
  vision: { id: '@cf/google/gemma-4-26b-a4b-it', extra: { chat_template_kwargs: { enable_thinking: false } } },
};

export class ModelError extends Error {
  constructor(message, code = 'MODEL') { super(message); this.code = code; }
}

/** Pull the first JSON object out of a model answer (tolerates code fences and prose around it). */
export function parseJsonLoose(text) {
  const s = String(text ?? '');
  const start = s.indexOf('{');
  if (start < 0) throw new ModelError('The model did not return JSON.', 'BAD_JSON');
  let depth = 0; let inStr = false; let esc = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(s.slice(start, i + 1)); } catch { throw new ModelError('The model returned broken JSON.', 'BAD_JSON'); }
    }
  }
  throw new ModelError('The model returned incomplete JSON.', 'BAD_JSON');
}

export function textOf(res) {
  const c = res?.choices?.[0];
  if (c) return c.message?.content ?? '';
  return typeof res?.response === 'string' ? res.response : '';
}

/**
 * Make the model object the judge uses. `usage` is told about every call so a caller can meter neurons.
 */
export function createModel({ run, onUsage = () => {}, temperature = 0.1, timeoutMs = 60_000 }) {
  // A garbled answer (not JSON) is asked again, a little warmer, up to three times in all.
  async function call(kind, messages, maxTokens) {
    let last;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await callOnce(kind, messages, maxTokens, temperature + attempt * 0.25); } catch (e) { last = e; if (e.code !== 'BAD_JSON') throw e; }
    }
    throw last;
  }

  async function callOnce(kind, messages, maxTokens, temp) {
    const cfg = MODELS[kind];
    const input = { messages, temperature: temp, max_tokens: maxTokens, ...cfg.extra };
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new ModelError('The model took too long to answer.', 'TIMEOUT')), timeoutMs); });
    try {
      const res = await Promise.race([run(cfg.id, input), timeout]);
      onUsage({ kind, model: cfg.id, usage: res?.usage ?? null });
      const raw = textOf(res);
      try { return parseJsonLoose(raw); } catch (e) { e.raw = String(raw).slice(0, 400); throw e; }
    } catch (e) {
      if (e instanceof ModelError) throw e;
      throw new ModelError(String(e?.message ?? e).slice(0, 200), 'API');
    } finally { clearTimeout(timer); }
  }

  return {
    async observe(messages) { return call('vision', messages, 700); },
    async choose(messages) { return call('text', messages, 1000); },
    async inspect(messages) { return call('vision', messages, 60); },
  };
}
