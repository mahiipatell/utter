create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Words: anyone can read, nobody can write through the API.
create table public.words (
  word text primary key,
  section text not null check (section in ('everyday', 'strange')),
  position int not null,
  instead_of text,
  origin text,
  say text not null,
  meaning text not null,
  example text not null,
  effect text not null default 'plain'
);
create index words_section_position on public.words (section, position);
alter table public.words enable row level security;
create policy "Anyone can read words" on public.words for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.words from anon, authenticated;

-- Phones that asked for a daily word. Only the server can touch this table.
create table public.subscriptions (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  section text not null check (section in ('everyday', 'strange')),
  minute int not null check (minute between 0 and 1439),
  tz text not null check ((timestamptz '2026-01-01 00:00Z' at time zone tz) is not null),
  last_sent date,
  created_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;

-- Server-only settings: the push keys and the key the timer uses.
create table public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
insert into public.app_config values ('cron_key', gen_random_uuid()::text || gen_random_uuid()::text);

-- Phones whose time has come (up to an hour late) and who have not had a word today.
create view public.due_subscriptions with (security_invoker = true) as
select endpoint, (now() at time zone tz)::date as local_date
from public.subscriptions
where extract(hour from now() at time zone tz) * 60 + extract(minute from now() at time zone tz) - minute between 0 and 59
  and (last_sent is null or last_sent < (now() at time zone tz)::date);
revoke all on public.due_subscriptions from anon, authenticated;

-- Marks the due phones as done and returns them with their word, so no one is sent two.
create function public.claim_due() returns table (endpoint text, p256dh text, auth text, word text, section text, instead_of text)
language sql set search_path = '' as $$
  with claimed as (
    update public.subscriptions s set last_sent = d.local_date
    from public.due_subscriptions d where d.endpoint = s.endpoint
    returning s.endpoint, s.p256dh, s.auth, s.section, d.local_date
  )
  select c.endpoint, c.p256dh, c.auth, w.word, w.section, w.instead_of
  from claimed c
  join public.words w on w.section = c.section
   and w.position = (c.local_date - date '2026-01-01') % (select count(*) from public.words x where x.section = c.section)
$$;
revoke all on function public.claim_due() from public, anon, authenticated;
grant execute on function public.claim_due() to service_role;
