import assert from 'node:assert/strict';
import test from 'node:test';
import { generate_flashcards } from '../dist/modules/study/flashcard-generation.js';

const card = index => ({ question: `Question ${index}`, answer: `Answer ${index}` });
const deck = count => JSON.stringify({ cards: Array.from({ length: count }, (_, index) => card(index)) });

test('flashcard generation requires at least ten topic-specific cards', async () => {
  let calls = 0;
  const ask = async (system, topic, _env, history, format, _signal, validate) => {
    calls++;
    assert.equal(topic, 'Photosynthesis');
    assert.deepEqual(history, []);
    assert.equal(format.properties.cards.type, 'array');
    assert.match(system, /10 to 15 distinct cards/);
    const raw = deck(10);
    assert.equal(validate(raw), true);
    return raw;
  };
  const cards = await generate_flashcards('  Photosynthesis  ', ask);
  assert.equal(calls, 1);
  assert.equal(cards.length, 10);
  assert.deepEqual(cards[0], { question: 'Question 0', answer: 'Answer 0', tag: 'Photosynthesis' });
  assert.ok(cards.every(item => item.tag === 'Photosynthesis'));
});

test('flashcard generation retries once and rejects decks below ten', async () => {
  let calls = 0;
  const retry = async () => (++calls === 1 ? deck(9) : deck(12));
  const cards = await generate_flashcards('Cell division', retry);
  assert.equal(calls, 2);
  assert.equal(cards.length, 12);

  let failed_calls = 0;
  const short = async () => { failed_calls++; return deck(9); };
  await assert.rejects(generate_flashcards('Cell division', short), /invalid flashcard response/);
  assert.equal(failed_calls, 2);
});
