import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeQuote, pickUnseen, itemToText,
  parseStoredList, toggleFavorite, isFavorite, splitIntoChunks, decodeEntities,
} from './utils.js';

test('normalizeQuote приводит ответ DummyJSON к единому формату', () => {
  const q = normalizeQuote({ id: 7, quote: '  Hello  ', author: ' Bob ' });
  assert.deepEqual(q, { id: 'quote-7', type: 'quote', text: 'Hello', author: 'Bob', source: 'DummyJSON' });
});

test('normalizeQuote подставляет автора по умолчанию и отбрасывает мусор', () => {
  assert.equal(normalizeQuote({ id: 1, quote: 'x' }).author, 'Неизвестный автор');
  assert.equal(normalizeQuote({ id: 1, quote: '   ' }), null);
  assert.equal(normalizeQuote(null), null);
});

test('pickUnseen никогда не возвращает уже показанную запись', () => {
  const pool = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const seen = new Set();
  const shown = [];
  for (let i = 0; i < pool.length; i++) {
    const { item, reset } = pickUnseen(pool, seen, Math.random);
    assert.equal(reset, false);
    assert.ok(!seen.has(item.id));
    seen.add(item.id);
    shown.push(item.id);
  }
  assert.equal(new Set(shown).size, 3);
});

test('pickUnseen просит сброс, когда всё показано, и не повторяет последнюю запись', () => {
  const pool = [{ id: 'a' }, { id: 'b' }];
  const seen = new Set(['a', 'b']);
  for (let i = 0; i < 20; i++) {
    const { item, reset } = pickUnseen(pool, seen, Math.random, 'a');
    assert.equal(reset, true);
    assert.equal(item.id, 'b');
  }
});

test('pickUnseen работает с пустым и одноэлементным пулом', () => {
  assert.deepEqual(pickUnseen([], new Set()), { item: null, reset: false });
  const one = [{ id: 'x' }];
  assert.equal(pickUnseen(one, new Set(['x']), Math.random, 'x').item.id, 'x');
});

test('itemToText форматирует цитату вместе с автором', () => {
  assert.equal(itemToText({ text: 'Hi', author: 'Me' }), '«Hi» — Me');
  assert.equal(itemToText(null), '');
});

test('parseStoredList устойчив к повреждённым данным', () => {
  assert.deepEqual(parseStoredList(null), []);
  assert.deepEqual(parseStoredList('{oops'), []);
  assert.deepEqual(parseStoredList('{"a":1}'), []);
  assert.deepEqual(parseStoredList('["a","b"]'), ['a', 'b']);
});

test('toggleFavorite добавляет и удаляет запись', () => {
  const item = { id: 'quote-1', text: 'x' };
  const added = toggleFavorite([], item, 123);
  assert.equal(added.added, true);
  assert.equal(added.list[0].savedAt, 123);
  assert.equal(isFavorite(added.list, 'quote-1'), true);
  const removed = toggleFavorite(added.list, item);
  assert.equal(removed.added, false);
  assert.deepEqual(removed.list, []);
});

test('splitIntoChunks не режет короткий текст и делит длинный по предложениям', () => {
  assert.deepEqual(splitIntoChunks('Hello world.'), ['Hello world.']);
  assert.deepEqual(splitIntoChunks('   '), []);
  const long = 'First sentence here. Second sentence here. Third sentence here.';
  const chunks = splitIntoChunks(long, 30);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length <= 30));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), long);
});

test('splitIntoChunks делит одно очень длинное предложение по словам', () => {
  const chunks = splitIntoChunks('word '.repeat(40).trim(), 50);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 50));
});

test('decodeEntities превращает сущности в символы', () => {
  assert.equal(decodeEntities('It&#39;s &quot;fine&quot; &amp; ok'), 'It\'s "fine" & ok');
});
