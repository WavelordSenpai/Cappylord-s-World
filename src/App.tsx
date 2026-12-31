import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, Compass, FastForward, Pause, Play, RefreshCw, Save, X } from 'lucide-react';
import { WavelandCanvas, type ExploreJoystick } from './components/WavelandCanvas';
import { FileVault } from './components/FileVault';
import { Minimap } from './components/Minimap';
import {
  LearningBuildingPanel,
  TalkToCappyPanel,
  type BuiltItem,
  type CreatorAskItem,
  type CreatorNoteItem,
  type GrowthSummary,
  type LearnedWordItem,
  type SavedMemoryItem,
  type TalkMessageItem,
} from './components/LearningAndTalkPanels';
import {
  WORLD_PLACE_LIST,
  toWorldPlaceId,
  type FoodSummaryCounts,
  type FriendStateData,
  type LiveTelemetrySnapshot,
  type WorldEnvData,
  type WorldPlaceId,
  type WorldSnapshotData,
} from './lib/worldData';
import {
  createInitialSim,
  formatClock,
  getMood,
  stepSim,
  type Needs,
  type SimState,
} from './lib/cappySim';

type ViewMode = 'world' | 'files';
type DockTab = 'needs' | 'wants' | 'learning' | 'talk' | 'diary' | 'places';
type ConnectionMode = 'fallback' | 'live';

interface BackendWant {
  id: string;
  text: string;
  kind?: string;
  progress: number;
  goal: number;
  importance?: number;
  manualOnly?: boolean;
  completedAt?: string;
}

interface BackendDiaryEntry {
  t: string;
  place: string;
  action: string;
  reason?: string;
  say?: string;
  reflection?: string | null;
  learned?: string | null;
  by?: string;
}

interface BackendState {
  name?: string;
  trinidadTime?: string;
  place?: string;
  action?: string | null;
  category?: string | null;
  target?: string | null;
  phase?: 'idle' | 'walking' | 'doing' | 'sleeping';
  ticksLeft?: number;
  ticksAtCurrentPlace?: number;
  maxTicksAtPlace?: number;
  totalTicks?: number;
  say?: string;
  needs?: Partial<Needs>;
  mood?: { face?: string; label?: string; score?: number };
  interests?: string[];
  likes?: string[];
  dislikes?: string[];
  openQuestion?: string | null;
  lastReflection?: string | null;
  moodTag?: string | null;
  timeOverride?: string | null;
  env?: WorldEnvData | null;
  friend?: FriendStateData | null;
  homeDoor?: 'open' | 'closed';
  homeDoorOpen?: boolean;
  insideHome?: boolean;
  carryingFood?: { id: string; name: string } | null;
  foods?: WorldSnapshotData['foods'];
  foodSummary?: FoodSummaryCounts;
  creatorStatus?: string;
  talkMessages?: TalkMessageItem[];
  creatorNotes?: CreatorNoteItem[];
  creatorAsks?: CreatorAskItem[];
  growth?: GrowthSummary;
  proposalsCount?: number;
  builtItems?: BuiltItem[];
  learnedWords?: LearnedWordItem[];
  recentMemories?: SavedMemoryItem[];
  world?: WorldSnapshotData | null;
  pendingInvite?: { place: string; prompt: string; t?: string } | null;
  lastInviteReply?: { place: string; prompt: string; reply: string; t?: string } | null;
  wants?: BackendWant[];
  doneWants?: BackendWant[];
  last10Diary?: BackendDiaryEntry[];
  latestDrawing?: { svg?: string; place?: string; t?: string; say?: string } | null;
  latestWriting?: { text?: string; place?: string; t?: string } | null;
  dream?: string | null;
  isSleeping?: boolean;
  callsToday?: number;
  callsCap?: number | null;
  providerMode?: string;
  currentProvider?: string;
  lastProvider?: string | null;
  providerStats?: {
    gemini?: { calls?: number; ok?: number; errors?: number };
    groq?: { calls?: number; ok?: number; errors?: number };
  };
  hasGroqKey?: boolean;
  currentModel?: string;
  lastModel?: string | null;
  modelStats?: Record<string, { calls?: number; ok?: number; errors?: number; retiredDate?: string | null }>;
  availableModels?: string[];
  availableGroqModels?: string[];
  emailsToday?: number;
  emailsCap?: number;
  fakeBrain?: boolean;
  lastError?: string | null;
  lastSavedAt?: string;
  lastSaveOk?: boolean;
}

const GEMINI_MODEL_OPTIONS = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
];

const GROQ_MODEL_OPTIONS = [
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

const WORLD_PLACE_LABELS: Record<string, string> = {
  pond: 'Pond',
  lido_beach: 'Beach',
  market: 'Market',
  food_court: 'Food Court',
  mango_tree: 'Palm Grove',
  library: 'Outdoor Library',
  gazebo: 'Gazebo',
  barrel_den: 'Barrel Den',
  music_corner: 'Music Corner',
  garden: 'Garden',
  boat_dock: 'Pier',
  lookout: 'Cliff',
  home: 'Home',
  // Legacy fallback names
  arcade: 'Gazebo',
  gym: 'Barrel Den',
  beach: 'Beach',
  cliff: 'Cliff',
  pier: 'Pier',
  palm_grove: 'Palm Grove',
  doubles_stand: 'Food Court',
  codex_temple: 'Cliff',
  train_station: 'Pier',
};

function getPlaceDisplayName(value?: string | null): string {
  if (!value) return 'Pond';
  if (WORLD_PLACE_LABELS[value]) return WORLD_PLACE_LABELS[value];
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const STORE_URL_KEY = 'cappylord_backend_url';
const STORE_LEGACY_URL_KEY = 'cappylord_render_url';
const STORE_PW_KEY = 'cappylord_app_pw';

function readStorage(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Ignore storage errors in private mode / restricted webviews
  }
}

function normalizeBackendUrl(raw: string): string {
  return String(raw || '').trim().replace(/\/+$/, '');
}

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getInitialBackendUrl(): string {
  const fromEnv = normalizeBackendUrl((import.meta.env.VITE_API_URL as string | undefined) || '');
  if (fromEnv) return fromEnv;
  const fromStore = normalizeBackendUrl(readStorage(STORE_URL_KEY) || readStorage(STORE_LEGACY_URL_KEY));
  return fromStore;
}

function fmtShortTime(iso?: string): string {
  if (!iso || typeof iso !== 'string') return '--:--';
  const match = iso.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : iso.slice(0, 16);
}

function getHourFromIso(iso?: string, fallbackHour = 14): number {
  if (!iso || typeof iso !== 'string') return fallbackHour;
  const match = iso.match(/T(\d{2}):/);
  if (!match) return fallbackHour;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : fallbackHour;
}

function normalizeSafeSvg(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (s.length < 40 || s.length > 2500) return null;
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) return null;
  const scanTarget = s.replace(/\bxmlns\s*=\s*(['"])http:\/\/www\.w3\.org\/2000\/svg\1/gi, '');
  const blocked =
    /<\s*(script|foreignObject|iframe|object|embed|link|style|image|feImage)\b|\bon[a-z]+\s*=|\b(xlink:)?href\s*=|\bsrc\s*=|javascript:|data:|https?:\/\/|@import|url\s*\(|<!ENTITY|<!DOCTYPE/i;
  if (blocked.test(scanTarget)) return null;
  if (!/\bxmlns\s*=/i.test(s)) {
    return s.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return s;
}

function fmtHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export default function App() {
  const [view, setView] = useState<ViewMode>('world');
  const [sim, setSim] = useState<SimState>(() => createInitialSim());
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<1 | 10>(1);
  const [dockOpen, setDockOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [dockTab, setDockTab] = useState<DockTab>('needs');
  const [focusOverride, setFocusOverride] = useState<WorldPlaceId | null>(null);
  const [exploreMode, setExploreMode] = useState(false);
  const joystickRef = useRef<ExploreJoystick>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerRef = useRef<number | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot | null>(null);
  const lastTelemetryPostRef = useRef<number>(0);

  // Backend connection state
  const [mode, setMode] = useState<ConnectionMode>('fallback');
  const [backendUrl, setBackendUrl] = useState<string>(() => getInitialBackendUrl());
  const [password, setPassword] = useState<string>(() => readStorage(STORE_PW_KEY));
  const [liveState, setLiveState] = useState<BackendState | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState<string>(() => getInitialBackendUrl());
  const [draftPw, setDraftPw] = useState<string>(() => readStorage(STORE_PW_KEY));
  const [connectError, setConnectError] = useState<string>('');
  const [connecting, setConnecting] = useState(false);
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string>('');
  const [localTalk, setLocalTalk] = useState<TalkMessageItem[]>([]);
  const [localNotes, setLocalNotes] = useState<CreatorNoteItem[]>([]);
  const [drawingImgStage, setDrawingImgStage] = useState<'svg' | 'cappy_png' | 'emoji'>('svg');

  const modeRef = useRef<ConnectionMode>(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  // Run local simulation ONLY while in FALLBACK mode. Stops immediately when LIVE.
  useEffect(() => {
    if (mode === 'live' || !running) return;
    const ms = speed === 10 ? 180 : 1200;
    const timer = window.setInterval(() => {
      setSim((prev) => stepSim(prev));
    }, ms);
    return () => window.clearInterval(timer);
  }, [mode, running, speed]);

  const fetchBackendState = useCallback(
    async (rawUrl: string, rawPassword: string, fromModal: boolean): Promise<boolean> => {
      const cleanUrl = normalizeBackendUrl(rawUrl);
      const cleanPw = rawPassword.trim();

      if (!cleanUrl || !isValidHttpUrl(cleanUrl)) {
        if (fromModal) setConnectError('Enter a valid https:// backend URL.');
        return false;
      }
      if (!cleanPw) {
        if (fromModal) setConnectError('Enter APP_PASSWORD.');
        return false;
      }

      if (fromModal) {
        setConnecting(true);
        setConnectError('');
      }

      try {
        const res = await fetch(`${cleanUrl}/api/state`, {
          method: 'GET',
          headers: {
            'x-app-password': cleanPw,
          },
        });

        if (res.status === 401) {
          setMode('fallback');
          setLiveState(null);
          setConnectError('Wrong password');
          if (fromModal) setConnectOpen(true);
          return false;
        }

        if (res.status === 429) {
          setConnectError('Too many tries');
          if (fromModal) setConnectOpen(true);
          return false;
        }

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = (await res.json()) as BackendState;
        writeStorage(STORE_URL_KEY, cleanUrl);
        writeStorage(STORE_PW_KEY, cleanPw);
        setBackendUrl(cleanUrl);
        setPassword(cleanPw);
        setLiveState(data);
        setMode('live');
        setRunning(false); // Stop local sim on live connection
        setOfflineSince(null);
        setConnectError('');
        setActionMsg('');
        if (fromModal) setConnectOpen(false);
        return true;
      } catch {
        if (fromModal) {
          setConnectError('Could not reach backend. Check URL and ALLOWED_ORIGIN.');
        } else if (modeRef.current === 'live') {
          setOfflineSince((prev) => prev || fmtHHMM(new Date()));
        }
        return false;
      } finally {
        if (fromModal) setConnecting(false);
      }
    },
    []
  );

  // Auto-connect on mount if backend URL + password are already saved
  const autoTriedRef = useRef(false);
  useEffect(() => {
    if (autoTriedRef.current) return;
    autoTriedRef.current = true;
    const url = getInitialBackendUrl();
    const pw = readStorage(STORE_PW_KEY);
    if (url && pw) {
      void fetchBackendState(url, pw, false);
    }
  }, [fetchBackendState]);

  // Poll every 10s when LIVE
  useEffect(() => {
    if (mode !== 'live' || !backendUrl || !password) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchBackendState(backendUrl, password, false);
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [mode, backendUrl, password, fetchBackendState]);

  const handleConnectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await fetchBackendState(draftUrl, draftPw, true);
  };

  const handleDisconnect = () => {
    writeStorage(STORE_PW_KEY, '');
    setPassword('');
    setDraftPw('');
    setLiveState(null);
    setMode('fallback');
    setOfflineSince(null);
    setConnectError('');
    setActionMsg('');
    setRunning(true);
    setConnectOpen(false);
  };

  const handleStep10 = () => {
    setSim((prev) => {
      let next = prev;
      for (let i = 0; i < 10; i++) next = stepSim(next);
      return next;
    });
  };

  const handleMarkDone = async (id: string) => {
    if (mode === 'live' && backendUrl && password) {
      try {
        const res = await fetch(`${backendUrl}/api/want-done`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-app-password': password,
          },
          body: JSON.stringify({ id }),
        });
        if (res.status === 401) {
          setConnectError('Wrong password');
          setConnectOpen(true);
          return;
        }
        if (res.status === 429) {
          setConnectError('Too many tries');
          setConnectOpen(true);
          return;
        }
        if (!res.ok) {
          let errCode = `HTTP ${res.status}`;
          try {
            const errJson = (await res.json()) as { error?: string };
            if (errJson?.error) errCode = errJson.error;
          } catch {
            // ignore non-JSON body
          }
          if (errCode === 'not_built_in_world_yet') {
            setActionMsg('Not built in world yet — wait until Cappy creates the place.');
            return;
          }
          throw new Error(errCode);
        }
        setActionMsg('Marked done on server.');
        await fetchBackendState(backendUrl, password, false);
      } catch {
        setActionMsg('Failed to mark done.');
      }
      return;
    }

    const clockStr = formatClock(sim.trinidadHour, sim.trinidadMinute);
    setSim((prev) => {
      const idx = prev.wants.findIndex((w) => w.id === id);
      if (idx === -1) return prev;
      const wants = [...prev.wants];
      const [done] = wants.splice(idx, 1);
      const completed = { ...done, progress: done.goal, completedAt: clockStr };
      return {
        ...prev,
        wants,
        doneWants: [...prev.doneWants, completed],
        lastSay: 'copy that',
        diary: [
          {
            t: clockStr,
            place: prev.place,
            action: 'want_done',
            reason: `Marked done: ${done.text}`,
            say: 'copy that',
            by: 'viresh',
            needs: { ...prev.needs },
          },
          ...prev.diary,
        ].slice(0, 10),
      };
    });
  };

  const handleSaveNow = async () => {
    if (mode !== 'live' || !backendUrl || !password) return;
    setActionMsg('Saving...');
    try {
      const res = await fetch(`${backendUrl}/api/save`, {
        method: 'POST',
        headers: { 'x-app-password': password },
      });
      if (res.status === 401) {
        setConnectError('Wrong password');
        setConnectOpen(true);
        return;
      }
      if (res.status === 429) {
        setConnectError('Too many tries');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg('Saved to memory branch.');
      await fetchBackendState(backendUrl, password, false);
    } catch {
      setActionMsg('Save failed.');
    }
  };

  const handleRefillBowl = async () => {
    if (mode !== 'live' || !backendUrl || !password) return;
    setActionMsg('Refilling Home bowl...');
    try {
      const res = await fetch(`${backendUrl}/api/refill-bowl`, {
        method: 'POST',
        headers: { 'x-app-password': password },
      });
      if (res.status === 401) {
        setConnectError('Wrong password');
        setConnectOpen(true);
        return;
      }
      if (res.status === 429) {
        setConnectError('Too many tries');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg('Home bowl refilled.');
      await fetchBackendState(backendUrl, password, false);
    } catch {
      setActionMsg('Could not refill Home bowl.');
    }
  };

  const handleSwitchProvider = async (payload: { provider?: string; model?: string }) => {
    if (mode !== 'live' || !backendUrl || !password) return;
    const target = payload.provider ?? payload.model ?? 'auto';
    const groqModels = liveState?.availableGroqModels?.length ? liveState.availableGroqModels : GROQ_MODEL_OPTIONS;
    const wantsGroq = target === 'groq' || groqModels.includes(target);
    if (wantsGroq && liveState?.hasGroqKey === false) {
      setActionMsg('No GROQ_API_KEY in Render');
      return;
    }

    setActionMsg(`Switching to ${target}...`);
    try {
      const res = await fetch(`${backendUrl}/api/provider`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-app-password': password,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setConnectError('Wrong password');
        setConnectOpen(true);
        return;
      }
      if (res.status === 429) {
        setConnectError('Too many tries');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) {
        let serverErr = `HTTP ${res.status}`;
        try {
          const errJson = (await res.json()) as { error?: string };
          if (errJson?.error) serverErr = errJson.error;
        } catch {
          // ignore non-JSON error body
        }
        setActionMsg(serverErr);
        return;
      }
      setActionMsg(`Switched to ${target}.`);
      await fetchBackendState(backendUrl, password, false);
    } catch {
      setActionMsg('Failed to switch provider.');
    }
  };

  const handleSuggestVisit = async (placeId: WorldPlaceId, label: string) => {
    if (mode === 'live' && backendUrl && password) {
      setActionMsg(`Asking Cappy about ${label}...`);
      try {
        const res = await fetch(`${backendUrl}/api/suggest-visit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-app-password': password,
          },
          body: JSON.stringify({ place: placeId }),
        });
        if (res.status === 401) {
          setConnectError('Wrong password');
          setConnectOpen(true);
          return;
        }
        if (res.status === 429) {
          setConnectError('Too many tries');
          setConnectOpen(true);
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setActionMsg(`Invited to ${label} — Cappy will decide yes, no, or later.`);
        await fetchBackendState(backendUrl, password, false);
      } catch {
        setActionMsg('Could not send invite right now.');
      }
      return;
    }

    const clockStr = formatClock(sim.trinidadHour, sim.trinidadMinute);
    setActionMsg(`Invited to ${label} (local preview).`);
    setSim((prev) => ({
      ...prev,
      lastSay: `maybe ${label.toLowerCase()} soon`,
      diary: [
        {
          t: clockStr,
          place: prev.place,
          action: 'gentle_invite',
          reason: `Do you feel like going to the ${label}?`,
          say: `maybe ${label.toLowerCase()} soon`,
          by: 'viresh',
          needs: { ...prev.needs },
        },
        ...prev.diary,
      ].slice(0, 10),
    }));
  };

  const handleProposalAction = async (decision: 'yes' | 'no') => {
    if (mode !== 'live' || !backendUrl || !password) return;
    setActionMsg(decision === 'yes' ? 'Approving...' : 'Declining...');
    try {
      const res = await fetch(`${backendUrl}/api/proposal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-app-password': password,
        },
        body: JSON.stringify({ action: decision }),
      });
      if (res.status === 401) {
        setConnectError('Wrong password');
        setConnectOpen(true);
        return;
      }
      if (res.status === 429) {
        setConnectError('Too many tries');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg(
        decision === 'yes'
          ? 'Approved! Cappy will build it on the next tick.'
          : 'Okay — keeping the island as it is.'
      );
      await fetchBackendState(backendUrl, password, false);
    } catch {
      setActionMsg('Could not send proposal reply.');
    }
  };

  const handleSendTalkMessage = async (message: string) => {
    if (mode === 'live' && backendUrl && password) {
      try {
        const res = await fetch(`${backendUrl}/api/talk`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-app-password': password,
          },
          body: JSON.stringify({ message }),
        });
        if (res.status === 401) {
          setConnectError('Wrong password');
          setConnectOpen(true);
          return;
        }
        if (res.status === 429) {
          setConnectError('Too many tries');
          setConnectOpen(true);
          return;
        }
        if (res.status === 404) {
          setActionMsg('Backend missing /api/talk — sync & redeploy Render.');
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as {
          talkMessages?: TalkMessageItem[];
          creatorStatus?: string;
        };
        if (Array.isArray(payload.talkMessages)) {
          setLiveState((prev) =>
            prev
              ? {
                  ...prev,
                  talkMessages: payload.talkMessages,
                  creatorStatus: payload.creatorStatus || prev.creatorStatus,
                }
              : prev
          );
        }
        setActionMsg('Sent to Cappy — he will read it on his next tick.');
        void fetchBackendState(backendUrl, password, false);
      } catch {
        setActionMsg('Could not send message.');
      }
      return;
    }

    const nowIso = new Date().toISOString();
    setLocalTalk((prev) => [
      ...prev,
      { id: `lm_${Date.now()}`, from: 'viresh', text: message, t: nowIso },
    ]);
    setActionMsg('Saved in local preview (connect LIVE to talk to Cappy).');
  };

  const handleAddCreatorNote = async (type: 'note' | 'reminder', text: string) => {
    if (mode === 'live' && backendUrl && password) {
      try {
        const res = await fetch(`${backendUrl}/api/note`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-app-password': password,
          },
          body: JSON.stringify({ type, text }),
        });
        if (res.status === 401) {
          setConnectError('Wrong password');
          setConnectOpen(true);
          return;
        }
        if (res.status === 429) {
          setConnectError('Too many tries');
          setConnectOpen(true);
          return;
        }
        if (res.status === 404) {
          setActionMsg('Backend missing /api/note — sync & redeploy Render.');
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as { creatorNotes?: CreatorNoteItem[] };
        if (Array.isArray(payload.creatorNotes)) {
          setLiveState((prev) =>
            prev ? { ...prev, creatorNotes: payload.creatorNotes } : prev
          );
        }
        setActionMsg(`${type === 'reminder' ? 'Reminder' : 'Note'} left for Cappy.`);
        void fetchBackendState(backendUrl, password, false);
      } catch {
        setActionMsg('Could not save note.');
      }
      return;
    }

    const nowIso = new Date().toISOString();
    setLocalNotes((prev) => [
      ...prev,
      { id: `ln_${Date.now()}`, type, text, t: nowIso, status: 'unread' },
    ]);
    setActionMsg('Note saved in local preview.');
  };

  const pingPresence = useCallback(() => {
    if (modeRef.current !== 'live' || !backendUrl || !password) return;
    void fetch(`${backendUrl}/api/presence`, {
      method: 'POST',
      headers: { 'x-app-password': password },
    }).catch(() => {
      // non-blocking heartbeat
    });
  }, [backendUrl, password]);

  const fetchTalkHistory = useCallback(async () => {
    if (modeRef.current !== 'live' || !backendUrl || !password) return;
    try {
      const res = await fetch(`${backendUrl}/api/talk`, {
        method: 'GET',
        headers: { 'x-app-password': password },
      });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        talkMessages?: TalkMessageItem[];
        creatorNotes?: CreatorNoteItem[];
        creatorStatus?: string;
      };
      setLiveState((prev) =>
        prev
          ? {
              ...prev,
              talkMessages: Array.isArray(payload.talkMessages) ? payload.talkMessages : prev.talkMessages,
              creatorNotes: Array.isArray(payload.creatorNotes) ? payload.creatorNotes : prev.creatorNotes,
              creatorStatus: payload.creatorStatus || prev.creatorStatus,
            }
          : prev
      );
    } catch {
      // Non-blocking
    }
  }, [backendUrl, password]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.42);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joystickRef.current = { x: dx / maxR, y: -dy / maxR };
    setJoyKnob({ x: dx, y: dy });
  };

  const resetJoystick = () => {
    joyPointerRef.current = null;
    joystickRef.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
  };

  const handleJoyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerRef.current !== e.pointerId) return;
    e.stopPropagation();
    resetJoystick();
  };

  // Unified view model (LIVE backend wins 100% when connected)
  const isLive = mode === 'live' && liveState !== null;
  const activeWorld: WorldSnapshotData | null = isLive && liveState.world
    ? {
        ...liveState.world,
        foods: liveState.foods || liveState.world.foods,
      }
    : isLive && liveState.foods
    ? { foods: liveState.foods }
    : null;
  const customPlaces = activeWorld?.customPlaces || activeWorld?.places || [];
  const activePlaceRaw: WorldPlaceId = isLive
    ? toWorldPlaceId(liveState.place, customPlaces)
    : toWorldPlaceId(sim.place);
  const activeActionRaw = isLive ? liveState.action || null : sim.action || null;
  const activeCategoryRaw = isLive ? liveState.category || null : sim.action || null;
  const activeSleeping = isLive ? Boolean(liveState.isSleeping) : sim.phase === 'sleeping';
  const activeNeeds: Needs = isLive
    ? {
        hunger: Number(liveState.needs?.hunger ?? 0),
        energy: Number(liveState.needs?.energy ?? 0),
        joy: Number(liveState.needs?.joy ?? 0),
        curiosity: Number(liveState.needs?.curiosity ?? 0),
        chill: Number(liveState.needs?.chill ?? 0),
        loneliness: Number(liveState.needs?.loneliness ?? 0),
        boredom: Number(liveState.needs?.boredom ?? 0),
      }
    : sim.needs;
  const mood = isLive && liveState.mood?.face && typeof liveState.mood.score === 'number'
    ? { face: liveState.mood.face, label: liveState.mood.label || 'live', score: liveState.mood.score }
    : getMood(activeNeeds);
  const trinidadHour = isLive ? getHourFromIso(liveState.trinidadTime, sim.trinidadHour) : sim.trinidadHour;
  const clockStr = isLive ? fmtShortTime(liveState.trinidadTime) : formatClock(sim.trinidadHour, sim.trinidadMinute);
  const activePlaceName = isLive
    ? customPlaces.find((p) => p.id === liveState.place)?.name || getPlaceDisplayName(liveState.place)
    : getPlaceDisplayName(activePlaceRaw);
  const activeMoodTag = isLive && liveState.moodTag ? ` (${liveState.moodTag})` : '';
  const activeTimeOverride = isLive ? liveState.timeOverride || 'auto' : 'auto';
  const activeEnv: WorldEnvData | null = isLive ? liveState.env || null : null;
  const activeFriend: FriendStateData | null = isLive
    ? liveState.friend || null
    : {
        name: 'Pico',
        species: 'yellow keskidee bird',
        place: telemetry?.picoPlace || 'mango_tree',
        x: telemetry?.picoX ?? -10.8,
        z: telemetry?.picoZ ?? 4.4,
        doing: telemetry?.picoDoing || 'perching in palm shade',
      };
  const activeHomeDoorOpen = isLive
    ? Boolean(liveState.homeDoorOpen ?? liveState.homeDoor === 'open')
    : false;
  const activeDoorLabel = activeHomeDoorOpen ? 'Open' : 'Closed';
  const activeCarryingFood = isLive ? liveState.carryingFood || null : null;
  const activeFoodSummary: FoodSummaryCounts = isLive && liveState.foodSummary
    ? liveState.foodSummary
    : {
        mangoes: Number(activeWorld?.foods?.mango?.amount ?? 5),
        coconuts: Number(activeWorld?.foods?.coconut?.amount ?? 3),
        gardenReady: Number(activeWorld?.foods?.carrot_lettuce?.amount ?? 4),
        melonPatch:
          Number(activeWorld?.foods?.watermelon?.amount ?? 3) +
          Number(activeWorld?.foods?.pumpkin?.amount ?? 2),
        homeBowl: Number(activeWorld?.foods?.home_bowl?.amount ?? 3),
      };
  const targetPlaceLabel = telemetry?.targetPlace
    ? customPlaces.find((p) => p.id === telemetry.targetPlace)?.name || getPlaceDisplayName(telemetry.targetPlace)
    : activePlaceName;
  const friendPlaceLabel = activeFriend?.place
    ? customPlaces.find((p) => p.id === activeFriend.place)?.name || getPlaceDisplayName(activeFriend.place)
    : 'Palm Grove';
  const handleTelemetry = useCallback(
    (snap: LiveTelemetrySnapshot) => {
      setTelemetry(snap);
      if (modeRef.current !== 'live' || !backendUrl || !password) return;
      const now = Date.now();
      const urgent = Boolean(snap.stuckEvent || snap.arrivedNote);
      if (!urgent && now - lastTelemetryPostRef.current < 5_000) return;
      lastTelemetryPostRef.current = now;
      void fetch(`${backendUrl}/api/telemetry`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-app-password': password,
        },
        body: JSON.stringify(snap),
      }).catch(() => {
        // Non-blocking best-effort awareness sync
      });
    },
    [backendUrl, password]
  );
  const worldTotalPlaces = activeWorld?.totalPlaces ?? WORLD_PLACE_LIST.length + customPlaces.length;
  const worldTotalThings = activeWorld?.totalThings ?? 0;
  const worldMapLabel = activeWorld?.mapLabel ?? '60x60';
  const activeActionLabel = isLive
    ? activeSleeping
      ? 'Night sleep'
      : liveState.phase === 'walking' && liveState.target
      ? `Walking to ${getPlaceDisplayName(liveState.target)}`
      : `${liveState.action || 'idle'}${activeMoodTag}`
    : activeSleeping
    ? 'Night sleep'
    : sim.action || 'idle';
  const activeSay = isLive ? liveState.say || '...' : sim.lastSay;
  const activeWants: BackendWant[] = isLive ? liveState.wants || [] : sim.wants;
  const activeDoneWants: BackendWant[] = isLive ? liveState.doneWants || [] : sim.doneWants;
  const activeDiary: BackendDiaryEntry[] = isLive ? liveState.last10Diary || [] : sim.diary;
  const activeCreatorAsks: CreatorAskItem[] = isLive ? liveState.creatorAsks || [] : [];
  const activeOpenAsksCount = activeCreatorAsks.filter((a) => a && a.status !== 'done').length;
  const activeProposalsCount = isLive
    ? liveState.proposalsCount ?? ((activeWorld?.pendingProposal ? 1 : 0) + activeOpenAsksCount)
    : 0;
  const activeBuiltItems: BuiltItem[] = isLive ? liveState.builtItems || [] : [];
  const activeLearnedWords: LearnedWordItem[] = isLive
    ? liveState.learnedWords || activeWorld?.vocabulary || []
    : [];
  const activeRecentMemories: SavedMemoryItem[] = isLive
    ? liveState.recentMemories || activeWorld?.memories || []
    : [];
  const activeGrowth: GrowthSummary = isLive && liveState.growth
    ? liveState.growth
    : {
        placesKnown: 1,
        totalPlaces: worldTotalPlaces,
        wordsCount: activeLearnedWords.length,
        likesCount: isLive ? (liveState.likes?.length ?? 0) : 0,
        dislikesCount: isLive ? (liveState.dislikes?.length ?? 0) : 0,
        builtCount: activeBuiltItems.length,
      };
  const activeTalkMessages: TalkMessageItem[] = isLive ? liveState.talkMessages || [] : localTalk;
  const activeCreatorNotes: CreatorNoteItem[] = isLive ? liveState.creatorNotes || [] : localNotes;
  const activeCreatorStatus = exploreMode
    ? 'Viresh is here with me (watching in Explore)'
    : isLive
    ? liveState.creatorStatus || 'Viresh is online / watching'
    : 'Viresh (local preview)';
  const activeSvg = isLive
    ? normalizeSafeSvg(liveState.latestDrawing?.svg)
    : normalizeSafeSvg(sim.latestSvg);
  const isBuildQuestBuilt = (w: BackendWant): boolean => {
    const text = String(w.text || '').trim();
    const isBuildQuest = w.kind === 'temple' || /^build\s+/i.test(text);
    if (!isBuildQuest) return true;
    const targetName = text.replace(/^build\s+/i, '').trim().toLowerCase();
    if (!targetName) return true;
    return (
      customPlaces.some(
        (p) =>
          String(p.name || '').toLowerCase() === targetName ||
          String(p.id || '').toLowerCase().replace(/_/g, ' ') === targetName
      ) ||
      activeBuiltItems.some(
        (b) =>
          String(b.name || '').toLowerCase() === targetName ||
          String(b.id || '').toLowerCase().replace(/_/g, ' ') === targetName
      )
    );
  };
  const verifiedDoneWants = activeDoneWants.filter(isBuildQuestBuilt);
  const unbuiltFakeDoneWants = activeDoneWants.filter((w) => !isBuildQuestBuilt(w));
  const displayActiveWants = [
    ...activeWants,
    ...unbuiltFakeDoneWants.filter(
      (u) => !activeWants.some((a) => a.text.toLowerCase() === u.text.toLowerCase())
    ),
  ];

  useEffect(() => {
    setDrawingImgStage(activeSvg ? 'svg' : 'cappy_png');
  }, [activeSvg]);

  const statusLabel = isLive
    ? offlineSince
      ? `FALLBACK (offline since ${offlineSince})`
      : liveState.fakeBrain
      ? 'LIVE (FAKE_BRAIN=1)'
      : 'LIVE'
    : 'FALLBACK';
  const groqModelsList = liveState?.availableGroqModels?.length
    ? liveState.availableGroqModels
    : GROQ_MODEL_OPTIONS;
  const geminiModelsList = liveState?.availableModels?.length
    ? liveState.availableModels
    : GEMINI_MODEL_OPTIONS;
  const rawProviderMode = liveState?.providerMode || 'auto';
  const activeProviderKey =
    rawProviderMode === 'groq' || groqModelsList.includes(rawProviderMode)
      ? 'groq'
      : rawProviderMode === 'gemini' || geminiModelsList.includes(rawProviderMode)
      ? 'gemini'
      : liveState?.lastProvider || liveState?.currentProvider || 'gemini';
  const activeProviderName = activeProviderKey === 'groq' ? 'Groq' : 'Gemini';
  const activeModelName =
    liveState?.currentModel ||
    liveState?.lastModel ||
    (activeProviderKey === 'groq' ? groqModelsList[0] : geminiModelsList[0]);
  const statusLine1 = isLive
    ? offlineSince
      ? `FALLBACK (offline ${offlineSince})`
      : liveState.fakeBrain
      ? 'LIVE (FAKE_BRAIN=1)'
      : rawProviderMode === 'auto'
      ? 'LIVE · Provider: Auto'
      : `LIVE · Provider: ${activeProviderName}`
    : 'FALLBACK · Local Preview';
  const statusLine2 = isLive
    ? `${activeProviderName} · ${activeModelName}`
    : `${clockStr} AST · ${activeSay}`;
  const providerDropdownValue =
    rawProviderMode === 'gemini' || geminiModelsList.includes(rawProviderMode)
      ? 'gemini'
      : rawProviderMode === 'groq' || groqModelsList.includes(rawProviderMode)
      ? 'groq'
      : 'auto';
  const modelDropdownValue =
    geminiModelsList.includes(rawProviderMode) || groqModelsList.includes(rawProviderMode)
      ? rawProviderMode
      : 'auto';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#07111d] text-[#eef3f8]">
      {view === 'world' && (
        <>
          <WavelandCanvas
            place={activePlaceRaw}
            action={activeActionRaw}
            category={activeCategoryRaw}
            isSleeping={activeSleeping}
            moodScore={mood.score}
            trinidadHour={trinidadHour}
            timeOverride={activeTimeOverride}
            homeDoorOpen={activeHomeDoorOpen}
            env={activeEnv}
            friend={activeFriend}
            worldData={activeWorld}
            focusOverride={focusOverride}
            exploreMode={exploreMode}
            joystickRef={joystickRef}
            onTelemetry={handleTelemetry}
          />
          <Minimap
            telemetry={telemetry}
            currentPlaceLabel={activePlaceName}
            targetPlaceLabel={targetPlaceLabel}
            customPlaces={customPlaces}
            weather={activeEnv?.weather || 'sunny'}
            dayPhase={activeEnv?.dayPhase || (trinidadHour < 6 || trinidadHour >= 19 ? 'night' : 'day')}
          />
        </>
      )}

      {/* Three-zone Top Navigation Bar */}
      <header className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 h-14 bg-[#07111d]/90 border-b border-[#94b3d6]/12">
        <button
          type="button"
          onClick={() => {
            setView('world');
            setFocusOverride(null);
          }}
          className="text-base font-bold tracking-[0.08em] text-[#eef3f8] whitespace-nowrap shrink-0 cursor-pointer"
        >
          CAPPYLORD
        </button>

        <nav className="flex items-center gap-5 text-sm font-medium">
          <button
            type="button"
            onClick={() => setView('world')}
            className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer transition-colors ${
              view === 'world'
                ? 'text-[#eef3f8] border-b border-[#c97f4c]'
                : 'text-[#8ea4bc] hover:text-[#eef3f8]'
            }`}
          >
            World
          </button>
          <button
            type="button"
            onClick={() => setView('files')}
            className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer transition-colors ${
              view === 'files'
                ? 'text-[#eef3f8] border-b border-[#c97f4c]'
                : 'text-[#8ea4bc] hover:text-[#eef3f8]'
            }`}
          >
            Files
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setDraftUrl(backendUrl || getInitialBackendUrl());
              setDraftPw(password);
              setConnectError('');
              setConnectOpen(true);
            }}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 border ${
              isLive && !offlineSince
                ? 'bg-[#5fa99c]/20 border-[#5fa99c]/50 text-[#eef3f8]'
                : 'bg-[#c97f4c] border-[#c97f4c] text-[#09131d]'
            }`}
          >
            {isLive ? 'Connected' : 'Connect'}
          </button>
        </div>
      </header>

      {/* Non-blocking status banner when offline or error returned outside modal */}
      {(offlineSince || (!connectOpen && connectError)) && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-lg border border-[#c46a6a]/50 bg-[#220f14]/95 text-[#f3c4c4] text-xs whitespace-nowrap">
          {connectError || `FALLBACK · offline since ${offlineSince}`}
        </div>
      )}

      {view === 'files' && <FileVault />}

      {/* First-Person Explore Overlay: small semi-transparent joystick bottom-right */}
      {view === 'world' && exploreMode && (
        <div className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex items-end justify-between px-4 pointer-events-none">
          <div className="pointer-events-auto flex flex-col items-start gap-1.5">
            <div className="px-2.5 py-1 rounded-md bg-[#07111d]/55 border border-[#eef3f8]/15 text-[10.5px] text-[#eef3f8]">
              Drag to look · WASD / Stick
            </div>
            <button
              type="button"
              onClick={() => {
                resetJoystick();
                setExploreMode(false);
              }}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#c97f4c] text-[#09131d] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Follow Cappy
            </button>
          </div>

          <div
            ref={joyBaseRef}
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            className="pointer-events-auto relative w-24 h-24 rounded-full border border-[#eef3f8]/30 bg-[#07111d]/40 touch-none flex items-center justify-center select-none"
            aria-label="Movement joystick"
          >
            <div
              className="w-10 h-10 rounded-full bg-[#c97f4c]/75 border border-[#fff3e2]/55 pointer-events-none"
              style={{ transform: `translate(${joyKnob.x * 0.85}px, ${joyKnob.y * 0.85}px)` }}
            />
          </div>
        </div>
      )}

      {/* Collapsible Bottom Dock — fits 360px cleanly, fixed top controls, safe-area inset */}
      {view === 'world' && !exploreMode && (
        <section
          className={`fixed left-1/2 -translate-x-1/2 bottom-0 sm:bottom-3 z-30 w-full sm:w-[min(920px,95vw)] bg-[#0b1827]/96 border-t sm:border border-[#94b3d6]/18 sm:rounded-2xl rounded-t-2xl overflow-hidden flex flex-col pb-[max(0.5rem,env(safe-area-inset-bottom))] ${
            dockOpen ? 'max-h-[78dvh] sm:max-h-[560px]' : ''
          }`}
        >
          {/* Grab / tap bar to toggle panel height */}
          <button
            type="button"
            onClick={() => setDockOpen((o) => !o)}
            aria-label={dockOpen ? 'Collapse panel' : 'Expand panel'}
            className="w-full flex items-center justify-center pt-1.5 pb-1 cursor-pointer shrink-0"
          >
            <span className="block w-10 h-1 rounded-full bg-[#94b3d6]/30" />
          </button>

          {/* Row 1: Full-width status & place readout (never squished!) */}
          <div className="flex items-start justify-between gap-2 px-3 pb-1.5 shrink-0">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <span className="font-mono text-sm text-[#c97f4c] shrink-0 leading-snug">{mood.face}</span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[#eef3f8] leading-tight truncate">
                  {activePlaceName} · {activeActionLabel}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight">
                  <span className="font-semibold text-[#eef3f8] whitespace-nowrap">{statusLine1}</span>
                  <span className="font-mono text-[10.5px] text-[#8ea4bc] break-words min-w-0">
                    {statusLine2}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] text-[#b7c7d8] leading-tight">
                  <span>
                    Friend: <span className="text-[#f4c430] font-semibold">Pico</span> at {friendPlaceLabel}
                    {activeFriend?.place === liveState?.place || (!isLive && activeFriend?.place === activePlaceRaw) ? ' with Cappy' : ''}
                  </span>
                  <span className="text-[#8ea4bc]">
                    · Home door: {activeDoorLabel}
                  </span>
                  {activeCarryingFood && (
                    <span className="text-[#c97f4c]">
                      · Carrying: {activeCarryingFood.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDockOpen((o) => !o)}
              className="min-h-[36px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-[11px] font-medium inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0 touch-manipulation"
            >
              {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              {dockOpen ? 'Hide' : 'Panel'}
            </button>
          </div>

          {/* Row 2: Compact wrapping action bar fitting cleanly inside 360px */}
          <div className="flex items-center flex-wrap gap-1.5 px-3 pb-2 border-b border-[#94b3d6]/12 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDockOpen(true);
                setDockTab('talk');
                pingPresence();
                void fetchTalkHistory();
              }}
              className="min-h-[40px] px-3 rounded-lg border border-[#5fa99c]/55 bg-[#5fa99c]/22 text-[#eef3f8] text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 touch-manipulation"
            >
              Talk
            </button>
            {activeProposalsCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDockOpen(true);
                  setDockTab('learning');
                  pingPresence();
                }}
                className="min-h-[34px] px-2.5 rounded-lg border border-[#c97f4c] bg-[#c97f4c]/25 text-[#fff3e2] text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                Cappy has a question ({activeProposalsCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFocusOverride(null);
                setDockOpen(false);
                setExploreMode(true);
              }}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#c97f4c]/55 bg-[#c97f4c]/20 text-[#eef3f8] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              Explore
            </button>
            {isLive ? (
              <>
                <button
                  type="button"
                  onClick={() => void fetchBackendState(backendUrl, password, false)}
                  aria-label="Refresh backend state"
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveNow()}
                  aria-label="Save memory branch"
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
                <span className="ml-auto text-[10.5px] font-mono text-[#8ea4bc] truncate max-w-[140px]">
                  {clockStr} AST
                </span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  aria-label={running ? 'Pause simulation' : 'Resume simulation'}
                  className="min-w-[34px] min-h-[34px] rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setSpeed((s) => (s === 1 ? 10 : 1))}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] font-mono text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  {speed}x
                </button>
                <button
                  type="button"
                  onClick={handleStep10}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  +10m
                </button>
              </>
            )}
          </div>

          {dockOpen && (
            <>
              <div className="flex items-center flex-wrap gap-1 px-2.5 py-1.5 border-b border-[#94b3d6]/12 shrink-0">
                {(['needs', 'wants', 'learning', 'talk', 'diary', 'places'] as DockTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setDockTab(tab);
                      if (tab === 'talk' || tab === 'learning') pingPresence();
                      if (tab === 'talk') void fetchTalkHistory();
                    }}
                    className={`flex-1 min-w-[50px] min-h-[36px] px-1.5 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap touch-manipulation ${
                      dockTab === tab
                        ? 'bg-[#c97f4c]/22 text-[#eef3f8]'
                        : 'text-[#8ea4bc] hover:text-[#eef3f8]'
                    }`}
                  >
                    {tab === 'learning' && activeProposalsCount > 0
                      ? `Learn (${activeProposalsCount})`
                      : tab === 'learning'
                      ? 'Learn'
                      : tab}
                  </button>
                ))}
              </div>

              <div
                className={
                  dockTab === 'talk'
                    ? 'p-3 flex-1 min-h-0 flex flex-col overflow-hidden'
                    : 'p-3.5 flex-1 min-h-0 overflow-y-auto'
                }
              >
                {actionMsg && (
                  <div className="text-xs text-[#c97f4c] mb-2 shrink-0">{actionMsg}</div>
                )}

            {dockTab === 'needs' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                {(
                  [
                    ['hunger', 'Hunger (fullness)', false],
                    ['energy', 'Energy', false],
                    ['joy', 'Joy', false],
                    ['curiosity', 'Curiosity', false],
                    ['chill', 'Chill', false],
                    ['loneliness', 'Loneliness (pressure)', true],
                    ['boredom', 'Boredom (pressure)', true],
                  ] as const
                ).map(([k, label, isPressure]) => {
                  const val = activeNeeds[k];
                  const fillColor = isPressure
                    ? 'bg-[#c46a6a]'
                    : val < 0.35
                    ? 'bg-[#d49f54]'
                    : 'bg-[#5fa99c]';
                  return (
                    <div key={k}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[#d7e3f0]">{label}</span>
                        <span className="font-mono tabular-nums text-[#8ea4bc]">{val.toFixed(2)}</span>
                      </div>
                      <div className="h-1.5 rounded bg-[#94b3d6]/12 overflow-hidden">
                        <div className={`h-full rounded ${fillColor}`} style={{ width: `${Math.round(val * 100)}%` }} />
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between text-xs pt-1 border-t border-[#94b3d6]/10 sm:border-t-0">
                  <span className="text-[#8ea4bc]">
                    {isLive ? 'Calls today · saved' : 'Local fallback sim · ticks'}
                  </span>
                  <span className="font-mono tabular-nums text-[#eef3f8]">
                    {isLive
                      ? `${liveState.callsToday ?? 0}${liveState.callsCap ? `/${liveState.callsCap}` : ' · no cap'} · ${fmtShortTime(liveState.lastSavedAt)}`
                      : sim.totalTicks}
                  </span>
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-[#94b3d6]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#b7c7d8] min-w-0">
                    <span>
                      Home door: <strong className="text-[#eef3f8]">{activeDoorLabel}</strong>
                    </span>
                    <span className="font-mono text-[11px] text-[#8ea4bc]">
                      Mangoes {activeFoodSummary.mangoes} · Coconuts {activeFoodSummary.coconuts} · Garden {activeFoodSummary.gardenReady} · Melons {activeFoodSummary.melonPatch} · Bowl {activeFoodSummary.homeBowl}
                    </span>
                  </div>
                  {isLive && (
                    <button
                      type="button"
                      onClick={() => void handleRefillBowl()}
                      className="min-h-[34px] px-3 rounded-lg border border-[#5fa99c]/45 bg-[#5fa99c]/16 text-[#eef3f8] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Refill Bowl
                    </button>
                  )}
                </div>
              </div>
            )}

            {dockTab === 'wants' && (
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_168px] gap-4 items-start">
                <div className="divide-y divide-[#94b3d6]/10">
                  {isLive && (
                    <div className="pb-2.5 text-xs space-y-2 text-[#b7c7d8]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="provider-select" className="text-[#8ea4bc] font-medium">
                          Provider
                        </label>
                        <select
                          id="provider-select"
                          value={providerDropdownValue}
                          onChange={(e) => void handleSwitchProvider({ provider: e.target.value })}
                          className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#07121e] text-[#eef3f8] font-mono text-xs cursor-pointer"
                        >
                          <option value="auto">Auto (Gemini → Groq)</option>
                          <option value="gemini">Force Gemini</option>
                          <option value="groq">Force Groq</option>
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="model-select" className="text-[#8ea4bc] font-medium">
                          Model selector
                        </label>
                        <select
                          id="model-select"
                          value={modelDropdownValue}
                          onChange={(e) => void handleSwitchProvider({ model: e.target.value })}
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
                      {(liveState.interests?.length ?? 0) > 0 && (
                        <div>
                          <span className="text-[#8ea4bc]">Interests: </span>
                          {liveState.interests!.join(' · ')}
                        </div>
                      )}
                      {(liveState.likes?.length ?? 0) > 0 && (
                        <div>
                          <span className="text-[#8ea4bc]">Likes: </span>
                          {liveState.likes!.join(' · ')}
                        </div>
                      )}
                      {(liveState.dislikes?.length ?? 0) > 0 && (
                        <div>
                          <span className="text-[#8ea4bc]">Dislikes: </span>
                          {liveState.dislikes!.join(' · ')}
                        </div>
                      )}
                      {liveState.openQuestion && (
                        <div className="text-[#d7e3f0]">
                          <span className="text-[#c97f4c]">Wondering: </span>
                          {liveState.openQuestion}
                        </div>
                      )}
                    </div>
                  )}
                  {isLive && activeWorld?.pendingProposal && (
                    <div className="mb-2.5 p-2.5 rounded-xl border border-[#c97f4c]/55 bg-[#c97f4c]/12 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#c97f4c]">
                        Cappy asks to expand the island
                      </div>
                      <div className="text-xs text-[#eef3f8] leading-snug">
                        {activeWorld.pendingProposal.question}
                      </div>
                      {activeWorld.pendingProposal.description && (
                        <div className="text-[11px] text-[#b7c7d8]">
                          {activeWorld.pendingProposal.description}
                        </div>
                      )}
                      {activeWorld.pendingProposal.status === 'approved' ? (
                        <div className="text-[11px] text-[#5fa99c] font-semibold">
                          Approved — building on Cappy’s next tick!
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleProposalAction('yes')}
                            className="min-h-[34px] px-3.5 rounded-lg bg-[#5fa99c] text-[#07111d] text-xs font-bold cursor-pointer"
                          >
                            Yes, build it
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleProposalAction('no')}
                            className="min-h-[34px] px-3 rounded-lg border border-[#94b3d6]/30 bg-[#102236] text-[#eef3f8] text-xs font-semibold cursor-pointer"
                          >
                            No thanks
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="pb-2.5 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                      Gentle island invites (Cappy chooses yes / no / later)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['gazebo', 'Gazebo', 'Do you feel like going to the Gazebo?'],
                          ['barrel_den', 'Barrel Den', 'Do you feel like going to the Barrel Den for a nap?'],
                          ['boat_dock', 'Pier', 'Do you feel like going to the Pier?'],
                          ['library', 'Library', 'Do you feel like going to the Library?'],
                        ] as Array<[WorldPlaceId, string, string]>
                      ).map(([pid, lbl, prompt]) => (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => void handleSuggestVisit(pid, lbl)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#5fa99c]/40 bg-[#5fa99c]/14 text-[#eef3f8] text-[11px] leading-tight text-left cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                    {isLive && liveState.pendingInvite && (
                      <div className="text-[11px] text-[#c97f4c]">
                        Waiting for reply: “{liveState.pendingInvite.prompt}”
                      </div>
                    )}
                    {isLive && liveState.lastInviteReply && !liveState.pendingInvite && (
                      <div className="text-[11px] text-[#9fb5cb]">
                        Last reply ({getPlaceDisplayName(liveState.lastInviteReply.place)}):{' '}
                        <span className="font-semibold text-[#eef3f8]">
                          {liveState.lastInviteReply.reply}
                        </span>
                      </div>
                    )}
                  </div>
                  {displayActiveWants.length === 0 && (
                    <div className="text-xs text-[#8ea4bc] py-2">
                      No goals or creator asks yet — CAPPYLORD forms them on his own.
                    </div>
                  )}
                  {displayActiveWants.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#eef3f8] truncate">{w.text}</div>
                        <div className="text-xs text-[#8ea4bc] font-mono tabular-nums">
                          {w.kind === 'ask_creator'
                            ? 'Creator request · tap Done when built'
                            : !isBuildQuestBuilt(w)
                            ? 'In progress (not built in world yet)'
                            : w.manualOnly
                            ? 'Manual quest · Viresh only'
                            : `In progress (${w.progress} of ${w.goal})`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleMarkDone(w.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#c97f4c]/20 border border-[#c97f4c]/45 text-xs font-semibold text-[#eef3f8] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Done
                      </button>
                    </div>
                  ))}
                  {verifiedDoneWants.length > 0 && (
                    <div className="pt-2.5 text-xs text-[#8ea4bc]">
                      {verifiedDoneWants.length}{' '}
                      {verifiedDoneWants.length === 1 ? 'proposal done' : 'proposals done'}:{' '}
                      {verifiedDoneWants.map((d) => d.text).join(' · ')}
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-center p-2.5 rounded-xl border border-[#94b3d6]/15 bg-[#06101b]">
                  {drawingImgStage === 'svg' && activeSvg ? (
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSvg)}`}
                      alt="CappyLord drawing"
                      referrerPolicy="no-referrer"
                      onError={() => setDrawingImgStage('cappy_png')}
                      className="w-32 h-32 rounded-lg object-contain bg-[#091524]"
                    />
                  ) : drawingImgStage !== 'emoji' ? (
                    <img
                      src="/cappy.png"
                      alt="CappyLord"
                      onError={() => setDrawingImgStage('emoji')}
                      className="w-32 h-32 rounded-lg object-cover bg-[#091524]"
                    />
                  ) : (
                    <div className="w-32 h-32 rounded-lg bg-[#091524] border border-[#94b3d6]/15 flex flex-col items-center justify-center gap-1 text-center">
                      <span className="text-4xl leading-none" role="img" aria-label="Capybara">
                        🐹
                      </span>
                      <span className="text-[11px] font-bold tracking-wider text-[#eef3f8]">
                        CAPPYLORD
                      </span>
                    </div>
                  )}
                  <div className="text-[11px] text-[#8ea4bc] mt-1.5 text-center">
                    {drawingImgStage === 'svg' && activeSvg ? 'Cappy sketch' : 'CAPPYLORD'}
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'learning' && (
              <LearningBuildingPanel
                isLive={isLive}
                pendingProposal={activeWorld?.pendingProposal || null}
                creatorAsks={activeCreatorAsks}
                builtItems={activeBuiltItems}
                learnedWords={activeLearnedWords}
                recentMemories={activeRecentMemories}
                growth={activeGrowth}
                likes={isLive ? liveState.likes || [] : []}
                dislikes={isLive ? liveState.dislikes || [] : []}
                getPlaceName={(id) =>
                  customPlaces.find((p) => p.id === id)?.name || getPlaceDisplayName(id)
                }
                onProposalAction={(d) => void handleProposalAction(d)}
                onMarkAskDone={(id) => void handleMarkDone(id)}
              />
            )}

            {dockTab === 'talk' && (
              <TalkToCappyPanel
                isLive={isLive}
                isSleeping={activeSleeping}
                creatorStatus={activeCreatorStatus}
                messages={activeTalkMessages}
                notes={activeCreatorNotes}
                placeName={activePlaceName}
                actionLabel={activeActionLabel}
                moodLabel={mood.label}
                needs={activeNeeds}
                friend={activeFriend}
                friendPlaceName={friendPlaceLabel}
                clockStr={clockStr}
                env={activeEnv}
                onSendMessage={handleSendTalkMessage}
                onAddNote={handleAddCreatorNote}
              />
            )}

            {dockTab === 'diary' && (
              <div className="divide-y divide-[#94b3d6]/10">
                {activeDiary.length === 0 && (
                  <div className="text-xs text-[#8ea4bc] py-2">No diary entries recorded yet.</div>
                )}
                {activeDiary.map((entry, idx) => (
                  <div key={`${entry.t}-${idx}`} className="py-2 first:pt-0 last:pb-0 text-xs">
                    <div className="text-[#8ea4bc] font-mono tabular-nums break-words leading-snug">
                      {fmtShortTime(entry.t)} · {getPlaceDisplayName(entry.place)} · {entry.action}
                    </div>
                    <div className="text-[11px] font-mono text-[#c97f4c] break-all">
                      Model: {entry.by || 'system'}
                    </div>
                    <div className="text-[#eef3f8] mt-0.5">{entry.say || '...'}</div>
                    {(entry.learned || entry.reflection) && (
                      <div className="text-[#9fb5cb] mt-0.5">{entry.learned || entry.reflection}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {dockTab === 'places' && (
              <div className="space-y-3">
                <div className="text-xs font-mono text-[#c97f4c]">
                  World size: {worldTotalPlaces} places, {worldTotalThings} things, Map: {worldMapLabel}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setExploreMode(false);
                      setFocusOverride(null);
                    }}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      focusOverride === null
                        ? 'bg-[#c97f4c]/22 border-[#c97f4c]/55 text-[#eef3f8]'
                        : 'bg-[#102236] border-[#94b3d6]/18 text-[#b7c7d8]'
                    }`}
                  >
                    Follow CappyLord
                  </button>
                  {WORLD_PLACE_LIST.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setExploreMode(false);
                        setFocusOverride(p.id);
                      }}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                        focusOverride === p.id
                          ? 'bg-[#c97f4c]/22 border-[#c97f4c]/55 text-[#eef3f8]'
                          : 'bg-[#102236] border-[#94b3d6]/18 text-[#b7c7d8]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  {customPlaces.map((cp) => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => {
                        setExploreMode(false);
                        setFocusOverride(cp.id);
                      }}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                        focusOverride === cp.id
                          ? 'bg-[#5fa99c]/25 border-[#5fa99c]/60 text-[#eef3f8]'
                          : 'bg-[#0e2a2d] border-[#5fa99c]/35 text-[#c9eee8]'
                      }`}
                    >
                      {cp.name}
                    </button>
                  ))}
                </div>
                {customPlaces.length > 0 && (
                  <div className="pt-2 border-t border-[#94b3d6]/12 space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                      Built by Cappy ({customPlaces.length})
                    </div>
                    {customPlaces.map((cp) => (
                      <div key={cp.id} className="text-xs text-[#d7e3f0] flex justify-between gap-2">
                        <span className="truncate">{cp.name}</span>
                        <span className="font-mono text-[11px] text-[#8ea4bc] shrink-0">
                          {cp.createdDate || fmtShortTime(cp.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {(activeWorld?.vocabulary?.length ?? 0) > 0 && (
                  <div className="pt-2 border-t border-[#94b3d6]/12 text-[11px] text-[#9fb5cb]">
                    <span className="text-[#8ea4bc] font-semibold">Words learned: </span>
                    {activeWorld!.vocabulary!.slice(-8).map((v) => v.word).join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>
            </>
          )}
        </section>
      )}

      {/* Connect Modal */}
      {connectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050b13]/90">
          <form
            onSubmit={handleConnectSubmit}
            className="w-full max-w-sm rounded-2xl border border-[#94b3d6]/20 bg-[#0b1827] p-5"
          >
            <div className="flex items-center justify-between gap-3 mb-2">
              <h2 className="text-lg font-bold tracking-[0.06em] text-[#eef3f8]">Connect Backend</h2>
              <button
                type="button"
                onClick={() => setConnectOpen(false)}
                aria-label="Close"
                className="min-w-[36px] min-h-[36px] rounded-lg border border-[#94b3d6]/20 text-[#8ea4bc] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#8ea4bc] mb-4 leading-relaxed">
              Status: <span className="text-[#eef3f8] font-semibold">{statusLabel}</span>. Uses{' '}
              <span className="font-mono">VITE_API_URL</span> or your saved Render URL and stores your password in localStorage only.
            </p>

            <div className="mb-3">
              <label htmlFor="backend-url" className="block text-xs text-[#8ea4bc] mb-1">
                Backend URL
              </label>
              <input
                id="backend-url"
                type="url"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="https://cappy-lord.onrender.com"
                autoComplete="off"
                required
                className="w-full min-h-[44px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#07121e] text-[#eef3f8] text-sm"
              />
            </div>

            <div className="mb-4">
              <label htmlFor="app-password" className="block text-xs text-[#8ea4bc] mb-1">
                App Password
              </label>
              <input
                id="app-password"
                type="password"
                value={draftPw}
                onChange={(e) => setDraftPw(e.target.value)}
                placeholder="APP_PASSWORD from Render"
                autoComplete="current-password"
                required
                className="w-full min-h-[44px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#07121e] text-[#eef3f8] text-sm"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={connecting}
                className="flex-1 min-h-[44px] rounded-lg bg-[#c97f4c] text-[#09131d] text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {connecting ? 'Connecting...' : 'Connect LIVE'}
              </button>
              {isLive && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="min-h-[44px] px-3.5 rounded-lg border border-[#94b3d6]/25 text-xs font-semibold text-[#eef3f8] cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </div>

            {connectError && (
              <div className="mt-3 text-xs text-[#f3c4c4]">{connectError}</div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
