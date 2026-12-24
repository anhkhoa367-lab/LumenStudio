# LUMEN CINEMA

A private, member-moderated MP4 community. This folder is independent of the existing LumenStudio root website.

## Current app features

- Registration is open, but new accounts start as **Pending**.
- Only Admin-approved accounts can view published videos or upload videos.
- Member uploads are private and start as **Pending** until Admin review.
- Admin can approve/reject members and videos and control the download button per video.
- Private Storage bucket with signed playback URLs.
- Resumable TUS uploads with progress and retry support.
- MP4 files up to **50 GB** are allowed by the app when the storage project and bucket are configured for that size.

## Important: large videos are not stored on GitHub

GitHub is only for website source code. MP4 files are uploaded from the browser directly to Supabase Storage using resumable TUS transfers. GitHub blocks ordinary Git files above 100 MiB, so do not commit videos to this repository.

Supabase plan limits change. Current published documentation says:
- Free projects: global file-size limit up to 50 MB.
- Pro and above: global limit configurable up to 500 GB.
- The current upload restrictions documentation lists resumable/S3 uploads up to 50 GB.

The app therefore uses 50 GiB as its initial maximum. The storage plan, global file-size limit, bucket limit, bandwidth and storage quota must all permit the video. Uploads require an Internet connection. Users who watch from another location also need Internet access.

References:
- https://supabase.com/docs/guides/storage/uploads/resumable-uploads
- https://supabase.com/docs/guides/storage/uploads/file-limits
- https://supabase.com/kb/troubleshooting/upload-file-size-restrictions-Y4wQLT
- https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github

## Authentication methods

The first screen is a dedicated sign-in / registration page. It supports:

1. **Email + password** (recommended default): works with Supabase Auth's email provider. New accounts are created as Pending by the database trigger and cannot view the video library until Admin approval.
2. **Google sign-in**: implemented with Supabase OAuth. It will work only after the Google provider is configured in your Supabase project.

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

### 2. Configure the Storage global limit

In Supabase Dashboard:
1. Open **Storage** settings.
2. Set **Global file size limit** to a value that allows your planned uploads (for example 50 GB).
3. Confirm the project plan permits that value.

### 3. Create database tables and bucket

Open **SQL Editor** and run all of `supabase/schema.sql`.

This creates:
- `profiles` and `videos` tables
- Row Level Security policies
- Admin-only moderation functions
- A private `cinema-videos` bucket with MP4 restriction and a 50 GB bucket limit

If the bucket statement fails because the global limit is lower, finish step 2 first and rerun the bucket statement.

### 4. Configure the public browser client

Open **Project Settings → API** (or the project's API Keys panel) and copy:
- Project URL
- Publishable key (or legacy anon key)

Edit `config.js`:
- Replace `YOUR_PROJECT_REF` in the URL and storage endpoint.
- Replace `YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY` with the publishable/anon key.

Never use the `service_role` key in `config.js`, HTML, JavaScript, GitHub Pages, or any public client code.

### 5. Create your Admin account

1. Open the website and register your own account.
2. In Supabase **Authentication → Users**, find your account.
3. In SQL Editor, run the one-time statement at the bottom of `supabase/schema.sql`, replacing `YOUR_LOGIN_EMAIL` with the email used for your account.
4. Sign out and sign back in. Your account is now Admin.

Do not give Admin privileges through the public registration form.

### 6. Configure Auth URLs

In Supabase **Authentication → URL Configuration**, add your deployed site URL to the allowed Site URL / Redirect URLs. For this subfolder on the current GitHub Pages project, the expected URL is:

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
- No email invitation flow, analytics, transcoding, subtitles, playlists or CDN domain setup yet.
- GitHub Pages hosts the frontend only. Supabase provides authentication, database and video storage.