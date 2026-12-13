-- Update 7: profile EFFECTS can also be uploaded art (e.g. an animated aurora).
-- Run ONCE in Supabase > SQL Editor, AFTER migration-006. Safe to run again. Only replaces one function.
begin;
create or replace function private.valid_item_config(k text, c jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare n integer;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;

  if c ? 'image' then
    if k not in ('decoration', 'effect') then return false; end if;
    if exists (select 1 from jsonb_object_keys(c) x where x not in ('colors', 'image', 'scale')) then return false; end if;
    if jsonb_typeof(c -> 'image') <> 'string'
       or (c ->> 'image') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{16}\.(png|gif|webp)$' then
      return false;
    end if;
    if c ? 'scale' then
      if k <> 'decoration' then return false; end if;
      if jsonb_typeof(c -> 'scale') <> 'number' then return false; end if;
      if (c ->> 'scale')::numeric < 1 or (c ->> 'scale')::numeric > 2 then return false; end if;
    end if;
    if c ? 'colors' and not (jsonb_typeof(c -> 'colors') = 'array' and jsonb_array_length(c -> 'colors') = 0) then
      return false;
    end if;
    return true;
  end if;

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
commit;
