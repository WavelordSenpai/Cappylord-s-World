import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Needs } from '../lib/cappySim';
import type { FriendStateData, WorldEnvData } from '../lib/worldData';

export interface AskActionResult {
  ok: boolean;
  saved?: boolean;
  error?: string;
  saveError?: string | null;
}

export interface CreatorAskItem {
  id: string;
  text: string;
  place?: string;
  t?: string;
  status?: 'pending' | 'open' | 'done' | 'skipped' | string;
  answerText?: string;
  draftAnswer?: string;
  answeredBy?: string | null;
  answeredAt?: string | null;
  skippedAt?: string | null;
  completedAt?: string | null;
  updatedAt?: string | null;
}

export interface BuiltItem {
  id: string;
  kind: string;
  name: string;
  place: string;
  x?: number;
  z?: number;
  y?: number;
  date?: string;
  rotation?: number;
  scale?: number;
}

export interface LearnedWordItem {
  word: string;
  meaning?: string;
  t?: string;
}

export interface SavedMemoryItem {
  t?: string;
  place?: string;
  type?: string;
  note: string;
}

export interface GrowthSummary {
  placesKnown: number;
  totalPlaces: number;
  wordsCount: number;
  likesCount: number;
  dislikesCount: number;
  builtCount: number;
}

export interface TalkMessageItem {
  id: string;
  from: 'viresh' | 'guest' | 'cappy';
  speaker?: string;
  guestName?: string;
  senderName?: string;
  text: string;
  t: string;
  seenByCappy?: boolean;
  replyToId?: string;
  replyToSpeaker?: string;
  replyToName?: string;
  mediaKind?: string;
  mediaDescription?: string;
  mediaModel?: string | null;
  mediaUrl?: string;
  totalParts?: number;
  truncated?: boolean;
  originalLength?: number;
}

export interface CreatorNoteItem {
  id: string;
  type: 'note' | 'reminder' | 'guest_note';
  from?: 'viresh' | 'guest';
  guestName?: string;
  text: string;
  t: string;
  status: 'unread' | 'read';
  readAt?: string | null;
  truncated?: boolean;
  originalLength?: number;
}

export interface PendingBigProposal {
  id?: string;
  tool?: string;
  name?: string;
  direction?: string;
  size?: string;
  terrain?: string;
  description?: string;
  question?: string;
  status?: string;
}

function fmtShort(iso?: string): string {
  if (!iso || typeof iso !== 'string') return '';
  const m = iso.match(/(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  return iso.slice(0, 16);
}

interface LearningPanelProps {
  isLive: boolean;
  isAdmin: boolean;
  pendingProposal: PendingBigProposal | null;
  creatorAsks: CreatorAskItem[];
  builtItems: BuiltItem[];
  learnedWords: LearnedWordItem[];
  recentMemories: SavedMemoryItem[];
  growth: GrowthSummary;
  likes: string[];
  dislikes: string[];
  getPlaceName: (id?: string) => string;
  onProposalAction: (decision: 'yes' | 'no') => void;
  onMarkAskDone: (id: string, answerText?: string) => Promise<AskActionResult> | void;
  onUpdateAskStatus?: (
    id: string,
    status: 'pending' | 'skipped' | 'done',
    answerText?: string
  ) => Promise<AskActionResult>;
  onSaveAskDraft?: (id: string, draftAnswer: string) => Promise<AskActionResult>;
  onUndoDone?: (id: string) => Promise<AskActionResult>;
  onGoToBuild?: (item: BuiltItem) => void;
  onObserveBuild?: (item: BuiltItem) => void;
}

const QUESTIONS_PAGE_SIZE = 25;
const ASK_DRAFTS_STORAGE_KEY = 'cappy_ask_drafts_v1';

function normalizeAskStatus(raw?: string): 'pending' | 'skipped' | 'done' {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'done' || s === 'answered') return 'done';
  if (s === 'skipped' || s === 'skip') return 'skipped';
  return 'pending';
}

function readLocalAskDrafts(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(ASK_DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalAskDrafts(map: Record<string, string>): void {
  try {
    window.localStorage.setItem(ASK_DRAFTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function LearningBuildingPanel({
  isLive,
  isAdmin,
  pendingProposal,
  creatorAsks,
  builtItems,
  learnedWords,
  recentMemories,
  growth,
  likes,
  dislikes,
  getPlaceName,
  onProposalAction,
  onMarkAskDone,
  onUpdateAskStatus,
  onSaveAskDraft,
  onUndoDone,
  onGoToBuild,
  onObserveBuild,
}: LearningPanelProps) {
  const [askTab, setAskTab] = useState<'pending' | 'skipped' | 'done' | 'all'>('pending');
  const [askSearch, setAskSearch] = useState('');
  const [askPage, setAskPage] = useState(1);
  const [busyAskId, setBusyAskId] = useState<string | null>(null);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [draftsMap, setDraftsMap] = useState<Record<string, string>>(() => readLocalAskDrafts());
  const [draftStatusMap, setDraftStatusMap] = useState<Record<string, 'saving' | 'saved' | 'local' | 'error'>>({});
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'warn' | 'err';
    text: string;
    undoId?: string;
    undoText?: string;
  } | null>(null);

  const dirtyDraftIdsRef = useRef<Set<string>>(new Set());
  const draftTimersRef = useRef<Record<string, number>>({});
  const latestDraftsRef = useRef<Record<string, string>>(draftsMap);
  useEffect(() => {
    latestDraftsRef.current = draftsMap;
  }, [draftsMap]);

  // Clear pending debounce timers on unmount
  useEffect(() => {
    const timers = draftTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Merge server-saved draftAnswer values without clobbering active typing or unsent local edits
  useEffect(() => {
    setDraftsMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const ask of creatorAsks) {
        if (!ask?.id) continue;
        const status = normalizeAskStatus(ask.status);
        if (dirtyDraftIdsRef.current.has(ask.id)) continue;
        if (status === 'done') {
          if (ask.id in next && !ask.draftAnswer) {
            delete next[ask.id];
            changed = true;
          }
          continue;
        }
        const serverDraft = typeof ask.draftAnswer === 'string' ? ask.draftAnswer : '';
        if (serverDraft && next[ask.id] !== serverDraft) {
          next[ask.id] = serverDraft;
          changed = true;
        }
      }
      if (changed) writeLocalAskDrafts(next);
      return changed ? next : prev;
    });
  }, [creatorAsks]);

  const flushDraftNow = async (askId: string, valueOverride?: string) => {
    const existingTimer = draftTimersRef.current[askId];
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      delete draftTimersRef.current[askId];
    }
    const text = valueOverride !== undefined ? valueOverride : latestDraftsRef.current[askId] ?? '';
    if (!onSaveAskDraft || !isAdmin || !isLive) {
      setDraftStatusMap((prev) => ({ ...prev, [askId]: 'local' }));
      return;
    }
    setDraftStatusMap((prev) => ({ ...prev, [askId]: 'saving' }));
    try {
      const res = await onSaveAskDraft(askId, text);
      if (res.ok && res.saved !== false) {
        if ((latestDraftsRef.current[askId] ?? '') === text) {
          dirtyDraftIdsRef.current.delete(askId);
        }
        setDraftStatusMap((prev) => ({ ...prev, [askId]: 'saved' }));
      } else if (res.ok) {
        setDraftStatusMap((prev) => ({ ...prev, [askId]: 'local' }));
      } else {
        setDraftStatusMap((prev) => ({ ...prev, [askId]: 'error' }));
      }
    } catch {
      setDraftStatusMap((prev) => ({ ...prev, [askId]: 'error' }));
    }
  };

  const handleDraftChange = (askId: string, value: string) => {
    dirtyDraftIdsRef.current.add(askId);
    setDraftsMap((prev) => {
      const next = { ...prev };
      if (value.length > 0) next[askId] = value;
      else delete next[askId];
      writeLocalAskDrafts(next);
      return next;
    });
    const prevTimer = draftTimersRef.current[askId];
    if (prevTimer) window.clearTimeout(prevTimer);
    if (!onSaveAskDraft || !isAdmin || !isLive) {
      setDraftStatusMap((prev) => ({ ...prev, [askId]: 'local' }));
      return;
    }
    setDraftStatusMap((prev) => ({ ...prev, [askId]: 'saving' }));
    draftTimersRef.current[askId] = window.setTimeout(() => {
      delete draftTimersRef.current[askId];
      void flushDraftNow(askId, value);
    }, 650);
  };

  const pendingAsks = creatorAsks.filter((a) => a && normalizeAskStatus(a.status) === 'pending');
  const skippedAsks = creatorAsks.filter((a) => a && normalizeAskStatus(a.status) === 'skipped');
  const doneAsks = creatorAsks.filter((a) => a && normalizeAskStatus(a.status) === 'done');
  const proposalsCount = (pendingProposal ? 1 : 0) + pendingAsks.length;

  const filteredAsks = (() => {
    const base =
      askTab === 'pending'
        ? pendingAsks
        : askTab === 'skipped'
        ? skippedAsks
        : askTab === 'done'
        ? doneAsks
        : creatorAsks;
    const q = askSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((a) =>
      [a.text, a.place ? getPlaceName(a.place) : '', a.answerText || '', draftsMap[a.id] || a.draftAnswer || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  })();

  const totalPages = Math.max(1, Math.ceil(filteredAsks.length / QUESTIONS_PAGE_SIZE));
  const safePage = Math.min(askPage, totalPages);
  const pagedAsks = filteredAsks.slice(
    (safePage - 1) * QUESTIONS_PAGE_SIZE,
    safePage * QUESTIONS_PAGE_SIZE
  );

  const handleSetAskStatus = async (
    ask: CreatorAskItem,
    status: 'pending' | 'done' | 'skipped',
    explicitAnswerText?: string
  ) => {
    if (busyAskId) return;
    const existingTimer = draftTimersRef.current[ask.id];
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      delete draftTimersRef.current[ask.id];
    }

    const currentDraft = (latestDraftsRef.current[ask.id] ?? ask.draftAnswer ?? '').trim();
    const effectiveAnswer =
      explicitAnswerText !== undefined
        ? explicitAnswerText.trim()
        : status === 'done'
        ? currentDraft || (ask.answerText || '').trim()
        : undefined;

    setBusyAskId(ask.id);
    setFeedback(null);
    try {
      let res: AskActionResult = { ok: false, error: 'Action unavailable' };
      if (onUpdateAskStatus) {
        res = await onUpdateAskStatus(ask.id, status, effectiveAnswer);
      } else if (status === 'done') {
        const maybeRes = await onMarkAskDone(ask.id, effectiveAnswer);
        res = maybeRes || { ok: true, saved: true };
      } else if (status === 'pending' && onUndoDone) {
        res = await onUndoDone(ask.id);
      }

      if (!res || !res.ok) {
        setFeedback({
          kind: 'err',
          text: `Not saved: ${res?.error || 'Could not reach server. Please try again.'}`,
        });
        return;
      }

      if (status === 'done') {
        dirtyDraftIdsRef.current.delete(ask.id);
        setDraftsMap((prev) => {
          if (!(ask.id in prev)) return prev;
          const next = { ...prev };
          delete next[ask.id];
          writeLocalAskDrafts(next);
          return next;
        });
        setDraftStatusMap((prev) => {
          if (!(ask.id in prev)) return prev;
          const next = { ...prev };
          delete next[ask.id];
          return next;
        });
        if (answeringId === ask.id) setAnsweringId(null);
        setFeedback({
          kind: res.saved === false ? 'warn' : 'ok',
          text:
            res.saved === false
              ? `Moved to Done, but backup save failed (${res.saveError || 'retry shortly'}).`
              : effectiveAnswer
              ? 'Answer saved & moved to Done.'
              : 'Question moved to Done & saved.',
          undoId: ask.id,
          undoText: ask.text,
        });
      } else if (status === 'skipped') {
        if (answeringId === ask.id) setAnsweringId(null);
        setFeedback({
          kind: res.saved === false ? 'warn' : 'ok',
          text:
            res.saved === false
              ? `Moved to Skipped, but backup save failed (${res.saveError || 'retry shortly'}).`
              : 'Moved to Skipped & saved.',
          undoId: ask.id,
          undoText: ask.text,
        });
      } else {
        setFeedback({
          kind: res.saved === false ? 'warn' : 'ok',
          text:
            res.saved === false
              ? `Moved back to Pending, but backup save failed (${res.saveError || 'retry shortly'}).`
              : 'Moved back to Pending & saved.',
        });
      }
    } finally {
      setBusyAskId(null);
    }
  };

  return (
    <div className="space-y-3 text-xs pb-[env(safe-area-inset-bottom)]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#94b3d6]/12">
        <div>
          <div className="font-semibold text-[#eef3f8] text-[13px]">Learning &amp; Building</div>
          <div className="font-mono text-[11px] text-[#c97f4c] mt-0.5">
            Pending: {proposalsCount} · Total Qs: {creatorAsks.length} (no cap) · Built: {growth.builtCount} · Words: {growth.wordsCount}
          </div>
        </div>
        <div className="font-mono text-[10.5px] text-[#8ea4bc]">
          {isLive ? 'Live memory' : 'Local preview'}
        </div>
      </div>

      {/* Growth — 4 simple areas only (no XP, no levels, no skill tree) */}
      <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
          Growth
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px] text-[#d7e3f0]">
          <div>
            Places known:{' '}
            <span className="font-mono text-[#eef3f8]">
              {Math.min(growth.placesKnown, growth.totalPlaces)} / {growth.totalPlaces}
            </span>
          </div>
          <div>
            Words: <span className="font-mono text-[#eef3f8]">{growth.wordsCount}</span>
          </div>
          <div>
            Likes / Dislikes:{' '}
            <span className="font-mono text-[#eef3f8]">
              {growth.likesCount} / {growth.dislikesCount}
            </span>
          </div>
          <div>
            Built: <span className="font-mono text-[#eef3f8]">{growth.builtCount}</span>
          </div>
        </div>
        {(likes.length > 0 || dislikes.length > 0) && (
          <div className="pt-1 border-t border-[#94b3d6]/10 text-[11px] text-[#9fb5cb] space-y-0.5">
            {likes.length > 0 && (
              <div>
                <span className="text-[#5fa99c]">Likes:</span> {likes.slice(-10).join(' · ')}
              </div>
            )}
            {dislikes.length > 0 && (
              <div>
                <span className="text-[#c46a6a]">Dislikes:</span> {dislikes.slice(-6).join(' · ')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Proposals & Uncapped Questions from Cappy */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
            Cappy&apos;s Questions &amp; Proposals ({creatorAsks.length + (pendingProposal ? 1 : 0)} total · no cap)
          </div>
          {isAdmin && feedback && (
            <div
              className={`flex items-center gap-2 rounded-md border px-2 py-1 text-[10.5px] ${
                feedback.kind === 'err'
                  ? 'border-[#e07b7b]/50 bg-[#c46a6a]/20 text-[#ffdcdc]'
                  : feedback.kind === 'warn'
                  ? 'border-[#c97f4c]/55 bg-[#c97f4c]/20 text-[#ffebd1]'
                  : 'border-[#5fa99c]/40 bg-[#5fa99c]/15 text-[#e2faf5]'
              }`}
            >
              <span className="max-w-[240px] leading-snug">{feedback.text}</span>
              {feedback.undoId && (
                <button
                  type="button"
                  onClick={() => {
                    const target = creatorAsks.find((a) => a.id === feedback.undoId) || {
                      id: feedback.undoId!,
                      text: feedback.undoText || '',
                    };
                    void handleSetAskStatus(target, 'pending');
                  }}
                  className="font-bold text-[#7ee0d1] underline cursor-pointer shrink-0"
                >
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Dismiss status"
                className="opacity-70 hover:opacity-100 cursor-pointer shrink-0 px-0.5"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Filter tabs: Pending / Skipped / Done / All */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['pending', `Pending (${pendingAsks.length})`],
              ['skipped', `Skipped (${skippedAsks.length})`],
              ['done', `Done (${doneAsks.length})`],
              ['all', `All (${creatorAsks.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setAskTab(id);
                setAskPage(1);
              }}
              className={`min-h-[30px] px-2.5 rounded-md text-[10.5px] font-semibold border cursor-pointer whitespace-nowrap ${
                askTab === id
                  ? 'bg-[#c97f4c]/25 border-[#c97f4c]/60 text-[#fff3e2]'
                  : 'bg-[#102236] border-[#94b3d6]/20 text-[#9fb5cb] hover:text-[#eef3f8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search bar when there are multiple questions */}
        {creatorAsks.length > 0 && (
          <input
            type="search"
            value={askSearch}
            onChange={(e) => {
              setAskSearch(e.target.value);
              setAskPage(1);
            }}
            placeholder={`Search all ${creatorAsks.length} questions...`}
            className="w-full min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] text-xs"
          />
        )}

        {/* Pending big world proposal */}
        {pendingProposal && (askTab === 'pending' || askTab === 'all') && (
          <div className="p-2.5 rounded-xl border border-[#c97f4c]/55 bg-[#c97f4c]/12 space-y-1.5">
            <div className="text-[#eef3f8] font-semibold leading-snug">
              {pendingProposal.question || `Proposal: ${pendingProposal.tool}`}
            </div>
            {pendingProposal.description && (
              <div className="text-[11px] text-[#b7c7d8]">{pendingProposal.description}</div>
            )}
            {pendingProposal.status === 'approved' ? (
              <div className="text-[11px] text-[#5fa99c] font-semibold">
                Approved — building on next tick.
              </div>
            ) : isAdmin ? (
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => onProposalAction('yes')}
                  className="min-h-[38px] px-4 rounded-lg bg-[#5fa99c] text-[#07111d] font-bold text-xs cursor-pointer"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => onProposalAction('no')}
                  className="min-h-[38px] px-4 rounded-lg border border-[#94b3d6]/30 bg-[#102236] text-[#eef3f8] font-semibold text-xs cursor-pointer"
                >
                  No
                </button>
              </div>
            ) : (
              <div className="text-[11px] text-[#9fb5cb] italic">
                Waiting for Creator Viresh (Admin) to approve or decline.
              </div>
            )}
          </div>
        )}

        {/* Scrollable, paginated list — shows ALL questions without capping */}
        {pagedAsks.length === 0 ? (
          <div className="text-[#8ea4bc] italic py-1">
            {askSearch.trim()
              ? 'No questions match your search.'
              : askTab === 'pending'
              ? 'No pending questions — he is just living for now.'
              : askTab === 'skipped'
              ? 'No skipped questions.'
              : askTab === 'done'
              ? 'No done questions yet.'
              : 'No questions yet.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
            {pagedAsks.map((ask) => {
              const status = normalizeAskStatus(ask.status);
              const isBusy = busyAskId === ask.id;
              const isAnswering = answeringId === ask.id;
              const draftText = draftsMap[ask.id] ?? '';
              const draftSaveState = draftStatusMap[ask.id];
              const doneStamp = fmtShort(ask.completedAt || ask.answeredAt || ask.updatedAt || undefined);
              const skippedStamp = fmtShort(ask.skippedAt || ask.updatedAt || undefined);
              return (
                <div
                  key={ask.id}
                  className={`p-2.5 rounded-lg border space-y-1.5 ${
                    status === 'done'
                      ? 'border-[#5fa99c]/25 bg-[#07121e]/50'
                      : status === 'skipped'
                      ? 'border-[#94b3d6]/20 bg-[#0b1827]/55'
                      : 'border-[#94b3d6]/22 bg-[#07121e]/80'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 basis-[180px]">
                      <div className="text-[#eef3f8] break-words leading-snug">{ask.text}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[#8ea4bc]">
                        <span>
                          {ask.place ? getPlaceName(ask.place) : 'Island'} · {fmtShort(ask.t)}
                        </span>
                        <span
                          className={`uppercase px-1.5 py-0.2 rounded ${
                            status === 'done'
                              ? 'bg-[#5fa99c]/20 text-[#9ae6d8]'
                              : status === 'skipped'
                              ? 'bg-[#94b3d6]/18 text-[#cbd7e3]'
                              : 'bg-[#c97f4c]/22 text-[#ffd9a8]'
                          }`}
                        >
                          {status}
                        </span>
                        {status === 'skipped' && skippedStamp && (
                          <span className="text-[#8ea4bc]">· skipped {skippedStamp}</span>
                        )}
                        {status === 'done' && doneStamp && (
                          <span className="text-[#8ea4bc]">· done {doneStamp}</span>
                        )}
                      </div>
                    </div>

                    {isAdmin && status === 'pending' && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (isAnswering) {
                              setAnsweringId(null);
                            } else {
                              setAnsweringId(ask.id);
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#5fa99c]/50 bg-[#5fa99c]/18 text-[#e2faf5] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isAnswering ? 'Hide' : draftText.trim() ? 'Edit Answer' : 'Answer'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetAskStatus(ask, 'skipped')}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#94b3d6]/30 bg-[#102236] text-[#cbd7e3] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? '...' : 'Skip'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetAskStatus(ask, 'done')}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#c97f4c]/55 bg-[#c97f4c]/22 text-[#fff3e2] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? '...' : 'Done'}
                        </button>
                      </div>
                    )}

                    {isAdmin && status === 'skipped' && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setAnsweringId(isAnswering ? null : ask.id)}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#5fa99c]/50 bg-[#5fa99c]/18 text-[#e2faf5] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isAnswering ? 'Hide' : 'Answer'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetAskStatus(ask, 'done')}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#c97f4c]/55 bg-[#c97f4c]/22 text-[#fff3e2] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {isBusy ? '...' : 'Done'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetAskStatus(ask, 'pending')}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#94b3d6]/35 bg-[#102236] text-[#eef3f8] text-[10.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {isBusy ? '...' : 'Move to Pending'}
                        </button>
                      </div>
                    )}

                    {isAdmin && status === 'done' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSetAskStatus(ask, 'pending')}
                        className="min-h-[32px] px-2.5 rounded-md border border-[#94b3d6]/35 bg-[#102236] text-[#eef3f8] text-[10.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? '...' : 'Move to Pending'}
                      </button>
                    )}
                  </div>

                  {status === 'done' && ask.answerText && (
                    <div className="rounded border border-[#5fa99c]/25 bg-[#091522] px-2 py-1 text-[10.5px] text-[#cfeae5] break-words">
                      <span className="font-mono text-[9.5px] text-[#7ee0d1] uppercase mr-1">
                        {ask.answeredBy || 'Viresh'} answered:
                      </span>
                      {ask.answerText}
                    </div>
                  )}

                  {status !== 'done' && !isAnswering && draftText.trim() && (
                    <div className="rounded border border-[#c97f4c]/30 bg-[#142234] px-2 py-1 text-[10.5px] text-[#ffe9c8] break-words">
                      <span className="font-mono text-[9.5px] text-[#e0a86d] uppercase mr-1">
                        Draft saved:
                      </span>
                      {draftText}
                    </div>
                  )}

                  {status !== 'done' && !draftText.trim() && ask.answerText && (
                    <div className="rounded border border-[#5fa99c]/25 bg-[#091522] px-2 py-1 text-[10.5px] text-[#cfeae5] break-words">
                      <span className="font-mono text-[9.5px] text-[#7ee0d1] uppercase mr-1">
                        Previous answer:
                      </span>
                      {ask.answerText}
                    </div>
                  )}

                  {isAdmin && status !== 'done' && isAnswering && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSetAskStatus(ask, 'done', draftText);
                      }}
                      className="space-y-1.5 pt-1"
                    >
                      <textarea
                        rows={2}
                        value={draftText}
                        onChange={(e) => handleDraftChange(ask.id, e.target.value)}
                        maxLength={600}
                        placeholder="Write your answer for Cappy (auto-saves as draft)..."
                        className="w-full px-2.5 py-2 rounded-md border border-[#5fa99c]/45 bg-[#0b1827] text-[#eef3f8] text-base sm:text-xs resize-y"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-[#8ea4bc]">
                          {draftSaveState === 'saving'
                            ? 'Saving draft...'
                            : draftSaveState === 'saved'
                            ? 'Draft saved'
                            : draftSaveState === 'error'
                            ? 'Saved on this device (server sync pending)'
                            : draftText.trim()
                            ? 'Draft saved locally'
                            : 'Auto-saves while you type'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void flushDraftNow(ask.id, draftText)}
                            className="min-h-[32px] px-2.5 rounded-md border border-[#94b3d6]/30 bg-[#102236] text-[#cbd7e3] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Save Draft
                          </button>
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="min-h-[32px] px-3 rounded-md bg-[#5fa99c] text-[#07111d] text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? 'Saving...' : 'Save & Done'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[#9fb5cb]">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setAskPage((p) => Math.max(1, p - 1))}
              className="min-h-[30px] px-2.5 rounded-md border border-[#94b3d6]/25 bg-[#102236] text-[#eef3f8] cursor-pointer disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              Page {safePage} of {totalPages} · Showing {pagedAsks.length} of {filteredAsks.length}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setAskPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[30px] px-2.5 rounded-md border border-[#94b3d6]/25 bg-[#102236] text-[#eef3f8] cursor-pointer disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* Things he built — always shown */}
      <div className="space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
          Things he built ({builtItems.length})
        </div>
        {builtItems.length === 0 ? (
          <div className="text-[#8ea4bc] italic">Nothing built yet</div>
        ) : (
          <div className="divide-y divide-[#94b3d6]/10 rounded-lg border border-[#94b3d6]/12 bg-[#07121e]/55 px-2.5">
            {builtItems.slice(0, 25).map((item) => (
              <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="text-[#eef3f8] font-medium break-words">{item.name}</span>{' '}
                  <span className="text-[10.5px] text-[#8ea4bc]">
                    ({item.kind} at {getPlaceName(item.place)})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="font-mono text-[10px] text-[#8ea4bc] whitespace-nowrap">
                    {fmtShort(item.date)}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onObserveBuild && (
                      <button
                        type="button"
                        onClick={() => onObserveBuild(item)}
                        className="min-h-[30px] px-2.5 rounded-md border border-[#94b3d6]/30 bg-[#102236] text-[#eef3f8] text-[11px] font-semibold cursor-pointer whitespace-nowrap touch-manipulation"
                      >
                        Observe
                      </button>
                    )}
                    {onGoToBuild && (
                      <button
                        type="button"
                        onClick={() => onGoToBuild(item)}
                        className="min-h-[30px] px-2.5 rounded-md border border-[#5fa99c]/55 bg-[#5fa99c]/20 text-[#eef3f8] text-[11px] font-semibold cursor-pointer whitespace-nowrap touch-manipulation"
                      >
                        Go to
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Words he learned — always shown */}
      <div className="space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
          Words he learned ({learnedWords.length})
        </div>
        {learnedWords.length === 0 ? (
          <div className="text-[#8ea4bc] italic">No new words yet</div>
        ) : (
          <div className="space-y-1">
            {learnedWords.slice(0, 15).map((w, i) => (
              <div key={`${w.word}-${i}`} className="text-[#d7e3f0]">
                <span className="font-semibold text-[#5fa99c]">{w.word}</span>
                {w.meaning ? <span className="text-[#9fb5cb]"> — {w.meaning}</span> : null}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Last 10 saved memories — always shown */}
      <div className="space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
          Memories (last 10)
        </div>
        {recentMemories.length === 0 ? (
          <div className="text-[#8ea4bc] italic">No memories saved yet</div>
        ) : (
          <div className="divide-y divide-[#94b3d6]/10 rounded-lg border border-[#94b3d6]/12 bg-[#07121e]/55 px-2.5">
            {recentMemories.slice(0, 10).map((m, idx) => (
              <div key={`${m.t || idx}-${idx}`} className="py-1.5 text-[11px] text-[#d7e3f0] break-words">
                <div className="font-mono text-[10px] text-[#8ea4bc]">
                  {fmtShort(m.t)} {m.place ? `· ${getPlaceName(m.place)}` : ''}
                </div>
                <div>{m.note}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface TalkPanelProps {
  isLive: boolean;
  isAdmin: boolean;
  guestName?: string;
  isSleeping?: boolean;
  creatorStatus: string;
  messages: TalkMessageItem[];
  notes: CreatorNoteItem[];
  placeName: string;
  actionLabel: string;
  moodLabel: string;
  needs: Needs;
  friend: FriendStateData | null;
  friendPlaceName: string;
  clockStr: string;
  env: WorldEnvData | null;
  onSendMessage: (message: string) => Promise<{ ok?: boolean; truncated?: boolean; warning?: string | null; partsCount?: number } | void>;
  onAddNote: (type: 'note' | 'reminder' | 'guest_note', text: string) => Promise<{ ok?: boolean; truncated?: boolean; warning?: string | null } | void>;
  onSendMedia?: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; description?: string }>;
}

interface ExtractedVideo {
  frames: string[];
  durationSec: number;
  fileName: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

async function extractVideoFrames(file: File, maxFrames = 6, intervalSec = 1.5): Promise<ExtractedVideo> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video metadata timed out.')), 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode this video format.'));
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const timestamps: number[] = [];
    const step = Math.max(intervalSec, duration / maxFrames);
    for (let t = 0.2; t < duration && timestamps.length < maxFrames; t += step) {
      timestamps.push(Math.min(Math.max(0, t), Math.max(0, duration - 0.1)));
    }
    if (timestamps.length === 0) timestamps.push(0);

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const scale = Math.min(1, 640 / Math.max(vw, vh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(160, Math.round(vw * scale));
    canvas.height = Math.max(90, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    const frames: string[] = [];
    for (const ts of timestamps) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => resolve(), 3000);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = ts;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.72));
    }

    return { frames, durationSec: Math.round(duration), fileName: file.name || 'video.mp4' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function compressImageFile(
  file: File,
  maxDim = 1280,
  quality = 0.82
): Promise<{ dataUrl: string; mimeType: string; sizeKb: number }> {
  const originalKb = Math.max(1, Math.round(file.size / 1024));
  // Keep small images and GIFs untouched
  if (file.type === 'image/gif' || file.size <= 320 * 1024) {
    const raw = await readFileAsDataUrl(file);
    return { dataUrl: raw, mimeType: file.type || 'image/jpeg', sizeKb: originalKb };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('Image decode timed out.')), 8000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode image.'));
      };
      el.src = objectUrl;
    });
    const natW = img.naturalWidth || img.width || 1024;
    const natH = img.naturalHeight || img.height || 1024;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(natW * scale));
    canvas.height = Math.max(1, Math.round(natH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64Len = dataUrl.includes(',') ? dataUrl.split(',')[1].length : dataUrl.length;
    const compressedKb = Math.max(1, Math.round((base64Len * 3) / 4 / 1024));
    // If compression somehow grew larger than original, keep original
    if (compressedKb >= originalKb && file.size <= 3 * 1024 * 1024) {
      const raw = await readFileAsDataUrl(file);
      return { dataUrl: raw, mimeType: file.type || 'image/jpeg', sizeKb: originalKb };
    }
    return { dataUrl, mimeType: 'image/jpeg', sizeKb: compressedKb };
  } catch (err) {
    console.warn('[MediaAttach] Image compression skipped, using original file:', err);
    const raw = await readFileAsDataUrl(file);
    return { dataUrl: raw, mimeType: file.type || 'image/jpeg', sizeKb: originalKb };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function TalkToCappyPanel({
  isLive,
  isAdmin,
  guestName = 'Friend',
  isSleeping = false,
  creatorStatus,
  messages,
  notes,
  placeName,
  actionLabel,
  moodLabel,
  needs,
  friend,
  friendPlaceName,
  clockStr,
  env,
  onSendMessage,
  onAddNote,
  onSendMedia,
}: TalkPanelProps) {
  const [draftMsg, setDraftMsg] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [talkWarning, setTalkWarning] = useState<string | null>(null);
  const [noteType, setNoteType] = useState<'note' | 'reminder'>('note');
  const [draftNote, setDraftNote] = useState('');
  const [sendingNote, setSendingNote] = useState(false);
  const msgTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState<'image' | 'video' | 'audio' | 'url'>('image');
  const [mediaCaption, setMediaCaption] = useState('');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaUrlKind, setMediaUrlKind] = useState<'link' | 'image_url'>('link');
  const [selectedImage, setSelectedImage] = useState<{ dataUrl: string; mimeType: string; fileName: string; sizeKb: number } | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<ExtractedVideo | null>(null);
  const [selectedAudio, setSelectedAudio] = useState<{ dataUrl: string; mimeType: string; fileName: string; sizeKb: number } | null>(null);
  const [mediaStatus, setMediaStatus] = useState('');
  const [sendingMedia, setSendingMedia] = useState(false);
  const [isMobileVp, setIsMobileVp] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [vvInset, setVvInset] = useState(0);
  const [vvHeight, setVvHeight] = useState<number | null>(null);
  const syncViewportRef = useRef<() => void>(() => {});

  useEffect(() => {
    const syncViewport = () => {
      const mobile = window.innerWidth < 640;
      setIsMobileVp(mobile);
      const vv = window.visualViewport;
      if (vv && mobile) {
        const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        setVvInset(inset);
        setVvHeight(Math.round(vv.height));
      } else {
        setVvInset(0);
        setVvHeight(null);
      }
    };
    syncViewportRef.current = syncViewport;
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      if (vv) {
        vv.removeEventListener('resize', syncViewport);
        vv.removeEventListener('scroll', syncViewport);
      }
    };
  }, [mediaOpen]);

  // Prevent background page scrolling while mobile Media Attach sheet is open
  useEffect(() => {
    if (!mediaOpen || !isMobileVp || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'contain';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
    };
  }, [mediaOpen, isMobileVp]);

  const unreadNotes = notes.filter((n) => n.status === 'unread');
  const readNotes = notes.filter((n) => n.status === 'read');
  const hasWaitingMessage =
    isLive &&
    messages.some((m) => (m.from === 'viresh' || m.from === 'guest') && m.seenByCappy === false);

  const handleImagePick = async (file?: File | null) => {
    if (!file) return;
    setMediaStatus('');
    if (file.size > 12 * 1024 * 1024) {
      setMediaStatus('Image exceeds 12 MB limit.');
      return;
    }
    const originalKb = Math.max(1, Math.round(file.size / 1024));
    if (file.size > 320 * 1024) {
      setMediaStatus(`Optimizing ${originalKb} KB image for mobile upload...`);
    }
    try {
      const compressed = await compressImageFile(file, 1280, 0.82);
      setSelectedImage({
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        fileName: file.name || 'screenshot.jpg',
        sizeKb: compressed.sizeKb,
      });
      if (compressed.sizeKb < originalKb) {
        setMediaStatus(`Ready: ${originalKb} KB → ${compressed.sizeKb} KB (optimized)`);
      } else {
        setMediaStatus('');
      }
    } catch (err) {
      console.error('[MediaAttach] Could not read image file:', err);
      setMediaStatus('Could not read image file.');
    }
  };

  const handleVideoPick = async (file?: File | null) => {
    if (!file) return;
    setMediaStatus('Extracting frames (1 every 1.5s)...');
    setSelectedVideo(null);
    try {
      const extracted = await extractVideoFrames(file, 6, 1.5);
      setSelectedVideo(extracted);
      setMediaStatus(`Ready: ${extracted.frames.length} frames from ~${extracted.durationSec}s clip.`);
    } catch (err) {
      setMediaStatus(err instanceof Error ? err.message : 'Video frame extraction failed.');
    }
  };

  const handleAudioPick = async (file?: File | null) => {
    if (!file) return;
    setMediaStatus('');
    if (file.size > 8 * 1024 * 1024) {
      setMediaStatus('Audio clip exceeds 8 MB limit.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSelectedAudio({
        dataUrl,
        mimeType: file.type || 'audio/webm',
        fileName: file.name || 'audio.webm',
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
    } catch {
      setMediaStatus('Could not read audio file.');
    }
  };

  const handleSendMediaSubmit = async () => {
    if (!onSendMedia || sendingMedia) return;
    let payload: Record<string, unknown> | null = null;
    if (mediaTab === 'image' && selectedImage) {
      payload = {
        kind: 'image',
        dataUrl: selectedImage.dataUrl,
        mimeType: selectedImage.mimeType,
        fileName: selectedImage.fileName,
        caption: mediaCaption.trim(),
      };
    } else if (mediaTab === 'video' && selectedVideo) {
      payload = {
        kind: 'video_frames',
        frames: selectedVideo.frames,
        durationSec: selectedVideo.durationSec,
        fileName: selectedVideo.fileName,
        caption: mediaCaption.trim(),
      };
    } else if (mediaTab === 'audio' && selectedAudio) {
      payload = {
        kind: 'audio',
        dataUrl: selectedAudio.dataUrl,
        mimeType: selectedAudio.mimeType,
        fileName: selectedAudio.fileName,
        caption: mediaCaption.trim(),
      };
    } else if (mediaTab === 'url' && mediaUrlInput.trim()) {
      payload = {
        kind: mediaUrlKind,
        url: mediaUrlInput.trim(),
        caption: mediaCaption.trim(),
      };
    }
    if (!payload) {
      setMediaStatus('Select a file or enter a URL first.');
      return;
    }
    setSendingMedia(true);
    setMediaStatus(mediaTab === 'audio' ? 'Transcribing audio...' : 'Analyzing with vision & saving to log...');
    try {
      const res = await onSendMedia(payload);
      if (!res.ok) {
        console.error('[MediaAttach] Send failed:', res);
        setMediaStatus(res.error || 'Could not process media.');
        return;
      }
      setMediaCaption('');
      setMediaUrlInput('');
      setSelectedImage(null);
      setSelectedVideo(null);
      setSelectedAudio(null);
      setMediaStatus('Saved to Cappy’s searchable log!');
      window.setTimeout(() => {
        setMediaOpen(false);
        setMediaStatus('');
      }, 900);
    } finally {
      setSendingMedia(false);
    }
  };

  const handleMsgSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const clean = draftMsg.trim();
    if (!clean || sendingMsg) return;
    setSendingMsg(true);
    setTalkWarning(null);
    try {
      const res = await onSendMessage(clean);
      setDraftMsg('');
      if (msgTextareaRef.current) {
        msgTextareaRef.current.style.height = '48px';
      }
      if (res && res.truncated && res.warning) {
        setTalkWarning(res.warning);
      } else if (res && (res.partsCount || 1) > 1) {
        setTalkWarning(
          `Sent full message (${clean.length.toLocaleString()} chars) — auto-split into ${res.partsCount} parts so Cappy reads everything.`
        );
      }
    } finally {
      setSendingMsg(false);
    }
  };

  const handleNoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = draftNote.trim() || (!isAdmin ? `Guest ${guestName} says hi` : '');
    if (!clean || sendingNote) return;
    setSendingNote(true);
    setTalkWarning(null);
    try {
      const res = await onAddNote(isAdmin ? noteType : 'guest_note', clean);
      setDraftNote('');
      if (res && res.truncated && res.warning) {
        setTalkWarning(res.warning);
      }
    } finally {
      setSendingNote(false);
    }
  };

  const adminTalkLimit = 20000;
  const guestTalkLimit = 500;
  const activeTalkLimit = isAdmin ? adminTalkLimit : guestTalkLimit;
  const activeNoteLimit = isAdmin ? 10000 : 400;
  const draftOverTalkLimit = draftMsg.length > activeTalkLimit;
  const draftOverNoteLimit = draftNote.length > activeNoteLimit;
  const draftPartsCount = isAdmin && draftMsg.length > 4000 ? Math.ceil(draftMsg.length / 4000) : 1;

  return (
    <div className="flex flex-col h-full min-h-0 gap-2 text-xs">
      {/* FIXED TOP CONTROLS: Speaker identity + Talk input (48px Send) + Note input (48px Save) */}
      <div className="shrink-0 space-y-2 pb-2 border-b border-[#94b3d6]/14">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="min-w-0">
            <div className="font-semibold text-[#eef3f8] text-[13px] leading-tight">
              {isAdmin ? 'Speaking as 👑 Creator Viresh (Admin)' : `Speaking as 👋 Guest: ${guestName}`}
            </div>
            <div className="text-[10.5px] text-[#9fb5cb] truncate">
              {creatorStatus}
            </div>
          </div>
          <div className="font-mono text-[10.5px] text-[#8ea4bc] shrink-0">
            {!isLive
              ? 'Local preview'
              : isSleeping
              ? 'Sleeping 02-05 AST'
              : hasWaitingMessage
              ? 'Reading next tick...'
              : 'Replies emergent'}
          </div>
        </div>

        {/* Talk form — auto-growing textarea so long Admin pastes (10,000–20,000 chars) are NEVER silently cut */}
        <form onSubmit={handleMsgSubmit} className="space-y-1">
          <div className="flex items-end gap-2">
            <textarea
              ref={msgTextareaRef}
              rows={1}
              value={draftMsg}
              onChange={(e) => {
                setDraftMsg(e.target.value);
                if (talkWarning) setTalkWarning(null);
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(140, Math.max(48, el.scrollHeight))}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !isMobileVp) {
                  e.preventDefault();
                  void handleMsgSubmit();
                }
              }}
              maxLength={isAdmin ? undefined : guestTalkLimit}
              enterKeyHint="send"
              placeholder={
                isAdmin
                  ? 'Talk to Cappy as Creator Viresh (long messages & links supported)...'
                  : `Say hi to Cappy as ${guestName}...`
              }
              aria-label="Message to Cappy"
              className="flex-1 min-w-0 min-h-[48px] max-h-[140px] px-3 py-2.5 rounded-xl border border-[#94b3d6]/30 bg-[#07121e] text-[#eef3f8] text-base sm:text-xs resize-none overflow-y-auto leading-snug"
            />
            <button
              type="submit"
              disabled={sendingMsg || !draftMsg.trim()}
              className="min-h-[48px] min-w-[76px] px-4 rounded-xl bg-[#c97f4c] text-[#09131d] text-sm sm:text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 touch-manipulation"
            >
              {sendingMsg ? '...' : 'Send'}
            </button>
          </div>
          {(draftMsg.length >= 200 || draftOverTalkLimit || talkWarning) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10.5px]">
              <span className={draftOverTalkLimit ? 'text-[#f6b26b] font-semibold' : 'text-[#8ea4bc] font-mono'}>
                {draftMsg.length.toLocaleString()} / {activeTalkLimit.toLocaleString()} chars
                {draftPartsCount > 1 && !draftOverTalkLimit ? ` · auto-splits into ${draftPartsCount} parts` : ''}
                {draftOverTalkLimit ? ' · Message truncated on send' : ''}
              </span>
              {talkWarning && (
                <span className="text-[#f6b26b] font-semibold break-words">
                  {talkWarning}
                </span>
              )}
            </div>
          )}
        </form>

        {/* Note / Guest greeting form — collapsed on narrow mobile while Media Attach is open so Send stays above keyboard */}
        <form onSubmit={handleNoteSubmit} className={`${mediaOpen ? 'hidden sm:flex' : 'flex'} items-stretch gap-1.5`}>
          {isAdmin ? (
            <select
              value={noteType}
              onChange={(e) => setNoteType(e.target.value === 'reminder' ? 'reminder' : 'note')}
              aria-label="Note type"
              className="min-h-[48px] px-2 rounded-xl border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] text-sm sm:text-xs cursor-pointer shrink-0"
            >
              <option value="note">Note</option>
              <option value="reminder">Reminder</option>
            </select>
          ) : (
            <span className="min-h-[48px] px-2.5 rounded-xl border border-[#5fa99c]/35 bg-[#07121e] text-[#5fa99c] text-xs font-semibold inline-flex items-center shrink-0">
              Guest note
            </span>
          )}
          <input
            type="text"
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            maxLength={isAdmin ? undefined : 400}
            enterKeyHint="done"
            placeholder={
              !isAdmin
                ? `Leave note (default: "Guest ${guestName} says hi")`
                : noteType === 'reminder'
                ? 'Leave reminder...'
                : 'Leave note...'
            }
            aria-label="Note or reminder text"
            className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] text-base sm:text-xs"
          />
          <button
            type="submit"
            disabled={sendingNote || (isAdmin && !draftNote.trim())}
            className="min-h-[48px] min-w-[68px] px-3.5 rounded-xl border border-[#5fa99c]/60 bg-[#5fa99c]/24 text-[#eef3f8] text-sm sm:text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 touch-manipulation"
          >
            {sendingNote ? '...' : isAdmin ? 'Save' : 'Leave'}
          </button>
        </form>
        {draftOverNoteLimit && (
          <div className="px-1 text-[10.5px] font-semibold text-[#f6b26b]">
            Message truncated on save ({draftNote.length.toLocaleString()} / {activeNoteLimit.toLocaleString()} chars max).
          </div>
        )}

        {/* Media Attach Toggle */}
        {onSendMedia && (
          <div className="flex items-center justify-between gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMediaOpen((o) => !o)}
              className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                mediaOpen
                  ? 'border-[#c97f4c]/60 bg-[#c97f4c]/20 text-[#fff3e2]'
                  : 'border-[#94b3d6]/25 bg-[#102236] text-[#b7c7d8] hover:text-[#eef3f8]'
              }`}
            >
              {mediaOpen ? 'Hide Media Attach' : '+ Attach Screenshot / Video / Audio / Link'}
            </button>
            <span className="text-[10px] text-[#8ea4bc] truncate">
              Vision → Text Bridge
            </span>
          </div>
        )}
      </div>

      {/* MEDIA ATTACH COMPOSER: max-height 60vh with internal vertical scroll and sticky Send button */}
      {onSendMedia && mediaOpen && (() => {
        const hasReadyMedia =
          (mediaTab === 'image' && Boolean(selectedImage)) ||
          (mediaTab === 'video' && Boolean(selectedVideo && selectedVideo.frames.length > 0)) ||
          (mediaTab === 'audio' && Boolean(selectedAudio)) ||
          (mediaTab === 'url' && Boolean(mediaUrlInput.trim()));
        const sendLabel =
          mediaTab === 'image'
            ? 'Send Screenshot'
            : mediaTab === 'video'
            ? 'Send Video'
            : mediaTab === 'audio'
            ? 'Send Audio'
            : 'Send Link';
        const mobileMaxHeight = vvHeight
          ? `min(60vh, ${Math.max(200, vvHeight - 12)}px)`
          : '60vh';
        const composerContent = (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMediaSubmit();
            }}
            style={
              isMobileVp
                ? { bottom: `${vvInset}px`, maxHeight: mobileMaxHeight }
                : { maxHeight: '60vh' }
            }
            className={
              isMobileVp
                ? 'fixed inset-x-0 z-50 flex flex-col max-h-[60vh] rounded-t-2xl border-t border-[#c97f4c]/55 bg-[#07121e] text-xs shadow-2xl overflow-hidden'
                : 'flex flex-col shrink-0 max-h-[60vh] rounded-xl border border-[#c97f4c]/40 bg-[#07121e]/95 overflow-hidden'
            }
          >
            {/* Compact header on mobile */}
            {isMobileVp && (
              <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#94b3d6]/15 bg-[#07121e]">
                <span className="font-semibold text-[#eef3f8] text-xs">Attach to Cappy</span>
                <button
                  type="button"
                  onClick={() => {
                    setMediaOpen(false);
                    setMediaStatus('');
                  }}
                  className="min-h-[28px] px-2.5 rounded-md border border-[#94b3d6]/25 bg-[#102236] text-[#cbd7e3] text-[11px] font-semibold cursor-pointer touch-manipulation"
                >
                  Close
                </button>
              </div>
            )}

            {/* Independently scrollable attachment fields (flex-auto avoids mobile flex-1 collapse inside max-height) */}
            <div
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-auto min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2 sm:p-2.5 space-y-1.5 sm:space-y-2"
            >
              <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
                {(
                  [
                    ['image', 'Screenshot'],
                    ['video', 'Video'],
                    ['audio', 'Audio'],
                    ['url', 'URL / Link'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setMediaTab(id);
                      setMediaStatus('');
                    }}
                    className={`flex-none min-h-[30px] px-2.5 rounded-md text-[11px] font-semibold border cursor-pointer whitespace-nowrap touch-manipulation ${
                      mediaTab === id
                        ? 'bg-[#5fa99c]/25 border-[#5fa99c]/60 text-[#e2faf5]'
                        : 'bg-[#102236] border-[#94b3d6]/20 text-[#9fb5cb]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {mediaTab === 'image' && (
                <div className="space-y-1.5 min-w-0">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      void handleImagePick(e.target.files?.[0]);
                      window.setTimeout(() => syncViewportRef.current(), 120);
                    }}
                    className="block w-full min-w-0 text-[11px] text-[#b7c7d8] file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#94b3d6]/30 file:bg-[#102236] file:text-[#eef3f8] file:text-[11px] file:cursor-pointer"
                  />
                  {selectedImage && (
                    <div className="flex items-center gap-2 text-[11px] text-[#5fa99c] min-w-0 rounded-lg border border-[#5fa99c]/25 bg-[#0b1827] p-1">
                      <img
                        src={selectedImage.dataUrl}
                        alt="Selected preview"
                        className="w-8 h-8 rounded object-cover border border-[#94b3d6]/25 shrink-0"
                      />
                      <span className="truncate min-w-0 flex-1">
                        {selectedImage.fileName} ({selectedImage.sizeKb} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedImage(null)}
                        aria-label="Remove screenshot"
                        className="shrink-0 px-1.5 py-0.5 text-[#9fb5cb] hover:text-[#eef3f8] cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>
              )}

              {mediaTab === 'video' && (
                <div className="space-y-1.5 min-w-0">
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => {
                      void handleVideoPick(e.target.files?.[0]);
                      window.setTimeout(() => syncViewportRef.current(), 120);
                    }}
                    className="block w-full min-w-0 text-[11px] text-[#b7c7d8] file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#94b3d6]/30 file:bg-[#102236] file:text-[#eef3f8] file:text-[11px] file:cursor-pointer"
                  />
                  <div className="text-[10px] text-[#8ea4bc] leading-tight">
                    Extracts up to 6 still frames (1 every 1.5s) in browser.
                  </div>
                  {selectedVideo && selectedVideo.frames.length > 0 && (
                    <div className="flex gap-1 overflow-x-auto pb-0.5">
                      {selectedVideo.frames.map((frame, i) => (
                        <img
                          key={i}
                          src={frame}
                          alt={`Frame ${i + 1}`}
                          className="w-12 h-8 rounded object-cover border border-[#94b3d6]/25 shrink-0"
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {mediaTab === 'audio' && (
                <div className="space-y-1.5 min-w-0">
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      void handleAudioPick(e.target.files?.[0]);
                      window.setTimeout(() => syncViewportRef.current(), 120);
                    }}
                    className="block w-full min-w-0 text-[11px] text-[#b7c7d8] file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#94b3d6]/30 file:bg-[#102236] file:text-[#eef3f8] file:text-[11px] file:cursor-pointer"
                  />
                  {selectedAudio && (
                    <div className="flex items-center gap-2 text-[11px] text-[#5fa99c] min-w-0 rounded-lg border border-[#5fa99c]/25 bg-[#0b1827] px-2 py-1">
                      <span className="truncate min-w-0 flex-1">
                        {selectedAudio.fileName} ({selectedAudio.sizeKb} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedAudio(null)}
                        aria-label="Remove audio"
                        className="shrink-0 px-1.5 py-0.5 text-[#9fb5cb] hover:text-[#eef3f8] cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  )}
                </div>
              )}

              {mediaTab === 'url' && (
                <div className="flex flex-col sm:flex-row gap-1.5 min-w-0">
                  <select
                    value={mediaUrlKind}
                    onChange={(e) => setMediaUrlKind(e.target.value === 'image_url' ? 'image_url' : 'link')}
                    aria-label="URL type"
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-sm sm:text-xs shrink-0"
                  >
                    <option value="link">Web Link</option>
                    <option value="image_url">Image URL</option>
                  </select>
                  <input
                    type="url"
                    value={mediaUrlInput}
                    onChange={(e) => setMediaUrlInput(e.target.value)}
                    onFocus={() => window.setTimeout(() => syncViewportRef.current(), 120)}
                    placeholder={mediaUrlKind === 'image_url' ? 'https://...image.png' : 'https://...'}
                    className="flex-1 min-w-0 min-h-[36px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-base sm:text-xs"
                  />
                </div>
              )}

              <div className="space-y-0.5 min-w-0">
                <label htmlFor="media-caption-input" className="block text-[10px] text-[#9fb5cb]">
                  Optional note / question
                </label>
                <input
                  id="media-caption-input"
                  type="text"
                  value={mediaCaption}
                  onChange={(e) => setMediaCaption(e.target.value)}
                  onFocus={() => {
                    window.setTimeout(() => syncViewportRef.current(), 100);
                    window.setTimeout(() => syncViewportRef.current(), 350);
                  }}
                  maxLength={2000}
                  enterKeyHint="send"
                  placeholder="Ask Cappy about this..."
                  className="w-full min-w-0 min-h-[38px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-base sm:text-xs"
                />
              </div>

              {mediaStatus && (
                <div className="text-[10.5px] font-mono text-[#7ee0d1] break-words">{mediaStatus}</div>
              )}
            </div>

            {/* Sticky bottom action bar — ALWAYS visible inside 60vh panel & above mobile keyboard */}
            <div className="sticky bottom-0 shrink-0 z-10 flex items-center gap-2 px-2.5 py-2 border-t border-[#94b3d6]/25 bg-[#07121e] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              {!isMobileVp && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaOpen(false);
                    setMediaStatus('');
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-[#94b3d6]/25 bg-[#102236] text-[#cbd7e3] text-xs font-semibold shrink-0 cursor-pointer touch-manipulation"
                >
                  Close
                </button>
              )}
              <button
                type="submit"
                disabled={sendingMedia || !hasReadyMedia}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-[38px] px-4 rounded-xl bg-[#c97f4c] text-[#07111d] text-sm font-bold cursor-pointer disabled:opacity-45 whitespace-nowrap truncate touch-manipulation"
              >
                {sendingMedia
                  ? 'Sending...'
                  : hasReadyMedia
                  ? sendLabel
                  : `Send Attachment (${mediaTab === 'url' ? 'add URL' : 'pick file'})`}
              </button>
            </div>
          </form>
        );
        if (isMobileVp && typeof document !== 'undefined') {
          return createPortal(
            <>
              <div
                aria-hidden="true"
                onClick={() => {
                  setMediaOpen(false);
                  setMediaStatus('');
                }}
                className="fixed inset-0 z-40 bg-[#050b13]/70 touch-none"
              />
              {composerContent}
            </>,
            document.body
          );
        }
        return composerContent;
      })()}

      {/* SCROLLABLE INTERIOR BODY: Chat history, Notes, and live snapshot */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {/* Chat history — cards auto-expand to full text height, never clipped or truncated */}
        <div className="space-y-1.5">
          {messages.length === 0 ? (
            <div className="text-[#8ea4bc] italic">
              No messages yet. Type above and tap Send — Cappy reads it on his next tick (15-60s) and answers in his `say` if he wants.
            </div>
          ) : (
            messages.slice(-20).map((m) => {
              const isCreator = m.from === 'viresh';
              const isGuest = m.from === 'guest';
              const senderLabel = isCreator
                ? '👑 Creator Viresh'
                : isGuest
                ? `👋 Guest: ${m.guestName || m.senderName || 'Friend'}`
                : m.replyToName
                ? `CAPPYLORD → ${m.replyToName}`
                : 'CAPPYLORD';
              return (
                <div
                  key={m.id}
                  className={`h-auto max-h-none overflow-visible rounded-lg px-2.5 py-2 text-[11px] leading-[1.45] break-words ${
                    isCreator
                      ? 'bg-[#c97f4c]/18 border border-[#c97f4c]/35 text-[#eef3f8] ml-3 sm:ml-4'
                      : isGuest
                      ? 'bg-[#5fa99c]/16 border border-[#5fa99c]/35 text-[#eef3f8] ml-3 sm:ml-4'
                      : 'bg-[#102236] border border-[#94b3d6]/18 text-[#d7e3f0] mr-3 sm:mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#8ea4bc] mb-1">
                    <span className="break-words">
                      {senderLabel}
                      {(m.totalParts || 1) > 1 ? ` · ${m.totalParts} parts` : ''}
                      {m.truncated ? ' · Message truncated' : ''}
                      {(isCreator || isGuest) && m.seenByCappy === false && isLive ? ' · waiting for tick' : ''}
                    </span>
                    <span className="shrink-0">{fmtShort(m.t)}</span>
                  </div>
                  <div className="whitespace-pre-wrap break-words overflow-visible">
                    {m.text}
                  </div>
                  {m.mediaDescription && (
                    <div className="mt-1.5 rounded-md border border-[#5fa99c]/30 bg-[#07121e]/80 px-2 py-1 text-[10.5px] leading-[1.4] text-[#cfeae5]">
                      <div className="font-mono text-[9.5px] text-[#7ee0d1] uppercase">
                        Saved Vision→Text Bridge{m.mediaKind ? ` · ${m.mediaKind}` : ''}{m.mediaModel ? ` · ${m.mediaModel}` : ''}
                      </div>
                      <div className="whitespace-pre-wrap break-words">{m.mediaDescription}</div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Unread & Read Notes */}
        {(unreadNotes.length > 0 || readNotes.length > 0) && (
          <div className="pt-2 border-t border-[#94b3d6]/12 space-y-1.5">
            {unreadNotes.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10.5px] text-[#c97f4c] font-semibold">
                  Unread notes ({unreadNotes.length})
                </div>
                {unreadNotes.map((n) => (
                  <div
                    key={n.id}
                    className="text-[11px] text-[#eef3f8] bg-[#07121e]/70 border border-[#94b3d6]/15 rounded-md px-2 py-1 break-words"
                  >
                    <span className="uppercase font-mono text-[9.5px] text-[#c97f4c] mr-1.5">
                      {n.from === 'guest' ? `guest:${n.guestName || 'friend'}` : n.type}
                    </span>
                    {n.text}
                  </div>
                ))}
              </div>
            )}
            {readNotes.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10.5px] text-[#5fa99c] font-semibold">
                  Read notes ({readNotes.length})
                </div>
                {readNotes.slice(-6).map((n) => (
                  <div key={n.id} className="text-[11px] text-[#8ea4bc] break-words">
                    <span className="uppercase font-mono text-[9.5px] mr-1.5">
                      {n.from === 'guest' ? `guest:${n.guestName || 'friend'}` : n.type}
                    </span>
                    {n.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Live conditions snapshot at bottom of scroll so inputs stay at top */}
        <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-[#d7e3f0]">
            <span>
              <span className="text-[#8ea4bc]">At:</span> {placeName} · {actionLabel}
            </span>
            <span>
              <span className="text-[#8ea4bc]">Mood:</span> {moodLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#9fb5cb]">
            <span>
              <span className="text-[#8ea4bc]">Friend:</span> {friend?.name || 'Pico'} at{' '}
              {friendPlaceName}
            </span>
            <span>
              <span className="text-[#8ea4bc]">Trinidad:</span> {env?.displayTime || clockStr} ·{' '}
              {env?.weather || 'sunny'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1 text-[10.5px] font-mono text-[#b7c7d8]">
            <span>H {needs.hunger.toFixed(2)}</span>
            <span>E {needs.energy.toFixed(2)}</span>
            <span>J {needs.joy.toFixed(2)}</span>
            <span>Cu {needs.curiosity.toFixed(2)}</span>
            <span>Ch {needs.chill.toFixed(2)}</span>
            <span>Lo {needs.loneliness.toFixed(2)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
