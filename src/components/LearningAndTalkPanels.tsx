import { useState, type FormEvent } from 'react';
import type { Needs } from '../lib/cappySim';
import type { FriendStateData, WorldEnvData } from '../lib/worldData';

export interface CreatorAskItem {
  id: string;
  text: string;
  place?: string;
  t?: string;
  status?: string;
}

export interface BuiltItem {
  id: string;
  kind: string;
  name: string;
  place: string;
  date?: string;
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
  from: 'viresh' | 'cappy';
  text: string;
  t: string;
  seenByCappy?: boolean;
  replyToId?: string;
}

export interface CreatorNoteItem {
  id: string;
  type: 'note' | 'reminder';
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
}

export function LearningBuildingPanel({
  isLive,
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
}: LearningPanelProps) {
  const openAsks = creatorAsks.filter((a) => a && a.status !== 'done');
  const hasAnyProposal = Boolean(pendingProposal) || openAsks.length > 0;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#94b3d6]/12">
        <div className="font-semibold text-[#eef3f8] text-[13px]">Learning &amp; Building</div>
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
              {growth.placesKnown} / {growth.totalPlaces}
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
                <span className="text-[#5fa99c]">Likes:</span> {likes.slice(-6).join(' · ')}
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

      {/* Proposals from Cappy — always shown */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
          Proposals from Cappy ({(pendingProposal ? 1 : 0) + openAsks.length})
        </div>
        {!hasAnyProposal ? (
          <div className="text-[#8ea4bc] italic">
            No proposals yet - he&apos;s just living for now
          </div>
        ) : (
          <div className="space-y-2">
            {pendingProposal && (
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
                ) : (
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onProposalAction('yes')}
                      className="min-h-[32px] px-3 rounded-lg bg-[#5fa99c] text-[#07111d] font-bold text-xs cursor-pointer"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => onProposalAction('no')}
                      className="min-h-[32px] px-3 rounded-lg border border-[#94b3d6]/30 bg-[#102236] text-[#eef3f8] font-semibold text-xs cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                )}
              </div>
            )}
            {openAsks.map((ask) => (
              <div
                key={ask.id}
                className="flex items-start justify-between gap-2 p-2 rounded-lg border border-[#94b3d6]/18 bg-[#07121e]/70"
              >
                <div className="min-w-0">
                  <div className="text-[#eef3f8] break-words">{ask.text}</div>
                  <div className="text-[10.5px] font-mono text-[#8ea4bc]">
                    {ask.place ? getPlaceName(ask.place) : 'Island'} · {fmtShort(ask.t)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onMarkAskDone(ask.id)}
                  className="min-h-[30px] px-2.5 rounded-md border border-[#c97f4c]/45 bg-[#c97f4c]/18 text-[#eef3f8] text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  Done
                </button>
              </div>
            ))}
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
            {builtItems.slice(0, 15).map((item) => (
              <div key={item.id} className="py-1.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[#eef3f8] font-medium">{item.name}</span>{' '}
                  <span className="text-[10.5px] text-[#8ea4bc]">
                    ({item.kind} at {getPlaceName(item.place)})
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#8ea4bc] shrink-0">
                  {fmtShort(item.date)}
                </span>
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
  onAddNote: (type: 'note' | 'reminder', text: string) => Promise<void>;
}

export function TalkToCappyPanel({
  isLive,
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
}: TalkPanelProps) {
  const [draftMsg, setDraftMsg] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [noteType, setNoteType] = useState<'note' | 'reminder'>('note');
  const [draftNote, setDraftNote] = useState('');
  const [sendingNote, setSendingNote] = useState(false);

  const unreadNotes = notes.filter((n) => n.status === 'unread');
  const readNotes = notes.filter((n) => n.status === 'read');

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
    const clean = draftNote.trim();
    if (!clean || sendingNote) return;
    setSendingNote(true);
    try {
      await onAddNote(noteType, clean);
      setDraftNote('');
    } finally {
      setSendingNote(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Header + Creator Bond status */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#94b3d6]/12">
        <div>
          <div className="font-semibold text-[#eef3f8] text-[13px]">Talk to Cappy</div>
          <div className="text-[10.5px] text-[#9fb5cb]">
            Creator: Viresh Singh (The.Wavelord) · {creatorStatus}
          </div>
        </div>
        <div className="font-mono text-[10.5px] text-[#8ea4bc]">
          {isLive ? 'Replies emergent' : 'Local preview'}
        </div>
      </div>

      {/* Live conditions snapshot so Viresh sees what Cappy sees */}
      <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-1.5">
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
            <span className="text-[#8ea4bc]">Friend:</span> {friend?.name || 'Pico'} at {friendPlaceName}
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

      {/* Direct chat form */}
      <form onSubmit={handleMsgSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={draftMsg}
          onChange={(e) => setDraftMsg(e.target.value)}
          maxLength={400}
          placeholder="Say something to Cappy..."
          className="flex-1 min-w-0 min-h-[38px] px-3 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] text-xs"
        />
        <button
          type="submit"
          disabled={sendingMsg || !draftMsg.trim()}
          className="min-h-[38px] px-3.5 rounded-lg bg-[#c97f4c] text-[#09131d] text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
        >
          {sendingMsg ? '...' : 'Send'}
        </button>
      </form>

      {/* Chat history */}
      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
        {messages.length === 0 ? (
          <div className="text-[#8ea4bc] italic">
            No messages yet. Cappy reads what you send on his next tick and answers if he wants.
          </div>
        ) : (
          messages.slice(-16).map((m) => (
            <div
              key={m.id}
              className={`rounded-lg px-2.5 py-1.5 text-[11.5px] break-words ${
                m.from === 'viresh'
                  ? 'bg-[#c97f4c]/18 border border-[#c97f4c]/35 text-[#eef3f8] ml-4'
                  : 'bg-[#102236] border border-[#94b3d6]/18 text-[#d7e3f0] mr-4'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#8ea4bc] mb-0.5">
                <span>{m.from === 'viresh' ? 'Viresh' : 'CAPPYLORD'}</span>
                <span>{fmtShort(m.t)}</span>
              </div>
              <div>{m.text}</div>
            </div>
          ))
        )}
      </div>

      {/* Notes & Reminders */}
      <div className="pt-2 border-t border-[#94b3d6]/12 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
          Notes &amp; Reminders
        </div>
        <form onSubmit={handleNoteSubmit} className="flex flex-wrap items-center gap-1.5">
          <select
            value={noteType}
            onChange={(e) => setNoteType(e.target.value === 'reminder' ? 'reminder' : 'note')}
            aria-label="Note type"
            className="min-h-[34px] px-2 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] text-xs cursor-pointer"
          >
            <option value="note">Note</option>
            <option value="reminder">Reminder</option>
          </select>
          <input
            type="text"
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            maxLength={240}
            placeholder={
              noteType === 'reminder' ? 'Remember mango season...' : 'Leave a note for Cappy...'
            }
            className="flex-1 min-w-[140px] min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] text-xs"
          />
          <button
            type="submit"
            disabled={sendingNote || !draftNote.trim()}
            className="min-h-[34px] px-3 rounded-lg border border-[#5fa99c]/50 bg-[#5fa99c]/20 text-[#eef3f8] text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            Save
          </button>
        </form>

        {unreadNotes.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10.5px] text-[#c97f4c] font-semibold">Unread notes ({unreadNotes.length})</div>
            {unreadNotes.map((n) => (
              <div key={n.id} className="text-[11px] text-[#eef3f8] bg-[#07121e]/70 border border-[#94b3d6]/15 rounded-md px-2 py-1 break-words">
                <span className="uppercase font-mono text-[9.5px] text-[#c97f4c] mr-1.5">{n.type}</span>
                {n.text}
              </div>
            ))}
          </div>
        )}
        {readNotes.length > 0 && (
          <div className="space-y-1">
            <div className="text-[10.5px] text-[#5fa99c] font-semibold">Read notes ({readNotes.length})</div>
            {readNotes.slice(-6).map((n) => (
              <div key={n.id} className="text-[11px] text-[#8ea4bc] break-words">
                <span className="uppercase font-mono text-[9.5px] mr-1.5">{n.type}</span>
                {n.text}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
