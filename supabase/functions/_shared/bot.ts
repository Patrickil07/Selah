// Selah's WhatsApp conversation: sign-up, the daily reading, Continue reading, lookups and commands.
import { groupOf, NAMES, parseReference, passageName, suggestReference, VERSES, type Passage } from './bible.ts';
import { chapterMessages, introVerses, keyVerse, passageMessages, type Verse } from './format.ts';
import { planOf, PLANS, portionName, portionPassages, portions } from './plans.ts';
import type { Store, Subscriber } from './store.ts';
import { addDays, guessZone, localDate, nextSendAt, parseTime, showTime, validZone } from './time.ts';
import type { WhatsApp } from './whatsapp.ts';

export interface Card { v: 'reading' | 'night' | 'streak' | 'welcome' | 'milestone'; t: string; k?: string; q?: string; r?: string; g?: string }

export interface Ctx {
  store: Store;
  wa: WhatsApp;
  /** Public URL of a picture card (the card function). */
  card: (c: Card) => Promise<string>;
  now: () => Date;
  /** Optional link for the Listen button (narration). */
  listenUrl?: string;
}

/** An incoming WhatsApp message, flattened from the webhook. */
export interface Inbound {
  id: string;
  from: string;
  name?: string;
  text?: string;   // typed text
  reply?: string;  // id of a tapped button or list row, or a template button's payload
}

export const TEMPLATE_DAILY = 'selah_daily_reading';
const WINDOW_MS = 24 * 3600e3 - 15 * 60e3; // WhatsApp's 24-hour reply window, less a safety margin
const chapterLen = (b: number, c: number) => VERSES[b][c - 1];
const first = (s: Subscriber) => (s.name ?? '').split(' ')[0] || 'friend';
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const windowOpen = (s: Subscriber, now: Date) =>
  !!s.last_inbound_at && now.getTime() - new Date(s.last_inbound_at).getTime() < WINDOW_MS;

async function versesOf(ctx: Ctx, passages: Passage[]): Promise<Verse[]> {
  const out: Verse[] = [];
  for (const p of passages) {
    const vs = await ctx.store.chapters(p.book, p.c1, p.c2);
    out.push(...vs.filter((v) => (v.chapter > p.c1 || v.verse >= p.v1) && (v.chapter < p.c2 || v.verse <= p.v2)));
  }
  return out;
}

/** The next send after today's, never a second one on the same local day. */
function nextAfter(now: Date, s: Subscriber, sentDay: string | null): string {
  let t = nextSendAt(now, s.send_time, s.tz);
  if (sentDay && localDate(t, s.tz) <= sentDay) t = nextSendAt(new Date(t.getTime() + 60e3), s.send_time, s.tz);
  return t.toISOString();
}

async function sendAll(ctx: Ctx, to: string, msgs: string[]): Promise<string> {
  let last = '';
  for (const m of msgs) last = await ctx.wa.text(to, m);
  return last;
}

// ---------------------------------------------------------------- the daily reading

/** Sends a subscriber their next portion: the whole reading if the reply window is open, else the template. */
export async function sendDaily(ctx: Ctx, s: Subscriber): Promise<void> {
  const now = ctx.now();
  const ps = portions(s.plan_id);
  const day = localDate(now, s.tz);
  if (s.position >= ps.length) return finishPlan(ctx, s);

  const portion = ps[s.position];
  const name = portionName(portion);
  const verses = await versesOf(ctx, portionPassages(portion));
  const key = keyVerse(verses);
  const group = groupOf(portion[0][0]);
  const dayNo = s.position + 1;
  const image = await ctx.card({
    v: 'reading', t: name, k: `Day ${dayNo} of ${ps.length} · ${group.name}`, q: key.text,
    r: `${NAMES[key.book]} ${key.chapter}:${key.verse}`, g: group.color,
  });

  let continued: boolean;
  if (windowOpen(s, now)) {
    await ctx.wa.image(s.phone, image, `Good morning, ${first(s)}. Here is today's reading: *${name}*.`);
    const last = await sendAll(ctx, s.phone, chapterMessages(verses, chapterLen));
    await ctx.store.log({ wamid: last, subscriber_id: s.id, kind: 'reading', portion: s.position, day });
    await doneButtons(ctx, s);
    continued = true;
  } else {
    const intro = introVerses(verses);
    const wamid = await ctx.wa.template(s.phone, TEMPLATE_DAILY, {
      image, body: [first(s), name, intro.text], buttons: ['CONTINUE', 'STOP'],
    });
    await ctx.store.log({ wamid, subscriber_id: s.id, kind: 'reading', portion: s.position, day });
    continued = intro.count >= verses.length;
  }
  await ctx.store.update(s.id, {
    today_portion: s.position, today_day: day, today_continued: continued,
    position: s.position + 1, next_send_at: nextAfter(now, s, day),
  });
}

async function doneButtons(ctx: Ctx, s: Subscriber) {
  const buttons = [{ id: 'DONE', title: "I've read it" }, { id: 'MENU', title: 'Menu' }];
  if (ctx.listenUrl) buttons.splice(1, 0, { id: 'LISTEN', title: 'Listen' });
  await ctx.wa.buttons(s.phone, '_Selah._ That is the whole of today\'s reading.', buttons);
}

async function finishPlan(ctx: Ctx, s: Subscriber) {
  const plan = planOf(s.plan_id);
  const ps = portions(s.plan_id);
  const now = ctx.now();
  const text = `Well done, ${first(s)}. You've finished *${plan.name}*: ${ps.flat().length} chapters in ${ps.length} days.\n\n"Thy word is a lamp unto my feet, and a light unto my path." Psalm 119:105`;
  if (windowOpen(s, now)) {
    await ctx.wa.image(s.phone, await ctx.card({ v: 'milestone', t: plan.name, k: 'Plan complete', q: `${ps.flat().length} chapters · ${ps.length} days`, g: '#3a7d6b' }), text);
    await planList(ctx, s.phone, 'Choose your next plan:');
  }
  await ctx.store.update(s.id, { status: 'finished', next_send_at: null });
}

/** The rest of the reading after the verses that came with the morning template. */
async function sendContinue(ctx: Ctx, s: Subscriber) {
  if (s.today_portion === null) return void (await ctx.wa.text(s.phone, 'Your first reading hasn\'t been sent yet. Send TODAY to get it now.'));
  const verses = await versesOf(ctx, portionPassages(portions(s.plan_id)[s.today_portion]));
  const rest = s.today_continued ? verses : verses.slice(introVerses(verses).count);
  const last = await sendAll(ctx, s.phone, chapterMessages(rest, chapterLen));
  await ctx.store.log({ wamid: last, subscriber_id: s.id, kind: 'continue', portion: s.today_portion, day: s.today_day });
  await ctx.store.update(s.id, { today_continued: true });
  await markRead(ctx, s, s.today_day ?? localDate(ctx.now(), s.tz));
  await doneButtons(ctx, s);
}

/** Counts a day as read and moves the streak. Returns the new streak. */
export async function markRead(ctx: Ctx, s: Subscriber, day: string): Promise<number> {
  if (s.last_read_day && s.last_read_day >= day) return s.streak;
  const streak = s.last_read_day === addDays(day, -1) ? s.streak + 1 : 1;
  const best = Math.max(streak, s.best_streak);
  await ctx.store.update(s.id, { last_read_day: day, streak, best_streak: best });
  Object.assign(s, { last_read_day: day, streak, best_streak: best });
  return streak;
}

async function sayDone(ctx: Ctx, s: Subscriber) {
  const day = s.today_day ?? localDate(ctx.now(), s.tz);
  const streak = await markRead(ctx, s, day);
  const ps = portions(s.plan_id);
  const next = s.position < ps.length ? `Tomorrow at ${showTime(s.send_time)}: *${portionName(ps[s.position])}*.` : 'That was the last reading of your plan.';
  const dayNo = (s.today_portion ?? 0) + 1;
  await ctx.wa.text(s.phone, `Day ${dayNo} done. Your streak: *${plural(streak, 'day')}*.\n\n${next}`);
}

// ---------------------------------------------------------------- sign-up and settings

const TIMES = ['05:30', '06:00', '06:30', '07:00', '08:00', '12:00', '18:00', '20:00', '21:00'];

async function planList(ctx: Ctx, to: string, body: string) {
  await ctx.wa.list(to, body, 'Choose a plan', PLANS.map((p) => ({ id: `PLAN:${p.id}`, title: p.name, description: `${p.sub} · ${p.daily} days` })));
}
async function timeList(ctx: Ctx, to: string, tz: string) {
  await ctx.wa.list(
    to, `What time should your reading arrive each day? (${tz.replace(/_/g, ' ')} time.) Or type a time, like 5:45.`, 'Choose a time',
    TIMES.map((t) => ({ id: `TIME:${t}`, title: showTime(t) })),
  );
}

async function startSignup(ctx: Ctx, m: Inbound, s: Subscriber | null) {
  const fields = { status: 'pending' as const, signup_step: 'plan', name: m.name ?? s?.name ?? null, last_inbound_at: ctx.now().toISOString() };
  if (s) await ctx.store.update(s.id, fields);
  else await ctx.store.create(m.from, { ...fields, tz: guessZone(m.from) });
  await planList(
    ctx, m.from,
    'Welcome to *Selah*.\n\nEach day we\'ll send you the full Bible reading from your plan, right here in WhatsApp: every verse, King James Version.\n\nWhich plan would you like?',
  );
}

async function choosePlan(ctx: Ctx, s: Subscriber, id: string) {
  const plan = planOf(id);
  if (s.status === 'pending') {
    await ctx.store.update(s.id, { plan_id: plan.id, position: 0, signup_step: 'time' });
    return timeList(ctx, s.phone, s.tz);
  }
  await ctx.store.update(s.id, { plan_id: plan.id, position: 0, today_portion: null, status: 'active', next_send_at: nextAfter(ctx.now(), s, null) });
  await ctx.wa.text(s.phone, `Your plan is now *${plan.name}*. Day 1 arrives at ${showTime(s.send_time)}.`);
}

async function chooseTime(ctx: Ctx, s: Subscriber, hhmm: string) {
  const now = ctx.now();
  if (s.status === 'pending') {
    const active = { ...s, send_time: hhmm };
    await ctx.store.update(s.id, {
      send_time: hhmm, status: 'active', signup_step: null, opted_in_at: now.toISOString(), next_send_at: nextAfter(now, active, null),
    });
    const plan = planOf(s.plan_id);
    const image = await ctx.card({ v: 'welcome', t: 'Be still.', k: 'Welcome', q: '"Be still, and know that I am God." Psalm 46:10', g: '#1f4fa8' });
    await ctx.wa.image(
      s.phone, image,
      `Peace to you, ${first(s)}. You're subscribed to Selah on WhatsApp.\n\nEach day at *${showTime(hhmm)}* we'll send your full reading from *${plan.name}*. You can also type any reference, like *John 3:16* or *Psalm 23*, and we'll send it straight back.\n\nSend MENU for settings, or STOP anytime to stop.`,
    );
    return void (await ctx.wa.buttons(s.phone, 'Would you like Day 1 now?', [{ id: 'TODAY', title: "Start today's reading" }, { id: 'LATER', title: 'Tomorrow is fine' }]));
  }
  await ctx.store.update(s.id, { send_time: hhmm, signup_step: null, next_send_at: nextAfter(now, { ...s, send_time: hhmm }, s.today_day) });
  await ctx.wa.text(s.phone, `Done. Your reading will arrive at ${showTime(hhmm)} each day.`);
}

async function menu(ctx: Ctx, to: string) {
  await ctx.wa.list(to, 'What would you like to do?', 'Menu', [
    { id: 'TODAY', title: "Today's reading", description: 'Send today\'s full reading again' },
    { id: 'FIND', title: 'Find a verse', description: 'Type any reference, like John 3:16' },
    { id: 'PROGRESS', title: 'My progress', description: 'Day, streak and chapters read' },
    { id: 'CHANGE_TIME', title: 'Change time' },
    { id: 'CHANGE_PLAN', title: 'Change plan', description: 'Starts the new plan at day 1' },
    { id: 'PAUSE', title: 'Pause my plan' },
    { id: 'STOP', title: 'Stop messages' },
  ]);
}

async function progress(ctx: Ctx, s: Subscriber) {
  const ps = portions(s.plan_id);
  const day = s.today_portion === null ? 0 : s.today_portion + 1;
  const chapters = ps.slice(0, day).reduce((a, p) => a + p.length, 0);
  await ctx.wa.text(
    s.phone,
    `*${planOf(s.plan_id).name}*\nDay ${day} of ${ps.length}\nStreak: ${plural(s.streak, 'day')} (longest ${s.best_streak})\nChapters sent so far: ${chapters}\nDaily at ${showTime(s.send_time)} (${s.tz.replace(/_/g, ' ')})`,
  );
}

// ---------------------------------------------------------------- lookups

async function lookup(ctx: Ctx, to: string, p: Passage) {
  if (p.c2 - p.c1 > 2) return void (await ctx.wa.text(to, `That's a long passage. Try up to three chapters at a time, like *${NAMES[p.book]} ${p.c1}-${p.c1 + 2}*.`));
  const verses = await versesOf(ctx, [p]);
  await sendAll(ctx, to, passageMessages(p, verses, chapterLen));
}

// ---------------------------------------------------------------- the router

const STOP = /^(stop|stop messages|unsubscribe|cancel|quit|end|opt out|optout)$/i;
const JOIN = /^(join|subscribe|start|hi|hello|hey|hi selah|hello selah|sign up|signup|begin|resume)$/i;

/** Handles one incoming message. */
export async function handleMessage(ctx: Ctx, m: Inbound): Promise<void> {
  await ctx.wa.markRead(m.id);
  const now = ctx.now();
  let s = await ctx.store.byPhone(m.from);
  if (s) {
    await ctx.store.update(s.id, { last_inbound_at: now.toISOString(), ...(m.name && !s.name ? { name: m.name } : {}) });
    s = { ...s, last_inbound_at: now.toISOString(), name: s.name ?? m.name ?? null };
  }
  const input = (m.reply ?? m.text ?? '').trim();
  const cmd = input.replace(/[.!]+$/, '').toUpperCase();

  // Stop always works, whatever state the subscriber is in.
  if (STOP.test(input) || cmd === 'STOP') {
    if (s && s.status !== 'stopped') await ctx.store.update(s.id, { status: 'stopped', signup_step: null, next_send_at: null });
    return void (await ctx.wa.text(m.from, "You won't get any more daily readings from Selah. Your progress is saved. Send START anytime to come back."));
  }

  // Button and list replies.
  if (cmd.startsWith('PLAN:') && s) return choosePlan(ctx, s, input.slice(5));
  if (cmd.startsWith('TIME:') && s) return chooseTime(ctx, s, input.slice(5));
  if (cmd.startsWith('REF:')) {
    const p = parseReference(input.slice(4));
    if (p) return lookup(ctx, m.from, p);
  }

  // Not signed up yet, or stopped: a reference still gets answered; anything else starts sign-up.
  if (!s || s.status === 'stopped' || s.status === 'finished') {
    const p = parseReference(input);
    if (p) return lookup(ctx, m.from, p);
    if (s && s.status === 'stopped' && /^(START|RESUME|JOIN)$/.test(cmd) && s.opted_in_at) {
      await ctx.store.update(s.id, { status: 'active', next_send_at: nextAfter(now, s, s.today_day) });
      return void (await ctx.wa.text(m.from, `Welcome back, ${first(s)}. Your plan picks up tomorrow at ${showTime(s.send_time)}. Send TODAY to read now.`));
    }
    return startSignup(ctx, m, s);
  }

  // Signing up: waiting for a plan or a typed time.
  if (s.signup_step === 'time') {
    const t = parseTime(input.replace(/^time\s*/i, ''));
    if (t) return chooseTime(ctx, s, t);
  }
  if (s.status === 'pending') {
    if (s.signup_step === 'time') return timeList(ctx, s.phone, s.tz);
    return planList(ctx, s.phone, 'Please choose a reading plan to start:');
  }

  switch (cmd) {
    case 'CONTINUE':
    case 'CONTINUE READING':
    case 'MORE':
      return sendContinue(ctx, s);
    case 'TODAY':
    case 'READ':
    case 'READ NOW': {
      const today = localDate(now, s.tz);
      if (s.status === 'paused') await ctx.store.update(s.id, { status: 'active' });
      if (s.today_day === today && s.today_portion !== null) return sendContinue(ctx, { ...s, today_continued: true });
      return sendDaily(ctx, { ...s, status: 'active' });
    }
    case 'LATER':
      return void (await ctx.wa.text(s.phone, `See you at ${showTime(s.send_time)}.`));
    case 'DONE':
    case "I'VE READ IT":
      return sayDone(ctx, s);
    case 'LISTEN':
      return void (await ctx.wa.text(s.phone, ctx.listenUrl ? `Listen to today's reading: ${ctx.listenUrl}` : 'Narration is in the Selah app.'));
    case 'MENU':
    case 'HELP':
    case 'SETTINGS':
      return menu(ctx, s.phone);
    case 'FIND':
      return void (await ctx.wa.text(s.phone, 'Type any reference and I\'ll send it. For example: *John 3:16*, *Psalm 23*, *Romans 8:28-39* or *1 Cor 13*.'));
    case 'PROGRESS':
    case 'MY PROGRESS':
      return progress(ctx, s);
    case 'CHANGE_TIME':
    case 'TIME':
      await ctx.store.update(s.id, { signup_step: 'time' });
      return timeList(ctx, s.phone, s.tz);
    case 'CHANGE_PLAN':
    case 'PLAN':
      return planList(ctx, s.phone, 'Choose a new plan. It starts at day 1.');
    case 'PAUSE':
      await ctx.store.update(s.id, { status: 'paused', next_send_at: null });
      return void (await ctx.wa.text(s.phone, `Your plan is paused. Send START when you're ready and we'll pick up at *${s.position < portions(s.plan_id).length ? portionName(portions(s.plan_id)[s.position]) : 'the end'}*.`));
    case 'START':
    case 'RESUME':
    case 'JOIN':
      if (s.status === 'paused') await ctx.store.update(s.id, { status: 'active', next_send_at: nextAfter(now, s, s.today_day) });
      return void (await ctx.wa.text(s.phone, `You're all set. Your next reading arrives at ${showTime(s.send_time)}.`));
  }

  // "TIME 6:30" and "ZONE Africa/Lagos"
  const time = input.match(/^time\s+(.+)$/i);
  if (time && parseTime(time[1])) return chooseTime(ctx, s, parseTime(time[1])!);
  const zone = input.match(/^(?:zone|timezone|tz)\s+(\S+)$/i);
  if (zone) {
    if (!validZone(zone[1])) return void (await ctx.wa.text(s.phone, 'I don\'t know that time zone. Try one like *Africa/Lagos* or *Europe/London*.'));
    await ctx.store.update(s.id, { tz: zone[1], next_send_at: nextAfter(now, { ...s, tz: zone[1] }, s.today_day) });
    return void (await ctx.wa.text(s.phone, `Time zone set to ${zone[1]}. Your reading arrives at ${showTime(s.send_time)} there.`));
  }

  const p = parseReference(input);
  if (p) return lookup(ctx, s.phone, p);
  const guess = suggestReference(input);
  if (guess) {
    const ref = passageName(guess);
    return void (await ctx.wa.buttons(s.phone, `Did you mean *${ref}*?`, [{ id: `REF:${ref}`, title: 'Yes' }, { id: 'FIND', title: 'No' }]));
  }
  await ctx.wa.buttons(s.phone, 'I can send any Bible passage and your daily reading. Try *John 3:16*, or open the menu.', [{ id: 'MENU', title: 'Menu' }, { id: 'TODAY', title: "Today's reading" }]);
}

/** A delivery or read receipt. A read reading counts the day for the streak. */
export async function handleStatus(ctx: Ctx, wamid: string, status: string): Promise<void> {
  const row = await ctx.store.setStatus(wamid, status);
  if (status !== 'read' || !row?.subscriber_id || !row.day || (row.kind !== 'reading' && row.kind !== 'continue')) return;
  const s = await ctx.store.byId(row.subscriber_id);
  if (s) await markRead(ctx, s, row.day);
}

/** Sends every reading that is due. Returns how many went out and any failures. */
export async function runDue(ctx: Ctx, limit = 200): Promise<{ sent: number; failed: { phone: string; error: string }[] }> {
  const due = await ctx.store.due(ctx.now(), limit);
  const failed: { phone: string; error: string }[] = [];
  let sent = 0;
  for (const s of due) {
    try {
      await sendDaily(ctx, s);
      sent++;
    } catch (e) {
      failed.push({ phone: s.phone.slice(0, -4) + '****', error: String(e) });
      // try again at the next send time rather than every few minutes
      await ctx.store.update(s.id, { next_send_at: nextAfter(new Date(ctx.now().getTime() + 60e3), s, localDate(ctx.now(), s.tz)) });
    }
  }
  return { sent, failed };
}
