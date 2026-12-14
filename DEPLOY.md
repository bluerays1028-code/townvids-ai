# Deploy TownVids AI to a public URL

## Live app

| Item | Value |
| --- | --- |
| URL | https://townvids-ai-production.up.railway.app |
| Health | https://townvids-ai-production.up.railway.app/api/health |
| Code | https://github.com/bluerays1028-code/townvids-ai |
| Host | Railway, project `townvids-ai`, service `townvids-ai` |
| Disk | Volume `townvids-ai-volume` at `/data` (500 MB) |

Railway does not deploy on a Git push here. To send a new version:

```bash
npx @railway/cli up -y --service townvids-ai
```

Set `RAILWAY_API_TOKEN` in your shell first. Do not put the token in a file.

## Read this first: Vercel and Netlify do not work for this app

Vercel and Netlify run short-lived functions. They do not give this app what it needs:

| What the app needs | Vercel / Netlify |
| --- | --- |
| A disk that keeps the SQLite database and video files | No permanent disk. Files are lost. |
| A background worker that runs all the time | No long-running process. AFK stops. |
| Python `edge-tts` for voices | Not installed. Voices fail. |
| ffmpeg renders that can take 1 to 5 minutes | Function time limit can stop the render. |

The app must run in a normal container with a disk. Use **Railway** or **Render**.
Both run the included `Dockerfile` and keep the data on a mounted disk.

The container starts two processes:
- the Next.js web server
- the render and AFK worker

They share one database and one storage folder.

## What is in the repository

| File | Purpose |
| --- | --- |
| `Dockerfile` | Builds the web app, the worker, ffmpeg and edge-tts. |
| `docker-entrypoint.sh` | Starts the database, the web server and the worker. |
| `railway.json` | Railway build and health check settings. |
| `render.yaml` | Render blueprint with a 5 GB disk. |
| `app/api/health/route.ts` | Health check. It tests the database and the storage folder. |
| `.dockerignore` | Keeps local data out of the image. |

## Environment variables

| Name | Value |
| --- | --- |
| `DATABASE_URL` | `file:/data/townvids.db` |
| `STORAGE_DIR` | `/data/storage` |
| `APP_SECRET` | A long random string. Run `openssl rand -base64 32`. |
| `SECRET_KEY` | Optional key for stored OAuth tokens and API keys. Keep it the same. Falls back to `APP_SECRET`. If you change it, connected accounts must reconnect. |
| `SITE_URL` | Your public URL, e.g. `https://townvids.up.railway.app` |
| `OWNER_EMAIL` | `bluerays1028@gmail.com` |
| `NODE_ENV` | `production` |

Optional keys (add later in the owner dashboard, not here): YouTube, TikTok, Instagram, Stripe, OpenAI, fal.ai.

## Social apps: redirect URIs and variable names

Use these exact callback URLs on the live site. The app builds them from `SITE_URL` (or `APP_URL`/`BASE_URL`), so a proxy host cannot change them. You can also pin one platform with `TIKTOK_REDIRECT_URI`, `YOUTUBE_REDIRECT_URI` or `INSTAGRAM_REDIRECT_URI`.

| Platform | Redirect URI |
| --- | --- |
| YouTube Shorts | `https://townvids-ai-production.up.railway.app/api/social/youtube/callback` |
| TikTok | `https://townvids-ai-production.up.railway.app/api/social/tiktok/callback` |
| Instagram Reels | `https://townvids-ai-production.up.railway.app/api/social/instagram/callback` |

Client ID and Client Secret can go in the **Owner dashboard → API keys → Social integrations** (encrypted in the database), or in Railway variables with these names:

| Platform | Client ID | Client Secret |
| --- | --- | --- |
| YouTube | `YOUTUBE_CLIENT_ID` | `YOUTUBE_CLIENT_SECRET` |
| TikTok | `TIKTOK_CLIENT_KEY` | `TIKTOK_CLIENT_SECRET` |
| Instagram | `INSTAGRAM_CLIENT_ID` | `INSTAGRAM_CLIENT_SECRET` |

## Option 1: Railway (recommended)

### Step 1: Put the code on GitHub

Make a new empty repository on GitHub. Then run these commands in the project folder:

```bash
git add .
git commit -m "Prepare production deploy"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/townvids-ai.git
git push -u origin main
```

### Step 2: Create the project

1. Open [railway.app](https://railway.app) and sign in with GitHub.
2. Click **New Project** → **Deploy from GitHub repo**.
3. Pick the `townvids-ai` repository.
4. Railway finds `Dockerfile` and starts the build.

### Step 3: Add the disk

1. Open the service → **Settings** → **Volumes**.
2. Click **Add Volume**.
3. Mount path: `/data`.
4. Size: 5 GB is enough to start.

### Step 4: Add the variables

1. Open the service → **Variables**.
2. Add the variables from the table above.
3. Use a real `APP_SECRET`. Do not reuse the example.

### Step 5: Make the public URL

1. Open **Settings** → **Networking**.
2. Click **Generate Domain**.
3. Copy the URL, for example `https://townvids-production.up.railway.app`.
4. Set `SITE_URL` to that exact URL. No rebuild is needed.

### Step 6: Set the owner password

1. Open `https://YOUR-URL/owner-setup`.
2. Find the setup token in the deploy logs. Look for `=== OWNER SETUP TOKEN ===`.
3. Enter the token and your new password.

### Railway CLI option

```bash
npm install -g @railway/cli
railway login
railway init
railway up
railway domain
```

Add the volume and the variables in the Railway dashboard. The CLI cannot add a disk.

## Option 2: Render

1. Push the code to GitHub, as in Step 1 above.
2. Open [render.com](https://render.com) → **New** → **Blueprint**.
3. Pick the repository. Render reads `render.yaml`.
4. Choose the **Starter** plan. A disk needs a paid plan.
5. When Render asks for `SITE_URL`, enter a placeholder, then change it to the real URL after the first deploy.
6. Deploy. The disk is mounted at `/data`.
7. Open `https://YOUR-URL/owner-setup` and use the token from the logs.

Cost: Render Starter is about 7 US dollars per month, plus the disk. Railway is about 5 US dollars per month.

## After the deploy

1. Open `https://YOUR-URL/api/health`. It must return `{"ok":true}`.
2. Log in as the owner.
3. Generate one short video. This tests voices, ffmpeg, the disk and the worker.
4. Close the browser. Start an AFK session. Come back later and check that a new video finished.

## Important notes

- **Data lives on the disk.** Do not delete the volume. Back it up before you change plans.
- **One container.** Do not scale the service to more than one copy. Each copy needs its own database.
- **The first deploy starts empty.** The old local database and videos are not uploaded. To move them, copy `prisma/dev.db` and the `storage/` folder to the disk. Ask me and I will write the exact commands for your host.
- **No email provider is connected.** Verify and reset links are shown in the app.
- **Social publishing and billing stay off** until you add their keys in the owner dashboard.
