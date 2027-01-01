import { useState } from 'react';
import type { PendingBigProposal } from './LearningAndTalkPanels';

export interface CreatorLogEntry {
  id: string;
  timestamp: string;
  timestampAst?: string;
  sender: string;
  senderName?: string;
  kind: string;
  text: string;
  mediaDescription?: string | null;
  mediaUrl?: string | null;
  mediaMeta?: {
    visionOk?: boolean;
    visionModel?: string | null;
    provider?: string | null;
    frameCount?: number | null;
    durationSec?: number | null;
    mimeType?: string | null;
    fileName?: string | null;
  } | null;
  status: 'unread' | 'read';
  readAt?: string | null;
  repliedAt?: string | null;
  replyText?: string | null;
  providerUsed?: string | null;
}

interface AdminPanelProps {
  isLive: boolean;
  providerDropdownValue: string;
  modelDropdownValue: string;
  activeModelName?: string;
  activeProviderName?: string;
  hasGroqKey?: boolean;
  geminiModelsList: string[];
  groqModelsList: string[];
  callsToday?: number;
  callsCap?: number | null;
  emailsToday?: number;
  emailsCap?: number;
  lastSavedAt?: string;
  lastError?: string | null;
  characterSheet: string[];
  adminLogs: string[];
  creatorLog?: CreatorLogEntry[];
  unreadCreatorLogCount?: number;
  pendingProposal: PendingBigProposal | null;
  onSwitchProvider: (payload: { provider?: string; model?: string }) => Promise<void>;
  onRefillBowl: () => Promise<void>;
  onSaveNow: () => Promise<void>;
  onTestEmail?: () => Promise<void>;
  onSearchCreatorLog?: (params: { q: string; kind: string; status: string }) => Promise<CreatorLogEntry[]>;
  onProposalAction: (decision: 'yes' | 'no') => void;
  onAdminReset: (scope: 'guest_chat' | 'needs') => Promise<void>;
}

const MODEL_TIER_LABELS: Record<string, string> = {
  'gemini-4-hydrogen': 'gemini-4-hydrogen · High Tier',
  'gemini-helium': 'gemini-helium · High Tier',
  'gemini-3.8-flash': 'gemini-3.8-flash · Balanced',
  'gemini-3.6-flash': 'gemini-3.6-flash · Balanced',
  'gemini-3.5-flash-lite': 'gemini-3.5-flash-lite · Low Tier',
  'gemini-3.1-flash-lite': 'gemini-3.1-flash-lite · Low Tier',
  'llama-3.3-70b-versatile': 'llama-3.3-70b-versatile · Groq 70B',
  'llama-3.1-8b-instant': 'llama-3.1-8b-instant · Groq 8B',
};

function labelForModel(m: string): string {
  return MODEL_TIER_LABELS[m] || m;
}

function formatLogTime(entry: CreatorLogEntry): string {
  const ast = entry.timestampAst ? entry.timestampAst.replace('T', ' ').slice(0, 16) : '';
  const utc = entry.timestamp ? entry.timestamp.replace('T', ' ').slice(0, 16) : '';
  if (ast && utc) return `${ast} AST (${utc.slice(11, 16)} UTC)`;
  return ast || utc || '';
}

export function AdminPanel({
  isLive,
  providerDropdownValue,
  modelDropdownValue,
  activeModelName,
  activeProviderName,
  hasGroqKey,
  geminiModelsList,
  groqModelsList,
  callsToday,
  callsCap,
  emailsToday,
  emailsCap,
  lastSavedAt,
  lastError,
  characterSheet,
  adminLogs,
  creatorLog = [],
  unreadCreatorLogCount = 0,
  pendingProposal,
  onSwitchProvider,
  onRefillBowl,
  onSaveNow,
  onTestEmail,
  onSearchCreatorLog,
  onProposalAction,
  onAdminReset,
}: AdminPanelProps) {
  const [confirmScope, setConfirmScope] = useState<'guest_chat' | 'needs' | null>(null);
  const [switchingModel, setSwitchingModel] = useState(false);
  const [logQuery, setLogQuery] = useState('');
  const [logFilter, setLogFilter] = useState<'all' | 'questions' | 'media' | 'notes' | 'unread' | 'talk'>('all');
  const [searchedLog, setSearchedLog] = useState<CreatorLogEntry[] | null>(null);
  const [searchingLog, setSearchingLog] = useState(false);
  const [showAllLog, setShowAllLog] = useState(false);

  const highTierModel = geminiModelsList.includes('gemini-helium')
    ? 'gemini-helium'
    : geminiModelsList.includes('gemini-3.8-flash')
    ? 'gemini-3.8-flash'
    : geminiModelsList[0];
  const lowTierModel = geminiModelsList.includes('gemini-3.5-flash-lite')
    ? 'gemini-3.5-flash-lite'
    : geminiModelsList[geminiModelsList.length - 1];
  const groqPrimary = groqModelsList[0] || 'llama-3.3-70b-versatile';

  const triggerSwitch = async (payload: { provider?: string; model?: string }) => {
    setSwitchingModel(true);
    try {
      await onSwitchProvider(payload);
    } finally {
      setSwitchingModel(false);
    }
  };

  const runLogSearch = async (nextQ: string, nextFilter: 'all' | 'questions' | 'media' | 'notes' | 'unread' | 'talk') => {
    setLogQuery(nextQ);
    setLogFilter(nextFilter);
    if (!isLive || !onSearchCreatorLog) {
      setSearchedLog(null);
      return;
    }
    setSearchingLog(true);
    try {
      const kind = nextFilter === 'unread' ? 'all' : nextFilter;
      const status = nextFilter === 'unread' ? 'unread' : 'all';
      const rows = await onSearchCreatorLog({ q: nextQ.trim(), kind, status });
      setSearchedLog(rows);
    } finally {
      setSearchingLog(false);
    }
  };

  const visibleLogEntries = (() => {
    const base = searchedLog !== null ? searchedLog : creatorLog;
    const needle = logQuery.trim().toLowerCase();
    const mediaKinds = new Set(['screenshot', 'image_url', 'video', 'audio', 'link']);
    return base.filter((e) => {
      if (!e) return false;
      if (logFilter === 'questions' && e.kind !== 'question') return false;
      if (logFilter === 'media' && !mediaKinds.has(e.kind)) return false;
      if (logFilter === 'notes' && e.kind !== 'note' && e.kind !== 'reminder') return false;
      if (logFilter === 'talk' && e.kind !== 'message' && e.kind !== 'reply') return false;
      if (logFilter === 'unread' && e.status !== 'unread') return false;
      if (needle && searchedLog === null) {
        const hay = [e.text, e.mediaDescription, e.mediaUrl, e.replyText, e.senderName, e.kind, e.timestampAst, e.timestamp]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  })();

  return (
    <div className="space-y-3 text-xs pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#94b3d6]/12">
        <div>
          <div className="font-semibold text-[#eef3f8] text-[13px]">
            Admin Settings · Creator Viresh
          </div>
          <div className="text-[11px] text-[#8ea4bc]">
            {isLive ? 'Live passport verified' : 'Local preview (connect LIVE to sync changes to Render)'}
          </div>
        </div>
        {isLive && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => void onRefillBowl()}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#5fa99c]/50 bg-[#5fa99c]/18 text-[#eef3f8] font-semibold cursor-pointer whitespace-nowrap"
            >
              Refill Bowl
            </button>
            <button
              type="button"
              onClick={() => void onSaveNow()}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#c97f4c]/55 bg-[#c97f4c]/20 text-[#eef3f8] font-semibold cursor-pointer whitespace-nowrap"
            >
              Save Memory
            </button>
            {onTestEmail && (
              <button
                type="button"
                onClick={() => void onTestEmail()}
                className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/30 bg-[#102236] text-[#eef3f8] font-semibold cursor-pointer whitespace-nowrap"
              >
                Send test email
              </button>
            )}
          </div>
        )}
      </div>

      {/* Pending Proposal Quick Approval */}
      {isLive && pendingProposal && (
        <div className="p-2.5 rounded-xl border border-[#c97f4c]/55 bg-[#c97f4c]/12 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
            Pending Island Proposal
          </div>
          <div className="text-xs text-[#eef3f8] font-medium">
            {pendingProposal.question || pendingProposal.name || pendingProposal.tool}
          </div>
          {pendingProposal.status === 'approved' ? (
            <div className="text-[11px] text-[#5fa99c] font-semibold">
              Approved — building on Cappy&apos;s next tick.
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onProposalAction('yes')}
                className="min-h-[36px] px-4 rounded-lg bg-[#5fa99c] text-[#07111d] font-bold cursor-pointer"
              >
                Approve (Yes)
              </button>
              <button
                type="button"
                onClick={() => onProposalAction('no')}
                className="min-h-[36px] px-4 rounded-lg border border-[#94b3d6]/30 bg-[#102236] text-[#eef3f8] font-semibold cursor-pointer"
              >
                Reject (No)
              </button>
            </div>
          )}
        </div>
      )}

      {/* AI Model Switcher — always visible for Admin */}
      <div className="rounded-xl border border-[#c97f4c]/35 bg-[#07121e]/90 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
            AI Model
          </div>
          <div className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-[#102236] border border-[#5fa99c]/45 text-[#d7faf3]">
            Active: {activeProviderName || 'Gemini'} · {activeModelName || modelDropdownValue}
          </div>
        </div>

        {/* One-tap quick switches */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={switchingModel}
            onClick={() => void triggerSwitch({ model: highTierModel })}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              modelDropdownValue === highTierModel
                ? 'bg-[#c97f4c] text-[#07111d] border-[#c97f4c]'
                : 'bg-[#102236] text-[#eef3f8] border-[#c97f4c]/40 hover:border-[#c97f4c]'
            }`}
          >
            Gemini High Tier
          </button>
          <button
            type="button"
            disabled={switchingModel}
            onClick={() => void triggerSwitch({ model: lowTierModel })}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              modelDropdownValue === lowTierModel
                ? 'bg-[#5fa99c] text-[#07111d] border-[#5fa99c]'
                : 'bg-[#102236] text-[#eef3f8] border-[#94b3d6]/30 hover:border-[#5fa99c]'
            }`}
          >
            Gemini Low Tier
          </button>
          <button
            type="button"
            disabled={switchingModel || hasGroqKey === false}
            onClick={() => void triggerSwitch({ model: groqPrimary })}
            title={hasGroqKey === false ? 'Add GROQ_API_KEY in Render to enable Groq' : `Switch to ${groqPrimary}`}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
              modelDropdownValue === groqPrimary
                ? 'bg-[#5fa99c] text-[#07111d] border-[#5fa99c]'
                : 'bg-[#102236] text-[#eef3f8] border-[#94b3d6]/30 hover:border-[#5fa99c]'
            }`}
          >
            Groq 70B
          </button>
          <button
            type="button"
            disabled={switchingModel}
            onClick={() => void triggerSwitch({ provider: 'auto' })}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              modelDropdownValue === 'auto' && providerDropdownValue === 'auto'
                ? 'bg-[#94b3d6]/30 text-[#eef3f8] border-[#94b3d6]/60'
                : 'bg-[#102236] text-[#b7c7d8] border-[#94b3d6]/25 hover:text-[#eef3f8]'
            }`}
          >
            Auto Rotate
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div className="space-y-1">
            <label htmlFor="admin-model-select" className="block text-[11px] text-[#b7c7d8] font-medium">
              AI Model
            </label>
            <select
              id="admin-model-select"
              disabled={switchingModel}
              value={modelDropdownValue}
              onChange={(e) => void triggerSwitch({ model: e.target.value })}
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#c97f4c]/40 bg-[#0b1827] text-[#eef3f8] font-mono text-xs cursor-pointer"
            >
              <option value="auto">Auto (rotate Gemini → Groq)</option>
              <optgroup label="Gemini — High Tier & Balanced">
                {geminiModelsList
                  .filter((m) => !m.includes('lite'))
                  .map((m) => (
                    <option key={m} value={m}>
                      {labelForModel(m)}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Gemini — Low Tier (Lite)">
                {geminiModelsList
                  .filter((m) => m.includes('lite'))
                  .map((m) => (
                    <option key={m} value={m}>
                      {labelForModel(m)}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Groq / Fast Fallback">
                {groqModelsList.map((m) => (
                  <option key={m} value={m}>
                    {labelForModel(m)}{hasGroqKey === false ? ' (no key)' : ''}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="admin-provider-select" className="block text-[11px] text-[#b7c7d8] font-medium">
              Provider Mode
            </label>
            <select
              id="admin-provider-select"
              disabled={switchingModel}
              value={providerDropdownValue}
              onChange={(e) => void triggerSwitch({ provider: e.target.value })}
              className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#94b3d6]/30 bg-[#0b1827] text-[#eef3f8] font-mono text-xs cursor-pointer"
            >
              <option value="auto">Auto (Gemini → Groq)</option>
              <option value="gemini">Force Gemini</option>
              <option value="groq">Force Groq</option>
            </select>
          </div>
        </div>

        <div className="text-[11px] font-mono text-[#9fb5cb] flex flex-wrap gap-x-3 gap-y-0.5 pt-1 border-t border-[#94b3d6]/12">
          <span>
            {isLive ? `Calls today: ${callsToday ?? 0}${callsCap ? `/${callsCap}` : ' (no cap)'}` : 'Preview mode — connect LIVE to switch Render backend'}
          </span>
          {isLive && <span>Emails: {emailsToday ?? 0}/{emailsCap ?? 3}</span>}
          {isLive && lastSavedAt && <span>Saved: {lastSavedAt.slice(11, 16)} AST</span>}
        </div>
      </div>

      {/* Persistent Searchable Creator Log (survives restarts, timezones, and API rotations) */}
      <div className="rounded-xl border border-[#5fa99c]/35 bg-[#07121e]/85 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#7ee0d1]">
              Creator Log
            </span>
            {unreadCreatorLogCount > 0 && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#c97f4c]/25 border border-[#c97f4c]/55 text-[#fff3e2]">
                {unreadCreatorLogCount} unread
              </span>
            )}
          </div>
          <span className="text-[10px] text-[#8ea4bc]">
            Checked on wake-up · Vision→Text persisted
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLogSearch(logQuery, logFilter);
          }}
          className="flex items-stretch gap-1.5"
        >
          <input
            type="search"
            value={logQuery}
            onChange={(e) => {
              const v = e.target.value;
              setLogQuery(v);
              if (!v.trim() && searchedLog !== null) setSearchedLog(null);
            }}
            placeholder="Search notes, screenshots, transcripts, replies..."
            className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#0b1827] text-[#eef3f8] text-xs"
          />
          <button
            type="submit"
            disabled={searchingLog}
            className="min-h-[34px] px-3 rounded-lg border border-[#5fa99c]/50 bg-[#5fa99c]/20 text-[#e2faf5] text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
          >
            {searchingLog ? '...' : 'Search'}
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['questions', 'Questions'],
              ['media', 'Media'],
              ['notes', 'Notes'],
              ['unread', 'Unread'],
              ['talk', 'Talk'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => void runLogSearch(logQuery, id)}
              className={`min-h-[28px] px-2.5 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                logFilter === id
                  ? 'bg-[#c97f4c]/25 border-[#c97f4c]/60 text-[#fff3e2]'
                  : 'bg-[#102236] border-[#94b3d6]/20 text-[#9fb5cb] hover:text-[#eef3f8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {visibleLogEntries.length === 0 ? (
          <div className="text-[11px] text-[#8ea4bc] italic py-1">
            {isLive
              ? 'No matching Creator Log entries yet.'
              : 'Connect LIVE to search Cappy’s persistent Creator Log.'}
          </div>
        ) : (
          <>
          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
            {(showAllLog ? visibleLogEntries : visibleLogEntries.slice(0, 50)).map((entry) => (
              <div
                key={entry.id}
                className={`rounded-lg border p-2 space-y-1 text-[11px] ${
                  entry.status === 'unread'
                    ? 'border-[#c97f4c]/45 bg-[#122030]'
                    : 'border-[#94b3d6]/16 bg-[#0b1827]/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-mono text-[#8ea4bc]">
                  <span className="truncate">
                    <span className="text-[#d7e3f0] font-semibold">{entry.senderName || entry.sender}</span>
                    {' · '}
                    <span className="uppercase text-[#7ee0d1]">{entry.kind}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span>{formatLogTime(entry)}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded uppercase ${
                        entry.status === 'unread'
                          ? 'bg-[#c97f4c]/25 text-[#ffd9a8]'
                          : 'bg-[#5fa99c]/20 text-[#9ae6d8]'
                      }`}
                    >
                      {entry.status}
                    </span>
                  </span>
                </div>
                {entry.text && <div className="text-[#eef3f8] break-words">{entry.text}</div>}
                {entry.mediaDescription && (
                  <div className="rounded border border-[#5fa99c]/25 bg-[#07121e]/85 px-2 py-1 text-[10.5px] text-[#cfeae5] break-words">
                    <span className="font-mono text-[9.5px] text-[#7ee0d1] uppercase mr-1">
                      Saved description{entry.mediaMeta?.visionModel ? ` (${entry.mediaMeta.visionModel})` : ''}:
                    </span>
                    {entry.mediaDescription}
                  </div>
                )}
                {entry.replyText && (
                  <div className="text-[10.5px] text-[#b7c7d8] break-words">
                    <span className="font-mono text-[#c97f4c] mr-1">Cappy reply:</span>
                    {entry.replyText}
                  </div>
                )}
              </div>
            ))}
          </div>
          {visibleLogEntries.length > 50 && (
            <button
              type="button"
              onClick={() => setShowAllLog((v) => !v)}
              className="w-full min-h-[30px] rounded-md border border-[#94b3d6]/20 bg-[#102236] text-[10.5px] font-semibold text-[#b7c7d8] hover:text-[#eef3f8] cursor-pointer"
            >
              {showAllLog ? `Show latest 50 of ${visibleLogEntries.length}` : `Show all ${visibleLogEntries.length} entries`}
            </button>
          )}
          </>
        )}
      </div>

      {/* Character Sheet (Admin-only view) */}
      <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
          Character Sheet ({characterSheet.length} lines)
        </div>
        {characterSheet.length === 0 ? (
          <div className="text-[#8ea4bc] italic">Sheet visible when connected to live backend.</div>
        ) : (
          <ul className="space-y-1 text-[11px] text-[#d7e3f0] list-disc pl-4">
            {characterSheet.map((line, i) => (
              <li key={i} className="break-words">
                {line}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Logs */}
      <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
          Logs
        </div>
        {lastError && (
          <div className="text-[11px] font-mono text-[#f3c4c4] break-words">
            Last error: {lastError}
          </div>
        )}
        {adminLogs.length === 0 ? (
          <div className="text-[#8ea4bc] italic">No recent admin events yet.</div>
        ) : (
          <div className="max-h-28 overflow-y-auto space-y-0.5 font-mono text-[10.5px] text-[#9fb5cb]">
            {adminLogs.map((l, idx) => (
              <div key={idx} className="break-words">
                {l}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Safe Maintenance / Reset Tools */}
      {isLive && (
        <div className="rounded-xl border border-[#c46a6a]/30 bg-[#220f14]/45 p-2.5 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#f3c4c4]">
            Admin Reset Controls
          </div>
          {confirmScope ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-[#f3c4c4]">
                Confirm {confirmScope === 'needs' ? 'reset needs to rested' : 'clear all guest messages & notes'}?
              </span>
              <button
                type="button"
                onClick={() => {
                  const target = confirmScope;
                  setConfirmScope(null);
                  void onAdminReset(target);
                }}
                className="min-h-[34px] px-3 rounded-lg bg-[#c46a6a] text-[#09131d] font-bold cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmScope(null)}
                className="min-h-[34px] px-3 rounded-lg border border-[#94b3d6]/30 text-[#eef3f8] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setConfirmScope('guest_chat')}
                className="min-h-[34px] px-3 rounded-lg border border-[#c46a6a]/45 bg-[#102236] text-[#f3c4c4] font-semibold cursor-pointer"
              >
                Clear Guest Chat &amp; Notes
              </button>
              <button
                type="button"
                onClick={() => setConfirmScope('needs')}
                className="min-h-[34px] px-3 rounded-lg border border-[#c46a6a]/45 bg-[#102236] text-[#f3c4c4] font-semibold cursor-pointer"
              >
                Reset Needs Baseline
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
