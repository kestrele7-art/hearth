-- =====================================================================
--  Cheeto Muncher update 5: push notifications (phone + computer)
--  Run ONCE in Supabase > SQL Editor (after migration-004). Safe to run again.
--  Afterwards run supabase/push-settings.sql (see README / WHAT-CHANGED).
--  The "destructive operations" warning is harmless.
-- =====================================================================
begin;

create extension if not exists pg_net with schema extensions;

-- Where to send notifications + the shared secret. Lives in the private schema, so the
-- website itself can never read it.
create table if not exists private.push_config (key text primary key, value text not null);
revoke all on private.push_config from public, anon, authenticated;

-- One row per device that said "yes, notify me". Nobody can read this table from the website;
-- people only use the three functions below.
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  user_agent text,
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  -- A device belongs to whoever is logged in on it right now.
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (me, p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update
    set user_id = me, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, updated_at = now();
  -- keep at most 10 devices per person, and forget devices not seen for 90 days
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = me order by updated_at desc offset 10);
  delete from public.push_subscriptions where updated_at < now() - interval '90 days';
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = private.require_user();
end;
$$;

-- Hands a notification to the Cloudflare function. Returns 'sent', 'no-devices' or 'not-set-up'.
create or replace function private.send_push(recipients uuid[], p_title text, p_body text, p_url text, p_tag text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  cfg_url text := (select value from private.push_config where key = 'url');
  cfg_secret text := (select value from private.push_config where key = 'secret');
  subs jsonb;
begin
  if cfg_url is null or cfg_secret is null or cfg_url like '%YOUR-SITE%' or cfg_secret like '%PASTE%' then
    return 'not-set-up';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
    into subs from public.push_subscriptions where user_id = any (recipients);
  if jsonb_array_length(subs) = 0 then return 'no-devices'; end if;
  perform net.http_post(
    url := cfg_url,
    body := jsonb_build_object('subs', subs,
              'notification', jsonb_build_object('title', p_title, 'body', p_body, 'url', p_url, 'tag', p_tag)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg_secret),
    timeout_milliseconds := 5000);
  return 'sent';
exception when others then
  return 'not-set-up'; -- a push problem must NEVER stop a message from being sent
end;
$$;
revoke execute on function private.send_push(uuid[], text, text, text, text) from public, anon, authenticated;

create or replace function public.send_test_push() returns text
language plpgsql security definer set search_path = '' as $$
begin
  return private.send_push(array[private.require_user()], 'Cheeto muncher', 'Push notifications are working! 🧀', '/', 'test');
end;
$$;

-- New message in a server: tell everyone else in it, except people who muted that server
-- or chose Do Not Disturb.
create or replace function private.push_on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ch public.channels;
  srv text;
  who text;
  people uuid[];
begin
  select * into ch from public.channels where id = new.channel_id;
  if ch.id is null then return null; end if;
  select array_agg(m.user_id) into people
    from public.server_members m
   where m.server_id = ch.server_id and m.user_id <> new.author_id
     and not exists (select 1 from public.muted_servers x where x.user_id = m.user_id and x.server_id = ch.server_id)
     and coalesce((select s.status from public.user_status s where s.user_id = m.user_id), 'online') <> 'dnd';
  if people is null then return null; end if;
  select name into srv from public.servers where id = ch.server_id;
  select username into who from public.profiles where id = new.author_id;
  perform private.send_push(people, srv || ' · #' || ch.name, who || ': ' || left(new.content, 140), '/', 'ch:' || ch.id);
  return null;
exception when others then
  return null;
end;
$$;

create or replace function private.push_on_dm() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  conv public.dm_conversations;
  other uuid;
  who text;
begin
  select * into conv from public.dm_conversations where id = new.conversation_id;
  if conv.id is null then return null; end if;
  other := case when conv.user_a = new.author_id then conv.user_b else conv.user_a end;
  if coalesce((select status from public.user_status where user_id = other), 'online') = 'dnd' then return null; end if;
  select username into who from public.profiles where id = new.author_id;
  perform private.send_push(array[other], who, left(new.content, 160), '/', 'dm:' || conv.id);
  return null;
exception when others then
  return null;
end;
$$;
revoke execute on function private.push_on_message(), private.push_on_dm() from public, anon, authenticated;

drop trigger if exists push_messages on public.messages;
create trigger push_messages after insert on public.messages for each row execute function private.push_on_message();
drop trigger if exists push_direct_messages on public.direct_messages;
create trigger push_direct_messages after insert on public.direct_messages for each row execute function private.push_on_dm();

revoke execute on function public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text), public.send_test_push() from public, anon;
grant  execute on function public.save_push_subscription(text, text, text, text), public.remove_push_subscription(text), public.send_test_push() to authenticated;

commit;
