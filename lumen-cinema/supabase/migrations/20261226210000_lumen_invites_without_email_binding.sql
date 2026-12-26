-- LUMEN CINEMA: email-free, bearer-token invitations
alter table public.member_invites alter column email drop not null;
alter table public.member_invites drop constraint if exists member_invites_email_nonempty;
drop index if exists public.member_invites_email_idx;
drop function if exists public.create_member_invite(text);
create or replace function public.create_member_invite()
returns text language plpgsql security definer set search_path = public, auth, extensions as $$
declare actor_id uuid := auth.uid(); raw_token text;
begin
  if actor_id is null or not public.is_admin() then raise exception 'Admin permission required'; end if;
  raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.member_invites (email, token_hash, created_by)
  values (null, encode(extensions.digest(raw_token, 'sha256'), 'hex'), actor_id);
  return raw_token;
end; $$;
create or replace function public.redeem_member_invite(invite_token text)
returns boolean language plpgsql security definer set search_path = public, auth, extensions as $$
declare actor_id uuid := auth.uid(); invite_id uuid; invite_redeemed_by uuid; invite_redeemed_at timestamptz;
begin
  if actor_id is null then raise exception 'Sign in before redeeming an invitation'; end if;
  if invite_token is null or invite_token !~ '^[0-9a-fA-F]{64}$' then raise exception 'Invitation link is invalid'; end if;
  select id, redeemed_by, redeemed_at into invite_id, invite_redeemed_by, invite_redeemed_at
    from public.member_invites where token_hash = encode(extensions.digest(lower(invite_token), 'sha256'), 'hex') and revoked_at is null for update;
  if invite_id is null then raise exception 'Invitation is invalid or revoked'; end if;
  if invite_redeemed_at is not null then
    if invite_redeemed_by = actor_id then return true; end if;
    raise exception 'Invitation has already been used';
  end if;
  update public.profiles set status = 'approved' where id = actor_id and status in ('pending', 'approved');
  if not found then raise exception 'This account cannot redeem an invitation'; end if;
  update public.member_invites set redeemed_at = now(), redeemed_by = actor_id where id = invite_id;
  return true;
end; $$;
revoke all on function public.create_member_invite() from public, anon;
grant execute on function public.create_member_invite() to authenticated;
revoke all on function public.redeem_member_invite(text) from public, anon;
grant execute on function public.redeem_member_invite(text) to authenticated;
