// Flattens one message from Meta's webhook into what the bot needs.
import type { Inbound } from './bot.ts';

// deno-lint-ignore no-explicit-any
export function inbound(m: any, contacts: any[]): Inbound | null {
  const name = contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
  const base = { id: m.id, from: m.from, name };
  switch (m.type) {
    case 'text': return { ...base, text: m.text?.body ?? '' };
    case 'button': return { ...base, reply: m.button?.payload || m.button?.text };
    case 'interactive': return { ...base, reply: m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id };
    default: return { ...base, text: '' }; // pictures, voice notes, stickers: answered with the help message
  }
}
