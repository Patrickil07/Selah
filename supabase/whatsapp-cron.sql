-- Run once in the Supabase SQL editor after deploying, with your project ref and CRON_SECRET filled in.
-- It calls daily-send every 5 minutes; each subscriber's reading goes out at their own time.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'selah-daily-send',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/daily-send',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR-CRON-SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
