// ============================================================================
// CAPPYLORD V1 — server/brain.js
// Hybrid emergent tick loop (15s ticks):
//   - Hardcoded 12-place world (must move every 2-3 ticks)
//   - Blank-slate CAPPYLORD (saves interests, likes, dislikes, discoveries, asks)
//   - Never repeats the exact same action twice in a row
//   - Full Render diagnostics (logs every tick, Gemini error, fallback, and save)
// ============================================================================

import {
  CONFIG,
  GENTLE_VISIT_PROMPTS,
  TRAVEL_MODES,
  WORLD_PLACES,
  applyActionCompletionNeeds,
  applyActionSelectionNeeds,
  applyTickDecay,
  createInitialState,
  ensureLockedSheet,
  getMoodLabel,
  getRecommendedTravelMode,
  getTravelPlaceRegion,
  getTrinidadNow,
  isSleepTime,
  isValidPlace,
  normalizeActionLabel,
  normalizePlaceId,
} from './needs.js';
import { chooseFallbackAction } from './fallback.js';
import {
  decideWithGemini,
  dreamWithGemini,
  hasGeminiApiKey,
  probeMistralFreeModels,
} from './gemini.js';
import {
  AUTO_PROVIDER_ORDER,
  CEREBRAS_MODELS,
  DEFAULT_PROVIDER_CONNECTIONS,
  GEMINI_AUTO_MODELS,
  GEMINI_MODELS,
  GROQ_AUTO_MODELS,
  GROQ_MODELS,
  MISTRAL_FREE_CANDIDATES,
  MISTRAL_MODELS,
  OPENROUTER_AUTO_MODELS,
  OPENROUTER_MODELS,
  createInitialModelStats,
  createInitialProviderStats,
  getPresentKeyNames,
  hasCerebrasApiKey,
  hasGroqApiKey,
  hasGrokApiKey,
  hasMistralApiKey,
  hasOpenRouterApiKey,
  isValidProviderMode,
  normalizeModelStats,
  normalizeProviderConnections,
  normalizeProviderStats,
  resetDailyModelRetirements,
} from './llm.js';
import { canSendEmail, sendEmailToViresh, sendCappyNotification } from './mail.js';
import {
  commitMemoryBatch,
  getMemoryRepoInfo,
  listMemoryDirectory,
  loadBootMemory,
  readMemoryFile,
} from './memory.js';
import {
  applyCreatePlace,
  applyExpandMap,
  consolidateMemories,
  executeWorldTool,
  findAnyPlace,
  fixExistingBuildsGrounding,
  getAllPlaces,
  getExpectedBuildHeight,
  getServerWalkableSurfaceY,
  getWorldSummary,
  normalizePlaceVisits,
  normalizeWorldState,
  relocateHomeThingsToWalls,
  sanitizeRealLike,
} from './worldTools.js';
import {
  extractUrlsFromText,
  fetchLinkContent,
  normalizeHttpUrl,
  splitLongTextIntoChunks,
} from './linkViewer.js';

export const ADMIN_TALK_MAX_CHARS = 20_000;
export const GUEST_TALK_MAX_CHARS = 500;
export const ADMIN_NOTE_MAX_CHARS = 10_000;
export const GUEST_NOTE_MAX_CHARS = 400;
export const LLM_CHUNK_CHARS = 4_000;
export const LLM_SINGLE_CALL_MAX_CHARS = 12_000;
import { ingestMediaPayload } from './mediaPipeline.js';
import {
  buildSpatialAwareness,
  createInitialFriend,
  createInitialFriends,
  stepFriendNpc,
  stepFriendsNpc,
} from './awareness.js';
import {
  ensureNpcKnowledge,
  ensureNpcState,
  getActiveNpcsAtCurrentScene,
  getNpcDiscoverySummary,
  stepCityAndTransitNpcs,
  talkToNpc,
} from './npcEngine.js';
import {
  ECONOMY,
  applyCityChoice,
  computeModerationTrend,
  earnCoinsAtBusker,
  getTicketCost,
} from './cityChoices.js';
import {
  getCachedEnvSnapshot,
  getRealTrinidadWeather,
} from './worldEnv.js';
import {
  applySpecificFoodHunger,
  findFoodItem,
  getFoodSummaryCounts,
  tickFoodRegrow,
} from './worldFood.js';

function isFakeBrain() {
  return String(process.env.FAKE_BRAIN || '').trim() === '1';
}

function appendUnique(list = [], item, maxLen = 40) {
  const clean = typeof item === 'string' ? item.trim() : '';
  if (!clean) return { list, added: false };
  const lower = clean.toLowerCase();
  if (list.some((x) => String(x).toLowerCase() === lower)) {
    return { list, added: false };
  }
  return { list: [...list, clean].slice(-maxLen), added: true };
}

export class CappyBrain {
  constructor() {
    this.state = null;
    this.world = null;
    this.summaryText = '';
    this.diaryByDate = new Map();
    this.pendingCreations = [];
    this.dirty = false;
    this.dirtyWorld = false;
    this.dirtySummary = false;
    this.lastWorldFlushMs = 0;
    this.flushInFlight = false;
    this.tickInFlight = false;
    this.bootTickTimer = null;
    this.tickTimer = null;
    this.saveTimer = null;
    this.ready = false;
    this.lastBootError = null;
    this.friends = createInitialFriends('pond');
    this.friend = this.friends[0] || createInitialFriend('mango_tree');
    this.telemetry = null;
    this.lastStuckLogMs = 0;
    this.lastCreatorSeenMs = 0;
    this.lastGuestSeen = null;
    this.recentLogs = [];
    this.linkPreviewCache = new Map();
  }

  logEvent(line) {
    const tr = getTrinidadNow();
    const stamp = tr.iso.slice(11, 19);
    this.recentLogs = [...(this.recentLogs || []), `${stamp} AST · ${String(line || '').slice(0, 140)}`].slice(-40);
  }

  async boot() {
    const tr = getTrinidadNow();
    const loaded = await loadBootMemory(tr.date);

    this.world = normalizeWorldState(loaded.world, tr);
    if (!loaded.world) this.dirtyWorld = true;
    if (relocateHomeThingsToWalls(this.world)) {
      this.dirtyWorld = true;
      console.log('[CAPPYLORD] Relocated Home furniture cleanly against walls so doorway & middle stay open.');
    }
    if (fixExistingBuildsGrounding(this.world)) {
      this.dirtyWorld = true;
      console.log('[CAPPYLORD] Lifted existing builds cleanly onto walkable ground height (y = ground + height/2).');
    }

    if (loaded.state && typeof loaded.state === 'object') {
      const defaults = createInitialState();
      const loadedPlace =
        findAnyPlace(loaded.state.place, this.world)?.id ||
        normalizePlaceId(loaded.state.place) ||
        'pond';
      const rawVisits =
        loaded.state.placeVisits && typeof loaded.state.placeVisits === 'object'
          ? loaded.state.placeVisits
          : { [loadedPlace]: 1 };
      const cleanVisits = normalizePlaceVisits(rawVisits, this.world);
      if (!cleanVisits[loadedPlace]) cleanVisits[loadedPlace] = 1;
      if (Object.keys(cleanVisits).length !== Object.keys(rawVisits).length) {
        this.dirty = true;
      }

      // One-time cleanup: delete all old auto-generated poetic likes; keep only real <=3-word world likes (max 10)
      const hadLikesReset = Boolean(loaded.state.likesResetToRealV1);
      const rawLikes = Array.isArray(loaded.state.likes) ? loaded.state.likes : [];
      const cleanLikes = hadLikesReset
        ? rawLikes
            .map((l) => sanitizeRealLike(l, this.world))
            .filter(Boolean)
            .slice(-CONFIG.maxLikes)
        : [];
      if (!hadLikesReset || cleanLikes.length !== rawLikes.length) {
        this.dirty = true;
      }

      this.state = {
        ...defaults,
        ...loaded.state,
        place: loadedPlace,
        pendingInvite: loaded.state.pendingInvite || null,
        needs: { ...defaults.needs, ...(loaded.state.needs || {}) },
        counters: { ...defaults.counters, ...(loaded.state.counters || {}) },
        cooldowns: { ...defaults.cooldowns, ...(loaded.state.cooldowns || {}) },
        sleep: { ...defaults.sleep, ...(loaded.state.sleep || {}) },
        interests: Array.isArray(loaded.state.interests) ? loaded.state.interests : [],
        likes: cleanLikes,
        likesResetToRealV1: true,
        dislikes: Array.isArray(loaded.state.dislikes) ? loaded.state.dislikes : [],
        discoveries: Array.isArray(loaded.state.discoveries) ? loaded.state.discoveries : [],
        creatorAsks: Array.isArray(loaded.state.creatorAsks)
          ? loaded.state.creatorAsks.map((a) => this.normalizeCreatorAskEntry(a)).filter(Boolean)
          : [],
        talkMessages: Array.isArray(loaded.state.talkMessages) ? loaded.state.talkMessages.slice(-50) : [],
        creatorNotes: Array.isArray(loaded.state.creatorNotes) ? loaded.state.creatorNotes.slice(-40) : [],
        allowedUrls: Array.isArray(loaded.state.allowedUrls)
          ? loaded.state.allowedUrls.map((u) => normalizeHttpUrl(u)).filter(Boolean).slice(-20)
          : [],
        homeDoorOpen: Boolean(loaded.state.homeDoorOpen),
        insideHome: Boolean(loaded.state.insideHome),
        carryingFood: loaded.state.carryingFood && typeof loaded.state.carryingFood === 'object' ? loaded.state.carryingFood : null,
        sheet: ensureLockedSheet(loaded.state.sheet),
        placeVisits: cleanVisits,
        providerMode: isValidProviderMode(loaded.state.providerMode)
          ? loaded.state.providerMode.trim()
          : 'auto',
        autoRotationIndex: Math.max(0, Number(loaded.state.autoRotationIndex) || 0),
        lastModel:
          typeof loaded.state.lastModel === 'string' &&
          ([...GEMINI_MODELS, ...GROQ_MODELS, ...OPENROUTER_MODELS, ...CEREBRAS_MODELS, ...MISTRAL_MODELS].includes(
            loaded.state.lastModel
          ) ||
            loaded.state.lastModel === 'fallback')
            ? loaded.state.lastModel
            : null,
        lastProvider:
          loaded.state.lastProvider === 'gemini' ||
          loaded.state.lastProvider === 'groq' ||
          loaded.state.lastProvider === 'openrouter' ||
          loaded.state.lastProvider === 'cerebras' ||
          loaded.state.lastProvider === 'mistral' ||
          loaded.state.lastProvider === 'fallback'
            ? loaded.state.lastProvider
            : null,
        lastAttempts: Array.isArray(loaded.state.lastAttempts)
          ? loaded.state.lastAttempts.slice(-12)
          : [],
        lastFallbackReason:
          typeof loaded.state.lastFallbackReason === 'string' ? loaded.state.lastFallbackReason : null,
        lastAnsweredAt:
          typeof loaded.state.lastAnsweredAt === 'string' ? loaded.state.lastAnsweredAt : null,
        forcedFailStreak: Number(loaded.state.forcedFailStreak) || 0,
        modelStats: normalizeModelStats(loaded.state.modelStats, tr.date),
        providerStats: normalizeProviderStats(loaded.state.providerStats),
        providerConnections: normalizeProviderConnections(loaded.state.providerConnections),
        studioSongs: {
          cappy: Array.isArray(loaded.state.studioSongs?.cappy)
            ? loaded.state.studioSongs.cappy.slice(0, 60)
            : [],
          visitor: Array.isArray(loaded.state.studioSongs?.visitor)
            ? loaded.state.studioSongs.visitor.slice(0, 80)
            : [],
        },
        creatorLog: Array.isArray(loaded.state.creatorLog)
          ? [
              ...loaded.state.creatorLog.filter((e) => e && e.kind === 'question'),
              ...loaded.state.creatorLog.filter((e) => e && e.kind !== 'question').slice(-1000),
            ].sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')))
          : [],
        passports: Array.isArray(loaded.state.passports) ? loaded.state.passports : [],
        souvenirs: Array.isArray(loaded.state.souvenirs) ? loaded.state.souvenirs : [],
        travelJournal: Array.isArray(loaded.state.travelJournal) ? loaded.state.travelJournal : [],
        jetLagged: Boolean(loaded.state.jetLagged),
        fullBelly: Boolean(loaded.state.fullBelly),
        missedLastTrain: Boolean(loaded.state.missedLastTrain),
        slowUntilMs: Number.isFinite(Number(loaded.state.slowUntilMs)) ? Number(loaded.state.slowUntilMs) : 0,
        lastBuskAtMs: Number.isFinite(Number(loaded.state.lastBuskAtMs)) ? Number(loaded.state.lastBuskAtMs) : 0,
        artStudio:
          loaded.state.artStudio && typeof loaded.state.artStudio === 'object'
            ? { ...defaults.artStudio, ...loaded.state.artStudio, location: 'mango_tree' }
            : defaults.artStudio,
        artPieces: Array.isArray(loaded.state.artPieces) ? loaded.state.artPieces : [],
        museumGallery:
          loaded.state.museumGallery && typeof loaded.state.museumGallery === 'object'
            ? {
                shelvesCount: Math.max(4, Number(loaded.state.museumGallery.shelvesCount) || 4),
                items: Array.isArray(loaded.state.museumGallery.items)
                  ? loaded.state.museumGallery.items
                  : [],
              }
            : defaults.museumGallery,
        cityChoices:
          loaded.state.cityChoices && typeof loaded.state.cityChoices === 'object'
            ? {
                activeChoice: loaded.state.cityChoices.activeChoice || null,
                history: Array.isArray(loaded.state.cityChoices.history)
                  ? loaded.state.cityChoices.history.slice(-100)
                  : [],
              }
            : defaults.cityChoices,
        behaviorChoicesLog: Array.isArray(loaded.state.behaviorChoicesLog)
          ? loaded.state.behaviorChoicesLog.slice(-200)
          : [],
        npcKnowledge:
          loaded.state.npcKnowledge && typeof loaded.state.npcKnowledge === 'object'
            ? {
                talkedNpcIds: Array.isArray(loaded.state.npcKnowledge.talkedNpcIds)
                  ? loaded.state.npcKnowledge.talkedNpcIds
                  : [],
                learnedLessons:
                  loaded.state.npcKnowledge.learnedLessons && typeof loaded.state.npcKnowledge.learnedLessons === 'object'
                    ? loaded.state.npcKnowledge.learnedLessons
                    : {},
                buskingDiscovery: ['never_learned', 'learned_from_busker', 'learned_on_own'].includes(
                  loaded.state.npcKnowledge.buskingDiscovery
                )
                  ? loaded.state.npcKnowledge.buskingDiscovery
                  : 'never_learned',
                buskingPerformedCount: Math.max(0, Number(loaded.state.npcKnowledge.buskingPerformedCount) || 0),
                npcTalkEvents: Array.isArray(loaded.state.npcKnowledge.npcTalkEvents)
                  ? loaded.state.npcKnowledge.npcTalkEvents.slice(-100)
                  : [],
              }
            : ensureNpcKnowledge({}),
        coins: Number.isFinite(Number(loaded.state.coins)) ? Math.max(0, Number(loaded.state.coins)) : 50,
        emergencyMealsUsed:
          loaded.state.emergencyMealsUsed && typeof loaded.state.emergencyMealsUsed === 'object'
            ? { ...loaded.state.emergencyMealsUsed }
            : {},
      };
      // Migrate legacy target place IDs cleanly while preserving Cappy's custom places
      if (this.state.target && !findAnyPlace(this.state.target, this.world)) {
        const mapped = normalizePlaceId(this.state.target);
        this.state.target = mapped;
        if (!mapped) {
          this.state.phase = 'idle';
          this.state.action = null;
        }
      }
    } else {
      this.state = createInitialState();
      this.state.likesResetToRealV1 = true;
      this.state.providerMode = 'auto';
      this.state.autoRotationIndex = 0;
      this.state.lastModel = null;
      this.state.lastProvider = null;
      this.state.lastAttempts = [];
      this.state.lastFallbackReason = null;
      this.state.lastAnsweredAt = null;
      this.state.forcedFailStreak = 0;
      this.state.modelStats = createInitialModelStats(tr.date);
      this.state.providerStats = createInitialProviderStats();
      this.state.providerConnections = { ...DEFAULT_PROVIDER_CONNECTIONS };
      this.state.allowedUrls = [];
      this.state.studioSongs = { cappy: [], visitor: [] };
      this.state.creatorLog = [];
      this.state.emergencyMealsUsed = {};
      this.dirty = true;
    }

    if (!this.state.cityDoors || typeof this.state.cityDoors !== 'object') {
      this.state.cityDoors = { nightclubOpen: false, restaurantOpen: false, shopsOpen: false, hotelOpen: false };
    } else {
      this.state.cityDoors = {
        nightclubOpen: Boolean(this.state.cityDoors.nightclubOpen),
        restaurantOpen: Boolean(this.state.cityDoors.restaurantOpen),
        shopsOpen: Boolean(this.state.cityDoors.shopsOpen),
        hotelOpen: Boolean(this.state.cityDoors.hotelOpen),
      };
    }
    ensureNpcState(this.state);

    this.summaryText =
      loaded.summaryText ||
      'CAPPYLORD just woke up in Tunapuna, Trinidad. Viresh Singh (The.Wavelord) is his creator.\nHe has 13 island places plus boats, planes, and trains to City Life Island, and 4 animal friends.';
    this.diaryByDate.set(tr.date, (loaded.diaryEntries || []).slice(-CONFIG.maxDiaryInRam));
    if (Array.isArray(loaded.state?.friends) && loaded.state.friends.length >= 4) {
      this.friends = loaded.state.friends;
    } else {
      this.friends = createInitialFriends(this.state.place);
      if (loaded.state?.friend && typeof loaded.state.friend === 'object') {
        this.friends[0] = { ...this.friends[0], ...loaded.state.friend, id: 'pico', name: 'Pico' };
      }
    }
    this.friend = this.friends[0];
    this.state.friends = this.friends;
    this.state.friend = this.friend;
    if (!this.state.travel || typeof this.state.travel !== 'object') {
      this.state.travel = {
        active: false,
        mode: null,
        fromPlace: this.state.place,
        toPlace: this.state.place,
        fromRegion: getTravelPlaceRegion(this.state.place),
        toRegion: getTravelPlaceRegion(this.state.place),
        startedAt: null,
        startedAtMs: null,
        durationMs: CONFIG.travelDurationMs,
        etaMs: null,
        arrivedAt: null,
        progress: 0,
        phase: 'idle',
        ticketId: null,
        landingAck: null,
        seq: 0,
      };
    } else {
      // Complete any overdue transit (or legacy instant-active state missing etaMs) on boot
      this.syncTravelProgress(Date.now(), tr);
    }
    await getRealTrinidadWeather(tr, true);

    this.resetDailyCountersIfNeeded(tr);
    this.reconcileBuiltWants(tr);

    if (!loaded.state || !loaded.world) {
      this.dirtySummary = !loaded.state;
      this.dirtyWorld = true;
      await this.flushMemory('init: blank-slate CAPPYLORD + Polynesian world.json');
    }

    // Always clear any legacy saved cooldown so Gemini runs freely every tick
    this.state.cooldowns.geminiBlockedUntilMs = 0;
    this.state.cooldowns.consecutiveGeminiErrors = 0;

    const diaryCount = this.getDiaryList(tr.date).length;

    this.ready = true;
    this.lastBootError = null;
    console.log(
      `[CAPPYLORD] booted (Active Seek: OpenRouter->GeminiLow->GeminiHigh->Groq->Mistral) | place=${this.state.place} | phase=${this.state.phase} | ticksAtPlace=${this.state.ticksAtCurrentPlace || 0}/${CONFIG.maxTicksAtPlace} | interests=${this.state.interests.length} | likes=${this.state.likes.length} | asks=${this.state.creatorAsks.length} | diaryToday=${diaryCount} | fakeBrain=${isFakeBrain()} | hasOpenRouterKey=${hasOpenRouterApiKey()} | hasGeminiKey=${hasGeminiApiKey()} | hasGroqKey=${hasGroqApiKey()} | hasMistralKey=${hasMistralApiKey()} | hasCerebrasKey=${hasCerebrasApiKey()} | providerMode=${this.state.providerMode} | lastProvider=${this.state.lastProvider || 'none'} | lastModel=${this.state.lastModel || 'none'} | callsToday=${this.state.counters.geminiCallsToday} (no cap) | branchCreated=${loaded.branchCreated}`
    );

    this.startLoops();
  }

  startLoops() {
    this.stopLoops();

    const runTick = () => {
      this.tick().catch((err) => {
        if (this.state) this.state.lastError = `tick: ${err?.message || 'error'}`;
        console.error('[CAPPYLORD] tick uncaught error:', err?.stack || err?.message || err);
      });
    };

    console.log(
      `[CAPPYLORD] tick loop started | firstTickIn=2s | interval=${Math.round(CONFIG.tickMs / 1000)}s | saveInterval=${Math.round(CONFIG.saveEveryMs / 1000)}s`
    );

    this.bootTickTimer = setTimeout(() => {
      this.bootTickTimer = null;
      runTick();
    }, 2_000);

    this.tickTimer = setInterval(runTick, CONFIG.tickMs);

    this.saveTimer = setInterval(() => {
      if (this.dirty || this.dirtyWorld || this.dirtySummary || this.pendingCreations.length > 0) {
        this.flushMemory('memory: periodic 10m save').catch((err) => {
          console.error('[CAPPYLORD] periodic save failed:', err?.message || err);
        });
      }
    }, CONFIG.saveEveryMs);
  }

  stopLoops() {
    if (this.bootTickTimer) clearTimeout(this.bootTickTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.saveTimer) clearInterval(this.saveTimer);
    this.bootTickTimer = null;
    this.tickTimer = null;
    this.saveTimer = null;
  }

  resetDailyCountersIfNeeded(tr) {
    const c = this.state.counters;
    if (c.geminiCallsDate !== tr.date) {
      c.geminiCallsDate = tr.date;
      c.geminiCallsToday = 0;
    }
    if (c.emailsDate !== tr.date) {
      c.emailsDate = tr.date;
      c.emailsToday = 0;
    }
    this.state.modelStats = resetDailyModelRetirements(this.state.modelStats, tr.date);
  }

  async setProviderConnection(provider, connected) {
    const clean = typeof provider === 'string' ? provider.trim().toLowerCase() : '';
    if (clean !== 'cerebras' && clean !== 'mistral') {
      return { ok: false, error: 'Only cerebras or mistral supports disconnect/reconnect.' };
    }
    const nextConnected = Boolean(connected);
    const conns = normalizeProviderConnections(this.state.providerConnections);
    conns[clean] = nextConnected;
    this.state.providerConnections = conns;

    // If disconnecting while manually locked to that provider/model, safely return to Auto
    const curMode = this.state.providerMode || 'auto';
    const wasLockedToTarget =
      curMode === clean ||
      (clean === 'cerebras' && CEREBRAS_MODELS.includes(curMode)) ||
      (clean === 'mistral' && MISTRAL_MODELS.includes(curMode));
    if (!nextConnected && wasLockedToTarget) {
      this.state.providerMode = 'auto';
    }

    const label = clean === 'cerebras' ? 'Cerebras' : 'Mistral';
    const note = nextConnected
      ? `Reconnected ${label} (last resort · setup active)`
      : `Disconnected ${label} (setup kept · excluded from rotation)`;
    if (clean === 'mistral' && nextConnected && this.state.providerStats?.mistral) {
      this.state.providerStats.mistral.payOnly = false;
      this.state.providerStats.mistral.disabledReason = null;
    }
    this.logEvent(note);
    this.dirty = true;
    await this.flushMemory(`provider_connection: ${note}`);

    return {
      ok: true,
      provider: clean,
      connected: nextConnected,
      providerConnections: conns,
      providerMode: this.state.providerMode || 'auto',
      currentProvider: this.getCurrentProvider(),
      currentModel: this.getCurrentModelLabel(),
      mistralPayOnly: Boolean(this.state.providerStats?.mistral?.payOnly),
      mistralDisabledReason: this.state.providerStats?.mistral?.disabledReason || null,
    };
  }

  async testMistralFree() {
    const probe = await probeMistralFreeModels();
    const conns = normalizeProviderConnections(this.state.providerConnections);
    this.state.providerStats = normalizeProviderStats(this.state.providerStats);
    if (probe.ok && probe.workingModel) {
      this.state.providerStats.mistral.payOnly = false;
      this.state.providerStats.mistral.workingFreeModel = probe.workingModel;
      this.state.providerStats.mistral.disabledReason = null;
      this.state.providerStats.mistral.disabledAt = null;
      conns.mistral = true;
      this.state.providerConnections = conns;
      this.logEvent(probe.message);
    } else if (probe.payOnly) {
      this.state.providerStats.mistral.payOnly = true;
      this.state.providerStats.mistral.workingFreeModel = null;
      this.state.providerStats.mistral.disabledReason = 'Mistral is pay-only, no free model';
      this.state.providerStats.mistral.disabledAt = getTrinidadNow().iso;
      conns.mistral = false;
      this.state.providerConnections = conns;
      if (this.state.providerMode === 'mistral' || MISTRAL_MODELS.includes(this.state.providerMode)) {
        this.state.providerMode = 'auto';
      }
      this.logEvent('Mistral is pay-only, no free model — disconnected');
    } else {
      this.logEvent(`Mistral free check: ${probe.message}`);
    }
    this.dirty = true;
    await this.flushMemory(`mistral_probe: ${probe.message}`);
    return {
      ...probe,
      providerConnections: conns,
      providerMode: this.state.providerMode || 'auto',
      mistralPayOnly: Boolean(this.state.providerStats.mistral.payOnly),
      mistralDisabledReason: this.state.providerStats.mistral.disabledReason || null,
    };
  }

  async setProviderMode(choice) {
    const clean = typeof choice === 'string' ? choice.trim() : '';
    if (!isValidProviderMode(clean)) {
      return { ok: false, error: 'invalid_provider_or_model' };
    }
    const conns = normalizeProviderConnections(this.state.providerConnections);
    const pStats = normalizeProviderStats(this.state.providerStats);
    if ((clean === 'groq' || GROQ_MODELS.includes(clean)) && !hasGroqApiKey()) {
      console.warn(`[CAPPYLORD] rejected switch to "${clean}": No GROQ_API_KEY in Render`);
      return { ok: false, error: 'No GROQ_API_KEY in Render' };
    }
    if ((clean === 'openrouter' || OPENROUTER_MODELS.includes(clean)) && !hasOpenRouterApiKey()) {
      console.warn(`[CAPPYLORD] rejected switch to "${clean}": No OPENROUTER_API_KEY in Render`);
      return { ok: false, error: 'No OPENROUTER_API_KEY in Render' };
    }
    if (clean === 'cerebras' || CEREBRAS_MODELS.includes(clean)) {
      if (!conns.cerebras) {
        console.warn(`[CAPPYLORD] rejected switch to "${clean}": Cerebras is disconnected (setup kept)`);
        return { ok: false, error: 'Cerebras - Disconnected - Setup kept (click Reconnect first)' };
      }
      if (!hasCerebrasApiKey()) {
        console.warn(`[CAPPYLORD] rejected switch to "${clean}": No CEREBRAS_API_KEY in Render`);
        return { ok: false, error: 'No CEREBRAS_API_KEY in Render' };
      }
    }
    if (clean === 'mistral' || MISTRAL_MODELS.includes(clean)) {
      if (pStats.mistral?.payOnly) {
        console.warn(`[CAPPYLORD] rejected switch to "${clean}": Mistral is pay-only, no free model`);
        return { ok: false, error: 'Mistral is pay-only, no free model' };
      }
      if (!conns.mistral) {
        console.warn(`[CAPPYLORD] rejected switch to "${clean}": Mistral is disconnected (setup kept)`);
        return { ok: false, error: 'Mistral - Disconnected - Setup kept (click Reconnect first)' };
      }
      if (!hasMistralApiKey()) {
        console.warn(`[CAPPYLORD] rejected switch to "${clean}": No MISTRAL_API_KEY in Render`);
        return { ok: false, error: 'No MISTRAL_API_KEY in Render' };
      }
    }
    if ((clean === 'gemini' || GEMINI_MODELS.includes(clean)) && !hasGeminiApiKey()) {
      console.warn(`[CAPPYLORD] rejected switch to "${clean}": No GEMINI_API_KEY in Render`);
      return { ok: false, error: 'No GEMINI_API_KEY in Render' };
    }
    const tr = getTrinidadNow();
    const prev = this.state.providerMode || 'auto';
    this.state.providerMode = clean;
    this.state.forcedFailStreak = 0;
    this.dirty = true;

    const isProviderSwitch =
      clean === 'auto' ||
      clean === 'gemini' ||
      clean === 'groq' ||
      clean === 'openrouter' ||
      clean === 'cerebras' ||
      clean === 'mistral';
    const note = isProviderSwitch ? `switched provider to ${clean}` : `switched model to ${clean}`;
    console.log(`[CAPPYLORD] ${note} (from ${prev})`);
    this.pushDiary(tr, {
      place: this.state.place,
      action: isProviderSwitch ? 'switch_provider' : 'switch_model',
      reason: note,
      say: note,
      by: 'viresh',
    });

    await this.flushMemory(`provider: ${note}`);
    return {
      ok: true,
      providerMode: this.state.providerMode,
      providerConnections: conns,
      currentProvider: this.getCurrentProvider(),
      currentModel: this.getCurrentModelLabel(),
      lastProvider: this.state.lastProvider || null,
      lastModel: this.state.lastModel || null,
      lastError: this.state.lastError || null,
      lastFallbackReason: this.state.lastFallbackReason || null,
      lastAttempts: this.state.lastAttempts || [],
      hasGeminiKey: hasGeminiApiKey(),
      hasGroqKey: hasGroqApiKey(),
      hasOpenRouterKey: hasOpenRouterApiKey(),
      hasCerebrasKey: hasCerebrasApiKey(),
      hasMistralKey: hasMistralApiKey(),
      hasGrokKey: hasGrokApiKey(),
      keyNamesPresent: getPresentKeyNames(),
    };
  }

  async suggestVisit(placeInput) {
    const matched = findAnyPlace(placeInput, this.world);
    if (!matched) {
      return { ok: false, error: 'invalid_place' };
    }
    const placeId = matched.id;
    const prompt =
      GENTLE_VISIT_PROMPTS[placeId] ||
      `Do you feel like visiting ${matched.name || placeId.replace(/_/g, ' ')}?`;
    const tr = getTrinidadNow();
    this.state.pendingInvite = {
      place: placeId,
      prompt,
      t: tr.iso,
    };
    this.dirty = true;
    console.log(`[CAPPYLORD] gentle visit invite | place=${placeId} | "${prompt}"`);
    this.pushDiary(tr, {
      place: this.state.place,
      action: 'gentle_invite',
      reason: prompt,
      say: prompt,
      by: 'viresh',
    });
    return { ok: true, pendingInvite: this.state.pendingInvite };
  }

  beginRealTransit({
    fromPlace,
    toPlace,
    mode,
    initiatedBy = 'viresh',
    durationMs = CONFIG.travelDurationMs,
    freeRide = false,
    tr = getTrinidadNow(),
    nowMs = Date.now(),
  }) {
    const prevRegion = getTravelPlaceRegion(fromPlace);
    const nextRegion = getTravelPlaceRegion(toPlace);
    const rideDurationMs = Math.max(5_000, Number(durationMs) || CONFIG.travelDurationMs);
    const prevSeq = Number(this.state.travel?.seq) || 0;
    const ticketId = `${freeRide ? 'free' : 'tkt'}_${nowMs.toString(36).slice(-5)}_${prevSeq + 1}`;

    this.state.travel = {
      active: true,
      mode,
      fromPlace,
      toPlace,
      fromRegion: prevRegion,
      toRegion: nextRegion,
      startedAt: tr.iso,
      startedAtMs: nowMs,
      durationMs: rideDurationMs,
      etaMs: nowMs + rideDurationMs,
      arrivedAt: null,
      progress: 0,
      phase: 'boarding',
      ticketId,
      freeRide: Boolean(freeRide),
      landingAck: null,
      seq: prevSeq + 1,
    };

    const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
    const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
    this.friends = stepFriendsNpc(this.friends, fromPlace, allPlacesNow, envNow, this.state);
    this.state.friends = this.friends;
    this.friend = this.friends[0];
    this.state.friend = this.friend;

    // Immediate onboard crew greeting when ticket starts
    stepCityAndTransitNpcs(this.state, tr);

    const destObj = findAnyPlace(toPlace, this.world);
    const destLabel = destObj?.name || toPlace;
    const secs = Math.round(rideDurationMs / 1000);
    const minsLabel = secs < 60 ? `${secs}s` : `${Math.max(1, Math.round((rideDurationMs / 60_000) * 10) / 10)}m`;
    this.state.action = freeRide
      ? `free rescue ${mode} to ${destLabel}`.slice(0, 46)
      : `boarding ${mode} to ${destLabel}`.slice(0, 46);
    this.state.category = 'explore';
    this.state.target = fromPlace;
    this.state.insideHome = false;
    this.state.pendingReason = freeRide
      ? `Free rescue ${mode} ${ticketId} (0 coins, ~${minsLabel} ride home)`
      : `Ticket ${ticketId} booked (${mode}, ~${minsLabel} journey)`;
    this.state.lastSay = freeRide
      ? `Heading safely home on the free rescue ${mode} (0 coins)!`
      : `All aboard the ${mode}! Bound for ${destLabel}.`;
    this.state.pendingSay = this.state.lastSay;
    this.dirty = true;
    this.logEvent(
      freeRide
        ? `Free rescue ride ${fromPlace} -> ${toPlace} (${mode}, 0 coins, ${minsLabel})`
        : `Booked ${mode} ticket ${fromPlace} -> ${toPlace} (${minsLabel})`
    );
    this.pushDiary(tr, {
      place: fromPlace,
      action: freeRide ? 'free_ride_home' : `ticket_${mode}`,
      reason: freeRide
        ? `${initiatedBy} arranged free rescue ${mode} to ${destLabel} (0 coins, ~${minsLabel})`
        : `${initiatedBy} booked ${mode} ticket to ${destLabel} (~${minsLabel})`,
      say: this.state.lastSay,
      by: initiatedBy,
    });
    return this.state.travel;
  }

  completeTravelArrival(tr = getTrinidadNow(), nowMs = Date.now()) {
    const tState = this.state?.travel;
    if (!tState || !tState.active) return false;
    const destObj = findAnyPlace(tState.toPlace, this.world) || WORLD_PLACES[0];
    const destId = destObj.id;
    const destRegion = getTravelPlaceRegion(destId);
    const mode = tState.mode || 'boat';
    const destWorldLabel =
      destRegion === 'city'
        ? 'City Life Island'
        : destRegion === 'beach_country'
        ? 'Costa Azul'
        : destRegion === 'mountain_country'
        ? 'Andes Ridge'
        : destRegion === 'snow_country'
        ? 'Frosthaven'
        : 'Home Island';
    const countryName = destObj.country || (destRegion === 'island' ? 'Tunapuna, Trinidad' : destWorldLabel);
    const ackLine =
      mode === 'plane'
        ? `I have landed in ${destWorldLabel} at ${destObj.name}!`
        : mode === 'train'
        ? `Train arrived — I have landed in ${destWorldLabel} at ${destObj.name}!`
        : `Boat docked — I have landed in ${destWorldLabel} at ${destObj.name}!`;

    this.state.place = destId;
    this.state.target = destId;
    this.state.insideHome = destId === 'home' && Boolean(this.state.homeDoorOpen);
    this.state.ticksAtCurrentPlace = 1;
    this.state.placeVisits = this.state.placeVisits || {};
    this.state.placeVisits[destId] = (this.state.placeVisits[destId] || 0) + 1;

    const fromRegion = tState.fromRegion || getTravelPlaceRegion(tState.fromPlace);
    const crossedRegion = fromRegion !== destRegion;

    // 1. Passport + stamps (only when arriving in a region outside Home Island)
    this.state.passports = Array.isArray(this.state.passports) ? this.state.passports : [];
    if (destRegion !== 'island' && !this.state.passports.some((p) => p.placeId === destId)) {
      this.state.passports.push({
        placeId: destId,
        name: destObj.name,
        country: countryName,
        mode,
        stampText: `Passport Stamp: ${destObj.name} (${countryName}) via ${mode.toUpperCase()} on ${tr.date}`,
        t: tr.iso,
      });
    }

    // 2. Souvenirs (max 1 souvenir per visited destination country/region, never Home Island)
    this.state.souvenirs = Array.isArray(this.state.souvenirs) ? this.state.souvenirs : [];
    if (destRegion !== 'island' && !this.state.souvenirs.some((s) => s.country === countryName)) {
      this.state.souvenirs.push({
        id: `souv_${destRegion}`,
        name: `${countryName} Keepsake`,
        placeId: destId,
        country: countryName,
        description: `Brought back from ${destObj.name} (${countryName}) after arriving by ${mode}.`,
        t: tr.iso,
      });
    }

    // 3. Travel Journal (recorded cleanly on cross-region trips)
    this.state.travelJournal = Array.isArray(this.state.travelJournal) ? this.state.travelJournal : [];
    if (crossedRegion) {
      const journalText = `Travelled from ${tState.fromPlace} to ${destObj.name} (${countryName}) by ${mode}.`;
      this.state.travelJournal.push({
        placeId: destId,
        name: destObj.name,
        country: countryName,
        text: journalText,
        mode,
        t: tr.iso,
      });
      if (this.state.travelJournal.length > 100) {
        this.state.travelJournal = this.state.travelJournal.slice(-100);
      }
    }

    // 4. Jet lag / tiredness only after real cross-region journey
    if (crossedRegion) {
      this.state.jetLagged = true;
      this.state.needs = this.state.needs || {};
      this.state.needs.energy = Math.max(0.1, (this.state.needs.energy || 0.8) - 0.18);
    }

    // 5. Stamp real got-home time on recent unresolved City Life choice logs (Admin-only record)
    if (destRegion === 'island' && Array.isArray(this.state.behaviorChoicesLog)) {
      for (let i = this.state.behaviorChoicesLog.length - 1; i >= 0; i--) {
        const entry = this.state.behaviorChoicesLog[i];
        if (!entry) continue;
        if (entry.gotHomeTime === 'Still in City Life' || String(entry.gotHomeTime || '').startsWith('Heading home')) {
          entry.gotHomeTime = tr.displayTime || tr.iso;
          break;
        }
      }
      this.state.missedLastTrain = false;
    }

    this.state.travel = {
      ...tState,
      active: false,
      arrivedAt: tr.iso,
      progress: 1,
      phase: 'arrived',
      landingAck: ackLine,
    };

    const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
    const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
    this.friends = stepFriendsNpc(this.friends, destId, allPlacesNow, envNow, this.state);
    this.state.friends = this.friends;
    this.friend = this.friends[0];
    this.state.friend = this.friend;

    // Trigger city local NPC greeting cleanly on arrival in City Life
    stepCityAndTransitNpcs(this.state, tr);

    if (this.world?.memories) {
      this.world.memories.push({
        t: tr.iso,
        place: destId,
        note: `${ackLine} (${mode} from ${tState.fromPlace})`.slice(0, 180),
      });
      if (this.world.memories.length > 200) this.world.memories = this.world.memories.slice(-200);
      this.dirtyWorld = true;
    }

    const arrivalSay = crossedRegion
      ? `${ackLine} Phew, that trip made me a bit tired — I should rest soon.`
      : ackLine;
    this.state.action = crossedRegion
      ? `landed at ${destObj.name} (tired)`.slice(0, 46)
      : `landed at ${destObj.name}`.slice(0, 46);
    this.state.lastAction = this.state.action;
    this.state.category = 'explore';
    this.state.pendingReason = `Landed at ${destObj.name} via ${mode}`;
    this.state.lastSay = arrivalSay;
    this.state.pendingSay = arrivalSay;
    this.recordSay(arrivalSay);
    this.dirty = true;
    this.logEvent(`Landed via ${mode} at ${destObj.name}${crossedRegion ? ' [Jet-lagged]' : ''}`);
    this.pushDiary(tr, {
      place: destId,
      action: crossedRegion ? `landed_${mode}_jetlag` : `landed_${mode}`,
      reason: `Completed ${mode} journey from ${tState.fromPlace} -> ${destId}`,
      say: arrivalSay,
      by: 'system',
    });
    return true;
  }

  syncTravelProgress(nowMs = Date.now(), tr = getTrinidadNow(new Date(nowMs))) {
    const tState = this.state?.travel;
    if (!tState || !tState.active) return { inTransit: false, arrivedJustNow: false };

    if (!Number.isFinite(tState.etaMs) || !Number.isFinite(tState.startedAtMs)) {
      this.completeTravelArrival(tr, nowMs);
      return { inTransit: false, arrivedJustNow: true };
    }

    const dur = Math.max(1000, Number(tState.durationMs) || CONFIG.travelDurationMs);
    const rawProg = (nowMs - tState.startedAtMs) / dur;
    const progress = Math.max(0, Math.min(1, Math.round(rawProg * 1000) / 1000));
    tState.progress = progress;
    tState.phase =
      progress < 0.14 ? 'boarding' : progress < 0.80 ? 'en_route' : progress < 1 ? 'landing' : 'arrived';

    if (nowMs >= tState.etaMs) {
      this.completeTravelArrival(tr, nowMs);
      return { inTransit: false, arrivedJustNow: true };
    }
    return { inTransit: true, arrivedJustNow: false };
  }

  async travelToPlace(placeInput, modeInput = null) {
    const nowMs = Date.now();
    const tr = getTrinidadNow(new Date(nowMs));
    this.syncTravelProgress(nowMs, tr);

    if (this.state.travel?.active) {
      const remSec = Math.max(1, Math.ceil((this.state.travel.etaMs - nowMs) / 1000));
      return {
        ok: false,
        error: `Already in transit by ${this.state.travel.mode} (${remSec}s left). No teleporting or skipping mid-journey!`,
      };
    }

    const matched = findAnyPlace(placeInput, this.world);
    if (!matched) {
      return { ok: false, error: 'invalid_place' };
    }
    const prevPlace = this.state.place;
    const prevRegion = getTravelPlaceRegion(prevPlace);
    const nextRegion = getTravelPlaceRegion(matched.id);
    const chosenMode =
      TRAVEL_MODES.includes(String(modeInput || '').trim().toLowerCase())
        ? String(modeInput).trim().toLowerCase()
        : getRecommendedTravelMode(prevPlace, matched.id) || (prevRegion !== nextRegion ? 'boat' : null);

    if (prevRegion !== nextRegion) {
      const modeFinal = chosenMode || 'boat';
      const ticketCost = getTicketCost(modeFinal);
      const coinsNow = Number.isFinite(Number(this.state.coins)) ? Math.max(0, Number(this.state.coins)) : ECONOMY.STARTING_COINS;
      if (coinsNow < ticketCost) {
        return {
          ok: false,
          error: `Need ${ticketCost} coins for a ${modeFinal} ticket (have ${coinsNow}). Save coins or play music at Busker Corner (+${ECONOMY.BUSK_REWARD} coins).`,
          coins: coinsNow,
          ticketCost,
        };
      }
      this.state.coins = coinsNow - ticketCost;
      const travelRecord = this.beginRealTransit({
        fromPlace: prevPlace,
        toPlace: matched.id,
        mode: modeFinal,
        initiatedBy: 'viresh',
        tr,
        nowMs,
      });
      await this.flushMemory(`ticket: ${modeFinal} to ${matched.id} (-${ticketCost} coins)`);
      return {
        ok: true,
        inTransit: true,
        ticketCost,
        coins: this.state.coins,
        place: this.state.place,
        travel: travelRecord,
        friends: this.friends,
        state: this.getPublicState('admin'),
      };
    }

    // Same-region local walk (Island <-> Island OR City <-> City)
    this.state.place = matched.id;
    this.state.target = matched.id;
    this.state.insideHome = matched.id === 'home' && Boolean(this.state.homeDoorOpen);
    this.state.ticksAtCurrentPlace = 1;
    this.state.placeVisits = this.state.placeVisits || {};
    this.state.placeVisits[matched.id] = (this.state.placeVisits[matched.id] || 0) + 1;

    const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
    const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
    this.friends = stepFriendsNpc(this.friends, matched.id, allPlacesNow, envNow, this.state);
    this.state.friends = this.friends;
    this.friend = this.friends[0];
    this.state.friend = this.friend;
    if (nextRegion === 'city') stepCityAndTransitNpcs(this.state, tr);

    this.state.action = `walk to ${matched.name}`.slice(0, 46);
    this.state.category = 'explore';
    this.state.pendingReason = `Viresh guided walk to ${matched.name}`;
    this.state.lastError = null;
    this.dirty = true;
    this.logEvent(`Walked locally to ${matched.name}`);
    this.pushDiary(tr, {
      place: matched.id,
      action: 'go_to',
      reason: `Walked from ${prevPlace} -> ${matched.id}`,
      say: `Arrived at ${matched.name}.`,
      by: 'viresh',
    });

    await this.flushMemory(`walk: ${matched.id}`);
    return {
      ok: true,
      inTransit: false,
      place: matched.id,
      travel: this.state.travel,
      friends: this.friends,
      state: this.getPublicState('admin'),
    };
  }

  async talkToWorldNpc(npcId, message = '', { role = 'guest', guestName = 'Friend' } = {}) {
    if (!this.state) return { ok: false, error: 'not_ready' };
    const tr = getTrinidadNow();
    const speaker = role === 'admin' ? 'Viresh' : this.sanitizeGuestName(guestName);
    const res = talkToNpc({ state: this.state, npcId, message, speaker, tr });
    if (!res.ok) return res;
    this.dirty = true;
    this.logEvent(`NPC ${res.npc.name}: "${res.reply.text.slice(0, 70)}"`);
    return {
      ...res,
      npcs: getActiveNpcsAtCurrentScene(this.state),
      recentNpcDialogue: (this.state.npcLog || []).slice(-20).reverse(),
    };
  }

  async setCityDoor(doorKey, openState = null) {
    if (!this.state) return { ok: false, error: 'not_ready' };
    if (!['nightclubOpen', 'restaurantOpen', 'shopsOpen', 'hotelOpen'].includes(doorKey)) {
      return { ok: false, error: 'invalid_city_door' };
    }
    if (!this.state.cityDoors || typeof this.state.cityDoors !== 'object') {
      this.state.cityDoors = { nightclubOpen: false, restaurantOpen: false, shopsOpen: false, hotelOpen: false };
    }
    const nextVal = typeof openState === 'boolean' ? openState : !Boolean(this.state.cityDoors[doorKey]);
    this.state.cityDoors[doorKey] = nextVal;
    this.dirty = true;
    const tr = getTrinidadNow();
    this.pushDiary(tr, {
      place: this.state.place,
      action: nextVal ? 'open_city_door' : 'close_city_door',
      reason: `Door ${doorKey} set to ${nextVal ? 'open' : 'closed'}`,
      say: nextVal ? 'door clicked open' : 'door clicked shut',
      by: 'system',
    });
    return { ok: true, cityDoors: this.state.cityDoors };
  }

  async rideCityTaxi(destPlaceInput) {
    if (!this.state) return { ok: false, error: 'not_ready' };
    if (this.state.travel?.active) {
      return { ok: false, error: 'Cannot hail taxi while travelling across the sea!' };
    }
    if (getTravelPlaceRegion(this.state.place) !== 'city') {
      return { ok: false, error: 'Yellow taxis only operate inside City Life Island.' };
    }
    const matched = findAnyPlace(destPlaceInput, this.world);
    if (!matched || getTravelPlaceRegion(matched.id) !== 'city') {
      return { ok: false, error: 'Choose a destination on City Life Island.' };
    }
    const taxiCost = this.state.missedLastTrain ? ECONOMY.MISSED_TRAIN_TAXI_SURCHARGE : ECONOMY.TAXI_COST;
    const coinsNow = Number.isFinite(Number(this.state.coins)) ? Math.max(0, Number(this.state.coins)) : ECONOMY.STARTING_COINS;
    if (coinsNow < taxiCost) {
      return {
        ok: false,
        error: `Need ${taxiCost} coins for a yellow taxi (have ${coinsNow}). Walk or play music at Busker Corner (+${ECONOMY.BUSK_REWARD} coins).`,
        coins: coinsNow,
      };
    }
    this.state.coins = coinsNow - taxiCost;
    const tr = getTrinidadNow();
    const prev = this.state.place;
    this.state.place = matched.id;
    this.state.target = matched.id;
    this.state.ticksAtCurrentPlace = 1;
    this.state.placeVisits = this.state.placeVisits || {};
    this.state.placeVisits[matched.id] = (this.state.placeVisits[matched.id] || 0) + 1;

    const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
    const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
    this.friends = stepFriendsNpc(this.friends, matched.id, allPlacesNow, envNow, this.state);
    this.state.friends = this.friends;
    this.friend = this.friends[0];
    this.state.friend = this.friend;
    talkToNpc({ state: this.state, npcId: 'driver_sam', message: `Take us to ${matched.name}!`, speaker: 'taxi', tr });

    this.state.action = `taxi to ${matched.name}`.slice(0, 46);
    this.state.category = 'explore';
    this.state.lastSay = `Hopped in a yellow cab to ${matched.name} (-${taxiCost} coins, ${this.state.coins} left)!`;
    this.dirty = true;
    this.logEvent(`Taxi ride: ${prev} -> ${matched.id} (-${taxiCost} coins)`);
    return {
      ok: true,
      place: matched.id,
      coins: this.state.coins,
      taxiCost,
      state: this.getPublicState('admin'),
    };
  }

  async respondToProposal(decisionInput) {
    const action = String(decisionInput || '').trim().toLowerCase();
    if (action !== 'yes' && action !== 'no') {
      return { ok: false, error: 'invalid_action' };
    }
    const pending = this.world?.pendingProposal;
    if (!pending) {
      return { ok: false, error: 'no_pending_proposal' };
    }
    const tr = getTrinidadNow();
    const label = pending.name || pending.direction || pending.tool;

    if (action === 'yes') {
      pending.status = 'approved';
      pending.approvedAt = tr.iso;
      this.state.approvedProposal = { ...pending };
      this.dirty = true;
      this.dirtyWorld = true;
      this.pushDiary(tr, {
        place: this.state.place,
        action: 'proposal_approved',
        reason: `Viresh approved ${pending.tool}: ${label}`,
        say: `excited to build ${label} on my next tick!`,
        by: 'viresh',
      });
      await this.flushMemory(`proposal: approved ${pending.tool} (${label})`);
      return { ok: true, status: 'approved', proposal: this.state.approvedProposal };
    }

    this.world.pendingProposal = null;
    this.state.approvedProposal = null;
    this.world.updatedAt = tr.iso;
    this.dirty = true;
    this.dirtyWorld = true;
    this.pushDiary(tr, {
      place: this.state.place,
      action: 'proposal_declined',
      reason: `Viresh said no to ${pending.tool}: ${label}`,
      say: `okay, keeping the island cozy as it is`,
      by: 'viresh',
    });
    await this.flushMemory(`proposal: declined ${pending.tool} (${label})`);
    return { ok: true, status: 'declined' };
  }

  async executeApprovedProposalIfReady(tr) {
    const approved = this.state?.approvedProposal;
    if (!approved || !this.world) return false;

    this.state.approvedProposal = null;
    this.world.pendingProposal = null;

    let res = { ok: false, error: 'unknown_tool' };
    if (approved.tool === 'create_place') {
      res = applyCreatePlace(this.world, approved, tr);
    } else if (approved.tool === 'expand_map') {
      res = applyExpandMap(this.world, approved, tr);
    }

    this.dirty = true;
    this.dirtyWorld = true;

    if (res.ok) {
      const builtLabel = res.place ? res.place.name : res.log;
      console.log(`[CAPPYLORD] WORLD EXPANDED | ${res.log}`);
      this.pushDiary(tr, {
        place: res.place?.id || this.state.place,
        action: approved.tool,
        reason: `Built ${builtLabel} at ${res.place?.connectsToName || res.place?.connectsTo || 'island'}`.slice(0, 120),
        say: `Built ${builtLabel} at ${res.place?.connectsToName || res.place?.connectsTo || 'island'}`.slice(0, 140),
        by: 'world_tools',
      });
      if (res.place) {
        this.state.placeVisits = this.state.placeVisits || {};
        this.state.placeVisits[res.place.id] = (this.state.placeVisits[res.place.id] || 0) + 1;
        // Mark any matching "Build <Name>" want as done now that the place actually exists in world.json
        const lowerBuilt = String(res.place.name || '').toLowerCase();
        for (const w of [...(this.state.wants || [])]) {
          if (String(w.text || '').toLowerCase().includes(lowerBuilt)) {
            this.completeWantById(w.id, tr, 'world_tools');
          }
        }
      }
      await this.flushMemory(`world: ${res.log}`);
      return true;
    }

    this.pushDiary(tr, {
      place: this.state.place,
      action: 'proposal_skipped',
      reason: `Could not execute ${approved.tool}: ${res.error || 'skipped'}`,
      say: '...',
      by: 'world_tools',
    });
    await this.flushMemory(`world: skipped ${approved.tool}`);
    return false;
  }

  getCurrentProvider() {
    if (
      this.state.lastProvider === 'gemini' ||
      this.state.lastProvider === 'groq' ||
      this.state.lastProvider === 'openrouter' ||
      this.state.lastProvider === 'cerebras' ||
      this.state.lastProvider === 'mistral' ||
      this.state.lastProvider === 'fallback'
    ) {
      return this.state.lastProvider;
    }
    const mode = this.state.providerMode || 'auto';
    const conns = normalizeProviderConnections(this.state.providerConnections);
    if (mode === 'openrouter' || OPENROUTER_MODELS.includes(mode)) return 'openrouter';
    if (mode === 'gemini' || GEMINI_MODELS.includes(mode)) return 'gemini';
    if (mode === 'groq' || GROQ_MODELS.includes(mode)) return 'groq';
    if (mode === 'mistral' || MISTRAL_MODELS.includes(mode)) return 'mistral';
    if (mode === 'cerebras' || CEREBRAS_MODELS.includes(mode)) return 'cerebras';
    if (hasOpenRouterApiKey()) return 'openrouter';
    if (hasGeminiApiKey()) return 'gemini';
    if (hasGroqApiKey()) return 'groq';
    if (conns.mistral && !this.state.providerStats?.mistral?.payOnly && hasMistralApiKey()) return 'mistral';
    return 'fallback';
  }

  getCurrentModelLabel() {
    if (this.state.lastModel) return this.state.lastModel;
    const mode = this.state.providerMode || 'auto';
    const conns = normalizeProviderConnections(this.state.providerConnections);
    if (
      GEMINI_MODELS.includes(mode) ||
      GROQ_MODELS.includes(mode) ||
      OPENROUTER_MODELS.includes(mode) ||
      CEREBRAS_MODELS.includes(mode) ||
      MISTRAL_MODELS.includes(mode)
    ) {
      return mode;
    }
    if (mode === 'openrouter') return OPENROUTER_AUTO_MODELS[0];
    if (mode === 'gemini') return GEMINI_MODELS[0];
    if (mode === 'groq') return GROQ_AUTO_MODELS[0];
    if (mode === 'mistral') return this.state.providerStats?.mistral?.workingFreeModel || MISTRAL_MODELS[0];
    if (mode === 'cerebras') return CEREBRAS_MODELS[0];
    if (hasOpenRouterApiKey()) return OPENROUTER_AUTO_MODELS[0];
    if (hasGeminiApiKey()) return GEMINI_MODELS[0];
    if (hasGroqApiKey()) return GROQ_AUTO_MODELS[0];
    if (conns.mistral && !this.state.providerStats?.mistral?.payOnly && hasMistralApiKey()) {
      return this.state.providerStats?.mistral?.workingFreeModel || MISTRAL_MODELS[0];
    }
    return 'fallback';
  }

  getDiaryList(date) {
    if (!this.diaryByDate.has(date)) this.diaryByDate.set(date, []);
    return this.diaryByDate.get(date);
  }

  pushDiary(tr, entry) {
    const record = {
      t: tr.iso,
      place: entry.place,
      action: entry.action,
      category: entry.category || null,
      reason: String(entry.reason || '').slice(0, 180),
      say: String(entry.say || '').slice(0, 800),
      reflection: entry.reflection ? String(entry.reflection).slice(0, 240) : null,
      learned: entry.learned ? String(entry.learned).slice(0, 160) : null,
      by: entry.by,
      needs: { ...this.state.needs },
    };
    const list = this.getDiaryList(tr.date);
    list.push(record);
    if (list.length > CONFIG.maxDiaryInRam) list.splice(0, list.length - CONFIG.maxDiaryInRam);
    this.dirty = true;
    return record;
  }

  recordSay(say) {
    const clean = String(say || '').trim().slice(0, 800);
    if (!clean) return;
    this.state.lastSay = clean;
    if (clean !== '...') {
      this.state.recentSays = [...(this.state.recentSays || []), clean].slice(-CONFIG.maxRecentSays);
    }
  }

  pruneStaleWants(nowMs) {
    const staleMs = CONFIG.wantStaleDays * 24 * 60 * 60_000;
    const keep = [];
    for (const w of this.state.wants || []) {
      if (w.core || w.manualOnly || w.kind === 'ask_creator') {
        keep.push(w);
        continue;
      }
      const lastMs = Date.parse(w.lastProgressAt || w.createdAt || '') || nowMs;
      if (nowMs - lastMs >= staleMs) {
        this.dirty = true;
        continue;
      }
      keep.push(w);
    }
    this.state.wants = keep;
  }

  normalizeAskStatus(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'done' || s === 'answered') return 'done';
    if (s === 'skipped' || s === 'skip') return 'skipped';
    return 'pending';
  }

  normalizeCreatorAskEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = String(raw.id || '').trim();
    const text = String(raw.text || '').trim();
    if (!id || !text) return null;
    const status = this.normalizeAskStatus(raw.status);
    return {
      ...raw,
      id,
      text,
      place: raw.place || 'home',
      t: raw.t || new Date().toISOString(),
      status,
      answerText: typeof raw.answerText === 'string' ? raw.answerText : '',
      draftAnswer: typeof raw.draftAnswer === 'string' ? raw.draftAnswer : '',
      answeredBy: typeof raw.answeredBy === 'string' ? raw.answeredBy : raw.completedBy || null,
      answeredAt: raw.answeredAt || null,
      skippedAt: raw.skippedAt || null,
      completedAt: raw.completedAt || null,
      updatedAt: raw.updatedAt || raw.t || null,
    };
  }

  recordCreatorAsk(text, tr) {
    const clean = typeof text === 'string' ? text.trim().slice(0, 200) : '';
    if (!clean) return false;
    const lower = clean.toLowerCase();
    const existsInAsks = (this.state.creatorAsks || []).some(
      (a) => String(a.text || '').toLowerCase() === lower
    );
    const existsInWants = (this.state.wants || []).some(
      (w) => String(w.text || '').toLowerCase() === lower
    );
    if (existsInAsks || existsInWants) return false;

    const id = `ask_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const askEntry = this.normalizeCreatorAskEntry({
      id,
      text: clean,
      place: this.state.place,
      t: tr.iso,
      status: 'pending',
    });
    this.state.creatorAsks = [...(this.state.creatorAsks || []), askEntry];

    // Also store in searchable Creator Log forever (never deleted)
    this.appendCreatorLog(
      {
        id,
        sender: 'cappy',
        senderName: 'CAPPYLORD',
        kind: 'question',
        text: clean,
        status: 'unread',
      },
      tr
    );

    // Mirror into Wants tab when space allows (no longer gates saving or Done!)
    if ((this.state.wants || []).length < CONFIG.maxWants) {
      this.state.wants.push({
        id,
        text: `Ask creator: ${clean}`.slice(0, 100),
        kind: 'ask_creator',
        progress: 0,
        goal: 1,
        importance: 0.9,
        manualOnly: true,
        core: false,
        createdAt: tr.iso,
        lastProgressAt: tr.iso,
      });
    }
    this.dirty = true;
    console.log(`[CAPPYLORD] CREATOR ASK recorded | id=${id} | total=${this.state.creatorAsks.length} | text="${clean}"`);
    return true;
  }

  markCreatorSeen() {
    this.lastCreatorSeenMs = Date.now();
  }

  markGuestSeen(rawName) {
    const name = this.sanitizeGuestName(rawName);
    this.lastGuestSeen = { name, atMs: Date.now() };
    return name;
  }

  sanitizeGuestName(rawName) {
    const stripped = typeof rawName === 'string'
      ? rawName.replace(/[^a-zA-Z0-9 ._-]+/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 28)
      : '';
    if (!stripped) return 'Friend';
    const norm = stripped.replace(/[_.-]+/g, ' ');
    if (/(viresh|wavelord|creator|admin|owner|developer)/i.test(norm)) {
      return 'Guest Friend';
    }
    return stripped;
  }

  getCreatorStatus() {
    if (this.telemetry?.viewer?.active) {
      return 'Viresh is here with me (watching in Explore)';
    }
    const nowMs = Date.now();
    const elapsedMs = nowMs - (this.lastCreatorSeenMs || 0);
    if (this.lastCreatorSeenMs > 0 && elapsedMs < 3 * 60_000) {
      return 'Viresh is online / watching';
    }
    if (this.lastGuestSeen && nowMs - this.lastGuestSeen.atMs < 3 * 60_000) {
      return `Guest ${this.lastGuestSeen.name} is visiting (Viresh is away)`;
    }
    return 'Viresh is away';
  }

  async receiveTalkMessage(rawMessage, options = {}) {
    const isAdmin = options.role === 'admin';
    const maxChars = isAdmin ? ADMIN_TALK_MAX_CHARS : GUEST_TALK_MAX_CHARS;
    const normalizedRaw = typeof rawMessage === 'string'
      ? rawMessage.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
      : '';
    if (!normalizedRaw) return { ok: false, error: 'Message cannot be empty.' };

    const originalLength = normalizedRaw.length;
    const truncated = originalLength > maxChars;
    const clean = truncated ? normalizedRaw.slice(0, maxChars) : normalizedRaw;
    const partsCount = isAdmin ? splitLongTextIntoChunks(clean, LLM_CHUNK_CHARS).length : 1;
    const warning = truncated
      ? `Message truncated (${originalLength.toLocaleString()} → ${clean.length.toLocaleString()} chars max for ${isAdmin ? 'Admin' : 'Guest'}).`
      : null;

    const guestName = isAdmin ? null : this.sanitizeGuestName(options.guestName);
    if (isAdmin) {
      this.markCreatorSeen();
    } else {
      this.markGuestSeen(guestName);
    }

    const adminUrls = isAdmin ? extractUrlsFromText(clean) : [];
    if (adminUrls.length > 0) {
      const existing = Array.isArray(this.state.allowedUrls) ? this.state.allowedUrls : [];
      const merged = [...existing];
      for (const u of adminUrls) {
        if (!merged.includes(u)) merged.push(u);
      }
      this.state.allowedUrls = merged.slice(-50);
    }

    const tr = getTrinidadNow();
    const id = `msg_${Date.now().toString(36)}`;
    const entry = isAdmin
      ? {
          id,
          from: 'viresh',
          speaker: 'creator_Viresh (admin)',
          senderName: 'Viresh',
          text: clean,
          ...(adminUrls.length > 0 ? { urls: adminUrls } : {}),
          ...(partsCount > 1 ? { totalParts: partsCount } : {}),
          ...(truncated ? { truncated: true, originalLength } : {}),
          t: tr.iso,
          seenByCappy: false,
        }
      : {
          id,
          from: 'guest',
          speaker: 'guest',
          guestName,
          senderName: guestName,
          text: clean,
          ...(truncated ? { truncated: true, originalLength } : {}),
          t: tr.iso,
          seenByCappy: false,
        };
    this.state.talkMessages = [...(this.state.talkMessages || []), entry].slice(-50);
    this.appendCreatorLog({
      id,
      sender: isAdmin ? 'creator_viresh' : 'guest',
      senderName: isAdmin ? 'Viresh' : guestName,
      kind: 'message',
      text: clean,
      mediaUrl: adminUrls[0] || null,
      status: 'unread',
    }, tr);
    const memoryLine = isAdmin
      ? `Creator Viresh said: "${clean}"`.slice(0, 1000)
      : `Guest ${guestName} said: "${clean}"`.slice(0, 1000);

    if (this.world) {
      this.world.memories = [
        ...(this.world.memories || []),
        {
          t: tr.iso,
          place: this.state.place,
          type: isAdmin ? 'creator_message' : 'guest_message',
          note: memoryLine,
        },
      ].slice(-200);
      this.world.updatedAt = tr.iso;
      this.dirtyWorld = true;
    }
    this.dirty = true;
    this.pushDiary(tr, {
      place: this.state.place,
      action: isAdmin ? 'creator_talk' : 'guest_talk',
      reason: isAdmin ? 'Viresh sent a message' : `Guest ${guestName} sent a message`,
      say: isAdmin
        ? `Viresh said: "${clean.slice(0, 140)}${clean.length > 140 ? '…' : ''}"`
        : `Guest ${guestName} said: "${clean.slice(0, 120)}${clean.length > 120 ? '…' : ''}"`,
      by: isAdmin ? 'viresh' : 'guest',
    });
    this.logEvent(
      isAdmin
        ? `Talk from Creator Viresh (${clean.length} chars${partsCount > 1 ? `, ${partsCount} parts` : ''}${adminUrls.length > 0 ? `, ${adminUrls.length} link(s)` : ''}${truncated ? ' TRUNCATED' : ''})`
        : `Talk from Guest ${guestName} (${clean.length} chars${truncated ? ' TRUNCATED' : ''})`
    );
    await this.flushMemory(isAdmin ? 'talk: creator message' : `talk: guest ${guestName}`);
    return {
      ok: true,
      message: entry,
      truncated,
      originalLength,
      savedLength: clean.length,
      partsCount,
      warning,
      talkMessages: (this.state.talkMessages || []).slice(-40),
      creatorStatus: this.getCreatorStatus(),
    };
  }

  async addCreatorNote(rawType, rawText, options = {}) {
    const isAdmin = options.role === 'admin';
    const maxChars = isAdmin ? ADMIN_NOTE_MAX_CHARS : GUEST_NOTE_MAX_CHARS;
    const guestName = isAdmin ? null : this.sanitizeGuestName(options.guestName);
    const type = isAdmin
      ? String(rawType || '').trim().toLowerCase() === 'reminder'
        ? 'reminder'
        : 'note'
      : 'guest_note';
    const normalizedRaw = typeof rawText === 'string'
      ? rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
      : '';
    if (!normalizedRaw) return { ok: false, error: 'Note text cannot be empty.' };

    const originalLength = normalizedRaw.length;
    const truncated = originalLength > maxChars;
    const clean = truncated ? normalizedRaw.slice(0, maxChars) : normalizedRaw;
    const warning = truncated
      ? `Note truncated (${originalLength.toLocaleString()} → ${clean.length.toLocaleString()} chars max for ${isAdmin ? 'Admin' : 'Guest'}).`
      : null;

    if (isAdmin) {
      this.markCreatorSeen();
    } else {
      this.markGuestSeen(guestName);
    }

    const adminNoteUrls = isAdmin ? extractUrlsFromText(clean) : [];
    if (adminNoteUrls.length > 0) {
      const existing = Array.isArray(this.state.allowedUrls) ? this.state.allowedUrls : [];
      const merged = [...existing];
      for (const u of adminNoteUrls) {
        if (!merged.includes(u)) merged.push(u);
      }
      this.state.allowedUrls = merged.slice(-50);
    }

    const tr = getTrinidadNow();
    const id = `note_${Date.now().toString(36)}`;
    const storedText = isAdmin
      ? clean
      : /^guest\s+/i.test(clean)
      ? clean
      : `Guest ${guestName}: ${clean}`.slice(0, maxChars + 40);
    const note = {
      id,
      type,
      from: isAdmin ? 'viresh' : 'guest',
      guestName: guestName || undefined,
      text: storedText,
      ...(adminNoteUrls.length > 0 ? { urls: adminNoteUrls } : {}),
      ...(truncated ? { truncated: true, originalLength } : {}),
      t: tr.iso,
      status: 'unread',
      readAt: null,
    };
    this.state.creatorNotes = [...(this.state.creatorNotes || []), note].slice(-40);
    this.appendCreatorLog({
      id,
      sender: isAdmin ? 'creator_viresh' : 'guest',
      senderName: isAdmin ? 'Viresh' : guestName,
      kind: type === 'reminder' ? 'reminder' : 'note',
      text: storedText,
      mediaUrl: adminNoteUrls[0] || null,
      status: 'unread',
    }, tr);
    if (this.world) {
      this.world.memories = [
        ...(this.world.memories || []),
        {
          t: tr.iso,
          place: this.state.place,
          type: isAdmin ? 'creator_note' : 'guest_note',
          note: (isAdmin ? `Creator ${type}: "${clean}"` : storedText).slice(0, 1000),
        },
      ].slice(-200);
      this.world.updatedAt = tr.iso;
      this.dirtyWorld = true;
    }
    this.dirty = true;
    this.pushDiary(tr, {
      place: this.state.place,
      action: isAdmin ? (type === 'reminder' ? 'creator_reminder' : 'creator_note') : 'guest_note',
      reason: isAdmin ? `Viresh left a ${type}` : `Guest ${guestName} left a note`,
      say: isAdmin
        ? `${type === 'reminder' ? 'Reminder' : 'Note'} from Viresh: ${clean.slice(0, 140)}${clean.length > 140 ? '…' : ''}`
        : storedText.slice(0, 120),
      by: isAdmin ? 'viresh' : 'guest',
    });
    this.logEvent(isAdmin ? `Creator ${type} saved (${clean.length} chars${truncated ? ' TRUNCATED' : ''})` : `Guest note from ${guestName}`);
    await this.flushMemory(isAdmin ? `note: creator ${type}` : `note: guest ${guestName}`);
    return {
      ok: true,
      note,
      truncated,
      originalLength,
      savedLength: clean.length,
      warning,
      creatorNotes: (this.state.creatorNotes || []).slice(-40),
    };
  }

  appendCreatorLog(entry = {}, tr = getTrinidadNow()) {
    if (!this.state) return null;
    if (!Array.isArray(this.state.creatorLog)) this.state.creatorLog = [];
    const rec = {
      id: String(entry.id || `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
      timestamp: new Date().toISOString(),
      timestampAst: tr.iso,
      sender: entry.sender || 'creator_viresh',
      senderName: entry.senderName || 'Viresh',
      kind: entry.kind || 'note',
      text: String(entry.text || '').slice(0, ADMIN_TALK_MAX_CHARS),
      mediaDescription: entry.mediaDescription ? String(entry.mediaDescription).slice(0, 2000) : null,
      mediaUrl: entry.mediaUrl ? String(entry.mediaUrl).slice(0, 2048) : null,
      mediaMeta: entry.mediaMeta || null,
      status: entry.status === 'read' ? 'read' : 'unread',
      readAt: entry.readAt || null,
      repliedAt: entry.repliedAt || null,
      replyText: entry.replyText ? String(entry.replyText).slice(0, 1200) : null,
      providerUsed: this.state.lastProvider || this.state.providerMode || 'auto',
    };
    // Never delete Cappy's questions from the searchable log; keep up to 1000 non-question entries
    const combined = [...this.state.creatorLog, rec];
    const questions = combined.filter((e) => e && e.kind === 'question');
    const others = combined.filter((e) => e && e.kind !== 'question').slice(-1000);
    this.state.creatorLog = [...questions, ...others].sort((a, b) =>
      String(a.timestamp || '').localeCompare(String(b.timestamp || ''))
    );
    this.dirty = true;
    return rec;
  }

  getUnreadCreatorLogEntries() {
    if (!Array.isArray(this.state?.creatorLog)) return [];
    return this.state.creatorLog.filter((e) => e && e.sender === 'creator_viresh' && e.status === 'unread');
  }

  getRecentMediaObservations() {
    if (!Array.isArray(this.state?.creatorLog)) return [];
    const mediaKinds = new Set(['screenshot', 'image_url', 'video', 'audio', 'link']);
    return this.state.creatorLog.filter((e) => e && mediaKinds.has(e.kind) && e.mediaDescription).slice(-8);
  }

  searchCreatorLog({ q = '', kind = 'all', status = 'all', limit = 120 } = {}) {
    const all = Array.isArray(this.state?.creatorLog) ? [...this.state.creatorLog] : [];
    const needle = String(q || '').trim().toLowerCase();
    const kindFilter = String(kind || 'all').trim().toLowerCase();
    const statusFilter = String(status || 'all').trim().toLowerCase();
    const mediaKinds = new Set(['screenshot', 'image_url', 'video', 'audio', 'link']);

    return all
      .filter((e) => {
        if (!e) return false;
        if (kindFilter === 'media' && !mediaKinds.has(e.kind)) return false;
        if (kindFilter === 'notes' && e.kind !== 'note' && e.kind !== 'reminder') return false;
        if (kindFilter === 'talk' && e.kind !== 'message' && e.kind !== 'reply') return false;
        if (kindFilter === 'questions' && e.kind !== 'question') return false;
        if (kindFilter !== 'all' && kindFilter !== 'media' && kindFilter !== 'notes' && kindFilter !== 'talk' && kindFilter !== 'questions' && e.kind !== kindFilter) {
          return false;
        }
        if (statusFilter === 'unread' && e.status !== 'unread') return false;
        if (statusFilter === 'read' && e.status !== 'read') return false;
        if (needle) {
          const hay = [
            e.text,
            e.mediaDescription,
            e.mediaUrl,
            e.replyText,
            e.senderName,
            e.kind,
            e.timestampAst,
            e.timestamp,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      })
      .reverse()
      .slice(0, Math.max(1, Math.min(2000, Number(limit) || 120)));
  }

  async ingestMediaForCappy(payload, { role = 'guest', guestName = 'Friend' } = {}) {
    const isAdmin = role === 'admin';
    const cleanGuest = isAdmin ? null : this.sanitizeGuestName(guestName);
    if (isAdmin) this.markCreatorSeen();
    else this.markGuestSeen(cleanGuest);

    const tr = getTrinidadNow();
    const res = await ingestMediaPayload(payload, this.state);
    if (!res.ok) {
      return res;
    }

    const mediaUrl = res.url ? normalizeHttpUrl(res.url) : null;
    if (isAdmin && mediaUrl) {
      const existing = Array.isArray(this.state.allowedUrls) ? this.state.allowedUrls : [];
      if (!existing.includes(mediaUrl)) {
        this.state.allowedUrls = [...existing, mediaUrl].slice(-20);
      }
    }

    const logId = `med_${Date.now().toString(36)}`;
    const caption = res.caption || '';
    const logEntry = this.appendCreatorLog({
      id: logId,
      sender: isAdmin ? 'creator_viresh' : 'guest',
      senderName: isAdmin ? 'Viresh' : cleanGuest,
      kind: res.kind,
      text: caption || `Sent ${res.kind}${res.fileName ? `: ${res.fileName}` : mediaUrl ? `: ${mediaUrl}` : ''}`,
      mediaDescription: res.description,
      mediaUrl,
      mediaMeta: {
        visionOk: Boolean(res.visionOk),
        visionModel: res.visionModel || null,
        provider: res.provider || null,
        frameCount: res.frameCount || null,
        durationSec: res.durationSec || null,
        mimeType: res.mimeType || null,
        fileName: res.fileName || null,
      },
      status: 'unread',
    }, tr);

    // Queue inside Talk so Cappy sees both the caption AND the Vision->Text Bridge description
    const talkEntry = {
      id: logId,
      from: isAdmin ? 'viresh' : 'guest',
      speaker: isAdmin ? 'creator_Viresh (admin)' : 'guest',
      senderName: isAdmin ? 'Viresh' : cleanGuest,
      guestName: cleanGuest || undefined,
      text: caption
        ? `[${res.kind.toUpperCase()}] ${caption}`
        : `[${res.kind.toUpperCase()}] ${res.fileName || mediaUrl || 'Attached media'}`,
      mediaKind: res.kind,
      mediaDescription: res.description,
      mediaModel: res.visionModel || null,
      mediaUrl: mediaUrl || undefined,
      t: tr.iso,
      seenByCappy: false,
    };
    this.state.talkMessages = [...(this.state.talkMessages || []), talkEntry].slice(-50);

    // Permanently save the Vision->Text Bridge description into world memories so text-only models keep it too
    if (this.world) {
      this.world.memories = [
        ...(this.world.memories || []),
        {
          t: tr.iso,
          place: this.state.place,
          type: `media_${res.kind}`,
          note: `[${res.kind} from ${isAdmin ? 'Viresh' : cleanGuest}] ${caption ? `${caption} — ` : ''}Saw/Heard: ${res.description}`.slice(0, 260),
        },
      ].slice(-200);
      this.world.updatedAt = tr.iso;
      this.dirtyWorld = true;
    }

    this.pushDiary(tr, {
      place: this.state.place,
      action: `media_${res.kind}`,
      reason: isAdmin ? `Viresh sent ${res.kind}` : `Guest ${cleanGuest} sent ${res.kind}`,
      say: `Saw ${res.kind}: ${String(res.description || '').slice(0, 115)}`,
      by: res.visionModel || 'media',
    });
    this.logEvent(`Media ${res.kind} ingested (${res.visionModel || 'fallback'}) — saved to Creator Log.`);
    await this.flushMemory(`media: ${res.kind} from ${isAdmin ? 'viresh' : cleanGuest}`);

    return {
      ok: true,
      logEntry,
      message: talkEntry,
      description: res.description,
      visionOk: Boolean(res.visionOk),
      visionModel: res.visionModel || null,
      talkMessages: (this.state.talkMessages || []).slice(-40),
    };
  }

  async adminReset(scope = 'guest_chat') {
    const tr = getTrinidadNow();
    if (scope === 'needs') {
      this.state.needs = { ...CONFIG.initialNeeds };
      this.state.lastError = null;
      this.dirty = true;
      this.pushDiary(tr, {
        place: this.state.place,
        action: 'admin_reset_needs',
        reason: 'Creator Viresh reset needs to rested baseline',
        say: 'feeling fresh again',
        by: 'viresh',
      });
      this.logEvent('Admin reset needs to rested baseline');
      await this.flushMemory('admin: reset needs');
      return { ok: true, scope: 'needs' };
    }

    this.state.talkMessages = (this.state.talkMessages || []).filter((m) => m && m.from !== 'guest');
    this.state.creatorNotes = (this.state.creatorNotes || []).filter((n) => n && n.from !== 'guest');
    this.dirty = true;
    this.logEvent('Admin cleared guest chat and guest notes');
    await this.flushMemory('admin: cleared guest chat & notes');
    return { ok: true, scope: 'guest_chat' };
  }

  ensureSafeWayHomeLesson(tr = getTrinidadNow()) {
    const lesson =
      "If I'm stuck cold/hungry/broke far from home, I can ask Viresh for rescue or take free ride home. I don't have to stay stuck.";
    const k = ensureNpcKnowledge(this.state);
    let added = false;
    if (!k.learnedLessons.safe_way_home) {
      k.learnedLessons.safe_way_home = {
        key: 'safe_way_home',
        npcName: 'Safe Way Home',
        lesson,
        learnedAt: tr.iso,
        source: 'rescue_memory',
      };
      added = true;
    }
    if (this.world) {
      this.world.memories = Array.isArray(this.world.memories) ? this.world.memories : [];
      const alreadyMem = this.world.memories.some(
        (m) => m && String(m.note || '').includes("ask Viresh for rescue or take free ride home")
      );
      if (!alreadyMem) {
        this.world.memories.push({
          t: tr.iso,
          place: this.state?.place || 'home',
          type: 'learned_lesson',
          note: lesson,
        });
        if (this.world.memories.length > 200) this.world.memories = this.world.memories.slice(-200);
        this.dirtyWorld = true;
        added = true;
      }
    }
    if (added) {
      this.dirty = true;
      this.logEvent('Saved Safe Way Home lesson to memory');
    }
    return added;
  }

  async adminCarryHome() {
    const tr = getTrinidadNow();
    const prevPlace = this.state?.place || 'unknown';
    const wasInTransit = Boolean(this.state?.travel?.active);

    // End any active travel immediately (Admin rescue never fails mid-travel or on 0 coins)
    this.state.travel = {
      ...(this.state.travel || {}),
      active: false,
      mode: this.state.travel?.mode || 'rescue',
      fromPlace: prevPlace,
      toPlace: 'home',
      fromRegion: getTravelPlaceRegion(prevPlace),
      toRegion: 'island',
      arrivedAt: tr.iso,
      progress: 1,
      phase: 'arrived',
      freeRide: true,
      landingAck: `Viresh carried Cappy home from ${prevPlace} - rescue`,
    };

    this.state.place = 'home';
    this.state.target = 'home';
    this.state.homeDoorOpen = true;
    this.state.insideHome = true;
    this.state.ticksAtCurrentPlace = 1;
    this.state.placeVisits = this.state.placeVisits || {};
    this.state.placeVisits.home = (this.state.placeVisits.home || 0) + 1;
    this.state.jetLagged = false;
    this.state.missedLastTrain = false;
    this.state.slowUntilMs = 0;
    this.state.lastError = null;

    const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
    const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
    this.friends = stepFriendsNpc(this.friends, 'home', allPlacesNow, envNow, this.state).map((f) => ({
      ...f,
      place: 'home',
      ticksInState: 0,
      mood: 'calm',
      doing: f.id === 'pico' ? "resting safely on Cappy's head back home" : 'resting safely beside Cappy back at Pond Home',
    }));
    this.state.friends = this.friends;
    this.friend = this.friends[0];
    this.state.friend = this.friend;

    const diaryText = `Viresh carried Cappy home from ${prevPlace} - rescue`;
    this.state.action = 'carried home by Viresh';
    this.state.lastAction = 'carried home by Viresh';
    this.state.category = 'rest';
    this.state.pendingReason = diaryText;
    this.state.lastSay = `Thank you Viresh! You carried me and all my friends safely home from ${prevPlace}.`;
    this.state.pendingSay = this.state.lastSay;
    this.state.pendingBy = 'viresh';
    this.recordSay(this.state.lastSay);
    this.ensureSafeWayHomeLesson(tr);

    this.pushDiary(tr, {
      place: 'home',
      action: 'admin_carry_home',
      reason: diaryText,
      say: diaryText,
      by: 'viresh',
    });
    this.logEvent(`${diaryText}${wasInTransit ? ' (ended mid-travel)' : ''}`);
    this.dirty = true;
    await this.flushMemory(`admin: carry home rescue from ${prevPlace}`);
    return {
      ok: true,
      fromPlace: prevPlace,
      place: 'home',
      friends: this.friends,
      message: diaryText,
      state: this.getPublicState('admin'),
    };
  }

  async adminGiveCoins({ amount = 10, reason = '' } = {}) {
    const tr = getTrinidadNow();
    const cleanAmt = Math.max(1, Math.min(1000, Math.round(Number(amount) || 10)));
    const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 120) : '';
    const before = Number.isFinite(Number(this.state?.coins)) ? Math.max(0, Number(this.state.coins)) : 0;
    this.state.coins = before + cleanAmt;
    const msg = `Viresh gave +${cleanAmt} coins${cleanReason ? `: ${cleanReason}` : ''}`;
    this.state.lastSay = `Thank you Viresh! +${cleanAmt} coins${cleanReason ? ` (${cleanReason})` : ''} — now I have ${this.state.coins} coins.`;
    this.recordSay(this.state.lastSay);
    this.pushDiary(tr, {
      place: this.state?.place || 'home',
      action: 'admin_give_coins',
      reason: msg,
      say: this.state.lastSay,
      by: 'viresh',
    });
    this.logEvent(`${msg} (${before} -> ${this.state.coins})`);
    this.dirty = true;
    await this.flushMemory(`admin: give ${cleanAmt} coins`);
    return {
      ok: true,
      amount: cleanAmt,
      coinsBefore: before,
      coins: this.state.coins,
      message: msg,
      state: this.getPublicState('admin'),
    };
  }

  async adminFeedCappy() {
    const tr = getTrinidadNow();
    this.state.needs = {
      ...(this.state.needs || {}),
      hunger: 1.0,
      energy: Math.min(1, Math.round(((this.state.needs?.energy ?? 0.5) + 0.35) * 10000) / 10000),
      joy: Math.min(1, Math.round(((this.state.needs?.joy ?? 0.5) + 0.12) * 10000) / 10000),
    };
    this.state.lastError = null;
    this.state.lastSay = 'Viresh fed me! My tummy is full and I feel stronger already.';
    this.recordSay(this.state.lastSay);
    this.pushDiary(tr, {
      place: this.state?.place || 'home',
      action: 'admin_feed',
      reason: 'Viresh fed Cappy',
      say: 'Viresh fed Cappy',
      by: 'viresh',
    });
    this.logEvent('Viresh fed Cappy (hunger=1.00, +energy)');
    this.dirty = true;
    await this.flushMemory('admin: feed Cappy');
    return {
      ok: true,
      needs: this.state.needs,
      message: 'Viresh fed Cappy',
      state: this.getPublicState('admin'),
    };
  }

  async adminWarmAndRest() {
    const tr = getTrinidadNow();
    this.state.jetLagged = false;
    this.state.missedLastTrain = false;
    this.state.slowUntilMs = 0;
    this.state.lastError = null;
    this.state.needs = {
      ...(this.state.needs || {}),
      energy: 1.0,
      chill: Math.max(0.92, Number(this.state.needs?.chill ?? 0.5)),
      joy: Math.min(1, Math.round(((this.state.needs?.joy ?? 0.5) + 0.15) * 10000) / 10000),
    };
    this.state.lastSay = 'So warm and rested now! Cold and tiredness are gone — thank you Viresh.';
    this.recordSay(this.state.lastSay);
    this.pushDiary(tr, {
      place: this.state?.place || 'home',
      action: 'admin_warm_rest',
      reason: 'Viresh warmed and rested Cappy (cleared cold/tired/jet lag)',
      say: 'Viresh warmed and rested Cappy',
      by: 'viresh',
    });
    this.logEvent('Viresh warmed & rested Cappy (energy=1.00, cleared cold/jet lag)');
    this.dirty = true;
    await this.flushMemory('admin: warm & rest Cappy');
    return {
      ok: true,
      needs: this.state.needs,
      jetLagged: false,
      message: 'Viresh warmed and rested Cappy',
      state: this.getPublicState('admin'),
    };
  }

  async refillHomeBowl() {
    if (!this.world || !this.world.foods || !this.world.foods.home_bowl) {
      return { ok: false, error: 'home_bowl_unavailable' };
    }
    const tr = getTrinidadNow();
    const bowl = this.world.foods.home_bowl;
    bowl.amount = bowl.maxAmount || 4;
    this.world.updatedAt = tr.iso;
    this.dirtyWorld = true;
    this.dirty = true;
    this.pushDiary(tr, {
      place: this.state?.place || 'home',
      action: 'refill_bowl',
      reason: 'Viresh refilled the Home ceramic food bowl',
      say: 'fresh fruit bowl waiting inside Home',
      by: 'viresh',
    });
    await this.flushMemory('food: Viresh refilled Home bowl');
    return {
      ok: true,
      homeBowl: bowl.amount,
      foodSummary: getFoodSummaryCounts(this.world.foods),
    };
  }

  acknowledgeNotesFromDecision(decision, toolRes, tr) {
    const notes = this.state.creatorNotes || [];
    const unread = notes.filter((n) => n && n.status === 'unread');
    if (unread.length === 0) return false;

    const combinedText = [
      decision?.say || '',
      decision?.reflection || '',
      decision?.learned || '',
      toolRes?.tool === 'save_memory' ? toolRes.log || '' : '',
      decision?.toolCall?.args?.note || '',
    ]
      .join(' ')
      .toLowerCase();
    const savedMemory = toolRes?.tool === 'save_memory';

    let changed = false;
    for (const note of unread) {
      const words = String(note.text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      const overlapCount = words.filter((w) => combinedText.includes(w)).length;
      if ((savedMemory && overlapCount >= 1) || (words.length > 0 && overlapCount >= Math.min(2, words.length))) {
        note.status = 'read';
        note.readAt = tr.iso;
        if (Array.isArray(this.state.creatorLog)) {
          const logEntry = this.state.creatorLog.find((e) => e && e.id === note.id);
          if (logEntry) {
            logEntry.status = 'read';
            logEntry.readAt = tr.iso;
          }
        }
        changed = true;
      }
    }
    if (changed) this.dirty = true;
    return changed;
  }

  applyGoalUpdate(update, tr) {
    if (!update || !update.op) return;
    const wants = this.state.wants || [];

    if (update.op === 'add' && update.text) {
      if (wants.length >= CONFIG.maxWants) return;
      const lower = update.text.toLowerCase();
      const dup =
        wants.some((w) => w.text.toLowerCase() === lower) ||
        (this.state.doneWants || []).some((w) => w.text.toLowerCase() === lower);
      if (dup) return;

      const id = `g_${Date.now().toString(36).slice(-5)}`;
      wants.push({
        id,
        text: update.text.slice(0, 100),
        kind: 'goal',
        progress: 0,
        goal: 3,
        importance: typeof update.importance === 'number' ? update.importance : 0.6,
        manualOnly: false,
        core: false,
        createdAt: tr.iso,
        lastProgressAt: tr.iso,
      });
      this.state.wants = wants;
      this.dirty = true;
      return;
    }

    if (update.op === 'progress' && update.id) {
      const w = wants.find((item) => item.id === update.id);
      if (!w || w.manualOnly || w.kind === 'ask_creator') return;
      w.progress = Math.min(w.goal, (w.progress || 0) + 1);
      w.lastProgressAt = tr.iso;
      if (w.progress >= w.goal) this.completeWantById(w.id, tr, 'self_progress');
      this.dirty = true;
      return;
    }

    if (update.op === 'drop' && update.id) {
      const idx = wants.findIndex((item) => item.id === update.id);
      if (idx === -1 || wants[idx].manualOnly || wants[idx].kind === 'ask_creator') return;
      wants.splice(idx, 1);
      this.dirty = true;
    }
  }

  hasBuiltTargetInWorld(wantItem) {
    if (!wantItem) return true;
    const text = String(wantItem.text || '').trim();
    const isBuildQuest = wantItem.kind === 'temple' || /^build\s+/i.test(text);
    if (!isBuildQuest) return true;
    const targetName = text.replace(/^build\s+/i, '').trim().toLowerCase();
    if (!targetName) return true;
    const builtPlaces = Array.isArray(this.world?.places) ? this.world.places : [];
    const builtThings = Array.isArray(this.world?.things) ? this.world.things : [];
    return (
      builtPlaces.some(
        (p) =>
          String(p.name || '').toLowerCase() === targetName ||
          String(p.id || '').toLowerCase().replace(/_/g, ' ') === targetName
      ) ||
      builtThings.some(
        (t) =>
          String(t.name || '').toLowerCase() === targetName ||
          String(t.kind || '').toLowerCase() === targetName
      )
    );
  }

  reconcileBuiltWants(tr = getTrinidadNow()) {
    if (!this.state) return false;
    const done = Array.isArray(this.state.doneWants) ? this.state.doneWants : [];
    const wants = Array.isArray(this.state.wants) ? this.state.wants : [];
    const keptDone = [];
    let changed = false;

    for (const item of done) {
      if (!this.hasBuiltTargetInWorld(item)) {
        changed = true;
        // Move unbuilt fake-done quest back to In Progress / Proposals so Done strictly means built in world
        const existsInWants = wants.some(
          (w) => String(w.text || '').toLowerCase() === String(item.text || '').toLowerCase()
        );
        if (!existsInWants && wants.length < CONFIG.maxWants) {
          const restored = { ...item, progress: 0, goal: 1, manualOnly: false };
          delete restored.completedAt;
          delete restored.completedBy;
          wants.push(restored);
        }
      } else {
        keptDone.push(item);
      }
    }

    if (changed) {
      this.state.doneWants = keptDone;
      this.state.wants = wants;
      this.dirty = true;
      this.pushDiary(tr, {
        place: this.state.place || 'pond',
        action: 'reconcile_builds',
        reason: 'Moved unbuilt place quest back to In Progress until actually built in world.json',
        say: 'not built in the world yet — keeping it in progress',
        by: 'system',
      });
    }
    return changed;
  }

  syncCreatorAskToLog(ask, tr = getTrinidadNow()) {
    if (!ask || !this.state) return;
    if (!Array.isArray(this.state.creatorLog)) this.state.creatorLog = [];
    const normStatus = this.normalizeAskStatus(ask.status);
    let entry = this.state.creatorLog.find((e) => e && e.id === ask.id);
    if (!entry) {
      entry = this.appendCreatorLog(
        {
          id: ask.id,
          sender: 'cappy',
          senderName: 'CAPPYLORD',
          kind: 'question',
          text: ask.text,
          status: normStatus === 'done' || normStatus === 'skipped' ? 'read' : 'unread',
          readAt: normStatus === 'pending' ? null : ask.completedAt || ask.skippedAt || tr.iso,
          replyText: ask.answerText || null,
          repliedAt: ask.answeredAt || null,
        },
        tr
      );
      return;
    }
    entry.status = normStatus === 'done' || normStatus === 'skipped' ? 'read' : 'unread';
    entry.readAt = normStatus === 'pending' ? null : ask.completedAt || ask.skippedAt || tr.iso;
    if (ask.answerText) {
      entry.replyText = String(ask.answerText).slice(0, 600);
      entry.repliedAt = ask.answeredAt || tr.iso;
    }
  }

  completeWantById(id, tr = getTrinidadNow(), completedBy = 'Viresh', rawAnswerText = '') {
    const wants = this.state.wants || [];
    const idx = wants.findIndex((w) => w.id === id);
    const ask = (this.state.creatorAsks || []).find((a) => a && a.id === id);
    const cleanAnswer = typeof rawAnswerText === 'string' ? rawAnswerText.trim().slice(0, 600) : '';

    // If not in wants, still allow completing directly from creatorAsks (works for Pending OR Skipped asks!)
    if (idx === -1) {
      if (!ask) return { ok: false, error: 'want_not_found' };
      const finalAnswer = cleanAnswer || String(ask.draftAnswer || ask.answerText || '').trim().slice(0, 600);
      ask.status = 'done';
      ask.completedAt = tr.iso;
      ask.completedBy = completedBy;
      ask.answeredBy = completedBy;
      ask.updatedAt = tr.iso;
      if (finalAnswer) {
        ask.answerText = finalAnswer;
        ask.answeredAt = tr.iso;
      }
      ask.draftAnswer = '';
      this.syncCreatorAskToLog(ask, tr);

      const doneRecord = {
        id: ask.id,
        text: `Ask creator: ${ask.text}`.slice(0, 100),
        kind: 'ask_creator',
        progress: 1,
        goal: 1,
        importance: 0.9,
        manualOnly: true,
        core: false,
        createdAt: ask.t || tr.iso,
        completedAt: tr.iso,
        completedBy,
      };
      const existingDone = (this.state.doneWants || []).filter((d) => d && d.id !== id);
      this.state.doneWants = [...existingDone, doneRecord].slice(-500);
      this.dirty = true;
      return { ok: true, want: doneRecord, ask };
    }

    const candidate = wants[idx];
    if (candidate.kind !== 'ask_creator' && !this.hasBuiltTargetInWorld(candidate)) {
      return { ok: false, error: 'not_built_in_world_yet' };
    }
    const [done] = wants.splice(idx, 1);
    done.completedAt = tr.iso;
    done.completedBy = completedBy;
    done.progress = done.goal;
    const existingDone = (this.state.doneWants || []).filter((d) => d && d.id !== id);
    this.state.doneWants = [...existingDone, done].slice(-500);

    // Also mark matching creatorAsk fulfilled & sync log
    if (ask) {
      const finalAnswer = cleanAnswer || String(ask.draftAnswer || ask.answerText || '').trim().slice(0, 600);
      ask.status = 'done';
      ask.completedAt = tr.iso;
      ask.completedBy = completedBy;
      ask.answeredBy = completedBy;
      ask.updatedAt = tr.iso;
      if (finalAnswer) {
        ask.answerText = finalAnswer;
        ask.answeredAt = tr.iso;
      }
      ask.draftAnswer = '';
      this.syncCreatorAskToLog(ask, tr);
    }

    this.dirty = true;
    return { ok: true, want: done, ask: ask || null };
  }

  async saveCreatorAskDraft(id, draftAnswer = '') {
    const tr = getTrinidadNow();
    const ask = (this.state.creatorAsks || []).find((a) => a && a.id === id);
    if (!ask) return { ok: false, error: 'ask_not_found' };
    const cleanDraft = typeof draftAnswer === 'string' ? draftAnswer.slice(0, 600) : '';
    ask.draftAnswer = cleanDraft;
    ask.updatedAt = tr.iso;
    this.dirty = true;
    const saveRes = await this.flushMemory(`ask-draft: ${ask.id}`);
    return {
      ok: true,
      saved: Boolean(saveRes?.ok),
      saveError: saveRes?.error || null,
      ask: this.normalizeCreatorAskEntry(ask),
    };
  }

  async updateCreatorAskStatus(id, { status, answerText, adminName = 'Viresh' } = {}) {
    const nextStatus = this.normalizeAskStatus(status);
    const tr = getTrinidadNow();
    const cleanAnswer = typeof answerText === 'string' ? answerText.trim().slice(0, 600) : '';
    const ask = (this.state.creatorAsks || []).find((a) => a && a.id === id);

    if (!ask) {
      if (nextStatus === 'done') return this.markWantDoneByViresh(id, cleanAnswer, adminName);
      if (nextStatus === 'pending') return this.undoWantDoneByViresh(id);
      return { ok: false, error: 'ask_not_found' };
    }

    ask.status = nextStatus;
    ask.updatedAt = tr.iso;
    if (nextStatus === 'pending') {
      ask.completedAt = null;
      ask.skippedAt = null;
      ask.completedBy = null;
    } else if (nextStatus === 'skipped') {
      ask.skippedAt = tr.iso;
      ask.completedAt = null;
      ask.completedBy = adminName;
      if (cleanAnswer) {
        ask.draftAnswer = cleanAnswer;
      }
    } else {
      const finalAnswer = cleanAnswer || String(ask.draftAnswer || ask.answerText || '').trim().slice(0, 600);
      ask.completedAt = tr.iso;
      ask.completedBy = adminName;
      ask.answeredBy = adminName;
      if (finalAnswer) {
        ask.answerText = finalAnswer;
        ask.answeredAt = tr.iso;
      }
      ask.draftAnswer = '';
    }
    this.syncCreatorAskToLog(ask, tr);

    // Keep mirrored wants / doneWants in sync (never delete from creatorAsks!)
    const wants = this.state.wants || [];
    const doneWants = this.state.doneWants || [];
    if (nextStatus === 'done' || nextStatus === 'skipped') {
      const wIdx = wants.findIndex((w) => w && w.id === id);
      if (wIdx !== -1) wants.splice(wIdx, 1);
      if (nextStatus === 'done') {
        const doneRec = {
          id: ask.id,
          text: `Ask creator: ${ask.text}`.slice(0, 100),
          kind: 'ask_creator',
          progress: 1,
          goal: 1,
          importance: 0.9,
          manualOnly: true,
          core: false,
          createdAt: ask.t || tr.iso,
          completedAt: tr.iso,
          completedBy: adminName,
        };
        this.state.doneWants = [...doneWants.filter((d) => d && d.id !== id), doneRec].slice(-500);
      } else {
        this.state.doneWants = doneWants.filter((d) => d && d.id !== id);
      }
    } else {
      // Restored / moved back to pending
      this.state.doneWants = doneWants.filter((d) => d && d.id !== id);
    }

    // If Viresh saved an answer when marking Done, queue it in Talk so Cappy reads it on his next tick
    if (ask.answerText && nextStatus === 'done') {
      const alreadyQueued = (this.state.talkMessages || []).some(
        (m) => m && m.id === `ans_${ask.id}`
      );
      if (!alreadyQueued) {
        this.state.talkMessages = [
          ...(this.state.talkMessages || []),
          {
            id: `ans_${ask.id}`,
            from: 'viresh',
            speaker: 'creator_Viresh (admin)',
            senderName: adminName,
            text: `Re: "${ask.text}" — ${ask.answerText}`,
            t: tr.iso,
            seenByCappy: false,
          },
        ].slice(-50);
      }
    }

    this.dirty = true;
    const actionLabel =
      nextStatus === 'done' ? 'ask_done' : nextStatus === 'skipped' ? 'ask_skipped' : 'ask_restored';
    this.pushDiary(tr, {
      place: this.state.place,
      action: actionLabel,
      reason: `${adminName} set question "${ask.text}" to ${nextStatus}${ask.answerText && nextStatus === 'done' ? ` (answered: ${ask.answerText.slice(0, 80)})` : ''}`,
      say: ask.answerText && nextStatus === 'done' ? ask.answerText.slice(0, 90) : '...',
      by: 'viresh',
    });
    const saveRes = await this.flushMemory(`ask-${nextStatus}: ${ask.id}`);
    return {
      ok: true,
      saved: Boolean(saveRes?.ok),
      saveError: saveRes?.error || null,
      ask: this.normalizeCreatorAskEntry(ask),
    };
  }

  async undoWantDoneByViresh(id) {
    const tr = getTrinidadNow();
    const ask = (this.state.creatorAsks || []).find((a) => a && a.id === id);
    if (ask) {
      return this.updateCreatorAskStatus(id, { status: 'pending' });
    }
    const doneList = this.state.doneWants || [];
    const idx = doneList.findIndex((d) => d && d.id === id);
    if (idx === -1) return { ok: false, error: 'done_item_not_found' };
    const [restored] = doneList.splice(idx, 1);
    delete restored.completedAt;
    delete restored.completedBy;
    restored.progress = Math.max(0, Math.min(restored.goal || 1, restored.goal ? restored.goal - 1 : 0));
    restored.lastProgressAt = tr.iso;
    this.state.wants = [...(this.state.wants || []), restored];
    this.dirty = true;
    this.pushDiary(tr, {
      place: this.state.place,
      action: 'want_restored',
      reason: `Viresh restored: ${restored.text}`,
      say: '...',
      by: 'viresh',
    });
    const saveRes = await this.flushMemory(`want-undo: ${restored.id}`);
    return {
      ok: true,
      saved: Boolean(saveRes?.ok),
      saveError: saveRes?.error || null,
      want: restored,
    };
  }

  async markWantDoneByViresh(id, answerText = '', adminName = 'Viresh') {
    const tr = getTrinidadNow();
    const res = this.completeWantById(id, tr, adminName, answerText);
    if (res.ok) {
      this.pushDiary(tr, {
        place: this.state.place,
        action: 'want_done',
        reason: `${adminName} marked done: ${res.want.text}`,
        say: '...',
        by: 'viresh',
      });
      const saveRes = await this.flushMemory(`want-done: ${res.want.id}`);
      return {
        ...res,
        saved: Boolean(saveRes?.ok),
        saveError: saveRes?.error || null,
      };
    }
    return res;
  }

  recordEmergentDiscoveries(decision, tr) {
    let discoveredSomething = false;

    if (decision.newInterest) {
      const r = appendUnique(this.state.interests, decision.newInterest, CONFIG.maxInterests);
      this.state.interests = r.list;
      if (r.added) {
        discoveredSomething = true;
        console.log(`[CAPPYLORD] NEW INTEREST discovered: "${decision.newInterest}"`);
      }
    }

    if (decision.newLike) {
      const cleanLike = sanitizeRealLike(decision.newLike, this.world);
      if (cleanLike && (this.state.likes || []).length < CONFIG.maxLikes) {
        const r = appendUnique(this.state.likes, cleanLike, CONFIG.maxLikes);
        this.state.likes = r.list;
        if (r.added) {
          discoveredSomething = true;
          console.log(`[CAPPYLORD] NEW LIKE discovered: "${cleanLike}"`);
        }
      }
    }

    if (decision.newDislike) {
      const r = appendUnique(this.state.dislikes, decision.newDislike, CONFIG.maxDislikes);
      this.state.dislikes = r.list;
      if (r.added) {
        discoveredSomething = true;
        console.log(`[CAPPYLORD] NEW DISLIKE discovered: "${decision.newDislike}"`);
      }
    }

    if (decision.askCreator) {
      if (this.recordCreatorAsk(decision.askCreator, tr)) {
        discoveredSomething = true;
      }
    }

    if (decision.reflection) {
      this.state.lastReflection = decision.reflection;
    }
    if (decision.curiosityQuestion) {
      this.state.openQuestion = decision.curiosityQuestion;
    }
    if (decision.reflection || decision.learned || decision.curiosityQuestion) {
      this.state.discoveries = [
        ...(this.state.discoveries || []),
        {
          t: tr.iso,
          place: decision.target,
          action: decision.action,
          reflection: decision.reflection || null,
          learned: decision.learned || null,
          curiosityQuestion: decision.curiosityQuestion || null,
        },
      ].slice(-CONFIG.maxDiscoveries);
      this.dirty = true;
    }

    return discoveredSomething;
  }

  queueCreation(path, content) {
    this.pendingCreations.push({ path, content });
    if (this.pendingCreations.length > 25) this.pendingCreations.shift();
  }

  canCallGemini(_nowMs, tr) {
    if (isFakeBrain()) return { ok: false, reason: 'fake_brain' };
    const mode = this.state.providerMode || 'auto';
    const conns = normalizeProviderConnections(this.state.providerConnections);
    const pStats = normalizeProviderStats(this.state.providerStats);
    if (mode === 'groq' || GROQ_MODELS.includes(mode)) {
      if (!hasGroqApiKey()) return { ok: false, reason: 'No GROQ_API_KEY in Render' };
    } else if (mode === 'openrouter' || OPENROUTER_MODELS.includes(mode)) {
      if (!hasOpenRouterApiKey()) return { ok: false, reason: 'No OPENROUTER_API_KEY in Render' };
    } else if (mode === 'cerebras' || CEREBRAS_MODELS.includes(mode)) {
      if (!conns.cerebras) return { ok: false, reason: 'Cerebras - Disconnected - Setup kept' };
      if (!hasCerebrasApiKey()) return { ok: false, reason: 'No CEREBRAS_API_KEY in Render' };
    } else if (mode === 'mistral' || MISTRAL_MODELS.includes(mode)) {
      if (pStats.mistral?.payOnly) return { ok: false, reason: 'Mistral is pay-only, no free model' };
      if (!conns.mistral) return { ok: false, reason: 'Mistral - Disconnected - Setup kept' };
      if (!hasMistralApiKey()) return { ok: false, reason: 'No MISTRAL_API_KEY in Render' };
    } else if (mode === 'gemini' || GEMINI_MODELS.includes(mode)) {
      if (!hasGeminiApiKey()) return { ok: false, reason: 'No GEMINI_API_KEY in Render' };
    } else if (
      !hasOpenRouterApiKey() &&
      !hasGeminiApiKey() &&
      !hasGroqApiKey() &&
      !(conns.mistral && !pStats.mistral?.payOnly && hasMistralApiKey())
    ) {
      return { ok: false, reason: 'no_api_key' };
    }
    // NO daily cap, NO min-gap throttle — Active Seek runs every 15s tick.
    return { ok: true, date: tr.date };
  }

  async runWakeDream(tr, nowMs) {
    this.state.needs.energy = 1.0;
    this.state.needs.boredom = 0.0;
    this.state.sleep.isSleeping = false;
    this.state.sleep.lastWakeDate = tr.date;
    this.state.sleep.needsWakeDream = false;
    this.state.phase = 'idle';
    this.state.action = null;
    this.state.target = null;

    // HARDCORE RULE — FIRST STEP ON WAKE-UP: Always read Creator Log (notes, reminders, media) before starting the day
    const wakeUnreadLog = this.getUnreadCreatorLogEntries();
    const wakeMediaSeen = this.getRecentMediaObservations();
    if (wakeUnreadLog.length > 0) {
      this.logEvent(`Wake-up check: reading ${wakeUnreadLog.length} unread Creator Log item(s) from Viresh.`);
      this.pushDiary(tr, {
        place: this.state.place,
        action: 'wake_log_check',
        reason: `Checked ${wakeUnreadLog.length} unread Viresh note(s)/media on wake-up`,
        say: `First thing awake: reading ${wakeUnreadLog.length} note(s) from Viresh`,
        by: 'system',
      });
    }

    const gate = this.canCallGemini(nowMs, tr);
    if (gate.ok) {
      this.state.counters.geminiCallsToday += 1;
      this.state.counters.totalGeminiCalls += 1;
      this.state.cooldowns.lastGeminiCallMs = nowMs;

      const res = await dreamWithGemini({
        state: this.state,
        summaryText: this.summaryText,
        diaryTail: this.getDiaryList(tr.date),
        unreadCreatorLog: wakeUnreadLog,
        mediaObservations: wakeMediaSeen,
        trinidadNow: tr,
        providerMode: this.state.providerMode || 'auto',
        autoRotationIndex: this.state.autoRotationIndex || 0,
        modelStats: this.state.modelStats,
        providerStats: this.state.providerStats,
        providerConnections: normalizeProviderConnections(this.state.providerConnections),
      });

      if (Number.isFinite(res.nextAutoRotationIndex)) {
        this.state.autoRotationIndex = res.nextAutoRotationIndex;
        this.dirty = true;
      }
      if (Array.isArray(res.attempts)) {
        this.state.lastAttempts = res.attempts.slice(-8);
      }

      if (res.ok && wakeUnreadLog.length > 0) {
        // Mandatory readability: mark creator log items read now that Cappy took time to read them on wake-up
        for (const item of wakeUnreadLog) {
          item.status = 'read';
          item.readAt = tr.iso;
        }
        this.dirty = true;
      }

      if (res.modelStats) this.state.modelStats = res.modelStats;
      if (res.providerStats) this.state.providerStats = res.providerStats;
      if (res.providerConnections) {
        this.state.providerConnections = normalizeProviderConnections(res.providerConnections);
      }

      if (res.ok) {
        this.state.cooldowns.consecutiveGeminiErrors = 0;
        this.state.forcedFailStreak = 0;
        this.state.lastProvider = res.provider || this.state.lastProvider;
        this.state.lastModel = res.model || this.state.lastModel;
        this.state.lastFallbackReason = null;
        this.state.lastAnsweredAt = tr.iso;
        this.state.counters.dreamsCount += 1;
        this.state.sleep.lastDream = res.dream;
        this.summaryText = res.summary;
        this.dirtySummary = true;

        if (res.newWant) {
          this.applyGoalUpdate({ op: 'add', text: res.newWant, importance: 0.55 }, tr);
        }
        // Consolidate duplicate memories (3+ occurrences -> keep 1 copy) during sleep
        if (this.world) {
          const cons = consolidateMemories(this.world);
          if (cons.removed > 0) {
            this.dirtyWorld = true;
            this.pushDiary(tr, {
              place: this.state.place,
              action: 'sleep_consolidate',
              reason: `Consolidated ${cons.removed} repeated memories`,
              say: `Learned: kept 1 copy of repeated memories (${cons.remaining} saved)`,
              by: 'system',
            });
          }
        }
        // Ensure locked Creator Bond lines remain intact and addedSheetLines stays <= maxAddedSheetLines (10)
        this.state.sheet = ensureLockedSheet(this.state.sheet);
        if (res.sheetLine && this.state.addedSheetLines.length < CONFIG.maxAddedSheetLines) {
          const dup = [...this.state.sheet, ...this.state.addedSheetLines].some(
            (l) => l.toLowerCase() === res.sheetLine.toLowerCase()
          );
          if (!dup) {
            this.state.addedSheetLines = [...this.state.addedSheetLines, res.sheetLine].slice(-CONFIG.maxAddedSheetLines);
          }
        }
        this.recordSay(res.dream.slice(0, 140));
        this.pushDiary(tr, {
          place: this.state.place,
          action: 'wake_dream',
          reason: 'morning synthesis',
          say: res.dream.slice(0, 140),
          by: res.model || 'gemini',
        });
        await this.flushMemory(`dream: wake ${tr.date}`);
        return;
      }

      await this.handleGeminiFailure(res, tr);
    } else {
      console.warn(`[CAPPYLORD] wake dream skipped Gemini | reason=${gate.reason}`);
    }

    const wakeReason = gate.ok ? `gemini_error: ${this.state.lastError || 'unknown'}` : gate.reason;
    console.warn(`[CAPPYLORD] FALLBACK USED (wake) | reason=${wakeReason}`);
    this.pushDiary(tr, {
      place: this.state.place,
      action: 'wake',
      reason: `morning wake (${wakeReason})`.slice(0, 120),
      say: '...',
      by: 'fallback',
    });
    this.dirty = true;
  }

  async handleGeminiFailure(res, tr = getTrinidadNow()) {
    const errText = res.error || 'llm_error';
    const keyInfo = res.keyName ? ` [${res.keyName}]` : '';
    const statusInfo = `status=${res.status ?? 0}`;
    this.state.lastError = `${statusInfo}${keyInfo} ${errText}`;
    this.state.cooldowns.geminiBlockedUntilMs = 0;
    if (Array.isArray(res.attempts)) {
      this.state.lastAttempts = res.attempts.slice(-8);
    }

    if (res.refused) {
      this.state.counters.refusedCount += 1;
    } else {
      this.state.cooldowns.consecutiveGeminiErrors =
        (this.state.cooldowns.consecutiveGeminiErrors || 0) + 1;
    }

    // Log every real hop / failed attempt to Admin logs so failures are never silently masked as "fallback".
    if (res.rotationTrail) {
      this.logEvent(res.rotationTrail);
    } else if (Array.isArray(res.attempts) && res.attempts.length > 0) {
      for (const a of res.attempts) {
        if (!a.ok) {
          this.logEvent(
            `LLM FAIL ${a.provider}/${a.model} [${a.keyName || 'unknown'}] status=${a.status ?? 0}: ${String(a.error || 'error').slice(0, 120)}`
          );
        }
      }
    } else {
      this.logEvent(`LLM FAIL mode=${this.state.providerMode || 'auto'} ${statusInfo}${keyInfo}: ${String(errText).slice(0, 120)}`);
    }

    console.error(
      `[CAPPYLORD] llm FAILURE (keeping user providerMode=${this.state.providerMode || 'auto'}) | ${statusInfo}${keyInfo} | refused=${Boolean(res.refused)} | consecutiveErrors=${this.state.cooldowns.consecutiveGeminiErrors || 0} | error=${errText}`
    );

    // NEVER silently revert a forced providerMode back to 'auto'! Track fail streak only for visibility.
    if (this.state.providerMode && this.state.providerMode !== 'auto') {
      this.state.forcedFailStreak = (this.state.forcedFailStreak || 0) + 1;
      this.dirty = true;
    }
  }

  async chooseAndExecuteNext(tr, nowMs, triggerReason) {
    const emailGate = canSendEmail(this.state, tr, nowMs);
    const mustMove = !this.state.travel?.active && (this.state.ticksAtCurrentPlace || 0) >= CONFIG.maxTicksAtPlace;
    let decision = null;
    let fallbackReason = null;

    const gate = this.canCallGemini(nowMs, tr);
    if (gate.ok) {
      this.state.counters.geminiCallsToday += 1;
      this.state.counters.totalGeminiCalls += 1;
      this.state.cooldowns.lastGeminiCallMs = nowMs;

      const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
      const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
      const awareness = buildSpatialAwareness({
        state: this.state,
        world: this.world,
        env: envNow,
        friend: this.friend,
        friends: this.friends,
        telemetry: this.telemetry,
        allPlaces: allPlacesNow,
      });

      const rawPendingCreatorMessages = (this.state.talkMessages || []).filter(
        (m) => m && (m.from === 'viresh' || m.from === 'guest') && !m.seenByCappy
      );
      // Automatically split ultra-long Admin messages (> LLM_SINGLE_CALL_MAX_CHARS) across ticks
      // so NO characters or links are ever silently truncated.
      const pendingDeliveryPlan = [];
      const pendingCreatorMessages = rawPendingCreatorMessages.map((m) => {
        const text = String(m.text || '');
        if (m.from !== 'viresh' || text.length <= LLM_SINGLE_CALL_MAX_CHARS) {
          pendingDeliveryPlan.push({ msg: m, complete: true, nextChunkIndex: 0 });
          return m;
        }
        const chunks = splitLongTextIntoChunks(text, LLM_CHUNK_CHARS);
        const startIdx = Math.max(0, Number(m.deliveredChunkIndex) || 0);
        const perTickChunks = Math.max(1, Math.floor(LLM_SINGLE_CALL_MAX_CHARS / LLM_CHUNK_CHARS));
        const endIdx = Math.min(chunks.length, startIdx + perTickChunks);
        const sliceText = chunks.slice(startIdx, endIdx).join('\n\n');
        const complete = endIdx >= chunks.length;
        pendingDeliveryPlan.push({ msg: m, complete, nextChunkIndex: endIdx });
        return {
          ...m,
          text: sliceText,
          totalParts: chunks.length,
          partLabel: `${startIdx + 1}-${endIdx} of ${chunks.length}`,
          awaitingMoreParts: !complete,
        };
      });
      const pendingCreatorMessage =
        pendingCreatorMessages[pendingCreatorMessages.length - 1] || null;
      const unreadCreatorNotes = (this.state.creatorNotes || []).filter(
        (n) => n && n.status === 'unread'
      );

      // Gather ONLY links explicitly sent by Creator Viresh (never guests) — up to 6 per tick
      const sharedUrlCandidates = [];
      const seenUrlSet = new Set();
      const pushSharedUrl = (rawU) => {
        const norm = normalizeHttpUrl(rawU);
        if (norm && !seenUrlSet.has(norm) && sharedUrlCandidates.length < 6) {
          seenUrlSet.add(norm);
          sharedUrlCandidates.push(norm);
        }
      };
      for (const m of pendingCreatorMessages) {
        if (m.from === 'viresh') {
          const urls = Array.isArray(m.urls) && m.urls.length > 0 ? m.urls : extractUrlsFromText(m.text);
          for (const u of urls) pushSharedUrl(u);
        }
      }
      for (const n of unreadCreatorNotes) {
        if (n.from !== 'guest') {
          const urls = Array.isArray(n.urls) && n.urls.length > 0 ? n.urls : extractUrlsFromText(n.text);
          for (const u of urls) pushSharedUrl(u);
        }
      }

      if (sharedUrlCandidates.length > 0) {
        const existingAllowed = Array.isArray(this.state.allowedUrls) ? this.state.allowedUrls : [];
        const mergedAllowed = [...existingAllowed];
        for (const u of sharedUrlCandidates) {
          if (!mergedAllowed.includes(u)) mergedAllowed.push(u);
        }
        this.state.allowedUrls = mergedAllowed.slice(-50);
      }

      const sharedLinks = [];
      const inlineImages = [];
      const previewByUrl = new Map();
      const LINK_CACHE_TTL_MS = 10 * 60_000;

      for (const u of sharedUrlCandidates) {
        const cached = this.linkPreviewCache.get(u);
        if (cached && nowMs - cached.fetchedAtMs < LINK_CACHE_TTL_MS) {
          sharedLinks.push({ ...cached, hasInlineImages: false });
          previewByUrl.set(u, cached);
          if (cached.url) previewByUrl.set(cached.url, cached);
          continue;
        }
        const fetched = await fetchLinkContent(u, {
          includeImages: inlineImages.length < 2,
          maxImages: Math.max(0, 2 - inlineImages.length),
        });
        const imgBatch = Array.isArray(fetched.inlineImages) ? fetched.inlineImages : [];
        for (const img of imgBatch) {
          if (inlineImages.length < 2) inlineImages.push(img);
        }
        const meta = {
          ok: Boolean(fetched.ok),
          requestedUrl: u,
          url: fetched.url || u,
          title: fetched.title || '',
          description: fetched.description || '',
          summary: fetched.summary || '',
          text: fetched.text || '',
          images: Array.isArray(fetched.images) ? fetched.images : [],
          error: fetched.error || null,
          isImage: Boolean(fetched.isImage),
          fetchedAtMs: nowMs,
        };
        this.linkPreviewCache.set(u, meta);
        if (this.linkPreviewCache.size > 20) {
          const oldestKey = this.linkPreviewCache.keys().next().value;
          if (oldestKey) this.linkPreviewCache.delete(oldestKey);
        }
        sharedLinks.push({ ...meta, hasInlineImages: imgBatch.length > 0 });
        previewByUrl.set(u, meta);
        if (meta.url) previewByUrl.set(meta.url, meta);
      }

      this._lastTickLinkPreviews = previewByUrl;
      this._lastTickFirstSharedLink = sharedLinks[0] || null;
      this._lastTickDeliveryPlan = pendingDeliveryPlan;

      const unreadCreatorLog = this.getUnreadCreatorLogEntries();
      const mediaObservations = this.getRecentMediaObservations();

      const res = await decideWithGemini({
        state: this.state,
        world: this.world,
        awareness,
        creatorStatus: this.getCreatorStatus(),
        pendingCreatorMessage,
        pendingCreatorMessages,
        unreadCreatorNotes,
        unreadCreatorLog,
        mediaObservations,
        sharedLinks,
        inlineImages,
        summaryText: this.summaryText,
        diaryTail: this.getDiaryList(tr.date),
        trinidadNow: tr,
        triggerReason,
        allowEmail: emailGate.allowed,
        mustMove,
        providerMode: this.state.providerMode || 'auto',
        autoRotationIndex: this.state.autoRotationIndex || 0,
        modelStats: this.state.modelStats,
        providerStats: this.state.providerStats,
        providerConnections: normalizeProviderConnections(this.state.providerConnections),
      });

      if (Number.isFinite(res.nextAutoRotationIndex)) {
        this.state.autoRotationIndex = res.nextAutoRotationIndex;
        this.dirty = true;
      }
      if (Array.isArray(res.attempts)) {
        this.state.lastAttempts = res.attempts.slice(-12);
      }
      if (res.modelStats) this.state.modelStats = res.modelStats;
      if (res.providerStats) this.state.providerStats = res.providerStats;
      if (res.providerConnections) {
        this.state.providerConnections = normalizeProviderConnections(res.providerConnections);
        this.dirty = true;
      }

      if (res.ok) {
        this.state.cooldowns.consecutiveGeminiErrors = 0;
        this.state.forcedFailStreak = 0;
        this.state.lastProvider = res.provider || this.state.lastProvider;
        this.state.lastModel = res.model || this.state.lastModel;
        this.state.lastFallbackReason = null;
        this.state.lastAnsweredAt = tr.iso;
        this.state.lastError = null;
        this.dirty = true;
        if (res.rotationTrail && Array.isArray(res.attempts) && res.attempts.length > 1) {
          this.logEvent(res.rotationTrail);
          if (['mistral', 'cerebras'].includes(res.provider) || res.attempts.some((a) => !a.ok)) {
            this.state.lastFallbackReason = String(res.rotationTrail).slice(0, 220);
          }
        }
        decision = res.decision;
        if (res.svgDropped) this.state.counters.refusedCount += 1;
      } else {
        await this.handleGeminiFailure(res, tr);
        fallbackReason = res.rotationTrail
          ? String(res.rotationTrail).slice(0, 160)
          : `llm_error(${String(res.error || 'unknown').slice(0, 120)})`;
        if (res.refused) {
          this.pushDiary(tr, {
            place: this.state.place,
            action: 'refused',
            reason: res.error,
            say: '...',
            by: 'refused',
          });
        }
      }
    } else {
      fallbackReason = gate.reason;
      this.logEvent(`LLM skipped (${triggerReason}): ${gate.reason}`);
      console.log(`[CAPPYLORD] gemini skipped | trigger=${triggerReason} | reason=${gate.reason}`);
    }

    // Auto-record the Safe Way Home lesson if Cappy is stuck cold/hungry/broke away from home
    const curRegionForMove = getTravelPlaceRegion(this.state.place);
    const awayFromHomeForMove = !this.state.travel?.active && curRegionForMove !== 'island';
    const singleCountryForMove = curRegionForMove !== 'island' && curRegionForMove !== 'city';
    const coinsForMove = Number.isFinite(Number(this.state.coins)) ? Math.max(0, Number(this.state.coins)) : ECONOMY.STARTING_COINS;
    const isColdOrHungryNow =
      curRegionForMove === 'snow_country' ||
      (this.state.needs?.hunger ?? 0.5) < 0.35 ||
      (this.state.needs?.energy ?? 0.5) < 0.35 ||
      Boolean(this.state.jetLagged);
    if (awayFromHomeForMove && coinsForMove < ECONOMY.TICKET_COST.boat && isColdOrHungryNow && (this.state.ticksAtCurrentPlace || 0) >= 3) {
      this.ensureSafeWayHomeLesson(tr);
    }

    // If mustMove fired in a stuck remote country and the model kept target === state.place without eating/talking,
    // convert must_move_away cleanly into a free rescue ride home instead of blocking or failing!
    if (
      decision &&
      decision.mustMoveTriggeredEscape &&
      (!decision.toolCall || !['eat', 'talk_to_npc', 'ask_free_ride_home', 'ask_viresh_rescue'].includes(decision.toolCall.name))
    ) {
      decision.target = 'home';
      decision.travelMode = 'boat';
      decision.action = 'ask for free ride home';
      decision.toolCall = {
        name: 'ask_free_ride_home',
        args: { place: 'home', note: `Stuck in ${this.state.place} with ${coinsForMove} coins — taking free ride home` },
      };
      decision.learned =
        decision.learned ||
        "If I'm stuck cold/hungry/broke far from home, I can ask Viresh for rescue or take free ride home.";
      decision.askCreator =
        decision.askCreator ||
        `Viresh, I was stuck in ${this.state.place} with ${coinsForMove} coins — taking a free rescue ride home!`;
      if (!decision.say || decision.say === '...') {
        decision.say = `I need to go home — I am taking a free rescue ride back to Home safely.`;
      }
    }

    // Safety fallback if LLM skipped, failed, or violated mustMove / non-repeat rules
    const repeatedLast =
      decision &&
      this.state.lastAction &&
      normalizeActionLabel(decision.action) === normalizeActionLabel(this.state.lastAction);
    const stuckEscapeBypass =
      awayFromHomeForMove && (singleCountryForMove || coinsForMove < ECONOMY.TICKET_COST.boat);
    const stayedWhenForced = decision && mustMove && decision.target === this.state.place && !stuckEscapeBypass;
    const validTarget = decision && Boolean(findAnyPlace(decision.target, this.world) || isValidPlace(decision.target));

    if (!decision || !validTarget || repeatedLast || stayedWhenForced) {
      const requestedLabel = this.state.providerMode || 'auto';
      const detailReason =
        fallbackReason ||
        (stayedWhenForced ? 'forced_move' : repeatedLast ? 'repeated_action' : 'invalid_decision');
      const reasonTag =
        requestedLabel !== 'auto'
          ? `${requestedLabel} failed: ${detailReason}`
          : detailReason;
      decision = chooseFallbackAction(this.state, reasonTag, {
        mustMove,
        customPlaces: this.world?.places || [],
      });
      decision.by = `fallback (${String(reasonTag).slice(0, 140)})`;
      decision.provider = 'fallback';
      this.state.counters.fallbackCount += 1;
      this.state.lastProvider = 'fallback';
      this.state.lastModel = 'fallback';
      this.state.lastFallbackReason = reasonTag;
      this.state.lastAnsweredAt = tr.iso;
      this.dirty = true;
      this.logEvent(`Fallback answered (requested=${requestedLabel}): ${String(reasonTag).slice(0, 160)}`);
      console.warn(
        `[CAPPYLORD] FALLBACK USED | requested=${requestedLabel} | trigger=${triggerReason} | reason=${reasonTag} | chosen="${decision.action}" -> ${decision.target}`
      );
    }

    // Execute at most ONE safe world/life tool per tick BEFORE logging the single diary entry
    // so `go_to` never writes two conflicting diary lines on the same tick!
    let worldChangedImmediate = false;
    let toolRes = null;
    if (decision.toolCall && this.world) {
      const requestedUrl = normalizeHttpUrl(
        decision.toolCall?.args?.url || decision.toolCall?.url || ''
      );
      const cachedPreview =
        (requestedUrl && this._lastTickLinkPreviews?.get(requestedUrl)) ||
        (requestedUrl && this.linkPreviewCache.get(requestedUrl)) ||
        this._lastTickFirstSharedLink ||
        null;
      toolRes = await executeWorldTool({
        world: this.world,
        state: this.state,
        toolCall: decision.toolCall,
        tr,
        nowMs,
        cachedLinkPreview: cachedPreview,
        allowedUrls: this.state.allowedUrls || [],
      });
      if (toolRes.ok) {
        console.log(`[CAPPYLORD] TOOL OK | ${toolRes.tool} | ${toolRes.log}`);
        if (toolRes.worldChanged) {
          this.dirtyWorld = true;
          // Big proposals and visited links flush right away; small things/plants/memories batch every ~3 min!
          if (
            toolRes.proposed ||
            toolRes.tool === 'create_place' ||
            toolRes.tool === 'expand_map' ||
            toolRes.tool === 'view_link' ||
            toolRes.tool === 'fetch_url'
          ) {
            worldChangedImmediate = true;
            if (toolRes.proposed || toolRes.tool === 'create_place' || toolRes.tool === 'expand_map') {
              sendCappyNotification({
                type: 'proposal',
                title: toolRes.proposal?.name || toolRes.proposal?.tool || 'Proposal',
                detail: toolRes.proposal?.question,
                state: this.state,
                tr,
              }).catch(() => {});
            }
          } else if (toolRes.item) {
            sendCappyNotification({
              type: 'build',
              title: toolRes.item.name || toolRes.item.kind,
              detail: toolRes.item.placeId || this.state.place,
              state: this.state,
              tr,
            }).catch(() => {});
          }
        }
        if (toolRes.moodTag) this.state.moodTag = toolRes.moodTag;
        if (toolRes.timeOverride) this.state.timeOverride = toolRes.timeOverride;
        if (toolRes.askQuestionText) {
          this.recordCreatorAsk(toolRes.askQuestionText, tr);
        }
        if (toolRes.doorAction === 'open' || toolRes.doorAction === 'close') {
          const isOpen = toolRes.doorAction === 'open';
          if (toolRes.doorTarget === 'nightclub') {
            this.state.cityDoors.nightclubOpen = isOpen;
          } else if (toolRes.doorTarget === 'restaurant') {
            this.state.cityDoors.restaurantOpen = isOpen;
          } else if (toolRes.doorTarget === 'shops') {
            this.state.cityDoors.shopsOpen = isOpen;
          } else if (toolRes.doorTarget === 'hotel') {
            this.state.cityDoors.hotelOpen = isOpen;
          } else {
            this.state.homeDoorOpen = isOpen;
          }
          this.dirty = true;
        }
        if (toolRes.tool === 'talk_to_npc') {
          const activeList = getActiveNpcsAtCurrentScene(this.state);
          const pickNpc =
            (toolRes.talkNpcTarget &&
              activeList.find(
                (n) =>
                  n.id === toolRes.talkNpcTarget.toLowerCase() ||
                  n.name.toLowerCase().includes(toolRes.talkNpcTarget.toLowerCase())
              )) ||
            activeList.find((n) => n.kind === 'human' && n.presentNow) ||
            activeList[0];
          if (pickNpc) {
            const npcRes = talkToNpc({
              state: this.state,
              npcId: pickNpc.id,
              message: toolRes.talkNpcNote || 'hello!',
              speaker: 'CAPPYLORD',
              tr,
            });
            if (npcRes.ok) {
              this.dirty = true;
              if (npcRes.newlyLearned) {
                toolRes.log = `${npcRes.npc.name} said: "${npcRes.reply.text}" [Learned: ${npcRes.newlyLearned.lesson}]`;
                this.logEvent(`Learned from ${npcRes.npc.name}: ${npcRes.newlyLearned.lesson}`);
              } else {
                toolRes.log = `${npcRes.npc.name} said: "${npcRes.reply.text}"`;
              }
            }
          }
        }
        if (toolRes.tool === 'city_choice') {
          const choiceRes = applyCityChoice({
            state: this.state,
            choiceId: toolRes.cityChoiceId,
            optionId: toolRes.cityChoiceOption,
            tr,
            nowMs,
            friends: this.friends,
          });
          if (choiceRes.ok) {
            toolRes.log = choiceRes.feelingNote;
            this.dirty = true;
            this.logEvent(`City choice: ${choiceRes.entry.choiceMade} (coins ${choiceRes.coinsBefore}->${choiceRes.coinsAfter})`);
            if (choiceRes.headHomeReady) {
              decision.target = 'pond';
              decision.travelMode = 'train';
            }
          } else {
            toolRes.log = choiceRes.error || 'could not apply choice';
          }
        }
        if (toolRes.tool === 'busk_music') {
          const buskRes = earnCoinsAtBusker({ state: this.state, tr, nowMs });
          if (buskRes.ok) {
            toolRes.log = buskRes.log;
            this.dirty = true;
            this.logEvent(buskRes.log);
          } else {
            toolRes.log = buskRes.error || 'cannot busk right now';
          }
        }
        if (toolRes.tool === 'create_art' && toolRes.artCreate) {
          const artRes = this.recordArtPiece(toolRes.artCreate, tr);
          if (artRes.ok) {
            decision.target = 'mango_tree';
            toolRes.log = `Created "${artRes.piece.title}" (${artRes.piece.medium} on ${artRes.piece.surface}) -> ${artRes.piece.placement}`;
            this.dirty = true;
            this.logEvent(toolRes.log);
          } else {
            toolRes.log = artRes.error || 'Art Studio is only at Palm Grove on Home Island.';
          }
        }
        if (toolRes.tool === 'place_art' && toolRes.artPlace) {
          const moveRes = this.moveArtPiece(toolRes.artPlace.ref, toolRes.artPlace.placement, tr);
          if (moveRes.ok) {
            toolRes.log = `Placed "${moveRes.piece.title}" in ${moveRes.piece.placement}`;
            this.dirty = true;
            this.logEvent(toolRes.log);
          } else {
            toolRes.log = moveRes.error || 'could not find that artwork';
          }
        }
        if (toolRes.moveTo && findAnyPlace(toolRes.moveTo, this.world) && !this.state.travel?.active) {
          decision.target = toolRes.moveTo;
        }
      } else if (toolRes.reason && toolRes.reason !== 'no_tool') {
        console.log(`[CAPPYLORD] TOOL SKIPPED | reason=${toolRes.reason}`);
        toolRes = null;
      } else {
        toolRes = null;
      }
    }

    // Record emergent discoveries + creator asks immediately
    const discoveredSomething = this.recordEmergentDiscoveries(decision, tr);

    // If a link failed to load and Cappy didn't say anything useful, tell Viresh honestly.
    if (toolRes && toolRes.linkFailed && (!decision.say || decision.say.trim() === '...')) {
      decision.say = `Viresh, I tried opening that link but it failed (${toolRes.error || 'could not load'}). Could you try another link?`.slice(0, 600);
    } else if (
      toolRes &&
      (toolRes.tool === 'view_link' || toolRes.tool === 'fetch_url') &&
      toolRes.linkPreview?.ok &&
      (!decision.say || decision.say.trim() === '...')
    ) {
      const lp = toolRes.linkPreview;
      decision.say = `I visited ${lp.title || lp.url} and saw: ${lp.description || lp.summary || 'the page'}`.slice(0, 600);
    }

    this._lastTickLinkPreviews = null;
    this._lastTickFirstSharedLink = null;

    // If there were unseen messages from Viresh or Guests, advance multi-tick chunk delivery or mark seen
    const deliveryPlan = Array.isArray(this._lastTickDeliveryPlan) ? this._lastTickDeliveryPlan : [];
    this._lastTickDeliveryPlan = null;
    const planById = new Map(deliveryPlan.map((p) => [p.msg.id, p]));
    const unseenMsgs = (this.state.talkMessages || []).filter(
      (m) => m && (m.from === 'viresh' || m.from === 'guest') && !m.seenByCappy
    );
    if (unseenMsgs.length > 0 && decision.by && decision.by !== 'fallback') {
      const replyClean =
        decision.say && decision.say.trim() && decision.say.trim() !== '...'
          ? decision.say.trim().slice(0, 1200)
          : '';
      for (const m of unseenMsgs) {
        const plan = planById.get(m.id);
        if (plan && !plan.complete) {
          m.deliveredChunkIndex = plan.nextChunkIndex;
          continue;
        }
        m.seenByCappy = true;
        delete m.deliveredChunkIndex;
        // Link seen status & reply straight back into the searchable Creator Log
        if (Array.isArray(this.state.creatorLog)) {
          const logItem = this.state.creatorLog.find((e) => e && e.id === m.id);
          if (logItem) {
            logItem.status = 'read';
            logItem.readAt = tr.iso;
            if (replyClean) {
              logItem.repliedAt = tr.iso;
              logItem.replyText = replyClean;
            }
          }
        }
      }
      const lastUnseen = unseenMsgs[unseenMsgs.length - 1];
      if (replyClean) {
        this.state.talkMessages = [
          ...(this.state.talkMessages || []),
          {
            id: `rep_${Date.now().toString(36)}`,
            from: 'cappy',
            speaker: 'cappy',
            text: replyClean,
            t: tr.iso,
            replyToId: lastUnseen.id,
            replyToSpeaker: lastUnseen.from === 'viresh' ? 'creator_Viresh (admin)' : 'guest',
            replyToName: lastUnseen.from === 'viresh' ? 'Viresh' : (lastUnseen.guestName || 'Friend'),
          },
        ].slice(-50);
      }
      this.dirty = true;
    }

    // Check if Cappy acknowledged any unread creator notes/reminders emergently
    this.acknowledgeNotesFromDecision(decision, toolRes, tr);

    // Deterministic need updates (selection)
    const sel = applyActionSelectionNeeds(this.state, decision.action, decision.target);
    this.state.needs = sel.needs;

    // Resolve gentle visit invite if Cappy answered (yes / no / later)
    if (this.state.pendingInvite) {
      const reply =
        decision.inviteReply ||
        (decision.target === this.state.pendingInvite.place ? 'yes' : 'later');
      const invitedPlace = this.state.pendingInvite.place;
      console.log(`[CAPPYLORD] invite reply | place=${invitedPlace} | reply=${reply}`);
      this.state.lastInviteReply = {
        place: invitedPlace,
        prompt: this.state.pendingInvite.prompt,
        reply,
        t: tr.iso,
      };
      this.state.pendingInvite = null;
      this.dirty = true;
    }

    // Handle pick_up / drop tools
    let pickedOrDroppedNote = null;
    if (toolRes?.tool === 'pick_up' && this.world?.foods) {
      const item = findFoodItem(this.world.foods, toolRes.foodQuery || decision.action, decision.target);
      if (item && item.amount > 0) {
        if (!item.ephemeral) {
          item.amount = Math.max(0, item.amount - 1);
          this.dirtyWorld = true;
        }
        this.state.carryingFood = {
          id: item.id,
          name: item.name,
          hunger_restore: item.hunger_restore,
          taste: item.taste,
        };
        pickedOrDroppedNote = `Cappy picked up a ${item.name}`;
      }
    } else if (toolRes?.tool === 'drop') {
      if (this.state.carryingFood) {
        const droppedName = this.state.carryingFood.name || 'food';
        const match = this.world?.foods?.[this.state.carryingFood.id];
        if (match && match.amount < (match.maxAmount || 6)) {
          match.amount += 1;
          this.dirtyWorld = true;
        }
        this.state.carryingFood = null;
        pickedOrDroppedNote = `Cappy dropped ${droppedName}`;
      }
    }

    // Move if target changed — if cross-region, BOOK REAL 2.5m TICKET (ZERO teleport!)
    const prevPlace = this.state.place;
    const prevRegion = getTravelPlaceRegion(prevPlace);
    const nextRegion = getTravelPlaceRegion(decision.target);
    let moved = false;

    if (this.state.travel?.active) {
      // Strictly locked onboard vehicle until etaMs arrives
      decision.target = prevPlace;
      this.state.ticksAtCurrentPlace = 1;
    } else if (decision.target !== prevPlace && prevRegion !== nextRegion) {
      const chosenMode =
        decision.travelMode ||
        toolRes?.travelMode ||
        getRecommendedTravelMode(prevPlace, decision.target) ||
        'boat';
      const ticketCost = getTicketCost(chosenMode);
      const coinsNow = Number.isFinite(Number(this.state.coins)) ? Math.max(0, Number(this.state.coins)) : ECONOMY.STARTING_COINS;
      const goingHomeRegion = nextRegion === 'island' || decision.target === 'home' || decision.target === 'pond' || Boolean(toolRes?.freeRideHome);
      const isColdOrHungryStuck =
        prevRegion === 'snow_country' ||
        (this.state.needs?.hunger ?? 0.5) < 0.35 ||
        (this.state.needs?.energy ?? 0.5) < 0.35 ||
        Boolean(this.state.jetLagged) ||
        (this.state.ticksAtCurrentPlace || 0) >= CONFIG.maxTicksAtPlace;
      const allowFreeReturn =
        prevRegion !== 'island' &&
        goingHomeRegion &&
        (Boolean(toolRes?.freeRideHome) || Boolean(toolRes?.rescueAsk) || (coinsNow < ticketCost && (mustMove || isColdOrHungryStuck)));

      if (allowFreeReturn) {
        const rescueDest = nextRegion === 'island' && decision.target !== prevPlace ? decision.target : 'home';
        this.ensureSafeWayHomeLesson(tr);
        this.beginRealTransit({
          fromPlace: prevPlace,
          toPlace: rescueDest,
          mode: chosenMode || 'boat',
          initiatedBy: toolRes?.rescueAsk ? 'viresh_rescue' : 'free_return',
          durationMs: Math.min(CONFIG.travelDurationMs, 30_000),
          freeRide: true,
          tr,
          nowMs,
        });
        decision.target = prevPlace;
        decision.travelMode = chosenMode || 'boat';
      } else if (coinsNow < ticketCost) {
        decision.target = prevPlace;
        this.state.lastSay = `I only have ${coinsNow} coins right now — a ${chosenMode} ticket costs ${ticketCost}. I can take a free rescue ride home or ask Viresh for help!`.slice(0, 600);
        this.logEvent(`Travel blocked: need ${ticketCost} coins for ${chosenMode}, have ${coinsNow} (free return home available)`);
      } else {
        this.state.coins = coinsNow - ticketCost;
        this.beginRealTransit({
          fromPlace: prevPlace,
          toPlace: decision.target,
          mode: chosenMode,
          initiatedBy: 'cappy',
          tr,
          nowMs,
        });
        decision.target = prevPlace; // Stays at departure/onboard until real landing completes!
        decision.travelMode = chosenMode;
      }
    } else {
      moved = decision.target !== prevPlace;
      this.state.place = decision.target;
      this.state.insideHome = decision.target === 'home' && Boolean(this.state.homeDoorOpen);
      this.state.ticksAtCurrentPlace = moved ? 1 : (this.state.ticksAtCurrentPlace || 0) + 1;
      this.state.placeVisits = this.state.placeVisits || {};
      this.state.placeVisits[decision.target] = (this.state.placeVisits[decision.target] || 0) + 1;
      if (moved) {
        console.log(`[CAPPYLORD] moved ${prevPlace} -> ${decision.target}`);
      }
    }

    // Apply action effects & side effects (ZERO auto-feed; food interactions disabled mid-transit)
    let mailFlushed = false;
    let creationFlushed = false;
    let eatenFoodNote = null;
    const wantsToEat = !this.state.travel?.active && (toolRes?.tool === 'eat' || decision.category === 'eat');
    const coinsAtEat = Number.isFinite(Number(this.state.coins)) ? Math.max(0, Number(this.state.coins)) : ECONOMY.STARTING_COINS;
    const criticalHunger = (this.state.needs?.hunger ?? 0.5) < 0.35;
    if (wantsToEat) {
      const q = toolRes?.foodQuery || decision.action;
      let chosenFood = null;
      if (
        this.state.carryingFood &&
        (!toolRes?.foodQuery ||
          String(this.state.carryingFood.name || '').toLowerCase().includes(String(toolRes.foodQuery).toLowerCase()))
      ) {
        chosenFood = { ...this.state.carryingFood, fromCarry: true };
        this.state.carryingFood = null;
      } else if (this.world?.foods) {
        chosenFood = findFoodItem(this.world.foods, q, decision.target);
      }
      if (chosenFood) {
        if (!chosenFood.fromCarry && !chosenFood.ephemeral && chosenFood.amount > 0) {
          chosenFood.amount = Math.max(0, chosenFood.amount - 1);
          this.dirtyWorld = true;
        }
        this.state.needs = applySpecificFoodHunger(this.state.needs, chosenFood.hunger_restore);
        eatenFoodNote = `Cappy ate ${chosenFood.name}`;
      } else if (coinsAtEat === 0 && criticalHunger) {
        const mealPlace = decision.target || prevPlace || 'home';
        this.state.emergencyMealsUsed = this.state.emergencyMealsUsed || {};
        if (!this.state.emergencyMealsUsed[mealPlace]) {
          this.state.emergencyMealsUsed[mealPlace] = tr.iso;
          this.state.needs = applySpecificFoodHunger(this.state.needs, 0.48);
          this.state.needs.energy = Math.min(1, Math.round(((this.state.needs.energy ?? 0.4) + 0.12) * 10000) / 10000);
          eatenFoodNote = `Emergency free meal at ${mealPlace} (0 coins, critical hunger)`;
          this.logEvent(eatenFoodNote);
          this.dirty = true;
        }
      }
    } else if (!this.state.travel?.active && coinsAtEat === 0 && criticalHunger && prevRegion !== 'island') {
      // Even if model didn't use 'eat' while starving with 0 coins away from home, grant 1 free emergency meal once per place if hungry < 0.25
      if ((this.state.needs?.hunger ?? 0.5) < 0.25) {
        const mealPlace = this.state.place || prevPlace || 'home';
        this.state.emergencyMealsUsed = this.state.emergencyMealsUsed || {};
        if (!this.state.emergencyMealsUsed[mealPlace]) {
          this.state.emergencyMealsUsed[mealPlace] = tr.iso;
          this.state.needs = applySpecificFoodHunger(this.state.needs, 0.48);
          this.state.needs.energy = Math.min(1, Math.round(((this.state.needs.energy ?? 0.4) + 0.1) * 10000) / 10000);
          eatenFoodNote = `Emergency free meal at ${mealPlace} (0 coins, critical hunger)`;
          this.logEvent(eatenFoodNote);
          this.dirty = true;
        }
      }
    } else if (decision.category === 'email_viresh') {
      if (emailGate.allowed && decision.content && decision.by && decision.by !== 'fallback') {
        const mailRes = await sendEmailToViresh({
          subject: `CAPPYLORD from ${decision.target}`,
          text: decision.content,
        });
        if (mailRes.ok) {
          this.state.counters.emailsToday += 1;
          this.state.counters.lastEmailAtMs = nowMs;
          this.state.needs = applyActionCompletionNeeds(this.state.needs, 'email_viresh');
          mailFlushed = true;
        } else {
          this.state.lastError = mailRes.error;
        }
      }
    } else {
      this.state.needs = applyActionCompletionNeeds(this.state.needs, decision.category);
    }

    if (decision.category === 'draw' && decision.content) {
      this.state.counters.drawingsCount += 1;
      const fileName = `creations/${tr.date}_${String(this.state.counters.drawingsCount).padStart(4, '0')}.svg`;
      this.queueCreation(fileName, decision.content);
      this.state.latestDrawing = { svg: decision.content, place: decision.target, t: tr.iso, say: decision.say, file: fileName };
      creationFlushed = true;
    }

    if (decision.category === 'write' && decision.content) {
      this.state.counters.writingsCount += 1;
      const fileName = `creations/${tr.date}_${String(this.state.counters.writingsCount).padStart(4, '0')}.txt`;
      this.queueCreation(fileName, decision.content);
      this.state.latestWriting = { text: decision.content, place: decision.target, t: tr.iso, say: decision.say, file: fileName };
      creationFlushed = true;
    }

    if (decision.goalUpdate) {
      this.applyGoalUpdate(decision.goalUpdate, tr);
    }

    this.state.lastAction = decision.action;
    this.state.action = decision.action;
    this.state.category = decision.category;
    this.state.target = decision.target;
    this.state.phase = 'doing';
    this.state.walkTicksLeft = 0;
    this.state.actionTicksLeft = 1;
    this.state.pendingReason = decision.reason;
    this.state.pendingSay = decision.say;
    this.state.pendingBy = decision.by;

    this.state.recentActions = [
      ...(this.state.recentActions || []),
      { action: decision.action, category: decision.category, target: decision.target, t: tr.iso, by: decision.by },
    ].slice(-CONFIG.maxRecentActions);

    this.recordSay(decision.say);
    const diaryReason =
      eatenFoodNote
        ? `${decision.reason} | ${eatenFoodNote}`.slice(0, 120)
        : pickedOrDroppedNote
        ? `${decision.reason} | ${pickedOrDroppedNote}`.slice(0, 120)
        : toolRes && toolRes.log
        ? `${decision.reason} | ${toolRes.log}`.slice(0, 120)
        : decision.reason;
    const diarySay =
      eatenFoodNote
        ? `${eatenFoodNote} — ${decision.say}`.slice(0, 800)
        : pickedOrDroppedNote
        ? `${pickedOrDroppedNote} — ${decision.say}`.slice(0, 800)
        : toolRes && toolRes.doorAction
        ? `${toolRes.log} — ${decision.say}`.slice(0, 800)
        : toolRes && toolRes.diaryNote
        ? toolRes.diaryNote
        : toolRes && toolRes.proposed && toolRes.proposal?.question
        ? `Proposed: ${toolRes.proposal.question}`
        : toolRes && (toolRes.tool === 'learn_word' || toolRes.tool === 'save_memory')
        ? `Learned: ${toolRes.log}`
        : toolRes && toolRes.linkFailed
        ? `Link failed: ${toolRes.error || 'could not open link'}`
        : toolRes && (toolRes.tool === 'view_link' || toolRes.tool === 'fetch_url') && toolRes.linkPreview?.ok
        ? `Visited ${toolRes.linkPreview.title || 'link'}: ${decision.say}`.slice(0, 800)
        : toolRes && ['create_thing', 'plant_tree', 'decorate', 'build_path', 'make_food'].includes(toolRes.tool)
        ? `Built: ${toolRes.log}`
        : decision.say;
    this.pushDiary(tr, {
      place: decision.target,
      action: toolRes ? `${decision.action} [${toolRes.tool}]`.slice(0, 48) : decision.action,
      category: decision.category,
      reason: diaryReason,
      say: diarySay,
      reflection: decision.reflection,
      learned: decision.learned,
      by: decision.by,
    });
    if (decision.learned && !(toolRes && (toolRes.tool === 'learn_word' || toolRes.tool === 'save_memory'))) {
      this.pushDiary(tr, {
        place: decision.target,
        action: 'learned',
        reason: `Learned: ${decision.learned}`.slice(0, 120),
        say: `Learned: ${decision.learned}`.slice(0, 140),
        by: decision.by,
      });
    }
    if (decision.askCreator && !(toolRes && toolRes.tool === 'ask_question')) {
      this.pushDiary(tr, {
        place: decision.target,
        action: 'proposed',
        reason: `Proposed: ${decision.askCreator}`.slice(0, 120),
        say: `Proposed: ${decision.askCreator}`.slice(0, 140),
        by: decision.by,
      });
    }
    this.dirty = true;

    // Immediate flush ONLY on big proposals / discoveries / mail / creations.
    // Small world.json edits batch every CONFIG.worldSaveEveryMs (3 min) to cut GitHub API churn!
    const worldBatchDue =
      this.dirtyWorld && nowMs - (this.lastWorldFlushMs || 0) >= CONFIG.worldSaveEveryMs;
    if (discoveredSomething || mailFlushed || creationFlushed || worldChangedImmediate || worldBatchDue) {
      await this.flushMemory(
        `memory: ${decision.by} at ${decision.target}${this.dirtyWorld ? ' + world.json' : ''}`
      );
    }
  }

  async tick() {
    if (!this.ready) {
      console.log('[CAPPYLORD] tick skipped: brain not ready yet');
      return;
    }
    if (this.tickInFlight) {
      console.warn('[CAPPYLORD] tick skipped: previous tick still in flight');
      return;
    }
    this.tickInFlight = true;
    try {
      const nowMs = Date.now();
      const tr = getTrinidadNow(new Date(nowMs));
      this.resetDailyCountersIfNeeded(tr);
      this.pruneStaleWants(nowMs);
      this.state.counters.totalTicks += 1;

      const n = this.state.needs;
      console.log(
        `[CAPPYLORD] tick #${this.state.counters.totalTicks} | ${tr.iso.slice(11, 19)} AST | place=${this.state.place} (${this.state.ticksAtCurrentPlace || 0}/${CONFIG.maxTicksAtPlace}) | last="${this.state.lastAction || 'none'}" | h=${n.hunger.toFixed(2)} e=${n.energy.toFixed(2)} j=${n.joy.toFixed(2)} cu=${n.curiosity.toFixed(2)} c=${n.chill.toFixed(2)} b=${n.boredom.toFixed(2)}`
      );

      if (isSleepTime(tr)) {
        if (!this.state.sleep.isSleeping) {
          this.state.sleep.isSleeping = true;
          this.state.sleep.needsWakeDream = true;
          this.state.phase = 'sleeping';
          this.state.action = null;
          this.state.target = null;
          this.pushDiary(tr, {
            place: this.state.place,
            action: 'sleep_night',
            reason: '02:00-05:00 AST quiet hours',
            say: '...',
            by: 'system',
          });
          await this.flushMemory(`sleep: ${tr.date}`);
        } else {
          console.log('[CAPPYLORD] sleeping (02:00-05:00 AST quiet hours)');
        }
        return;
      }

      if (this.state.sleep.isSleeping || this.state.sleep.needsWakeDream) {
        await this.runWakeDream(tr, nowMs);
        await this.chooseAndExecuteNext(tr, nowMs, 'just_woke');
        return;
      }

      // Advance active real-time travel (2-3 min commute -> runway/harbour/station arrival & landing ack!)
      const transitSync = this.syncTravelProgress(nowMs, tr);

      // Refresh real Tunapuna, Trinidad weather (cached every 15m) & step Animal Friends factually
      await getRealTrinidadWeather(tr);
      const envNow = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
      const allPlacesNow = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
      // NOTE: stepFriendsNpc NEVER alters Cappy's needs — Cappy chooses his own reactions!
      this.friends = stepFriendsNpc(this.friends, this.state.place, allPlacesNow, envNow, this.state);
      this.state.friends = this.friends;
      this.friend = this.friends[0];
      this.state.friend = this.friend;

      // Step commuter / City Life NPC hardcoded dialogue loops
      stepCityAndTransitNpcs(this.state, tr);

      // Execute any approved big world creation (create_place / expand_map) right on this tick!
      await this.executeApprovedProposalIfReady(tr);

      // Slow natural food regrow (except Home bowl which Viresh refills)
      if (this.world?.foods && tickFoodRegrow(this.world.foods, nowMs)) {
        this.dirtyWorld = true;
      }

      // Deterministic decay (ONLY Cappy's own actions change needs — no proximity bonuses)
      this.state.needs = applyTickDecay(this.state.needs, this.state.category);
      // Clear jet lag / full belly naturally once Cappy rests or time passes
      if (this.state.jetLagged && (this.state.category === 'sleep' || this.state.category === 'rest') && this.state.needs.energy >= 0.72) {
        this.state.jetLagged = false;
        if (Array.isArray(this.state.behaviorChoicesLog) && this.state.behaviorChoicesLog.length > 0) {
          const latest = this.state.behaviorChoicesLog[this.state.behaviorChoicesLog.length - 1];
          if (latest) latest.energyNextMorning = Math.round(this.state.needs.energy * 100) / 100;
        }
        this.logEvent('Recovered from jet lag after resting');
      }
      if (this.state.fullBelly && nowMs >= (Number(this.state.slowUntilMs) || 0)) {
        this.state.fullBelly = false;
        this.logEvent('Full belly feeling passed naturally');
      }
      this.dirty = true;

      if (transitSync.arrivedJustNow) {
        console.log(`[CAPPYLORD] landed cleanly at ${this.state.place}: "${this.state.lastSay}"`);
        return;
      }

      const trigger = this.state.travel?.active
        ? 'in_transit'
        : (this.state.ticksAtCurrentPlace || 0) >= CONFIG.maxTicksAtPlace
        ? 'must_move_explore'
        : this.state.needs.hunger < CONFIG.interruptLow
        ? 'hunger_low'
        : this.state.needs.energy < CONFIG.interruptLow
        ? 'energy_low'
        : 'next_emergent_step';

      await this.chooseAndExecuteNext(tr, nowMs, trigger);
    } catch (err) {
      if (this.state) this.state.lastError = `tick: ${err?.message || 'error'}`;
      console.error('[CAPPYLORD] tick ERROR (loop will continue):', err?.stack || err?.message || err);
    } finally {
      this.tickInFlight = false;
    }
  }

  async flushMemory(commitMessage = 'memory: save cappy state') {
    if (!this.state) return { ok: false, skipped: true };
    if (this.flushInFlight && this.flushPromise) {
      // Queue a follow-up commit instead of dropping this write!
      this.flushQueued = true;
      this.queuedCommitMessage = commitMessage;
      return this.flushPromise;
    }
    this.flushInFlight = true;
    this.flushPromise = (async () => {
      let lastResult = { ok: false };
      let currentMsg = commitMessage;
      try {
        do {
          this.flushQueued = false;
          const tr = getTrinidadNow();
          const files = [
            { path: 'cappy.json', content: JSON.stringify(this.state, null, 2) },
            {
              path: `diary/${tr.date}.jsonl`,
              content: this.getDiaryList(tr.date).map((d) => JSON.stringify(d)).join('\n') + '\n',
            },
          ];
          if (this.dirtySummary) {
            files.push({ path: 'summary.txt', content: this.summaryText + '\n' });
          }
          if (this.dirtyWorld && this.world) {
            files.push({ path: 'world.json', content: JSON.stringify(this.world, null, 2) });
          }
          const queued = [...this.pendingCreations];
          for (const item of queued) files.push(item);

          const savedWorld = this.dirtyWorld;
          try {
            await commitMemoryBatch(files, currentMsg);
            this.state.lastSavedAt = tr.iso;
            this.state.lastSaveOk = true;
            if (!this.flushQueued) {
              this.dirty = false;
            }
            if (savedWorld) {
              this.dirtyWorld = false;
              this.lastWorldFlushMs = Date.now();
            }
            this.dirtySummary = false;
            this.pendingCreations = this.pendingCreations.slice(queued.length);
            console.log(`[CAPPYLORD] memory saved | files=${files.length} | reason="${currentMsg}" | savedAt=${tr.iso}`);
            lastResult = { ok: true, savedAt: tr.iso };
          } catch (err) {
            this.state.lastSaveOk = false;
            this.dirty = true;
            this.state.lastError = `save: ${err?.message || 'failed'}`;
            console.error('[CAPPYLORD] save error:', err?.message || err);
            lastResult = { ok: false, error: err?.message || 'save_failed' };
            // Don't spin endlessly on a hard network/auth error
            this.flushQueued = false;
          }
          if (this.flushQueued && this.queuedCommitMessage) {
            currentMsg = this.queuedCommitMessage;
            this.queuedCommitMessage = '';
          }
        } while (this.flushQueued);
      } finally {
        this.flushInFlight = false;
        this.flushPromise = null;
      }
      return lastResult;
    })();
    return this.flushPromise;
  }

  recordTelemetry(payload = {}) {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'bad_payload' };
    const tr = getTrinidadNow();
    const clean = {
      x: Number.isFinite(Number(payload.x)) ? Number(payload.x) : undefined,
      z: Number.isFinite(Number(payload.z)) ? Number(payload.z) : undefined,
      yaw: Number.isFinite(Number(payload.yaw)) ? Number(payload.yaw) : undefined,
      speed: Number.isFinite(Number(payload.speed)) ? Math.max(0, Number(payload.speed)) : 0,
      groundType: typeof payload.groundType === 'string' ? payload.groundType.slice(0, 24) : undefined,
      homeDoor: payload.homeDoor === 'open' ? 'open' : 'closed',
      viewer: payload.viewer && typeof payload.viewer === 'object'
        ? {
            active: Boolean(payload.viewer.active),
            x: Number(payload.viewer.x) || 0,
            z: Number(payload.viewer.z) || 0,
            distance: Number(payload.viewer.distance) || 0,
          }
        : { active: false },
      updatedAt: tr.iso,
    };
    this.telemetry = clean;

    const nowMs = Date.now();
    if (payload.stuckInPond || payload.stuckEvent) {
      sendCappyNotification({
        type: 'stuck',
        title: 'Stuck',
        detail: this.state?.place || 'island',
        state: this.state,
        tr,
      }).catch(() => {});
    }
    if (payload.stuckInPond && nowMs - this.lastStuckLogMs > 25_000) {
      this.lastStuckLogMs = nowMs;
      this.pushDiary(tr, {
        place: this.state?.place || 'pond',
        action: 'pond_exit',
        reason: 'in Pond > 5 ticks wanting to leave',
        say: "I'm stuck in Pond, heading to the nearest exit ramp.",
        by: 'awareness',
      });
    } else if (payload.stuckEvent && nowMs - this.lastStuckLogMs > 45_000) {
      this.lastStuckLogMs = nowMs;
      this.pushDiary(tr, {
        place: this.state?.place || 'pond',
        action: 'repath',
        reason: 'blocked 3 ticks, stepped back 1m',
        say: "I'm stuck, stepping back to go around.",
        by: 'awareness',
      });
    }
    if (typeof payload.arrivedNote === 'string' && payload.arrivedNote.trim()) {
      this.pushDiary(tr, {
        place: this.state?.place || 'pond',
        action: 'arrived',
        reason: payload.arrivedNote.trim().slice(0, 100),
        say: payload.arrivedNote.trim().slice(0, 120),
        by: 'awareness',
      });
    }
    return { ok: true };
  }

  async handleAdminThingAction(payload) {
    if (!this.world) return { ok: false, error: 'no_world' };
    const { action, id, x, z, rotation, scale } = payload || {};
    if (!id) return { ok: false, error: 'missing_id' };
    const tr = getTrinidadNow();

    if (action === 'delete') {
      const idx = (this.world.things || []).findIndex((t) => t && t.id === id);
      if (idx === -1) return { ok: false, error: 'item_not_found' };
      const [removed] = this.world.things.splice(idx, 1);
      this.dirtyWorld = true;
      this.pushDiary(tr, {
        place: this.state.place,
        action: 'admin_delete_thing',
        reason: `Viresh deleted ${removed.name || removed.kind}`,
        say: `deleted ${removed.name || removed.kind}`,
        by: 'viresh',
      });
      await this.flushMemory(`admin: deleted thing ${id}`);
      return { ok: true, world: this.world };
    }

    const item = (this.world.things || []).find((t) => t && t.id === id);
    if (!item) return { ok: false, error: 'item_not_found' };

    if (action === 'move') {
      if (Number.isFinite(x)) item.x = Number(x);
      if (Number.isFinite(z)) item.z = Number(z);
      const gy = getServerWalkableSurfaceY(item.x, item.z, this.world.expansions);
      const h = getExpectedBuildHeight(item);
      item.groundY = gy;
      item.height = h;
      item.y = Math.round((gy + h / 2) * 1000) / 1000;
    } else if (action === 'rotate') {
      item.rotation = Number.isFinite(rotation) ? rotation : ((item.rotation || 0) + Math.PI / 2);
    } else if (action === 'resize') {
      item.scale = Number.isFinite(scale) ? scale : 1.0;
    }

    this.dirtyWorld = true;
    this.pushDiary(tr, {
      place: this.state.place,
      action: `admin_${action}_thing`,
      reason: `Viresh updated ${item.name || item.kind}`,
      say: `updated ${item.name || item.kind}`,
      by: 'viresh',
    });
    await this.flushMemory(`admin: ${action} thing ${id}`);
    return { ok: true, world: this.world };
  }

  getStudioSongs() {
    const raw = this.state?.studioSongs || {};
    return {
      cappy: Array.isArray(raw.cappy) ? raw.cappy : [],
      visitor: Array.isArray(raw.visitor) ? raw.visitor : [],
    };
  }

  getStudioSongById(id) {
    const cleanId = String(id || '').trim().slice(0, 64);
    if (!cleanId) return null;
    const { cappy, visitor } = this.getStudioSongs();
    return cappy.find((s) => s && s.id === cleanId) || visitor.find((s) => s && s.id === cleanId) || null;
  }

  async saveStudioSong(payload, { role = 'guest', guestName = 'Visitor' } = {}) {
    if (!this.state) return { ok: false, error: 'not_ready' };
    const isAdmin = role === 'admin';
    const validInstruments = ['piano', 'steel_pan', 'violin', 'hang_drum', 'guitar'];
    const rawTitle = typeof payload?.title === 'string' ? payload.title.trim() : '';
    const title = rawTitle.replace(/[\r\n\t]+/g, ' ').slice(0, 80) || 'Untitled Melody';
    const rawInst = typeof payload?.primaryInstrument === 'string'
      ? payload.primaryInstrument.trim()
      : typeof payload?.instrument === 'string'
      ? payload.instrument.trim()
      : 'piano';
    const primaryInstrument = validInstruments.includes(rawInst) ? rawInst : 'piano';
    const requestedBucket = payload?.ownerBucket === 'cappy' ? 'cappy' : 'visitor';
    // Guests can ONLY save into the visitor bucket
    const ownerBucket = isAdmin ? requestedBucket : 'visitor';
    const authorName =
      ownerBucket === 'cappy'
        ? 'Cappy'
        : this.sanitizeGuestName(payload?.authorName || payload?.author || guestName || 'Visitor');
    const bpmNum = Number(payload?.bpm);
    const bpm = Number.isFinite(bpmNum) ? Math.max(40, Math.min(220, Math.round(bpmNum))) : 100;
    const rawNotes = Array.isArray(payload?.notes) ? payload.notes : [];
    if (rawNotes.length === 0) return { ok: false, error: 'No notes to save.' };
    if (rawNotes.length > 250) return { ok: false, error: 'Too many notes (max 250).' };

    const cleanNotes = [];
    for (const n of rawNotes) {
      const midi = Number(n?.midi);
      const startMs = Number(n?.startMs);
      const durationMs = Number(n?.durationMs);
      if (!Number.isFinite(midi) || midi < 21 || midi > 108) continue;
      if (!Number.isFinite(startMs) || startMs < 0 || startMs > 600_000) continue;
      if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > 30_000) continue;
      const nInst = validInstruments.includes(n?.instrument) ? n.instrument : primaryInstrument;
      const velNum = Number(n?.velocity);
      cleanNotes.push({
        id: String(n?.id || `${Date.now().toString(36)}_${cleanNotes.length}`).slice(0, 48),
        midi: Math.round(midi),
        startMs: Math.round(startMs),
        durationMs: Math.max(120, Math.round(durationMs)),
        instrument: nInst,
        velocity: Number.isFinite(velNum) ? Math.max(0.1, Math.min(1, velNum)) : 0.85,
      });
    }
    if (cleanNotes.length === 0) return { ok: false, error: 'No valid notes to save.' };
    cleanNotes.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);

    const rawId = typeof payload?.id === 'string' ? payload.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
    const songId = rawId || `song_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const song = {
      id: songId,
      title,
      authorName,
      ownerBucket,
      primaryInstrument,
      bpm,
      timeSignature: '4/4',
      notes: cleanNotes,
      createdAt: new Date().toISOString(),
    };

    if (!this.state.studioSongs || typeof this.state.studioSongs !== 'object') {
      this.state.studioSongs = { cappy: [], visitor: [] };
    }
    const maxCap = ownerBucket === 'cappy' ? 60 : 80;
    const prev = Array.isArray(this.state.studioSongs[ownerBucket]) ? this.state.studioSongs[ownerBucket] : [];
    const next = [song, ...prev.filter((s) => s && s.id !== songId)].slice(0, maxCap);
    this.state.studioSongs[ownerBucket] = next;
    this.dirty = true;
    this.logEvent(`Music Studio saved "${title}" (${cleanNotes.length} notes) in ${ownerBucket} bucket.`);
    await this.flushMemory(`studio: saved ${ownerBucket} song "${title}"`);
    return { ok: true, song, songs: this.getStudioSongs() };
  }

  async deleteStudioSong(id, { role = 'guest' } = {}) {
    if (!this.state?.studioSongs) return { ok: false, error: 'not_found' };
    const cleanId = String(id || '').trim().slice(0, 64);
    if (!cleanId) return { ok: false, error: 'missing_id' };
    const isAdmin = role === 'admin';
    let removed = false;

    if (isAdmin && Array.isArray(this.state.studioSongs.cappy)) {
      const before = this.state.studioSongs.cappy.length;
      this.state.studioSongs.cappy = this.state.studioSongs.cappy.filter((s) => s && s.id !== cleanId);
      if (this.state.studioSongs.cappy.length < before) removed = true;
    }
    if (!removed && Array.isArray(this.state.studioSongs.visitor)) {
      const before = this.state.studioSongs.visitor.length;
      this.state.studioSongs.visitor = this.state.studioSongs.visitor.filter((s) => s && s.id !== cleanId);
      if (this.state.studioSongs.visitor.length < before) removed = true;
    }
    if (!removed) {
      return { ok: false, error: isAdmin ? 'Song not found.' : 'Only admin can delete Cappy saves.' };
    }
    this.dirty = true;
    await this.flushMemory(`studio: deleted song ${cleanId}`);
    return { ok: true, songs: this.getStudioSongs() };
  }

  syncMuseumGallery() {
    this.state.artPieces = Array.isArray(this.state.artPieces) ? this.state.artPieces : [];
    const museumItems = this.state.artPieces.filter((p) => p && p.placement !== 'doorstep');
    this.state.museumGallery = {
      shelvesCount: Math.max(4, Math.ceil(museumItems.length / 2) * 2),
      items: museumItems,
    };
    return this.state.museumGallery;
  }

  recordArtPiece({ title, medium, surface, tools, inspiredBy, mood, placement = 'museum' }, tr = getTrinidadNow()) {
    // Art Studio exists exclusively back home at Palm Grove (mango_tree) on Home Island
    const homePlaces = new Set([
      'pond', 'mango_tree', 'home', 'garden', 'library', 'gazebo',
      'barrel_den', 'lido_beach', 'market', 'food_court', 'music_corner', 'boat_dock', 'lookout',
    ]);
    if (this.state.travel?.active || !homePlaces.has(String(this.state.place || ''))) {
      return { ok: false, error: 'Art Studio is only at Palm Grove on Home Island. Travel home to create.' };
    }
    this.state.artPieces = Array.isArray(this.state.artPieces) ? this.state.artPieces : [];
    const cleanPlacement = placement === 'doorstep' ? 'doorstep' : 'museum';
    const cleanTools = Array.isArray(tools) && tools.length > 0
      ? tools.slice(0, 8).map((t) => String(t).trim()).filter(Boolean)
      : ['large_palette', 'brushes'];
    const piece = {
      id: `art_${Date.now().toString(36)}_${this.state.artPieces.length + 1}`,
      title: String(title || 'Untitled Study').slice(0, 80),
      medium: String(medium || 'acrylic').slice(0, 40),
      surface: String(surface || 'canvas').slice(0, 40),
      tools: cleanTools,
      inspiredBy: String(inspiredBy || 'island life').slice(0, 160),
      placeId: 'mango_tree',
      mood: String(mood || '').slice(0, 60),
      placement: cleanPlacement,
      t: tr.iso,
    };
    this.state.artPieces.push(piece);
    if (this.state.place !== 'mango_tree') {
      this.state.place = 'mango_tree';
    }
    this.syncMuseumGallery();
    this.dirty = true;
    return { ok: true, piece, museumGallery: this.state.museumGallery };
  }

  moveArtPiece(ref, placement = 'museum', tr = getTrinidadNow()) {
    this.state.artPieces = Array.isArray(this.state.artPieces) ? this.state.artPieces : [];
    const query = String(ref || '').trim().toLowerCase();
    if (!query) return { ok: false, error: 'Missing artwork id or title.' };
    const piece =
      this.state.artPieces.find((p) => String(p.id || '').toLowerCase() === query) ||
      this.state.artPieces.find((p) => String(p.title || '').toLowerCase() === query) ||
      this.state.artPieces.find((p) => String(p.title || '').toLowerCase().includes(query));
    if (!piece) return { ok: false, error: `No artwork found matching "${ref}".` };
    piece.placement = placement === 'doorstep' ? 'doorstep' : 'museum';
    piece.movedAt = tr.iso;
    this.syncMuseumGallery();
    this.dirty = true;
    return { ok: true, piece, museumGallery: this.state.museumGallery };
  }

  getPublicState(role = 'guest') {
    const isAdmin = role === 'admin';
    const nowMs = Date.now();
    const tr = getTrinidadNow(new Date(nowMs));
    // Always evaluate real-time transit progress/arrival cleanly on read so landing is instant at etaMs
    if (this.state?.travel?.active) {
      this.syncTravelProgress(nowMs, tr);
    }
    const todayDiary = this.getDiaryList(tr.date);
    const env = getCachedEnvSnapshot(tr, this.state.timeOverride || 'auto');
    const allPlaces = this.world ? getAllPlaces(this.world) : WORLD_PLACES;
    const awareness = buildSpatialAwareness({
      state: this.state,
      world: this.world,
      env,
      friend: this.friend,
      friends: this.friends,
      telemetry: this.telemetry,
      allPlaces,
    });
    const validPlaceIds = new Set(allPlaces.map((p) => p.id));
    const visitedPlaceIds = Object.keys(this.state.placeVisits || {}).filter(
      (pid) => validPlaceIds.has(pid) && (this.state.placeVisits[pid] || 0) > 0
    );
    const pendingBigProposal = this.world?.pendingProposal || null;
    const normalizedAsks = (this.state.creatorAsks || [])
      .map((a) => this.normalizeCreatorAskEntry(a))
      .filter(Boolean);
    const openAskItems = normalizedAsks.filter((a) => a.status === 'pending');
    const skippedAskItems = normalizedAsks.filter((a) => a.status === 'skipped');
    const doneAskItems = normalizedAsks.filter((a) => a.status === 'done');
    const builtPlaces = (this.world?.places || []).map((p) => ({
      id: p.id,
      kind: 'place',
      name: p.name,
      place: p.connectsToName || p.connectsTo || 'island',
      x: Number.isFinite(p.spotX) ? p.spotX : Number(p.x) || 0,
      z: Number.isFinite(p.spotZ) ? p.spotZ : Number(p.z) || 0,
      date: p.createdDate || p.createdAt || '',
    }));
    const builtThings = (this.world?.things || []).map((t) => ({
      id: t.id,
      kind: t.kind || t.type || 'thing',
      name: t.name || t.kind || 'item',
      place: t.placeId || 'island',
      x: Number(t.x) || 0,
      z: Number(t.z) || 0,
      y: Number.isFinite(t.y) ? t.y : undefined,
      date: t.createdAt || '',
    }));
    const allBuilt = [...builtPlaces, ...builtThings].slice(-40).reverse();

    const baseState = {
      name: CONFIG.identity.name,
      viewerRole: isAdmin ? 'admin' : 'guest',
      trinidadTime: tr.iso,
      artStudio: this.state.artStudio || { built: true, location: 'mango_tree', tools: [] },
      artPieces: this.state.artPieces || [],
      museumGallery: this.state.museumGallery || { shelvesCount: 4, items: [] },
      passports: this.state.passports || [],
      souvenirs: this.state.souvenirs || [],
      travelJournal: (this.state.travelJournal || []).slice(-50),
      jetLagged: Boolean(this.state.jetLagged),
      fullBelly: Boolean(this.state.fullBelly),
      missedLastTrain: Boolean(this.state.missedLastTrain),
      coins: Number.isFinite(Number(this.state.coins)) ? Number(this.state.coins) : 50,
      behaviorChoicesLog: isAdmin ? (this.state.behaviorChoicesLog || []) : undefined,
      moderationTrend: isAdmin ? computeModerationTrend(this.state.behaviorChoicesLog || []) : undefined,
      npcDiscovery: isAdmin ? getNpcDiscoverySummary(this.state) : undefined,
      env,
      awareness,
      friend: awareness.friend,
      friends: awareness.friends || [],
      npcs: getActiveNpcsAtCurrentScene(this.state),
      recentNpcDialogue: (this.state.npcLog || []).slice(-20).reverse(),
      cityDoors: this.state.cityDoors || { nightclubOpen: false, restaurantOpen: false, shopsOpen: false, hotelOpen: false },
      travel: this.state.travel || null,
      travelModes: TRAVEL_MODES,
      homeDoor: awareness.home_door,
      homeDoorOpen: Boolean(this.state.homeDoorOpen),
      insideHome: Boolean(this.state.insideHome),
      carryingFood: this.state.carryingFood || null,
      foods: this.world?.foods || {},
      foodSummary: getFoodSummaryCounts(this.world?.foods),
      creatorStatus: this.getCreatorStatus(),
      talkMessages: (this.state.talkMessages || []).slice(-40),
      creatorNotes: (this.state.creatorNotes || []).slice(-40),
      growth: {
        placesKnown: Math.min(visitedPlaceIds.length, allPlaces.length),
        totalPlaces: allPlaces.length,
        wordsCount: (this.world?.vocabulary || []).length,
        likesCount: (this.state.likes || []).length,
        dislikesCount: (this.state.dislikes || []).length,
        builtCount: builtPlaces.length + builtThings.length,
      },
      proposalsCount: (pendingBigProposal ? 1 : 0) + openAskItems.length,
      builtItems: allBuilt,
      learnedWords: (this.world?.vocabulary || []).slice(-40).reverse(),
      recentMemories: (this.world?.memories || []).slice(-10).reverse(),
      place: this.state.place,
      action: this.state.action,
      category: this.state.category || null,
      target: this.state.target,
      phase: this.state.phase,
      ticksLeft: this.state.actionTicksLeft,
      ticksAtCurrentPlace: this.state.ticksAtCurrentPlace || 0,
      maxTicksAtPlace: CONFIG.maxTicksAtPlace,
      totalTicks: this.state.counters.totalTicks,
      say: this.state.lastSay,
      needs: this.state.needs,
      mood: getMoodLabel(this.state.needs),
      interests: this.state.interests || [],
      likes: this.state.likes || [],
      dislikes: this.state.dislikes || [],
      discoveries: (this.state.discoveries || []).slice(-10).reverse(),
      creatorAsks: [...normalizedAsks].reverse(),
      allAsksCount: normalizedAsks.length,
      openAsksCount: openAskItems.length,
      pendingAsksCount: openAskItems.length,
      doneAsksCount: doneAskItems.length,
      skippedAsksCount: skippedAskItems.length,
      openQuestion: this.state.openQuestion || null,
      lastReflection: this.state.lastReflection || null,
      placeVisits: this.state.placeVisits || {},
      places: this.world ? getAllPlaces(this.world) : WORLD_PLACES,
      moodTag: this.state.moodTag || null,
      timeOverride: this.state.timeOverride || 'auto',
      world: this.world
        ? {
            ...getWorldSummary(this.world),
            places: this.world.places || [],
            things: this.world.things || [],
            paths: this.world.paths || [],
            memories: (this.world.memories || []).slice(-12),
          }
        : null,
      pendingInvite: this.state.pendingInvite || null,
      lastInviteReply: this.state.lastInviteReply || null,
      wants: this.state.wants || [],
      doneWants: (this.state.doneWants || []).slice(-50),
      last10Diary: todayDiary.slice(-10).reverse(),
      latestDrawing: this.state.latestDrawing,
      latestWriting: this.state.latestWriting,
      dream: this.state.sleep.lastDream,
      isSleeping: this.state.sleep.isSleeping,
      fakeBrain: isFakeBrain(),
      lastSavedAt: this.state.lastSavedAt,
      lastSaveOk: this.state.lastSaveOk,
      studioSongs: this.getStudioSongs(),
    };

    if (!isAdmin) {
      return baseState;
    }

    return {
      ...baseState,
      characterSheet: [
        ...ensureLockedSheet(this.state.sheet),
        ...(this.state.addedSheetLines || []).slice(-CONFIG.maxAddedSheetLines),
      ],
      visitSuggestions: GENTLE_VISIT_PROMPTS,
      callsToday: this.state.counters.geminiCallsToday,
      callsCap: null,
      providerMode: this.state.providerMode || 'auto',
      autoRotationIndex: this.state.autoRotationIndex || 0,
      currentProvider: this.getCurrentProvider(),
      lastProvider: this.state.lastProvider || null,
      providerStats: this.state.providerStats || createInitialProviderStats(),
      providerConnections: normalizeProviderConnections(this.state.providerConnections),
      openRouterCooldownUntilMs: Number(this.state.providerStats?.openrouter?.cooldownUntilMs || 0),
      openRouterCooldownReason: this.state.providerStats?.openrouter?.cooldownReason || null,
      mistralPayOnly: Boolean(this.state.providerStats?.mistral?.payOnly),
      mistralWorkingFreeModel: this.state.providerStats?.mistral?.workingFreeModel || null,
      mistralDisabledReason: this.state.providerStats?.mistral?.disabledReason || null,
      hasGeminiKey: hasGeminiApiKey(),
      hasGroqKey: hasGroqApiKey(),
      hasOpenRouterKey: hasOpenRouterApiKey(),
      hasCerebrasKey: hasCerebrasApiKey(),
      hasMistralKey: hasMistralApiKey(),
      hasGrokKey: hasGrokApiKey(),
      keyNamesPresent: getPresentKeyNames(),
      currentModel: this.getCurrentModelLabel(),
      lastModel: this.state.lastModel || null,
      lastAttempts: this.state.lastAttempts || [],
      lastFallbackReason: this.state.lastFallbackReason || null,
      lastAnsweredAt: this.state.lastAnsweredAt || null,
      forcedFailStreak: this.state.forcedFailStreak || 0,
      modelStats: this.state.modelStats || createInitialModelStats(tr.date),
      availableModels: GEMINI_MODELS,
      autoGeminiModels: GEMINI_AUTO_MODELS,
      availableGroqModels: GROQ_MODELS,
      autoGroqModels: GROQ_AUTO_MODELS,
      availableOpenRouterModels: OPENROUTER_MODELS,
      autoOpenRouterModels: OPENROUTER_AUTO_MODELS,
      availableCerebrasModels: CEREBRAS_MODELS,
      availableMistralModels: MISTRAL_MODELS,
      autoProviderOrder: AUTO_PROVIDER_ORDER,
      emailsToday: this.state.counters.emailsToday,
      emailsCap: CONFIG.emailDailyCap,
      refusedCount: this.state.counters.refusedCount,
      fallbackCount: this.state.counters.fallbackCount,
      drawingsCount: this.state.counters.drawingsCount,
      writingsCount: this.state.counters.writingsCount,
      lastError: this.state.lastError || null,
      geminiCooldownUntilMs: 0,
      summary: this.summaryText,
      adminLogs: (this.recentLogs || []).slice(-25).reverse(),
      creatorLog: this.searchCreatorLog({ limit: 80 }),
      unreadCreatorLogCount: this.getUnreadCreatorLogEntries().length,
    };
  }

  classifyDiscoveryForBackup(entry) {
    const text = [
      entry?.reflection || '',
      entry?.learned || '',
      entry?.curiosityQuestion || '',
      entry?.action || '',
    ]
      .join(' ')
      .toLowerCase();
    const realMemoryRe =
      /\b(viresh|pico|shelly|milo|coco|alicia|maya|cruz|mateo|nova|elena|sam|priya|leo|busker|busking|taxi|ticket|coin|museum|art|paint|clay|song|guitar|music|mango|coconut|watermelon|pumpkin|carrot|lettuce|food|eat|dance|club|hotel|restaurant|bistro|cafe|shop|souvenir|photo|boat|plane|train|costa azul|andes|frosthaven|door|guest|friend|trip|travel|sleep|dream|diary)\b/;
    const scienceEchoRe =
      /\b(thermodynamic|entropy|thermal|kinetic|convection|conduction|radiation|gradient|equilibrium|heat transfer|heat retention|heat absorption|surface temperature|temperature difference|light_level|temp_c|energy=|microclimate|ambient|dissipat|evaporat|photon|barometric|humidity|telemetry|baseline|hypothesis|experiment|test something|pattern|variable|metric|rate of|cooling|warming curve|physics|scientific)\b/;
    const hasScience = scienceEchoRe.test(text);
    const hasRealMemory = realMemoryRe.test(text);
    if (hasScience && !hasRealMemory) {
      return { tag: 'ARCHIVE (pure science echo)', reason: 'science/lab-report phrasing without friend, trip, art, NPC, or creator event' };
    }
    if (hasScience && hasRealMemory) {
      return { tag: 'KEEP (real memory)', reason: 'contains real place/person/event mixed with analytical wording — kept verbatim' };
    }
    return { tag: 'KEEP (real memory)', reason: 'real life/world/personal experience' };
  }

  async listCleanSlateBackups() {
    const info = getMemoryRepoInfo();
    if (!info.configured) {
      return { ok: false, error: 'GitHub memory branch is not configured on this server (missing GITHUB_TOKEN / GITHUB_REPO).', ...info, backups: [] };
    }
    const items = await listMemoryDirectory('memory/backups');
    const backups = items
      .filter((f) => f.type === 'file' && f.name.endsWith('.md'))
      .sort((a, b) => b.name.localeCompare(a.name))
      .map((f) => ({
        name: f.name,
        path: f.path,
        size: f.size,
        githubUrl: f.htmlUrl || `https://github.com/${info.repo}/blob/${info.branch}/${f.path}`,
      }));
    return { ok: true, ...info, backups };
  }

  async createCleanSlateBackup() {
    if (!this.state) return { ok: false, error: 'CAPPYLORD state not loaded yet.' };
    const info = getMemoryRepoInfo();
    if (!info.configured) {
      return {
        ok: false,
        error: 'GitHub memory branch is not configured on this server (missing GITHUB_TOKEN / GITHUB_REPO). Run this on the live Render backend.',
        repo: info.repo,
        branch: info.branch,
      };
    }

    const tr = getTrinidadNow();
    const dateStr = tr.date;
    let filePath = `memory/backups/clean-slate-backup-${dateStr}.md`;
    const existing = await readMemoryFile(filePath);
    if (existing.exists) {
      const hhmm = tr.iso.slice(11, 16).replace(':', '');
      filePath = `memory/backups/clean-slate-backup-${dateStr}-${hhmm}.md`;
    }

    const lockedSheet = ensureLockedSheet(this.state.sheet);
    const addedSheetLines = Array.isArray(this.state.addedSheetLines) ? [...this.state.addedSheetLines] : [];
    const fullSheet = [...lockedSheet, ...addedSheetLines];
    const summaryText = String(this.summaryText || '');
    const summaryLines = summaryText ? summaryText.split('\n') : [];
    const discoveries = Array.isArray(this.state.discoveries) ? this.state.discoveries : [];
    const recentSays = Array.isArray(this.state.recentSays) ? [...this.state.recentSays] : [];
    const lastReflection = this.state.lastReflection || null;
    const openQuestion = this.state.openQuestion || null;
    const worldMemories = Array.isArray(this.world?.memories) ? this.world.memories : [];

    const last5Learnings = discoveries
      .filter((d) => d && d.learned)
      .slice(-5)
      .map((d) => ({
        t: d.t || '',
        place: d.place || 'unknown',
        learned: d.learned,
      }));

    let keepCount = 0;
    let archiveCount = 0;
    const discoveryLines = discoveries.map((d, idx) => {
      const cls = this.classifyDiscoveryForBackup(d);
      if (cls.tag.startsWith('KEEP')) keepCount += 1;
      else archiveCount += 1;
      const parts = [
        `### ${idx + 1}. [${cls.tag}] — ${d?.place || 'unknown'} (${d?.t || 'undated'})`,
        `- **Tag reason:** ${cls.reason}`,
      ];
      if (d?.action) parts.push(`- **Action:** ${d.action}`);
      if (d?.reflection) parts.push(`- **Reflection:** ${d.reflection}`);
      if (d?.learned) parts.push(`- **Learned:** ${d.learned}`);
      if (d?.curiosityQuestion) parts.push(`- **Curiosity question:** ${d.curiosityQuestion}`);
      return parts.join('\n');
    });

    const insightEntries = [];
    for (const d of discoveries) {
      if (d?.learned) {
        insightEntries.push(`- [${d.place || 'unknown'} · ${d.t || 'undated'}] **Insight:** ${d.learned}`);
      }
      if (d?.curiosityQuestion) {
        insightEntries.push(`- [${d.place || 'unknown'} · ${d.t || 'undated'}] **Open Question:** ${d.curiosityQuestion}`);
      }
    }
    for (const m of worldMemories) {
      if (m?.note) {
        insightEntries.push(`- [memory bank · ${m.t || m.date || 'undated'}] ${m.note}`);
      }
    }

    const friendsList = Array.isArray(this.friends) ? this.friends : [];
    const friendLines =
      friendsList.length > 0
        ? friendsList.map((f) => `- **${f.name || f.id}** (${f.species || 'friend'}) — at \`${f.place || this.state.place}\`, doing: ${f.activity || f.state || 'nearby'}`)
        : ['- (none loaded)'];

    const travel = this.state.travel || { active: false };
    const travelDesc = travel.active
      ? `IN TRANSIT via ${travel.mode || 'unknown'}: ${travel.from || '?'} -> ${travel.to || '?'} (ETA: ${travel.arriveAt || 'unknown'})`
      : 'Not traveling (stationary)';

    const needs = this.state.needs || {};
    const restoreSnapshot = {
      backupDate: dateStr,
      backupCreatedAt: tr.iso,
      place: this.state.place,
      summaryText,
      addedSheetLines,
      lastReflection,
      openQuestion,
      recentSays,
      discoveries,
    };

    const counts = {
      discoveriesTotal: discoveries.length,
      discoveriesKeep: keepCount,
      discoveriesArchive: archiveCount,
      insightsArchived: insightEntries.length,
      worldMemoriesCount: worldMemories.length,
      summaryLines: summaryLines.length,
      addedSheetLinesCount: addedSheetLines.length,
      characterSheetLinesCount: fullSheet.length,
      recentSaysCount: recentSays.length,
      last5LearningsCount: last5Learnings.length,
    };

    const buildMarkdown = (totalLinesPlaceholder) => [
      `# CappyWorld Clean-Slate Backup — ${dateStr}`,
      '',
      `> Backup before soft clean slate on ${dateStr}. If Cappy goes flat/quiet, restore from this file. Nothing here is deleted, only archived.`,
      '',
      `**Repository:** \`${info.repo}\`  `,
      `**Branch:** \`${info.branch}\` (separate from active memory — Cappy does NOT read this file every tick; for Viresh / restore only)  `,
      `**File Path:** \`${filePath}\`  `,
      `**Created:** \`${tr.iso}\` (Trinidad AST)`,
      '',
      '---',
      '',
      '## Backup Proof Counts',
      '',
      '| Item | Count |',
      '|---|---:|',
      `| Total discoveries | ${counts.discoveriesTotal} |`,
      `| — Tagged KEEP (real memory) | ${counts.discoveriesKeep} |`,
      `| — Tagged ARCHIVE (pure science echo) | ${counts.discoveriesArchive} |`,
      `| Old Insights archived (discoveries + world memory bank) | ${counts.insightsArchived} |`,
      `| Saved world.memories entries | ${counts.worldMemoriesCount} |`,
      `| summary.txt lines | ${counts.summaryLines} |`,
      `| Character sheet lines (locked + added) | ${counts.characterSheetLinesCount} |`,
      `| addedSheetLines | ${counts.addedSheetLinesCount} |`,
      `| recentSays | ${counts.recentSaysCount} |`,
      `| last_5_learnings | ${counts.last5LearningsCount} |`,
      `| Total lines in this backup file | ${totalLinesPlaceholder} |`,
      '',
      '---',
      '',
      '## Current State Snapshot',
      '',
      `- **Current place:** \`${this.state.place}\``,
      `- **Travel state:** ${travelDesc}`,
      `- **Coins:** ${this.state.coins ?? 50}`,
      `- **Mood:** ${getMoodLabel(this.state)}`,
      `- **Needs:** energy=${needs.energy ?? 'n/a'}, hunger=${needs.hunger ?? 'n/a'}, social=${needs.social ?? 'n/a'}, curiosity=${needs.curiosity ?? 'n/a'}, joy=${needs.joy ?? 'n/a'}`,
      `- **Friends present:**`,
      ...friendLines,
      '',
      '---',
      '',
      '## Character Sheet (as it is now)',
      '',
      ...fullSheet.map((line, i) => `${i + 1}. ${line}`),
      '',
      '---',
      '',
      '## Full `summary.txt` (as it is now)',
      '',
      summaryText ? summaryText : '_(summary.txt is currently empty)_',
      '',
      '---',
      '',
      '## Full `addedSheetLines`',
      '',
      ...(addedSheetLines.length > 0
        ? addedSheetLines.map((line, i) => `${i + 1}. ${line}`)
        : ['_(none)_']),
      '',
      '---',
      '',
      '## `lastReflection`, `openQuestion`, and `recentSays`',
      '',
      `- **lastReflection:** ${lastReflection ? lastReflection : '_(null)_'}`,
      `- **openQuestion:** ${openQuestion ? openQuestion : '_(null)_'}`,
      '',
      '### Full `recentSays`',
      '',
      ...(recentSays.length > 0
        ? recentSays.map((s, i) => `${i + 1}. ${String(s)}`)
        : ['_(none)_']),
      '',
      '---',
      '',
      '## Full `last_5_learnings`',
      '',
      ...(last5Learnings.length > 0
        ? last5Learnings.map((l, i) => `${i + 1}. **${l.place}** (${l.t || 'undated'}): ${l.learned}`)
        : ['_(none)_']),
      '',
      '---',
      '',
      `## Full Discoveries List (${discoveries.length} total — ${keepCount} KEEP, ${archiveCount} ARCHIVE)`,
      '',
      'Every discovery is preserved verbatim below with a transparent KEEP vs ARCHIVE label. Nothing is deleted.',
      '',
      ...(discoveryLines.length > 0 ? discoveryLines : ['_(no discoveries recorded yet)_']),
      '',
      '---',
      '',
      '## Old Insights - Archived, can revisit anytime',
      '',
      'Even science insights have value. Every saved insight, open question, and memory-bank note is kept right here so Viresh or Cappy can revisit them anytime.',
      '',
      ...(insightEntries.length > 0 ? insightEntries : ['_(no archived insights recorded yet)_']),
      '',
      '---',
      '',
      '## 1-Step Restore Data (for Admin "Restore from Backup" button)',
      '',
      'Do not edit this JSON block by hand if you want 1-step restore in Admin to match the exact snapshot above.',
      '',
      '<!-- CAPPYWORLD_RESTORE_JSON_START -->',
      '```json',
      JSON.stringify(restoreSnapshot, null, 2),
      '```',
      '<!-- CAPPYWORLD_RESTORE_JSON_END -->',
      '',
    ].join('\n');

    const draft = buildMarkdown(0);
    const totalLines = draft.split('\n').length;
    const markdown = buildMarkdown(totalLines);
    counts.totalBackupLines = totalLines;

    const commitRes = await commitMemoryBatch(
      [{ path: filePath, content: markdown }],
      `backup: clean-slate human-readable snapshot (${dateStr})`
    );

    this.logEvent(`Clean-slate backup saved to ${info.branch}:${filePath} (${counts.discoveriesTotal} discoveries, ${counts.insightsArchived} insights, ${totalLines} lines)`);
    console.log(
      `[CAPPYLORD] CLEAN-SLATE BACKUP COMMITTED | repo=${info.repo} | branch=${info.branch} | path=${filePath} | lines=${totalLines} | discoveries=${counts.discoveriesTotal} | insights=${counts.insightsArchived}`
    );

    return {
      ok: true,
      repo: info.repo,
      branch: info.branch,
      path: filePath,
      githubUrl: `https://github.com/${info.repo}/blob/${info.branch}/${filePath}`,
      date: dateStr,
      commitSha: commitRes?.sha || null,
      counts,
    };
  }

  async restoreFromCleanSlateBackup(backupPath) {
    if (!this.state) return { ok: false, error: 'CAPPYLORD state not loaded yet.' };
    const cleanPath = String(backupPath || '').trim();
    if (
      !cleanPath.startsWith('memory/backups/') ||
      !cleanPath.endsWith('.md') ||
      cleanPath.includes('..')
    ) {
      return { ok: false, error: 'Invalid backup path (expected memory/backups/*.md).' };
    }
    const fileRes = await readMemoryFile(cleanPath);
    if (!fileRes.exists || !fileRes.content) {
      return { ok: false, error: `Backup file not found: ${cleanPath}` };
    }
    const startMarker = '<!-- CAPPYWORLD_RESTORE_JSON_START -->';
    const endMarker = '<!-- CAPPYWORLD_RESTORE_JSON_END -->';
    const startIdx = fileRes.content.indexOf(startMarker);
    const endIdx = fileRes.content.indexOf(endMarker);
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
      return { ok: false, error: 'Backup file is missing its restore JSON snapshot block.' };
    }
    const block = fileRes.content
      .slice(startIdx + startMarker.length, endIdx)
      .replace(/```json\s*/i, '')
      .replace(/```\s*$/, '')
      .trim();
    let snap;
    try {
      snap = JSON.parse(block);
    } catch (err) {
      return { ok: false, error: `Could not parse restore block: ${err?.message || 'invalid JSON'}` };
    }

    this.summaryText = typeof snap.summaryText === 'string' ? snap.summaryText : '';
    this.state.addedSheetLines = Array.isArray(snap.addedSheetLines) ? snap.addedSheetLines : [];
    this.state.lastReflection = snap.lastReflection ?? null;
    this.state.openQuestion = snap.openQuestion ?? null;
    this.state.recentSays = Array.isArray(snap.recentSays) ? snap.recentSays : [];
    this.state.discoveries = Array.isArray(snap.discoveries) ? snap.discoveries : [];
    this.dirty = true;
    this.dirtySummary = true;

    const flushRes = await this.flushMemory(`memory: restore from ${cleanPath}`);
    this.logEvent(`Restored state from backup ${cleanPath} (${this.state.discoveries.length} discoveries)`);
    return {
      ok: Boolean(flushRes?.ok),
      restoredFrom: cleanPath,
      counts: {
        discoveries: this.state.discoveries.length,
        addedSheetLines: this.state.addedSheetLines.length,
        recentSays: this.state.recentSays.length,
        summaryLines: this.summaryText ? this.summaryText.split('\n').length : 0,
      },
      error: flushRes?.ok ? null : flushRes?.error || 'flush_failed',
    };
  }
}
