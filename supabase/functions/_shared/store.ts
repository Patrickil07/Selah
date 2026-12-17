// Where subscribers, the KJV text and the message log live: Supabase in production, memory in tests.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { Verse } from './format.ts';

export interface Subscriber {
  id: string;
  phone: string;
  name: string | null;
  plan_id: string;
  position: number;
  send_time: string;
  tz: string;
  status: 'pending' | 'active' | 'paused' | 'stopped' | 'finished';
  signup_step: string | null;
  opted_in_at: string | null;
  streak: number;
  best_streak: number;
  last_read_day: string | null;
  today_portion: number | null;
  today_day: string | null;
  today_continued: boolean;
  last_inbound_at: string | null;
  next_send_at: string | null;
}

export interface LogRow { wamid: string; subscriber_id: string | null; kind: string; portion?: number | null; day?: string | null; status?: string }

export interface Store {
  byPhone(phone: string): Promise<Subscriber | null>;
  create(phone: string, fields: Partial<Subscriber>): Promise<Subscriber>;
  update(id: string, fields: Partial<Subscriber>): Promise<void>;
  due(now: Date, limit: number): Promise<Subscriber[]>;
  byId(id: string): Promise<Subscriber | null>;
  log(row: LogRow): Promise<void>;
  /** Sets a logged message's status; returns the logged row, if any. */
  setStatus(wamid: string, status: string): Promise<LogRow | null>;
  /** True the first time a message id is seen (Meta sometimes delivers a message twice). */
  firstTime(wamid: string): Promise<boolean>;
  /** Verses of whole chapters c1..c2 of a book (1-based). */
  chapters(book: number, c1: number, c2: number): Promise<Verse[]>;
}

export class SupabaseStore implements Store {
  db: SupabaseClient;
  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false } });
  }
  private check<T>(r: { data: T; error: { message: string } | null }): T {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  }
  async byPhone(phone: string) {
    return this.check(await this.db.from('subscribers').select('*').eq('phone', phone).maybeSingle()) as Subscriber | null;
  }
  async byId(id: string) {
    return this.check(await this.db.from('subscribers').select('*').eq('id', id).maybeSingle()) as Subscriber | null;
  }
  async create(phone: string, fields: Partial<Subscriber>) {
    return this.check(await this.db.from('subscribers').insert({ phone, ...fields }).select('*').single()) as Subscriber;
  }
  async update(id: string, fields: Partial<Subscriber>) {
    this.check(await this.db.from('subscribers').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id));
  }
  async due(now: Date, limit: number) {
    return this.check(
      await this.db.from('subscribers').select('*').eq('status', 'active').lte('next_send_at', now.toISOString()).order('next_send_at').limit(limit),
    ) as Subscriber[];
  }
  async log(row: LogRow) {
    if (!row.wamid) return;
    this.check(await this.db.from('message_log').upsert(row));
  }
  async setStatus(wamid: string, status: string) {
    const rows = this.check(await this.db.from('message_log').update({ status }).eq('wamid', wamid).select('*')) as LogRow[];
    return rows[0] ?? null;
  }
  async firstTime(wamid: string) {
    const rows = this.check(
      await this.db.from('message_log').upsert({ wamid, kind: 'inbound', status: 'received' }, { onConflict: 'wamid', ignoreDuplicates: true }).select('wamid'),
    ) as unknown[];
    return rows.length > 0;
  }
  async chapters(book: number, c1: number, c2: number) {
    return this.check(
      await this.db.from('kjv_verses').select('book,chapter,verse,text').eq('book', book).gte('chapter', c1).lte('chapter', c2)
        .order('chapter').order('verse').limit(5000),
    ) as Verse[];
  }
}
