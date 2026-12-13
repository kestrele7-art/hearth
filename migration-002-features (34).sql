-- =====================================================================
--  Hearth update 2: chat images, server icons + banners, Soup credits.
--
--  Run this ONCE in Supabase > SQL Editor > New query > Run.
--  It only ADDS things. It does not touch your existing users, servers
--  or messages, and it is safe to run again if something goes wrong.
--  (Do NOT re-run schema.sql on your live project.)
-- =====================================================================
begin;

-- ---------- Server icon + banner columns -------------------------------
alter table public.servers add column if not exists icon_path   text;
alter table public.servers add column if not exists banner_path text;

alter table public.servers drop constraint if exists servers_icon_path_check;
alter table public.servers add constraint servers_icon_path_check
  check (icon_path is null or (icon_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
         and split_part(icon_path, '/', 1) = id::text));

alter table public.servers drop constraint if exists servers_banner_path_check;
alter table public.servers add constraint servers_banner_path_check
  check (banner_path is null or (banner_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
         and split_part(banner_path, '/', 1) = id::text));

-- The owner may change these (the existing "owner renames server" rule still applies).
grant update (icon_path, banner_path) on public.servers to authenticated;

-- ---------- Images in messages -----------------------------------------
alter table public.messages        add column if not exists image_path text;
alter table public.direct_messages add column if not exists image_path text;

-- The file must live in a folder named after its own channel / conversation.
alter table public.messages drop constraint if exists messages_image_path_check;
alter table public.messages add constraint messages_image_path_check
  check (image_path is null or (image_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
         and split_part(image_path, '/', 1) = channel_id::text));

alter table public.direct_messages drop constraint if exists direct_messages_image_path_check;
alter table public.direct_messages add constraint direct_messages_image_path_check
  check (image_path is null or (image_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
         and split_part(image_path, '/', 1) = conversation_id::text));

-- A message may now be an image with no text.
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check
  check (char_length(content) <= 2000 and (content ~ '\S' or image_path is not null));

alter table public.direct_messages drop constraint if exists direct_messages_content_check;
alter table public.direct_messages add constraint direct_messages_content_check
  check (char_length(content) <= 2000 and (content ~ '\S' or image_path is not null));

grant insert (image_path) on public.messages        to authenticated;
grant insert (image_path) on public.direct_messages to authenticated;

-- ---------- Storage: who may touch which file --------------------------
-- Chat images: only people in that channel / conversation.
create or replace function private.can_use_chat_image(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare scope uuid;
begin
  if path !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then return false; end if;
  scope := split_part(path, '/', 1)::uuid;
  return private.can_access_channel(scope) or private.in_conversation(scope);
end;
$$;

-- Server icons/banners: only the server's owner.
create or replace function private.owns_server_art(path text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if path !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then return false; end if;
  return private.is_owner(split_part(path, '/', 1)::uuid);
end;
$$;

revoke execute on function private.can_use_chat_image(text), private.owns_server_art(text) from public, anon;
grant  execute on function private.can_use_chat_image(text), private.owns_server_art(text) to authenticated;

-- Chat images are PRIVATE: the website fetches short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "hearth upload chat image" on storage.objects;
create policy "hearth upload chat image" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-images' and private.can_use_chat_image(name));

drop policy if exists "hearth read chat image" on storage.objects;
create policy "hearth read chat image" on storage.objects for select to authenticated
  using (bucket_id = 'chat-images' and private.can_use_chat_image(name));

drop policy if exists "hearth delete own chat image" on storage.objects;
create policy "hearth delete own chat image" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-images' and owner_id = auth.uid()::text and private.can_use_chat_image(name));

-- Server art is public (like profile pictures): anyone with the exact link can see it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('server-art', 'server-art', true, 2097152,
        array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "hearth owner uploads server art" on storage.objects;
create policy "hearth owner uploads server art" on storage.objects for insert to authenticated
  with check (bucket_id = 'server-art' and private.owns_server_art(name));

drop policy if exists "hearth owner sees server art files" on storage.objects;
create policy "hearth owner sees server art files" on storage.objects for select to authenticated
  using (bucket_id = 'server-art' and private.owns_server_art(name));

drop policy if exists "hearth owner deletes server art" on storage.objects;
create policy "hearth owner deletes server art" on storage.objects for delete to authenticated
  using (bucket_id = 'server-art' and private.owns_server_art(name));

-- ---------- Soup credits -----------------------------------------------
-- Balances can only change through functions below, never directly from the browser.
create table if not exists public.wallets (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  credits    integer not null default 0 check (credits >= 0),
  last_daily date
);

-- A record of every change, so future features (spending) are easy to audit.
create table if not exists public.credit_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  amount     integer not null,
  reason     text not null,
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_idx on public.credit_ledger (user_id, created_at desc);

alter table public.wallets       enable row level security;
alter table public.credit_ledger enable row level security;
revoke all on public.wallets, public.credit_ledger from anon, authenticated;
grant select on public.wallets, public.credit_ledger to authenticated;

drop policy if exists "see own wallet" on public.wallets;
create policy "see own wallet" on public.wallets
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "see own ledger" on public.credit_ledger;
create policy "see own ledger" on public.credit_ledger
  for select to authenticated using (user_id = auth.uid());

-- Called by the website at login. Gives 20 Soup credits once per day.
-- A "day" starts at midnight UTC. To use another time zone, change 'UTC' below
-- to a name such as 'America/Los_Angeles' and re-run this block.
create or replace function public.claim_daily_soup() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me     uuid := private.require_user();
  today  date := (now() at time zone 'UTC')::date;
  reward constant integer := 20;
  w      public.wallets;
begin
  insert into public.wallets (user_id) values (me) on conflict (user_id) do nothing;

  -- One atomic update: two tabs clicking at once can only win once.
  update public.wallets
     set credits = credits + reward, last_daily = today
   where user_id = me and (last_daily is null or last_daily < today)
  returning * into w;

  if found then
    insert into public.credit_ledger (user_id, amount, reason) values (me, reward, 'daily login');
    return jsonb_build_object('claimed', true, 'amount', reward, 'credits', w.credits);
  end if;

  select * into w from public.wallets where user_id = me;
  return jsonb_build_object('claimed', false, 'amount', 0, 'credits', w.credits);
end;
$$;

revoke execute on function public.claim_daily_soup() from public, anon;
grant  execute on function public.claim_daily_soup() to authenticated;

commit;
