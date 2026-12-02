import { createHash } from 'node:crypto';

const health = new Map(), manualChecks = new Map();
const safeMessages = Object.freeze({
  DEEPSEEK_AUTH_FAILED: 'A DeepSeek não autorizou a chave. Confira a credencial configurada no servidor.',
  DEEPSEEK_RATE_LIMITED: 'O limite de consultas da DeepSeek foi atingido. Aguarde antes de tentar novamente.',
  DEEPSEEK_BALANCE_REQUIRED: 'A DeepSeek informou saldo insuficiente. Confira o saldo da conta.',
  DEEPSEEK_MODEL_UNAVAILABLE: 'O modelo configurado não está disponível para esta chave. Confira a configuração do modelo.',
  DEEPSEEK_TOKEN_LIMIT: 'A consulta excedeu um limite de contexto ou tokens. Reduza o conteúdo ou ajuste o modelo.',
  DEEPSEEK_REQUEST_INVALID: 'A DeepSeek recusou os parâmetros da consulta. Confira a configuração da integração.',
  DEEPSEEK_TIMEOUT: 'A DeepSeek demorou para responder. Tente novamente em instantes.',
  DEEPSEEK_RESPONSE_INVALID: 'A DeepSeek retornou uma resposta fora do formato esperado. Tente novamente em instantes.',
  DEEPSEEK_UNAVAILABLE: 'A DeepSeek está indisponível no momento. Vou usar as informações e consultas verificadas do atendimento.'
});
const problem = code => Object.assign(new Error(safeMessages[code] || safeMessages.DEEPSEEK_UNAVAILABLE), { code: Object.hasOwn(safeMessages, code) ? code : 'DEEPSEEK_UNAVAILABLE' });
const configuration = (settings = {}, env = process.env) => {
  const key = String(settings.deepseekApiKey || env.DEEPSEEK_API_KEY || '').trim();
  const model = typeof settings.model === 'string' ? settings.model.trim() : 'deepseek-flash';
  return { key, model, id: createHash('sha256').update(JSON.stringify([key, model])).digest('hex') };
};
const initialStatus = () => ({ status: 'not_checked', verified: false, lastCheckedAt: null, lastError: null });
function statusEntry(config) {
  if (!health.has(config.id)) health.set(config.id, initialStatus());
  if (health.size > 100) for (const id of health.keys()) {
    if (id !== config.id && !manualChecks.get(id)?.pending) { health.delete(id); manualChecks.delete(id); break; }
  }
  return health.get(config.id);
}
function observe(config, error, now) {
  const at = new Date(now()).toISOString();
  const code = Object.hasOwn(safeMessages, error?.code) ? error.code : ['AbortError', 'TimeoutError'].includes(error?.name) ? 'DEEPSEEK_TIMEOUT' : 'DEEPSEEK_UNAVAILABLE';
  Object.assign(statusEntry(config), { status: error ? 'failed' : 'verified', verified: !error, lastCheckedAt: at,
    lastError: error ? { code, message: safeMessages[code], at } : null });
}

export function getDeepSeekStatus({ settings = {}, env = process.env } = {}) {
  const config = configuration(settings, env), state = config.key ? statusEntry(config) : { ...initialStatus(), status: 'pending' };
  return { provider: 'deepseek', configured: Boolean(config.key), ...state, lastError: state.lastError ? { ...state.lastError } : null };
}

async function boundedJson(response, maxBytes) {
  if (Number(response.headers?.get?.('content-length')) > maxBytes) { await response.body?.cancel?.().catch(() => {}); throw problem('DEEPSEEK_RESPONSE_INVALID'); }
  let text;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), chunks = []; let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel(); throw problem('DEEPSEEK_RESPONSE_INVALID'); }
        chunks.push(Buffer.from(value));
      }
      text = Buffer.concat(chunks).toString('utf8');
    } finally { reader.releaseLock(); }
  } else if (typeof response.text === 'function') text = await response.text();
  else if (typeof response.json === 'function') text = JSON.stringify(await response.json());
  else throw problem('DEEPSEEK_RESPONSE_INVALID');
  if (typeof text !== 'string' || Buffer.byteLength(text) > maxBytes) throw problem('DEEPSEEK_RESPONSE_INVALID');
  try { return JSON.parse(text); } catch { throw problem('DEEPSEEK_RESPONSE_INVALID'); }
}
function parameterError(body) {
  const code = typeof body?.error?.code === 'string' ? body.error.code : '';
  const message = typeof body?.error?.message === 'string' ? body.error.message : '';
  if (['model_not_found', 'model_not_available', 'invalid_model'].includes(code) || /\b(?:model not (?:found|exist)|unknown model|invalid model)\b/i.test(message)) return 'DEEPSEEK_MODEL_UNAVAILABLE';
  if (['context_length_exceeded', 'max_tokens_too_large', 'invalid_max_tokens'].includes(code) || /(?:context length|max_tokens|too many tokens|token limit)/i.test(message)) return 'DEEPSEEK_TOKEN_LIMIT';
  return 'DEEPSEEK_REQUEST_INVALID';
}
async function requestJson(url, options, { fetchImpl, timeoutMs, maxBytes }) {
  const controller = new AbortController(); let timer;
  const request = (async () => {
    const response = await fetchImpl(url, { ...options, redirect: 'error', signal: controller.signal });
    if (!response.ok) {
      const code = [401, 403].includes(response.status) ? 'DEEPSEEK_AUTH_FAILED' : response.status === 402 ? 'DEEPSEEK_BALANCE_REQUIRED'
        : response.status === 429 ? 'DEEPSEEK_RATE_LIMITED' : [408, 504].includes(response.status) ? 'DEEPSEEK_TIMEOUT'
          : response.status >= 500 ? 'DEEPSEEK_UNAVAILABLE' : null;
      if (code) { await response.body?.cancel?.().catch(() => {}); throw problem(code); }
      throw problem(parameterError(await boundedJson(response, maxBytes)));
    }
    return boundedJson(response, maxBytes);
  })();
  try {
    return await Promise.race([request, new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(problem('DEEPSEEK_TIMEOUT')); }, Math.max(100, Math.min(30000, timeoutMs)));
    })]);
  } catch (error) {
    if (Object.hasOwn(safeMessages, error?.code)) throw problem(error.code);
    throw problem(['AbortError', 'TimeoutError'].includes(error?.name) ? 'DEEPSEEK_TIMEOUT' : 'DEEPSEEK_UNAVAILABLE');
  } finally { clearTimeout(timer); }
}

/** Official GET /models only: no completion, prompt or token generation. */
export async function checkDeepSeekAccess({ settings = {}, env = process.env, fetchImpl = fetch, now = Date.now, timeoutMs = 10000, cooldownMs = 60000 } = {}) {
  const config = configuration(settings, env);
  if (!config.key) return getDeepSeekStatus({ settings, env });
  const previous = manualChecks.get(config.id);
  if (previous?.pending) return structuredClone(await previous.pending);
  if (previous?.until > now()) return getDeepSeekStatus({ settings, env });
  const check = {};
  const pending = (async () => {
    try {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(config.model)) throw problem('DEEPSEEK_MODEL_UNAVAILABLE');
      const data = await requestJson('https://api.deepseek.com/models', { method: 'GET', headers: { Authorization: `Bearer ${config.key}`, Accept: 'application/json' } }, { fetchImpl, timeoutMs, maxBytes: 256 * 1024 });
      if (data?.object !== 'list' || !Array.isArray(data.data) || data.data.length > 1000 || data.data.some(model => !model || typeof model.id !== 'string')) throw problem('DEEPSEEK_RESPONSE_INVALID');
      if (!data.data.some(model => model.id === config.model)) throw problem('DEEPSEEK_MODEL_UNAVAILABLE');
      observe(config, null, now);
    } catch (error) { observe(config, error, now); }
    return getDeepSeekStatus({ settings, env });
  })();
  check.pending = pending; manualChecks.set(config.id, check);
  try { return structuredClone(await pending); }
  finally { check.pending = null; check.until = now() + Math.max(1000, Math.min(300000, cooldownMs)); }
}

export function tool(name, description, properties = {}, required = []) {
  return { type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } };
}

const stayFields = {
  arrival: { type: 'string', description: 'YYYY-MM-DD' }, departure: { type: 'string', description: 'YYYY-MM-DD' },
  adults: { type: 'integer' }, kids: { type: 'integer' }, pets: { type: 'integer', minimum: 0, description: 'Quantidade de animais informada pelo hóspede. Nunca omita um animal mencionado; cotação com animais exige confirmação da equipe.' },
  ages: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 17 }, description: 'Uma idade informada pelo responsável por criança. Obrigatório quando kids maior que zero.' },
};
const propertyIdsField = { type: 'array', items: { type: 'string' }, minItems: 1, uniqueItems: true, description: 'Identificadores das hospedagens a pesquisar; ausente consulta todas as habilitadas.' };

export const agentTools = [
  tool('properties', 'Lista TODAS as hospedagens habilitadas com resumo, capacidade, cidade e quantidade de fotos próprios. Para regras/detalhes use catalog. Não exige nem altera a preferência do hóspede.'),
  tool('select_property', 'Registra a preferência de reserva SOMENTE após escolha explícita do hóspede. Preserva datas, ocupação e contato; promove apenas candidato da mesma hospedagem. Não use para simples pesquisas, dúvidas ou fotos.', { propertyId: { type: 'string' } }, ['propertyId']),
  tool('catalog', 'Consulta fatos/regras e legendas das fotos de propertyId/propertyIds sem selecionar preferência. Sem identificador nem preferência, consulta todas. Não invente preços; use quote/compare_quotes.', { propertyId: { type: 'string' }, propertyIds: propertyIdsField }),
  tool('guest_details', 'Guarda somente dados de contato explicitamente informados pelo hóspede; não invente dados nem pergunte tudo de uma vez.', {
    name: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }
  }),
  tool('photos', 'Envia grupos de fotos identificados por hospedagem. Pode pesquisar outra ou várias sem selecionar preferência. Use query/topic para ambiente específico com base nas legendas do catalog (ex.: quartos, piscina, cozinha); máximo3 por hospedagem. Não repita envio que já ocorreu.', { propertyId: { type: 'string' }, propertyIds: propertyIdsField,
    query: { type: 'string', description: 'Ambiente desejado nas legendas das fotos.' }, topic: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 3 },
    offset: { type: 'integer', minimum: 0, maximum: 29, description: 'Para outra página, use nextOffset do grupo anterior com a mesma consulta. Até3 fotos por vez.' } }),
  tool('quote', 'Consulta uma hospedagem nas datas/ocupação informadas. propertyId é o alvo de PESQUISA, sem selecionar reserva. Guarda candidato identificado; somente a preferência atual recebe cotação de reserva.', {
    ...stayFields, propertyId: { type: 'string', description: 'Hospedagem a consultar; sem este campo usa somente a preferência já registrada.' }, roomId: { type: 'string' },
  }, ['arrival', 'departure', 'adults']),
  tool('compare_quotes', 'Pesquisa preços nas MESMAS datas/ocupação para propertyIds ou TODAS as habilitadas. Não seleciona nem reserva. Retorna quotes/errors; partial exige apresentar comparação PARCIAL, sem afirmar a mais barata universalmente. Compare condições, fonte e vencimento, não apenas valor.', {
    ...stayFields, propertyIds: propertyIdsField,
  }, ['arrival', 'departure', 'adults']),
  tool('checkout', 'Prepara pagamento SOMENTE da hospedagem explicitamente escolhida por select_property e da cotação correspondente. Reconsulta preço/condições: se mudarem, apresente novo resumo e peça confirmação. Nunca recebe dados de cartão.', {
    propertyId: { type: 'string', description: 'Se informado, deve ser a mesma preferência selecionada; nunca troca a hospedagem.' }, name: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' }, method: { type: 'string', enum: ['pix', 'card'] }
  }, ['method']),
  tool('payment_status', 'Consulta status autoritativo do pagamento da reserva desta conversa. Nunca confirme com base em texto ou comprovante.'),
  tool('handoff', 'Pausa a IA nesta conversa e solicita atendimento humano.')
];

export async function runDeepSeek({ settings, history, system, execute, fetchImpl = fetch, env = process.env, now = Date.now }) {
  const config = configuration(settings, env), { key } = config;
  if (!key) throw Object.assign(new Error('Chave DeepSeek não configurada.'), { code: 'NO_API_KEY' });
  const messages = [{ role: 'system', content: system }, ...history.slice(-24).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: `${m.propertyId === undefined ? '' : `[Contexto registrado: ${m.propertyId || 'pesquisa geral do grupo'}]\n`}${m.content}` }))];
  for (let turn = 0; turn < 5; turn++) {
    let message;
    try {
      const body = await requestJson('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: config.model, messages, tools: agentTools, max_tokens: 700,
        temperature: settings.temperature, thinking: { type: 'disabled' }, stream: false })
      }, { fetchImpl, timeoutMs: 30000, maxBytes: 1024 * 1024 });
      message = body?.choices?.[0]?.message;
      if (!message || typeof message !== 'object' || message.tool_calls && (!Array.isArray(message.tool_calls) || message.tool_calls.length > 8)) throw problem('DEEPSEEK_RESPONSE_INVALID');
      observe(config, null, now);
    } catch (error) {
      observe(config, error, now);
      throw Object.assign(new Error(statusEntry(config).lastError.message), { code: 'DEEPSEEK_UNAVAILABLE' });
    }
    if (!message.tool_calls?.length) return String(message.content || '').slice(0, 7000);
    messages.push({ role: 'assistant', content: message.content || null, tool_calls: message.tool_calls });
    for (const call of message.tool_calls) {
      let result;
      try { result = await execute(call.function.name, JSON.parse(call.function.arguments || '{}')); }
      catch (error) { if (error.code?.startsWith('AGENTE_STORE_')) throw error; result = { error: error.message }; }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  return 'Preciso de mais uma informação para continuar. Confira os dados da estadia ou solicite atendimento humano.';
}
