import { useState } from 'react';
import type { PendingBigProposal } from './LearningAndTalkPanels';

interface AdminPanelProps {
  isLive: boolean;
  providerDropdownValue: string;
  modelDropdownValue: string;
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
  pendingProposal: PendingBigProposal | null;
  onSwitchProvider: (payload: { provider?: string; model?: string }) => Promise<void>;
  onRefillBowl: () => Promise<void>;
  onSaveNow: () => Promise<void>;
  onTestEmail?: () => Promise<void>;
  onProposalAction: (decision: 'yes' | 'no') => void;
  onAdminReset: (scope: 'guest_chat' | 'needs') => Promise<void>;
}

export function AdminPanel({
  isLive,
  providerDropdownValue,
  modelDropdownValue,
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
  pendingProposal,
  onSwitchProvider,
  onRefillBowl,
  onSaveNow,
  onTestEmail,
  onProposalAction,
  onAdminReset,
}: AdminPanelProps) {
  const [confirmScope, setConfirmScope] = useState<'guest_chat' | 'needs' | null>(null);

  return (
    <div className="space-y-3 text-xs pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#94b3d6]/12">
        <div>
          <div className="font-semibold text-[#eef3f8] text-[13px]">
            👑 Admin Controls · Creator Viresh
          </div>
          <div className="text-[11px] text-[#8ea4bc]">
            {isLive ? 'Live passport verified' : 'Local preview (connect LIVE for Render controls)'}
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

      {/* Provider & Model Settings */}
      {isLive && (
        <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
            AI Provider &amp; Model Settings
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="admin-provider-select" className="text-[#8ea4bc]">
              Provider
            </label>
            <select
              id="admin-provider-select"
              value={providerDropdownValue}
              onChange={(e) => void onSwitchProvider({ provider: e.target.value })}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] font-mono text-xs cursor-pointer"
            >
              <option value="auto">Auto (Gemini → Groq)</option>
              <option value="gemini">Force Gemini</option>
              <option value="groq">Force Groq</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="admin-model-select" className="text-[#8ea4bc]">
              Model selector
            </label>
            <select
              id="admin-model-select"
              value={modelDropdownValue}
              onChange={(e) => void onSwitchProvider({ model: e.target.value })}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] font-mono text-xs cursor-pointer"
            >
              <option value="auto">Auto (rotate)</option>
              <optgroup label="Gemini">
                {geminiModelsList.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Groq">
                {groqModelsList.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="text-[11px] font-mono text-[#9fb5cb] flex flex-wrap gap-x-3 gap-y-0.5 pt-1 border-t border-[#94b3d6]/10">
            <span>Calls today: {callsToday ?? 0}{callsCap ? `/${callsCap}` : ' (no cap)'}</span>
            <span>Emails: {emailsToday ?? 0}/{emailsCap ?? 3}</span>
            {lastSavedAt && <span>Saved: {lastSavedAt.slice(11, 16)} AST</span>}
          </div>
        </div>
      )}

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
