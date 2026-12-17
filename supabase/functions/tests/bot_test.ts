import { assert, assertEquals } from 'jsr:@std/assert@1';
import { handleMessage, handleStatus, runDue, TEMPLATE_DAILY } from '../_shared/bot.ts';
import { portions } from '../_shared/plans.ts';
import { fakeCtx } from './fakes.ts';

const PHONE = '2348012345678'; // Lagos, UTC+1
let n = 0;
const say = (ctx: Parameters<typeof handleMessage>[0], text: string, reply?: string) =>
  handleMessage(ctx, { id: `in.${++n}`, from: PHONE, name: 'Ruth Ade', ...(reply ? { reply } : { text }) });

async function signedUp(start = '2026-12-17T04:00:00Z') {
  const f = fakeCtx(start);
  await say(f.ctx, 'Hi');
  await say(f.ctx, '', 'PLAN:bible');
  await say(f.ctx, '', 'TIME:06:30');
  f.wa.clear();
  return f;
}

Deno.test('sign-up: hi, pick a plan, pick a time', async () => {
  const { ctx, store, wa } = fakeCtx('2026-12-17T04:00:00Z');
  await say(ctx, 'Hi');
  assertEquals(wa.sent[0].kind, 'list');
  assertEquals(store.subs[0].status, 'pending');
  assertEquals(store.subs[0].tz, 'Africa/Lagos');
  await say(ctx, '', 'PLAN:gospels');
  assertEquals(store.subs[0].plan_id, 'gospels');
  assertEquals(wa.sent[1].kind, 'list'); // times
  await say(ctx, '7:15'); // typed time
  const s = store.subs[0];
  assertEquals(s.status, 'active');
  assertEquals(s.send_time, '07:15');
  assert(s.opted_in_at);
  assertEquals(s.next_send_at, '2026-12-17T06:15:00.000Z'); // 7:15 in Lagos
  assertEquals(wa.sent[2].kind, 'image'); // welcome card
  assert((wa.sent[2] as { caption: string }).caption.includes('Peace to you, Ruth'));
});

Deno.test('daily reading outside the reply window: template, then Continue sends every remaining verse', async () => {
  const { ctx, store, wa, setNow } = await signedUp();
  setNow('2026-12-18T05:30:00Z'); // next morning, more than 24h after the last message
  const r = await runDue(ctx);
  assertEquals(r.sent, 1);
  const t = wa.sent[0];
  assert(t.kind === 'template');
  assertEquals(t.name, TEMPLATE_DAILY);
  assertEquals(t.body[0], 'Ruth');
  assertEquals(t.body[1], 'Genesis 1-3');
  assert(t.body[2].startsWith('*1* In the beginning'));
  assert(t.image?.startsWith('https://cards.test/reading'));
  assertEquals(store.subs[0].position, 1);
  assertEquals(store.subs[0].next_send_at, '2026-12-19T05:30:00.000Z');

  // nothing more until tomorrow
  wa.clear();
  assertEquals((await runDue(ctx)).sent, 0);

  await say(ctx, '', 'CONTINUE');
  const texts = wa.sent.filter((m) => m.kind === 'text').map((m) => (m as { body: string }).body);
  const all = [t.body[2], ...texts].join(' ');
  const verses = [...all.matchAll(/\*(\d+)\* /g)].length;
  assertEquals(verses, 31 + 25 + 24); // Genesis 1, 2 and 3 in full
  assertEquals(texts[0].split('\n')[0].startsWith('*Genesis 1:'), true);
  assert(texts.some((b) => b.startsWith('*Genesis 2*')));
  assert(texts.some((b) => b.startsWith('*Genesis 3*')));
  assertEquals(store.subs[0].streak, 1);
});

Deno.test('daily reading inside the reply window: the whole reading as chat messages, no template', async () => {
  const { ctx, wa, setNow } = await signedUp('2026-12-18T04:00:00Z');
  setNow('2026-12-18T05:30:00Z'); // 90 minutes after they signed up
  await runDue(ctx);
  assertEquals(wa.sent.some((m) => m.kind === 'template'), false);
  assertEquals(wa.sent[0].kind, 'image');
  const texts = wa.sent.filter((m) => m.kind === 'text').map((m) => (m as { body: string }).body);
  assertEquals([...texts.join(' ').matchAll(/\*(\d+)\* /g)].length, 80);
});

Deno.test('a read receipt counts the day and builds the streak', async () => {
  const { ctx, store, wa, setNow } = await signedUp();
  setNow('2026-12-18T05:30:00Z');
  await runDue(ctx);
  await handleStatus(ctx, wa.sent[0].id, 'read');
  assertEquals(store.subs[0].streak, 1);
  setNow('2026-12-19T05:30:00Z');
  wa.clear();
  await runDue(ctx);
  await handleStatus(ctx, wa.sent[0].id, 'read');
  assertEquals(store.subs[0].streak, 2);
  assertEquals(store.subs[0].best_streak, 2);
});

Deno.test('Start today\'s reading after sign-up sends day 1 now and day 2 tomorrow', async () => {
  const { ctx, store, wa, setNow } = await signedUp('2026-12-17T04:00:00Z');
  await say(ctx, '', 'TODAY');
  assert(wa.sent.some((m) => m.kind === 'text' && m.body.startsWith('*Genesis 1*')));
  assertEquals(store.subs[0].position, 1);
  setNow('2026-12-17T05:30:00Z'); // today's send time: already read, nothing more today
  assertEquals((await runDue(ctx)).sent, 0);
  setNow('2026-12-18T05:30:00Z');
  wa.clear();
  assertEquals((await runDue(ctx)).sent, 1);
  assertEquals(store.subs[0].today_portion, 1);
  assert(portions('bible')[1][0][1] === 3); // day 2 starts at Genesis 4
});

Deno.test('stop works at once, and start brings them back', async () => {
  const { ctx, store, wa, setNow } = await signedUp();
  await say(ctx, 'stop');
  assertEquals(store.subs[0].status, 'stopped');
  assertEquals(store.subs[0].next_send_at, null);
  setNow('2026-12-18T05:30:00Z');
  wa.clear();
  assertEquals((await runDue(ctx)).sent, 0);
  await say(ctx, 'START');
  assertEquals(store.subs[0].status, 'active');
  assert(store.subs[0].next_send_at);
});

Deno.test('verse lookups, for subscribers and for anyone', async () => {
  const { ctx, wa } = await signedUp();
  await say(ctx, 'John 3:16');
  assertEquals((wa.sent[0] as { body: string }).body, '*John 3:16*\n\nFor God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.');
  wa.clear();
  await say(ctx, 'Jhon 3 16');
  assert(wa.sent[0].kind === 'buttons' && wa.sent[0].body.includes('John 3:16'));
  const stranger = fakeCtx();
  await handleMessage(stranger.ctx, { id: 'x', from: '447700900123', text: 'Psalm 23' });
  assert((stranger.wa.sent[0] as { body: string }).body.startsWith('*Psalms 23*'));
  assertEquals(stranger.store.subs.length, 0);
});

Deno.test('menu, pause, change time and progress', async () => {
  const { ctx, store, wa } = await signedUp();
  await say(ctx, 'menu');
  assertEquals(wa.sent[0].kind, 'list');
  await say(ctx, '', 'PAUSE');
  assertEquals(store.subs[0].status, 'paused');
  await say(ctx, 'start');
  assertEquals(store.subs[0].status, 'active');
  await say(ctx, 'time 9pm');
  assertEquals(store.subs[0].send_time, '21:00');
  await say(ctx, '', 'PROGRESS');
  assert((wa.sent.at(-1) as { body: string }).body.includes('Whole Bible in a year'));
});
