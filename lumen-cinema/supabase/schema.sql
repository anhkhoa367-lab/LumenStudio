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

-- Private invitations: token hashes only; no expiry, one redemption, fixed email.
create table if not exists public.member_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users(id) on delete set null,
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
   for update;

  if invite_id is null then
    raise exception 'Invitation is invalid or does not match this account email';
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
-- where id=(select id from auth.users where email='YOUR_LOGIN_EMAIL'); then
    raise exception 'A valid email address is required';
  end if;

  raw_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.member_invites (email, token_hash, created_by)
  values (
    normalized_email,
    encode(extensions.digest(raw_token, 'sha256'), 'hex'),
    actor_id
  );

  return raw_token;
end;
$;

-- Public pre-check is safe because the token has 256 bits of random entropy.
create or replace function public.check_member_invite(
  invite_token text,
  target_email text
)
returns boolean
language sql
stable
security definer
set search_path = public, auth, extensions
as $
  select
    invite_token is not null
    and invite_token ~ '^[0-9a-fA-F]{64}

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
    and target_email is not null
    and exists (
      select 1
        from public.member_invites i
       where i.token_hash = encode(extensions.digest(lower(invite_token), 'sha256'), 'hex')
         and lower(i.email) = lower(trim(target_email))
         and i.redeemed_at is null
    );
$;

-- The account email must match the invitation. A token can activate exactly one account.
-- Repeated calls by the same authenticated user are treated as safe retries after redirects.
create or replace function public.redeem_member_invite(invite_token text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, extensions
as $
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

  if invite_token is null or invite_token !~ '^[0-9a-fA-F]{64}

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
-- where id=(select id from auth.users where email='YOUR_LOGIN_EMAIL'); then
    raise exception 'Invitation link is invalid';
  end if;

  select lower(trim(email))
    into account_email
    from auth.users
   where id = actor_id;

  if account_email is null then
    raise exception 'Account email is unavailable';
  end if;

  select id, redeemed_by, redeemed_at
    into invite_id, invite_redeemed_by, invite_redeemed_at
    from public.member_invites
   where token_hash = encode(extensions.digest(lower(invite_token), 'sha256'), 'hex')
     and lower(email) = account_email
   for update;

  if invite_id is null then
    raise exception 'Invitation is invalid or does not match this account email';
  end if;

  if invite_redeemed_at is not null then
    if invite_redeemed_by = actor_id then
      return true;
    end if;
    raise exception 'Invitation has already been used';
  end if;

  update public.profiles
     set status = 'approved'
   where id = actor_id
     and status in ('pending', 'approved');

  if not found then
    raise exception 'This account cannot redeem an invitation';
  end if;

  update public.member_invites
     set redeemed_at = now(),
         redeemed_by = actor_id
   where id = invite_id;

  return true;
end;
$;

revoke all on function public.create_member_invite(text) from public, anon;
revoke all on function public.check_member_invite(text, text) from public;
revoke all on function public.redeem_member_invite(text) from public, anon;
grant execute on function public.create_member_invite(text) to authenticated;
grant execute on function public.check_member_invite(text, text) to anon, authenticated;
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