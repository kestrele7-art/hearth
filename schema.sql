-- =====================================================================
--  Hearth database setup.
--  Paste this WHOLE file into Supabase > SQL Editor and press "Run".
--  Run it once, on a new (empty) Supabase project.
--  If any line fails, nothing is changed (it is all one transaction).
-- =====================================================================
begin;

-- Private helpers live here. The website's API cannot reach this schema.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------- Settings (the code friends need in order to register) ------
create table private.app_settings (
  id          boolean primary key default true check (id),
  signup_code text not null
);
insert into private.app_settings (signup_code)
values (substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

-- ---------- Tables ----------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  avatar_path text check (avatar_path is null or
                (avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
                 and split_part(avatar_path, '/', 1) = id::text)),
  created_at  timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

create table public.presence (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  last_seen timestamptz not null default now()
);

create table public.servers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  owner_id   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index servers_owner_idx on public.servers (owner_id);

create table public.server_invites (
  server_id uuid primary key references public.servers (id) on delete cascade,
  code      text not null unique
);

create table public.server_members (
  server_id uuid not null references public.servers (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (server_id, user_id)
);
create index server_members_user_idx on public.server_members (user_id);

create table public.channels (
  id         uuid primary key default gen_random_uuid(),
  server_id  uuid not null references public.servers (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 30),
  type       text not null check (type in ('text', 'voice')),
  created_at timestamptz not null default now()
);
create unique index channels_name_key on public.channels (server_id, type, lower(name));

create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels (id) on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  content    text not null check (char_length(content) <= 2000 and content ~ '\S'),
  created_at timestamptz not null default now(),
  edited_at  timestamptz
);
create index messages_channel_idx on public.messages (channel_id, created_at desc);
create index messages_author_idx on public.messages (author_id);

create table public.friendships (
  id           uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
create unique index friendships_pair_key on public.friendships
  (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_requester_idx on public.friendships (requester_id);
create index friendships_addressee_idx on public.friendships (addressee_id);

create table public.dm_conversations (
  id         uuid primary key default gen_random_uuid(),
  user_a     uuid not null references public.profiles (id) on delete cascade,
  user_b     uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);
create index dm_conversations_b_idx on public.dm_conversations (user_b);

create table public.direct_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.dm_conversations (id) on delete cascade,
  author_id       uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  content         text not null check (char_length(content) <= 2000 and content ~ '\S'),
  created_at      timestamptz not null default now(),
  edited_at       timestamptz
);
create index direct_messages_conv_idx on public.direct_messages (conversation_id, created_at desc);
create index direct_messages_author_idx on public.direct_messages (author_id);

-- One row per user who is in a voice channel right now.
create table public.voice_participants (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  server_id  uuid not null references public.servers (id) on delete cascade,
  session_id uuid not null,
  muted      boolean not null default false,
  joined_at  timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create index voice_participants_channel_idx on public.voice_participants (channel_id);
create index voice_participants_server_idx on public.voice_participants (server_id);

-- ---------- Permission checks -----------------------------------------
-- "security definer" lets these look things up without triggering RLS loops.
create function private.is_member(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.server_members
                 where server_id = sid and user_id = auth.uid());
$$;

create function private.is_owner(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.servers
                 where id = sid and owner_id = auth.uid());
$$;

create function private.can_access_channel(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.channels c
                 join public.server_members m on m.server_id = c.server_id
                 where c.id = cid and m.user_id = auth.uid());
$$;

create function private.is_text_channel(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.channels where id = cid and type = 'text');
$$;

create function private.in_conversation(conv uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dm_conversations
                 where id = conv and auth.uid() in (user_a, user_b));
$$;

-- Who may see whether someone is online: yourself, friends, server-mates, DM partners.
create function private.can_see_presence(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select uid = auth.uid()
    or exists (select 1 from public.server_members a
               join public.server_members b on a.server_id = b.server_id
               where a.user_id = auth.uid() and b.user_id = uid)
    or exists (select 1 from public.friendships f where f.status = 'accepted'
               and ((f.requester_id = auth.uid() and f.addressee_id = uid)
                 or (f.addressee_id = auth.uid() and f.requester_id = uid)))
    or exists (select 1 from public.dm_conversations d
               where (d.user_a = auth.uid() and d.user_b = uid)
                  or (d.user_b = auth.uid() and d.user_a = uid));
$$;

-- ---------- Row Level Security ----------------------------------------
alter table public.profiles           enable row level security;
alter table public.presence           enable row level security;
alter table public.servers            enable row level security;
alter table public.server_invites     enable row level security;
alter table public.server_members     enable row level security;
alter table public.channels           enable row level security;
alter table public.messages           enable row level security;
alter table public.friendships        enable row level security;
alter table public.dm_conversations   enable row level security;
alter table public.direct_messages    enable row level security;
alter table public.voice_participants enable row level security;

-- Start from zero, then grant only what the website needs.
revoke all on public.profiles, public.presence, public.servers, public.server_invites,
  public.server_members, public.channels, public.messages, public.friendships,
  public.dm_conversations, public.direct_messages, public.voice_participants
  from anon, authenticated;

grant select on public.profiles, public.presence, public.servers, public.server_invites,
  public.server_members, public.channels, public.messages, public.friendships,
  public.dm_conversations, public.direct_messages, public.voice_participants
  to authenticated;

grant update (username, avatar_path) on public.profiles to authenticated;
grant update (name) on public.servers to authenticated;
grant insert (server_id, name, type), delete on public.channels to authenticated;
grant insert (channel_id, content), update (content), delete on public.messages to authenticated;
grant insert (conversation_id, content), update (content), delete on public.direct_messages to authenticated;

create policy "signed-in users can find profiles" on public.profiles
  for select to authenticated using (true);
create policy "edit own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "see presence of people you know" on public.presence
  for select to authenticated using (private.can_see_presence(user_id));

create policy "members see server" on public.servers
  for select to authenticated using (private.is_member(id));
create policy "owner renames server" on public.servers
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "owner sees invite code" on public.server_invites
  for select to authenticated using (private.is_owner(server_id));

create policy "members see members" on public.server_members
  for select to authenticated using (private.is_member(server_id));

create policy "members see channels" on public.channels
  for select to authenticated using (private.is_member(server_id));
create policy "owner creates channels" on public.channels
  for insert to authenticated with check (private.is_owner(server_id));
create policy "owner deletes channels" on public.channels
  for delete to authenticated using (private.is_owner(server_id));

create policy "members read messages" on public.messages
  for select to authenticated using (private.can_access_channel(channel_id));
create policy "members send messages" on public.messages
  for insert to authenticated with check (
    author_id = auth.uid() and private.can_access_channel(channel_id)
    and private.is_text_channel(channel_id));
create policy "edit own message" on public.messages
  for update to authenticated
  using (author_id = auth.uid() and private.can_access_channel(channel_id))
  with check (author_id = auth.uid() and private.can_access_channel(channel_id));
create policy "delete own message" on public.messages
  for delete to authenticated
  using (author_id = auth.uid() and private.can_access_channel(channel_id));

create policy "see own friendships" on public.friendships
  for select to authenticated using (auth.uid() in (requester_id, addressee_id));

create policy "see own conversations" on public.dm_conversations
  for select to authenticated using (auth.uid() in (user_a, user_b));

create policy "read own direct messages" on public.direct_messages
  for select to authenticated using (private.in_conversation(conversation_id));
create policy "send direct messages" on public.direct_messages
  for insert to authenticated
  with check (author_id = auth.uid() and private.in_conversation(conversation_id));
create policy "edit own direct message" on public.direct_messages
  for update to authenticated using (author_id = auth.uid())
  with check (author_id = auth.uid() and private.in_conversation(conversation_id));
create policy "delete own direct message" on public.direct_messages
  for delete to authenticated using (author_id = auth.uid());

create policy "members see voice participants" on public.voice_participants
  for select to authenticated using (private.is_member(server_id));

-- ---------- Sign-up: check the site code and create the profile -------
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wanted text;
begin
  select signup_code into wanted from private.app_settings;
  if wanted <> '' and coalesce(new.raw_user_meta_data ->> 'signup_code', '') <> wanted then
    raise exception 'Invalid site code';
  end if;
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data ->> 'username');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.mark_edited() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.edited_at := now();
  return new;
end;
$$;
create trigger messages_edited before update of content on public.messages
  for each row execute function private.mark_edited();
create trigger direct_messages_edited before update of content on public.direct_messages
  for each row execute function private.mark_edited();

create function private.limit_channels() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.channels where server_id = new.server_id) >= 50 then
    raise exception 'This server already has 50 channels';
  end if;
  return new;
end;
$$;
create trigger channels_limit before insert on public.channels
  for each row execute function private.limit_channels();

-- Leaving or being removed from a server also drops you from its voice channels.
create function private.after_member_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.voice_participants
  where user_id = old.user_id and server_id = old.server_id;
  return old;
end;
$$;
create trigger member_removed after delete on public.server_members
  for each row execute function private.after_member_removed();

-- ---------- Actions the website calls (checked on the server) ---------
create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'You must be logged in'; end if;
  return auth.uid();
end;
$$;

create function public.create_server(server_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  sid uuid;
begin
  if (select count(*) from public.servers where owner_id = me) >= 10 then
    raise exception 'You can own at most 10 servers';
  end if;
  insert into public.servers (name, owner_id) values (btrim(server_name), me) returning id into sid;
  insert into public.server_members (server_id, user_id) values (sid, me);
  insert into public.server_invites (server_id, code)
  values (sid, substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  insert into public.channels (server_id, name, type)
  values (sid, 'general', 'text'), (sid, 'Lounge', 'voice');
  return sid;
end;
$$;

create function public.join_server(invite_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  sid uuid;
begin
  select server_id into sid from public.server_invites where code = lower(btrim(invite_code));
  if sid is null then raise exception 'That invite code is not valid'; end if;
  insert into public.server_members (server_id, user_id) values (sid, me) on conflict do nothing;
  return sid;
end;
$$;

create function public.leave_server(sid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  if private.is_owner(sid) then
    raise exception 'Owners cannot leave. Delete the server instead.';
  end if;
  delete from public.server_members where server_id = sid and user_id = me;
end;
$$;

create function public.delete_server(sid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_owner(sid) then raise exception 'Only the owner can do that'; end if;
  delete from public.servers where id = sid;
end;
$$;

create function public.kick_member(sid uuid, target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  if not private.is_owner(sid) then raise exception 'Only the owner can do that'; end if;
  if target = me then raise exception 'You cannot remove yourself'; end if;
  delete from public.server_members where server_id = sid and user_id = target;
  -- A new invite code, so the removed person cannot walk straight back in.
  update public.server_invites
  set code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 16) where server_id = sid;
end;
$$;

create function public.regenerate_invite(sid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  new_code text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
begin
  perform private.require_user();
  if not private.is_owner(sid) then raise exception 'Only the owner can do that'; end if;
  update public.server_invites set code = new_code where server_id = sid;
  return new_code;
end;
$$;

create function public.send_friend_request(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  if target = me then raise exception 'That is you'; end if;
  -- If they already asked you, accept instead.
  update public.friendships set status = 'accepted'
  where requester_id = target and addressee_id = me;
  if found then return; end if;
  insert into public.friendships (requester_id, addressee_id) values (me, target)
  on conflict do nothing;
end;
$$;

create function public.accept_friend_request(friendship uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  update public.friendships set status = 'accepted'
  where id = friendship and addressee_id = me and status = 'pending';
  if not found then raise exception 'Friend request not found'; end if;
end;
$$;

-- Also used to decline or cancel a request.
create function public.remove_friendship(friendship uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  delete from public.friendships where id = friendship and me in (requester_id, addressee_id);
end;
$$;

create function public.start_dm(target uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  conv uuid;
begin
  if target = me then raise exception 'You cannot message yourself'; end if;
  insert into public.dm_conversations (user_a, user_b)
  values (least(me, target), greatest(me, target))
  on conflict (user_a, user_b) do nothing;
  select id into conv from public.dm_conversations
  where user_a = least(me, target) and user_b = greatest(me, target);
  return conv;
end;
$$;

-- Called every 30 seconds while the site is open.
create function public.heartbeat() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  insert into public.presence (user_id, last_seen) values (me, now())
  on conflict (user_id) do update set last_seen = now();
end;
$$;

create function public.online_user_ids() returns setof uuid
language sql stable security invoker set search_path = '' as $$
  select user_id from public.presence where last_seen > now() - interval '75 seconds';
$$;

-- ---------- Voice ------------------------------------------------------
create function public.join_voice(cid uuid, session uuid)
returns setof public.voice_participants
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  sid uuid;
begin
  select server_id into sid from public.channels where id = cid and type = 'voice';
  if sid is null or not private.is_member(sid) then
    raise exception 'You cannot join this voice channel';
  end if;
  -- One join at a time per channel, so the size limit cannot be raced.
  perform pg_advisory_xact_lock(hashtext(cid::text));
  -- Clear out people whose browser closed or lost connection.
  delete from public.voice_participants where last_seen < now() - interval '35 seconds';
  delete from public.voice_participants where user_id = me;
  if (select count(*) from public.voice_participants where channel_id = cid) >= 6 then
    raise exception 'This voice channel is full (6 people)';
  end if;
  insert into public.voice_participants (user_id, channel_id, server_id, session_id)
  values (me, cid, sid, session);
  return query select * from public.voice_participants where channel_id = cid;
end;
$$;

-- Returns false if you are no longer in the call (removed, or joined elsewhere).
create function public.voice_heartbeat(session uuid, is_muted boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  alive boolean;
begin
  delete from public.voice_participants where last_seen < now() - interval '35 seconds';
  update public.voice_participants set last_seen = now(), muted = is_muted
  where user_id = me and session_id = session;
  alive := found;
  return alive;
end;
$$;

create function public.leave_voice(session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  delete from public.voice_participants where user_id = me and session_id = session;
end;
$$;

-- WebRTC "signaling": passes connection details between two people in the same call.
create function public.send_signal(target uuid, from_session uuid, to_session uuid, signal jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  if pg_column_size(signal) > 32000 then raise exception 'Signal too large'; end if;
  if not exists (
    select 1 from public.voice_participants a
    join public.voice_participants b on a.channel_id = b.channel_id
    where a.user_id = me and a.session_id = from_session
      and b.user_id = target and b.session_id = to_session
  ) then
    raise exception 'You are not in a call with that person';
  end if;
  perform realtime.send(
    jsonb_build_object('from', me, 'fromSession', from_session,
                       'toSession', to_session, 'signal', signal),
    'signal', 'user:' || target::text, true);
end;
$$;

-- ---------- Realtime: "something changed" notices ---------------------
-- Notices carry only IDs. The browser then reads the data, and RLS applies.
create function private.notify(topic text, kind text, payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(payload, kind, topic, true);
end;
$$;

create function private.broadcast_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  info jsonb := jsonb_build_object('op', tg_op, 'id', r ->> 'id');
  sid uuid;
  conv public.dm_conversations;
begin
  if tg_table_name = 'messages' then
    select server_id into sid from public.channels where id = (r ->> 'channel_id')::uuid;
    if sid is not null then
      perform private.notify('server:' || sid, 'message',
        info || jsonb_build_object('channel_id', r ->> 'channel_id'));
    end if;
  elsif tg_table_name = 'direct_messages' then
    select * into conv from public.dm_conversations where id = (r ->> 'conversation_id')::uuid;
    if conv.id is not null then
      info := info || jsonb_build_object('conversation_id', conv.id, 'author_id', r ->> 'author_id');
      perform private.notify('user:' || conv.user_a, 'dm', info);
      perform private.notify('user:' || conv.user_b, 'dm', info);
    end if;
  elsif tg_table_name = 'channels' then
    perform private.notify('server:' || (r ->> 'server_id'), 'channels', info);
  elsif tg_table_name = 'servers' then
    perform private.notify('server:' || (r ->> 'id'), 'servers', info);
  elsif tg_table_name = 'server_members' then
    perform private.notify('server:' || (r ->> 'server_id'), 'members', info);
    perform private.notify('user:' || (r ->> 'user_id'), 'servers', info);
  elsif tg_table_name = 'voice_participants' then
    perform private.notify('server:' || (r ->> 'server_id'), 'voice', info);
  elsif tg_table_name = 'friendships' then
    perform private.notify('user:' || (r ->> 'requester_id'), 'friends', info);
    perform private.notify('user:' || (r ->> 'addressee_id'), 'friends', info);
  elsif tg_table_name = 'dm_conversations' then
    perform private.notify('user:' || (r ->> 'user_a'), 'conversations', info);
    perform private.notify('user:' || (r ->> 'user_b'), 'conversations', info);
  end if;
  return null;
end;
$$;

create trigger b_messages after insert or update or delete on public.messages
  for each row execute function private.broadcast_change();
create trigger b_direct_messages after insert or update or delete on public.direct_messages
  for each row execute function private.broadcast_change();
create trigger b_channels after insert or delete on public.channels
  for each row execute function private.broadcast_change();
create trigger b_servers after update on public.servers
  for each row execute function private.broadcast_change();
create trigger b_members after insert or delete on public.server_members
  for each row execute function private.broadcast_change();
create trigger b_voice_io after insert or delete on public.voice_participants
  for each row execute function private.broadcast_change();
-- Heartbeats update last_seen often; only announce real changes (mute).
create trigger b_voice_mute after update on public.voice_participants
  for each row when (old.muted is distinct from new.muted)
  execute function private.broadcast_change();
create trigger b_friendships after insert or update or delete on public.friendships
  for each row execute function private.broadcast_change();
create trigger b_conversations after insert on public.dm_conversations
  for each row execute function private.broadcast_change();

-- Who may LISTEN to which live channel. Nobody may send from the browser.
create function private.can_listen(topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if topic = 'user:' || auth.uid()::text then return true; end if;
  if topic ~ '^server:[0-9a-f-]{36}$' then
    return private.is_member(substr(topic, 8)::uuid);
  end if;
  return false;
end;
$$;

create policy "hearth listen" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and private.can_listen(realtime.topic()));

-- ---------- Function permissions --------------------------------------
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_member(uuid), private.is_owner(uuid),
  private.can_access_channel(uuid), private.is_text_channel(uuid),
  private.in_conversation(uuid), private.can_see_presence(uuid),
  private.can_listen(text) to authenticated;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in (
             'create_server','join_server','leave_server','delete_server','kick_member',
             'regenerate_invite','send_friend_request','accept_friend_request',
             'remove_friendship','start_dm','heartbeat','online_user_ids','join_voice',
             'voice_heartbeat','leave_voice','send_signal')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------- Profile pictures ------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "hearth upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "hearth see own avatar files" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "hearth delete own avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

commit;

-- Your SITE CODE. Friends must type it when they register. Copy it!
select signup_code as your_site_code from private.app_settings;
