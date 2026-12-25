-- Every word has a level (1 easy to 5 rare) and topics, so the app can choose for each person.
alter table public.words add column level smallint not null default 3, add column topics text[] not null default '{}';

-- The phone chooses its own next words and leaves only that list here. Answers about the person never leave the phone.
alter table public.subscriptions add column plan text[] not null default '{}', add column plan_day int not null default 0;

create or replace function public.claim_due() returns table (endpoint text, p256dh text, auth text, word text, section text, instead_of text)
language sql set search_path = '' as $$
  with claimed as (
    update public.subscriptions s set last_sent = d.local_date
    from public.due_subscriptions d where d.endpoint = s.endpoint
    returning s.endpoint, s.p256dh, s.auth, s.section, s.plan, s.plan_day, d.local_date - date '2026-12-17' as today
  )
  select c.endpoint, c.p256dh, c.auth, w.word, w.section, w.instead_of
  from claimed c
  cross join lateral (
    select x.* from public.words x
    where x.word = c.plan[c.today - c.plan_day + 1]
       or (x.section = c.section and x.position = c.today % (select count(*) from public.words y where y.section = c.section))
    order by (x.word = c.plan[c.today - c.plan_day + 1]) desc nulls last limit 1
  ) w
$$;

create or replace function public.pull_words() returns int
language plpgsql set search_path = '' as $$
declare n int; list jsonb;
begin
  select r.content::jsonb into list from extensions.http_get('https://raw.githubusercontent.com/mahiipatell/utter/main/web/src/words.json') r where r.status = 200;
  if list is null or jsonb_array_length(list) < 100 then return 0; end if;
  insert into public.words (word, section, position, instead_of, origin, say, meaning, example, effect, level, topics)
  select x->>'word', x->>'section', (x->>'position')::int, x->>'instead_of', x->>'origin', x->>'say', x->>'meaning', x->>'example', x->>'effect',
    coalesce((x->>'level')::int, 3), array(select jsonb_array_elements_text(coalesce(x->'topics', '[]')))
  from jsonb_array_elements(list) x
  on conflict (word) do update set section = excluded.section, position = excluded.position, instead_of = excluded.instead_of, origin = excluded.origin, say = excluded.say, meaning = excluded.meaning, example = excluded.example, effect = excluded.effect, level = excluded.level, topics = excluded.topics;
  get diagnostics n = row_count;
  -- Words that were replaced in the list go away here too.
  delete from public.words w where not exists (select 1 from jsonb_array_elements(list) x where x->>'word' = w.word);
  update public.progress set needed = greatest(needed, (now() at time zone 'Asia/Kolkata')::date - date '2026-12-17');
  return n;
end $$;
revoke all on function public.pull_words() from public, anon, authenticated;
revoke all on function public.claim_due() from public, anon, authenticated;
grant execute on function public.claim_due() to service_role;
