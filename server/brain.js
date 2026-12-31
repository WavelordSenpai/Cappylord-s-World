// ============================================================================
// CAPPYLORD V1 — server/brain.js
// Autonomous tick loop, sleep/dream cycle, wants engine, diary buffer,
// Gemini decision gating, and atomic memory flush scheduling.
// ============================================================================

import {
  CONFIG,
  applyActionCompletionNeeds,
  applyActionSelectionNeeds,
  applyTickDecay,
  createInitialState,
  getAllowedPairsForState,
  getBannedPairs,
  getMoodLabel,
  getTrinidadNow,
  isSleepTime,
  isValidPair,
  pairKey,
} from './needs.js';
import { chooseFallbackAction } from './fallback.js';
import {
  decideWithGemini,
  dreamWithGemini,
  getGeminiModelName,
  hasGeminiApiKey,
  isCrystalSvg,
} from './gemini.js';
import { canSendEmail, sendEmailToViresh } from './mail.js';
import { commitMemoryBatch, loadBootMemory } from './memory.js';

function isFakeBrain() {
  return String(process.env.FAKE_BRAIN || '').trim() === '1';
}

export class CappyBrain {
  constructor() {
    this.state = null;
    this.summaryText = '';
    this.diaryByDate = new Map(); // date -> Array<entry>
    this.pendingCreations = [];   // Array<{ path, content }>
    this.dirty = false;
    this.dirtySummary = false;
    this.flushInFlight = false;
    this.tickInFlight = false;
    this.bootTickTimer = null;
    this.tickTimer = null;
    this.saveTimer = null;
    this.ready = false;
    this.lastBootError = null;
  }

  async boot() {
    const tr = getTrinidadNow();
    // Critical: Load cappy.json + today's diary BEFORE ticking.
    // If GitHub cannot be read, THROW so server stops and retries instead of overwriting life.
    const loaded = await loadBootMemory(tr.date);

    if (loaded.state && typeof loaded.state === 'object') {
      const defaults = createInitialState();
      this.state = {
        ...defaults,
        ...loaded.state,
        needs: { ...defaults.needs, ...(loaded.state.needs || {}) },
        counters: { ...defaults.counters, ...(loaded.state.counters || {}) },
        cooldowns: { ...defaults.cooldowns, ...(loaded.state.cooldowns || {}) },
        sleep: { ...defaults.sleep, ...(loaded.state.sleep || {}) },
      };
    } else {
      this.state = createInitialState();
      this.dirty = true;
    }

    this.summaryText = loaded.summaryText || 'CAPPYLORD lives alone in Waveland, Tunapuna.\nHe drifts between the pond, doubles stand, beach, temple, library, station, and market.\nHe draws crystals, writes reflections, and watches for a real train.';
    this.diaryByDate.set(tr.date, (loaded.diaryEntries || []).slice(-CONFIG.maxDiaryInRam));

    // Do NOT apply decay for time server was offline.
    this.resetDailyCountersIfNeeded(tr);

    // Ensure at least one valid first boot file if memory branch was brand new
    if (!loaded.state) {
      this.dirtySummary = true;
      await this.flushMemory('init: welcome CAPPYLORD to Waveland');
    }

    const nowMs = Date.now();
    const cooldownLeftSec = Math.max(
      0,
      Math.round(((this.state.cooldowns.geminiBlockedUntilMs || 0) - nowMs) / 1000)
    );
    const diaryCount = this.getDiaryList(tr.date).length;

    this.ready = true;
    this.lastBootError = null;
    console.log(
      `[CAPPYLORD] booted | place=${this.state.place} | phase=${this.state.phase} | action=${this.state.action || 'none'} | diaryToday=${diaryCount} | fakeBrain=${isFakeBrain()} | hasGeminiKey=${hasGeminiApiKey()} | model=${getGeminiModelName()} | callsToday=${this.state.counters.geminiCallsToday}/${CONFIG.geminiDailyCap} | cooldownLeft=${cooldownLeftSec}s | branchCreated=${loaded.branchCreated}`
    );
    if (cooldownLeftSec > 0) {
      console.warn(
        `[CAPPYLORD] gemini cooldown active from saved state (${cooldownLeftSec}s left). Last error: ${this.state.lastError || 'unknown'}`
      );
    }

    this.startLoops();
  }

  startLoops() {
    this.stopLoops();

    const runTick = () => {
      this.tick().catch((err) => {
        if (this.state) {
          this.state.lastError = `tick: ${err?.message || 'error'}`;
        }
        console.error('[CAPPYLORD] tick uncaught error:', err?.stack || err?.message || err);
      });
    };

    console.log(
      `[CAPPYLORD] tick loop started | firstTickIn=2s | interval=${Math.round(CONFIG.tickMs / 1000)}s | saveInterval=${Math.round(CONFIG.saveEveryMs / 1000)}s`
    );

    // Fire an initial tick shortly after boot so Render logs confirm the loop is alive immediately.
    this.bootTickTimer = setTimeout(() => {
      this.bootTickTimer = null;
      runTick();
    }, 2_000);

    this.tickTimer = setInterval(runTick, CONFIG.tickMs);

    this.saveTimer = setInterval(() => {
      if (this.dirty || this.dirtySummary || this.pendingCreations.length > 0) {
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
  }

  getDiaryList(date) {
    if (!this.diaryByDate.has(date)) {
      this.diaryByDate.set(date, []);
    }
    return this.diaryByDate.get(date);
  }

  pushDiary(tr, entry) {
    const record = {
      t: tr.iso,
      place: entry.place,
      action: entry.action,
      reason: String(entry.reason || '').slice(0, 120),
      say: String(entry.say || '').slice(0, 140),
      by: entry.by,
      needs: { ...this.state.needs },
    };
    const list = this.getDiaryList(tr.date);
    list.push(record);
    if (list.length > CONFIG.maxDiaryInRam) {
      list.splice(0, list.length - CONFIG.maxDiaryInRam);
    }
    this.dirty = true;
    return record;
  }

  recordSay(say) {
    const clean = String(say || '').trim().slice(0, 140);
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
      if (w.core || w.manualOnly) {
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

  applyWantUpdate(update, tr) {
    if (!update || !update.op) return;
    const wants = this.state.wants || [];

    if (update.op === 'add' && update.text) {
      if (wants.length >= CONFIG.maxWants) return;
      const lower = update.text.toLowerCase();
      const dup = wants.some((w) => w.text.toLowerCase() === lower) ||
        (this.state.doneWants || []).some((w) => w.text.toLowerCase() === lower);
      if (dup) return;

      const id = `w_${Date.now().toString(36).slice(-5)}`;
      wants.push({
        id,
        text: update.text.slice(0, 100),
        kind: 'custom',
        progress: 0,
        goal: 5,
        importance: typeof update.importance === 'number' ? update.importance : 0.45,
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
      // Progress on core wants (w1, w2, w3) is strictly counted by code/Viresh only.
      const w = wants.find((item) => item.id === update.id);
      if (!w || w.core || w.manualOnly) return;
      w.progress = Math.min(w.goal, (w.progress || 0) + 1);
      w.lastProgressAt = tr.iso;
      if (w.progress >= w.goal) {
        this.completeWantById(w.id, tr, 'auto_progress');
      }
      this.dirty = true;
      return;
    }

    if (update.op === 'drop' && update.id) {
      const idx = wants.findIndex((item) => item.id === update.id);
      if (idx === -1 || wants[idx].core || wants[idx].manualOnly) return;
      wants.splice(idx, 1);
      this.dirty = true;
    }
  }

  completeWantById(id, tr = getTrinidadNow(), completedBy = 'viresh') {
    const wants = this.state.wants || [];
    const idx = wants.findIndex((w) => w.id === id);
    if (idx === -1) return { ok: false, error: 'want_not_found' };
    const [done] = wants.splice(idx, 1);
    done.completedAt = tr.iso;
    done.completedBy = completedBy;
    done.progress = done.goal;
    this.state.doneWants = [...(this.state.doneWants || []), done].slice(-50);
    this.dirty = true;
    return { ok: true, want: done };
  }

  async markWantDoneByViresh(id) {
    const tr = getTrinidadNow();
    const res = this.completeWantById(id, tr, 'viresh');
    if (res.ok) {
      this.pushDiary(tr, {
        place: this.state.place,
        action: 'want_done',
        reason: `Viresh marked done: ${res.want.text}`,
        say: 'copy that',
        by: 'viresh',
      });
      await this.flushMemory(`want-done: ${res.want.id}`);
    }
    return res;
  }

  incrementCodeWantProgress(kind, tr) {
    const target = (this.state.wants || []).find((w) => w.kind === kind && !w.manualOnly);
    if (!target) return;
    target.progress = (target.progress || 0) + 1;
    target.lastProgressAt = tr.iso;
    if (target.progress >= target.goal) {
      this.completeWantById(target.id, tr, 'code');
    }
    this.dirty = true;
  }

  queueCreation(path, content) {
    this.pendingCreations.push({ path, content });
    if (this.pendingCreations.length > 25) {
      this.pendingCreations.shift();
    }
  }

  canCallGemini(nowMs, tr, { ignoreMinGap = false } = {}) {
    if (isFakeBrain()) return { ok: false, reason: 'fake_brain' };
    if (!hasGeminiApiKey()) return { ok: false, reason: 'no_api_key' };
    if (this.state.counters.geminiCallsToday >= CONFIG.geminiDailyCap) {
      return { ok: false, reason: 'daily_cap' };
    }
    const blockedUntil = this.state.cooldowns.geminiBlockedUntilMs || 0;
    if (nowMs < blockedUntil) {
      const leftSec = Math.ceil((blockedUntil - nowMs) / 1000);
      return { ok: false, reason: `cooldown_${leftSec}s` };
    }
    const sinceLastMs = nowMs - (this.state.cooldowns.lastGeminiCallMs || 0);
    if (!ignoreMinGap && sinceLastMs < CONFIG.geminiMinGapMs) {
      const leftSec = Math.ceil((CONFIG.geminiMinGapMs - sinceLastMs) / 1000);
      return { ok: false, reason: `min_gap_${leftSec}s` };
    }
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

    const gate = this.canCallGemini(nowMs, tr, { ignoreMinGap: true });
    if (gate.ok) {
      this.state.counters.geminiCallsToday += 1;
      this.state.counters.totalGeminiCalls += 1;
      this.state.cooldowns.lastGeminiCallMs = nowMs;

      const res = await dreamWithGemini({
        state: this.state,
        summaryText: this.summaryText,
        diaryTail: this.getDiaryList(tr.date),
        trinidadNow: tr,
      });

      if (res.ok) {
        this.state.cooldowns.consecutiveGeminiErrors = 0;
        this.state.counters.dreamsCount += 1;
        this.state.sleep.lastDream = res.dream;
        this.summaryText = res.summary;
        this.dirtySummary = true;

        if (res.newWant) {
          this.applyWantUpdate({ op: 'add', text: res.newWant, importance: 0.45 }, tr);
        }
        if (res.sheetLine && this.state.addedSheetLines.length < CONFIG.maxAddedSheetLines) {
          const dup = [...this.state.sheet, ...this.state.addedSheetLines].some(
            (l) => l.toLowerCase() === res.sheetLine.toLowerCase()
          );
          if (!dup) {
            this.state.addedSheetLines.push(res.sheetLine);
          }
        }
        this.recordSay(res.dream.slice(0, 140));
        this.pushDiary(tr, {
          place: 'pond',
          action: 'wake_dream',
          reason: 'morning dream',
          say: res.dream.slice(0, 140),
          by: 'gemini',
        });
        await this.flushMemory(`dream: wake ${tr.date}`);
        return;
      }

      this.handleGeminiFailure(res, nowMs);
    } else {
      console.warn(`[CAPPYLORD] wake dream skipped Gemini | reason=${gate.reason}`);
    }

    // Fallback wake if FAKE_BRAIN=1 or Gemini unavailable
    const wakeReason = gate.ok ? `gemini_error: ${this.state.lastError || 'unknown'}` : gate.reason;
    console.warn(`[CAPPYLORD] FALLBACK USED (wake) | reason=${wakeReason}`);
    this.pushDiary(tr, {
      place: 'pond',
      action: 'wake',
      reason: `morning wake (${wakeReason})`.slice(0, 120),
      say: '...',
      by: 'fallback',
    });
    this.dirty = true;
  }

  handleGeminiFailure(res, nowMs) {
    const errText = res.error || 'gemini_error';
    this.state.lastError = errText;
    let blockedForMs = 0;

    if (res.status === 429) {
      blockedForMs = CONFIG.gemini429WaitMs;
      this.state.cooldowns.geminiBlockedUntilMs = nowMs + blockedForMs;
      this.state.cooldowns.consecutiveGeminiErrors = 0;
    } else if (res.refused) {
      this.state.counters.refusedCount += 1;
    } else {
      const n = (this.state.cooldowns.consecutiveGeminiErrors || 0) + 1;
      this.state.cooldowns.consecutiveGeminiErrors = n;
      if (n >= CONFIG.geminiConsecutiveErrorLimit) {
        blockedForMs = CONFIG.geminiErrorBackoffMs;
        this.state.cooldowns.geminiBlockedUntilMs = nowMs + blockedForMs;
        this.state.cooldowns.consecutiveGeminiErrors = 0;
      }
    }

    console.error(
      `[CAPPYLORD] gemini FAILURE | status=${res.status ?? 0} | refused=${Boolean(res.refused)} | consecutiveErrors=${this.state.cooldowns.consecutiveGeminiErrors || 0} | cooldown=${Math.round(blockedForMs / 1000)}s | error=${errText}`
    );
  }

  async chooseNextAction(tr, nowMs, triggerReason) {
    const emailGate = canSendEmail(this.state, tr, nowMs);
    const allowedPairs = getAllowedPairsForState(this.state, { allowEmail: emailGate.allowed });
    let decision = null;
    let fallbackReason = null;

    const gate = this.canCallGemini(nowMs, tr);
    if (allowedPairs.length === 0) {
      fallbackReason = 'no_allowed_pairs';
      console.warn(`[CAPPYLORD] gemini skipped | trigger=${triggerReason} | reason=no_allowed_pairs`);
    } else if (gate.ok) {
      this.state.counters.geminiCallsToday += 1;
      this.state.counters.totalGeminiCalls += 1;
      this.state.cooldowns.lastGeminiCallMs = nowMs;

      const res = await decideWithGemini({
        state: this.state,
        allowedPairs,
        summaryText: this.summaryText,
        trinidadNow: tr,
        triggerReason,
      });

      if (res.ok) {
        this.state.cooldowns.consecutiveGeminiErrors = 0;
        this.state.lastError = null;
        decision = res.decision;
        if (res.svgDropped) {
          this.state.counters.refusedCount += 1;
        }
      } else {
        this.handleGeminiFailure(res, nowMs);
        fallbackReason = `gemini_error(${String(res.error || 'unknown').slice(0, 60)})`;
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
      console.log(`[CAPPYLORD] gemini skipped | trigger=${triggerReason} | reason=${gate.reason}`);
    }

    if (!decision || !isValidPair(decision.action, decision.target)) {
      const reasonTag = fallbackReason || 'invalid_decision';
      decision = chooseFallbackAction(this.state, reasonTag);
      this.state.counters.fallbackCount += 1;
      console.warn(
        `[CAPPYLORD] FALLBACK USED | trigger=${triggerReason} | reason=${reasonTag} | chosen=${decision.action}@${decision.target}`
      );
    }

    // Apply boredom + first-ever bonus immediately on choice
    const sel = applyActionSelectionNeeds(this.state, decision.action, decision.target);
    this.state.needs = sel.needs;

    const key = pairKey(decision.action, decision.target);
    this.state.seenPairs[key] = (this.state.seenPairs[key] || 0) + 1;
    this.state.pairLastUsed[key] = nowMs;

    this.state.recentActions = [
      ...(this.state.recentActions || []),
      { action: decision.action, target: decision.target, t: tr.iso, by: decision.by },
    ].slice(-CONFIG.maxRecentActions);

    this.state.action = decision.action;
    this.state.target = decision.target;
    this.state.pendingReason = decision.reason;
    this.state.pendingSay = decision.say;
    this.state.pendingBy = decision.by;
    this.state.pendingContent = decision.content || null;

    if (decision.want_update) {
      this.applyWantUpdate(decision.want_update, tr);
    }

    const actionDef = CONFIG.actions[decision.action];
    const needsWalk = this.state.place !== decision.target;
    this.state.phase = needsWalk ? 'walking' : 'doing';
    this.state.walkTicksLeft = needsWalk ? CONFIG.walkTicks : 0;
    this.state.actionTicksLeft = actionDef ? actionDef.minutes : 5;
    this.dirty = true;
  }

  async finishCurrentAction(tr, nowMs) {
    const action = this.state.action;
    const place = this.state.place;
    const reason = this.state.pendingReason || 'finished';
    const say = this.state.pendingSay || '...';
    const by = this.state.pendingBy || 'fallback';
    const content = this.state.pendingContent;

    let mailFlushed = false;
    let creationFlushed = false;

    if (action === 'email_viresh') {
      const gate = canSendEmail(this.state, tr, nowMs);
      if (gate.allowed && content && by === 'gemini') {
        const mailRes = await sendEmailToViresh({
          subject: `CAPPYLORD from ${place}`,
          text: content,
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
      this.state.needs = applyActionCompletionNeeds(this.state.needs, action);
    }

    // Save drawings / writings & count code-verified progress
    if (action === 'draw' && content) {
      this.state.counters.drawingsCount += 1;
      const fileName = `creations/${tr.date}_${String(this.state.counters.drawingsCount).padStart(4, '0')}.svg`;
      this.queueCreation(fileName, content);
      this.state.latestDrawing = {
        svg: content,
        place,
        t: tr.iso,
        say,
        file: fileName,
      };
      if (place === 'codex_temple') {
        this.incrementCodeWantProgress('temple', tr);
      }
      if (isCrystalSvg(content, reason, say)) {
        this.incrementCodeWantProgress('crystals', tr);
      }
      creationFlushed = true;
    }

    if (action === 'write' && content) {
      this.state.counters.writingsCount += 1;
      const fileName = `creations/${tr.date}_${String(this.state.counters.writingsCount).padStart(4, '0')}.txt`;
      this.queueCreation(fileName, content);
      this.state.latestWriting = {
        text: content,
        place,
        t: tr.iso,
        say,
        file: fileName,
      };
      if (place === 'codex_temple') {
        this.incrementCodeWantProgress('temple', tr);
      }
      creationFlushed = true;
    }

    this.recordSay(say);
    this.pushDiary(tr, {
      place,
      action,
      reason,
      say,
      by,
    });

    this.state.action = null;
    this.state.target = null;
    this.state.pendingContent = null;
    this.state.phase = 'idle';
    this.state.walkTicksLeft = 0;
    this.state.actionTicksLeft = 0;

    if (mailFlushed || creationFlushed) {
      await this.flushMemory(`memory: ${action} at ${place}`);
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

      const ticksLeft = this.state.phase === 'walking' ? this.state.walkTicksLeft : this.state.actionTicksLeft;
      const n = this.state.needs;
      console.log(
        `[CAPPYLORD] tick #${this.state.counters.totalTicks} | ${tr.iso.slice(11, 19)} AST | place=${this.state.place} | phase=${this.state.phase} | action=${this.state.action || 'none'} | ticksLeft=${ticksLeft} | h=${n.hunger.toFixed(2)} e=${n.energy.toFixed(2)} c=${n.chill.toFixed(2)} cu=${n.curiosity.toFixed(2)} l=${n.loneliness.toFixed(2)} b=${n.boredom.toFixed(2)}`
      );

      // Night sleep window 02:00-05:00 AST: no decay, no actions, no Gemini calls
      if (isSleepTime(tr)) {
        if (!this.state.sleep.isSleeping) {
          this.state.sleep.isSleeping = true;
          this.state.sleep.needsWakeDream = true;
          this.state.phase = 'sleeping';
          this.state.place = 'pond';
          this.state.action = null;
          this.state.target = null;
          this.pushDiary(tr, {
            place: 'pond',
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

      // Just woke from night sleep
      if (this.state.sleep.isSleeping || this.state.sleep.needsWakeDream) {
        await this.runWakeDream(tr, nowMs);
        await this.chooseNextAction(tr, nowMs, 'just_woke');
        return;
      }

      // Apply 1 minute of deterministic decay
      const prevHunger = this.state.needs.hunger;
      const prevEnergy = this.state.needs.energy;
      this.state.needs = applyTickDecay(this.state.needs, this.state.phase === 'doing' ? this.state.action : null);
      this.dirty = true;

      // Edge-triggered interrupts (prevent burning API every minute while eating/sleeping!)
      const hungerJustCritical =
        prevHunger >= CONFIG.interruptLow &&
        this.state.needs.hunger < CONFIG.interruptLow &&
        this.state.action !== 'eat';
      const energyJustCritical =
        prevEnergy >= CONFIG.interruptLow &&
        this.state.needs.energy < CONFIG.interruptLow &&
        this.state.action !== 'sleep';

      if (hungerJustCritical || energyJustCritical) {
        const why = hungerJustCritical ? 'interrupt_hunger_low' : 'interrupt_energy_low';
        await this.chooseNextAction(tr, nowMs, why);
        return;
      }

      // Step active phase
      if (this.state.phase === 'walking') {
        this.state.walkTicksLeft = Math.max(0, this.state.walkTicksLeft - 1);
        if (this.state.walkTicksLeft === 0) {
          this.state.place = this.state.target || this.state.place;
          this.state.phase = 'doing';
          console.log(`[CAPPYLORD] arrived at ${this.state.place} to ${this.state.action}`);
        }
        return;
      }

      if (this.state.phase === 'doing') {
        this.state.actionTicksLeft = Math.max(0, this.state.actionTicksLeft - 1);
        if (this.state.actionTicksLeft === 0) {
          await this.finishCurrentAction(tr, nowMs);
          await this.chooseNextAction(tr, nowMs, 'action_finished');
        }
        return;
      }

      // Idle -> decide next move
      await this.chooseNextAction(tr, nowMs, 'idle');
    } catch (err) {
      if (this.state) {
        this.state.lastError = `tick: ${err?.message || 'error'}`;
      }
      console.error('[CAPPYLORD] tick ERROR (loop will continue):', err?.stack || err?.message || err);
    } finally {
      this.tickInFlight = false;
    }
  }

  async flushMemory(commitMessage = 'memory: save cappy state') {
    if (!this.state || this.flushInFlight) return { ok: false, skipped: true };
    this.flushInFlight = true;
    try {
      const tr = getTrinidadNow();
      const files = [
        {
          path: 'cappy.json',
          content: JSON.stringify(this.state, null, 2),
        },
        {
          path: `diary/${tr.date}.jsonl`,
          content: this.getDiaryList(tr.date).map((d) => JSON.stringify(d)).join('\n') + '\n',
        },
      ];
      if (this.dirtySummary) {
        files.push({ path: 'summary.txt', content: this.summaryText + '\n' });
      }
      const queued = [...this.pendingCreations];
      for (const item of queued) {
        files.push(item);
      }

      await commitMemoryBatch(files, commitMessage);

      this.state.lastSavedAt = tr.iso;
      this.state.lastSaveOk = true;
      this.dirty = false;
      this.dirtySummary = false;
      this.pendingCreations = this.pendingCreations.slice(queued.length);
      console.log(
        `[CAPPYLORD] memory saved | files=${files.length} | reason="${commitMessage}" | savedAt=${tr.iso}`
      );
      return { ok: true, savedAt: tr.iso };
    } catch (err) {
      this.state.lastSaveOk = false;
      this.state.lastError = `save: ${err?.message || 'failed'}`;
      console.error('[CAPPYLORD] save error:', err?.message || err);
      return { ok: false, error: err?.message };
    } finally {
      this.flushInFlight = false;
    }
  }

  getPublicState() {
    const tr = getTrinidadNow();
    const todayDiary = this.getDiaryList(tr.date);
    const banned = Array.from(getBannedPairs(this.state));
    return {
      name: CONFIG.identity.name,
      trinidadTime: tr.iso,
      place: this.state.place,
      action: this.state.action,
      target: this.state.target,
      phase: this.state.phase,
      ticksLeft: this.state.phase === 'walking' ? this.state.walkTicksLeft : this.state.actionTicksLeft,
      totalTicks: this.state.counters.totalTicks,
      say: this.state.lastSay,
      needs: this.state.needs,
      mood: getMoodLabel(this.state.needs),
      wants: this.state.wants,
      doneWants: (this.state.doneWants || []).slice(-10),
      last10Diary: todayDiary.slice(-10).reverse(),
      latestDrawing: this.state.latestDrawing,
      latestWriting: this.state.latestWriting,
      dream: this.state.sleep.lastDream,
      isSleeping: this.state.sleep.isSleeping,
      callsToday: this.state.counters.geminiCallsToday,
      callsCap: CONFIG.geminiDailyCap,
      emailsToday: this.state.counters.emailsToday,
      emailsCap: CONFIG.emailDailyCap,
      refusedCount: this.state.counters.refusedCount,
      fallbackCount: this.state.counters.fallbackCount,
      drawingsCount: this.state.counters.drawingsCount,
      writingsCount: this.state.counters.writingsCount,
      bannedPairs: banned,
      fakeBrain: isFakeBrain(),
      lastError: this.state.lastError || null,
      geminiCooldownUntilMs: this.state.cooldowns.geminiBlockedUntilMs || 0,
      lastSavedAt: this.state.lastSavedAt,
      lastSaveOk: this.state.lastSaveOk,
      summary: this.summaryText,
    };
  }
}
