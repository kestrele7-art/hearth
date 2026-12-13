-- =====================================================================
--  Cheeto Muncher update 9: push notifications for friend requests
--  Run ONCE in Supabase > SQL Editor (after migration-005). Safe to run again.
--  The "destructive operations" warning is harmless.
-- =====================================================================
begin;

-- New request: tell the person who got it. Accepted request: tell the person who sent it.
-- People on Do Not Disturb are left alone.
create or replace function private.push_on_friendship() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  recipient uuid;
  actor uuid;
  who text;
  headline text;
  detail text;
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    recipient := new.addressee_id;
    actor := new.requester_id;
    headline := 'New friend request';
    detail := ' sent you a friend request';
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    recipient := new.requester_id;
    actor := new.addressee_id;
    headline := 'Friend request accepted';
    detail := ' accepted your friend request';
  else
    return null;
  end if;
  if coalesce((select status from public.user_status where user_id = recipient), 'online') = 'dnd' then return null; end if;
  select username into who from public.profiles where id = actor;
  perform private.send_push(array[recipient], headline, who || detail, '/', 'friend:' || new.id);
  return null;
exception when others then
  return null; -- a push problem must NEVER stop a friend request
end;
$$;
revoke execute on function private.push_on_friendship() from public, anon, authenticated;

drop trigger if exists push_friendships on public.friendships;
create trigger push_friendships after insert or update on public.friendships
  for each row execute function private.push_on_friendship();

commit;
