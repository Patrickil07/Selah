// The URL Meta calls with every incoming WhatsApp message and every delivery or read receipt.
// GET answers Meta's one-time verification; POST handles messages.
import { handleMessage, handleStatus } from '../_shared/bot.ts';
import { inbound } from '../_shared/webhook.ts';
import { context, need } from '../_shared/env.ts';
import { validSignature } from '../_shared/whatsapp.ts';

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === need('WHATSAPP_VERIFY_TOKEN');
    return ok ? new Response(url.searchParams.get('hub.challenge') ?? '') : new Response('Forbidden', { status: 403 });
  }

  const raw = await req.text();
  if (!(await validSignature(raw, req.headers.get('x-hub-signature-256'), need('WHATSAPP_APP_SECRET')))) {
    return new Response('Bad signature', { status: 401 });
  }
  const ctx = context();
  const body = JSON.parse(raw);
  const work: Promise<void>[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      for (const m of v.messages ?? []) {
        const msg = inbound(m, v.contacts ?? []);
        if (msg) work.push(ctx.store.firstTime(msg.id).then((first) => first ? handleMessage(ctx, msg) : undefined).catch((e) => console.error('message', e)));
      }
      for (const s of v.statuses ?? []) {
        work.push(handleStatus(ctx, s.id, s.status).catch((e) => console.error('status', e)));
        if (s.status === 'failed') console.error('send failed', JSON.stringify(s.errors ?? []));
      }
    }
  }
  // Meta resends anything not acknowledged quickly, so reply 200 and finish the work in the background.
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(Promise.all(work));
  else await Promise.all(work);
  return new Response('ok');
});
