-- LUMEN CINEMA database setup
-- Run this entire file in Supabase SQL Editor.
-- The video bucket is PRIVATE. Do not put a service_role key in frontend code.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Thành viên',
  role text not null default 'member' check (role in ('member','admin')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','banned')),
  created_at timestamptz not null default now()
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default 'Khác',
  object_path text not null unique,
  original_filename text not null,
  mime_type text not null default 'video/mp4',
  size_bytes bigint not null default 0,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  allow_download boolean not null default false,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewer_id uuid references public.profiles(id)
);

create index if not exists videos_status_created_idx on public.videos(status, created_at desc);
create index if not exists videos_user_created_idx on public.videos(user_id, created_at desc);


-- Private real-time community chat for approved LUMEN CINEMA members.
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender_name text not null default 'Thành viên',
  content text not null check (char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_created_idx
  on public.chat_messages (created_at desc);

create or replace function public.set_chat_sender_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or new.user_id <> auth.uid() then
    raise exception 'Chat messages must be sent as the signed-in user';
  end if;
  select coalesce(nullif(trim(display_name), ''), 'Thành viên')
    into new.sender_name
    from public.profiles
   where id = auth.uid() and status = 'approved';
  if new.sender_name is null then
    raise exception 'Only approved members can use chat';
  end if;
  return new;
end;
$$;
drop trigger if exists set_chat_sender_name_before_insert on public.chat_messages;
create trigger set_chat_sender_name_before_insert
before insert on public.chat_messages
for each row execute function public.set_chat_sender_name();

alter table public.chat_messages enable row level security;
drop policy if exists "Approved members can read chat" on public.chat_messages;
create policy "Approved members can read chat"
on public.chat_messages for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved'));
drop policy if exists "Approved members can send chat" on public.chat_messages;
create policy "Approved members can send chat"
on public.chat_messages for insert to authenticated
with check (
  user_id = auth.uid()
  and char_length(trim(content)) between 1 and 1000
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'approved')
);
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant insert (user_id, content) on public.chat_messages to authenticated;
revoke all on function public.set_chat_sender_name() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;

-- Private invitations: token hashes only; no expiry, one redemption, fixed email.
create table if not exists public.member_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  constraint member_invites_email_nonempty check (length(trim(email)) > 3),
  constraint member_invites_redemption_consistent check (
    (redeemed_at is null and redeemed_by is null)
    or (redeemed_at is not null and redeemed_by is not null)
  )
);

create index if not exists member_invites_email_idx
  on public.member_invites (lower(email), created_at desc);

alter table public.member_invites enable row level security;
revoke all on public.member_invites from anon, authenticated;


create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'approved'
  );
$$;

create or replace function public.handle_new_lumen_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'display_name',''), split_part(coalesce(new.email,'member'),'@',1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_lumen on auth.users;
create trigger on_auth_user_created_lumen
after insert on auth.users
for each row execute procedure public.handle_new_lumen_user();

alter table public.profiles enable row level security;
alter table public.videos enable row level security;

drop policy if exists "Profiles visible to owner and admin" on public.profiles;
create policy "Profiles visible to owner and admin"
on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());

drop policy if exists "Videos visible to owner admin or approved members" on public.videos;
create policy "Videos visible to owner admin or approved members"
on public.videos for select to authenticated
using (
  user_id = auth.uid()
  or public.is_admin()
  or (
    status = 'approved'
    and exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.status = 'approved'
    )
  )
);

drop policy if exists "Approved members can submit videos" on public.videos;
create policy "Approved members can submit videos"
on public.videos for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved'
  )
);

drop policy if exists "Owners and admins can edit video details" on public.videos;
create policy "Owners and admins can edit video details"
on public.videos for update to authenticated
using (user_id = auth.uid() or public.is_admin())
with check (user_id = auth.uid() or public.is_admin());

drop policy if exists "Owners and admins can delete video records" on public.videos;
create policy "Owners and admins can delete video records"
on public.videos for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

-- Column-level grants: members can edit their own descriptive fields only.
-- Review state and download permissions are changed through admin-only RPC functions.
revoke all on public.profiles from anon, authenticated;
revoke all on public.videos from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, delete on public.videos to authenticated;
-- Members may only insert descriptive fields. Review status and download permission
-- must keep their safe defaults and can only be changed by the Admin RPC below.
grant insert (user_id, title, description, category, object_path, original_filename, mime_type, size_bytes)
on public.videos to authenticated;
grant update (title, description, category) on public.videos to authenticated;
grant usage, select on all sequences in schema public to authenticated;

create or replace function public.admin_set_member_status(target_user uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin permission required';
  end if;
  if new_status not in ('approved','rejected','banned') then
    raise exception 'Invalid member status';
  end if;
  update public.profiles set status = new_status where id = target_user;
end;
$$;

create or replace function public.admin_review_video(target_video uuid, new_status text, download_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin permission required';
  end if;
  if new_status not in ('approved','rejected','pending') then
    raise exception 'Invalid video status';
  end if;
  update public.videos
  set status = new_status,
      allow_download = download_enabled,
      reviewed_at = now(),
      reviewer_id = auth.uid()
  where id = target_video;
end;
$$;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_set_member_status(uuid,text) to authenticated;
grant execute on function public.admin_review_video(uuid,text,boolean) to authenticated;

-- Admin-only invite creation. The raw token is returned once; only its SHA-256 hash is stored.
create or replace function public.create_member_invite(target_email text)
returns text
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  actor_id uuid := auth.uid();
  normalized_email text := lower(trim(coalesce(target_email, '')));
  raw_token text;
begin
  if actor_id is null or not public.is_admin() then
    raise exception 'Admin permission required';
  end if;

  if normalized_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    raise exception 'A valid email address is required';
  end if;

  -- Creating a replacement revokes older unused invites for the same email.
  update public.member_invites
     set revoked_at = now()
   where lower(email) = normalized_email
     and redeemed_at is null
     and revoked_at is null;

  raw_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.member_invites (email, token_hash, created_by)
  values (
    normalized_email,
    encode(extensions.digest(raw_token, 'sha256'), 'hex'),
    actor_id
  );

  return raw_token;
end;
$$;

-- The account email must match the invitation. A token can activate exactly one account.
-- Repeated calls by the same authenticated user are safe retries after auth redirects.
create or replace function public.redeem_member_invite(invite_token text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  actor_id uuid := auth.uid();
  account_email text;
  invite_id uuid;
  invite_redeemed_by uuid;
  invite_redeemed_at timestamptz;
begin
  if actor_id is null then
    raise exception 'Sign in before redeeming an invitation';
  end if;

  if invite_token is null or invite_token !~ '^[0-9a-fA-F]{64}$' then
    raise exception 'Invitation link is invalid';
  end if;

  select lower(trim(email)) into account_email
    from auth.users where id = actor_id;
  if account_email is null then
    raise exception 'Account email is unavailable';
  end if;

  select id, redeemed_by, redeemed_at
    into invite_id, invite_redeemed_by, invite_redeemed_at
    from public.member_invites
   where token_hash = encode(extensions.digest(lower(invite_token), 'sha256'), 'hex')
     and lower(email) = account_email
     and revoked_at is null
   for update;

  if invite_id is null then
    raise exception 'Invitation is invalid, revoked, or does not match this account email';
  end if;

  if invite_redeemed_at is not null then
    if invite_redeemed_by = actor_id then return true; end if;
    raise exception 'Invitation has already been used';
  end if;

  update public.profiles set status = 'approved'
   where id = actor_id and status in ('pending', 'approved');
  if not found then
    raise exception 'This account cannot redeem an invitation';
  end if;

  update public.member_invites
     set redeemed_at = now(), redeemed_by = actor_id
   where id = invite_id;
  return true;
end;
$$;

revoke all on function public.create_member_invite(text) from public, anon;
revoke all on function public.redeem_member_invite(text) from public, anon;
grant execute on function public.create_member_invite(text) to authenticated;
grant execute on function public.redeem_member_invite(text) to authenticated;
-- Create a PRIVATE bucket. Set the project's global file-size limit in Dashboard first.
-- Start with 50 MB so this script works on the Free plan.
-- After upgrading the project and raising the global limit, run upgrade-storage-limit.sql.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cinema-videos', 'cinema-videos', false, 52428800, array['video/mp4'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Approved members upload to own folder" on storage.objects;
create policy "Approved members upload to own folder"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'cinema-videos'
  and split_part(name, '/', 1) = auth.uid()::text
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved'
  )
);

drop policy if exists "Owners and approved viewers read private videos" on storage.objects;
create policy "Owners and approved viewers read private videos"
on storage.objects for select to authenticated
using (
  bucket_id = 'cinema-videos'
  and (
    split_part(name, '/', 1) = auth.uid()::text
    or public.is_admin()
    or exists (
      select 1 from public.videos v
      join public.profiles p on p.id = auth.uid()
      where v.object_path = storage.objects.name
        and v.status = 'approved'
        and p.status = 'approved'
    )
  )
);

drop policy if exists "Owners and admins update video upload objects" on storage.objects;
create policy "Owners and admins update video upload objects"
on storage.objects for update to authenticated
using (
  bucket_id = 'cinema-videos'
  and (split_part(name, '/', 1) = auth.uid()::text or public.is_admin())
)
with check (
  bucket_id = 'cinema-videos'
  and (split_part(name, '/', 1) = auth.uid()::text or public.is_admin())
);

drop policy if exists "Owners and admins delete video objects" on storage.objects;
create policy "Owners and admins delete video objects"
on storage.objects for delete to authenticated
using (
  bucket_id = 'cinema-videos'
  and (split_part(name, '/', 1) = auth.uid()::text or public.is_admin())
);

-- FIRST ADMIN:
-- 1) Register your own account in LUMEN CINEMA.
-- 2) Find your account email in Supabase Authentication > Users.
-- 3) Replace the placeholder below and run this statement ONCE.
-- Never let the public signup form set role=admin.
-- update public.profiles
-- set role='admin', status='approved'
-- where id=(select id from auth.users where email='YOUR_LOGIN_EMAIL');


-- LUMEN FRIENDS + PRIVATE ONE-TO-ONE MESSAGING.
-- Search exposes only approved display names, never email addresses.
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friend_requests_not_self check (requester_id <> addressee_id)
);
create index if not exists friend_requests_addressee_idx on public.friend_requests(addressee_id, created_at desc) where status='pending';
create index if not exists friend_requests_requester_idx on public.friend_requests(requester_id, created_at desc);
create unique index if not exists friend_requests_one_pending_direction on public.friend_requests(requester_id, addressee_id) where status='pending';
create table if not exists public.friendships (
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_low,user_high),
  constraint friendships_ordered check(user_low < user_high)
);
create index if not exists friendships_high_idx on public.friendships(user_high);
create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  sender_name text not null default 'Thành viên',
  content text not null check(char_length(trim(content)) between 1 and 1000),
  created_at timestamptz not null default now(),
  constraint direct_messages_not_self check(sender_id <> recipient_id)
);
create index if not exists direct_messages_pair_created_idx on public.direct_messages(least(sender_id,recipient_id), greatest(sender_id,recipient_id), created_at desc);
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.direct_messages enable row level security;
revoke all on public.friend_requests, public.friendships, public.direct_messages from anon, authenticated;
grant select on public.friend_requests, public.friendships, public.direct_messages to authenticated;
grant insert (sender_id,recipient_id,content) on public.direct_messages to authenticated;
drop policy if exists "Users read their own friend requests" on public.friend_requests;
create policy "Users read their own friend requests" on public.friend_requests for select to authenticated using(requester_id=(select auth.uid()) or addressee_id=(select auth.uid()));
drop policy if exists "Users read their friendships" on public.friendships;
create policy "Users read their friendships" on public.friendships for select to authenticated using(user_low=(select auth.uid()) or user_high=(select auth.uid()));
drop policy if exists "Friends read direct messages" on public.direct_messages;
create policy "Friends read direct messages" on public.direct_messages for select to authenticated using(
 (sender_id=(select auth.uid()) or recipient_id=(select auth.uid()))
 and exists(select 1 from public.friendships f where f.user_low=least(direct_messages.sender_id,direct_messages.recipient_id) and f.user_high=greatest(direct_messages.sender_id,direct_messages.recipient_id))
);
drop policy if exists "Friends send direct messages" on public.direct_messages;
create policy "Friends send direct messages" on public.direct_messages for insert to authenticated with check(
 sender_id=(select auth.uid()) and char_length(trim(content)) between 1 and 1000
 and exists(select 1 from public.profiles p where p.id=sender_id and p.status='approved')
 and exists(select 1 from public.profiles p where p.id=recipient_id and p.status='approved')
 and exists(select 1 from public.friendships f where f.user_low=least(sender_id,recipient_id) and f.user_high=greatest(sender_id,recipient_id))
);
create or replace function public.lumen_search_members(search_text text)
returns table(user_id uuid, display_name text) language plpgsql security definer set search_path='' stable as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='approved') then raise exception 'Approved member access required'; end if;
 if length(trim(coalesce(search_text,'')))<2 then raise exception 'Enter at least 2 characters'; end if;
 return query select p.id,coalesce(nullif(trim(p.display_name),''),'Thành viên') from public.profiles p
 where p.status='approved' and p.id<>actor and p.display_name ilike '%'||trim(search_text)||'%' order by p.display_name limit 20;
end; $$;
create or replace function public.lumen_send_friend_request(target_user uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); req_id uuid;
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='approved') then raise exception 'Approved member access required'; end if;
 if target_user is null or target_user=actor or not exists(select 1 from public.profiles p where p.id=target_user and p.status='approved') then raise exception 'Member not found'; end if;
 if exists(select 1 from public.friendships f where f.user_low=least(actor,target_user) and f.user_high=greatest(actor,target_user)) then raise exception 'You are already friends'; end if;
 if exists(select 1 from public.friend_requests r where r.requester_id=target_user and r.addressee_id=actor and r.status='pending') then raise exception 'This member has already sent you a request. Accept it in Friend requests.'; end if;
 if exists(select 1 from public.friend_requests r where r.requester_id=actor and r.addressee_id=target_user and r.status='pending') then raise exception 'Friend request already sent'; end if;
 if (select count(*) from public.friend_requests r where r.requester_id=actor and r.status='pending')>=20 then raise exception 'You have reached the limit of 20 pending requests'; end if;
 if (select count(*) from public.friend_requests r where r.requester_id=actor and r.created_at>now()-interval '24 hours')>=30 then raise exception 'Daily friend request limit reached'; end if;
 insert into public.friend_requests(requester_id,addressee_id) values(actor,target_user) returning id into req_id; return req_id;
end; $$;
create or replace function public.lumen_respond_friend_request(request_id uuid, decision text)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); req public.friend_requests%rowtype;
begin
 if actor is null or decision not in ('accepted','rejected') then raise exception 'Invalid request'; end if;
 select * into req from public.friend_requests where id=request_id and addressee_id=actor and status='pending' for update;
 if not found then raise exception 'Friend request is no longer available'; end if;
 if not exists(select 1 from public.profiles p where p.id=actor and p.status='approved') or not exists(select 1 from public.profiles p where p.id=req.requester_id and p.status='approved') then raise exception 'Both members must be approved'; end if;
 update public.friend_requests set status=decision,responded_at=now() where id=request_id;
 if decision='accepted' then insert into public.friendships(user_low,user_high) values(least(actor,req.requester_id),greatest(actor,req.requester_id)) on conflict do nothing; end if;
 return true;
end; $$;
create or replace function public.lumen_remove_friend(target_user uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or target_user is null or target_user=actor then raise exception 'Invalid member'; end if;
 delete from public.friendships where user_low=least(actor,target_user) and user_high=greatest(actor,target_user);
 if not found then raise exception 'Friendship not found'; end if; return true;
end; $$;
create or replace function public.lumen_friend_overview()
returns table(member_id uuid, display_name text, relation text, request_id uuid, created_at timestamptz)
language plpgsql security definer set search_path='' stable as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.status='approved') then raise exception 'Approved member access required'; end if;
 return query
 select p.id,coalesce(nullif(trim(p.display_name),''),'Thành viên'),'friend'::text,null::uuid,f.created_at from public.friendships f
 join public.profiles p on p.id=case when f.user_low=actor then f.user_high else f.user_low end where actor in(f.user_low,f.user_high)
 union all
 select p.id,coalesce(nullif(trim(p.display_name),''),'Thành viên'),'incoming'::text,r.id,r.created_at from public.friend_requests r join public.profiles p on p.id=r.requester_id where r.addressee_id=actor and r.status='pending'
 union all
 select p.id,coalesce(nullif(trim(p.display_name),''),'Thành viên'),'outgoing'::text,r.id,r.created_at from public.friend_requests r join public.profiles p on p.id=r.addressee_id where r.requester_id=actor and r.status='pending'
 order by 5 desc;
end; $$;
create or replace function public.lumen_set_dm_sender()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); nm text;
begin
 if actor is null or new.sender_id<>actor then raise exception 'Invalid sender'; end if;
 if not exists(select 1 from public.friendships f where f.user_low=least(new.sender_id,new.recipient_id) and f.user_high=greatest(new.sender_id,new.recipient_id)) then raise exception 'You can message friends only'; end if;
 select coalesce(nullif(trim(p.display_name),''),'Thành viên') into nm from public.profiles p where p.id=actor and p.status='approved';
 if nm is null then raise exception 'Approved member access required'; end if;
 if (select count(*) from public.direct_messages m where m.sender_id=actor and m.created_at>now()-interval '1 minute')>=10 then raise exception 'Message limit reached. Please wait a moment.'; end if;
 new.sender_name:=nm; return new;
end; $$;
drop trigger if exists lumen_set_dm_sender_before_insert on public.direct_messages;
create trigger lumen_set_dm_sender_before_insert before insert on public.direct_messages for each row execute function public.lumen_set_dm_sender();
create or replace function public.lumen_limit_group_chat()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select count(*) from public.chat_messages m where m.user_id=new.user_id and m.created_at>now()-interval '1 minute')>=10 then raise exception 'Bạn gửi quá nhanh. Hãy chờ một chút rồi thử lại.'; end if;
 return new;
end; $$;
drop trigger if exists lumen_limit_group_chat_before_insert on public.chat_messages;
create trigger lumen_limit_group_chat_before_insert before insert on public.chat_messages for each row execute function public.lumen_limit_group_chat();
revoke all on function public.lumen_search_members(text),public.lumen_send_friend_request(uuid),public.lumen_respond_friend_request(uuid,text),public.lumen_remove_friend(uuid),public.lumen_friend_overview() from public,anon;
revoke all on function public.lumen_set_dm_sender(),public.lumen_limit_group_chat() from public,anon,authenticated;
grant execute on function public.lumen_search_members(text),public.lumen_send_friend_request(uuid),public.lumen_respond_friend_request(uuid,text),public.lumen_remove_friend(uuid),public.lumen_friend_overview() to authenticated;
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='friend_requests') then alter publication supabase_realtime add table public.friend_requests; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='friendships') then alter publication supabase_realtime add table public.friendships; end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='direct_messages') then alter publication supabase_realtime add table public.direct_messages; end if;
end $$;


-- LUMEN CINEMA performance hardening (migration: lumen_cinema_performance_indexes_chat_rls)
create index if not exists chat_messages_user_id_idx on public.chat_messages(user_id);
create index if not exists direct_messages_sender_id_idx on public.direct_messages(sender_id);
create index if not exists direct_messages_recipient_id_idx on public.direct_messages(recipient_id);
create index if not exists member_invites_created_by_idx on public.member_invites(created_by);
create index if not exists member_invites_redeemed_by_idx on public.member_invites(redeemed_by);
create index if not exists videos_reviewer_id_idx on public.videos(reviewer_id);

drop policy if exists "Approved members can read chat" on public.chat_messages;
create policy "Approved members can read chat"
on public.chat_messages for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'approved'
  )
);

drop policy if exists "Approved members can send chat" on public.chat_messages;
create policy "Approved members can send chat"
on public.chat_messages for insert to authenticated
with check (
  user_id = (select auth.uid())
  and char_length(trim(content)) between 1 and 1000
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.status = 'approved'
  )
);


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


-- Strict single-use invitation redemption: every second attempt is rejected.
create or replace function public.redeem_member_invite(invite_token text)
returns boolean language plpgsql security definer set search_path = public, auth, extensions as $$
declare actor_id uuid := auth.uid(); invite_id uuid; invite_redeemed_at timestamptz;
begin
  if actor_id is null then raise exception 'Sign in before redeeming an invitation'; end if;
  if invite_token is null or invite_token !~ '^[0-9a-fA-F]{64}$' then raise exception 'Invitation link is invalid'; end if;
  select id, redeemed_at into invite_id, invite_redeemed_at from public.member_invites
   where token_hash = encode(extensions.digest(lower(invite_token), 'sha256'), 'hex') and revoked_at is null for update;
  if invite_id is null then raise exception 'Invitation is invalid or revoked'; end if;
  if invite_redeemed_at is not null then raise exception 'Invitation has already been used'; end if;
  update public.profiles set status = 'approved' where id = actor_id and status = 'pending';
  if not found then raise exception 'Only a pending member account can redeem an invitation'; end if;
  update public.member_invites set redeemed_at = now(), redeemed_by = actor_id where id = invite_id;
  return true;
end; $$;
revoke all on function public.redeem_member_invite(text) from public, anon;
grant execute on function public.redeem_member_invite(text) to authenticated;
