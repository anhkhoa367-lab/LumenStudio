-- LUMEN CINEMA performance hardening: cover foreign keys and cache auth identity in chat RLS.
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
