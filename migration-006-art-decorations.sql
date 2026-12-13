-- =====================================================================
--  Cheeto Muncher update 6: community decorations made from UPLOADED ART
--  (PNG, animated PNG, GIF or WebP) instead of only a colored ring.
--
--  Run ONCE in Supabase > SQL Editor > New query > Run (after migration-004).
--  It only ADDS things (a storage bucket, its rules, and it replaces 2 of the
--  Community Shop functions so they also accept art). Existing items, users,
--  credits and ring/frame/effect items are not touched. Safe to run again.
-- =====================================================================
begin;

-- ---------- Where the art files live ------------------------------------
-- Public (like profile pictures): anyone with the exact link can see a file,
-- which is what lets other people's avatars show your decoration.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('decoration-art', 'decoration-art', true, 3145728, array['image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- You can only add / see / delete files inside your OWN folder (named after your user id).
drop policy if exists "hearth upload own decoration art" on storage.objects;
create policy "hearth upload own decoration art" on storage.objects for insert to authenticated
  with check (bucket_id = 'decoration-art' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "hearth see own decoration art files" on storage.objects;
create policy "hearth see own decoration art files" on storage.objects for select to authenticated
  using (bucket_id = 'decoration-art' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "hearth delete own decoration art" on storage.objects;
create policy "hearth delete own decoration art" on storage.objects for delete to authenticated
  using (bucket_id = 'decoration-art' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- What an art decoration's "config" may contain ---------------
--   { "image": "<your-user-id>/<16 letters/digits>.png|gif|webp", "scale": 1.0 - 2.0 }
-- "scale" is how big your art canvas is compared to the profile picture
-- (1.5 = the canvas is one and a half times as wide as the picture).
-- Everything else works exactly as before.
create or replace function private.valid_item_config(k text, c jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare n integer;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;

  -- Uploaded art (avatar decorations only).
  if c ? 'image' then
    if k <> 'decoration' then return false; end if;
    if exists (select 1 from jsonb_object_keys(c) x where x not in ('colors', 'image', 'scale')) then return false; end if;
    if jsonb_typeof(c -> 'image') <> 'string'
       or (c ->> 'image') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{16}\.(png|gif|webp)$' then
      return false;
    end if;
    if c ? 'scale' then
      if jsonb_typeof(c -> 'scale') <> 'number' then return false; end if;
      if (c ->> 'scale')::numeric < 1 or (c ->> 'scale')::numeric > 2 then return false; end if;
    end if;
    if c ? 'colors' and not (jsonb_typeof(c -> 'colors') = 'array' and jsonb_array_length(c -> 'colors') = 0) then
      return false;
    end if;
    return true;
  end if;

  -- Ring / frame / effect recipes: unchanged from migration 004.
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

-- Same function as before, plus: an art file must be in YOUR folder.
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
  if item_config ? 'image' and (item_config ->> 'image') not like me::text || '/%' then
    raise exception 'That art file is not yours';
  end if;
  if (select count(*) from public.shop_items where creator_id = me and active) >= 25 then
    raise exception 'You can have at most 25 community items. Remove one first.';
  end if;
  insert into public.shop_items (id, kind, name, price, creator_id, config, visibility)
  values (new_id, item_kind, nm, item_price, me, item_config, item_visibility);
  return new_id;
end;
$$;

revoke execute on function public.create_community_item(text, text, integer, text, jsonb) from public, anon;
grant  execute on function public.create_community_item(text, text, integer, text, jsonb) to authenticated;

commit;
