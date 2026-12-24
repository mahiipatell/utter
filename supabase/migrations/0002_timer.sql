-- Every five minutes: wake the sender, but only if someone's word is due.
select cron.schedule('send-daily-words', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://zigfpyyrdurvfyggcrsn.supabase.co/functions/v1/send-daily',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.app_config where key = 'cron_key')),
    body := '{}'::jsonb
  ) where exists (select 1 from public.due_subscriptions);
$$);
