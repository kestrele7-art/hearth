-- Update 14: profile BADGES.
-- Run ONCE in Supabase > SQL Editor, AFTER migration-012, and BEFORE you redeploy the site. Safe to run again.
--
--   Earned for good: dj, chilling, streamer, annoying, shopper, friends, msg_10, msg_100, msg_1000
--   Live (can be lost again): richest, poorest
--
-- Only the database can award a badge. Players can only choose which earned ones to show.
begin;

create table if not exists public.user_badges (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  badge_id  text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

-- Running totals behind the timed and message badges.
create table if not exists public.badge_progress (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  listen_seconds integer not null default 0,
  alone_seconds  integer not null default 0,
  stream_seconds integer not null default 0,
  messages_sent  integer not null default 0,
  tick_session   uuid,
  tick_at        timestamptz
);

alter table public.user_badges    enable row level security;
alter table public.badge_progress enable row level security;
-- No direct access: everything goes through the functions below.
revoke all on public.user_badges, public.badge_progress from anon, authenticated;

-- Which earned badges a person shows on their profile.
alter table public.profiles add column if not exists shown_badges text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_shown_badges_check;
alter table public.profiles add constraint profiles_shown_badges_check check (cardinality(shown_badges) <= 30);
grant update (shown_badges) on public.profiles to authenticated;

create or replace function private.award_badge(uid uuid, badge text) returns void
language sql security definer set search_path = '' as $$
  insert into public.user_badges (user_id, badge_id) values (uid, badge) on conflict do nothing;
$$;

-- ---------- Timed badges: DJ, Chilling, New Streamer ----------
-- The site calls this every 10 seconds while you are in a call.
create or replace function public.badge_tick(session uuid, listening boolean, sharing boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me    uuid := private.require_user();
  cid   uuid;
  alone boolean;
  p     public.badge_progress;
  gap   integer := 0;
begin
  select v.channel_id into cid from public.voice_participants v
   where v.user_id = me and v.session_id = badge_tick.session and v.last_seen > now() - interval '35 seconds';
  if cid is null then return; end if;

  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;

  -- Only real time that has passed counts, so calling this faster earns nothing extra.
  -- Background tabs can be slowed to one tick a minute, hence the 90 second allowance.
  if p.tick_session = badge_tick.session and now() - p.tick_at <= interval '90 seconds' then
    gap := round(extract(epoch from now() - p.tick_at));
  end if;

  alone := not exists (select 1 from public.voice_participants v
                        where v.channel_id = cid and v.user_id <> me
                          and v.last_seen > now() - interval '35 seconds');

  update public.badge_progress set
    listen_seconds = listen_seconds + case when listening then gap else 0 end,
    alone_seconds  = alone_seconds  + case when alone     then gap else 0 end,
    stream_seconds = stream_seconds + case when sharing   then gap else 0 end,
    tick_session = badge_tick.session,
    tick_at = now()
  where user_id = me
  returning * into p;

  if p.listen_seconds >= 3600  then perform private.award_badge(me, 'dj');       end if;
  if p.alone_seconds  >= 10800 then perform private.award_badge(me, 'chilling'); end if;
  if p.stream_seconds >= 1800  then perform private.award_badge(me, 'streamer'); end if;
end;
$$;

-- ---------- Message badges: 10 / 100 / 1000, and Annoying ----------
create or replace function private.badge_on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  total  integer;
  streak integer;
begin
  insert into public.badge_progress (user_id, messages_sent) values (new.author_id, 1)
  on conflict (user_id) do update set messages_sent = public.badge_progress.messages_sent + 1
  returning messages_sent into total;

  if total >= 10   then perform private.award_badge(new.author_id, 'msg_10');   end if;
  if total >= 100  then perform private.award_badge(new.author_id, 'msg_100');  end if;
  if total >= 1000 then perform private.award_badge(new.author_id, 'msg_1000'); end if;

  -- Annoying: 24 direct messages in a row with no reply.
  if tg_table_name = 'direct_messages' then
    select count(*) into streak from public.direct_messages m
     where m.conversation_id = new.conversation_id and m.author_id = new.author_id
       and m.created_at > coalesce((select max(r.created_at) from public.direct_messages r
                                     where r.conversation_id = new.conversation_id
                                       and r.author_id <> new.author_id), '-infinity');
    if streak >= 24 then perform private.award_badge(new.author_id, 'annoying'); end if;
  end if;
  return null;
exception when others then
  return null; -- a badge problem must never stop a message from being sent
end;
$$;

drop trigger if exists c_badges_messages on public.messages;
create trigger c_badges_messages after insert on public.messages
  for each row execute function private.badge_on_message();
drop trigger if exists c_badges_direct_messages on public.direct_messages;
create trigger c_badges_direct_messages after insert on public.direct_messages
  for each row execute function private.badge_on_message();

-- ---------- Community shop ----------
create or replace function private.badge_on_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.shop_items s
              where s.id = new.item_id and s.creator_id is not null and s.creator_id <> new.user_id) then
    perform private.award_badge(new.user_id, 'shopper');
  end if;
  return null;
end;
$$;
drop trigger if exists c_badges_items on public.user_items;
create trigger c_badges_items after insert on public.user_items
  for each row execute function private.badge_on_item();

-- ---------- 2+ friends ----------
create or replace function private.check_friend_badge(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.friendships
       where status = 'accepted' and uid in (requester_id, addressee_id)) >= 2 then
    perform private.award_badge(uid, 'friends');
  end if;
end;
$$;

create or replace function private.badge_on_friend() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'accepted' then
    perform private.check_friend_badge(new.requester_id);
    perform private.check_friend_badge(new.addressee_id);
  end if;
  return null;
end;
$$;
drop trigger if exists c_badges_friends on public.friendships;
create trigger c_badges_friends after insert or update of status on public.friendships
  for each row execute function private.badge_on_friend();

-- ---------- Reading badges ----------
-- Everything a person has right now. Richest and Poorest are worked out on the spot (ties share).
create or replace function public.profile_badges(uid uuid) returns setof text
language sql stable security definer set search_path = '' as $$
  select badge_id from public.user_badges where user_id = uid
  union all
  select 'richest' from public.wallets w
   where w.user_id = uid
     and w.credits = (select max(credits) from public.wallets)
     and w.credits > (select min(credits) from public.wallets)
  union all
  select 'poorest' from public.wallets w
   where w.user_id = uid
     and w.credits = (select min(credits) from public.wallets)
     and w.credits < (select max(credits) from public.wallets);
$$;

-- Your own totals, for the "12 / 60 minutes" hints.
create or replace function public.my_badge_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listen',   coalesce(p.listen_seconds, 0),
    'alone',    coalesce(p.alone_seconds, 0),
    'stream',   coalesce(p.stream_seconds, 0),
    'messages', coalesce(p.messages_sent, 0),
    'friends',  (select count(*) from public.friendships f
                  where f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id)))
  from (select 1) x
  left join public.badge_progress p on p.user_id = auth.uid();
$$;

revoke execute on function private.award_badge(uuid, text), private.badge_on_message(),
  private.badge_on_item(), private.check_friend_badge(uuid), private.badge_on_friend()
  from public, anon, authenticated;
revoke execute on function public.badge_tick(uuid, boolean, boolean), public.profile_badges(uuid),
  public.my_badge_progress() from public, anon;
grant execute on function public.badge_tick(uuid, boolean, boolean), public.profile_badges(uuid),
  public.my_badge_progress() to authenticated;

-- ---------- Count what people have ALREADY done ----------
insert into public.badge_progress (user_id, messages_sent)
select author_id, count(*) from (
  select author_id from public.messages
  union all
  select author_id from public.direct_messages
) m group by author_id
on conflict (user_id) do update
  set messages_sent = greatest(public.badge_progress.messages_sent, excluded.messages_sent);

insert into public.user_badges (user_id, badge_id)
select p.user_id, t.badge from public.badge_progress p
join (values ('msg_10', 10), ('msg_100', 100), ('msg_1000', 1000)) t (badge, need) on p.messages_sent >= t.need
on conflict do nothing;

insert into public.user_badges (user_id, badge_id)
select distinct u.user_id, 'shopper' from public.user_items u
join public.shop_items s on s.id = u.item_id
where s.creator_id is not null and s.creator_id <> u.user_id
on conflict do nothing;

select private.check_friend_badge(id) from public.profiles;

insert into public.user_badges (user_id, badge_id)
select distinct author_id, 'annoying' from (
  select m.author_id, count(*) as streak
    from public.direct_messages m
   where m.created_at > coalesce((select max(r.created_at) from public.direct_messages r
                                   where r.conversation_id = m.conversation_id and r.author_id <> m.author_id), '-infinity')
   group by m.conversation_id, m.author_id
) s where streak >= 24
on conflict do nothing;

commit;
