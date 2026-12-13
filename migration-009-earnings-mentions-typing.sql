-- =====================================================================
--  Cheeto Muncher update 10: creator earnings, @mentions, typing indicator
--  Run ONCE in Supabase > SQL Editor (after migration-008). Safe to run again.
--  The "destructive operations" warning is harmless.
-- =====================================================================
begin;

-- ---------- 1. Creator earnings -----------------------------------------
-- Every sale of a community item is recorded here. Only the creator can read their sales.
create table if not exists public.item_sales (
  id         uuid primary key default gen_random_uuid(),
  item_id    text not null references public.shop_items (id) on delete cascade,
  creator_id uuid not null references public.profiles (id) on delete cascade,
  buyer_id   uuid not null references public.profiles (id) on delete cascade,
  price      integer not null check (price >= 0),   -- what the buyer paid
  earned     integer not null check (earned >= 0),  -- what the creator received
  created_at timestamptz not null default now()
);
create index if not exists item_sales_creator_idx on public.item_sales (creator_id, created_at desc);
create index if not exists item_sales_item_idx on public.item_sales (item_id);

alter table public.item_sales enable row level security;
revoke all on public.item_sales from anon, authenticated;
grant select on public.item_sales to authenticated;
drop policy if exists "creators see their sales" on public.item_sales;
create policy "creators see their sales" on public.item_sales
  for select to authenticated using (creator_id = auth.uid());

-- Buying, now with creator payouts:
--   * the creator receives CREATOR_CUT percent of the price (rounded down) for every sale;
--     the rest is simply removed from the economy (a "soup sink")
--   * creators get their OWN items for free (they no longer pay themselves)
--   * to change the cut, edit creator_cut below and run this block again
create or replace function public.buy_item(item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  creator_cut constant integer := 80;   -- percent of the price the creator earns
  me     uuid := private.require_user();
  it     public.shop_items;
  w      public.wallets;
  paid   integer;
  earned integer;
begin
  select * into it from public.shop_items where id = item and active;
  if not found or not private.item_visible(it.creator_id, it.visibility, it.active, it.id) then
    raise exception 'That item is not for sale';
  end if;
  if exists (select 1 from public.user_items where user_id = me and item_id = item) then
    raise exception 'You already own this';
  end if;

  insert into public.wallets (user_id) values (me) on conflict (user_id) do nothing;

  if it.creator_id is not null and it.creator_id <> me then
    -- Lock both wallets in a fixed order, so two people buying each other's items
    -- at the same moment can never block each other.
    insert into public.wallets (user_id) values (it.creator_id) on conflict (user_id) do nothing;
    perform 1 from public.wallets where user_id in (me, it.creator_id) order by user_id for update;
  end if;

  paid := case when it.creator_id = me then 0 else it.price end;
  update public.wallets set credits = credits - paid
   where user_id = me and credits >= paid
  returning * into w;
  if not found then raise exception 'Not enough Soup credits'; end if;

  insert into public.user_items (user_id, item_id) values (me, item);
  if paid > 0 then
    insert into public.credit_ledger (user_id, amount, reason) values (me, -paid, 'bought ' || item);
  end if;

  if it.creator_id is not null and it.creator_id <> me then
    earned := (it.price * creator_cut) / 100;
    if earned > 0 then
      update public.wallets set credits = credits + earned where user_id = it.creator_id;
      insert into public.credit_ledger (user_id, amount, reason) values (it.creator_id, earned, 'sold ' || item);
    end if;
    insert into public.item_sales (item_id, creator_id, buyer_id, price, earned)
    values (item, it.creator_id, me, it.price, earned);
  end if;

  return jsonb_build_object('credits', w.credits);
end;
$$;
revoke execute on function public.buy_item(text) from public, anon;
grant  execute on function public.buy_item(text) to authenticated;

-- Totals per item for the "My items" page.
create or replace function public.creator_stats() returns table (item_id text, sales bigint, earned bigint)
language sql stable security definer set search_path = '' as $$
  select s.item_id, count(*), coalesce(sum(s.earned), 0)::bigint
    from public.item_sales s
   where s.creator_id = auth.uid()
   group by s.item_id;
$$;
revoke execute on function public.creator_stats() from public, anon;
grant  execute on function public.creator_stats() to authenticated;

-- ---------- 2. @mentions ---------------------------------------------------
-- Who, among the members of a server, is @mentioned in this text? (never the author)
create or replace function private.mentioned_in_server(sid uuid, author uuid, body text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}')
    from public.server_members m
    join public.profiles p on p.id = m.user_id
   where m.server_id = sid and p.id <> author
     and coalesce(body, '') ~* ('(^|[^A-Za-z0-9_])@' || p.username || '([^A-Za-z0-9_]|$)');
$$;
revoke execute on function private.mentioned_in_server(uuid, uuid, text) from public, anon, authenticated;

-- Server messages: the live notice now also lists who was mentioned (IDs only),
-- so their app can ding even when the server is muted.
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
        info || jsonb_build_object(
          'channel_id', r ->> 'channel_id',
          'author_id', r ->> 'author_id',
          'mentions', case when tg_op = 'INSERT'
            then to_jsonb(private.mentioned_in_server(sid, (r ->> 'author_id')::uuid, r ->> 'content'))
            else '[]'::jsonb end));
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

-- Push: mentioned people always get a "mentioned you" push, even if they muted the server.
-- Do Not Disturb still keeps everyone silent. Everyone else is notified as before.
create or replace function private.push_on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ch public.channels;
  srv text;
  who text;
  tagged uuid[];
  people uuid[];
begin
  select * into ch from public.channels where id = new.channel_id;
  if ch.id is null then return null; end if;
  select name into srv from public.servers where id = ch.server_id;
  select username into who from public.profiles where id = new.author_id;
  tagged := private.mentioned_in_server(ch.server_id, new.author_id, new.content);

  select array_agg(m.user_id) into people
    from public.server_members m
   where m.server_id = ch.server_id and m.user_id <> new.author_id
     and not (m.user_id = any (tagged))
     and not exists (select 1 from public.muted_servers x where x.user_id = m.user_id and x.server_id = ch.server_id)
     and coalesce((select s.status from public.user_status s where s.user_id = m.user_id), 'online') <> 'dnd';
  if people is not null then
    perform private.send_push(people, srv || ' · #' || ch.name, who || ': ' || left(new.content, 140), '/', 'ch:' || ch.id);
  end if;

  select array_agg(u) into people
    from unnest(tagged) u
   where coalesce((select s.status from public.user_status s where s.user_id = u), 'online') <> 'dnd';
  if people is not null then
    perform private.send_push(people, srv || ' · #' || ch.name, who || ' mentioned you: ' || left(new.content, 120), '/', 'mention:' || new.id);
  end if;
  return null;
exception when others then
  return null; -- a push problem must NEVER stop a message from being sent
end;
$$;
revoke execute on function private.push_on_message() from public, anon, authenticated;

-- ---------- 3. Typing indicator ---------------------------------------------
-- "Sam is typing…" travels over a live channel named typing:<channel or conversation id>.
-- Nothing is stored. Only people who can read that chat may listen or send on it.
create or replace function private.can_type(topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if topic ~ '^typing:[0-9a-f-]{36}$' then
    return private.can_access_channel(substr(topic, 8)::uuid)
        or private.in_conversation(substr(topic, 8)::uuid);
  end if;
  return false;
end;
$$;
revoke execute on function private.can_type(text) from public, anon;
grant  execute on function private.can_type(text) to authenticated;

drop policy if exists "hearth typing listen" on realtime.messages;
create policy "hearth typing listen" on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and private.can_type(realtime.topic()));

drop policy if exists "hearth typing send" on realtime.messages;
create policy "hearth typing send" on realtime.messages
  for insert to authenticated
  with check (realtime.messages.extension = 'broadcast' and private.can_type(realtime.topic()));

commit;
