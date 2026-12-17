// Signed links to Selah's picture cards. The card function only draws cards whose link it signed,
// so nobody can use it to make images that say something else.
import type { Card } from './bot.ts';

const enc = new TextEncoder();
async function sign(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
  return btoa(String.fromCharCode(...sig.slice(0, 16))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const FIELDS = ['v', 't', 'k', 'q', 'r', 'g'] as const;
const canonical = (c: Partial<Card>) => FIELDS.map((f) => `${f}=${c[f] ?? ''}`).join('\n');

export async function cardUrl(base: string, secret: string, card: Card): Promise<string> {
  const u = new URL(base);
  for (const f of FIELDS) if (card[f]) u.searchParams.set(f, card[f]!);
  u.searchParams.set('s', await sign(secret, canonical(card)));
  return u.toString();
}

/** Reads and checks a card link's fields. Null when the signature doesn't match. */
export async function readCard(url: URL, secret: string): Promise<Card | null> {
  const c: Record<string, string> = {};
  for (const f of FIELDS) {
    const v = url.searchParams.get(f);
    if (v) c[f] = v;
  }
  const s = url.searchParams.get('s') ?? '';
  if (s !== (await sign(secret, canonical(c as Partial<Card>)))) return null;
  return c as unknown as Card;
}
