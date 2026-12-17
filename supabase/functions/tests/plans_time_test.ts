import { assert, assertEquals } from 'jsr:@std/assert@1';
import { PLANS, portionName, portions } from '../_shared/plans.ts';
import { guessZone, localDate, nextSendAt, parseTime, zonedTime } from '../_shared/time.ts';

Deno.test('plans split into their number of days and cover every chapter once', () => {
  for (const p of PLANS) {
    const ps = portions(p.id);
    assertEquals(ps.length, p.daily, p.id);
    assertEquals(ps.flat().length, p.ch().length, p.id);
  }
  assertEquals(portionName(portions('bible')[0]), 'Genesis 1-3');
  assertEquals(portionName(portions('gospels')[0]).startsWith('Matthew 1'), true);
});

Deno.test('times and time zones', () => {
  assertEquals(parseTime('6:30'), '06:30');
  assertEquals(parseTime('6.30pm'), '18:30');
  assertEquals(parseTime('630'), '06:30');
  assertEquals(parseTime('12am'), '00:00');
  assertEquals(parseTime('25:00'), null);
  assertEquals(parseTime('hello'), null);
  assertEquals(guessZone('2348012345678'), 'Africa/Lagos');
  assertEquals(guessZone('447700900123'), 'Europe/London');
  assertEquals(guessZone('12025550123'), 'America/New_York');
  // 6:30 in Lagos (UTC+1) is 5:30 UTC
  assertEquals(zonedTime('2026-12-17', '06:30', 'Africa/Lagos').toISOString(), '2026-12-17T05:30:00.000Z');
  // London in summer is UTC+1
  assertEquals(zonedTime('2026-07-01', '06:30', 'Europe/London').toISOString(), '2026-07-01T05:30:00.000Z');
  // after today's time has passed, the next send is tomorrow
  const n = nextSendAt(new Date('2026-12-17T06:00:00Z'), '06:30', 'Africa/Lagos');
  assertEquals(n.toISOString(), '2026-12-18T05:30:00.000Z');
  assertEquals(localDate(new Date('2026-12-17T23:30:00Z'), 'Africa/Lagos'), '2026-12-18');
  // across the March daylight-saving change in London
  const d = nextSendAt(new Date('2027-03-28T05:00:00Z'), '06:30', 'Europe/London');
  assert(d.toISOString() === '2027-03-28T05:30:00.000Z', d.toISOString());
});
