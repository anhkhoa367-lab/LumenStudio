# LUMEN CINEMA

A private, member-moderated MP4 community. This folder is independent of the existing LumenStudio root website.

## Current app features

- Registration is open, but new accounts start as **Pending**.
- Only Admin-approved accounts can view published videos or upload videos.
- Member uploads are private and start as **Pending** until Admin review.
- Admin can approve/reject members and videos, control the download button per video, and issue private one-time invitations bound to a specific email.
- Invite links do not expire, but each link can activate only one account and only when the account email matches the invited email. The token is stored as a hash in the database.
- Private Storage bucket with signed playback URLs.
- Resumable TUS uploads with progress and retry support.
- The current app upload cap is **50 MB per file**, aligned with the Supabase Free project's global Storage limit; the private bucket itself is configured at 50 MiB.

## Important: large videos are not stored on GitHub

GitHub is only for website source code. MP4 files are uploaded from the browser directly to Supabase Storage using resumable TUS transfers. GitHub blocks ordinary Git files above 100 MiB, so do not commit videos to this repository.

Supabase plan limits change. Current published documentation says:
- Free projects: global file-size limit up to 50 MB.
- Pro and above: global limit configurable up to 500 GB.
- The current upload restrictions documentation lists resumable/S3 uploads up to 50 GB.

The current app cap is 50 MB per file. The live bucket created by `schema.sql` is set to 50 MiB, while the Free project's global Storage limit is 50 MB; the lower global limit is the effective restriction. Larger files require a plan and project configuration that support them. Uploads and playback require an Internet connection.

References:
- https://supabase.com/docs/guides/storage/uploads/resumable-uploads
- https://supabase.com/docs/guides/storage/uploads/file-limits
- https://supabase.com/kb/troubleshooting/upload-file-size-restrictions-Y4wQLT
- https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github

## Authentication methods

The first screen is a dedicated sign-in / registration page. It supports:

1. **Email + password**: the registration form asks for a display name, email, password, and password confirmation. Passwords must match and contain at least 8 characters. Supabase email confirmation should remain enabled for public registration; a new user must confirm the email link before the first password login. The database trigger creates the profile as Pending, so Admin approval is still required before viewing or uploading videos.
2. **Email OTP**: prepared in code but disabled by default (emailOtpEnabled: false). Do not enable until email delivery is configured and tested.
3. **Google sign-in**: implemented but disabled by default (googleEnabled: false) until a project owner/guardian configures the provider.

### Private invite-only video access

- People who register without an invitation remain **Pending** and cannot view the video library or upload videos.
- Admin creates a link from **Admin Dashboard → Mời thành viên bằng liên kết riêng**, entering the exact email address for the intended recipient.
- Each link is a long random token, is tied to one email, does not expire, and can be redeemed by one account only. The database stores the token hash, not the raw token.
- Creating a replacement link for the same email automatically revokes any earlier unused link.
- The recipient opens the invite link, registers with that same email and a password, confirms the email once through Supabase, and signs in with email + password. The app redeems the invitation after the authenticated session returns.
- Do not publish invite links. Send each one privately to its intended recipient. A link is not a video URL; video access is also guarded by database RLS and a private Storage bucket.

### Configure Google sign-in (optional)

1. In Google Cloud, create an OAuth client ID with application type **Web application**.
2. Add the website origin (for example `https://anhkhoa367-lab.github.io`) to **Authorized JavaScript origins**.
3. In Supabase Dashboard, open **Authentication → Providers → Google** and enable Google. Paste the Google OAuth Client ID and Client Secret.
4. Copy the callback URL shown on that Supabase provider settings page (usually `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`) into Google's **Authorized redirect URIs**.
5. In Supabase **Authentication → URL Configuration**, allow the actual app URL as a redirect URL:
   `https://anhkhoa367-lab.github.io/LumenStudio/lumen-cinema/`
6. Save the provider settings and test Google sign-in.

Do not paste a Google Client Secret into the website source code. It belongs only in the Supabase provider settings. Never expose a Supabase `service_role` key.

## Setup

### 1. Create a Supabase project

Create a project in the Supabase dashboard. Keep the database password private. For video files over 1 GB, a Free project is not sufficient: upgrade to a plan and configure limits that support the desired file size.

### 2. Current Storage limit

The current project is on the Free plan. The app enforces a **50 MB** limit, matching the Free project's global Storage limit. The bucket-level limit is 50 MiB, which is slightly higher and does not override the lower global limit. Do not run the large-upload upgrade SQL on the Free plan.

When the project owner later has a plan that permits files over 1 GB, first raise **Storage → Global file size limit** in the Supabase Dashboard, then run `supabase/upgrade-storage-limit.sql` to raise this bucket's own limit. The TUS upload implementation supports resumable uploads; the project plan and Supabase's currently published protocol limit still apply.

### 3. Database setup already applied

`supabase/schema.sql` has been applied to the connected project. It created:
- `profiles` and `videos` tables
- Row Level Security policies
- Admin-only moderation functions
- A private `cinema-videos` bucket restricted to MP4 and currently limited to 50 MiB per file.

### 4. Configure the public browser client

Open **Project Settings → API** (or the project's API Keys panel) and copy:
- Project URL
- Publishable key (or legacy anon key)

`config.js` is already populated with this project's URL and its public publishable key. That key is meant for browser use; never replace it with a service-role/secret key.

Never use the `service_role` key in `config.js`, HTML, JavaScript, GitHub Pages, or any public client code.

### 5. Create your Admin account

1. Open the website and register your own account.
2. In Supabase **Authentication → Users**, find your account.
3. In SQL Editor, run the one-time statement at the bottom of `supabase/schema.sql`, replacing `YOUR_LOGIN_EMAIL` with the email used for your account.
4. Sign out and sign back in. Your account is now Admin.

Do not give Admin privileges through the public registration form.

### 6. Configure Auth URLs

In Supabase **Authentication → URL Configuration**, set the **Site URL** and add the same address under **Redirect URLs**. For this app's GitHub Pages subfolder, use:

`https://anhkhoa367-lab.github.io/LumenStudio/lumen-cinema/`

If the GitHub Pages repository uses a different custom domain or base URL, use the actual URL shown in the Pages settings.

### 7. Open the site

After GitHub Pages deploys the repository, open:

`https://anhkhoa367-lab.github.io/LumenStudio/lumen-cinema/`

## Large upload behavior

- TUS resumable protocol, 6 MiB chunks.
- Progress percentage and transferred bytes.
- Automatic retry delays for transient network errors.
- TUS previous-upload discovery lets the user select the same file again to resume when the browser still has the saved upload fingerprint.
- A TUS upload URL is temporary; if it expires, a new upload session may be needed.
- The site stores video files in a private bucket. Only authorized users can request signed playback URLs.

The browser can still access video bytes while playing them. Hiding the download button is a UI permission, not DRM and not a guarantee against screen recording or copying. Only upload and share videos you own or are licensed to distribute.

## Current MVP limitations

- No custom thumbnails yet; the player and cards use generated visual placeholders.
- Admin moderation and account approval work only after Supabase is configured and the first Admin is bootstrapped.
- No analytics, transcoding, subtitles, playlists or CDN domain setup yet.
- GitHub Pages hosts the frontend only. Supabase provides authentication, database and video storage.

## Community chat

LUMEN CINEMA includes one shared real-time chat room. Only signed-in members with an approved profile can read or send messages. Pending, rejected, banned, and anonymous users cannot access chat. Messages are limited to 1,000 characters; sender names are assigned by a database trigger rather than trusted from the browser. Realtime updates use Supabase Realtime Postgres Changes.

## LUMEN CHAT: community + friends

- Approved members can search other approved members by display name. Search never returns email addresses.
- Friend requests must be accepted before a private conversation can start.
- Members can accept or reject incoming requests, and remove an existing friend.
- One-to-one private text messages are delivered in real time through Supabase Realtime.
- Both the shared room and private messages are limited to 1,000 characters per message.
- Server-side limits: up to 10 messages per member per minute in each chat channel; up to 20 pending friend requests and 30 outgoing requests per 24 hours.
- Private messages are readable only by the two participants while they remain friends. Removing a friendship disables access to that conversation.
- Only approved members can search, send requests, or chat. The database assigns sender names and checks friendship status; client-side checks are not the security boundary.
- Current intentionally limited MVP: text-only. No image/file sharing, voice/video calls, group DMs, message editing, reactions, or read receipts yet.
