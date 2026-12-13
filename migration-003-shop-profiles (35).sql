-- =====================================================================
--  Hearth update 3: Shop (decorations, profile effects, profile frames)
--  and customizable profiles.
--
--  Run ONCE in Supabase > SQL Editor (after migration-002). Only adds things.
--  To add or reprice shop items later, edit the "Shop catalog" list at the
--  bottom and run just that part again.
-- =====================================================================
begin;

-- ---------- Profile fields ---------------------------------------------
alter table public.profiles add column if not exists bio           text;
alter table public.profiles add column if not exists pronouns      text;
alter table public.profiles add column if not exists banner_color  text;
alter table public.profiles add column if not exists favorite_game text;
alter table public.profiles add column if not exists games         text[] not null default '{}';

create or replace function private.valid_games(g text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(g) <= 20
     and not exists (select 1 from unnest(g) x where char_length(x) > 60 or x !~ '\S');
$$;
revoke execute on function private.valid_games(text[]) from public, anon;
grant  execute on function private.valid_games(text[]) to authenticated;

alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles add constraint profiles_bio_check check (bio is null or char_length(bio) <= 300);
alter table public.profiles drop constraint if exists profiles_pronouns_check;
alter table public.profiles add constraint profiles_pronouns_check check (pronouns is null or char_length(pronouns) <= 30);
alter table public.profiles drop constraint if exists profiles_banner_color_check;
alter table public.profiles add constraint profiles_banner_color_check check (banner_color is null or banner_color ~ '^#[0-9a-fA-F]{6}$');
alter table public.profiles drop constraint if exists profiles_favorite_game_check;
alter table public.profiles add constraint profiles_favorite_game_check check (favorite_game is null or char_length(favorite_game) <= 60);
alter table public.profiles drop constraint if exists profiles_games_check;
alter table public.profiles add constraint profiles_games_check check (private.valid_games(games));

-- People edit these directly. Equipped items are NOT in this list: they change
-- only through equip_item() below, which checks you own the item.
grant update (bio, pronouns, banner_color, favorite_game, games) on public.profiles to authenticated;

-- ---------- Shop tables -------------------------------------------------
create table if not exists public.shop_items (
  id     text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  kind   text not null check (kind in ('decoration', 'effect', 'frame')),
  name   text not null,
  price  integer not null check (price >= 0),
  active boolean not null default true
);

create table if not exists public.user_items (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  item_id     text not null references public.shop_items (id) on delete cascade,
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

alter table public.profiles add column if not exists equipped_decoration text references public.shop_items (id) on delete set null;
alter table public.profiles add column if not exists equipped_effect     text references public.shop_items (id) on delete set null;
alter table public.profiles add column if not exists equipped_frame      text references public.shop_items (id) on delete set null;

alter table public.shop_items enable row level security;
alter table public.user_items enable row level security;
revoke all on public.shop_items, public.user_items from anon, authenticated;
grant select on public.shop_items, public.user_items to authenticated;

drop policy if exists "anyone signed in sees the shop" on public.shop_items;
create policy "anyone signed in sees the shop" on public.shop_items
  for select to authenticated using (true);
drop policy if exists "see own items" on public.user_items;
create policy "see own items" on public.user_items
  for select to authenticated using (user_id = auth.uid());

-- ---------- Buying and equipping ---------------------------------------
create or replace function public.buy_item(item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  it public.shop_items;
  w  public.wallets;
begin
  select * into it from public.shop_items where id = item and active;
  if not found then raise exception 'That item is not for sale'; end if;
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

-- Pass item = null to take the item off.
create or replace function public.equip_item(item_kind text, item text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_user();
begin
  if item_kind not in ('decoration', 'effect', 'frame') then raise exception 'Unknown item type'; end if;
  if item is not null and not exists (
    select 1 from public.user_items u join public.shop_items s on s.id = u.item_id
     where u.user_id = me and u.item_id = item and s.kind = item_kind
  ) then
    raise exception 'You do not own that item';
  end if;

  update public.profiles set
    equipped_decoration = case when item_kind = 'decoration' then item else equipped_decoration end,
    equipped_effect     = case when item_kind = 'effect'     then item else equipped_effect end,
    equipped_frame      = case when item_kind = 'frame'      then item else equipped_frame end
  where id = me;
end;
$$;

revoke execute on function public.buy_item(text), public.equip_item(text, text) from public, anon;
grant  execute on function public.buy_item(text), public.equip_item(text, text) to authenticated;

-- ---------- Shop catalog (edit prices here, then run this part again) ---
-- id must match an entry in src/lib/cosmetics.tsx.
insert into public.shop_items (id, kind, name, price) values
  ('gold_ring',   'decoration', 'Golden Ring',    100),
  ('soup_bowl',   'decoration', 'Soup Badge',     120),
  ('halo',        'decoration', 'Halo',           150),
  ('cat_ears',    'decoration', 'Cat Ears',       150),
  ('neon_spin',   'decoration', 'Neon Spin',      250),
  ('ember_ring',  'decoration', 'Ember Ring',     250),
  ('sparkles',    'effect',     'Sparkles',       200),
  ('snowfall',    'effect',     'Snowfall',       250),
  ('steam',       'effect',     'Soup Steam',     250),
  ('embers',      'effect',     'Rising Embers',  300),
  ('gold_trim',   'frame',      'Gold Trim',      150),
  ('frost',       'frame',      'Frost',          200),
  ('neon_pink',   'frame',      'Neon Pink',      250),
  ('ember_glow',  'frame',      'Ember Glow',     250),
  ('aurora',      'frame',      'Aurora',         350)
on conflict (id) do update set name = excluded.name, price = excluded.price, kind = excluded.kind;

commit;
