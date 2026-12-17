// Builds the bot's context from the function's secrets (set with `supabase secrets set`).
import type { Ctx } from './bot.ts';
import { cardUrl } from './cards.ts';
import { SupabaseStore } from './store.ts';
import { CloudApi } from './whatsapp.ts';

export function need(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing secret ${name}`);
  return v;
}

export function context(): Ctx {
  const base = need('SUPABASE_URL'); // set automatically for Edge Functions
  const cardSecret = need('CARD_SECRET');
  return {
    store: new SupabaseStore(base, need('SUPABASE_SERVICE_ROLE_KEY')),
    wa: new CloudApi(need('WHATSAPP_TOKEN'), need('WHATSAPP_PHONE_NUMBER_ID'), Deno.env.get('WHATSAPP_API_VERSION') ?? 'v23.0'),
    card: (c) => cardUrl(`${base}/functions/v1/card`, cardSecret, c),
    now: () => new Date(),
    listenUrl: Deno.env.get('SELAH_LISTEN_URL') || undefined,
  };
}
