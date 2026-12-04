-- Timer notifications, step 2 of 2 (run schema.sql first). Paste into Supabase > SQL Editor and press Run.
-- Every 30 seconds the database checks for a due timer and, only then, asks the website to send the notification.
-- Replace YOUR_CRON_SECRET with the CRON_SECRET value from .env.vercel (the same value must be set in Vercel).

create extension if not exists pg_net;
create extension if not exists pg_cron;

select cron.unschedule('timer-push') where exists (select 1 from cron.job where jobname = 'timer-push');

select cron.schedule(
  'timer-push',
  '30 seconds',
  $$
  select net.http_post(
    url := 'https://recipe-book-jy8o.vercel.app/api/push/dispatch',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
  )
  where exists (select 1 from public.push_timers where ends_at <= now());
  $$
);
