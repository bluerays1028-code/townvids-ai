# TownVids AI — setup and operations

An AI town-video platform: real MP4 renders with story, blocky 3D town scenes,
neural voices, music, sound effects and burned-in subtitles. Users get accounts,
a video library, a cloud AFK generator, social publishing and an owner dashboard.

## 1. What runs

Two processes:

```bash
npm install          # once
npm run setup        # create the database, plans and the owner account
npm run dev          # web app on http://localhost:3000   (or: npm run build && npm start)
npm run worker       # render queue + AFK scheduler + scheduled uploads
```

The web app writes a queue row and the worker renders it. If no worker has sent a
heartbeat for 60 seconds, the web process renders in-process instead, so a
single-process install still finishes videos. The worker also restarts jobs that
were interrupted.

## 2. Owner account (first run)

`npm run setup` creates the owner user for `OWNER_EMAIL` (default
`bluerays1028@gmail.com`) with **no password** and a one-time token. The token is
printed and saved to `OWNER_SETUP_TOKEN.txt`.

1. Open `/owner-setup`.
2. Paste the token.
3. Choose a password of at least 10 characters.

The token stops working after that. No password is stored in the source code.
You can regenerate a token only from the database (`setupToken` on the owner row).

## 3. Video engine

Default engine is the built-in town renderer. It is real rendering, not a
placeholder:

- story and scene beats from the built-in town writer (or your LLM key)
- blocky town art drawn per scene, 720×1280 / 1280×720 / 900×900
- neural voices per character (edge-tts), different voice for each character type
- procedural music bed and transition whoosh
- camera push, pan and zoom
- subtitles drawn with the built-in blocky pixel font and burned into the file
- H.264 + AAC MP4 with faststart, plus an SRT file and a thumbnail

Typical time: 40–90 seconds for a 30 second video.

### Optional real AI models

Owner dashboard → **API keys**:

| Setting | What it does |
| --- | --- |
| `gen.falKey` | fal.ai key. Enables real AI video models for scene clips. |
| `gen.falModel` | Model id, default `fal-ai/kling-video/v1.6/standard/text-to-video`. |
| `gen.openaiKey` | Any OpenAI-compatible chat key. Writes the story and dialogue. |
| `gen.openaiBaseUrl` / `gen.openaiModel` | Base URL and model name for that key. |

When a fal.ai key is set, the render engine asks the model for every scene, then
adds voices, music and subtitles to the returned clips. If the model call fails,
the job falls back to the built-in renderer and the reason is written to the log.

Keys are encrypted at rest (AES-256-GCM, key derived from `APP_SECRET`). They are
never sent to the browser.

## 4. Social publishing

Owner dashboard → **Social integrations** (or `.env`). Each platform needs its
own app; these are the exact fields:

| Platform | Fields | What to create |
| --- | --- | --- |
| YouTube | `social.youtubeClientId`, `social.youtubeClientSecret` | Google Cloud project, YouTube Data API v3, OAuth consent screen with the upload scope |
| TikTok | `social.tiktokClientKey`, `social.tiktokClientSecret` | TikTok developer app with the Content Posting API |
| Instagram | `social.instagramClientId`, `social.instagramClientSecret` | Meta app, Instagram Business account linked to a Page, content publishing permission |

Redirect URI to register:

```
https://YOUR-DOMAIN/api/social/youtube/callback
https://YOUR-DOMAIN/api/social/tiktok/callback
https://YOUR-DOMAIN/api/social/instagram/callback
```

Then set `SITE_URL=https://YOUR-DOMAIN` — Instagram needs a public HTTPS video URL.
OAuth uses the request origin, so no rebuild is needed.

The app never pretends an account is connected: if credentials are missing the
Connect button shows the missing fields instead. Uploads use the official APIs
(YouTube resumable upload, TikTok direct post, Instagram Reels container).

## 5. Payments

Owner dashboard → **Billing**: `billing.stripeKey` (`sk_live_...` or test key).
Checkout uses Stripe Checkout subscriptions; the plan is applied after the
success page confirms the session. Without a key, paid buttons stay visible but
explain that payments are off, and the owner can set plans per user by hand.

## 6. Live website editing

Every text, colour, logo, feature switch, limit, price and page section flag is a
row in the `Setting` table, editable in Owner → **Site content**. Changes are
used by the next request; no rebuild, no redeploy. Plans live in their own table
and are editable in Owner → **Plans**.

## 7. Deploying to a real domain

The app needs a Node host with a persistent disk, because videos, thumbnails and
the SQLite database are files. Vercel and Netlify do not work: they have no
permanent disk, no long-running worker and no Python `edge-tts`.

Use the included `Dockerfile` on Railway or Render. It starts the web server and
the worker together. Full steps are in [DEPLOY.md](DEPLOY.md).

1. Push the repository to GitHub.
2. Create a Railway or Render project from the repository. The host builds the
   `Dockerfile`.
3. Mount a 5 GB volume at `/data`.
4. Set `DATABASE_URL=file:/data/townvids.db`, `STORAGE_DIR=/data/storage`,
   `APP_SECRET` (long random string), `SITE_URL` (the https URL) and
   `OWNER_EMAIL`.
5. Open `/owner-setup` and use the token from the deploy logs to set the owner
   password.
6. Add a custom domain in the host panel and turn on HTTPS.
7. Keep one container only. The web server and the worker share the disk.

For a bigger platform, move `DATABASE_URL` to Postgres (change `provider` in
`prisma/schema.prisma`) and put `storage/` on S3-compatible storage.

The current preview URL is a development preview, not a production domain.

## 8. Limits and cost control

- Each plan has a daily limit, a monthly limit and a maximum duration.
- Owners can override limits per user in Owner → Users.
- The AFK generator has a per-campaign daily cap and a maximum number of videos.
- `gen.costPerVideoCents` records an internal cost per video, shown in the
  dashboard total.
- Rate limits protect sign-up, login, generation and page-view tracking.

## 9. Email

No mail provider is configured. Sign-up, verify and password-reset links are
returned directly in the API response so the flow still works. Add an email
service in `app/api/auth/[action]/route.ts` when you are ready.

## 10. Checks

```bash
npx tsc --noEmit     # types
npm run build        # production build
npx tsx scripts/test-render.ts   # render one video without the UI
```
