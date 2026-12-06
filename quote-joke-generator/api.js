import { normalizeQuote, splitIntoChunks, decodeEntities } from './utils.js';

const TIMEOUT_MS = 8000;

// Цитаты: DummyJSON, limit=0 возвращает всю коллекцию одним запросом.
const QUOTES_URL = 'https://dummyjson.com/quotes?limit=0';
/** GET-запрос с таймаутом, проверкой статуса и разбором JSON. */
async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('превышено время ожидания');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllQuotes() {
  const data = await fetchJson(QUOTES_URL);
  const quotes = (data.quotes || []).map(normalizeQuote).filter(Boolean);
  if (!quotes.length) throw new Error('API вернул пустой список');
  return quotes;
}

// Перевод на русский: MyMemory Translation API (бесплатно, без ключа).
const TRANSLATE_URL = 'https://api.mymemory.translated.net/get';

export async function translateToRussian(text) {
  const parts = splitIntoChunks(text);
  const result = [];
  for (const part of parts) {
    const url = `${TRANSLATE_URL}?q=${encodeURIComponent(part)}&langpair=${encodeURIComponent('en|ru')}`;
    const data = await fetchJson(url);
    const translated = data.responseData && data.responseData.translatedText;
    const bad =
      data.quotaFinished ||
      Number(data.responseStatus) !== 200 ||
      typeof translated !== 'string' ||
      !translated.trim() ||
      /MYMEMORY WARNING|INVALID/i.test(translated);
    if (bad) throw new Error('перевод недоступен');
    result.push(decodeEntities(translated.trim()));
  }
  return result.join(' ');
}
