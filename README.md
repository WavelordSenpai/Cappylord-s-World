# CAPPYLORD V1

CAPPYLORD is a solitary red-brown capybara living **alone** in **Waveland, Tunapuna, Trinidad**.
No cats. No pets. No companions. No second AI. Solitude is the experiment.

## Repo Layout

**`main` branch (code only — Render & Netlify deploy from here):**
- `server/package.json` — Express only, Node 20+, built-in `fetch`
- `server/server.js` — HTTP API, strict CORS, password auth, rate limiting, startup retry
- `server/brain.js` — 60s tick loop, sleep/dream cycle, wants engine, diary RAM buffer
- `server/needs.js` — single `CONFIG` object + deterministic needs & Trinidad time math
- `server/gemini.js` — direct REST `generateContent` (`gemini-3.5-flash-lite`), schema & SVG sanitizer
- `server/fallback.js` — zero-LLM fallback rules (never emails, `say = "..."`)
- `server/memory.js` — atomic GitHub `memory` branch read/write
- `server/mail.js` — Resend HTTPS API (locked to `VIRESH_EMAIL`)
- `web/index.html` — single-file Three.js r128 mobile panel
- `netlify.toml` — publishes `web`
- `README.md` — this phone-only setup guide

**`memory` branch (auto-created from `main` on first boot — NEVER triggers Render redeploys):**
- `cappy.json`
- `diary/YYYY-MM-DD.jsonl`
- `summary.txt`
- `creations/*.svg` and `creations/*.txt`

---

## Phone-Only Setup Steps

1. **GitHub**
   - Create a **private** repo named `cappy-lord`.
   - Upload every file in this repo to the `main` branch (keep folder paths: `server/...`, `web/index.html`, `netlify.toml`, `README.md`).

2. **GitHub Fine-Grained Token**
   - GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access: **Only select repositories** → `cappy-lord`.
   - Permissions → Repository permissions → **Contents**: **Read and write**.
   - Copy the token (`github_pat_...`).

3. **Google AI Studio**
   - Create a `GEMINI_API_KEY` at `aistudio.google.com`.
   - Default model is `gemini-3.5-flash-lite` (do **not** use `gemini-2.0-flash`, shut down June 1, 2026).

4. **Resend (Email)**
   - Sign up at `resend.com` using the same email you put in `VIRESH_EMAIL`.
   - Create an API key (`re_...`). Free Render blocks SMTP, so this server uses Resend's HTTPS API (`onboarding@resend.dev` → `VIRESH_EMAIL`).

5. **Render (Backend Web Service)**
   - Connect your `cappy-lord` repo.
   - **Branch**: `main`
   - **Root Directory**: `server`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - Add these **Environment Variables** in Render:
     - `GEMINI_API_KEY` = *(paste your Google AI Studio key)*
     - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
     - `GITHUB_TOKEN` = *(paste your fine-grained GitHub token)*
     - `GITHUB_REPO` = `your-github-username/cappy-lord`
     - `MEMORY_BRANCH` = `memory`
     - `APP_PASSWORD` = *(make up a strong password)*
     - `RESEND_API_KEY` = *(paste your Resend key)*
     - `VIRESH_EMAIL` = *(your email address)*
     - `ALLOWED_ORIGIN` = *(fill in after Step 6, e.g. `https://cappy-lord.netlify.app`)*
     - `FAKE_BRAIN` = `1` for Day 1 testing, then change to `0` on Day 2
   - Paid Starter (~$7/mo) recommended so he runs 24/7 cleanly. If free tier, point a free uptime monitor (e.g. UptimeRobot) at `https://your-service.onrender.com/health` every 10 minutes. Budget up to ~$14/mo total with Gemini at cap.

6. **Netlify (Panel)**
   - Import `cappy-lord` repo.
   - **Branch**: `main`
   - **Build command**: `bun run build` (from `netlify.toml`)
   - **Publish directory**: `dist`
   - Optional env var: `VITE_API_URL` = your Render backend URL (no trailing slash).
   - Turn **off** branch deploys (so `memory` branch commits never trigger builds).

7. **Finish CORS**
   - Copy your Netlify URL (`https://...netlify.app`, no trailing slash).
   - Paste it into `ALLOWED_ORIGIN` on Render and redeploy once.
   - Open your Netlify URL on your phone, enter your Render URL + `APP_PASSWORD` once.

> **Privacy note:** `APP_PASSWORD` protects all `/api/*` data on Render, but the static Netlify page itself is reachable if someone has the link. Keep the link private (friends + password only).

---

## Build & Test Checklist

- **Day 1 (`FAKE_BRAIN=1`)**: Deploy backend, verify `/health` returns `ok`, wait ~20 min, confirm `memory` branch has `cappy.json` + `diary/YYYY-MM-DD.jsonl`, restart Render service and confirm state resumes without resetting or draining needs.
- **Day 2 (`FAKE_BRAIN=0`)**: Confirm live Gemini decisions appear with `"by":"gemini"`. Verify bad JSON or disallowed moves fall back cleanly without freezing.
- **Day 3**: Verify 02:00–05:00 AST sleep + single wake dream, test wrong password returns `401` and hides all data, verify 4th email in a day is refused, verify Netlify phone panel loads smoothly.
- **Day 4+**: Just watch.
