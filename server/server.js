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
//   APP_PASSWORD     -> legacy fallback password (optional if ADMIN_PASSPORT is set)
//   ADMIN_PASSPORT   -> secret phrase or sha256:<hex> hash for Creator Viresh Admin access
//   RESEND_API_KEY   -> Resend API key (from resend.com)
//   VIRESH_EMAIL     -> your email (verified on Resend)
//   ALLOWED_ORIGIN   -> https://your-site.netlify.app
//   FAKE_BRAIN       -> 1 (Day 1 test, fallback only) or 0 (live Gemini)
// ============================================================================

import crypto from 'node:crypto';
import express from 'express';
import { CappyBrain } from './brain.js';
import {
  getGeminiModelName,
  hasCerebrasApiKey,
  hasGeminiApiKey,
  hasGroqApiKey,
  hasMistralApiKey,
  hasOpenRouterApiKey,
} from './gemini.js';
import { VALID_PROVIDER_MODES, isValidProviderMode } from './llm.js';
import { getNotifyEmail, sendEmailToViresh } from './mail.js';

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_ORIGIN = String(process.env.ALLOWED_ORIGIN || '').trim().replace(/\/+$/, '');
const ADMIN_PASSPORT = String(process.env.ADMIN_PASSPORT || '').trim();
const APP_PASSWORD = String(process.env.APP_PASSWORD || '').trim();
const EFFECTIVE_ADMIN_SECRET = ADMIN_PASSPORT || APP_PASSWORD;
const SESSION_SIGNING_KEY =
  String(process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const ADMIN_TOKEN_TTL_MS = 14 * 24 * 60 * 60_000;

const RATE_WINDOW_MS = 15 * 60_000;
const RATE_MAX_FAILS = 10;
const MAX_RATE_KEYS = 500;
const failMap = new Map(); // ip -> { count, resetAt }

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render sits behind a proxy so req.ip reflects caller IP
const ALLOWED_ORIGINS = ALLOWED_ORIGIN
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const defaultJsonParser = express.json({ limit: '128kb' });
app.use((req, res, next) => {
  const cleanPath = String(req.path || '').replace(/\/+$/, '');
  if (cleanPath === '/api/studio/songs' && req.method === 'POST') return next();
  if (cleanPath === '/api/media/ingest' && req.method === 'POST') return next();
  return defaultJsonParser(req, res, next);
});

// Baseline security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Strict origin CORS (supports comma-separated ALLOWED_ORIGIN — never wildcard)
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type,Authorization,x-admin-passport,x-app-password,x-guest-name'
    );
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

function sha256Buf(str) {
  return crypto.createHash('sha256').update(String(str)).digest();
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str)).digest('hex');
}

function passportMatches(provided) {
  if (!EFFECTIVE_ADMIN_SECRET || !provided) return false;
  const rawProvided = String(provided);
  if (/^sha256:[0-9a-f]{64}$/i.test(EFFECTIVE_ADMIN_SECRET)) {
    const expectedHex = EFFECTIVE_ADMIN_SECRET.slice(7).toLowerCase();
    const providedHex = sha256Hex(rawProvided);
    return crypto.timingSafeEqual(Buffer.from(providedHex, 'utf8'), Buffer.from(expectedHex, 'utf8'));
  }
  return crypto.timingSafeEqual(sha256Buf(rawProvided), sha256Buf(EFFECTIVE_ADMIN_SECRET));
}

function signAdminToken() {
  const exp = Date.now() + ADMIN_TOKEN_TTL_MS;
  const payload = `admin.${exp}`;
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (typeof token !== 'string') return false;
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(`admin.${parts[1]}`)
    .digest('hex');
  if (parts[2].length !== expectedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(parts[2], 'utf8'), Buffer.from(expectedSig, 'utf8'));
}

function extractAdminBearer(req) {
  const auth = String(req.headers.authorization || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function isAdminRequest(req) {
  const bearer = extractAdminBearer(req);
  if (bearer && verifyAdminToken(bearer)) return true;
  const headerPassport = String(
    req.headers['x-admin-passport'] || req.headers['x-app-password'] || ''
  );
  return passportMatches(headerPassport);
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

function recordAuthFail(ip, nowMs) {
  pruneFailMap(nowMs);
  const rec = failMap.get(ip);
  if (!rec || nowMs >= rec.resetAt) {
    failMap.set(ip, { count: 1, resetAt: nowMs + RATE_WINDOW_MS });
  } else {
    rec.count += 1;
    failMap.set(ip, rec);
  }
}

function isRateLimited(ip, nowMs) {
  const rec = failMap.get(ip);
  return Boolean(rec && nowMs < rec.resetAt && rec.count >= RATE_MAX_FAILS);
}

function requireAdmin(req, res, next) {
  if (!EFFECTIVE_ADMIN_SECRET) {
    return res.status(503).json({ error: 'ADMIN_PASSPORT not configured on server.' });
  }
  const nowMs = Date.now();
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (isRateLimited(ip, nowMs)) {
    return res.status(429).json({ error: 'Too many wrong attempts. Wait 15 minutes.' });
  }
  if (!isAdminRequest(req)) {
    recordAuthFail(ip, nowMs);
    return res.status(401).json({ error: 'Admin passport required.' });
  }
  failMap.delete(ip);
  next();
}

const brain = new CappyBrain();

// Public health check (used by Render & uptime monitors)
app.get('/health', (_req, res) => {
  res.type('text/plain').status(200).send('ok');
});

// Admin Passport login -> verifies passphrase on server and returns signed Bearer token
app.post('/api/auth/admin', (req, res) => {
  if (!EFFECTIVE_ADMIN_SECRET) {
    return res.status(503).json({ error: 'ADMIN_PASSPORT not configured on server.' });
  }
  const nowMs = Date.now();
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (isRateLimited(ip, nowMs)) {
    return res.status(429).json({ error: 'Too many wrong attempts. Wait 15 minutes.' });
  }
  const provided = String(
    req.body?.passport || req.headers['x-admin-passport'] || req.headers['x-app-password'] || ''
  );
  if (!passportMatches(provided)) {
    recordAuthFail(ip, nowMs);
    return res.status(401).json({ error: 'Wrong Admin passport.' });
  }
  failMap.delete(ip);
  if (brain.ready) brain.markCreatorSeen();
  res.json({ ok: true, role: 'admin', name: 'Viresh', token: signAdminToken() });
});

// Guest entry -> sanitized display name only (no Admin capabilities)
app.post('/api/auth/guest', (req, res) => {
  const rawName = String(req.body?.guest_name || req.body?.guestName || req.body?.name || '').trim();
  if (!rawName) {
    return res.status(400).json({ error: 'Please enter your name.' });
  }
  const guestName = brain.sanitizeGuestName(rawName);
  if (brain.ready) brain.markGuestSeen(guestName);
  res.json({ ok: true, role: 'guest', guestName });
});

// Shared state endpoint (Guests receive public world & learning state; Admin receives sheet, logs, and settings)
app.get('/api/state', (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD still loading memory from GitHub.' });
  }
  const isAdmin = isAdminRequest(req);
  if (isAdmin) {
    brain.markCreatorSeen();
  } else {
    const guestHeader = String(req.headers['x-guest-name'] || '').trim();
    if (guestHeader) brain.markGuestSeen(guestHeader);
  }
  res.json(brain.getPublicState(isAdmin ? 'admin' : 'guest'));
});

// ADMIN ONLY: manual quest / question completion
app.post('/api/want-done', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const id = typeof req.body?.id === 'string' ? req.body.id.trim().slice(0, 64) : '';
  const answerText = typeof req.body?.answerText === 'string' ? req.body.answerText : '';
  if (!id) {
    return res.status(400).json({ error: 'Missing want id.' });
  }
  const result = await brain.markWantDoneByViresh(id, answerText, 'Viresh');
  if (!result.ok) {
    const status = result.error === 'not_built_in_world_yet' ? 400 : 404;
    return res.status(status).json({ error: result.error });
  }
  const pub = brain.getPublicState('admin');
  res.json({
    ok: true,
    saved: result.saved !== false,
    saveError: result.saveError || null,
    want: result.want,
    ask: result.ask || null,
    creatorAsks: pub.creatorAsks,
    pendingAsksCount: pub.pendingAsksCount,
    skippedAsksCount: pub.skippedAsksCount,
    doneAsksCount: pub.doneAsksCount,
    allAsksCount: pub.allAsksCount,
    wants: pub.wants,
    doneWants: pub.doneWants,
    proposalsCount: pub.proposalsCount,
    creatorLog: pub.creatorLog,
  });
});

// ADMIN ONLY: auto-save a question's draft answer so typing is never lost on refresh
app.post('/api/ask-draft', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const id = typeof req.body?.id === 'string' ? req.body.id.trim().slice(0, 64) : '';
  const draftAnswer = typeof req.body?.draftAnswer === 'string' ? req.body.draftAnswer : '';
  if (!id) {
    return res.status(400).json({ error: 'Missing ask id.' });
  }
  const result = await brain.saveCreatorAskDraft(id, draftAnswer);
  if (!result.ok) {
    return res.status(404).json({ error: result.error || 'ask_not_found' });
  }
  res.json({
    ok: true,
    saved: result.saved !== false,
    saveError: result.saveError || null,
    ask: result.ask,
  });
});

// ADMIN ONLY: update a question status (pending / skipped / done) with optional answer text
app.post('/api/ask-status', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const id = typeof req.body?.id === 'string' ? req.body.id.trim().slice(0, 64) : '';
  const rawStatus = typeof req.body?.status === 'string' ? req.body.status.trim().toLowerCase() : '';
  const status = rawStatus === 'open' ? 'pending' : rawStatus;
  const answerText = typeof req.body?.answerText === 'string' ? req.body.answerText : '';
  if (!id || !['pending', 'skipped', 'done'].includes(status)) {
    return res.status(400).json({ error: 'Invalid id or status.' });
  }
  const result = await brain.updateCreatorAskStatus(id, { status, answerText, adminName: 'Viresh' });
  if (!result.ok) {
    return res.status(404).json({ error: result.error || 'ask_not_found' });
  }
  const pub = brain.getPublicState('admin');
  res.json({
    ok: true,
    saved: result.saved !== false,
    saveError: result.saveError || null,
    ask: result.ask || null,
    creatorAsks: pub.creatorAsks,
    pendingAsksCount: pub.pendingAsksCount,
    skippedAsksCount: pub.skippedAsksCount,
    doneAsksCount: pub.doneAsksCount,
    allAsksCount: pub.allAsksCount,
    wants: pub.wants,
    doneWants: pub.doneWants,
    proposalsCount: pub.proposalsCount,
    creatorLog: pub.creatorLog,
    talkMessages: pub.talkMessages,
  });
});

// ADMIN ONLY: undo / bring back a Done or Skipped question or want
app.post('/api/want-undo', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const id = typeof req.body?.id === 'string' ? req.body.id.trim().slice(0, 64) : '';
  if (!id) {
    return res.status(400).json({ error: 'Missing id.' });
  }
  const result = await brain.undoWantDoneByViresh(id);
  if (!result.ok) {
    return res.status(404).json({ error: result.error || 'not_found' });
  }
  const pub = brain.getPublicState('admin');
  res.json({
    ok: true,
    saved: result.saved !== false,
    saveError: result.saveError || null,
    want: result.want || null,
    ask: result.ask || null,
    creatorAsks: pub.creatorAsks,
    pendingAsksCount: pub.pendingAsksCount,
    skippedAsksCount: pub.skippedAsksCount,
    doneAsksCount: pub.doneAsksCount,
    allAsksCount: pub.allAsksCount,
    wants: pub.wants,
    doneWants: pub.doneWants,
    proposalsCount: pub.proposalsCount,
    creatorLog: pub.creatorLog,
  });
});

// ADMIN ONLY: modify, move, rotate, or delete a built thing
app.post('/api/admin/thing-action', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const result = await brain.handleAdminThingAction(req.body);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json({ ok: true, world: result.world });
});

// ADMIN ONLY: provider & model selector
app.post('/api/provider', requireAdmin, async (req, res) => {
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

// ADMIN ONLY: reconnect / disconnect optional credit-based providers (Cerebras / Mistral)
app.post('/api/provider/connection', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const provider = typeof req.body?.provider === 'string' ? req.body.provider.trim().toLowerCase() : '';
  const connected = Boolean(req.body?.connected);
  const result = await brain.setProviderConnection(provider, connected);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// ADMIN ONLY: probe Mistral free-tier candidates (mistral-small-3.1-24b-instruct-2503 -> mistral-tiny -> mistral-small)
app.post('/api/provider/test-mistral', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const result = await brain.testMistralFree();
  res.json(result);
});

// ADMIN ONLY: probe Mistral free-tier candidates (mistral-small-3.1-24b-instruct-2503 -> mistral-tiny -> mistral-small)
app.post('/api/provider/test-mistral', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const result = await brain.testMistralFree();
  res.json(result);
});

// ADMIN ONLY: gentle visit suggestion from Creator Viresh
app.post('/api/suggest-visit', requireAdmin, async (req, res) => {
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

// ADMIN ONLY: book a real-time 2.5-minute ticket via boat, plane, or train (no teleport/skip)
app.post('/api/travel', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const place = typeof req.body?.place === 'string' ? req.body.place.trim().slice(0, 40) : '';
  const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim().toLowerCase().slice(0, 16) : null;
  if (!place) {
    return res.status(400).json({ error: 'Missing destination place id.' });
  }
  const result = await brain.travelToPlace(place, mode);
  if (!result.ok) {
    const status = String(result.error || '').startsWith('Already in transit') ? 409 : 400;
    return res.status(status).json({ error: result.error });
  }
  res.json(result);
});

// Guest or Admin: talk to / ask a question to any City Life or Transit Crew NPC (or animal friend)
app.post('/api/npc/talk', async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const npcId = typeof req.body?.npcId === 'string' ? req.body.npcId.trim().slice(0, 40) : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 240) : '';
  if (!npcId) {
    return res.status(400).json({ error: 'Missing npcId.' });
  }
  const isAdmin = isAdminRequest(req);
  const rawGuestName = String(
    req.body?.guest_name || req.body?.guestName || req.headers['x-guest-name'] || 'Friend'
  );
  const result = await brain.talkToWorldNpc(npcId, message, {
    role: isAdmin ? 'admin' : 'guest',
    guestName: isAdmin ? 'Viresh' : rawGuestName,
  });
  if (!result.ok) {
    return res.status(404).json({ error: result.error });
  }
  res.json(result);
});

// Guest or Admin: open/close City Life Island venue doors (Club Tide Nightclub, Harbour Bistro, City Shops)
app.post('/api/city/door', async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const door = typeof req.body?.door === 'string' ? req.body.door.trim() : '';
  const openVal = typeof req.body?.open === 'boolean' ? req.body.open : null;
  const result = await brain.setCityDoor(door, openVal);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// ADMIN ONLY: ride a yellow taxi between City Life Island stops
app.post('/api/city/taxi', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const place = typeof req.body?.place === 'string' ? req.body.place.trim().slice(0, 40) : 'city_streets';
  const result = await brain.rideCityTaxi(place);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// ADMIN ONLY: approve/decline Cappy's create_place / expand_map proposals
app.post('/api/proposal', requireAdmin, async (req, res) => {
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

// Live spatial telemetry from 3D viewer (Admin updates creator presence; Guest updates guest presence)
app.post('/api/telemetry', (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  if (isAdminRequest(req)) {
    brain.markCreatorSeen();
  } else {
    const guestHeader = String(req.headers['x-guest-name'] || '').trim();
    if (guestHeader) brain.markGuestSeen(guestHeader);
  }
  const result = brain.recordTelemetry(req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Talk history & notes (visible to Guests and Admin)
app.get('/api/talk', (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  if (isAdminRequest(req)) {
    brain.markCreatorSeen();
  } else {
    const guestHeader = String(req.headers['x-guest-name'] || '').trim();
    if (guestHeader) brain.markGuestSeen(guestHeader);
  }
  res.json({
    ok: true,
    talkMessages: (brain.state?.talkMessages || []).slice(-40),
    creatorNotes: (brain.state?.creatorNotes || []).slice(-40),
    creatorStatus: brain.getCreatorStatus(),
  });
});

// Talk to Cappy: Admin Passport -> Creator Viresh (admin); otherwise strictly Guest (never Creator Viresh)
app.post('/api/talk', async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    return res.status(400).json({ error: 'Missing message.' });
  }
  const isAdmin = isAdminRequest(req);
  const rawGuestName = String(
    req.body?.guest_name || req.body?.guestName || req.headers['x-guest-name'] || 'Friend'
  );
  const result = await brain.receiveTalkMessage(message, {
    role: isAdmin ? 'admin' : 'guest',
    guestName: isAdmin ? null : rawGuestName,
  });
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Notes / Reminders: Admin can leave Notes or Reminders; Guests can only leave tagged Guest notes
app.post('/api/note', async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const isAdmin = isAdminRequest(req);
  const type = typeof req.body?.type === 'string' ? req.body.type : 'note';
  const rawGuestName = String(
    req.body?.guest_name || req.body?.guestName || req.headers['x-guest-name'] || 'Friend'
  );
  const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const text = !isAdmin && !rawText ? `Guest ${brain.sanitizeGuestName(rawGuestName)} says hi` : rawText;
  if (!text) {
    return res.status(400).json({ error: 'Missing note text.' });
  }
  const result = await brain.addCreatorNote(type, text, {
    role: isAdmin ? 'admin' : 'guest',
    guestName: isAdmin ? null : rawGuestName,
  });
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json(result);
});

// Lightweight presence heartbeat
app.post('/api/presence', (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  if (isAdminRequest(req)) {
    brain.markCreatorSeen();
  } else {
    const guestHeader = String(req.headers['x-guest-name'] || '').trim();
    if (guestHeader) brain.markGuestSeen(guestHeader);
  }
  res.json({ ok: true, creatorStatus: brain.getCreatorStatus() });
});

// ADMIN ONLY: Home food bowl refill button
app.post('/api/refill-bowl', requireAdmin, async (_req, res) => {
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

// ADMIN ONLY: manual flush to GitHub memory branch
app.post('/api/save', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const result = await brain.flushMemory('memory: manual flush');
  res.status(result.ok ? 200 : 502).json(result);
});

// ADMIN ONLY: list accessible clean-slate markdown backups on GitHub memory branch
app.get('/api/admin/clean-slate-backups', requireAdmin, async (_req, res) => {
  try {
    const result = await brain.listCleanSlateBackups();
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({ ok: false, error: err?.message || 'Could not list backups.' });
  }
});

// ADMIN ONLY: create big human-readable clean-slate backup on GitHub memory branch (does NOT touch active memory)
app.post('/api/admin/clean-slate-backup', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet.' });
  }
  try {
    const result = await brain.createCleanSlateBackup();
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({ ok: false, error: err?.message || 'Backup commit failed.' });
  }
});

// ADMIN ONLY: 1-step restore from a clean-slate markdown backup on GitHub memory branch
app.post('/api/admin/clean-slate-restore', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet.' });
  }
  try {
    const result = await brain.restoreFromCleanSlateBackup(req.body?.path || '');
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({ ok: false, error: err?.message || 'Restore failed.' });
  }
});

// ADMIN ONLY: maintenance reset (clear guest chat/notes or soft-reset needs)
app.post('/api/admin/reset', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const scope = req.body?.scope === 'needs' ? 'needs' : 'guest_chat';
  const result = await brain.adminReset(scope);
  res.json(result);
});

// ADMIN RESCUE: Carry Cappy + all friends home immediately (never fails on coins/tickets/mid-travel)
app.post('/api/admin/rescue/carry-home', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  const result = await brain.adminCarryHome();
  res.json(result);
});

// ADMIN RESCUE: Give 10 / 20 / 50 coins instantly with optional reason
app.post('/api/admin/rescue/give-coins', requireAdmin, async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  const amount = Number(req.body?.amount) || 10;
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
  const result = await brain.adminGiveCoins({ amount, reason });
  res.json(result);
});

// ADMIN RESCUE: Feed Cappy immediately (fills hunger + boosts energy)
app.post('/api/admin/rescue/feed', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  const result = await brain.adminFeedCappy();
  res.json(result);
});

// ADMIN RESCUE: Warm Up + Rest Cappy immediately (clears cold, tired, jet lag)
app.post('/api/admin/rescue/warm-rest', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet.' });
  }
  brain.markCreatorSeen();
  const result = await brain.adminWarmAndRest();
  res.json(result);
});

// ADMIN ONLY: test notification email to Viresh
app.post('/api/admin/test-email', requireAdmin, async (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const resEmail = await sendEmailToViresh({
    subject: 'Test from CappyLord',
    text: `Hey Viresh,\n\nThis is a test notification from CappyLord on your Waveland island app!\n\nhttps://cappy-lord-world.netlify.app\n\n- Cappy, your little one`,
  });
  if (!resEmail.ok) {
    return res.status(400).json({ ok: false, error: resEmail.error, notifyEmail: getNotifyEmail() || 'missing' });
  }
  res.json({ ok: true, notifyEmail: getNotifyEmail() });
});

// ADMIN ONLY: searchable persistent Creator Log (messages, notes, reminders, media & Vision->Text descriptions)
app.get('/api/admin/log', requireAdmin, (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD still loading memory.' });
  }
  const q = String(req.query?.q || '');
  const kind = String(req.query?.kind || 'all');
  const status = String(req.query?.status || 'all');
  const entries = brain.searchCreatorLog({ q, kind, status, limit: 150 });
  res.json({
    ok: true,
    entries,
    unreadCount: brain.getUnreadCreatorLogEntries().length,
  });
});

// Media pipeline health check so frontend/admin can verify route & vision readiness
app.get('/api/media/health', (_req, res) => {
  res.json({
    ok: true,
    ready: Boolean(brain.ready),
    hasGeminiKey: hasGeminiApiKey(),
    maxPayloadLimit: '12mb',
    visionModels: ['gemini-helium', 'gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
  });
});

// Media Ingestion Layer (image file, image URL downloaded as bytes, video frames, audio transcription, web link)
app.post('/api/media/ingest', express.json({ limit: '12mb' }), async (req, res) => {
  const t0 = Date.now();
  const kind = String(req.body?.kind || 'unknown');
  const contentLen = Number(req.headers['content-length'] || 0);
  if (!brain.ready) {
    console.warn(`[CAPPYLORD] /api/media/ingest 503 not ready | kind=${kind}`);
    return res.status(503).json({ ok: false, error: 'CAPPYLORD not ready yet — retry in a few seconds.' });
  }
  const isAdmin = isAdminRequest(req);
  const rawGuestName = String(
    req.body?.guest_name || req.body?.guestName || req.headers['x-guest-name'] || 'Friend'
  );
  console.log(
    `[CAPPYLORD] /api/media/ingest start | kind=${kind} | role=${isAdmin ? 'admin' : 'guest'} | bytes=${contentLen}`
  );
  try {
    const result = await brain.ingestMediaForCappy(req.body || {}, {
      role: isAdmin ? 'admin' : 'guest',
      guestName: isAdmin ? null : rawGuestName,
    });
    const elapsed = Date.now() - t0;
    if (!result.ok) {
      console.warn(
        `[CAPPYLORD] /api/media/ingest rejected | kind=${kind} | ms=${elapsed} | error=${result.error || 'unknown'}`
      );
      return res.status(400).json(result);
    }
    console.log(
      `[CAPPYLORD] /api/media/ingest ok | kind=${kind} | visionOk=${Boolean(result.visionOk)} | model=${result.visionModel || 'none'} | ms=${elapsed}`
    );
    return res.json(result);
  } catch (err) {
    const elapsed = Date.now() - t0;
    const msg = err?.message || String(err);
    console.error(`[CAPPYLORD] /api/media/ingest CRASH | kind=${kind} | ms=${elapsed} | err=${msg}`, err);
    return res.status(500).json({ ok: false, error: `Media pipeline error: ${msg}` });
  }
});

// Music Studio songs (separate Cappy vs Visitor saves; public read for share links)
app.get('/api/studio/songs', (_req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD still loading memory.' });
  }
  const songs = brain.getStudioSongs();
  res.json({ ok: true, cappy: songs.cappy, visitor: songs.visitor });
});

app.get('/api/studio/songs/:id', (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD still loading memory.' });
  }
  const song = brain.getStudioSongById(req.params.id);
  if (!song) {
    return res.status(404).json({ ok: false, error: 'Song not found.' });
  }
  res.json({ ok: true, song });
});

app.post('/api/studio/songs', express.json({ limit: '64kb' }), async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const isAdmin = isAdminRequest(req);
  const rawGuestName = String(
    req.body?.author || req.body?.guestName || req.headers['x-guest-name'] || 'Visitor'
  );
  const result = await brain.saveStudioSong(req.body || {}, {
    role: isAdmin ? 'admin' : 'guest',
    guestName: rawGuestName,
  });
  if (!result.ok) {
    return res.status(400).json(result);
  }
  res.json(result);
});

app.delete('/api/studio/songs/:id', async (req, res) => {
  if (!brain.ready) {
    return res.status(503).json({ error: 'CAPPYLORD not ready yet.' });
  }
  const isAdmin = isAdminRequest(req);
  const result = await brain.deleteStudioSong(req.params.id, {
    role: isAdmin ? 'admin' : 'guest',
  });
  if (!result.ok) {
    return res.status(isAdmin ? 404 : 403).json(result);
  }
  res.json(result);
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

// JSON error handler so 413 PayloadTooLarge / 400 invalid JSON never return HTML
app.use((err, req, res, _next) => {
  const status = err?.status || err?.statusCode || 500;
  const msg =
    err?.type === 'entity.too.large'
      ? 'Attachment payload too large for server (limit 12 MB).'
      : err?.type === 'entity.parse.failed'
      ? 'Invalid JSON body received by server.'
      : err?.message || 'Internal server error';
  console.error(`[CAPPYLORD] HTTP ${status} ${req.method} ${req.path} | err=${msg}`);
  if (res.headersSent) return;
  return res.status(status).json({ ok: false, error: msg });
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
      `[CAPPYLORD] config | repo=${repo} | memoryBranch=${memoryBranch} | fakeBrain=${fakeBrain} | model=${getGeminiModelName()} | hasOpenRouterKey=${hasOpenRouterApiKey()} | hasGeminiKey=${hasGeminiApiKey()} | hasGroqKey=${hasGroqApiKey()} | hasCerebrasKey=${hasCerebrasApiKey()} | hasMistralKey=${hasMistralApiKey()} | hasGithubToken=${hasGithubToken} | hasAdminPassport=${Boolean(EFFECTIVE_ADMIN_SECRET)} | hasResendKey=${hasResendKey} | allowedOrigin=${ALLOWED_ORIGIN || '(unset)'}`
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
