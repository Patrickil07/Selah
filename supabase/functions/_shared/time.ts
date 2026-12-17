// Time zones: local dates and the next send time for each subscriber.

/** The subscriber's local calendar date (YYYY-MM-DD) at a moment. */
export function localDate(at: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

const parts = (at: Date, tz: string) => {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(at)) if (p.type !== 'literal') o[p.type] = +p.value;
  return o;
};

/** Minutes the zone is ahead of UTC at that moment. */
function offsetMinutes(at: Date, tz: string): number {
  const p = parts(at, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** The UTC moment of a local wall-clock time on a local date. */
export function zonedTime(date: string, hhmm: string, tz: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - offsetMinutes(new Date(guess), tz) * 60000;
  t = guess - offsetMinutes(new Date(t), tz) * 60000; // second pass settles daylight-saving changes
  return new Date(t);
}

export const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The next moment after `now` when it is `hhmm` in `tz`. */
export function nextSendAt(now: Date, hhmm: string, tz: string): Date {
  const today = localDate(now, tz);
  const t = zonedTime(today, hhmm, tz);
  return t.getTime() > now.getTime() ? t : zonedTime(addDays(today, 1), hhmm, tz);
}

/** "06:30" from "6:30", "6.30", "630", "6", "6:30pm", "18h30". Null if it isn't a time. */
export function parseTime(raw: string): string | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h ]?(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = +m[1];
  const mi = m[2] ? +m[2] : 0;
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

/** "6:30 am" style for messages. */
export function showTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

// A first guess at the time zone from the phone number's country code. Subscribers can change it.
const ZONES: [string, string][] = [
  ['1', 'America/New_York'], ['44', 'Europe/London'], ['353', 'Europe/Dublin'], ['49', 'Europe/Berlin'],
  ['33', 'Europe/Paris'], ['32', 'Europe/Brussels'], ['31', 'Europe/Amsterdam'], ['41', 'Europe/Zurich'],
  ['39', 'Europe/Rome'], ['34', 'Europe/Madrid'], ['351', 'Europe/Lisbon'], ['46', 'Europe/Stockholm'],
  ['47', 'Europe/Oslo'], ['45', 'Europe/Copenhagen'], ['48', 'Europe/Warsaw'], ['234', 'Africa/Lagos'],
  ['233', 'Africa/Accra'], ['254', 'Africa/Nairobi'], ['255', 'Africa/Dar_es_Salaam'], ['256', 'Africa/Kampala'],
  ['250', 'Africa/Kigali'], ['257', 'Africa/Bujumbura'], ['243', 'Africa/Kinshasa'], ['242', 'Africa/Brazzaville'],
  ['237', 'Africa/Douala'], ['225', 'Africa/Abidjan'], ['221', 'Africa/Dakar'], ['260', 'Africa/Lusaka'],
  ['263', 'Africa/Harare'], ['265', 'Africa/Blantyre'], ['258', 'Africa/Maputo'], ['27', 'Africa/Johannesburg'],
  ['264', 'Africa/Windhoek'], ['267', 'Africa/Gaborone'], ['251', 'Africa/Addis_Ababa'], ['20', 'Africa/Cairo'],
  ['91', 'Asia/Kolkata'], ['63', 'Asia/Manila'], ['65', 'Asia/Singapore'], ['82', 'Asia/Seoul'],
  ['61', 'Australia/Sydney'], ['64', 'Pacific/Auckland'], ['55', 'America/Sao_Paulo'], ['52', 'America/Mexico_City'],
  ['54', 'America/Argentina/Buenos_Aires'], ['57', 'America/Bogota'], ['971', 'Asia/Dubai'], ['972', 'Asia/Jerusalem'],
];
export function guessZone(phone: string): string {
  let best = '';
  let zone = 'UTC';
  for (const [code, tz] of ZONES) if (phone.startsWith(code) && code.length > best.length) { best = code; zone = tz; }
  return zone;
}

export const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
