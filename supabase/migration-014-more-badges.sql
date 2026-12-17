-- Update 15: 58 MORE BADGES (regular, weekly-live and secret).
-- Run ONCE in Supabase > SQL Editor, AFTER migration-013, and BEFORE you redeploy the site. Safe to run again.
begin;

-- ---------- Extra counters ----------
alter table public.badge_progress
  add column if not exists voice_seconds integer not null default 0,
  add column if not exists jukebox       integer not null default 0,
  add column if not exists shop_visits   integer not null default 0,
  add column if not exists badge_opens   integer not null default 0,
  add column if not exists mentions_got  integer not null default 0,
  add column if not exists last_event_at timestamptz,
  add column if not exists tz_offset     integer not null default 0,   -- minutes east of UTC, reported by the browser
  add column if not exists streak        integer not null default 0,
  add column if not exists streak_date   date,
  add column if not exists ghost_since   timestamptz,
  add column if not exists had_company   boolean not null default false;

create table if not exists public.badge_voice_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day     date not null,
  seconds integer not null default 0,
  primary key (user_id, day)
);
create table if not exists public.badge_mentions (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  mentioned_id uuid not null references public.profiles (id) on delete cascade,
  primary key (user_id, mentioned_id)
);
alter table public.badge_voice_days enable row level security;
alter table public.badge_mentions   enable row level security;
revoke all on public.badge_voice_days, public.badge_mentions from anon, authenticated;

create index if not exists messages_created_idx        on public.messages (created_at);
create index if not exists direct_messages_created_idx on public.direct_messages (created_at);

-- ---------- Badge lists (keep in sync with src/lib/badges.tsx) ----------
create or replace function private.secret_ids() returns text[] language sql immutable set search_path = '' as $$
  select array['talking_to_myself','echo','wall_of_text','one_letter','ghost','insomnia','bottomless_bowl','lucky_7s','nice',
    'buyers_remorse','self_promo','left_on_read','reply_guy','double_ping','ghost_town','birthday','holiday_spirit','day_one',
    'full_house','completionist','secret_collector','badge_hunter'];
$$;
-- Badges earned for good that are not secret (what Completionist needs). Live badges are left out.
create or replace function private.regular_ids() returns text[] language sql immutable set search_path = '' as $$
  select array['dj','chilling','annoying','streamer','shopper','friends','msg_10','msg_100','msg_1000',
    'welcome_mat','town_crier','popular','wingman','ping_pong','mentioned','spotlight','regular','marathon','open_mic','headliner',
    'jukebox_hero','designer','best_seller','famous_chef','window_shopper','spendthrift','hoarder','fashionista','outfit',
    'face_reveal','storyteller','dressed_up','streak_3','streak_7','streak_30','night_owl','early_bird',
    'veteran_30','veteran_100','veteran_365','notify_me','mod_mode','last_standing'];
$$;

-- Badges about badges: Secret Collector, Full House, Completionist.
create or replace function private.badge_meta(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare have text[];
begin
  select coalesce(array_agg(badge_id), '{}') into have from public.user_badges where user_id = uid;
  if (select count(*) from unnest(have) h where h = any (private.secret_ids()) and h <> 'secret_collector') >= 3 then
    perform private.award_badge(uid, 'secret_collector');
  end if;
  if private.regular_ids() <@ have then perform private.award_badge(uid, 'completionist'); end if;
  if array['msg_10','friends','streak_3','regular','veteran_30'] <@ have then perform private.award_badge(uid, 'full_house'); end if;
end;
$$;

-- Same as before, but a NEW badge now also runs the badge-about-badges checks.
create or replace function private.award_badge(uid uuid, badge text) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.user_badges (user_id, badge_id) values (uid, badge) on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform private.badge_meta(uid); end if;
end;
$$;

-- ---------- Voice: hours, marathon, full call, stream, 4 AM, ghost town ----------
create or replace function public.badge_tick(session uuid, listening boolean, sharing boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := private.require_user();
  cid    uuid;
  joined timestamptz;
  others integer;
  alone  boolean;
  p      public.badge_progress;
  gap    integer := 0;
  fresh  boolean;
  hr     integer;
begin
  select v.channel_id, v.joined_at into cid, joined from public.voice_participants v
   where v.user_id = me and v.session_id = badge_tick.session and v.last_seen > now() - interval '35 seconds';
  if cid is null then return; end if;

  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;

  fresh := p.tick_session = badge_tick.session and now() - p.tick_at <= interval '90 seconds';
  if fresh then gap := round(extract(epoch from now() - p.tick_at)); end if;

  select count(*) into others from public.voice_participants v
   where v.channel_id = cid and v.user_id <> me and v.last_seen > now() - interval '35 seconds';
  alone := others = 0;
  hr := extract(hour from (now() at time zone 'utc') + make_interval(mins => p.tz_offset))::integer;

  update public.badge_progress set
    listen_seconds = listen_seconds + case when listening then gap else 0 end,
    alone_seconds  = alone_seconds  + case when alone     then gap else 0 end,
    stream_seconds = stream_seconds + case when sharing   then gap else 0 end,
    voice_seconds  = voice_seconds  + gap,
    had_company    = case when not fresh then not alone else had_company or not alone end,
    ghost_since    = case when not alone then null
                          when not fresh or not had_company then null
                          else coalesce(ghost_since, now()) end,
    tick_session = badge_tick.session,
    tick_at = now()
  where user_id = me
  returning * into p;

  if gap > 0 then
    insert into public.badge_voice_days (user_id, day, seconds) values (me, (now() at time zone 'utc')::date, gap)
    on conflict (user_id, day) do update set seconds = public.badge_voice_days.seconds + excluded.seconds;
  end if;

  if p.listen_seconds >= 3600  then perform private.award_badge(me, 'dj');       end if;
  if p.alone_seconds  >= 10800 then perform private.award_badge(me, 'chilling'); end if;
  if p.stream_seconds >= 1800  then perform private.award_badge(me, 'streamer'); end if;
  if p.voice_seconds  >= 36000 then perform private.award_badge(me, 'regular');  end if;
  if now() - joined   >= interval '4 hours' then perform private.award_badge(me, 'marathon'); end if;
  if others + 1 >= 5 then perform private.award_badge(me, 'open_mic'); end if;
  if sharing and others >= 3 then perform private.award_badge(me, 'headliner'); end if;
  if alone and hr = 4 then perform private.award_badge(me, 'insomnia'); end if;
  if p.ghost_since is not null and now() - p.ghost_since >= interval '30 minutes' then perform private.award_badge(me, 'ghost_town'); end if;
  if not exists (select 1 from public.presence r where r.user_id <> me and r.last_seen > now() - interval '75 seconds') then
    perform private.award_badge(me, 'last_standing');
  end if;
end;
$$;

-- ---------- Opening the site: streaks, account age, birthday, holidays, day one, left on read ----------
create or replace function public.badge_checkin(tz integer default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me    uuid := private.require_user();
  off   integer := greatest(-840, least(840, coalesce(tz, 0)));
  today date := ((now() at time zone 'utc') + make_interval(mins => off))::date;
  p     public.badge_progress;
  made  timestamptz;
  age   integer;
  md    text := to_char(today, 'MM-DD');
begin
  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;
  if p.streak_date is null or today > p.streak_date then
    update public.badge_progress set
      streak = case when p.streak_date = today - 1 then p.streak + 1 else 1 end,
      streak_date = today, tz_offset = off
    where user_id = me returning * into p;
  else
    update public.badge_progress set tz_offset = off where user_id = me;
  end if;
  if p.streak >= 3  then perform private.award_badge(me, 'streak_3');  end if;
  if p.streak >= 7  then perform private.award_badge(me, 'streak_7');  end if;
  if p.streak >= 30 then perform private.award_badge(me, 'streak_30'); end if;

  select created_at into made from public.profiles where id = me;
  age := floor(extract(epoch from now() - made) / 86400)::integer;
  if age >= 30  then perform private.award_badge(me, 'veteran_30');  end if;
  if age >= 100 then perform private.award_badge(me, 'veteran_100'); end if;
  if age >= 365 then perform private.award_badge(me, 'veteran_365'); end if;
  if md = to_char(made, 'MM-DD') and today > made::date then perform private.award_badge(me, 'birthday'); end if;
  if md in ('12-25', '01-01', '10-31') then perform private.award_badge(me, 'holiday_spirit'); end if;
  if (select count(*) from public.profiles where created_at <= made) <= 10 then perform private.award_badge(me, 'day_one'); end if;

  if exists (
    select 1 from public.dm_conversations c
     where me in (c.user_a, c.user_b)
       and (select m.author_id from public.direct_messages m where m.conversation_id = c.id order by m.created_at desc limit 1) = me
       and (select max(m.created_at) from public.direct_messages m where m.conversation_id = c.id) < now() - interval '7 days'
  ) then perform private.award_badge(me, 'left_on_read'); end if;

  if not exists (select 1 from public.presence r where r.user_id <> me and r.last_seen > now() - interval '75 seconds') then
    perform private.award_badge(me, 'last_standing');
  end if;
end;
$$;

-- ---------- Small counters the website reports (shop visits, badge list opens, songs played) ----------
create or replace function public.badge_event(kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); p public.badge_progress;
begin
  if kind not in ('shop_visit', 'badge_open') then return; end if;
  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;
  if p.last_event_at is not null and now() - p.last_event_at < interval '5 seconds' then return; end if;  -- no spamming
  update public.badge_progress set last_event_at = now(),
    shop_visits = shop_visits + case when kind = 'shop_visit' then 1 else 0 end,
    badge_opens = badge_opens + case when kind = 'badge_open' then 1 else 0 end
  where user_id = me returning * into p;
  if p.shop_visits >= 20 then perform private.award_badge(me, 'window_shopper'); end if;
  if p.badge_opens >= 50 then perform private.award_badge(me, 'badge_hunter'); end if;
end;
$$;

create or replace function public.badge_jukebox(session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); p public.badge_progress;
begin
  if not exists (select 1 from public.voice_participants v where v.user_id = me and v.session_id = badge_jukebox.session
                    and v.last_seen > now() - interval '35 seconds') then return; end if;
  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;
  if p.last_event_at is not null and now() - p.last_event_at < interval '5 seconds' then return; end if;
  update public.badge_progress set last_event_at = now(), jukebox = jukebox + 1 where user_id = me returning * into p;
  if p.jukebox >= 25 then perform private.award_badge(me, 'jukebox_hero'); end if;
end;
$$;

-- ---------- Messages (servers and DMs) ----------
create or replace function private.badge_on_message_2() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  a     uuid := new.author_id;
  tz    integer;
  h     integer;
  sid   uuid;
  ids   uuid[];
  m     uuid;
  own   text;
  total integer;
  cnt   integer;
  dc    integer;
  sw    integer;
  mine  integer;
  ua    uuid;
  ub    uuid;
begin
  select tz_offset into tz from public.badge_progress where user_id = a;
  h := extract(hour from (now() at time zone 'utc') + make_interval(mins => coalesce(tz, 0)))::integer;
  if h >= 2 and h < 5 then perform private.award_badge(a, 'night_owl');  end if;
  if h >= 5 and h < 7 then perform private.award_badge(a, 'early_bird'); end if;
  if char_length(new.content) > 1500 then perform private.award_badge(a, 'wall_of_text'); end if;
  if lower(btrim(new.content)) = 'k' then perform private.award_badge(a, 'one_letter'); end if;
  if exists (select 1 from public.user_status s where s.user_id = a and s.status = 'invisible') then
    perform private.award_badge(a, 'ghost');
  end if;

  if tg_table_name = 'messages' then
    select c.server_id into sid from public.channels c where c.id = new.channel_id;
    select count(*), count(distinct t.content) into cnt, dc from (
      select x.content from public.messages x where x.channel_id = new.channel_id and x.author_id = a
       order by x.created_at desc limit 5) t;
    if cnt = 5 and dc = 1 then perform private.award_badge(a, 'echo'); end if;

    if (select count(*) from public.server_members where server_id = sid) = 1 then
      perform private.award_badge(a, 'talking_to_myself');
    else
      select count(*) filter (where t.author_id = a) into cnt from (
        select x.author_id from public.messages x where x.channel_id = new.channel_id order by x.created_at desc limit 6) t;
      if cnt = 6 then perform private.award_badge(a, 'reply_guy'); end if;
    end if;

    if position('@' in new.content) > 0 then
      select username into own from public.profiles where id = a;
      if new.content ~* ('(^|[^A-Za-z0-9_])@' || own || '([^A-Za-z0-9_]|$)') then perform private.award_badge(a, 'double_ping'); end if;
      ids := private.mentioned_in_server(sid, a, new.content);
      foreach m in array ids loop
        insert into public.badge_progress (user_id, mentions_got) values (m, 1)
        on conflict (user_id) do update set mentions_got = public.badge_progress.mentions_got + 1
        returning mentions_got into total;
        if total >= 25 then perform private.award_badge(m, 'mentioned'); end if;
        insert into public.badge_mentions (user_id, mentioned_id) values (a, m) on conflict do nothing;
      end loop;
      if (select count(*) from public.badge_mentions where user_id = a) >= 10 then perform private.award_badge(a, 'spotlight'); end if;
    end if;
  else
    select count(*), count(distinct t.content) into cnt, dc from (
      select x.content from public.direct_messages x where x.conversation_id = new.conversation_id and x.author_id = a
       order by x.created_at desc limit 5) t;
    if cnt = 5 and dc = 1 then perform private.award_badge(a, 'echo'); end if;

    -- Ping Pong: the last 20 messages bounce between both of you.
    select count(*), count(*) filter (where t.prev is not null and t.prev <> t.author_id), count(*) filter (where t.author_id = a)
      into cnt, sw, mine
      from (select x.author_id, lag(x.author_id) over (order by x.created_at) as prev
              from (select author_id, created_at from public.direct_messages
                     where conversation_id = new.conversation_id order by created_at desc limit 20) x) t;
    if cnt = 20 and sw >= 12 and mine between 7 and 13 then
      select user_a, user_b into ua, ub from public.dm_conversations where id = new.conversation_id;
      perform private.award_badge(ua, 'ping_pong');
      perform private.award_badge(ub, 'ping_pong');
    end if;
  end if;
  return null;
exception when others then
  return null; -- a badge problem must never stop a message from being sent
end;
$$;
drop trigger if exists c_badges2_messages on public.messages;
create trigger c_badges2_messages after insert on public.messages for each row execute function private.badge_on_message_2();
drop trigger if exists c_badges2_direct_messages on public.direct_messages;
create trigger c_badges2_direct_messages after insert on public.direct_messages for each row execute function private.badge_on_message_2();

-- ---------- Servers: someone joins a server you own ----------
create or replace function private.badge_on_join() returns trigger
language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  select owner_id into owner from public.servers where id = new.server_id;
  if owner is not null and owner <> new.user_id then
    perform private.award_badge(owner, 'welcome_mat');
    if (select count(distinct m.user_id) from public.server_members m join public.servers s on s.id = m.server_id
         where s.owner_id = owner and m.user_id <> owner) >= 5 then
      perform private.award_badge(owner, 'town_crier');
    end if;
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_join on public.server_members;
create trigger c_badges_join after insert on public.server_members for each row execute function private.badge_on_join();

-- ---------- Friends: 10 friends, and Wingman ----------
create or replace function private.check_friend_badge(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  select count(*) into n from public.friendships where status = 'accepted' and uid in (requester_id, addressee_id);
  if n >= 2  then perform private.award_badge(uid, 'friends'); end if;
  if n >= 10 then perform private.award_badge(uid, 'popular'); end if;
end;
$$;

create or replace function private.badge_on_friend() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if new.status = 'accepted' then
    perform private.check_friend_badge(new.requester_id);
    perform private.check_friend_badge(new.addressee_id);
    -- Wingman: a friend of both people, who knew them both before they met each other.
    for c in
      select fa.other from
        (select case when requester_id = new.requester_id then addressee_id else requester_id end as other, created_at
           from public.friendships where status = 'accepted' and id <> new.id and new.requester_id in (requester_id, addressee_id)) fa
        join
        (select case when requester_id = new.addressee_id then addressee_id else requester_id end as other, created_at
           from public.friendships where status = 'accepted' and id <> new.id and new.addressee_id in (requester_id, addressee_id)) fb
        on fa.other = fb.other
       where fa.created_at < new.created_at and fb.created_at < new.created_at
    loop
      perform private.award_badge(c, 'wingman');
    end loop;
  end if;
  return null;
end;
$$;

-- ---------- Shop ----------
create or replace function private.badge_on_new_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.creator_id is not null then perform private.award_badge(new.creator_id, 'designer'); end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_new_item on public.shop_items;
create trigger c_badges_new_item after insert on public.shop_items for each row execute function private.badge_on_new_item();

create or replace function private.badge_on_sale() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.item_sales where creator_id = new.creator_id) >= 10 then perform private.award_badge(new.creator_id, 'best_seller'); end if;
  if (select coalesce(sum(earned), 0) from public.item_sales where creator_id = new.creator_id) >= 500 then perform private.award_badge(new.creator_id, 'famous_chef'); end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_sale on public.item_sales;
create trigger c_badges_sale after insert on public.item_sales for each row execute function private.badge_on_sale();

create or replace function private.badge_on_item_2() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.user_items where user_id = new.user_id) >= 10 then perform private.award_badge(new.user_id, 'fashionista'); end if;
  if exists (select 1 from public.shop_items s where s.id = new.item_id and s.creator_id = new.user_id) then
    perform private.award_badge(new.user_id, 'self_promo');
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_items2 on public.user_items;
create trigger c_badges_items2 after insert on public.user_items for each row execute function private.badge_on_item_2();

create or replace function private.badge_on_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.amount < 0 and (select coalesce(-sum(amount), 0) from public.credit_ledger where user_id = new.user_id and amount < 0) >= 1000 then
    perform private.award_badge(new.user_id, 'spendthrift');
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_ledger on public.credit_ledger;
create trigger c_badges_ledger after insert on public.credit_ledger for each row execute function private.badge_on_ledger();

create or replace function private.badge_on_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.credits is not distinct from old.credits then return null; end if;
  if new.credits >= 1000 then perform private.award_badge(new.user_id, 'hoarder'); end if;
  if new.credits = 777 then perform private.award_badge(new.user_id, 'lucky_7s'); end if;
  if new.credits in (69, 420) then perform private.award_badge(new.user_id, 'nice'); end if;
  if tg_op = 'UPDATE' and old.credits > 0 and new.credits = 0 then perform private.award_badge(new.user_id, 'bottomless_bowl'); end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_wallet on public.wallets;
create trigger c_badges_wallet after insert or update of credits on public.wallets for each row execute function private.badge_on_wallet();

-- ---------- Profile: picture, bio, outfit, shown badges, buyer's remorse ----------
create or replace function private.badge_on_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; o text; n text;
begin
  if new.avatar_path is not null then perform private.award_badge(new.id, 'face_reveal'); end if;
  if btrim(coalesce(new.bio, '')) <> '' then perform private.award_badge(new.id, 'storyteller'); end if;
  if new.equipped_decoration is not null and new.equipped_effect is not null and new.equipped_frame is not null then
    perform private.award_badge(new.id, 'outfit');
  end if;
  if new.shown_badges is distinct from old.shown_badges
     and (select count(*) from public.user_badges b where b.user_id = new.id and b.badge_id = any (new.shown_badges)) >= 5 then
    perform private.award_badge(new.id, 'dressed_up');
  end if;
  foreach k in array array['decoration', 'effect', 'frame'] loop
    o := case k when 'decoration' then old.equipped_decoration when 'effect' then old.equipped_effect else old.equipped_frame end;
    n := case k when 'decoration' then new.equipped_decoration when 'effect' then new.equipped_effect else new.equipped_frame end;
    if o is not null and n is null and exists (
      select 1 from public.user_items u where u.user_id = new.id and u.item_id = o and u.acquired_at > now() - interval '60 seconds'
    ) then perform private.award_badge(new.id, 'buyers_remorse'); end if;
  end loop;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_profile on public.profiles;
create trigger c_badges_profile after update on public.profiles for each row execute function private.badge_on_profile();

-- ---------- Push on, server muted then unmuted ----------
create or replace function private.badge_on_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.award_badge(new.user_id, 'notify_me');
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_push on public.push_subscriptions;
create trigger c_badges_push after insert on public.push_subscriptions for each row execute function private.badge_on_push();

create or replace function private.badge_on_unmute() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.user_id = auth.uid() and exists (select 1 from public.servers s where s.id = old.server_id) then
    perform private.award_badge(old.user_id, 'mod_mode');
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_unmute on public.muted_servers;
create trigger c_badges_unmute after delete on public.muted_servers for each row execute function private.badge_on_unmute();

-- ---------- Weekly live badges ----------
create or replace function private.weekly_top_chatters() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (
    select author_id, count(*) as n from (
      select author_id from public.messages where created_at > now() - interval '7 days'
      union all
      select author_id from public.direct_messages where created_at > now() - interval '7 days') m
    group by author_id)
  select author_id from t where n >= 10 and n = (select max(n) from t);
$$;
create or replace function private.weekly_top_voice() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (
    select user_id, sum(seconds) as s from public.badge_voice_days where day > (now() at time zone 'utc')::date - 7 group by user_id)
  select user_id from t where s >= 3600 and s = (select max(s) from t);
$$;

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
     and w.credits < (select max(credits) from public.wallets)
  union all
  select 'chatterbox_week' where uid in (select private.weekly_top_chatters())
  union all
  select 'voice_royalty'   where uid in (select private.weekly_top_voice());
$$;

create or replace function public.my_badge_progress() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listen',   coalesce(p.listen_seconds, 0),
    'alone',    coalesce(p.alone_seconds, 0),
    'stream',   coalesce(p.stream_seconds, 0),
    'messages', coalesce(p.messages_sent, 0),
    'friends',  (select count(*) from public.friendships f
                  where f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id)),
    'voice',    coalesce(p.voice_seconds, 0),
    'jukebox',  coalesce(p.jukebox, 0),
    'shop',     coalesce(p.shop_visits, 0),
    'mentions', coalesce(p.mentions_got, 0),
    'streak',   coalesce(p.streak, 0),
    'spotlight', (select count(*) from public.badge_mentions b where b.user_id = auth.uid()),
    'sold',     (select count(*) from public.item_sales s where s.creator_id = auth.uid()),
    'made',     (select coalesce(sum(s.earned), 0) from public.item_sales s where s.creator_id = auth.uid()),
    'spent',    (select coalesce(-sum(l.amount), 0) from public.credit_ledger l where l.user_id = auth.uid() and l.amount < 0),
    'owned',    (select count(*) from public.user_items u where u.user_id = auth.uid()))
  from (select 1) x
  left join public.badge_progress p on p.user_id = auth.uid();
$$;

revoke execute on function private.badge_meta(uuid), private.badge_on_message_2(), private.badge_on_join(),
  private.badge_on_new_item(), private.badge_on_sale(), private.badge_on_item_2(), private.badge_on_ledger(),
  private.badge_on_wallet(), private.badge_on_profile(), private.badge_on_push(), private.badge_on_unmute(),
  private.weekly_top_chatters(), private.weekly_top_voice(), private.secret_ids(), private.regular_ids()
  from public, anon, authenticated;
revoke execute on function public.badge_checkin(integer), public.badge_event(text), public.badge_jukebox(uuid),
  public.badge_tick(uuid, boolean, boolean), public.profile_badges(uuid), public.my_badge_progress() from public, anon;
grant execute on function public.badge_checkin(integer), public.badge_event(text), public.badge_jukebox(uuid),
  public.badge_tick(uuid, boolean, boolean), public.profile_badges(uuid), public.my_badge_progress() to authenticated;

-- ---------- Count what people have ALREADY done ----------
insert into public.user_badges (user_id, badge_id) select id, 'face_reveal' from public.profiles where avatar_path is not null on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select id, 'storyteller' from public.profiles where btrim(coalesce(bio, '')) <> '' on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select id, 'outfit' from public.profiles
  where equipped_decoration is not null and equipped_effect is not null and equipped_frame is not null on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select distinct creator_id, 'designer' from public.shop_items where creator_id is not null on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select creator_id, 'best_seller' from public.item_sales group by creator_id having count(*) >= 10 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select creator_id, 'famous_chef' from public.item_sales group by creator_id having sum(earned) >= 500 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select user_id, 'fashionista' from public.user_items group by user_id having count(*) >= 10 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select distinct u.user_id, 'self_promo' from public.user_items u
  join public.shop_items s on s.id = u.item_id where s.creator_id = u.user_id on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select user_id, 'spendthrift' from public.credit_ledger where amount < 0 group by user_id having -sum(amount) >= 1000 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select user_id, 'hoarder' from public.wallets where credits >= 1000 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select distinct user_id, 'notify_me' from public.push_subscriptions on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select distinct s.owner_id, 'welcome_mat' from public.servers s
  join public.server_members m on m.server_id = s.id and m.user_id <> s.owner_id on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select s.owner_id, 'town_crier' from public.servers s
  join public.server_members m on m.server_id = s.id and m.user_id <> s.owner_id group by s.owner_id having count(distinct m.user_id) >= 5 on conflict do nothing;
select private.check_friend_badge(id) from public.profiles;

commit;
