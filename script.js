import { fetchAllQuotes, translateToRussian } from './api.js';
import { FALLBACK_QUOTES } from './fallback.js';
import { pickUnseen, itemToText, parseStoredList, toggleFavorite, isFavorite } from './utils.js';

const KEYS = { seen: 'qj_seen_quote_v1', favs: 'qj_favorites_v1' };
const RETRY_API_AFTER_MS = 60000;
const PLACEHOLDER = 'Нажмите «Новая цитата», чтобы получить первую цитату.';

const $ = (id) => document.getElementById(id);
const el = {
  card: $('generator'),
  status: $('status'),
  text: $('text'),
  author: $('author'),
  btnNew: $('btn-new'),
  btnCopy: $('btn-copy'),
  btnFav: $('btn-fav'),
  favList: $('fav-list'),
  favEmpty: $('fav-empty'),
  btnClearFav: $('btn-clear-fav'),
};

/* ---------- localStorage (с защитой от ошибок) ---------- */
function load(key) {
  try { return parseStoredList(localStorage.getItem(key)); } catch { return []; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* хранилище недоступно */ }
}

/* ---------- состояние ---------- */
const state = {
  loading: false,
  current: null,
  pool: [],
  seen: new Set(load(KEYS.seen)),
  apiFailed: false,
  apiError: '',
  triedAt: 0,
  favs: load(KEYS.favs).filter((f) => f && f.type === 'quote'), // старые записи других типов отбрасываем
};

/* ---------- получение данных ---------- */
async function ensureQuotes() {
  if (state.pool.length > 0 && !state.apiFailed) return;
  if (state.apiFailed && Date.now() - state.triedAt < RETRY_API_AFTER_MS) return;
  state.triedAt = Date.now();
  try {
    state.pool = await fetchAllQuotes();
    state.apiFailed = false;
  } catch (error) {
    state.apiFailed = true;
    state.apiError = error.message;
    state.pool = FALLBACK_QUOTES.map((q) => ({ ...q }));
  }
}

async function getNext() {
  await ensureQuotes();
  const last = state.current;
  const { item, reset } = pickUnseen(state.pool, state.seen, Math.random, last ? last.id : null);
  if (!item) throw new Error('нет данных для показа');
  if (reset) state.seen.clear();
  state.seen.add(item.id);
  save(KEYS.seen, [...state.seen]);
  return { item, reset };
}

/* ---------- перевод на русский ---------- */
const translationCache = new Map();
let translatorPausedUntil = 0;

async function translateCached(text) {
  if (translationCache.has(text)) return translationCache.get(text);
  const translated = await translateToRussian(text);
  translationCache.set(text, translated);
  return translated;
}

async function localize(item) {
  if (item.source === 'local') return { item, translated: true }; // встроенные цитаты уже на русском
  if (Date.now() < translatorPausedUntil) return { item, translated: false };
  try {
    return { item: { ...item, text: await translateCached(item.text) }, translated: true };
  } catch {
    translatorPausedUntil = Date.now() + 60000; // не долбим сервис минуту после сбоя
    return { item, translated: false };
  }
}

/* ---------- отрисовка ---------- */
function showStatus(message, kind = 'info') {
  el.status.textContent = message;
  el.status.className = `status is-${kind}`;
  el.status.hidden = false;
}
function clearStatus() {
  el.status.hidden = true;
  el.status.textContent = '';
}

function renderCurrent() {
  const item = state.current;
  if (!item) {
    el.text.textContent = PLACEHOLDER;
    el.text.classList.add('is-placeholder');
    el.author.hidden = true;
    el.btnCopy.disabled = true;
    el.btnFav.disabled = true;
    updateFavButton(null);
    return;
  }
  el.text.classList.remove('is-placeholder');
  el.text.textContent = item.text;
  el.author.hidden = false;
  el.author.textContent = item.author;
  el.btnCopy.disabled = false;
  el.btnFav.disabled = false;
  updateFavButton(item);
}

function updateFavButton(item) {
  const on = Boolean(item) && isFavorite(state.favs, item.id);
  el.btnFav.setAttribute('aria-pressed', String(on));
  el.btnFav.classList.toggle('is-on', on);
  el.btnFav.textContent = on ? '★ В избранном' : '☆ В избранное';
}

function renderFavorites() {
  el.favList.innerHTML = '';
  el.favEmpty.hidden = state.favs.length > 0;
  el.btnClearFav.hidden = state.favs.length === 0;
  state.favs.forEach((fav) => {
    const li = document.createElement('li');
    li.className = 'fav-item';

    const p = document.createElement('p');
    p.className = 'fav-text';
    p.textContent = itemToText(fav);
    li.appendChild(p);

    const actions = document.createElement('div');
    actions.className = 'fav-actions';

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn';
    copy.textContent = 'Копировать';
    copy.addEventListener('click', () => copyWithFeedback(copy, itemToText(fav), 'Копировать'));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn';
    remove.textContent = 'Удалить';
    remove.addEventListener('click', () => {
      state.favs = state.favs.filter((f) => f.id !== fav.id);
      save(KEYS.favs, state.favs);
      renderFavorites();
      updateFavButton(state.current);
    });

    actions.append(copy, remove);
    li.appendChild(actions);
    el.favList.appendChild(li);
  });
}

/* ---------- действия ---------- */
function setLoading(on) {
  state.loading = on;
  el.card.setAttribute('aria-busy', String(on));
  el.btnNew.disabled = on;
  el.btnNew.textContent = on ? 'Загрузка…' : 'Новая цитата';
}

async function generate() {
  if (state.loading) return;
  setLoading(true);
  clearStatus();
  try {
    const { item: picked, reset } = await getNext();
    const { item, translated } = await localize(picked);
    state.current = item;
    renderCurrent();
    if (item.source === 'local') {
      showStatus(`API недоступен (${state.apiError || 'нет связи'}). Показана цитата из встроенного набора.`, 'warn');
    } else if (!translated) {
      showStatus('Перевод на русский сейчас недоступен, показан оригинал на английском.', 'warn');
    } else if (reset) {
      showStatus('Все цитаты показаны, список начат заново.', 'info');
    }
  } catch (error) {
    showStatus(`Не удалось получить данные: ${error.message}. Попробуйте ещё раз.`, 'error');
  } finally {
    setLoading(false);
  }
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(area);
  if (!ok) throw new Error('copy failed');
}

async function copyWithFeedback(button, text, defaultLabel) {
  try {
    await copyText(text);
    button.textContent = 'Скопировано ✓';
  } catch {
    button.textContent = 'Не удалось скопировать';
  }
  setTimeout(() => { button.textContent = defaultLabel; }, 1600);
}

/* ---------- события ---------- */
el.btnNew.addEventListener('click', generate);
el.btnCopy.addEventListener('click', () => {
  if (state.current) copyWithFeedback(el.btnCopy, itemToText(state.current), 'Копировать');
});
el.btnFav.addEventListener('click', () => {
  if (!state.current) return;
  state.favs = toggleFavorite(state.favs, state.current).list;
  save(KEYS.favs, state.favs);
  renderFavorites();
  updateFavButton(state.current);
});
el.btnClearFav.addEventListener('click', () => {
  state.favs = [];
  save(KEYS.favs, state.favs);
  renderFavorites();
  updateFavButton(state.current);
});

renderCurrent();
renderFavorites();
