-- Update 13: community PROFILE FRAMES from your own art, and X/Y position for art decorations.
-- Run ONCE in Supabase > SQL Editor, AFTER migration-007. Safe to run again.
-- It only replaces one function (the check on what a community item may contain).
-- Existing items are not touched; decorations without x/y simply stay centered like before.
--
--   Decoration art: { "image": "...", "scale": 1.0-2.0, "x": -0.5..0.5, "y": -0.5..0.5 }
--     x / y move the art right / down (positive numbers) as a fraction of the profile picture's width
--     (0.1 = one tenth of the picture's width). 0 / 0 = centered, as before.
--   Frame art:      { "image": "..." }   (a transparent PNG / GIF / WebP drawn over the whole card)
begin;
create or replace function private.valid_item_config(k text, c jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare n integer;
begin
  if c is null or jsonb_typeof(c) <> 'object' then return false; end if;

  if c ? 'image' then
    if k not in ('decoration', 'effect', 'frame') then return false; end if;
    if exists (select 1 from jsonb_object_keys(c) x where x not in ('colors', 'image', 'scale', 'x', 'y')) then return false; end if;
    if jsonb_typeof(c -> 'image') <> 'string'
       or (c ->> 'image') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{16}\.(png|gif|webp)$' then
      return false;
    end if;
    if k <> 'decoration' and (c ? 'scale' or c ? 'x' or c ? 'y') then return false; end if;
    if c ? 'scale' then
      if jsonb_typeof(c -> 'scale') <> 'number' then return false; end if;
      if (c ->> 'scale')::numeric < 1 or (c ->> 'scale')::numeric > 2 then return false; end if;
    end if;
    if c ? 'x' then
      if jsonb_typeof(c -> 'x') <> 'number' then return false; end if;
      if (c ->> 'x')::numeric < -0.5 or (c ->> 'x')::numeric > 0.5 then return false; end if;
    end if;
    if c ? 'y' then
      if jsonb_typeof(c -> 'y') <> 'number' then return false; end if;
      if (c ->> 'y')::numeric < -0.5 or (c ->> 'y')::numeric > 0.5 then return false; end if;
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
