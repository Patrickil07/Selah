import { assert, assertEquals } from 'jsr:@std/assert@1';
import { cardUrl, readCard } from '../_shared/cards.ts';
import { inbound } from '../_shared/webhook.ts';
import { validSignature } from '../_shared/whatsapp.ts';

Deno.test('only signed card links are drawn', async () => {
  const url = await cardUrl('https://x.supabase.co/functions/v1/card', 'secret', { v: 'reading', t: 'Genesis 1-3', k: 'Day 1 of 365 · Law', q: 'Let there be light', g: '#1f4fa8' });
  assertEquals((await readCard(new URL(url), 'secret'))?.t, 'Genesis 1-3');
  const forged = new URL(url);
  forged.searchParams.set('t', 'Something else');
  assertEquals(await readCard(forged, 'secret'), null);
  assertEquals(await readCard(new URL(url), 'other secret'), null);
});

Deno.test("Meta's webhook signature is checked", async () => {
  const body = '{"entry":[]}';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('appsecret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))), (b) => b.toString(16).padStart(2, '0')).join('');
  assert(await validSignature(body, `sha256=${sig}`, 'appsecret'));
  assert(!(await validSignature(body + ' ', `sha256=${sig}`, 'appsecret')));
  assert(!(await validSignature(body, null, 'appsecret')));
});

Deno.test('webhook messages are flattened', () => {
  const contacts = [{ wa_id: '1555', profile: { name: 'Ruth' } }];
  assertEquals(inbound({ id: 'a', from: '1555', type: 'text', text: { body: 'John 3:16' } }, contacts), { id: 'a', from: '1555', name: 'Ruth', text: 'John 3:16' });
  assertEquals(inbound({ id: 'b', from: '1555', type: 'button', button: { payload: 'CONTINUE', text: 'Continue reading' } }, contacts)?.reply, 'CONTINUE');
  assertEquals(inbound({ id: 'c', from: '1555', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'PLAN:nt' } } }, contacts)?.reply, 'PLAN:nt');
});
