-- Update 17: about 100 MORE BADGES (chat, social, voice, shop, quests, profile, habits, seasonal, weekly, secret).
-- Run ONCE in Supabase > SQL Editor, AFTER migration-015, and BEFORE you redeploy the site. Safe to run again.
begin;

-- ---------- Extra counters and helper tables ----------
alter table public.badge_progress
  add column if not exists images              integer not null default 0,
  add column if not exists links               integer not null default 0,
  add column if not exists questions           integer not null default 0,
  add column if not exists quick_replies       integer not null default 0,
  add column if not exists wardrobe            integer not null default 0,
  add column if not exists avatar_changes      integer not null default 0,
  add column if not exists night_voice_seconds integer not null default 0,
  add column if not exists movie_seconds       integer not null default 0,
  add column if not exists mute_since          timestamptz,
  add column if not exists duo_since           timestamptz,
  add column if not exists pinch_since         timestamptz,
  add column if not exists dnd_since           timestamptz;

-- "Count different things": servers messaged in, people DMed, statuses used, weekends active...
create table if not exists public.badge_marks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind    text not null,
  key     text not null,
  primary key (user_id, kind, key)
);
create table if not exists public.badge_songs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  session uuid not null,
  track   text not null,
  plays   integer not null default 0,
  primary key (user_id, session, track)
);
create table if not exists public.badge_daily (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day     date not null,
  jukebox integer not null default 0,
  primary key (user_id, day)
);
alter table public.badge_marks enable row level security;
alter table public.badge_songs enable row level security;
alter table public.badge_daily enable row level security;
revoke all on public.badge_marks, public.badge_songs, public.badge_daily from anon, authenticated;

-- Remember something and return how many different things of that kind there are now.
create or replace function private.mark(uid uuid, k text, v text) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.badge_marks (user_id, kind, key) values (uid, k, v) on conflict do nothing;
  return (select count(*) from public.badge_marks where user_id = uid and kind = k);
end;
$$;

-- ---------- Badge lists (keep in sync with src/lib/badges.tsx and src/lib/badges-more.tsx) ----------
create or replace function private.secret_ids() returns text[] language sql immutable set search_path = '' as $$
  select array['talking_to_myself','echo','wall_of_text','one_letter','ghost','insomnia','bottomless_bowl','lucky_7s','nice',
    'buyers_remorse','self_promo','left_on_read','reply_guy','double_ping','ghost_town','birthday','holiday_spirit','day_one',
    'full_house','completionist','secret_collector','badge_hunter',
    'indoor_voice','wrong_number','lurker','leet','soup_not_found','pi_soup','dethroned','usurper','rags_to_riches','speedrun',
    'rubber_duck','konami','archaeologist','alone_together','emoji_only','hundred_club'];
$$;
-- Earned for good, not secret, not live, not seasonal (what Completionist needs).
create or replace function private.regular_ids() returns text[] language sql immutable set search_path = '' as $$
  select array['dj','chilling','annoying','streamer','shopper','friends','msg_10','msg_100','msg_1000',
    'welcome_mat','town_crier','popular','wingman','ping_pong','mentioned','spotlight','regular','marathon','open_mic','headliner',
    'jukebox_hero','designer','best_seller','famous_chef','window_shopper','spendthrift','hoarder','fashionista','outfit',
    'face_reveal','storyteller','dressed_up','streak_3','streak_7','streak_30','night_owl','early_bird',
    'veteran_30','veteran_100','veteran_365','notify_me','mod_mode','last_standing',
    -- chat
    'shutterbug','film_roll','link_dropper','pen_pal','globetrotter','quick_draw','curious','msg_5000','msg_10000',
    -- social
    'landlord','packed_house','social_butterfly','old_friends','instant_match','daily_letters','mutual_admiration','bridge_builder',
    -- voice
    'silent_partner','movie_night','on_repeat','full_band','first_in','night_shift','always_on','radio_host','station_owner',
    -- shop
    'trendsetter','hit_single','first_customer','patron','soup_kitchen','free_sample','big_spender','bargain_hunter',
    'full_wardrobe','wardrobe_change','penny_pincher','gift_giver','santa',
    -- quests
    'quest_first','quest_regular','team_player','daily_grind','creeper_100','creeper_1000','linked_up',
    -- profile
    'mood_swing','fully_loaded','makeover','home_screen','sound_check','showroom','trophy_case',
    -- habits
    'streak_14','streak_60','streak_100','streak_365','veteran_500','veteran_1000','comeback_kid','streak_saver',
    'weekend_warrior','dawn_to_dusk','dnd_8h'];
$$;

-- Badges about badges: Secret Collector, Full House, Completionist, Speedrun, Hundred Club.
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
  if (select count(*) from public.user_badges b join public.profiles pr on pr.id = b.user_id
       where b.user_id = uid and b.earned_at <= pr.created_at + interval '24 hours') >= 5 then
    perform private.award_badge(uid, 'speedrun');
  end if;
  if cardinality(have) >= 100 then perform private.award_badge(uid, 'hundred_club'); end if;
end;
$$;

-- ---------- Voice ----------
create or replace function public.badge_tick(session uuid, listening boolean, sharing boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := private.require_user();
  cid    uuid;
  joined timestamptz;
  mut    boolean;
  others integer;
  alone  boolean;
  duo    boolean;
  p      public.badge_progress;
  gap    integer := 0;
  fresh  boolean;
  lt     timestamp;
  hr     integer;
begin
  select v.channel_id, v.joined_at, v.muted into cid, joined, mut from public.voice_participants v
   where v.user_id = me and v.session_id = badge_tick.session and v.last_seen > now() - interval '35 seconds';
  if cid is null then return; end if;

  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;

  fresh := p.tick_session = badge_tick.session and now() - p.tick_at <= interval '90 seconds';
  if fresh then gap := round(extract(epoch from now() - p.tick_at)); end if;

  select count(*) into others from public.voice_participants v
   where v.channel_id = cid and v.user_id <> me and v.last_seen > now() - interval '35 seconds';
  alone := others = 0;
  lt := (now() at time zone 'utc') + make_interval(mins => p.tz_offset);
  hr := extract(hour from lt)::integer;
  duo := others = 1 and exists (
    select 1 from public.voice_participants v
      join public.friendships f on f.status = 'accepted'
       and ((f.requester_id = me and f.addressee_id = v.user_id) or (f.addressee_id = me and f.requester_id = v.user_id))
     where v.channel_id = cid and v.user_id <> me and v.last_seen > now() - interval '35 seconds');

  update public.badge_progress set
    listen_seconds = listen_seconds + case when listening then gap else 0 end,
    alone_seconds  = alone_seconds  + case when alone     then gap else 0 end,
    stream_seconds = stream_seconds + case when sharing   then gap else 0 end,
    voice_seconds  = voice_seconds  + gap,
    night_voice_seconds = night_voice_seconds + case when hr between 0 and 4 then gap else 0 end,
    movie_seconds  = movie_seconds + case when sharing and others >= 3 then gap else 0 end,
    had_company    = case when not fresh then not alone else had_company or not alone end,
    ghost_since    = case when not alone then null
                          when not fresh or not had_company then null
                          else coalesce(ghost_since, now()) end,
    mute_since     = case when coalesce(mut, false) and others >= 1
                          then (case when fresh and mute_since is not null then mute_since else now() end) else null end,
    duo_since      = case when duo
                          then (case when fresh and duo_since is not null then duo_since else now() end) else null end,
    tick_session = badge_tick.session,
    tick_at = now()
  where user_id = me
  returning * into p;

  if gap > 0 then
    insert into public.badge_voice_days (user_id, day, seconds) values (me, (now() at time zone 'utc')::date, gap)
    on conflict (user_id, day) do update set seconds = public.badge_voice_days.seconds + excluded.seconds;
  end if;

  if p.listen_seconds >= 3600   then perform private.award_badge(me, 'dj');           end if;
  if p.listen_seconds >= 36000  then perform private.award_badge(me, 'radio_host');   end if;
  if p.listen_seconds >= 180000 then perform private.award_badge(me, 'station_owner'); end if;
  if p.alone_seconds  >= 10800  then perform private.award_badge(me, 'chilling');     end if;
  if p.stream_seconds >= 1800   then perform private.award_badge(me, 'streamer');     end if;
  if p.voice_seconds  >= 36000  then perform private.award_badge(me, 'regular');      end if;
  if p.voice_seconds  >= 360000 then perform private.award_badge(me, 'always_on');    end if;
  if p.night_voice_seconds >= 10800 then perform private.award_badge(me, 'night_shift'); end if;
  if p.movie_seconds  >= 7200   then perform private.award_badge(me, 'movie_night');  end if;
  if now() - joined   >= interval '4 hours' then perform private.award_badge(me, 'marathon'); end if;
  if others + 1 >= 5 then perform private.award_badge(me, 'open_mic'); end if;
  if others + 1 >= 8 then perform private.award_badge(me, 'full_band'); end if;
  if sharing and others >= 3 then perform private.award_badge(me, 'headliner'); end if;
  if others + 1 >= 3 and not exists (
       select 1 from public.voice_participants v where v.channel_id = cid and v.user_id <> me and v.joined_at < joined
     ) then perform private.award_badge(me, 'first_in'); end if;
  if alone and hr = 4 then perform private.award_badge(me, 'insomnia'); end if;
  if p.ghost_since is not null and now() - p.ghost_since >= interval '30 minutes' then perform private.award_badge(me, 'ghost_town'); end if;
  if p.mute_since is not null and now() - p.mute_since >= interval '30 minutes' then perform private.award_badge(me, 'silent_partner'); end if;
  if p.duo_since is not null and now() - p.duo_since >= interval '2 hours' then perform private.award_badge(me, 'alone_together'); end if;
  if to_char(lt, 'MM-DD') = '01-01' and hr = 0 and extract(minute from lt) < 5 then perform private.award_badge(me, 'auld_lang_syne'); end if;
  if p.messages_sent = 0 and p.voice_seconds >= 18000
     and (select created_at from public.profiles where id = me) < now() - interval '7 days' then
    perform private.award_badge(me, 'lurker');
  end if;
  if not exists (select 1 from public.presence r where r.user_id <> me and r.last_seen > now() - interval '75 seconds') then
    perform private.award_badge(me, 'last_standing');
  end if;
end;
$$;

-- Wrong Number: leave a call within 5 seconds of joining.
create or replace function private.badge_on_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if now() - old.joined_at < interval '5 seconds' then perform private.award_badge(old.user_id, 'wrong_number'); end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_leave on public.voice_participants;
create trigger c_badges_leave after delete on public.voice_participants for each row execute function private.badge_on_leave();

-- ---------- Songs: Jukebox Hero, On Repeat, weekly Jukebox Champion ----------
drop function if exists public.badge_jukebox(uuid);
create or replace function public.badge_jukebox(session uuid, track text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); p public.badge_progress; pl integer;
begin
  if not exists (select 1 from public.voice_participants v where v.user_id = me and v.session_id = badge_jukebox.session
                    and v.last_seen > now() - interval '35 seconds') then return; end if;
  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;
  if p.last_event_at is not null and now() - p.last_event_at < interval '5 seconds' then return; end if;
  update public.badge_progress set last_event_at = now(), jukebox = jukebox + 1 where user_id = me returning * into p;
  if p.jukebox >= 25 then perform private.award_badge(me, 'jukebox_hero'); end if;
  insert into public.badge_daily (user_id, day, jukebox) values (me, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set jukebox = public.badge_daily.jukebox + 1;
  if track is not null then
    insert into public.badge_songs (user_id, session, track, plays) values (me, badge_jukebox.session, left(track, 300), 1)
    on conflict (user_id, session, track) do update set plays = public.badge_songs.plays + 1
    returning plays into pl;
    if pl >= 3 then perform private.award_badge(me, 'on_repeat'); end if;
  end if;
end;
$$;

-- ---------- Small events the website reports ----------
create or replace function public.badge_event(kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user(); p public.badge_progress;
begin
  -- One-off easter eggs and checks. Awarding twice does nothing.
  if kind in ('installed', 'sound_test', 'konami', 'archaeologist') then
    perform private.award_badge(me, case kind when 'installed' then 'home_screen' when 'sound_test' then 'sound_check'
                                              when 'konami' then 'konami' else 'archaeologist' end);
    return;
  end if;
  if kind not in ('shop_visit', 'badge_open') then return; end if;
  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;
  if p.last_event_at is not null and now() - p.last_event_at < interval '5 seconds' then return; end if;
  update public.badge_progress set last_event_at = now(),
    shop_visits = shop_visits + case when kind = 'shop_visit' then 1 else 0 end,
    badge_opens = badge_opens + case when kind = 'badge_open' then 1 else 0 end
  where user_id = me returning * into p;
  if p.shop_visits >= 20 then perform private.award_badge(me, 'window_shopper'); end if;
  if p.badge_opens >= 50 then perform private.award_badge(me, 'badge_hunter'); end if;
end;
$$;

-- ---------- Opening the site: streaks, age, dates, old friends, comeback ----------
create or replace function public.badge_checkin(tz integer default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := private.require_user();
  off    integer := greatest(-840, least(840, coalesce(tz, 0)));
  lt     timestamp := (now() at time zone 'utc') + make_interval(mins => off);
  today  date := lt::date;
  p      public.badge_progress;
  prev   date;
  oldstreak integer;
  made   timestamptz;
  first_day timestamptz;
  age    integer;
  md     text := to_char(today, 'MM-DD');
  n      integer;
begin
  insert into public.badge_progress (user_id) values (me) on conflict do nothing;
  select * into p from public.badge_progress where user_id = me for update;
  prev := p.streak_date;
  oldstreak := p.streak;
  if p.streak_date is null or today > p.streak_date then
    update public.badge_progress set
      streak = case when p.streak_date = today - 1 then p.streak + 1 else 1 end,
      streak_date = today, tz_offset = off
    where user_id = me returning * into p;
    if prev is not null and today - prev >= 30 then perform private.award_badge(me, 'comeback_kid'); end if;
    if prev = today - 1 and oldstreak >= 2 and extract(hour from lt) = 23 and extract(minute from lt) >= 55 then
      perform private.award_badge(me, 'streak_saver');
    end if;
  else
    update public.badge_progress set tz_offset = off where user_id = me;
  end if;
  if p.streak >= 3   then perform private.award_badge(me, 'streak_3');   end if;
  if p.streak >= 7   then perform private.award_badge(me, 'streak_7');   end if;
  if p.streak >= 14  then perform private.award_badge(me, 'streak_14');  end if;
  if p.streak >= 30  then perform private.award_badge(me, 'streak_30');  end if;
  if p.streak >= 60  then perform private.award_badge(me, 'streak_60');  end if;
  if p.streak >= 100 then perform private.award_badge(me, 'streak_100'); end if;
  if p.streak >= 365 then perform private.award_badge(me, 'streak_365'); end if;

  if extract(dow from today) in (0, 6) then
    n := private.mark(me, 'weekend', to_char(today, 'IYYY-IW'));
    if n >= 8 then perform private.award_badge(me, 'weekend_warrior'); end if;
  end if;

  select created_at into made from public.profiles where id = me;
  select min(created_at) into first_day from public.profiles;
  age := floor(extract(epoch from now() - made) / 86400)::integer;
  if age >= 30   then perform private.award_badge(me, 'veteran_30');   end if;
  if age >= 100  then perform private.award_badge(me, 'veteran_100');  end if;
  if age >= 365  then perform private.award_badge(me, 'veteran_365');  end if;
  if age >= 500  then perform private.award_badge(me, 'veteran_500');  end if;
  if age >= 1000 then perform private.award_badge(me, 'veteran_1000'); end if;
  if md = to_char(made, 'MM-DD') and today > made::date then perform private.award_badge(me, 'birthday'); end if;
  if md in ('12-25', '01-01', '10-31') then perform private.award_badge(me, 'holiday_spirit'); end if;
  if (select count(*) from public.profiles where created_at <= made) <= 10 then perform private.award_badge(me, 'day_one'); end if;

  -- Seasonal dates
  if md = '03-14' then perform private.award_badge(me, 'pi_day');       end if;
  if md = '05-04' then perform private.award_badge(me, 'may_4th');      end if;
  if md = '02-29' then perform private.award_badge(me, 'leap_day');     end if;
  if md = '04-01' then perform private.award_badge(me, 'april_fools');  end if;
  if md = '02-14' then perform private.award_badge(me, 'valentine');    end if;
  if extract(dow from today) = 5 and extract(day from today) = 13 then perform private.award_badge(me, 'friday_13'); end if;
  if md = to_char(first_day, 'MM-DD') and today > first_day::date then perform private.award_badge(me, 'hearth_birthday'); end if;

  if exists (select 1 from public.friendships f
              where f.status = 'accepted' and me in (f.requester_id, f.addressee_id) and f.created_at < now() - interval '100 days') then
    perform private.award_badge(me, 'old_friends');
  end if;
  if p.pinch_since is not null and now() - p.pinch_since >= interval '30 days' then perform private.award_badge(me, 'penny_pincher'); end if;
  if p.dnd_since is not null and now() - p.dnd_since >= interval '8 hours'
     and exists (select 1 from public.user_status s where s.user_id = me and s.status = 'dnd') then
    perform private.award_badge(me, 'dnd_8h');
  end if;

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

-- ---------- Messages: images, links, questions, caps, emoji, quack, DM habits ----------
create or replace function private.badge_on_message_3() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  a     uuid := new.author_id;
  c     text := new.content;
  tz    integer;
  lt    timestamp;
  h     integer;
  ld    date;
  p     public.badge_progress;
  sid   uuid;
  prev  record;
  ua    uuid;
  ub    uuid;
  n     integer;
  emoji text := '^[\s' || chr(127744) || '-' || chr(129791) || chr(9728) || '-' || chr(10175) || chr(65039) || chr(8205) || ']+$';
begin
  select tz_offset into tz from public.badge_progress where user_id = a;
  lt := (now() at time zone 'utc') + make_interval(mins => coalesce(tz, 0));
  h  := extract(hour from lt)::integer;
  ld := lt::date;

  insert into public.badge_progress as bp (user_id, images, links, questions)
  values (a, case when new.image_path is not null then 1 else 0 end,
             case when c ~* 'https?://' then 1 else 0 end,
             case when position('?' in c) > 0 then 1 else 0 end)
  on conflict (user_id) do update set
    images = bp.images + excluded.images, links = bp.links + excluded.links, questions = bp.questions + excluded.questions
  returning * into p;

  if p.images >= 10   then perform private.award_badge(a, 'shutterbug');   end if;
  if p.images >= 100  then perform private.award_badge(a, 'film_roll');    end if;
  if p.links >= 25    then perform private.award_badge(a, 'link_dropper'); end if;
  if p.questions >= 25 then perform private.award_badge(a, 'curious');     end if;
  if p.messages_sent >= 5000  then perform private.award_badge(a, 'msg_5000');  end if;
  if p.messages_sent >= 10000 then perform private.award_badge(a, 'msg_10000'); end if;

  if char_length(c) >= 20 and c = upper(c) and c <> lower(c) then perform private.award_badge(a, 'indoor_voice'); end if;
  if lower(btrim(c)) = 'quack' then perform private.award_badge(a, 'rubber_duck'); end if;
  if c ~ emoji and c ~ '[^[:space:]]' then perform private.award_badge(a, 'emoji_only'); end if;

  if h < 7 then perform private.mark(a, 'dd_early', ld::text); end if;
  if h >= 22 then perform private.mark(a, 'dd_late', ld::text); end if;
  if (h < 7 or h >= 22) and exists (select 1 from public.badge_marks where user_id = a and kind = 'dd_early' and key = ld::text)
     and exists (select 1 from public.badge_marks where user_id = a and kind = 'dd_late' and key = ld::text) then
    perform private.award_badge(a, 'dawn_to_dusk');
  end if;

  if tg_table_name = 'messages' then
    select ch.server_id into sid from public.channels ch where ch.id = new.channel_id;
    if private.mark(a, 'srv', sid::text) >= 5 then perform private.award_badge(a, 'globetrotter'); end if;
  else
    if private.mark(a, 'dm', new.conversation_id::text) >= 10 then perform private.award_badge(a, 'pen_pal'); end if;

    -- Quick Draw: you answered the other person's message within a minute.
    select x.author_id, x.created_at into prev from public.direct_messages x
     where x.conversation_id = new.conversation_id and x.id <> new.id order by x.created_at desc limit 1;
    if found and prev.author_id <> a and new.created_at - prev.created_at < interval '60 seconds' then
      update public.badge_progress set quick_replies = quick_replies + 1 where user_id = a returning quick_replies into n;
      if n >= 25 then perform private.award_badge(a, 'quick_draw'); end if;
    end if;

    -- Daily Letters: this chat has messages on each of the last 7 days.
    if (select count(distinct (x.created_at at time zone 'utc')::date) from public.direct_messages x
         where x.conversation_id = new.conversation_id
           and x.created_at >= date_trunc('day', now() at time zone 'utc') - interval '6 days') = 7 then
      select user_a, user_b into ua, ub from public.dm_conversations where id = new.conversation_id;
      perform private.award_badge(ua, 'daily_letters');
      perform private.award_badge(ub, 'daily_letters');
    end if;
  end if;
  return null;
exception when others then
  return null; -- a badge problem must never stop a message from being sent
end;
$$;
drop trigger if exists c_badges_z_messages on public.messages;
create trigger c_badges_z_messages after insert on public.messages for each row execute function private.badge_on_message_3();
drop trigger if exists c_badges_z_direct_messages on public.direct_messages;
create trigger c_badges_z_direct_messages after insert on public.direct_messages for each row execute function private.badge_on_message_3();

-- Mutual Admiration: you @mentioned each other.
create or replace function private.badge_on_mention() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.badge_mentions b where b.user_id = new.mentioned_id and b.mentioned_id = new.user_id) then
    perform private.award_badge(new.user_id, 'mutual_admiration');
    perform private.award_badge(new.mentioned_id, 'mutual_admiration');
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_mention on public.badge_mentions;
create trigger c_badges_mention after insert on public.badge_mentions for each row execute function private.badge_on_mention();

-- ---------- Servers ----------
create or replace function private.badge_on_new_server() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.award_badge(new.owner_id, 'landlord');
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_server on public.servers;
create trigger c_badges_server after insert on public.servers for each row execute function private.badge_on_new_server();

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
    if (select count(*) from public.server_members where server_id = new.server_id) >= 10 then
      perform private.award_badge(owner, 'packed_house');
    end if;
  end if;
  if (select count(*) from public.server_members where user_id = new.user_id) >= 5 then
    perform private.award_badge(new.user_id, 'social_butterfly');
  end if;
  return null;
exception when others then return null;
end;
$$;

-- ---------- Friends: Instant Match, Wingman, Bridge Builder ----------
create or replace function private.badge_on_friend() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if new.status = 'accepted' then
    perform private.check_friend_badge(new.requester_id);
    perform private.check_friend_badge(new.addressee_id);
    if tg_op = 'UPDATE' and old.status = 'pending' and now() - new.created_at < interval '60 seconds' then
      perform private.award_badge(new.requester_id, 'instant_match');
      perform private.award_badge(new.addressee_id, 'instant_match');
    end if;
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
      if private.mark(c, 'wingman', new.id::text) >= 3 then perform private.award_badge(c, 'bridge_builder'); end if;
    end loop;
  end if;
  return null;
end;
$$;

-- ---------- Shop ----------
create or replace function private.badge_on_new_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.creator_id is not null then
    perform private.award_badge(new.creator_id, 'designer');
    if (select count(*) from public.shop_items where creator_id = new.creator_id) >= 10 then
      perform private.award_badge(new.creator_id, 'soup_kitchen');
    end if;
  end if;
  return null;
exception when others then return null;
end;
$$;

create or replace function private.badge_on_sale() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sold integer;
begin
  if (select count(*) from public.item_sales where creator_id = new.creator_id) >= 10 then perform private.award_badge(new.creator_id, 'best_seller'); end if;
  if (select coalesce(sum(earned), 0) from public.item_sales where creator_id = new.creator_id) >= 500 then perform private.award_badge(new.creator_id, 'famous_chef'); end if;
  select count(*) into sold from public.item_sales where item_id = new.item_id;
  if sold >= 25 then perform private.award_badge(new.creator_id, 'hit_single'); end if;
  if sold = 1 then perform private.award_badge(new.buyer_id, 'first_customer'); end if;
  if (select count(distinct buyer_id) from public.item_sales where item_id = new.item_id) >= 5 then perform private.award_badge(new.creator_id, 'trendsetter'); end if;
  if (select count(distinct creator_id) from public.item_sales where buyer_id = new.buyer_id) >= 5 then perform private.award_badge(new.buyer_id, 'patron'); end if;
  return null;
exception when others then return null;
end;
$$;

create or replace function private.badge_on_item_2() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cr uuid; pr integer;
begin
  if (select count(*) from public.user_items where user_id = new.user_id) >= 10 then perform private.award_badge(new.user_id, 'fashionista'); end if;
  if exists (select 1 from public.shop_items s where s.id = new.item_id and s.creator_id = new.user_id) then
    perform private.award_badge(new.user_id, 'self_promo');
  end if;
  if (select count(distinct s.kind) from public.user_items u join public.shop_items s on s.id = u.item_id where u.user_id = new.user_id) >= 3 then
    perform private.award_badge(new.user_id, 'full_wardrobe');
  end if;
  if (select count(*) from public.user_items u join public.shop_items s on s.id = u.item_id where u.user_id = new.user_id and s.price = 0) >= 5 then
    perform private.award_badge(new.user_id, 'bargain_hunter');
  end if;
  select creator_id, price into cr, pr from public.shop_items where id = new.item_id;
  if cr is not null and pr = 0 and cr <> new.user_id and (select count(*) from public.user_items where item_id = new.item_id) >= 20 then
    perform private.award_badge(cr, 'free_sample');
  end if;
  return null;
exception when others then return null;
end;
$$;

create or replace function private.badge_on_ledger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.amount < 0 and (select coalesce(-sum(amount), 0) from public.credit_ledger where user_id = new.user_id and amount < 0) >= 1000 then
    perform private.award_badge(new.user_id, 'spendthrift');
  end if;
  if new.amount <= -400 and new.reason like 'bought %' then perform private.award_badge(new.user_id, 'big_spender'); end if;
  if new.amount < 0 and new.reason like 'gift to %' then
    perform private.award_badge(new.user_id, 'gift_giver');
    if (select coalesce(-sum(amount), 0) from public.credit_ledger where user_id = new.user_id and reason like 'gift to %') >= 500 then
      perform private.award_badge(new.user_id, 'santa');
    end if;
  end if;
  return null;
exception when others then return null;
end;
$$;

create or replace function private.badge_on_wallet() returns trigger
language plpgsql security definer set search_path = '' as $$
declare mx integer; mn integer; othermax integer; r uuid;
begin
  if tg_op = 'UPDATE' and new.credits is not distinct from old.credits then return null; end if;
  if new.credits >= 1000 then perform private.award_badge(new.user_id, 'hoarder'); end if;
  if new.credits = 777  then perform private.award_badge(new.user_id, 'lucky_7s'); end if;
  if new.credits in (69, 420) then perform private.award_badge(new.user_id, 'nice'); end if;
  if new.credits = 1337 then perform private.award_badge(new.user_id, 'leet'); end if;
  if new.credits = 404  then perform private.award_badge(new.user_id, 'soup_not_found'); end if;
  if new.credits = 314  then perform private.award_badge(new.user_id, 'pi_soup'); end if;
  if tg_op = 'UPDATE' and old.credits > 0 and new.credits = 0 then perform private.award_badge(new.user_id, 'bottomless_bowl'); end if;

  -- Penny Pincher: keep 100 or more for 30 days (checked when you open the site).
  insert into public.badge_progress as bp (user_id, pinch_since) values (new.user_id, case when new.credits >= 100 then now() end)
  on conflict (user_id) do update set pinch_since = case when new.credits >= 100 then coalesce(bp.pinch_since, now()) else null end;

  -- Rags to Riches, Usurper, Dethroned.
  select max(credits), min(credits) into mx, mn from public.wallets;
  select max(credits) into othermax from public.wallets where user_id <> new.user_id;
  if new.credits = mn and new.credits < mx then perform private.mark(new.user_id, 'was_poorest', '1'); end if;
  if new.credits = mx and new.credits > mn
     and exists (select 1 from public.badge_marks where user_id = new.user_id and kind = 'was_poorest') then
    perform private.award_badge(new.user_id, 'rags_to_riches');
  end if;
  if tg_op = 'UPDATE' and othermax is not null and new.credits > othermax and old.credits <= othermax and othermax > mn then
    perform private.award_badge(new.user_id, 'usurper');
    for r in select user_id from public.wallets where credits = othermax and user_id <> new.user_id loop
      perform private.award_badge(r, 'dethroned');
    end loop;
  end if;
  return null;
exception when others then return null;
end;
$$;

-- ---------- Quests and Minecraft ----------
create or replace function private.badge_on_quest() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.claimed and not old.claimed then
    perform private.award_badge(new.user_id, 'quest_first');
    if (select count(*) from public.quest_progress qp join public.quests q on q.id = qp.quest_id
         where qp.user_id = new.user_id and qp.claimed and q.kind = 'solo') >= 7 then perform private.award_badge(new.user_id, 'quest_regular'); end if;
    if (select count(*) from public.quest_progress qp join public.quests q on q.id = qp.quest_id
         where qp.user_id = new.user_id and qp.claimed and q.kind = 'community') >= 5 then perform private.award_badge(new.user_id, 'team_player'); end if;
    if (select count(distinct day) from public.quest_progress
         where user_id = new.user_id and claimed and day > new.day - 7 and day <= new.day) = 7 then perform private.award_badge(new.user_id, 'daily_grind'); end if;
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_quest on public.quest_progress;
create trigger c_badges_quest after update of claimed on public.quest_progress
  for each row when (old.claimed is distinct from new.claimed) execute function private.badge_on_quest();

create or replace function private.badge_on_kill() returns trigger
language plpgsql security definer set search_path = '' as $$
declare total bigint;
begin
  if new.mob = 'creeper' then
    select coalesce(sum(amount), 0) into total from public.mc_kill_events where user_id = new.user_id and mob = 'creeper';
    if total >= 100  then perform private.award_badge(new.user_id, 'creeper_100');  end if;
    if total >= 1000 then perform private.award_badge(new.user_id, 'creeper_1000'); end if;
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_kill on public.mc_kill_events;
create trigger c_badges_kill after insert on public.mc_kill_events for each row execute function private.badge_on_kill();

create or replace function private.badge_on_mc_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.award_badge(new.user_id, 'linked_up');
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_mc_link on public.mc_links;
create trigger c_badges_mc_link after insert on public.mc_links for each row execute function private.badge_on_mc_link();

-- ---------- Profile: avatar changes, wardrobe swaps, showroom, fully loaded ----------
create or replace function private.badge_on_profile_2() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer; shown integer;
begin
  if old.avatar_path is not null and new.avatar_path is not null and new.avatar_path is distinct from old.avatar_path then
    insert into public.badge_progress as bp (user_id, avatar_changes) values (new.id, 1)
    on conflict (user_id) do update set avatar_changes = bp.avatar_changes + 1 returning avatar_changes into n;
    if n >= 5 then perform private.award_badge(new.id, 'makeover'); end if;
  end if;
  if (new.equipped_decoration is distinct from old.equipped_decoration or new.equipped_effect is distinct from old.equipped_effect
      or new.equipped_frame is distinct from old.equipped_frame)
     and (new.equipped_decoration is not null or new.equipped_effect is not null or new.equipped_frame is not null) then
    insert into public.badge_progress as bp (user_id, wardrobe) values (new.id, 1)
    on conflict (user_id) do update set wardrobe = bp.wardrobe + 1 returning wardrobe into n;
    if n >= 20 then perform private.award_badge(new.id, 'wardrobe_change'); end if;
  end if;
  select count(*) into shown from public.user_badges b where b.user_id = new.id and b.badge_id = any (new.shown_badges);
  if shown >= 10 then perform private.award_badge(new.id, 'showroom');    end if;
  if shown >= 20 then perform private.award_badge(new.id, 'trophy_case'); end if;
  if shown >= 5 and new.avatar_path is not null and btrim(coalesce(new.bio, '')) <> ''
     and new.equipped_decoration is not null and new.equipped_frame is not null and new.equipped_effect is not null then
    perform private.award_badge(new.id, 'fully_loaded');
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_profile_2 on public.profiles;
create trigger c_badges_profile_2 after update on public.profiles for each row execute function private.badge_on_profile_2();

-- ---------- Status: Mood Swing and Do Not Disturb Me ----------
create or replace function private.badge_on_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.mark(new.user_id, 'status', new.status) >= 4 then perform private.award_badge(new.user_id, 'mood_swing'); end if;
  if new.status = 'dnd' and (tg_op = 'INSERT' or old.status <> 'dnd') then
    insert into public.badge_progress as bp (user_id, dnd_since) values (new.user_id, now())
    on conflict (user_id) do update set dnd_since = now();
  elsif tg_op = 'UPDATE' and old.status = 'dnd' and new.status <> 'dnd' then
    if exists (select 1 from public.badge_progress where user_id = new.user_id and dnd_since <= now() - interval '8 hours') then
      perform private.award_badge(new.user_id, 'dnd_8h');
    end if;
    update public.badge_progress set dnd_since = null where user_id = new.user_id;
  end if;
  return null;
exception when others then return null;
end;
$$;
drop trigger if exists c_badges_status on public.user_status;
create trigger c_badges_status after insert or update of status on public.user_status for each row execute function private.badge_on_status();

-- ---------- Weekly live badges ----------
create or replace function private.weekly_top_jukebox() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (select user_id, sum(jukebox) as s from public.badge_daily where day > (now() at time zone 'utc')::date - 7 group by user_id)
  select user_id from t where s >= 5 and s = (select max(s) from t);
$$;
create or replace function private.weekly_top_networkers() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (select author_id, count(distinct conversation_id) as n from public.direct_messages
              where created_at > now() - interval '7 days' group by author_id)
  select author_id from t where n >= 3 and n = (select max(n) from t);
$$;
create or replace function private.weekly_top_spenders() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (select user_id, -sum(amount) as s from public.credit_ledger
              where amount < 0 and reason like 'bought %' and created_at > now() - interval '7 days' group by user_id)
  select user_id from t where s >= 100 and s = (select max(s) from t);
$$;
create or replace function private.weekly_top_sellers() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (select creator_id, sum(earned) as s from public.item_sales where created_at > now() - interval '7 days' group by creator_id)
  select creator_id from t where s >= 50 and s = (select max(s) from t);
$$;
create or replace function private.weekly_streak_king() returns setof uuid
language sql stable security definer set search_path = '' as $$
  with t as (select user_id, streak from public.badge_progress
              where streak >= 7 and streak_date >= (now() at time zone 'utc')::date - 1)
  select user_id from t where streak = (select max(streak) from t);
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
  union all select 'chatterbox_week' where uid in (select private.weekly_top_chatters())
  union all select 'voice_royalty'   where uid in (select private.weekly_top_voice())
  union all select 'jukebox_week'    where uid in (select private.weekly_top_jukebox())
  union all select 'networker_week'  where uid in (select private.weekly_top_networkers())
  union all select 'spender_week'    where uid in (select private.weekly_top_spenders())
  union all select 'seller_week'     where uid in (select private.weekly_top_sellers())
  union all select 'streak_king'     where uid in (select private.weekly_streak_king());
$$;

-- ---------- Your totals, for the "12 / 60" hints ----------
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
    'owned',    (select count(*) from public.user_items u where u.user_id = auth.uid()),
    'images',    coalesce(p.images, 0),
    'links',     coalesce(p.links, 0),
    'questions', coalesce(p.questions, 0),
    'wardrobe',  coalesce(p.wardrobe, 0),
    'avatars',   coalesce(p.avatar_changes, 0),
    'night',     coalesce(p.night_voice_seconds, 0),
    'movie',     coalesce(p.movie_seconds, 0),
    'peers',     (select count(*) from public.badge_marks m where m.user_id = auth.uid() and m.kind = 'dm'),
    'servers',   (select count(*) from public.server_members m where m.user_id = auth.uid()),
    'published', (select count(*) from public.shop_items s where s.creator_id = auth.uid()),
    'freebies',  (select count(*) from public.user_items u join public.shop_items s on s.id = u.item_id
                   where u.user_id = auth.uid() and s.price = 0),
    'patrons',   (select count(distinct creator_id) from public.item_sales where buyer_id = auth.uid()),
    'soloClaims', (select count(*) from public.quest_progress qp join public.quests q on q.id = qp.quest_id
                    where qp.user_id = auth.uid() and qp.claimed and q.kind = 'solo'),
    'teamClaims', (select count(*) from public.quest_progress qp join public.quests q on q.id = qp.quest_id
                    where qp.user_id = auth.uid() and qp.claimed and q.kind = 'community'),
    'creepers',  (select coalesce(sum(amount), 0) from public.mc_kill_events where user_id = auth.uid() and mob = 'creeper'),
    'gifted',    (select coalesce(-sum(amount), 0) from public.credit_ledger where user_id = auth.uid() and reason like 'gift to %'))
  from (select 1) x
  left join public.badge_progress p on p.user_id = auth.uid();
$$;

-- ---------- Permissions ----------
revoke execute on function private.mark(uuid, text, text), private.badge_meta(uuid), private.badge_on_leave(),
  private.badge_on_message_3(), private.badge_on_mention(), private.badge_on_new_server(), private.badge_on_join(),
  private.badge_on_friend(), private.badge_on_new_item(), private.badge_on_sale(), private.badge_on_item_2(),
  private.badge_on_ledger(), private.badge_on_wallet(), private.badge_on_quest(), private.badge_on_kill(),
  private.badge_on_mc_link(), private.badge_on_profile_2(), private.badge_on_status(),
  private.weekly_top_jukebox(), private.weekly_top_networkers(), private.weekly_top_spenders(),
  private.weekly_top_sellers(), private.weekly_streak_king(), private.secret_ids(), private.regular_ids()
  from public, anon, authenticated;
revoke execute on function public.badge_checkin(integer), public.badge_event(text), public.badge_jukebox(uuid, text),
  public.badge_tick(uuid, boolean, boolean), public.profile_badges(uuid), public.my_badge_progress() from public, anon;
grant execute on function public.badge_checkin(integer), public.badge_event(text), public.badge_jukebox(uuid, text),
  public.badge_tick(uuid, boolean, boolean), public.profile_badges(uuid), public.my_badge_progress() to authenticated;

-- ---------- Count what people have ALREADY done ----------
insert into public.badge_progress (user_id, images, links, questions)
select author_id,
       count(*) filter (where image_path is not null),
       count(*) filter (where content ~* 'https?://'),
       count(*) filter (where position('?' in content) > 0)
  from (select author_id, image_path, content from public.messages
        union all select author_id, image_path, content from public.direct_messages) m
 group by author_id
on conflict (user_id) do update set images = excluded.images, links = excluded.links, questions = excluded.questions;

insert into public.user_badges (user_id, badge_id)
select user_id, t.badge from public.badge_progress p
join (values ('shutterbug', 10), ('film_roll', 100)) t (badge, need) on p.images >= t.need
on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select user_id, 'link_dropper' from public.badge_progress where links >= 25 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select user_id, 'curious' from public.badge_progress where questions >= 25 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
select user_id, t.badge from public.badge_progress p
join (values ('msg_5000', 5000), ('msg_10000', 10000)) t (badge, need) on p.messages_sent >= t.need
on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
select user_id, t.badge from public.badge_progress p
join (values ('radio_host', 36000), ('station_owner', 180000)) t (badge, need) on p.listen_seconds >= t.need
on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select user_id, 'always_on' from public.badge_progress where voice_seconds >= 360000 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
select user_id, t.badge from public.badge_progress p
join (values ('streak_14', 14), ('streak_60', 60), ('streak_100', 100), ('streak_365', 365)) t (badge, need) on p.streak >= t.need
on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
select id, t.badge from public.profiles pr
join (values ('veteran_500', 500), ('veteran_1000', 1000)) t (badge, need) on floor(extract(epoch from now() - pr.created_at) / 86400) >= t.need
on conflict do nothing;

insert into public.user_badges (user_id, badge_id) select distinct owner_id, 'landlord' from public.servers on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select s.owner_id, 'packed_house' from public.servers s join public.server_members m on m.server_id = s.id
  group by s.id, s.owner_id having count(*) >= 10 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select user_id, 'social_butterfly' from public.server_members group by user_id having count(*) >= 5 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select creator_id, 'soup_kitchen' from public.shop_items where creator_id is not null group by creator_id having count(*) >= 10 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select distinct creator_id, 'hit_single' from public.item_sales group by creator_id, item_id having count(*) >= 25 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select distinct creator_id, 'trendsetter' from public.item_sales group by creator_id, item_id having count(distinct buyer_id) >= 5 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select buyer_id, 'patron' from public.item_sales group by buyer_id having count(distinct creator_id) >= 5 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select u.user_id, 'full_wardrobe' from public.user_items u join public.shop_items s on s.id = u.item_id
  group by u.user_id having count(distinct s.kind) >= 3 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select u.user_id, 'bargain_hunter' from public.user_items u join public.shop_items s on s.id = u.item_id
  where s.price = 0 group by u.user_id having count(*) >= 5 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select distinct user_id, 'big_spender' from public.credit_ledger where amount <= -400 and reason like 'bought %' on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select distinct user_id, 'gift_giver' from public.credit_ledger where amount < 0 and reason like 'gift to %' on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select user_id, 'santa' from public.credit_ledger where amount < 0 and reason like 'gift to %' group by user_id having -sum(amount) >= 500 on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select distinct user_id, 'quest_first' from public.quest_progress where claimed on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select qp.user_id, 'quest_regular' from public.quest_progress qp join public.quests q on q.id = qp.quest_id
  where qp.claimed and q.kind = 'solo' group by qp.user_id having count(*) >= 7 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select qp.user_id, 'team_player' from public.quest_progress qp join public.quests q on q.id = qp.quest_id
  where qp.claimed and q.kind = 'community' group by qp.user_id having count(*) >= 5 on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select user_id, t.badge from (select user_id, sum(amount) as total from public.mc_kill_events where mob = 'creeper' group by user_id) k
  join (values ('creeper_100', 100), ('creeper_1000', 1000)) t (badge, need) on k.total >= t.need on conflict do nothing;
insert into public.user_badges (user_id, badge_id) select distinct user_id, 'linked_up' from public.mc_links on conflict do nothing;
insert into public.user_badges (user_id, badge_id)
  select f.u, 'old_friends' from (
    select requester_id as u, created_at from public.friendships where status = 'accepted'
    union all select addressee_id, created_at from public.friendships where status = 'accepted') f
  where f.created_at < now() - interval '100 days' group by f.u on conflict do nothing;

-- Run the badge-about-badges checks for everyone once.
select private.badge_meta(id) from public.profiles;

commit;
