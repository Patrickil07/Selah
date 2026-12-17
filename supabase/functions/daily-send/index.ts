// Called every 5 minutes by pg_cron (see supabase/whatsapp-cron.sql). Sends every reading that is due.
import { runDue } from '../_shared/bot.ts';
import { context, need } from '../_shared/env.ts';

Deno.serve(async (req) => {
  if (req.headers.get('authorization') !== `Bearer ${need('CRON_SECRET')}`) return new Response('Forbidden', { status: 403 });
  const result = await runDue(context());
  if (result.failed.length) console.error('daily-send failures', JSON.stringify(result.failed));
  return Response.json(result);
});
