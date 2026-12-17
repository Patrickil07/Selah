// In-memory stand-ins for Supabase and WhatsApp, for the tests.
import type { Ctx } from '../_shared/bot.ts';
import type { Verse } from '../_shared/format.ts';
import type { LogRow, Store, Subscriber } from '../_shared/store.ts';
import type { Button, ListRow, WhatsApp } from '../_shared/whatsapp.ts';

const bible = JSON.parse(await Deno.readTextFile(new URL('../../../web/bible.json', import.meta.url))) as { text: string[][][] };

export class MemoryStore implements Store {
  subs: Subscriber[] = [];
  logs: LogRow[] = [];
  seen = new Set<string>();
  async byPhone(phone: string) { return structuredClone(this.subs.find((s) => s.phone === phone) ?? null); }
  async byId(id: string) { return structuredClone(this.subs.find((s) => s.id === id) ?? null); }
  async create(phone: string, fields: Partial<Subscriber>) {
    const s: Subscriber = {
      id: crypto.randomUUID(), phone, name: null, plan_id: 'bible', position: 0, send_time: '06:30', tz: 'UTC', status: 'pending',
      signup_step: null, opted_in_at: null, streak: 0, best_streak: 0, last_read_day: null, today_portion: null, today_day: null,
      today_continued: false, last_inbound_at: null, next_send_at: null, ...fields,
    };
    this.subs.push(s);
    return structuredClone(s);
  }
  async update(id: string, fields: Partial<Subscriber>) { Object.assign(this.subs.find((s) => s.id === id)!, fields); }
  async due(now: Date, limit: number) {
    return structuredClone(this.subs.filter((s) => s.status === 'active' && s.next_send_at && new Date(s.next_send_at) <= now).slice(0, limit));
  }
  async log(row: LogRow) { if (row.wamid) this.logs.push({ status: 'sent', ...row }); }
  async setStatus(wamid: string, status: string) {
    const r = this.logs.find((l) => l.wamid === wamid);
    if (r) r.status = status;
    return r ? { ...r } : null;
  }
  async firstTime(wamid: string) {
    if (this.seen.has(wamid)) return false;
    this.seen.add(wamid);
    return true;
  }
  async chapters(book: number, c1: number, c2: number): Promise<Verse[]> {
    const out: Verse[] = [];
    for (let c = c1; c <= c2; c++) bible.text[book][c - 1].forEach((text, i) => out.push({ book, chapter: c, verse: i + 1, text }));
    return out;
  }
}

export type Sent =
  | { kind: 'text'; to: string; body: string }
  | { kind: 'image'; to: string; link: string; caption?: string }
  | { kind: 'buttons'; to: string; body: string; buttons: Button[] }
  | { kind: 'list'; to: string; body: string; rows: ListRow[] }
  | { kind: 'template'; to: string; name: string; image?: string; body: string[]; buttons?: string[] };

export class FakeWhatsApp implements WhatsApp {
  sent: (Sent & { id: string })[] = [];
  private n = 0;
  private push(s: Sent) {
    const id = `wamid.${++this.n}`;
    this.sent.push({ ...s, id });
    return Promise.resolve(id);
  }
  text(to: string, body: string) {
    if (body.length > 4096) throw new Error('text longer than 4096');
    return this.push({ kind: 'text', to, body });
  }
  image(to: string, link: string, caption?: string) { return this.push({ kind: 'image', to, link, caption }); }
  buttons(to: string, body: string, buttons: Button[]) { return this.push({ kind: 'buttons', to, body, buttons }); }
  list(to: string, body: string, _button: string, rows: ListRow[]) { return this.push({ kind: 'list', to, body, rows }); }
  template(to: string, name: string, o: { image?: string; body: string[]; buttons?: string[] }) {
    for (const p of o.body) if (/[\n\t]| {5,}/.test(p)) throw new Error('template parameter has a line break, tab or 5+ spaces');
    return this.push({ kind: 'template', to, name, ...o });
  }
  async markRead() {}
  clear() { this.sent = []; }
}

export function fakeCtx(start = '2026-12-17T05:00:00Z') {
  let now = new Date(start);
  const store = new MemoryStore();
  const wa = new FakeWhatsApp();
  const ctx: Ctx = { store, wa, card: (c) => Promise.resolve(`https://cards.test/${c.v}?t=${encodeURIComponent(c.t)}`), now: () => now };
  return { ctx, store, wa, setNow: (iso: string) => { now = new Date(iso); } };
}
