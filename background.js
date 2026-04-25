/**
 * Background Service Worker
 * Gerencia chamadas à API do LanguageTool, cache e rate limiting.
 */

// ── Configuração ──────────────────────────────────────────
const API_URL = 'https://api.languagetool.org/v2/check';
const RATE_LIMIT = 18; // requests por minuto (margem de segurança, limite real é 20)
const CACHE_TTL = 5 * 60 * 1000; // 5 minutos

// ── Estado ────────────────────────────────────────────────
const cache = new Map();
const requestTimestamps = [];

// ── Rate Limiter ──────────────────────────────────────────
function canMakeRequest() {
  const now = Date.now();
  // Remove timestamps mais antigos que 1 minuto
  while (requestTimestamps.length > 0 && requestTimestamps[0] < now - 60000) {
    requestTimestamps.shift();
  }
  return requestTimestamps.length < RATE_LIMIT;
}

function recordRequest() {
  requestTimestamps.push(Date.now());
}

// ── Cache ─────────────────────────────────────────────────
function getCached(text, language) {
  const key = `${language}:${text}`;
  const entry = cache.get(key);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL) {
    return entry.data;
  }
  if (entry) {
    cache.delete(key);
  }
  return null;
}

function setCache(text, language, data) {
  const key = `${language}:${text}`;
  // Limita o cache a 100 entradas
  if (cache.size > 100) {
    const firstKey = cache.keys().next().value;
    cache.delete(firstKey);
  }
  cache.set(key, { data, timestamp: Date.now() });
}

// ── API do LanguageTool ───────────────────────────────────
async function checkText(text, language = 'pt-BR') {
  // Verificar cache primeiro
  const cached = getCached(text, language);
  if (cached) {
    return { success: true, matches: cached, fromCache: true };
  }

  // Verificar rate limit
  if (!canMakeRequest()) {
    return { success: false, error: 'rate_limit', message: 'Limite de requisições atingido. Aguarde um momento.' };
  }

  // Carregar dicionário pessoal para filtrar
  const personalDict = await getPersonalDictionary();

  try {
    recordRequest();

    const params = new URLSearchParams({
      text: text,
      language: language,
      enabledOnly: 'false',
    });

    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!response.ok) {
      throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    // Filtrar palavras do dicionário pessoal
    const filteredMatches = data.matches.filter(match => {
      // Se o erro é uma palavra específica, verificar se está no dicionário pessoal
      const errorText = text.substring(match.offset, match.offset + match.length).toLowerCase();
      return !personalDict.includes(errorText);
    });

    // Salvar no cache
    setCache(text, language, filteredMatches);

    return { success: true, matches: filteredMatches, fromCache: false };
  } catch (error) {
    console.error('[Corretor] Erro na API:', error);
    return { success: false, error: 'api_error', message: error.message };
  }
}

// ── Dicionário Pessoal ────────────────────────────────────
async function getPersonalDictionary() {
  const result = await chrome.storage.local.get('personalDictionary');
  return result.personalDictionary || [];
}

async function addToDictionary(word) {
  const dict = await getPersonalDictionary();
  const normalizedWord = word.toLowerCase().trim();
  if (!dict.includes(normalizedWord)) {
    dict.push(normalizedWord);
    await chrome.storage.local.set({ personalDictionary: dict });
  }
  return dict;
}

async function removeFromDictionary(word) {
  const dict = await getPersonalDictionary();
  const normalizedWord = word.toLowerCase().trim();
  const updated = dict.filter(w => w !== normalizedWord);
  await chrome.storage.local.set({ personalDictionary: updated });
  return updated;
}

// ── Configurações ─────────────────────────────────────────
async function getSettings() {
  const defaults = {
    enabled: true,
    language: 'pt-BR',
    checkSpelling: true,
    checkGrammar: true,
    checkStyle: true,
    debounceMs: 800,
  };
  const result = await chrome.storage.local.get('settings');
  return { ...defaults, ...result.settings };
}

async function updateSettings(newSettings) {
  const current = await getSettings();
  const updated = { ...current, ...newSettings };
  await chrome.storage.local.set({ settings: updated });
  return updated;
}

// ── Listener de Mensagens ─────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { action, data } = message;

  switch (action) {
    case 'checkText':
      checkText(data.text, data.language).then(sendResponse);
      return true; // Indica resposta assíncrona

    case 'addToDictionary':
      addToDictionary(data.word).then(dict => {
        sendResponse({ success: true, dictionary: dict });
      });
      return true;

    case 'removeFromDictionary':
      removeFromDictionary(data.word).then(dict => {
        sendResponse({ success: true, dictionary: dict });
      });
      return true;

    case 'getDictionary':
      getPersonalDictionary().then(dict => {
        sendResponse({ success: true, dictionary: dict });
      });
      return true;

    case 'getSettings':
      getSettings().then(settings => {
        sendResponse({ success: true, settings });
      });
      return true;

    case 'updateSettings':
      updateSettings(data.settings).then(settings => {
        sendResponse({ success: true, settings });
      });
      return true;

    default:
      sendResponse({ success: false, error: 'unknown_action' });
  }
});

// ── Inicialização ─────────────────────────────────────────
chrome.runtime.onInstalled.addListener(async () => {
  // Configurações padrão
  const settings = await getSettings();
  await chrome.storage.local.set({ settings });
  console.log('[Corretor] Extensão instalada com sucesso!');
});
