-- Update 16: audio + video messages, and gifting Soup credits to friends.
-- Run ONCE in Supabase > SQL Editor (after migration-014), then redeploy the site. Safe to run again.
begin;

-- ---------- Audio and video in chat ----------
-- Voice/video messages reuse the private "chat-images" bucket and the image_path column,
-- so the existing "who may see this chat" rules protect them too. We only widen the bucket.
update storage.buckets
   set file_size_limit = 52428800,  -- 50 MB (the free Supabase plan's own ceiling)
       allowed_mime_types = array[
         'image/png', 'image/jpeg', 'image/webp', 'image/gif',
         'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg',
         'audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/wav', 'audio/aac', 'audio/x-m4a'
       ]
 where id = 'chat-images';

-- ---------- Gifting Soup credits ----------
create or replace function public.gift_soup(target uuid, gift_amount integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me   uuid := private.require_user();
  w    public.wallets;
  conv uuid;
begin
  if target is null or target = me then raise exception 'Pick a friend to gift'; end if;
  if gift_amount is null or gift_amount < 1 then raise exception 'Gift at least 1 Soup credit'; end if;
  if gift_amount > 500 then raise exception 'You can gift at most 500 Soup credits at a time'; end if;
  if not exists (
    select 1 from public.friendships f
     where f.status = 'accepted'
       and ((f.requester_id = me and f.addressee_id = target) or (f.requester_id = target and f.addressee_id = me))
  ) then raise exception 'You can only gift Soup credits to friends'; end if;

  insert into public.wallets (user_id) values (me)     on conflict (user_id) do nothing;
  insert into public.wallets (user_id) values (target) on conflict (user_id) do nothing;

  update public.wallets set credits = credits - gift_amount
   where user_id = me and credits >= gift_amount returning * into w;
  if not found then raise exception 'Not enough Soup credits'; end if;
  update public.wallets set credits = credits + gift_amount where user_id = target;

  insert into public.credit_ledger (user_id, amount, reason) values (me, -gift_amount, 'gift to ' || target::text);
  insert into public.credit_ledger (user_id, amount, reason) values (target, gift_amount, 'gift from ' || me::text);

  -- Tell them in your private chat, so they get the normal ding / push notification.
  insert into public.dm_conversations (user_a, user_b) values (least(me, target), greatest(me, target))
    on conflict (user_a, user_b) do nothing;
  select id into conv from public.dm_conversations where user_a = least(me, target) and user_b = greatest(me, target);
  insert into public.direct_messages (conversation_id, author_id, content)
    values (conv, me, '🎁 Gifted you ' || gift_amount || ' 🍲 Soup credits!');

  return jsonb_build_object('credits', w.credits, 'conversation_id', conv);
end;
$$;
revoke execute on function public.gift_soup(uuid, integer) from public, anon;
grant  execute on function public.gift_soup(uuid, integer) to authenticated;

commit;
