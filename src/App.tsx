import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, FastForward, Pause, Play, RefreshCw, Save, X } from 'lucide-react';
import { WavelandCanvas } from './components/WavelandCanvas';
import { FileVault } from './components/FileVault';
import {
  PLACES,
  PLACE_LABELS,
  createInitialSim,
  formatClock,
  getMood,
  stepSim,
  type Needs,
  type PlaceId,
  type SimState,
} from './lib/cappySim';

type ViewMode = 'world' | 'files';
type DockTab = 'needs' | 'wants' | 'diary' | 'places';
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
  lido_beach: 'Lido Beach',
  market: 'Market',
  food_court: 'Food Court',
  mango_tree: 'Mango Tree',
  library: 'Library',
  arcade: 'Arcade',
  gym: 'Gym',
  music_corner: 'Music Corner',
  garden: 'Garden',
  boat_dock: 'Boat Dock',
  lookout: 'Lookout',
  // Legacy fallback names
  beach: 'Lido Beach',
  doubles_stand: 'Food Court',
  codex_temple: 'Lookout',
  train_station: 'Boat Dock',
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

function toPlaceId(value?: string | null): PlaceId {
  if (value && (PLACES as string[]).includes(value)) {
    return value as PlaceId;
  }
  const map: Record<string, PlaceId> = {
    lido_beach: 'beach',
    food_court: 'doubles_stand',
    mango_tree: 'pond',
    arcade: 'library',
    gym: 'train_station',
    music_corner: 'codex_temple',
    garden: 'pond',
    boat_dock: 'beach',
    lookout: 'codex_temple',
  };
  return map[value || ''] || 'pond';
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

function isSafeSvgString(raw?: string | null): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (s.length < 40 || s.length > 2000) return false;
  if (!/^<svg[\s>]/i.test(s) || !/<\/svg>\s*$/i.test(s)) return false;
  const blocked =
    /<\s*(script|foreignObject|iframe|object|embed|link|style|image|feImage)\b|\bon[a-z]+\s*=|\b(xlink:)?href\s*=|\bsrc\s*=|javascript:|data:|https?:\/\/|@import|url\s*\(|<!ENTITY|<!DOCTYPE/i;
  return !blocked.test(s);
}

function fmtHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export default function App() {
  const [view, setView] = useState<ViewMode>('world');
  const [sim, setSim] = useState<SimState>(() => createInitialSim());
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<1 | 10>(1);
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('needs');
  const [focusOverride, setFocusOverride] = useState<PlaceId | null>(null);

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
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

  // Unified view model (LIVE backend wins 100% when connected)
  const isLive = mode === 'live' && liveState !== null;
  const activePlace: PlaceId = isLive ? toPlaceId(liveState.place) : sim.place;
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
  const activePlaceName = isLive ? getPlaceDisplayName(liveState.place) : PLACE_LABELS[sim.place];
  const activeActionLabel = isLive
    ? activeSleeping
      ? 'Night sleep'
      : liveState.phase === 'walking' && liveState.target
      ? `Walking to ${getPlaceDisplayName(liveState.target)}`
      : liveState.action || 'idle'
    : activeSleeping
    ? 'Night sleep'
    : sim.action || 'idle';
  const activeSay = isLive ? liveState.say || '...' : sim.lastSay;
  const activeWants: BackendWant[] = isLive ? liveState.wants || [] : sim.wants;
  const activeDoneWants: BackendWant[] = isLive ? liveState.doneWants || [] : sim.doneWants;
  const activeDiary: BackendDiaryEntry[] = isLive ? liveState.last10Diary || [] : sim.diary;
  const activeSvg = isLive
    ? isSafeSvgString(liveState.latestDrawing?.svg)
      ? liveState.latestDrawing?.svg || null
      : null
    : sim.latestSvg;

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
  const modelPillLabel = isLive
    ? rawProviderMode === 'auto'
      ? `Provider: Auto · ${activeProviderName} · ${activeModelName}`
      : `Provider: ${activeProviderName} · ${activeModelName}`
    : null;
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
        <WavelandCanvas
          place={activePlace}
          isSleeping={activeSleeping}
          moodScore={mood.score}
          trinidadHour={trinidadHour}
          focusOverride={focusOverride}
        />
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

      {/* Collapsible Bottom Dock */}
      {view === 'world' && (
        <section
          className={`fixed left-1/2 -translate-x-1/2 bottom-0 sm:bottom-4 z-20 w-full sm:w-[min(920px,94vw)] bg-[#0b1827]/95 border border-[#94b3d6]/16 sm:rounded-2xl rounded-t-2xl transition-transform duration-200 ease-out ${
            dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-60px)]'
          }`}
        >
          <div className="flex items-center justify-between gap-3 px-4 h-[60px] border-b border-[#94b3d6]/12">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-mono text-sm text-[#c97f4c] shrink-0">{mood.face}</span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#eef3f8] truncate">
                  {activePlaceName} · {activeActionLabel}
                </div>
                <div className="text-xs text-[#8ea4bc] truncate">
                  {statusLabel}
                  {modelPillLabel ? ` · ${modelPillLabel}` : ''} · {clockStr} AST · {activeSay}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isLive ? (
                <>
                  <button
                    type="button"
                    onClick={() => void fetchBackendState(backendUrl, password, false)}
                    aria-label="Refresh backend state"
                    className="min-w-[38px] min-h-[38px] rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] inline-flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveNow()}
                    aria-label="Save memory branch"
                    className="min-w-[38px] min-h-[38px] rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] inline-flex items-center justify-center cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setRunning((r) => !r)}
                    aria-label={running ? 'Pause simulation' : 'Resume simulation'}
                    className="min-w-[38px] min-h-[38px] rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] inline-flex items-center justify-center cursor-pointer"
                  >
                    {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeed((s) => (s === 1 ? 10 : 1))}
                    className="min-h-[38px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] font-mono text-xs cursor-pointer whitespace-nowrap"
                  >
                    {speed}x
                  </button>
                  <button
                    type="button"
                    onClick={handleStep10}
                    className="min-h-[38px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    +10m
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDockOpen((o) => !o)}
                className="min-h-[38px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                {dockOpen ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 px-3 py-2 border-b border-[#94b3d6]/12">
            {(['needs', 'wants', 'diary', 'places'] as DockTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setDockTab(tab);
                  if (!dockOpen) setDockOpen(true);
                }}
                className={`flex-1 min-h-[36px] rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  dockTab === tab
                    ? 'bg-[#c97f4c]/20 text-[#eef3f8]'
                    : 'text-[#8ea4bc] hover:text-[#eef3f8]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="p-4 max-h-56 overflow-y-auto">
            {actionMsg && (
              <div className="text-xs text-[#c97f4c] mb-2">{actionMsg}</div>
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
                  {activeWants.length === 0 && (
                    <div className="text-xs text-[#8ea4bc] py-2">
                      No goals or creator asks yet — CAPPYLORD forms them on his own.
                    </div>
                  )}
                  {activeWants.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#eef3f8] truncate">{w.text}</div>
                        <div className="text-xs text-[#8ea4bc] font-mono tabular-nums">
                          {w.kind === 'ask_creator'
                            ? 'Creator request · tap Done when built'
                            : w.manualOnly
                            ? 'Manual quest · Viresh only'
                            : `${w.progress} / ${w.goal}`}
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
                  {activeDoneWants.length > 0 && (
                    <div className="pt-2.5 text-xs text-[#8ea4bc]">
                      Done: {activeDoneWants.map((d) => d.text).join(' · ')}
                    </div>
                  )}
                </div>

                {activeSvg && (
                  <div className="flex flex-col items-center p-2 rounded-xl border border-[#94b3d6]/15 bg-[#06101b]">
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSvg)}`}
                      alt="CappyLord drawing"
                      referrerPolicy="no-referrer"
                      className="w-32 h-32 rounded-lg"
                    />
                    <div className="text-[11px] text-[#8ea4bc] mt-1.5">Rendered via img data URI</div>
                  </div>
                )}
              </div>
            )}

            {dockTab === 'diary' && (
              <div className="divide-y divide-[#94b3d6]/10">
                {activeDiary.length === 0 && (
                  <div className="text-xs text-[#8ea4bc] py-2">No diary entries recorded yet.</div>
                )}
                {activeDiary.map((entry, idx) => (
                  <div key={`${entry.t}-${idx}`} className="py-2 first:pt-0 last:pb-0 text-xs">
                    <div className="text-[#8ea4bc] font-mono tabular-nums">
                      {fmtShortTime(entry.t)} · {getPlaceDisplayName(entry.place)} · {entry.action} · {entry.by || 'system'}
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
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFocusOverride(null)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                    focusOverride === null
                      ? 'bg-[#c97f4c]/22 border-[#c97f4c]/55 text-[#eef3f8]'
                      : 'bg-[#102236] border-[#94b3d6]/18 text-[#b7c7d8]'
                  }`}
                >
                  Follow CappyLord
                </button>
                {PLACES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setFocusOverride(p)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                      focusOverride === p
                        ? 'bg-[#c97f4c]/22 border-[#c97f4c]/55 text-[#eef3f8]'
                        : 'bg-[#102236] border-[#94b3d6]/18 text-[#b7c7d8]'
                    }`}
                  >
                    {PLACE_LABELS[p]}
                  </button>
                ))}
              </div>
            )}
          </div>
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
