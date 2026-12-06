// Чистые функции без обращения к DOM и сети: их легко тестировать в Node.js.

/** Простой хеш строки для запасного идентификатора, если у записи нет id. */
export function hashText(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

/** Приводит ответ DummyJSON к единому формату. Возвращает null для некорректных данных. */
export function normalizeQuote(raw) {
  if (!raw || typeof raw.quote !== 'string' || !raw.quote.trim()) return null;
  const text = raw.quote.trim();
  return {
    id: `quote-${raw.id ?? hashText(text)}`,
    type: 'quote',
    text,
    author: (typeof raw.author === 'string' && raw.author.trim()) || 'Неизвестный автор',
    source: 'DummyJSON',
  };
}

/**
 * Выбирает случайную запись, которая ещё не показывалась.
 * Если показаны все записи, просит сбросить список (reset = true) и не выдаёт
 * ту же запись, что была показана последней.
 */
export function pickUnseen(pool, seen, rng = Math.random, lastId = null) {
  if (!pool.length) return { item: null, reset: false };
  let candidates = pool.filter((item) => !seen.has(item.id));
  let reset = false;
  if (!candidates.length) {
    reset = true;
    candidates = pool.filter((item) => item.id !== lastId);
    if (!candidates.length) candidates = pool;
  }
  const index = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  return { item: candidates[index], reset };
}

/** Текст для копирования в буфер обмена: «цитата» — автор. */
export function itemToText(item) {
  if (!item) return '';
  return `«${item.text}» — ${item.author}`;
}

/** Безопасно разбирает JSON из localStorage; при ошибке возвращает пустой массив. */
export function parseStoredList(raw) {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function isFavorite(list, id) {
  return list.some((entry) => entry.id === id);
}

/** Добавляет запись в избранное или убирает её. Возвращает новый массив и флаг added. */
export function toggleFavorite(list, item, now = Date.now()) {
  if (isFavorite(list, item.id)) {
    return { list: list.filter((entry) => entry.id !== item.id), added: false };
  }
  return { list: [{ ...item, savedAt: now }, ...list], added: true };
}

/** Разбивает длинный текст на части (по предложениям) не длиннее max символов: у API перевода лимит на запрос. */
export function splitIntoChunks(text, max = 450) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];
  const sentences = clean.match(/[^.!?]+[.!?]*\s*/g) || [clean];
  const chunks = [];
  let current = '';
  const push = () => { if (current.trim()) chunks.push(current.trim()); current = ''; };
  for (const sentence of sentences) {
    if (sentence.length > max) {
      push();
      let part = '';
      for (const word of sentence.split(/\s+/)) {
        if ((part + ' ' + word).trim().length > max) { chunks.push(part.trim()); part = word; }
        else part = (part + ' ' + word).trim();
      }
      if (part) chunks.push(part.trim());
    } else if ((current + sentence).length > max) {
      push();
      current = sentence;
    } else {
      current += sentence;
    }
  }
  push();
  return chunks;
}

/** API перевода иногда отдаёт HTML-сущности (&#39; &quot;): превращаем их в обычные символы. */
export function decodeEntities(text) {
  return String(text)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
