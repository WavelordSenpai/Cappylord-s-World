# CAPPYLORD

CAPPYLORD is a solitary red-brown capybara living **alone** on a cohesive Polynesian tropical island in **Waveland, Tunapuna, Trinidad**.
No companions. No second AI. Solitude is the experiment.

## Repo Layout

**`main` branch (code only — Render & Netlify deploy from here):**
- `index.html` + `src/` — Vite + React + Three.js 3D island panel (builds to `dist/`)
  - `src/App.tsx` — responsive mobile-first dock, Diary, Provider switcher, Proposal Yes/No card, Explore controls
  - `src/components/WavelandCanvas.tsx` — 3D Polynesian world, sculpted terrain, water, sky cycle, collision physics, first-person Explore mode
  - `src/lib/worldData.ts` — 12 core places, continuous heightfield, directional N/E/S/W expansion terrain & bounds, collision solver
  - `src/lib/buildDynamicWorld.ts` — renders Cappy's approved places, trees, props, paths, and sculpted directional terrain expansions
  - `src/components/FileVault.tsx` — view/copy/download deployment files
- `server/package.json` — Express only, Node 20+, built-in `fetch`
- `server/server.js` — HTTP API (`GET /api/state`, `POST /api/provider`, `POST /api/proposal`, `/api/world`, `/health`), strict CORS (`ALLOWED_ORIGIN`), password auth, rate limiting, startup retry
- `server/brain.js` — tick loop (`TICK_MS`), sleep/dream cycle, wants engine, batched `world.json` saves, single-line diary buffer
- `server/needs.js` — single `CONFIG` object (`TICK_MS`, `worldSaveEveryMs`, custom-place-aware categories), Trinidad time math
- `server/llm.js` — dual-provider rotation: Gemini models (`GEMINI_API_KEY`) with automatic Groq fallback (`GROQ_API_KEY`)
- `server/gemini.js` — emergent prompt (reads full `sheet` + `addedSheetLines`), boredom-banned pairs, schema & SVG sanitizer
- `server/worldTools.js` — 15 safe world tools (create/edit props, trees, decor, food, memory, vocabulary, weather/time, and approval-gated `create_place` & `expand_map`)
- `server/fallback.js` — zero-LLM fallback rules (custom-place aware, skips boredom-banned pairs, never emails)
- `server/memory.js` — atomic GitHub `memory` branch read/write (refuses to overwrite corrupt `cappy.json` or `world.json`)
- `server/mail.js` — Resend HTTPS API (locked to `VIRESH_EMAIL`)
- `netlify.toml` — runs `bun run build` and publishes `dist/` with security headers
- `README.md` — this phone-only setup guide

**`memory` branch (auto-created from `main` on first boot — NEVER triggers Render redeploys):**
- `cappy.json` — Cappy's persistent state, needs, character sheet, emergent interests, diary metadata
- `world.json` — Cappy's approved custom places, props, paths, directional map expansions, island memories, vocabulary, pending proposals
- `diary/YYYY-MM-DD.jsonl` — one diary entry per tick
- `summary.txt` — compressed memory summary
- `creations/*.svg` and `creations/*.txt` — sketches and notes

---

## Phone-Only Setup Steps

1. **GitHub**
   - Create a **private** repo named `cappy-lord`.
   - Sync or upload this project to the `main` branch.

2. **GitHub Fine-Grained Token**
   - GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
   - Repository access: **Only select repositories** → `cappy-lord`.
   - Permissions → Repository permissions → **Contents**: **Read and write**.
   - Copy the token (`github_pat_...`).

3. **LLM Keys (Render only — never Netlify)**
   - **Gemini**: Create a `GEMINI_API_KEY` at `aistudio.google.com`.
   - **Groq (optional fallback)**: Create a `GROQ_API_KEY` at `console.groq.com`. If omitted, Groq is skipped cleanly.

4. **Resend (Email)**
   - Sign up at `resend.com` using the same email you put in `VIRESH_EMAIL`.
   - Create an API key (`re_...`).

5. **Render (Backend Web Service)**
   - Connect your `cappy-lord` repo.
   - **Branch**: `main`
   - **Root Directory**: `server`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - Add these **Environment Variables** in Render:
     - `GEMINI_API_KEY` = *(your Google AI Studio key)*
     - `GROQ_API_KEY` = *(optional — your Groq key)*
     - `TICK_MS` = `60000` *(recommended: 1 tick/min cuts LLM calls 4x vs `15000`)*
     - `GITHUB_TOKEN` = *(your fine-grained GitHub token)*
     - `GITHUB_REPO` = `your-github-username/cappy-lord`
     - `MEMORY_BRANCH` = `memory`
     - `APP_PASSWORD` = *(make up a strong password)*
     - `RESEND_API_KEY` = *(your Resend key)*
     - `VIRESH_EMAIL` = *(your email address)*
     - `ALLOWED_ORIGIN` = *(your Netlify URL, e.g. `https://cappy-lord.netlify.app`)*
     - `FAKE_BRAIN` = `0` *(set `1` only for LLM-free smoke tests)*

6. **Netlify (Frontend Panel)**
   - Import the `cappy-lord` repo.
   - **Branch**: `main`
   - **Build command**: `bun run build` (from `netlify.toml`)
   - **Publish directory**: `dist`
   - Optional env var: `VITE_API_URL` = your Render backend URL (no trailing slash).
   - Turn **off** branch deploys so `memory` branch commits never trigger rebuilds.

7. **Finish CORS**
   - Copy your Netlify URL (`https://...netlify.app`, no trailing slash).
   - Paste it into `ALLOWED_ORIGIN` on Render and redeploy once.
   - Open your Netlify URL on your phone, tap **Connect**, and enter your Render URL + `APP_PASSWORD`.

---

## World Tools & Approvals

Cappy has 15 safe tools backed by `world.json`:
- **Automatic (batched save every 3 min, immediate flush on discovery/mail/creation)**: small props, trees, decor, food, island memories, vocabulary, sky/time vibe, go-to navigation.
- **Requires your Yes/No approval (`POST /api/proposal`)**: `create_place` (new themed island pavilion) and `expand_map` (real directional N/E/S/W sculpted terrain expansion).
- **Safety**: `memory.js` refuses to overwrite corrupt `cappy.json` or `world.json` on boot so your island never silently resets.
