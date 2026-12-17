import { assert, assertEquals } from 'jsr:@std/assert@1';
import { VERSES } from '../_shared/bible.ts';
import { chapterMessages, introVerses, MAX_INTRO, MAX_TEXT } from '../_shared/format.ts';
import { MemoryStore } from './fakes.ts';

const store = new MemoryStore();
const len = (b: number, c: number) => VERSES[b][c - 1];

Deno.test('every verse of a long chapter arrives, in order, within the message limit', async () => {
  const ps119 = await store.chapters(18, 119, 119); // the longest chapter
  const msgs = chapterMessages(ps119, len);
  assert(msgs.length > 1);
  for (const m of msgs) assert(m.length <= MAX_TEXT);
  assert(msgs[0].startsWith('*Psalms 119*'));
  const nums = msgs.join('\n\n').match(/^\*(\d+)\*/gm)!.map((s) => +s.slice(1, -1));
  assertEquals(nums, ps119.map((v) => v.verse));
});

Deno.test('each chapter starts its own message', async () => {
  const gen = await store.chapters(0, 1, 3);
  const msgs = chapterMessages(gen, len);
  assertEquals(msgs.filter((m) => m.startsWith('*Genesis')).map((m) => m.split('\n')[0]), ['*Genesis 1*', '*Genesis 2*', '*Genesis 3*']);
  // Genesis 1 is a little over the limit: two balanced parts, not 29 verses and then 2
  const [a, b] = msgs;
  assert(b.startsWith('*1') === true);
  assert(Math.abs(a.length - b.length) < 1200, `${a.length} vs ${b.length}`);
});

Deno.test('the template intro is one line of whole verses', async () => {
  const gen = await store.chapters(0, 1, 1);
  const intro = introVerses(gen);
  assert(!intro.text.includes('\n'));
  assert(intro.text.length <= MAX_INTRO);
  assert(intro.text.startsWith('*1* In the beginning'));
  assert(intro.count >= 3);
});
