-- =====================================================================
--  Cheeto Muncher update 11: Quests
--  Run ONCE in Supabase > SQL Editor (after migration-009). Safe to run again.
--  The "destructive operations" warning is harmless.
--
--  Two kinds of quests, both reset every day:
--    solo       : you alone must reach the goal, then claim the reward
--    community  : everybody who joined adds to ONE shared total for today
--  Progress is self-reported (the site cannot see inside a game).
-- =====================================================================
begin;

-- When does a quest "day" start? Midnight UTC, like the daily login bonus.
-- To use another time zone, change 'UTC' to e.g. 'America/Anchorage' and run this block again.
create or replace function private.quest_day() returns date
language sql stable as $$ select (now() at time zone 'UTC')::date $$;
revoke execute on function private.quest_day() from public, anon;
grant  execute on function private.quest_day() to authenticated;

create table if not exists public.quests (
  id          text primary key,
  kind        text not null check (kind in ('solo', 'community')),
  title       text not null,
  description text not null,
  goal        integer not null check (goal > 0),
  reward      integer not null check (reward >= 0),
  active      boolean not null default true
);

create table if not exists public.quest_progress (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  quest_id  text not null references public.quests (id) on delete cascade,
  day       date not null,
  progress  integer not null default 0 check (progress >= 0),
  claimed   boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (user_id, quest_id, day)
);
create index if not exists quest_progress_day_idx on public.quest_progress (quest_id, day);

alter table public.quests enable row level security;
alter table public.quest_progress enable row level security;
revoke all on public.quests, public.quest_progress from anon, authenticated;
grant select on public.quests, public.quest_progress to authenticated;
drop policy if exists "see quests" on public.quests;
create policy "see quests" on public.quests for select to authenticated using (true);
drop policy if exists "see own quest progress" on public.quest_progress;
create policy "see own quest progress" on public.quest_progress for select to authenticated using (user_id = auth.uid());

-- ---------- The quest list (edit here, run again to change or add quests) ----
insert into public.quests (id, kind, title, description, goal, reward) values
  ('creepers_solo', 'solo', 'Creeper Cleanup', 'Kill 20 creepers in Minecraft.', 20, 20),
  ('creepers_community', 'community', 'Community Creeper Hunt', 'Together, kill 50 creepers in Minecraft today. Everybody who joined and helped gets the reward.', 50, 35)
on conflict (id) do update
  set kind = excluded.kind, title = excluded.title, description = excluded.description,
      goal = excluded.goal, reward = excluded.reward;

-- ---------- Today's quests, with your progress and the community total -----
-- (dropped first because migration-011 gives this function an extra column; run 011 again after this one)
drop function if exists public.quests_today();
create function public.quests_today() returns table (
  id text, kind text, title text, description text, goal integer, reward integer,
  joined boolean, my_progress integer, claimed boolean, total integer, players integer)
language sql stable security definer set search_path = '' as $$
  select q.id, q.kind, q.title, q.description, q.goal, q.reward,
         (me.user_id is not null), coalesce(me.progress, 0), coalesce(me.claimed, false),
         case when q.kind = 'community' then coalesce(t.total, 0) else coalesce(me.progress, 0) end,
         case when q.kind = 'community' then coalesce(t.players, 0) else 0 end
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

create or replace function public.join_quest(qid text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if not exists (select 1 from public.quests where id = qid and active) then raise exception 'No such quest'; end if;
  insert into public.quest_progress (user_id, quest_id, day) values (me, qid, private.quest_day())
  on conflict do nothing;
end;
$$;

-- Add (or take back, with a negative number) kills. The shared total can never pass the goal.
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
  perform pg_advisory_xact_lock(hashtext(qid || d::text)); -- one change at a time per quest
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

create or replace function public.claim_quest(qid text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me   uuid := private.require_user();
  d    date := private.quest_day();
  q    public.quests;
  mine public.quest_progress;
  total integer;
  done boolean;
  w    public.wallets;
begin
  select * into q from public.quests where id = qid and active;
  if not found then raise exception 'No such quest'; end if;
  perform pg_advisory_xact_lock(hashtext(qid || d::text));
  select * into mine from public.quest_progress where user_id = me and quest_id = qid and day = d;
  if not found then raise exception 'You have not joined this quest'; end if;
  if mine.claimed then raise exception 'Already claimed'; end if;
  select coalesce(sum(progress), 0) into total from public.quest_progress where quest_id = qid and day = d;
  done := case when q.kind = 'community' then total >= q.goal and mine.progress >= 1 else mine.progress >= q.goal end;
  if not done then raise exception 'This quest is not finished yet'; end if;

  update public.quest_progress set claimed = true where user_id = me and quest_id = qid and day = d;
  insert into public.wallets (user_id) values (me) on conflict (user_id) do nothing;
  update public.wallets set credits = credits + q.reward where user_id = me returning * into w;
  insert into public.credit_ledger (user_id, amount, reason) values (me, q.reward, 'quest ' || qid);
  return jsonb_build_object('credits', w.credits, 'reward', q.reward);
end;
$$;

revoke execute on function public.quests_today(), public.join_quest(text),
  public.log_quest_progress(text, integer), public.claim_quest(text) from public, anon;
grant  execute on function public.quests_today(), public.join_quest(text),
  public.log_quest_progress(text, integer), public.claim_quest(text) to authenticated;

commit;
