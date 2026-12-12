-- =====================================================================
--  Cheeto Muncher update 4:
--    * user statuses (Online / Idle / Do Not Disturb / Invisible)
--    * per-server notification mute
--    * Community Shop (user-made items with public / friends / private)
--
--  Run ONCE in Supabase > SQL Editor > New query > Run (after migration-003).
--  It only ADDS things (and replaces 3 of its own functions). Your users,
--  servers, messages and credits are not touched. Safe to run again.
--  The "destructive operations" warning is harmless.
-- =====================================================================
begin;

-- ---------- Statuses ----------------------------------------------------
-- What each person CHOSE (only they can read this row, so "invisible" stays secret).
create table if not exists public.user_status (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  status  text not null default 'online' check (status in ('online', 'idle', 'dnd', 'invisible'))
);
alter table public.user_status enable row level security;
revoke all on public.user_status from anon, authenticated;
grant select on public.user_status to authenticated;
drop policy if exists "see own status" on public.user_status;
create policy "see own status" on public.user_status
  for select to authenticated using (user_id = auth.uid());

-- What OTHERS see (online / idle / dnd). Invisible people simply have no row here.
alter table public.presence add column if not exists status text not null default 'online';
alter table public.presence drop constraint if exists presence_status_check;
alter table public.presence add constraint presence_status_check check (status in ('online', 'idle', 'dnd'));

create or replace function private.touch_presence(uid uuid, is_idle boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pref  text := coalesce((select status from public.user_status where user_id = uid), 'online');
  shown text;
begin
  if pref = 'invisible' then
    delete from public.presence where user_id = uid;
    return;
  end if;
  -- "Online" turns into "Idle" by itself when you stop touching the site.
  shown := case when pref = 'online' and is_idle then 'idle' else pref end;
  insert into public.presence (user_id, last_seen, status) values (uid, now(), shown)
  on conflict (user_id) do update set last_seen = now(), status = excluded.status;
end;
$$;
revoke execute on function private.touch_presence(uuid, boolean) from public, anon;

drop function if exists public.heartbeat();
create or replace function public.heartbeat(is_idle boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.touch_presence(private.require_user(), coalesce(is_idle, false));
end;
$$;

create or replace function public.set_status(new_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if new_status not in ('online', 'idle', 'dnd', 'invisible') then raise exception 'Unknown status'; end if;
  insert into public.user_status (user_id, status) values (me, new_status)
  on conflict (user_id) do update set status = excluded.status;
  perform private.touch_presence(me, false);
end;
$$;

-- Who is online right now (that you may see) and with which status.
create or replace function public.online_statuses() returns table (user_id uuid, status text)
language sql stable security invoker set search_path = '' as $$
  select p.user_id, p.status from public.presence p where p.last_seen > now() - interval '75 seconds';
$$;

revoke execute on function public.heartbeat(boolean), public.set_status(text), public.online_statuses() from public, anon;
grant  execute on function public.heartbeat(boolean), public.set_status(text), public.online_statuses() to authenticated;

-- ---------- Muting a server's notification sound -----------------------
create table if not exists public.muted_servers (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  server_id uuid not null references public.servers (id) on delete cascade,
  primary key (user_id, server_id)
);
alter table public.muted_servers enable row level security;
revoke all on public.muted_servers from anon, authenticated;
grant select, insert, delete on public.muted_servers to authenticated;
drop policy if exists "see own mutes" on public.muted_servers;
create policy "see own mutes" on public.muted_servers for select to authenticated using (user_id = auth.uid());
drop policy if exists "add own mutes" on public.muted_servers;
create policy "add own mutes" on public.muted_servers for insert to authenticated
  with check (user_id = auth.uid() and private.is_member(server_id));
drop policy if exists "remove own mutes" on public.muted_servers;
create policy "remove own mutes" on public.muted_servers for delete to authenticated using (user_id = auth.uid());

-- Server message notices now also say who wrote the message, so your own
-- messages never ping you. (Same function as before, plus author_id.)
create or replace function private.broadcast_change() returns trigger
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
        info || jsonb_build_object('channel_id', r ->> 'channel_id', 'author_id', r ->> 'author_id'));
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

-- ---------- Community Shop ----------------------------------------------
alter table public.shop_items add column if not exists creator_id uuid references public.profiles (id) on delete cascade;
alter table public.shop_items add column if not exists config     jsonb;
alter table public.shop_items add column if not exists visibility  text not null default 'public';
alter table public.shop_items add column if not exists created_at  timestamptz not null default now();
alter table public.shop_items drop constraint if exists shop_items_visibility_check;
alter table public.shop_items add constraint shop_items_visibility_check check (visibility in ('public', 'friends', 'private'));
create index if not exists shop_items_creator_idx on public.shop_items (creator_id) where creator_id is not null;

create or replace function private.owns_item(item text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_items where user_id = auth.uid() and item_id = item);
$$;

create or replace function private.is_friend(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships f where f.status = 'accepted'
    and ((f.requester_id = auth.uid() and f.addressee_id = other)
      or (f.addressee_id = auth.uid() and f.requester_id = other)));
$$;

-- Official items: everyone. Community items: you made it, you bought it, or it is
-- listed and public / friends-only (and you are the creator's friend).
create or replace function private.item_visible(creator uuid, vis text, is_active boolean, item text) returns boolean
language sql stable security definer set search_path = '' as $$
  select creator is null
      or creator = auth.uid()
      or private.owns_item(item)
      or (is_active and (vis = 'public' or (vis = 'friends' and private.is_friend(creator))));
$$;

revoke execute on function private.owns_item(text), private.is_friend(uuid), private.item_visible(uuid, text, boolean, text) from public, anon;
grant  execute on function private.owns_item(text), private.is_friend(uuid), private.item_visible(uuid, text, boolean, text) to authenticated;

drop policy if exists "anyone signed in sees the shop" on public.shop_items;
drop policy if exists "see shop items" on public.shop_items;
create policy "see shop items" on public.shop_items
  for select to authenticated using (private.item_visible(creator_id, visibility, active, id));

-- Only plain, safe values are allowed in a community item's look.
create or replace function private.valid_item_config(k text, c jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare n integer;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;
  if exists (select 1 from jsonb_object_keys(c) x where x not in ('colors', 'anim', 'emoji', 'mode')) then return false; end if;
  if jsonb_typeof(c -> 'colors') is distinct from 'array' then return false; end if;
  n := jsonb_array_length(c -> 'colors');
  if n < 1 or n > 4 then return false; end if;
  if exists (select 1 from jsonb_array_elements(c -> 'colors') e
             where jsonb_typeof(e) <> 'string' or (e #>> '{}') !~ '^#[0-9a-fA-F]{6}$') then return false; end if;
  if c ? 'emoji' and not (jsonb_typeof(c -> 'emoji') = 'string' and char_length(c ->> 'emoji') <= 8
                          and (c ->> 'emoji') !~ '[[:cntrl:]]') then return false; end if;
  if k = 'decoration' then
    return coalesce(c ->> 'anim', 'none') in ('none', 'spin', 'pulse') and not (c ? 'mode');
  elsif k = 'frame' then
    return coalesce(c ->> 'anim', 'none') in ('none', 'flow') and not (c ? 'mode') and not (c ? 'emoji');
  elsif k = 'effect' then
    return coalesce(c ->> 'mode', 'twinkle') in ('fall', 'rise', 'twinkle') and not (c ? 'anim');
  end if;
  return false;
end;
$$;
revoke execute on function private.valid_item_config(text, jsonb) from public, anon;

-- Making an item is FREE. Using it costs Soup credits like everything else
-- (the creator pays too). The price is chosen by the creator.
create or replace function public.create_community_item(item_kind text, item_name text, item_price integer, item_visibility text, item_config jsonb)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  new_id text := 'c_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  nm text := btrim(coalesce(item_name, ''));
begin
  if item_kind not in ('decoration', 'effect', 'frame') then raise exception 'Unknown item type'; end if;
  if char_length(nm) < 2 or char_length(nm) > 30 then raise exception 'Name must be 2 to 30 characters'; end if;
  if item_price is null or item_price < 0 or item_price > 500 then raise exception 'Price must be between 0 and 500 Soup credits'; end if;
  if item_visibility not in ('public', 'friends', 'private') then raise exception 'Unknown privacy setting'; end if;
  if not private.valid_item_config(item_kind, item_config) then raise exception 'That design is not allowed'; end if;
  if (select count(*) from public.shop_items where creator_id = me and active) >= 25 then
    raise exception 'You can have at most 25 community items. Remove one first.';
  end if;
  insert into public.shop_items (id, kind, name, price, creator_id, config, visibility)
  values (new_id, item_kind, nm, item_price, me, item_config, item_visibility);
  return new_id;
end;
$$;

create or replace function public.set_item_visibility(item text, new_visibility text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if new_visibility not in ('public', 'friends', 'private') then raise exception 'Unknown privacy setting'; end if;
  update public.shop_items set visibility = new_visibility where id = item and creator_id = me;
  if not found then raise exception 'That is not your item'; end if;
end;
$$;

-- "Remove from shop": it stops being sold. People who already bought it keep it.
create or replace function public.remove_community_item(item text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  update public.shop_items set active = false where id = item and creator_id = me;
  if not found then raise exception 'That is not your item'; end if;
end;
$$;

-- Lets everyone draw an item that someone is wearing, even if it is private or removed.
create or replace function public.item_defs(ids text[]) returns table (id text, kind text, name text, config jsonb)
language sql stable security definer set search_path = '' as $$
  select s.id, s.kind, s.name, s.config
    from public.shop_items s
   where s.id = any (ids[1:60]) and s.creator_id is not null
     and (s.creator_id = auth.uid() or private.owns_item(s.id)
          or exists (select 1 from public.profiles p
                      where p.equipped_decoration = s.id or p.equipped_effect = s.id or p.equipped_frame = s.id));
$$;

-- Buying now also respects the privacy setting.
create or replace function public.buy_item(item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  it public.shop_items;
  w  public.wallets;
begin
  select * into it from public.shop_items where id = item and active;
  if not found or not private.item_visible(it.creator_id, it.visibility, it.active, it.id) then
    raise exception 'That item is not for sale';
  end if;
  if exists (select 1 from public.user_items where user_id = me and item_id = item) then
    raise exception 'You already own this';
  end if;

  insert into public.wallets (user_id) values (me) on conflict (user_id) do nothing;
  update public.wallets set credits = credits - it.price
   where user_id = me and credits >= it.price
  returning * into w;
  if not found then raise exception 'Not enough Soup credits'; end if;

  insert into public.user_items (user_id, item_id) values (me, item);
  insert into public.credit_ledger (user_id, amount, reason) values (me, -it.price, 'bought ' || item);
  return jsonb_build_object('credits', w.credits);
end;
$$;

revoke execute on function public.create_community_item(text, text, integer, text, jsonb),
  public.set_item_visibility(text, text), public.remove_community_item(text),
  public.item_defs(text[]), public.buy_item(text) from public, anon;
grant  execute on function public.create_community_item(text, text, integer, text, jsonb),
  public.set_item_visibility(text, text), public.remove_community_item(text),
  public.item_defs(text[]), public.buy_item(text) to authenticated;

commit;
