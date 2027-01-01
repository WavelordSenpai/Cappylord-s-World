import { useState, type FormEvent } from 'react';
import type { Needs } from '../lib/cappySim';
import type { FriendStateData, WorldEnvData } from '../lib/worldData';

export interface CreatorAskItem {
  id: string;
  text: string;
  place?: string;
  t?: string;
  status?: 'open' | 'done' | 'skipped' | string;
  answerText?: string;
  answeredAt?: string;
  completedAt?: string;
  updatedAt?: string;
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
  onMarkAskDone: (id: string) => void;
  onUpdateAskStatus?: (id: string, status: 'open' | 'done' | 'skipped', answerText?: string) => Promise<void>;
  onUndoDone?: (id: string) => Promise<void>;
  onGoToBuild?: (item: BuiltItem) => void;
  onObserveBuild?: (item: BuiltItem) => void;
}

const QUESTIONS_PAGE_SIZE = 25;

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
  onUndoDone,
  onGoToBuild,
  onObserveBuild,
}: LearningPanelProps) {
  const [askTab, setAskTab] = useState<'open' | 'skipped' | 'done' | 'all'>('open');
  const [askSearch, setAskSearch] = useState('');
  const [askPage, setAskPage] = useState(1);
  const [busyAskId, setBusyAskId] = useState<string | null>(null);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');
  const [lastUndo, setLastUndo] = useState<{ id: string; text: string; label: string } | null>(null);

  const openAsks = creatorAsks.filter((a) => a && (!a.status || a.status === 'open'));
  const skippedAsks = creatorAsks.filter((a) => a && a.status === 'skipped');
  const doneAsks = creatorAsks.filter((a) => a && a.status === 'done');
  const proposalsCount = (pendingProposal ? 1 : 0) + openAsks.length;

  const filteredAsks = (() => {
    const base =
      askTab === 'open'
        ? openAsks
        : askTab === 'skipped'
        ? skippedAsks
        : askTab === 'done'
        ? doneAsks
        : creatorAsks;
    const q = askSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((a) =>
      [a.text, a.place ? getPlaceName(a.place) : '', a.answerText || '']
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
    status: 'open' | 'done' | 'skipped',
    answerText?: string
  ) => {
    if (busyAskId) return;
    setBusyAskId(ask.id);
    try {
      if (onUpdateAskStatus) {
        await onUpdateAskStatus(ask.id, status, answerText);
      } else if (status === 'done') {
        onMarkAskDone(ask.id);
      } else if (status === 'open' && onUndoDone) {
        await onUndoDone(ask.id);
      }
      if (status === 'done') {
        setLastUndo({ id: ask.id, text: ask.text, label: answerText ? 'Answered & archived' : 'Marked done' });
      } else if (status === 'skipped') {
        setLastUndo({ id: ask.id, text: ask.text, label: 'Moved to Skipped' });
      } else {
        setLastUndo(null);
      }
      setAnsweringId(null);
      setAnswerDraft('');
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
          {isAdmin && lastUndo && (
            <div className="flex items-center gap-2 rounded-md border border-[#5fa99c]/40 bg-[#5fa99c]/15 px-2 py-1 text-[10.5px] text-[#e2faf5]">
              <span className="truncate max-w-[160px]">{lastUndo.label}</span>
              <button
                type="button"
                onClick={() => {
                  const target = creatorAsks.find((a) => a.id === lastUndo.id) || {
                    id: lastUndo.id,
                    text: lastUndo.text,
                  };
                  void handleSetAskStatus(target, 'open');
                }}
                className="font-bold text-[#7ee0d1] underline cursor-pointer shrink-0"
              >
                Undo
              </button>
            </div>
          )}
        </div>

        {/* Filter tabs: Pending / Skipped / Done / All */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['open', `Pending (${openAsks.length})`],
              ['skipped', `Skipped (${skippedAsks.length})`],
              ['done', `Done / Archived (${doneAsks.length})`],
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
        {pendingProposal && (askTab === 'open' || askTab === 'all') && (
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
              : askTab === 'open'
              ? 'No pending questions — he is just living for now.'
              : askTab === 'skipped'
              ? 'No skipped questions.'
              : askTab === 'done'
              ? 'No archived / done questions yet.'
              : 'No questions yet.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
            {pagedAsks.map((ask) => {
              const status = ask.status === 'done' ? 'done' : ask.status === 'skipped' ? 'skipped' : 'open';
              const isBusy = busyAskId === ask.id;
              const isAnswering = answeringId === ask.id;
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
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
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
                          {status === 'open' ? 'pending' : status}
                        </span>
                      </div>
                    </div>

                    {isAdmin && status === 'open' && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (isAnswering) {
                              setAnsweringId(null);
                              setAnswerDraft('');
                            } else {
                              setAnsweringId(ask.id);
                              setAnswerDraft(ask.answerText || '');
                            }
                          }}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#5fa99c]/50 bg-[#5fa99c]/18 text-[#e2faf5] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Answer
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSetAskStatus(ask, 'skipped')}
                          className="min-h-[32px] px-2.5 rounded-md border border-[#94b3d6]/30 bg-[#102236] text-[#cbd7e3] text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Skip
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

                    {isAdmin && status !== 'open' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSetAskStatus(ask, 'open')}
                        className="min-h-[32px] px-2.5 rounded-md border border-[#94b3d6]/35 bg-[#102236] text-[#eef3f8] text-[10.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? '...' : 'Undo / Restore'}
                      </button>
                    )}
                  </div>

                  {ask.answerText && (
                    <div className="rounded border border-[#5fa99c]/25 bg-[#091522] px-2 py-1 text-[10.5px] text-[#cfeae5] break-words">
                      <span className="font-mono text-[9.5px] text-[#7ee0d1] uppercase mr-1">
                        Viresh answered:
                      </span>
                      {ask.answerText}
                    </div>
                  )}

                  {isAdmin && isAnswering && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const clean = answerDraft.trim();
                        if (!clean) return;
                        void handleSetAskStatus(ask, 'done', clean);
                      }}
                      className="flex items-stretch gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        value={answerDraft}
                        onChange={(e) => setAnswerDraft(e.target.value)}
                        maxLength={400}
                        placeholder="Write your answer for Cappy..."
                        className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-md border border-[#5fa99c]/45 bg-[#0b1827] text-[#eef3f8] text-xs"
                      />
                      <button
                        type="submit"
                        disabled={isBusy || !answerDraft.trim()}
                        className="min-h-[34px] px-3 rounded-md bg-[#5fa99c] text-[#07111d] text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Save &amp; Done
                      </button>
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
  onSendMessage: (message: string) => Promise<void>;
  onAddNote: (type: 'note' | 'reminder' | 'guest_note', text: string) => Promise<void>;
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
  const [noteType, setNoteType] = useState<'note' | 'reminder'>('note');
  const [draftNote, setDraftNote] = useState('');
  const [sendingNote, setSendingNote] = useState(false);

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

  const unreadNotes = notes.filter((n) => n.status === 'unread');
  const readNotes = notes.filter((n) => n.status === 'read');
  const hasWaitingMessage =
    isLive &&
    messages.some((m) => (m.from === 'viresh' || m.from === 'guest') && m.seenByCappy === false);

  const handleImagePick = async (file?: File | null) => {
    if (!file) return;
    setMediaStatus('');
    if (file.size > 4 * 1024 * 1024) {
      setMediaStatus('Image exceeds 4 MB limit.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSelectedImage({
        dataUrl,
        mimeType: file.type || 'image/jpeg',
        fileName: file.name || 'screenshot.jpg',
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
      });
    } catch {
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

  const handleMsgSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = draftMsg.trim();
    if (!clean || sendingMsg) return;
    setSendingMsg(true);
    try {
      await onSendMessage(clean);
      setDraftMsg('');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleNoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = draftNote.trim() || (!isAdmin ? `Guest ${guestName} says hi` : '');
    if (!clean || sendingNote) return;
    setSendingNote(true);
    try {
      await onAddNote(isAdmin ? noteType : 'guest_note', clean);
      setDraftNote('');
    } finally {
      setSendingNote(false);
    }
  };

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

        {/* Talk form right at the top — 16px input font on mobile prevents zoom; 48px Send button */}
        <form onSubmit={handleMsgSubmit} className="flex items-stretch gap-2">
          <input
            type="text"
            value={draftMsg}
            onChange={(e) => setDraftMsg(e.target.value)}
            maxLength={400}
            enterKeyHint="send"
            placeholder={isAdmin ? 'Talk to Cappy as Creator Viresh...' : `Say hi to Cappy as ${guestName}...`}
            aria-label="Message to Cappy"
            className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl border border-[#94b3d6]/30 bg-[#07121e] text-[#eef3f8] text-base sm:text-xs"
          />
          <button
            type="submit"
            disabled={sendingMsg || !draftMsg.trim()}
            className="min-h-[48px] min-w-[76px] px-4 rounded-xl bg-[#c97f4c] text-[#09131d] text-sm sm:text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 touch-manipulation"
          >
            {sendingMsg ? '...' : 'Send'}
          </button>
        </form>

        {/* Note / Guest greeting form */}
        <form onSubmit={handleNoteSubmit} className="flex items-stretch gap-1.5">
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
            maxLength={240}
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

        {/* Media Ingestion Attach Bar */}
        {onSendMedia && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setMediaOpen((o) => !o)}
                className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  mediaOpen
                    ? 'border-[#c97f4c]/60 bg-[#c97f4c]/20 text-[#fff3e2]'
                    : 'border-[#94b3d6]/25 bg-[#102236] text-[#b7c7d8] hover:text-[#eef3f8]'
                }`}
              >
                {mediaOpen ? 'Hide Media Attach' : '+ Attach Screenshot / Video / Audio / Link'}
              </button>
              <span className="text-[10px] text-[#8ea4bc] truncate">
                Vision → Text Bridge saves to log
              </span>
            </div>

            {mediaOpen && (
              <div className="rounded-xl border border-[#94b3d6]/20 bg-[#07121e]/90 p-2.5 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['image', 'Screenshot'],
                      ['video', 'Video Frames'],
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
                      className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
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
                  <div className="space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleImagePick(e.target.files?.[0])}
                      className="block w-full text-[11px] text-[#b7c7d8] file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border file:border-[#94b3d6]/30 file:bg-[#102236] file:text-[#eef3f8] file:text-[11px] file:cursor-pointer"
                    />
                    {selectedImage && (
                      <div className="flex items-center gap-2 text-[10.5px] text-[#5fa99c]">
                        <img
                          src={selectedImage.dataUrl}
                          alt="Selected preview"
                          className="w-10 h-10 rounded object-cover border border-[#94b3d6]/25"
                        />
                        <span className="truncate">
                          {selectedImage.fileName} ({selectedImage.sizeKb} KB)
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {mediaTab === 'video' && (
                  <div className="space-y-1.5">
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => void handleVideoPick(e.target.files?.[0])}
                      className="block w-full text-[11px] text-[#b7c7d8] file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border file:border-[#94b3d6]/30 file:bg-[#102236] file:text-[#eef3f8] file:text-[11px] file:cursor-pointer"
                    />
                    <div className="text-[10px] text-[#8ea4bc]">
                      Extracts up to 6 still frames (1 every 1.5s) in browser — never sends raw video to a text model.
                    </div>
                    {selectedVideo && selectedVideo.frames.length > 0 && (
                      <div className="flex gap-1 overflow-x-auto pb-0.5">
                        {selectedVideo.frames.map((frame, i) => (
                          <img
                            key={i}
                            src={frame}
                            alt={`Frame ${i + 1}`}
                            className="w-14 h-9 rounded object-cover border border-[#94b3d6]/25 shrink-0"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {mediaTab === 'audio' && (
                  <div className="space-y-1">
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={(e) => void handleAudioPick(e.target.files?.[0])}
                      className="block w-full text-[11px] text-[#b7c7d8] file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border file:border-[#94b3d6]/30 file:bg-[#102236] file:text-[#eef3f8] file:text-[11px] file:cursor-pointer"
                    />
                    {selectedAudio && (
                      <div className="text-[10.5px] text-[#5fa99c] truncate">
                        {selectedAudio.fileName} ({selectedAudio.sizeKb} KB) — transcribed separately
                      </div>
                    )}
                  </div>
                )}

                {mediaTab === 'url' && (
                  <div className="flex flex-col sm:flex-row gap-1.5">
                    <select
                      value={mediaUrlKind}
                      onChange={(e) => setMediaUrlKind(e.target.value === 'image_url' ? 'image_url' : 'link')}
                      aria-label="URL type"
                      className="min-h-[34px] px-2 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-[11px] shrink-0"
                    >
                      <option value="link">Web Link</option>
                      <option value="image_url">Image URL</option>
                    </select>
                    <input
                      type="url"
                      value={mediaUrlInput}
                      onChange={(e) => setMediaUrlInput(e.target.value)}
                      placeholder={mediaUrlKind === 'image_url' ? 'https://...image.png' : 'https://...'}
                      className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-xs"
                    />
                  </div>
                )}

                <div className="flex items-stretch gap-1.5">
                  <input
                    type="text"
                    value={mediaCaption}
                    onChange={(e) => setMediaCaption(e.target.value)}
                    maxLength={300}
                    placeholder="Optional note/question about this media..."
                    className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-xs"
                  />
                  <button
                    type="button"
                    disabled={sendingMedia}
                    onClick={() => void handleSendMediaSubmit()}
                    className="min-h-[34px] px-3 rounded-lg bg-[#c97f4c] text-[#07111d] text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {sendingMedia ? 'Sending...' : 'Send Media'}
                  </button>
                </div>

                {mediaStatus && (
                  <div className="text-[10.5px] font-mono text-[#7ee0d1] break-words">{mediaStatus}</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* SCROLLABLE INTERIOR BODY: Chat history, Notes, and live snapshot */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-0.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {/* Chat history */}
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
                  className={`rounded-lg px-2.5 py-1.5 text-[11.5px] break-words ${
                    isCreator
                      ? 'bg-[#c97f4c]/18 border border-[#c97f4c]/35 text-[#eef3f8] ml-4'
                      : isGuest
                      ? 'bg-[#5fa99c]/16 border border-[#5fa99c]/35 text-[#eef3f8] ml-4'
                      : 'bg-[#102236] border border-[#94b3d6]/18 text-[#d7e3f0] mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#8ea4bc] mb-0.5">
                    <span>
                      {senderLabel}
                      {(isCreator || isGuest) && m.seenByCappy === false && isLive ? ' · waiting for tick' : ''}
                    </span>
                    <span>{fmtShort(m.t)}</span>
                  </div>
                  <div>{m.text}</div>
                  {m.mediaDescription && (
                    <div className="mt-1 rounded-md border border-[#5fa99c]/30 bg-[#07121e]/80 px-2 py-1 text-[10.5px] text-[#cfeae5]">
                      <div className="font-mono text-[9.5px] text-[#7ee0d1] uppercase">
                        Saved Vision→Text Bridge{m.mediaKind ? ` · ${m.mediaKind}` : ''}{m.mediaModel ? ` · ${m.mediaModel}` : ''}
                      </div>
                      <div className="break-words">{m.mediaDescription}</div>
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
