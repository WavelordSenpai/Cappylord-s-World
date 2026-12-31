// ============================================================================
// CAPPYLORD V1 — server/server.js
// Express HTTP API, strict CORS, timing-safe password check, IP rate limit,
// crash-safe startup (refuses to overwrite state if GitHub cannot be read).
//
// >>> RENDER ENV VARS (Dashboard -> Environment -> Add Environment Variable) <<<
//   GEMINI_API_KEY   -> Google AI Studio API key
//   GEMINI_MODEL     -> gemini-3.5-flash-lite
//   GITHUB_TOKEN     -> Fine-grained token (cappy-lord only, Contents R/W)
//   GITHUB_REPO      -> owner/cappy-lord
//   MEMORY_BRANCH    -> memory
//   APP_PASSWORD     -> strong password for your phone panel
//   RESEND_API_KEY   -> Resend API key (from resend.com)
//   VIRESH_EMAIL     -> your email (verified on Resend)
//   ALLOWED_ORIGIN   -> https://your-site.netlify.app
//   FAKE_BRAIN       -> 1 (Day 1 test, fallback only) or 0 (live Gemini)
// ============================================================================

import crypto from 'node:crypto';
import express from 'express';
import { CappyBrain } from './brain.js';
import { getGeminiModelName, hasGeminiApiKey, hasGroqApiKey } from './gemini.js';
import { VALID_PROVIDER_MODES, isValidProviderMode } from './llm.js';

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_ORIGIN = String(process.env.ALLOWED_ORIGIN || '').trim().replace(/\/+$/, '');
const APP_PASSWORD = String(process.env.APP_PASSWORD || '').trim();

const RATE_WINDOW_MS = 15 * 60_000;
const RATE_MAX_FAILS = 10;
const MAX_RATE_KEYS = 500;
const failMap = new Map(); // ip -> { count, resetAt }

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render sits behind a proxy so req.ip reflects caller IP
app.use(express.json({ limit: '16kb' }));

// Baseline security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Strict single-origin CORS (ALLOWED_ORIGIN only — never wildcard)
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  if (ALLOWED_ORIGIN && origin === ALLOWED_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-app-password');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

function sha256(str) {
  return crypto.createHash('sha256').update(String(str)).digest();
}

function passwordMatches(provided) {
  if (!APP_PASSWORD || !provided) return false;
  return crypto.timingSafeEqual(sha256(provided), sha256(APP_PASSWORD));
}

function pruneFailMap(nowMs) {
  if (failMap.size <= MAX_RATE_KEYS) return;
  for (const [ip, rec] of failMap.entries()) {
    if (nowMs >= rec.resetAt) failMap.delete(ip);
  }
  if (failMap.size > MAX_RATE_KEYS) {
    const firstKey = failMap.keys().next().value;
    failMap.delete(firstKey);
  }
}

function requireAppPassword(req, res, next) {
  if (!APP_PASSWORD) {
    return res.status(503).json({ error: 'APP_PASSWORD not configured on server.' });
  }

  const nowMs = Date.now();
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  const rec = failMap.get(ip);

  if (rec && nowMs < rec.resetAt && rec.count >= RATE_MAX_FAILS) {
    return res.status(429).json({ error: 'Too many wrong passwords. Wait 15 minutes.' });
  }

  const provided = String(req.headers['x-app-password'] || '');
  if (!passwordMatches(provided)) {
    pruneFailMap(nowMs);
    if (!rec || nowMs >= rec.resetAt) {
      failMap.set(ip, { count: 1, resetAt: nowMs + RATE_WINDOW_MS });
    } else {
      rec.count += 1;
      failMap.set(ip, rec);
    }
    return res.status(401).json({ error: 'Invalid password.' });
  }

  if (rec) failMap.delete(ip);
  next();
}

const brain = new CappyBrain();

// Public health check (used by Render & uptime monitors)
app.get('/health', (_req, res) => {
  res.type('text/plain').status(200).send('ok');
});

// Protected state endpoint
app.get('/api/state', requireAppPassword, (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD still loading memory from GitHub.' });
  }
  brain.markCreatorSeen();
  res.json(brain.getPublicState());
});

// Protected manual quest completion (only way w2 "See a real train" finishes)
app.post('/api/want-done', requireAppPassword, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const id = typeof req.body?.id === 'string' ? req.body.id.trim().slice(0, 32) : '';
  if (!id) {
    return res.status(400).json({ error: 'Missing want id.' });
  }
  const result = await brain.markWantDoneByViresh(id);
  if (!result.ok) {
    return res.status(404).json({ error: result.error });
  }
  res.json({ ok: true, want: result.want });
});

// Protected provider & model selector ('auto' | 'gemini' | 'groq' | specific Gemini/Groq model)
app.post('/api/provider', requireAppPassword, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const raw =
    typeof req.body?.provider === 'string'
      ? req.body.provider
      : typeof req.body?.model === 'string'
      ? req.body.model
      : '';
  const choice = raw.trim();
  if (!isValidProviderMode(choice)) {
    return res.status(400).json({ error: 'Invalid provider or model.', allowed: VALID_PROVIDER_MODES });
  }
  const result = await brain.setProviderMode(choice);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected gentle visit suggestion (optional & non-destructive — Cappy decides yes/no/later)
app.post('/api/suggest-visit', requireAppPassword, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const place = typeof req.body?.place === 'string' ? req.body.place.trim().slice(0, 36) : '';
  if (!place) {
    return res.status(400).json({ error: 'Missing place id.' });
  }
  const result = await brain.suggestVisit(place);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected approval endpoint for Cappy's create_place / expand_map proposals
app.post('/api/proposal', requireAppPassword, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
  if (action !== 'yes' && action !== 'no') {
    return res.status(400).json({ error: 'action must be "yes" or "no".' });
  }
  const result = await brain.respondToProposal(action);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected live spatial telemetry from the 3D viewer (heading, ground, Home door, Explore viewer, stuck/arrived)
app.post('/api/telemetry', requireAppPassword, (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  const result = brain.recordTelemetry(req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected direct Talk to Cappy history & notes endpoint
app.get('/api/talk', requireAppPassword, (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  res.json({
    ok: true,
    talkMessages: (brain.state?.talkMessages || []).slice(-40),
    creatorNotes: (brain.state?.creatorNotes || []).slice(-40),
    creatorStatus: brain.getCreatorStatus(),
  });
});

// Protected direct Talk to Cappy message from Creator Viresh (emergent reply, never forced)
app.post('/api/talk', requireAppPassword, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    return res.status(400).json({ error: 'Missing message.' });
  }
  const result = await brain.receiveTalkMessage(message);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected Creator Notes & Reminders for Cappy
app.post('/api/note', requireAppPassword, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const type = typeof req.body?.type === 'string' ? req.body.type : 'note';
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ error: 'Missing note text.' });
  }
  const result = await brain.addCreatorNote(type, text);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected lightweight creator presence heartbeat
app.post('/api/presence', requireAppPassword, (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  res.json({ ok: true, creatorStatus: brain.getCreatorStatus() });
});

// Protected Home food bowl refill button
app.post('/api/refill-bowl', requireAppPassword, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  const result = await brain.refillHomeBowl();
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Protected manual flush (useful right before inspecting memory branch on your phone)
app.post('/api/save', requireAppPassword, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const result = await brain.flushMemory('memory: manual flush');
  res.status(result.ok ? 200 : 502).json(result);
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Catch unexpected errors so Render logs always capture them instead of dying silently
process.on('unhandledRejection', (reason) => {
  console.error('[CAPPYLORD] unhandledRejection:', reason?.stack || reason);
});
process.on('uncaughtException', (err) => {
  console.error('[CAPPYLORD] uncaughtException:', err?.stack || err);
});

// Boot with retry loop so we NEVER start a blank life if GitHub is briefly unreachable
async function start() {
  const server = app.listen(PORT, () => {
    const repo = String(process.env.GITHUB_REPO || '').trim() || '(unset)';
    const memoryBranch = String(process.env.MEMORY_BRANCH || 'memory').trim();
    const fakeBrain = String(process.env.FAKE_BRAIN || '').trim() === '1';
    const hasGithubToken = String(process.env.GITHUB_TOKEN || '').trim().length > 0;
    const hasResendKey = String(process.env.RESEND_API_KEY || '').trim().length > 0;
    console.log(`[CAPPYLORD] HTTP listening on :${PORT}`);
    console.log(
      `[CAPPYLORD] config | repo=${repo} | memoryBranch=${memoryBranch} | fakeBrain=${fakeBrain} | model=${getGeminiModelName()} | hasGeminiKey=${hasGeminiApiKey()} | hasGroqKey=${hasGroqApiKey()} | hasGithubToken=${hasGithubToken} | hasAppPassword=${Boolean(APP_PASSWORD)} | hasResendKey=${hasResendKey} | allowedOrigin=${ALLOWED_ORIGIN || '(unset)'}`
    );
  });

  const bootWithRetry = async () => {
    let attempt = 0;
    while (!brain.ready) {
      attempt += 1;
      try {
        await brain.boot();
      } catch (err) {
        const waitMs = Math.min(60_000, 5_000 * attempt);
        console.error(`[CAPPYLORD] boot attempt ${attempt} failed (will NOT overwrite memory):`, err?.message || err);
        console.error(`[CAPPYLORD] retrying in ${Math.round(waitMs / 1000)}s...`);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  };
  bootWithRetry();

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[CAPPYLORD] ${signal} received, flushing memory branch...`);
    brain.stopLoops();
    if (brain.ready) {
      await brain.flushMemory(`memory: shutdown flush (${signal})`);
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 8_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start();
