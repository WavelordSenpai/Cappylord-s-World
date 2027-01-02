import { useState } from 'react';
import type { PendingBigProposal } from './LearningAndTalkPanels';

declare const __BUILD_TIME__: string | undefined;
const RESCUE_BUILD_STAMP = `rescue-v1 - ${typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '2027-01-02 15:30 UTC'}`;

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

export interface BehaviorChoiceEntry {
  id?: string;
  choiceId?: string;
  choiceLabel?: string;
  optionId?: string;
  isModerated?: boolean;
  date: string;
  time?: string;
  place?: string;
  choiceMade: string;
  gotHomeTime: string;
  energyNextMorning: number;
  coinsBefore?: number;
  coinsSpent: number;
  coinsSaved: number;
  coinsAfter?: number;
  artMadeToday: string;
  afterCityTrip: boolean;
  friendsInvolved: string;
  moderateScore: number;
  consequence?: string;
  t: string;
}

export interface ModerationTrendSummary {
  totalChoices: number;
  avgModerationPct: number;
  trendDirection: 'improving' | 'slipping' | 'steady' | 'gathering';
  trendDeltaPct: number;
  totalCoinsSpent: number;
  totalCoinsSaved: number;
  moderatedCount: number;
  unmoderatedCount: number;
  missedTrainCount: number;
  tiredCount: number;
}

export interface NpcDiscoverySummary {
  buskingDiscovery: 'never_learned' | 'learned_from_busker' | 'learned_on_own';
  buskingDiscoveryLabel: string;
  buskingPerformedCount: number;
  talkedTo: Array<{
    id: string;
    name: string;
    role: string;
    talkCount: number;
    learnedLesson: string | null;
    lastTalkedAt: string | null;
  }>;
  ignoredNpcs: Array<{
    id: string;
    name: string;
    role: string;
    location: string;
  }>;
  learnedLessons: Array<{
    key: string;
    npcName: string;
    lesson: string;
    learnedAt: string;
    source: string;
  }>;
  recentEvents: Array<{
    id: string;
    npcName: string;
    role: string;
    location: string;
    message: string;
    reply: string;
    learnedLesson: string | null;
    t: string;
  }>;
}

export interface ArtPieceEntry {
  id: string;
  title: string;
  medium: string;
  surface?: string;
  tools: string[];
  inspiredBy: string;
  placeId: string;
  mood: string;
  placement: 'museum' | 'doorstep';
  t: string;
}

interface AdminPanelProps {
  isLive: boolean;
  providerDropdownValue: string;
  modelDropdownValue: string;
  activeModelName?: string;
  activeProviderName?: string;
  hasGeminiKey?: boolean;
  hasGroqKey?: boolean;
  hasOpenRouterKey?: boolean;
  hasCerebrasKey?: boolean;
  hasMistralKey?: boolean;
  hasGrokKey?: boolean;
  keyNamesPresent?: string[];
  openRouterCooldownUntilMs?: number;
  openRouterCooldownReason?: string | null;
  mistralPayOnly?: boolean;
  mistralWorkingFreeModel?: string | null;
  mistralDisabledReason?: string | null;
  lastProvider?: string | null;
  lastModel?: string | null;
  lastFallbackReason?: string | null;
  lastAttempts?: Array<{ provider: string; model: string; keyName?: string; ok: boolean; status: number; ms?: number; error?: string }>;
  geminiModelsList: string[];
  groqModelsList: string[];
  openRouterModelsList?: string[];
  cerebrasModelsList?: string[];
  mistralModelsList?: string[];
  providerConnections?: { cerebras?: boolean; mistral?: boolean };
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
  behaviorChoicesLog?: BehaviorChoiceEntry[];
  moderationTrend?: ModerationTrendSummary | null;
  coins?: number;
  currentPlace?: string;
  hunger?: number;
  energy?: number;
  inTransit?: boolean;
  jetLagged?: boolean;
  artPieces?: ArtPieceEntry[];
  npcDiscovery?: NpcDiscoverySummary | null;
  pendingProposal: PendingBigProposal | null;
  onSwitchProvider: (payload: { provider?: string; model?: string }) => Promise<void>;
  onToggleProviderConnection?: (provider: 'cerebras' | 'mistral', connected: boolean) => Promise<void>;
  onTestMistralFree?: () => Promise<void>;
  onRefillBowl: () => Promise<void>;
  onSaveNow: () => Promise<void>;
  onTestEmail?: () => Promise<void>;
  onSearchCreatorLog?: (params: { q: string; kind: string; status: string }) => Promise<CreatorLogEntry[]>;
  onProposalAction: (decision: 'yes' | 'no') => void;
  onAdminReset: (scope: 'guest_chat' | 'needs') => Promise<void>;
  onRescueCarryHome?: () => Promise<void>;
  onRescueGiveCoins?: (amount: number, reason: string) => Promise<void>;
  onRescueFeed?: () => Promise<void>;
  onRescueWarmRest?: () => Promise<void>;
  lastBackup?: CleanSlateBackupResult | null;
  onCreateCleanSlateBackup?: () => Promise<CleanSlateBackupResult | null>;
  onRestoreCleanSlateBackup?: (backupPath: string) => Promise<{ ok: boolean; error?: string | null } | null>;
}

export interface CleanSlateBackupResult {
  ok: boolean;
  repo?: string | null;
  branch?: string | null;
  path?: string;
  githubUrl?: string;
  date?: string;
  commitSha?: string | null;
  error?: string | null;
  counts?: {
    discoveriesTotal: number;
    discoveriesKeep: number;
    discoveriesArchive: number;
    insightsArchived: number;
    worldMemoriesCount: number;
    summaryLines: number;
    addedSheetLinesCount: number;
    characterSheetLinesCount: number;
    recentSaysCount: number;
    last5LearningsCount: number;
    totalBackupLines?: number;
  };
}

const MODEL_TIER_LABELS: Record<string, string> = {
  'gemini-4-hydrogen': 'gemini-4-hydrogen · High Tier',
  'gemini-helium': 'gemini-helium · High Tier',
  'gemini-3.8-flash': 'gemini-3.8-flash · Balanced',
  'gemini-3.6-flash': 'gemini-3.6-flash · Balanced',
  'gemini-3.5-flash-lite': 'gemini-3.5-flash-lite · Low Tier',
  'gemini-3.1-flash-lite': 'gemini-3.1-flash-lite · Low Tier',
  'llama-3.3-70b-versatile': 'llama-3.3-70b-versatile · Groq (manual only)',
  'llama-3.1-8b-instant': 'llama-3.1-8b-instant · Groq (manual only)',
  'openai/gpt-oss-120b': 'openai/gpt-oss-120b · Groq GPT-OSS (default)',
  'openrouter/free': 'openrouter/free · OpenRouter Free Router ($0)',
  'google/gemma-4-31b-it:free': 'google/gemma-4-31b-it:free · OpenRouter Free ($0)',
  'z-ai/glm-5.3:free': 'z-ai/glm-5.3:free · OpenRouter Free ($0)',
  'nvidia/nemotron-3.5-lightning:free': 'nvidia/nemotron-3.5-lightning:free · OpenRouter Free ($0)',
  'llama-3.3-70b': 'llama-3.3-70b · Cerebras (disconnected · setup kept)',
  'mistral-small-3.1-24b-instruct-2503': 'mistral-small-3.1-24b-instruct-2503 · Mistral Free Check 1',
  'mistral-tiny': 'mistral-tiny · Mistral Free Check 2',
  'mistral-small': 'mistral-small · Mistral Free Check 3',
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
  hasGeminiKey,
  hasGroqKey,
  hasOpenRouterKey,
  hasCerebrasKey,
  hasMistralKey,
  hasGrokKey,
  keyNamesPresent = [],
  openRouterCooldownUntilMs = 0,
  openRouterCooldownReason = null,
  mistralPayOnly = false,
  mistralWorkingFreeModel = null,
  mistralDisabledReason = null,
  lastProvider = null,
  lastModel = null,
  lastFallbackReason = null,
  lastAttempts = [],
  geminiModelsList,
  groqModelsList,
  openRouterModelsList = [
    'openrouter/free',
    'google/gemma-4-31b-it:free',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  cerebrasModelsList = ['llama-3.3-70b'],
  mistralModelsList = [
    'mistral-small-3.1-24b-instruct-2503',
    'mistral-tiny',
    'mistral-small',
  ],
  providerConnections = { cerebras: false, mistral: true },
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
  behaviorChoicesLog = [],
  moderationTrend = null,
  coins = 50,
  currentPlace = 'pond',
  hunger = 0.8,
  energy = 0.8,
  inTransit = false,
  jetLagged = false,
  artPieces = [],
  npcDiscovery = null,
  pendingProposal,
  onSwitchProvider,
  onToggleProviderConnection,
  onTestMistralFree,
  onRefillBowl,
  onSaveNow,
  onTestEmail,
  onSearchCreatorLog,
  onProposalAction,
  onAdminReset,
  onRescueCarryHome,
  onRescueGiveCoins,
  onRescueFeed,
  onRescueWarmRest,
  lastBackup = null,
  onCreateCleanSlateBackup,
  onRestoreCleanSlateBackup,
}: AdminPanelProps) {
  const [confirmScope, setConfirmScope] = useState<'guest_chat' | 'needs' | null>(null);
  const [switchingModel, setSwitchingModel] = useState(false);
  const [coinReason, setCoinReason] = useState('');
  const [rescueBusy, setRescueBusy] = useState<string | null>(null);
  const [rescueMsg, setRescueMsg] = useState<string | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [confirmRestorePath, setConfirmRestorePath] = useState<string | null>(null);
  const [backupStatusMsg, setBackupStatusMsg] = useState<string | null>(null);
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
  const groqPrimary = groqModelsList[0] || 'openai/gpt-oss-120b';
  const cerebrasPrimary = cerebrasModelsList[0] || 'llama-3.3-70b';
  const mistralPrimary = mistralWorkingFreeModel || mistralModelsList[0] || 'mistral-small-3.1-24b-instruct-2503';
  const cerebrasConnected = Boolean(providerConnections?.cerebras);
  const mistralConnected = Boolean(providerConnections?.mistral ?? true) && !mistralPayOnly;
  const openRouterCooldownSecs = Math.max(0, Math.ceil((Number(openRouterCooldownUntilMs || 0) - Date.now()) / 1000));
  const activeAutoLabel = [
    'OpenRouter',
    'Gemini Low',
    'Gemini High',
    'Groq',
    ...(mistralConnected ? ['Mistral (free)'] : []),
  ].join(' → ');

  const triggerSwitch = async (payload: { provider?: string; model?: string }) => {
    setSwitchingModel(true);
    try {
      await onSwitchProvider(payload);
    } finally {
      setSwitchingModel(false);
    }
  };

  const triggerToggleConnection = async (provider: 'cerebras' | 'mistral', connected: boolean) => {
    if (!onToggleProviderConnection) return;
    setSwitchingModel(true);
    try {
      await onToggleProviderConnection(provider, connected);
    } finally {
      setSwitchingModel(false);
    }
  };

  const triggerTestMistral = async () => {
    if (!onTestMistralFree) return;
    setSwitchingModel(true);
    try {
      await onTestMistralFree();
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
          <div className="font-semibold text-[#eef3f8] text-[13px] flex flex-wrap items-center gap-2">
            <span>Admin Settings · Creator Viresh</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
              rescue-v1
            </span>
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

      {/* ADMIN RESCUE — Always visible at top of Admin Panel */}
      <div className="rounded-xl border border-emerald-400/45 bg-emerald-950/30 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-300">
            Admin Rescue · Instant Care
          </div>
          <div className="font-mono text-[10.5px] text-emerald-100/90">
            Place: {currentPlace} · Coins: {coins} · Hunger: {Math.round(hunger * 100)}% · Energy: {Math.round(energy * 100)}%
            {inTransit ? ' · In transit' : ''}
            {jetLagged ? ' · Tired/JetLag' : ''}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={!isLive || rescueBusy !== null || !onRescueCarryHome}
            onClick={async () => {
              if (!onRescueCarryHome) return;
              setRescueBusy('carry');
              setRescueMsg(null);
              try {
                await onRescueCarryHome();
                setRescueMsg('Carried Cappy & friends safely home.');
              } finally {
                setRescueBusy(null);
              }
            }}
            className="min-h-[34px] px-3 rounded-lg bg-emerald-400 text-[#07111d] font-bold cursor-pointer whitespace-nowrap disabled:opacity-45"
          >
            {rescueBusy === 'carry' ? 'Carrying Home...' : 'Carry Cappy Home'}
          </button>
          <button
            type="button"
            disabled={!isLive || rescueBusy !== null || !onRescueFeed}
            onClick={async () => {
              if (!onRescueFeed) return;
              setRescueBusy('feed');
              setRescueMsg(null);
              try {
                await onRescueFeed();
                setRescueMsg('Fed Cappy (full hunger + energy boost).');
              } finally {
                setRescueBusy(null);
              }
            }}
            className="min-h-[34px] px-3 rounded-lg border border-amber-400/55 bg-amber-500/20 text-[#eef3f8] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-45"
          >
            {rescueBusy === 'feed' ? 'Feeding...' : 'Feed Cappy'}
          </button>
          <button
            type="button"
            disabled={!isLive || rescueBusy !== null || !onRescueWarmRest}
            onClick={async () => {
              if (!onRescueWarmRest) return;
              setRescueBusy('warm');
              setRescueMsg(null);
              try {
                await onRescueWarmRest();
                setRescueMsg('Warmed & rested Cappy (cold/tired cleared).');
              } finally {
                setRescueBusy(null);
              }
            }}
            className="min-h-[34px] px-3 rounded-lg border border-sky-400/55 bg-sky-500/20 text-[#eef3f8] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-45"
          >
            {rescueBusy === 'warm' ? 'Warming...' : 'Warm Up / Rest'}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-semibold text-[#d7e3f0]">Give Coins:</span>
          {[10, 20, 50].map((amt) => (
            <button
              key={amt}
              type="button"
              disabled={!isLive || rescueBusy !== null || !onRescueGiveCoins}
              onClick={async () => {
                if (!onRescueGiveCoins) return;
                setRescueBusy(`coins_${amt}`);
                setRescueMsg(null);
                try {
                  await onRescueGiveCoins(amt, coinReason.trim() || 'rescue allowance');
                  setRescueMsg(`Gave +${amt} coins.`);
                } finally {
                  setRescueBusy(null);
                }
              }}
              className="min-h-[30px] px-2.5 rounded-lg border border-[#c97f4c]/55 bg-[#c97f4c]/20 text-[#eef3f8] font-mono font-semibold cursor-pointer disabled:opacity-45"
            >
              +{amt}
            </button>
          ))}
          <input
            type="text"
            value={coinReason}
            onChange={(e) => setCoinReason(e.target.value)}
            placeholder="Reason (optional, e.g. boat ticket rescue)"
            maxLength={100}
            className="flex-1 min-w-[160px] min-h-[30px] px-2 rounded-lg border border-[#94b3d6]/25 bg-[#07111d] text-[11px] text-[#eef3f8]"
          />
        </div>
        {rescueMsg && (
          <div className="text-[11px] font-medium text-emerald-200">{rescueMsg}</div>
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
            Answered: {activeProviderName || 'Fallback'} · {activeModelName || modelDropdownValue}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono text-[#9fb5cb]">
          <span>Requested: {modelDropdownValue !== 'auto' ? modelDropdownValue : providerDropdownValue}</span>
          <span>Last reply: {lastProvider || 'none'}{lastModel ? ` / ${lastModel}` : ''}</span>
          <span>
            Keys:{' '}
            {hasGeminiKey === undefined &&
            hasGroqKey === undefined &&
            hasOpenRouterKey === undefined &&
            hasCerebrasKey === undefined &&
            hasMistralKey === undefined &&
            keyNamesPresent.length === 0
              ? lastProvider === 'gemini'
                ? 'GEMINI present (answering)'
                : lastProvider === 'groq'
                ? 'GROQ present (answering)'
                : lastProvider === 'openrouter'
                ? 'OPENROUTER present (answering)'
                : lastProvider === 'cerebras'
                ? 'CEREBRAS present (answering)'
                : lastProvider === 'mistral'
                ? 'MISTRAL present (answering)'
                : 'checking server env (redeploy backend if missing)'
              : [
                  `OPENROUTER ${hasOpenRouterKey || keyNamesPresent.includes('OPENROUTER_API_KEY') ? 'present' : 'missing'}`,
                  `GEMINI ${hasGeminiKey || keyNamesPresent.includes('GEMINI_API_KEY') ? 'present' : 'missing'}`,
                  `GROQ ${hasGroqKey || keyNamesPresent.includes('GROQ_API_KEY') ? 'present' : 'missing'}`,
                  `MISTRAL ${hasMistralKey || keyNamesPresent.includes('MISTRAL_API_KEY') ? 'present' : 'missing'} - ${mistralPayOnly ? 'Pay-only (disconnected)' : mistralConnected ? 'Connected' : 'Disconnected'}`,
                  `CEREBRAS ${hasCerebrasKey || keyNamesPresent.includes('CEREBRAS_API_KEY') ? 'present' : 'missing'} - ${cerebrasConnected ? 'Connected' : 'Disconnected'}`,
                  ...(hasGrokKey ? ['GROK present'] : []),
                ].join(' · ')}
          </span>
        </div>
        {(() => {
          const requestedExact = modelDropdownValue !== 'auto' ? modelDropdownValue : providerDropdownValue;
          const isForcedExact =
            requestedExact !== 'auto' &&
            requestedExact !== 'gemini' &&
            requestedExact !== 'groq' &&
            requestedExact !== 'openrouter' &&
            requestedExact !== 'cerebras' &&
            requestedExact !== 'mistral';
          if (!isForcedExact) return null;
          if (lastProvider === 'fallback' || lastModel === 'fallback') {
            return (
              <div className="rounded-md border border-[#f59e0b]/45 bg-[#3b2507]/70 px-2.5 py-1.5 text-[10.5px] font-mono text-[#fde68a] break-words">
                {requestedExact} FAILED — fallback used: {lastFallbackReason || lastError || 'no error recorded'}
              </div>
            );
          }
          if (lastModel && lastModel !== requestedExact) {
            return (
              <div className="rounded-md border border-[#94b3d6]/30 bg-[#0b1827] px-2.5 py-1.5 text-[10.5px] font-mono text-[#cbd7e3] break-words">
                Requested {requestedExact} — waiting for next tick (previous reply was {lastModel}).
              </div>
            );
          }
          return null;
        })()}

        {/* BIG Auto Rotate button at TOP of Model section */}
        <button
          type="button"
          disabled={switchingModel}
          onClick={() => void triggerSwitch({ provider: 'auto' })}
          title={`Active Seek Auto Rotate: ${activeAutoLabel}. Max 2 loops, never repeats same provider consecutively, OpenAI removed.`}
          className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer flex flex-wrap items-center justify-between gap-2 disabled:opacity-50 ${
            modelDropdownValue === 'auto' && providerDropdownValue === 'auto'
              ? 'bg-[#5fa99c] text-[#07111d] border-[#7ee0d1]'
              : 'bg-[#102236] text-[#eef3f8] border-[#5fa99c]/55 hover:border-[#7ee0d1]'
          }`}
        >
          <span>
            Auto Rotate · {activeAutoLabel}
          </span>
          <span
            className={`font-mono text-[10px] px-2 py-0.5 rounded ${
              modelDropdownValue === 'auto' && providerDropdownValue === 'auto'
                ? 'bg-[#07111d]/20 text-[#07111d]'
                : 'bg-[#07121e] text-[#9fb5cb]'
            }`}
          >
            {modelDropdownValue === 'auto' && providerDropdownValue === 'auto'
              ? openRouterCooldownSecs > 0
                ? `ACTIVE · OpenRouter cooldown (${openRouterCooldownSecs}s)`
                : mistralPayOnly
                ? 'ACTIVE · Mistral pay-only · Cerebras off'
                : 'ACTIVE · Active Seek (2 loops max)'
              : 'Tap to enable'}
          </span>
        </button>

        {openRouterCooldownSecs > 0 && (
          <div className="rounded-md border border-[#f59e0b]/40 bg-[#2b1d07]/60 px-2.5 py-1 text-[10.5px] font-mono text-[#fde68a]">
            {openRouterCooldownReason || `OpenRouter cooling down for ${openRouterCooldownSecs}s — using Gemini as primary, retries automatically after cooldown.`}
          </div>
        )}

        {/* Individual provider / tier overrides */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={switchingModel || hasOpenRouterKey === false}
            onClick={() => void triggerSwitch({ provider: 'openrouter' })}
            title={
              hasOpenRouterKey === false
                ? 'Add OPENROUTER_API_KEY on Render to enable OpenRouter Free models'
                : `Rotate OpenRouter Free (${openRouterModelsList.join(' -> ')})`
            }
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
              providerDropdownValue === 'openrouter' || openRouterModelsList.includes(modelDropdownValue)
                ? 'bg-[#5fa99c] text-[#07111d] border-[#5fa99c]'
                : 'bg-[#102236] text-[#eef3f8] border-[#94b3d6]/30 hover:border-[#5fa99c]'
            }`}
          >
            OpenRouter (Primary)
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
            disabled={switchingModel || hasGroqKey === false}
            onClick={() => void triggerSwitch({ model: groqPrimary })}
            title={hasGroqKey === false ? 'Add GROQ_API_KEY on Render to enable Groq GPT-OSS' : `Switch to ${groqPrimary} (hard-trimmed <=5 diary)`}
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
              modelDropdownValue === groqPrimary || (providerDropdownValue === 'groq' && modelDropdownValue === 'auto')
                ? 'bg-[#5fa99c] text-[#07111d] border-[#5fa99c]'
                : 'bg-[#102236] text-[#eef3f8] border-[#94b3d6]/30 hover:border-[#5fa99c]'
            }`}
          >
            Groq GPT-OSS
          </button>
          <button
            type="button"
            disabled={switchingModel || !mistralConnected || hasMistralKey === false}
            onClick={() => void triggerSwitch({ model: mistralPrimary })}
            title={
              mistralPayOnly
                ? 'Mistral is pay-only, no free model'
                : !mistralConnected
                ? 'Mistral - Disconnected - Setup kept (click Reconnect below to use)'
                : hasMistralKey === false
                ? 'Add MISTRAL_API_KEY on Render to enable Mistral'
                : `LAST RESORT ONLY (free model): ${mistralPrimary}`
            }
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
              !mistralConnected
                ? 'bg-[#151e29] text-[#7b8da1] border-[#64748b]/30 opacity-60 cursor-not-allowed'
                : modelDropdownValue === mistralPrimary || providerDropdownValue === 'mistral'
                ? 'bg-[#f59e0b] text-[#07111d] border-[#fde68a] cursor-pointer'
                : 'bg-[#102236] text-[#fde68a] border-[#f59e0b]/40 hover:border-[#f59e0b] cursor-pointer disabled:opacity-45'
            }`}
          >
            {mistralPayOnly
              ? 'Mistral · Pay-only'
              : mistralConnected
              ? 'Mistral (free last resort)'
              : 'Mistral · Disconnected'}
          </button>
          <button
            type="button"
            disabled={switchingModel || !cerebrasConnected || hasCerebrasKey === false}
            onClick={() => void triggerSwitch({ model: cerebrasPrimary })}
            title={
              !cerebrasConnected
                ? 'Cerebras - Disconnected - Setup kept (click Reconnect below to use)'
                : hasCerebrasKey === false
                ? 'Add CEREBRAS_API_KEY on Render to enable Cerebras'
                : `Manual only (credits): ${cerebrasPrimary}`
            }
            className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap ${
              !cerebrasConnected
                ? 'bg-[#151e29] text-[#7b8da1] border-[#64748b]/30 opacity-60 cursor-not-allowed'
                : modelDropdownValue === cerebrasPrimary || providerDropdownValue === 'cerebras'
                ? 'bg-[#f59e0b] text-[#07111d] border-[#fde68a] cursor-pointer'
                : 'bg-[#102236] text-[#fde68a] border-[#f59e0b]/40 hover:border-[#f59e0b] cursor-pointer disabled:opacity-45'
            }`}
          >
            {cerebrasConnected ? 'Cerebras (manual)' : 'Cerebras · Disconnected'}
          </button>
        </div>

        {/* Credit / Free-check provider cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div
            className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
              cerebrasConnected
                ? 'border-[#f59e0b]/45 bg-[#2a1d08]/60 text-[#fde68a]'
                : 'border-[#64748b]/30 bg-[#0d1622]/75 text-[#8797a9] opacity-80'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold truncate">
                {cerebrasConnected
                  ? 'Cerebras - Connected (Manual)'
                  : 'Cerebras - Disconnected - Setup kept'}
              </div>
              <div className="text-[10px] font-mono truncate opacity-80">
                {cerebrasPrimary} · Key {hasCerebrasKey || keyNamesPresent.includes('CEREBRAS_API_KEY') ? 'saved' : 'missing'}
              </div>
            </div>
            <button
              type="button"
              disabled={switchingModel}
              onClick={() => void triggerToggleConnection('cerebras', !cerebrasConnected)}
              className={`min-h-[28px] px-2.5 rounded-md text-[10.5px] font-bold border cursor-pointer shrink-0 disabled:opacity-45 ${
                cerebrasConnected
                  ? 'bg-[#102236] text-[#fde68a] border-[#f59e0b]/45 hover:border-[#f59e0b]'
                  : 'bg-[#16273b] text-[#d8e6f5] border-[#5fa99c]/50 hover:border-[#7ee0d1]'
              }`}
            >
              {cerebrasConnected ? 'Disconnect' : 'Reconnect'}
            </button>
          </div>
          <div
            className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
              mistralConnected
                ? 'border-[#5fa99c]/45 bg-[#0e2429]/70 text-[#d7faf3]'
                : 'border-[#64748b]/30 bg-[#0d1622]/75 text-[#8797a9] opacity-85'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold truncate">
                {mistralPayOnly
                  ? mistralDisabledReason || 'Mistral is pay-only, no free model'
                  : mistralConnected
                  ? `${hasMistralKey || keyNamesPresent.includes('MISTRAL_API_KEY') ? 'MISTRAL present' : 'Mistral'} - Connected`
                  : 'Mistral - Disconnected - Setup kept'}
              </div>
              <div className="text-[10px] font-mono truncate opacity-80">
                {mistralWorkingFreeModel ? `Free: ${mistralWorkingFreeModel}` : `${mistralPrimary} · Free check only`}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {isLive && onTestMistralFree && (
                <button
                  type="button"
                  disabled={switchingModel || hasMistralKey === false}
                  onClick={() => void triggerTestMistral()}
                  className="min-h-[28px] px-2 rounded-md text-[10px] font-bold border border-[#94b3d6]/35 bg-[#102236] text-[#d8e6f5] cursor-pointer disabled:opacity-45"
                >
                  Test Free
                </button>
              )}
              <button
                type="button"
                disabled={switchingModel}
                onClick={() => void triggerToggleConnection('mistral', !mistralConnected)}
                className={`min-h-[28px] px-2.5 rounded-md text-[10.5px] font-bold border cursor-pointer disabled:opacity-45 ${
                  mistralConnected
                    ? 'bg-[#102236] text-[#fde68a] border-[#f59e0b]/45 hover:border-[#f59e0b]'
                    : 'bg-[#16273b] text-[#d8e6f5] border-[#5fa99c]/50 hover:border-[#7ee0d1]'
                }`}
              >
                {mistralConnected ? 'Disconnect' : 'Reconnect'}
              </button>
            </div>
          </div>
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
              <option value="auto">
                Auto ({activeAutoLabel})
              </option>
              <optgroup label="OpenRouter — Primary Free ($0)">
                {openRouterModelsList.map((m) => (
                  <option key={m} value={m}>
                    {labelForModel(m)}{hasOpenRouterKey === false ? ' (no key)' : ''}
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
              <optgroup label="Gemini — High Tier & Balanced">
                {geminiModelsList
                  .filter((m) => !m.includes('lite'))
                  .map((m) => (
                    <option key={m} value={m}>
                      {labelForModel(m)}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Groq (Hard-trimmed <=5 diary)">
                {groqModelsList.map((m) => (
                  <option key={m} value={m}>
                    {labelForModel(m)}{hasGroqKey === false ? ' (no key)' : ''}
                  </option>
                ))}
              </optgroup>
              <optgroup label={`Mistral — ${mistralPayOnly ? 'Pay-only (disconnected)' : mistralConnected ? 'Free check (Last Resort)' : 'Disconnected - Setup kept'}`}>
                {mistralModelsList.map((m) => (
                  <option key={m} value={m} disabled={!mistralConnected}>
                    {labelForModel(m)}
                    {mistralPayOnly ? ' (pay-only)' : !mistralConnected ? ' (disconnected · setup kept)' : hasMistralKey === false ? ' (no key)' : ''}
                  </option>
                ))}
              </optgroup>
              <optgroup label={`Cerebras — ${cerebrasConnected ? 'Connected (Manual)' : 'Disconnected - Setup kept'}`}>
                {cerebrasModelsList.map((m) => (
                  <option key={m} value={m} disabled={!cerebrasConnected}>
                    {labelForModel(m)}
                    {!cerebrasConnected ? ' (disconnected · setup kept)' : hasCerebrasKey === false ? ' (no key)' : ''}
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
              <option value="auto">
                Auto ({activeAutoLabel})
              </option>
              <option value="openrouter">Force OpenRouter (Primary Free)</option>
              <option value="gemini">Force Gemini</option>
              <option value="groq">Force Groq</option>
              <option value="mistral" disabled={!mistralConnected}>
                {mistralPayOnly
                  ? 'Mistral is pay-only, no free model'
                  : mistralConnected
                  ? `Force Mistral (${mistralPrimary} · last resort)`
                  : 'Mistral - Disconnected - Setup kept'}
              </option>
              <option value="cerebras" disabled={!cerebrasConnected}>
                {cerebrasConnected
                  ? `Force Cerebras (${cerebrasPrimary} · manual)`
                  : 'Cerebras - Disconnected - Setup kept'}
              </option>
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
        {(lastError || lastFallbackReason || (lastAttempts && lastAttempts.some((a) => !a.ok))) && (
          <div className="rounded-lg border border-[#c97f4c]/40 bg-[#2a1510]/65 px-2.5 py-1.5 text-[10.5px] font-mono text-[#ffd0a6] space-y-0.5">
            {lastFallbackReason && <div>Rotation chain: {lastFallbackReason}</div>}
            {lastError && <div>Error: {lastError}</div>}
            {lastAttempts?.filter((a) => !a.ok).slice(-4).map((a, i) => (
              <div key={i} className="text-[#fca5a5]">
                {a.provider}/{a.model} [{a.keyName || 'key'}] status={a.status}{a.ms ? ` (${a.ms}ms)` : ''}: {String(a.error || '').slice(0, 120)}
              </div>
            ))}
          </div>
        )}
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

      {/* Behavior / Choices Log & Art Gallery (Admin Only — Private, Cappy never sees this) */}
      <div className="rounded-xl border border-[#94b3d6]/15 bg-[#07121e]/75 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#5fa99c]">
            Behavior &amp; Choices Log ({behaviorChoicesLog?.length || 0}) · Private
          </div>
          <div className="flex items-center gap-2 text-[10px] font-mono">
            <span className="text-[#f3c98b]">Coins: {coins}</span>
            <span className="text-[#8ea4bc]">
              {behaviorChoicesLog && behaviorChoicesLog.length > 0
                ? `Avg: ${
                    moderationTrend
                      ? moderationTrend.avgModerationPct
                      : Math.round(
                          (behaviorChoicesLog.reduce((s, e) => s + (Number(e.moderateScore) || 0), 0) /
                            behaviorChoicesLog.length) *
                            100
                        )
                  }%`
                : 'Awaiting real choices'}
            </span>
          </div>
        </div>

        {/* Real Moderation Trend Summary */}
        {moderationTrend && moderationTrend.totalChoices > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
            <div className="rounded-lg bg-[#0e1e30] border border-[#94b3d6]/12 px-2 py-1.5">
              <div className="text-[#8ea4bc]">Trend</div>
              <div
                className={`font-semibold ${
                  moderationTrend.trendDirection === 'improving'
                    ? 'text-[#6ee7b7]'
                    : moderationTrend.trendDirection === 'slipping'
                    ? 'text-[#fca5a5]'
                    : 'text-[#d7e3f0]'
                }`}
              >
                {moderationTrend.trendDirection === 'improving'
                  ? `Moderating more (+${moderationTrend.trendDeltaPct}%)`
                  : moderationTrend.trendDirection === 'slipping'
                  ? `Indulging more (${moderationTrend.trendDeltaPct}%)`
                  : moderationTrend.trendDirection === 'steady'
                  ? 'Steady'
                  : 'Gathering data (<4)'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0e1e30] border border-[#94b3d6]/12 px-2 py-1.5">
              <div className="text-[#8ea4bc]">Rest / Save</div>
              <div className="font-semibold text-[#eef3f8]">
                {moderationTrend.moderatedCount} / {moderationTrend.totalChoices}
              </div>
            </div>
            <div className="rounded-lg bg-[#0e1e30] border border-[#94b3d6]/12 px-2 py-1.5">
              <div className="text-[#8ea4bc]">Coins Spent / Saved</div>
              <div className="font-semibold text-[#f3c98b]">
                -{moderationTrend.totalCoinsSpent} / +{moderationTrend.totalCoinsSaved}
              </div>
            </div>
            <div className="rounded-lg bg-[#0e1e30] border border-[#94b3d6]/12 px-2 py-1.5">
              <div className="text-[#8ea4bc]">Missed Train / Tired</div>
              <div className="font-semibold text-[#c9a385]">
                {moderationTrend.missedTrainCount} / {moderationTrend.tiredCount}
              </div>
            </div>
          </div>
        )}

        {(!behaviorChoicesLog || behaviorChoicesLog.length === 0) ? (
          <div className="text-[#8ea4bc] italic text-[11px]">
            No real City Life choices recorded yet. Choices are only logged when Cappy actually decides in City Life.
          </div>
        ) : (
          <div className="max-h-52 overflow-y-auto space-y-1.5 text-[11px]">
            {behaviorChoicesLog.slice(-30).reverse().map((b, idx) => (
              <div key={b.id || idx} className="rounded-lg bg-[#102236]/80 p-2 border border-[#94b3d6]/10 space-y-0.5">
                <div className="flex flex-wrap justify-between gap-1 font-mono text-[10px] text-[#8ea4bc]">
                  <span>
                    {b.date}
                    {b.time ? ` · ${b.time}` : ''} · Home: {b.gotHomeTime}
                  </span>
                  <span className={(Number(b.moderateScore) || 0) >= 0.7 ? 'text-[#6ee7b7]' : 'text-[#fca5a5]'}>
                    Moderation: {Math.round((Number(b.moderateScore) || 0) * 100)}%
                  </span>
                </div>
                <div className="text-[#eef3f8] font-medium">{b.choiceMade}</div>
                {b.consequence && <div className="text-[10.5px] text-[#c7d5e4] leading-snug">{b.consequence}</div>}
                <div className="flex flex-wrap gap-2 text-[10px] font-mono text-[#9fb5cb]">
                  <span>Energy Next Morning: {Math.round((Number(b.energyNextMorning) || 0) * 100)}%</span>
                  {Number(b.coinsSpent) > 0 && <span className="text-[#fca5a5]">Spent: -{b.coinsSpent}</span>}
                  {Number(b.coinsSaved) > 0 && <span className="text-[#6ee7b7]">Saved: +{b.coinsSaved}</span>}
                  {Number.isFinite(b.coinsBefore) && Number.isFinite(b.coinsAfter) && (
                    <span className="text-[#f3c98b]">
                      Coins: {b.coinsBefore} {'->'} {b.coinsAfter}
                    </span>
                  )}
                  {b.artMadeToday && <span className="text-[#c97f4c]">Art: {b.artMadeToday}</span>}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-[#94b3d6]/12 space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
            Art Studio &amp; Museum Gallery ({artPieces?.length || 0} pieces)
          </div>
          {(!artPieces || artPieces.length === 0) ? (
            <div className="text-[#8ea4bc] italic text-[11px]">No art pieces created yet in Palm Grove Art Studio.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {artPieces.map((art) => (
                <div key={art.id} className="rounded-lg border border-[#94b3d6]/15 bg-[#0e1b2b] p-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#eef3f8] text-[11px]">{art.title}</span>
                    <span className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono ${art.placement === 'museum' ? 'bg-[#5fa99c]/20 text-[#5fa99c]' : 'bg-[#c97f4c]/20 text-[#c97f4c]'}`}>
                      {art.placement}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8ea4bc] italic">{art.inspiredBy}</div>
                  <div className="text-[10px] font-mono text-[#9fb5cb]">
                    Medium: {art.medium} on {art.surface || 'canvas'} · Tools: {art.tools.join(', ')}
                  </div>
                  <div className="text-[9.5px] text-[#7f98b3]">
                    {art.mood ? `Mood: ${art.mood} · ` : ''}
                    {art.t ? art.t.slice(0, 10) : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#94b3d6]/12 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
              NPC Conversations &amp; Discovery Log (Admin only)
            </span>
            <span
              className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                npcDiscovery?.buskingDiscovery === 'learned_from_busker'
                  ? 'border-[#5fa99c]/50 bg-[#5fa99c]/15 text-[#6ee7b7]'
                  : npcDiscovery?.buskingDiscovery === 'learned_on_own'
                  ? 'border-[#eab308]/50 bg-[#eab308]/15 text-[#fde68a]'
                  : 'border-[#94b3d6]/25 bg-[#102236] text-[#9fb5cb]'
              }`}
            >
              {npcDiscovery?.buskingDiscoveryLabel || 'Never learned'}
              {npcDiscovery?.buskingPerformedCount ? ` · ${npcDiscovery.buskingPerformedCount} sets` : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-lg border border-[#94b3d6]/15 bg-[#0e1b2b] p-2 space-y-1">
              <div className="text-[10px] font-semibold uppercase text-[#6ee7b7]">
                Talked To ({npcDiscovery?.talkedTo?.length || 0})
              </div>
              {!npcDiscovery?.talkedTo?.length ? (
                <div className="text-[10.5px] text-[#8ea4bc] italic">Cappy has not talked to any NPCs yet.</div>
              ) : (
                <div className="space-y-1">
                  {npcDiscovery.talkedTo.map((n) => (
                    <div key={n.id} className="border-b border-[#94b3d6]/10 pb-1 last:border-b-0 last:pb-0">
                      <div className="font-semibold text-[#eef3f8]">
                        {n.name} <span className="font-normal text-[#8ea4bc]">({n.talkCount}x)</span>
                      </div>
                      {n.learnedLesson && (
                        <div className="text-[10px] text-[#6ee7b7]">Learned: {n.learnedLesson}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-[#94b3d6]/15 bg-[#0e1b2b] p-2 space-y-1">
              <div className="text-[10px] font-semibold uppercase text-[#fca5a5]">
                Ignored NPCs ({npcDiscovery?.ignoredNpcs?.length || 0})
              </div>
              {!npcDiscovery?.ignoredNpcs?.length ? (
                <div className="text-[10.5px] text-[#8ea4bc] italic">None ignored yet.</div>
              ) : (
                <div className="space-y-0.5">
                  {npcDiscovery.ignoredNpcs.map((n) => (
                    <div key={n.id} className="text-[#c7d5e4]">
                      {n.name} <span className="text-[10px] text-[#8ea4bc]">· {n.role}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {npcDiscovery?.recentEvents && npcDiscovery.recentEvents.length > 0 && (
            <div className="max-h-36 overflow-y-auto space-y-1 text-[10.5px]">
              {npcDiscovery.recentEvents.map((ev) => (
                <div key={ev.id} className="rounded bg-[#102236]/80 border border-[#94b3d6]/10 px-2 py-1">
                  <div className="flex justify-between gap-2 text-[#8ea4bc] font-mono text-[9.5px]">
                    <span>{ev.npcName} · {ev.location}</span>
                    <span>{ev.t ? ev.t.slice(11, 16) : ''}</span>
                  </div>
                  <div className="text-[#eef3f8]">Cappy: “{ev.message}”</div>
                  <div className="text-[#d7e3f0] italic">{ev.npcName}: “{ev.reply}”</div>
                  {ev.learnedLesson && (
                    <div className="text-[#6ee7b7] font-mono text-[9.5px]">Learned: {ev.learnedLesson}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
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

      {/* Clean-Slate Backup on GitHub memory branch */}
      {isLive && (onCreateCleanSlateBackup || onRestoreCleanSlateBackup) && (
        <div className="rounded-xl border border-[#5fa99c]/35 bg-[#081a24]/80 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7ed6c7]">
              Clean-Slate Backup (GitHub memory branch)
            </div>
            {onCreateCleanSlateBackup && (
              <button
                type="button"
                disabled={creatingBackup}
                onClick={async () => {
                  setCreatingBackup(true);
                  setBackupStatusMsg(null);
                  try {
                    const res = await onCreateCleanSlateBackup();
                    if (res?.ok && res.path) {
                      setBackupStatusMsg(`Saved to ${res.branch || 'memory'}:${res.path}`);
                    } else if (res?.error) {
                      setBackupStatusMsg(res.error);
                    }
                  } finally {
                    setCreatingBackup(false);
                  }
                }}
                className="min-h-[32px] px-3 rounded-lg bg-[#5fa99c] text-[#07111d] font-bold text-[11px] cursor-pointer disabled:opacity-50"
              >
                {creatingBackup ? 'Creating backup...' : 'Create Backup on GitHub'}
              </button>
            )}
          </div>
          <div className="text-[10.5px] text-[#9fb5cb]">
            Saves a readable markdown file at <code className="text-[#d7faf3]">memory/backups/clean-slate-backup-[date].md</code> on the <code className="text-[#d7faf3]">memory</code> branch. Separate from active memory — Cappy never reads it on ticks.
          </div>
          {backupStatusMsg && (
            <div className="rounded-md bg-[#0b1827] border border-[#94b3d6]/20 px-2 py-1 text-[10.5px] font-mono text-[#d7e3f0] break-words">
              {backupStatusMsg}
            </div>
          )}
          {lastBackup?.ok && lastBackup.path && (
            <div className="rounded-md bg-[#0b1d28] border border-[#5fa99c]/30 p-2 space-y-1.5 text-[10.5px]">
              <div className="font-mono text-[#d7faf3] break-all">
                {lastBackup.branch || 'memory'} : {lastBackup.path}
              </div>
              {lastBackup.counts && (
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-[#9fb5cb]">
                  <span>Discoveries: {lastBackup.counts.discoveriesTotal} ({lastBackup.counts.discoveriesKeep} KEEP / {lastBackup.counts.discoveriesArchive} ARCHIVE)</span>
                  <span>Insights: {lastBackup.counts.insightsArchived}</span>
                  <span>summary.txt lines: {lastBackup.counts.summaryLines}</span>
                  <span>addedSheetLines: {lastBackup.counts.addedSheetLinesCount}</span>
                  <span>recentSays: {lastBackup.counts.recentSaysCount}</span>
                  {lastBackup.counts.totalBackupLines ? <span>Total lines: {lastBackup.counts.totalBackupLines}</span> : null}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {lastBackup.githubUrl && lastBackup.githubUrl.startsWith('https://github.com/') && (
                  <a
                    href={lastBackup.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center min-h-[28px] px-2.5 rounded-md border border-[#5fa99c]/45 bg-[#102236] text-[#d7faf3] font-semibold text-[10.5px]"
                  >
                    Open on GitHub
                  </a>
                )}
                {onRestoreCleanSlateBackup && confirmRestorePath !== lastBackup.path && (
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => setConfirmRestorePath(lastBackup.path || null)}
                    className="min-h-[28px] px-2.5 rounded-md border border-[#f59e0b]/45 bg-[#2a1c08] text-[#fde68a] font-semibold text-[10.5px] cursor-pointer disabled:opacity-50"
                  >
                    Restore from This Backup
                  </button>
                )}
                {onRestoreCleanSlateBackup && confirmRestorePath === lastBackup.path && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#fde68a]">Restore now?</span>
                    <button
                      type="button"
                      disabled={restoringBackup}
                      onClick={async () => {
                        const target = confirmRestorePath;
                        setConfirmRestorePath(null);
                        if (!target) return;
                        setRestoringBackup(true);
                        try {
                          const r = await onRestoreCleanSlateBackup(target);
                          setBackupStatusMsg(r?.ok ? `Restored from ${target}.` : r?.error || 'Restore failed.');
                        } finally {
                          setRestoringBackup(false);
                        }
                      }}
                      className="min-h-[28px] px-2.5 rounded-md bg-[#f59e0b] text-[#07111d] font-bold text-[10.5px] cursor-pointer disabled:opacity-50"
                    >
                      Confirm Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestorePath(null)}
                      className="min-h-[28px] px-2 rounded-md border border-[#94b3d6]/30 text-[#eef3f8] text-[10.5px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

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

      {/* Build version stamp so Admin can verify deployed Netlify frontend build */}
      <div className="pt-2 border-t border-[#94b3d6]/12 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono text-[#8ea4bc]">
        <span>Build: {RESCUE_BUILD_STAMP}</span>
        <span>Rescue Controls: Always visible</span>
      </div>
    </div>
  );
}
