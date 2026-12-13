-- =====================================================================
--  Cheeto Muncher update 12: real Minecraft kill tracking
--  Run ONCE in Supabase > SQL Editor (after migration-010). Safe to run again.
--  The "destructive operations" warning is harmless.
--
--  A small program on your Minecraft server (minecraft-bridge/) reports kills.
--  This file makes the database understand those reports.
--  To read your server secret afterwards, run:
--      select value from private.mc_config where key = 'secret';
-- =====================================================================
begin;

-- ---------- Server secret (made once, only the program on your server knows it)
create table if not exists private.mc_config (key text primary key, value text not null);
-- Nobody can read this from the website: no access for anon/authenticated, and no policies.
-- Only the database functions below (which run with owner rights) can see it.
alter table private.mc_config enable row level security;
revoke all on private.mc_config from anon, authenticated;
insert into private.mc_config (key, value)
values ('secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function private.check_mc_secret(p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or p_secret is distinct from (select value from private.mc_config where key = 'secret') then
    raise exception 'Wrong server secret';
  end if;
end;
$$;
revoke execute on function private.check_mc_secret(text) from public, anon, authenticated;

-- ---------- Linking a Minecraft account to a site account
create table if not exists public.mc_links (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  mc_uuid   uuid not null unique,
  mc_name   text not null,
  linked_at timestamptz not null default now()
);
create table if not exists public.mc_link_codes (
  code       text primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists public.mc_kill_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  mob        text not null,
  amount     integer not null,
  created_at timestamptz not null default now()
);
alter table public.mc_links       enable row level security;
alter table public.mc_link_codes  enable row level security;
alter table public.mc_kill_events enable row level security;
revoke all on public.mc_links, public.mc_link_codes, public.mc_kill_events from anon, authenticated;
grant select on public.mc_links to authenticated;
drop policy if exists "see own minecraft link" on public.mc_links;
create policy "see own minecraft link" on public.mc_links for select to authenticated using (user_id = auth.uid());

-- Quests can be counted automatically from a mob: track = 'creeper'.
alter table public.quests add column if not exists track text;
update public.quests set track = 'creeper' where id in ('creepers_solo', 'creepers_community');

-- ---------- Website: link / unlink
create or replace function public.create_mc_link_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; -- no look-alike letters
  c text;
  i integer;
begin
  delete from public.mc_link_codes where user_id = me or expires_at < now();
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;
    begin
      insert into public.mc_link_codes (code, user_id, expires_at) values (c, me, now() + interval '10 minutes');
      return c;
    exception when unique_violation then
      null; -- extremely unlikely: try another code
    end;
  end loop;
end;
$$;

create or replace function public.mc_link_status() returns text
language sql stable security definer set search_path = '' as $$
  select mc_name from public.mc_links where user_id = auth.uid();
$$;

create or replace function public.unlink_minecraft() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.mc_links where user_id = private.require_user();
end;
$$;

-- ---------- Minecraft server program: these are called with the server secret
create or replace function public.mc_link(p_secret text, p_code text, p_uuid uuid, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.mc_link_codes; uname text;
begin
  perform private.check_mc_secret(p_secret);
  select * into c from public.mc_link_codes where code = upper(btrim(p_code)) and expires_at > now();
  if not found then raise exception 'That code is wrong or expired'; end if;
  delete from public.mc_links where user_id = c.user_id or mc_uuid = p_uuid;
  insert into public.mc_links (user_id, mc_uuid, mc_name) values (c.user_id, p_uuid, left(p_name, 16));
  delete from public.mc_link_codes where code = c.code;
  select username into uname from public.profiles where id = c.user_id;
  return uname;
end;
$$;

-- Adds kills to every quest that counts that mob, for quests the player has joined today.
-- Returns how many kills counted. Kills made before joining, or by people who have not linked, are ignored.
create or replace function public.mc_report_kills(p_secret text, p_uuid uuid, p_mob text, p_amount integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  d date := private.quest_day();
  q public.quests;
  mine public.quest_progress;
  total integer;
  room integer;
  added integer;
  counted integer := 0;
begin
  perform private.check_mc_secret(p_secret);
  if p_amount is null or p_amount < 1 or p_amount > 100 then raise exception 'Bad amount'; end if;
  select user_id into uid from public.mc_links where mc_uuid = p_uuid;
  if uid is null then return 0; end if;
  insert into public.mc_kill_events (user_id, mob, amount) values (uid, left(p_mob, 40), p_amount);
  for q in select * from public.quests where active and track = p_mob loop
    perform pg_advisory_xact_lock(hashtext(q.id || d::text));
    select * into mine from public.quest_progress where user_id = uid and quest_id = q.id and day = d;
    if not found or mine.claimed then continue; end if;
    select coalesce(sum(progress), 0) into total from public.quest_progress where quest_id = q.id and day = d;
    room := case when q.kind = 'community' then q.goal - total else q.goal - mine.progress end;
    added := greatest(0, least(p_amount, room));
    if added > 0 then
      update public.quest_progress set progress = progress + added where user_id = uid and quest_id = q.id and day = d;
      counted := counted + added;
    end if;
  end loop;
  return counted;
end;
$$;

-- ---------- Quests: tracked ones cannot be filled by hand any more
drop function if exists public.quests_today();
create function public.quests_today() returns table (
  id text, kind text, title text, description text, goal integer, reward integer,
  joined boolean, my_progress integer, claimed boolean, total integer, players integer, track text)
language sql stable security definer set search_path = '' as $$
  select q.id, q.kind, q.title, q.description, q.goal, q.reward,
         (me.user_id is not null), coalesce(me.progress, 0), coalesce(me.claimed, false),
         case when q.kind = 'community' then coalesce(t.total, 0) else coalesce(me.progress, 0) end,
         case when q.kind = 'community' then coalesce(t.players, 0) else 0 end,
         q.track
    from public.quests q
    left join public.quest_progress me
           on me.quest_id = q.id and me.day = private.quest_day() and me.user_id = auth.uid()
    left join lateral (
      select sum(p.progress)::integer as total, count(*)::integer as players
        from public.quest_progress p where p.quest_id = q.id and p.day = private.quest_day()
    ) t on true
   where q.active
   order by q.kind desc, q.id;
$$;

create or replace function public.log_quest_progress(qid text, amount integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me   uuid := private.require_user();
  d    date := private.quest_day();
  q    public.quests;
  mine public.quest_progress;
  total integer;
  room  integer;
begin
  if amount is null or amount = 0 or abs(amount) > 20 then raise exception 'Log 1 to 20 at a time'; end if;
  select * into q from public.quests where id = qid and active;
  if not found then raise exception 'No such quest'; end if;
  if q.track is not null then raise exception 'This quest is counted automatically from Minecraft'; end if;
  perform pg_advisory_xact_lock(hashtext(qid || d::text));
  select * into mine from public.quest_progress where user_id = me and quest_id = qid and day = d;
  if not found then raise exception 'Join the quest first'; end if;
  if mine.claimed then raise exception 'You already claimed this quest today'; end if;
  select coalesce(sum(progress), 0) into total from public.quest_progress where quest_id = qid and day = d;
  if q.kind = 'community' then
    if amount < 0 and total >= q.goal then raise exception 'The community goal is already complete'; end if;
    room := q.goal - total;
  else
    room := q.goal - mine.progress;
  end if;
  update public.quest_progress
     set progress = greatest(0, progress + least(amount, room))
   where user_id = me and quest_id = qid and day = d;
end;
$$;

revoke execute on function public.quests_today(), public.log_quest_progress(text, integer),
  public.create_mc_link_code(), public.mc_link_status(), public.unlink_minecraft(),
  public.mc_link(text, text, uuid, text), public.mc_report_kills(text, uuid, text, integer) from public, anon;
grant  execute on function public.quests_today(), public.log_quest_progress(text, integer),
  public.create_mc_link_code(), public.mc_link_status(), public.unlink_minecraft() to authenticated;
-- The server program has no login; it proves itself with the secret instead.
grant  execute on function public.mc_link(text, text, uuid, text), public.mc_report_kills(text, uuid, text, integer) to anon, authenticated;

commit;
