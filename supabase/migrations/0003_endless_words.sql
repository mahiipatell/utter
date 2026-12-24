-- How far the keenest reader has gone in each section, so new words are made in time.
create table public.progress (section text primary key check (section in ('everyday', 'strange')), needed int not null default 0);
insert into public.progress values ('everyday', 0), ('strange', 0);
alter table public.progress enable row level security;
create policy "Anyone can read progress" on public.progress for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.progress from anon, authenticated;

-- The app reports the furthest word it has shown. It can never point past the real list.
create function public.reached(p_section text, p_position int) returns void
language sql security definer set search_path = '' as $$
  update public.progress p set needed = greatest(p.needed, least(p_position, (select max(position) from public.words w where w.section = p_section)))
  where p.section = p_section
$$;
revoke all on function public.reached(text, int) from public;
grant execute on function public.reached(text, int) to anon, authenticated;

-- The list now only grows, so each day simply takes the next word (it wraps round only if new words ever stop).
create or replace function public.claim_due() returns table (endpoint text, p256dh text, auth text, word text, section text, instead_of text)
language sql set search_path = '' as $$
  with claimed as (
    update public.subscriptions s set last_sent = d.local_date
    from public.due_subscriptions d where d.endpoint = s.endpoint
    returning s.endpoint, s.p256dh, s.auth, s.section, d.local_date
  )
  select c.endpoint, c.p256dh, c.auth, w.word, w.section, w.instead_of
  from claimed c
  join public.words w on w.section = c.section
   and w.position = (c.local_date - date '2026-12-17') % (select count(*) from public.words x where x.section = c.section)
$$;

-- Every hour, copy new words from the project's GitHub repo and keep the daily word covered.
create extension if not exists http with schema extensions;
create function public.pull_words() returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into public.words (word, section, position, instead_of, origin, say, meaning, example, effect)
  select x->>'word', x->>'section', (x->>'position')::int, x->>'instead_of', x->>'origin', x->>'say', x->>'meaning', x->>'example', x->>'effect'
  from (select status, content from extensions.http_get('https://raw.githubusercontent.com/mahiipatell/utter/main/web/src/words.json')) r, jsonb_array_elements(r.content::jsonb) x
  where r.status = 200
  on conflict (word) do update set position = excluded.position, instead_of = excluded.instead_of, origin = excluded.origin, say = excluded.say, meaning = excluded.meaning, example = excluded.example, effect = excluded.effect;
  get diagnostics n = row_count;
  update public.progress set needed = greatest(needed, (now() at time zone 'Asia/Kolkata')::date - date '2026-12-17');
  return n;
end $$;
revoke all on function public.pull_words() from public, anon, authenticated;
select cron.schedule('pull-new-words', '40 * * * *', 'select public.pull_words()');
