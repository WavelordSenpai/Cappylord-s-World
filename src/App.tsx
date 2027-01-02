import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Anchor,
  Car,
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  FastForward,
  Music2,
  Pause,
  Plane,
  Play,
  RefreshCw,
  Save,
  Send,
  SlidersHorizontal,
  Train,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { WavelandCanvas, type ExploreJoystick, type ExploreJumpTarget } from './components/WavelandCanvas';
import { FileVault } from './components/FileVault';
import { Minimap } from './components/Minimap';
import { AdminPanel, type CleanSlateBackupResult, type CreatorLogEntry } from './components/AdminPanel';
import { ObservePanel } from './components/ObservePanel';
import { MusicStudioModal } from './components/MusicStudioModal';
import { ambientAudio } from './lib/ambientAudio';
import {
  decodeSharedSongParam,
  deleteLocalStudioSong,
  loadLocalStudioSongs,
  mergeSongBuckets,
  saveLocalStudioSong,
  type SongOwnerBucket,
  type StudioInstrument,
  type StudioSong,
} from './lib/studioStorage';
import {
  LearningBuildingPanel,
  TalkToCappyPanel,
  type AskActionResult,
  type BuiltItem,
  type CreatorAskItem,
  type CreatorNoteItem,
  type GrowthSummary,
  type LearnedWordItem,
  type SavedMemoryItem,
  type TalkMessageItem,
} from './components/LearningAndTalkPanels';
import {
  TRAVEL_PLACE_LIST,
  WORLD_PLACE_LIST,
  getWorldRegionForPlace,
  resolveWorldPlace,
  toWorldPlaceId,
  type CityDoorsState,
  type FoodSummaryCounts,
  type FriendStateData,
  type LiveTelemetrySnapshot,
  type NpcAgentData,
  type NpcDialogueLine,
  type TravelMode,
  type TravelStateData,
  type WorldEnvData,
  type WorldPlaceId,
  type WorldRegion,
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
type DockTab = 'needs' | 'wants' | 'learning' | 'talk' | 'diary' | 'places' | 'observe' | 'admin';
type ConnectionMode = 'fallback' | 'live';
type AuthRole = 'none' | 'admin' | 'guest';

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
  friends?: FriendStateData[];
  travel?: TravelStateData | null;
  travelModes?: TravelMode[];
  cityDoors?: CityDoorsState;
  npcs?: NpcAgentData[];
  recentNpcDialogue?: NpcDialogueLine[];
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
  pendingAsksCount?: number;
  openAsksCount?: number;
  skippedAsksCount?: number;
  doneAsksCount?: number;
  allAsksCount?: number;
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
    openrouter?: { calls?: number; ok?: number; errors?: number; consecutiveTimeouts?: number; cooldownUntilMs?: number; cooldownReason?: string | null };
    cerebras?: { calls?: number; ok?: number; errors?: number };
    mistral?: { calls?: number; ok?: number; errors?: number; payOnly?: boolean; workingFreeModel?: string | null; disabledReason?: string | null };
  };
  providerConnections?: { cerebras?: boolean; mistral?: boolean };
  openRouterCooldownUntilMs?: number;
  openRouterCooldownReason?: string | null;
  mistralPayOnly?: boolean;
  mistralWorkingFreeModel?: string | null;
  mistralDisabledReason?: string | null;
  hasGeminiKey?: boolean;
  hasGroqKey?: boolean;
  hasOpenRouterKey?: boolean;
  hasCerebrasKey?: boolean;
  hasMistralKey?: boolean;
  hasGrokKey?: boolean;
  keyNamesPresent?: string[];
  currentModel?: string;
  lastModel?: string | null;
  lastAnsweredAt?: string | null;
  lastFallbackReason?: string | null;
  lastAttempts?: Array<{ provider: string; model: string; keyName?: string; ok: boolean; status: number; ms?: number; error?: string }>;
  modelStats?: Record<string, { calls?: number; ok?: number; errors?: number; retiredDate?: string | null }>;
  availableModels?: string[];
  availableGroqModels?: string[];
  autoGroqModels?: string[];
  availableOpenRouterModels?: string[];
  autoOpenRouterModels?: string[];
  availableCerebrasModels?: string[];
  availableMistralModels?: string[];
  emailsToday?: number;
  emailsCap?: number;
  fakeBrain?: boolean;
  viewerRole?: 'admin' | 'guest';
  characterSheet?: string[];
  adminLogs?: string[];
  creatorLog?: CreatorLogEntry[];
  unreadCreatorLogCount?: number;
  lastError?: string | null;
  lastSavedAt?: string;
  lastSaveOk?: boolean;
  studioSongs?: { cappy?: StudioSong[]; visitor?: StudioSong[] };
  passports?: Array<{ placeId: string; name: string; country: string; mode: string; stampText: string; t: string }>;
  souvenirs?: Array<{ id: string; name: string; placeId: string; country: string; description: string; t: string }>;
  travelJournal?: Array<{ placeId: string; name: string; country: string; text: string; mode: string; t: string }>;
  jetLagged?: boolean;
  fullBelly?: boolean;
  missedLastTrain?: boolean;
  coins?: number;
  behaviorChoicesLog?: Array<{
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
  }>;
  moderationTrend?: {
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
  } | null;
  artPieces?: Array<{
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
  }>;
  museumGallery?: { shelvesCount: number; items: Array<{ id: string; title: string; medium: string; surface?: string; placement: 'museum' | 'doorstep' }> };
  npcDiscovery?: import('./components/AdminPanel').NpcDiscoverySummary | null;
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
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'llama-3.1-8b-instant',
];

const OPENROUTER_MODEL_OPTIONS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3.5-lightning:free',
];

const CEREBRAS_MODEL_OPTIONS = ['llama-3.3-70b'];

const MISTRAL_MODEL_OPTIONS = [
  'mistral-small-3.1-24b-instruct-2503',
  'mistral-tiny',
  'mistral-small',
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
  music_corner: 'Music Studio',
  garden: 'Garden',
  boat_dock: 'Pier',
  lookout: 'Cliff',
  home: 'Home',
  city_streets: 'City Streets',
  city_shops: 'City Shops',
  city_cafe: 'City Cafe',
  city_restaurant: 'Harbour Bistro',
  city_nightclub: 'Club Tide Nightclub',
  city_taxi: 'Taxi Stand',
  city_street_food: 'Street Food Stall',
  city_photo_booth: 'Photo Booth',
  city_busker: 'Busker Corner',
  city_souvenir_shop: 'Souvenir Shop',
  city_hotel: 'Harbour Hotel',
  // Legacy fallback names map cleanly to City Life Island / Home spots
  arcade: 'Gazebo',
  gym: 'Barrel Den',
  beach: 'Beach',
  cliff: 'Cliff',
  pier: 'Pier',
  palm_grove: 'Palm Grove',
  doubles_stand: 'Food Court',
  codex_temple: 'Cliff',
  train_station: 'Pier',
  city: 'City Streets',
  harbor_city: 'City Streets',
  street_food: 'Street Food Stall',
  photo_booth: 'Photo Booth',
  busker: 'Busker Corner',
  souvenir_shop: 'Souvenir Shop',
  hotel: 'Harbour Hotel',
  beach_country: 'Costa Azul',
  mountain_country: 'Andes Ridge',
  snow_country: 'Frosthaven',
  costa_azul: 'Costa Azul',
  andes_ridge: 'Andes Ridge',
  frosthaven: 'Frosthaven',
};

function getPlaceDisplayName(value?: string | null): string {
  if (!value) return 'Pond';
  if (WORLD_PLACE_LABELS[value]) return WORLD_PLACE_LABELS[value];
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const STORE_URL_KEY = 'cappylord_backend_url';
const STORE_LEGACY_URL_KEY = 'cappylord_render_url';
const STORE_ADMIN_PASSPORT_KEY = 'cappy_admin_passport';
const STORE_LEGACY_PW_KEY = 'cappylord_app_pw';
const STORE_GUEST_NAME_KEY = 'cappy_guest_name';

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
  const [exploreJump, setExploreJump] = useState<ExploreJumpTarget | null>(null);
  const joystickRef = useRef<ExploreJoystick>({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerRef = useRef<number | null>(null);
  const [telemetry, setTelemetry] = useState<LiveTelemetrySnapshot | null>(null);
  const lastTelemetryPostRef = useRef<number>(0);

  // Auth & Backend connection state
  const [authRole, setAuthRole] = useState<AuthRole>(() => {
    const savedPassport = readStorage(STORE_ADMIN_PASSPORT_KEY) || readStorage(STORE_LEGACY_PW_KEY);
    if (savedPassport) return 'admin';
    const savedGuest = readStorage(STORE_GUEST_NAME_KEY);
    if (savedGuest) return 'guest';
    return 'none';
  });
  const [guestName, setGuestName] = useState<string>(() => readStorage(STORE_GUEST_NAME_KEY) || '');
  const [mode, setMode] = useState<ConnectionMode>('fallback');
  const [backendUrl, setBackendUrl] = useState<string>(() => getInitialBackendUrl());
  const [passport, setPassport] = useState<string>(
    () => readStorage(STORE_ADMIN_PASSPORT_KEY) || readStorage(STORE_LEGACY_PW_KEY)
  );
  const adminTokenRef = useRef<string>('');
  const [liveState, setLiveState] = useState<BackendState | null>(null);
  const [connectOpen, setConnectOpen] = useState<boolean>(() => {
    const savedPassport = readStorage(STORE_ADMIN_PASSPORT_KEY) || readStorage(STORE_LEGACY_PW_KEY);
    const savedGuest = readStorage(STORE_GUEST_NAME_KEY);
    return !savedPassport && !savedGuest;
  });
  const [authChoice, setAuthChoice] = useState<'pick' | 'admin' | 'guest'>('pick');
  const [draftUrl, setDraftUrl] = useState<string>(() => getInitialBackendUrl());
  const [draftPw, setDraftPw] = useState<string>('');
  const [draftGuestName, setDraftGuestName] = useState<string>(() => readStorage(STORE_GUEST_NAME_KEY) || '');
  const [showUrlField, setShowUrlField] = useState<boolean>(() => !getInitialBackendUrl());
  const [connectError, setConnectError] = useState<string>('');
  const [connecting, setConnecting] = useState(false);
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string>('');
  const [lastBackup, setLastBackup] = useState<CleanSlateBackupResult | null>(null);
  const [localTalk, setLocalTalk] = useState<TalkMessageItem[]>([]);
  const [localNotes, setLocalNotes] = useState<CreatorNoteItem[]>([]);
  const [drawingImgStage, setDrawingImgStage] = useState<'svg' | 'cappy_png' | 'emoji'>('svg');
  const [highlightedBuildId, setHighlightedBuildId] = useState<string | null>(null);
  const [previewProviderMode, setPreviewProviderMode] = useState<string>(() => readStorage('cappy_preview_model') || 'auto');
  const [previewProviderConnections, setPreviewProviderConnections] = useState<{ cerebras: boolean; mistral: boolean }>({
    cerebras: false,
    mistral: true,
  });

  // Music Studio state (separate Cappy vs Visitor saves + shareable ?song= links)
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioInstrument, setStudioInstrument] = useState<StudioInstrument>('piano');
  const [cappySongs, setCappySongs] = useState<StudioSong[]>(() => loadLocalStudioSongs().cappy);
  const [visitorSongs, setVisitorSongs] = useState<StudioSong[]>(() => loadLocalStudioSongs().visitor);
  const [sharedSong, setSharedSong] = useState<StudioSong | null>(null);
  const sharedSongCheckedRef = useRef(false);
  const [ambientOn, setAmbientOn] = useState(false);
  const [travelMode, setTravelMode] = useState<TravelMode>('plane');
  const [travelBusy, setTravelBusy] = useState(false);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [selectedNpcId, setSelectedNpcId] = useState<string>('dj_nova');
  const [npcDraftText, setNpcDraftText] = useState<string>('');
  const [npcReplyBusy, setNpcReplyBusy] = useState<boolean>(false);
  const [doorBusy, setDoorBusy] = useState<string>('');
  const [taxiBusy, setTaxiBusy] = useState<boolean>(false);
  const [dismissedLandingAck, setDismissedLandingAck] = useState<string>('');
  const [localCityDoors, setLocalCityDoors] = useState<CityDoorsState>({
    nightclubOpen: true,
    restaurantOpen: true,
    shopsOpen: true,
    hotelOpen: false,
  });

  const modeRef = useRef<ConnectionMode>(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const askMutationEpochRef = useRef(0);

  const buildAuthHeaders = useCallback(
    (
      roleOverride?: AuthRole,
      passportOverride?: string,
      guestOverride?: string,
      extra?: Record<string, string>
    ): Record<string, string> => {
      const headers: Record<string, string> = { ...(extra || {}) };
      const effectiveRole = roleOverride ?? authRole;
      if (effectiveRole === 'admin') {
        if (adminTokenRef.current) {
          headers.Authorization = `Bearer ${adminTokenRef.current}`;
        }
        const activePass = passportOverride ?? passport;
        if (activePass) {
          headers['x-admin-passport'] = activePass;
        }
      } else if (effectiveRole === 'guest') {
        const gName = (guestOverride ?? guestName).trim();
        if (gName) headers['x-guest-name'] = gName;
      }
      return headers;
    },
    [authRole, passport, guestName]
  );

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
    async (
      rawUrl: string,
      role: AuthRole,
      rawPassport: string,
      rawGuestName: string,
      fromModal: boolean
    ): Promise<boolean> => {
      const cleanUrl = normalizeBackendUrl(rawUrl);
      if (!cleanUrl || !isValidHttpUrl(cleanUrl)) {
        if (fromModal) setConnectError('Enter a valid https:// backend URL.');
        return false;
      }

      if (fromModal) {
        setConnecting(true);
        setConnectError('');
      }

      try {
        let activePassport = rawPassport.trim();
        let activeGuest = rawGuestName.trim();

        if (role === 'admin') {
          if (!activePassport && !adminTokenRef.current) {
            if (fromModal) setConnectError('Enter your Admin passport.');
            return false;
          }
          if (!adminTokenRef.current && activePassport) {
            const authRes = await fetch(`${cleanUrl}/api/auth/admin`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ passport: activePassport }),
            });
            if (authRes.status === 401) {
              adminTokenRef.current = '';
              writeStorage(STORE_ADMIN_PASSPORT_KEY, '');
              writeStorage(STORE_LEGACY_PW_KEY, '');
              setPassport('');
              setAuthRole('none');
              setMode('fallback');
              setLiveState(null);
              setConnectError('Wrong Admin passport.');
              if (fromModal) setConnectOpen(true);
              return false;
            }
            if (authRes.status === 429) {
              setConnectError('Too many attempts. Wait 15 minutes.');
              if (fromModal) setConnectOpen(true);
              return false;
            }
            if (authRes.ok) {
              const authData = (await authRes.json()) as { token?: string };
              if (authData.token) adminTokenRef.current = authData.token;
            }
          }
        } else if (role === 'guest') {
          if (!activeGuest) activeGuest = 'Friend';
          const guestRes = await fetch(`${cleanUrl}/api/auth/guest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ guest_name: activeGuest }),
          }).catch(() => null);
          if (guestRes && guestRes.ok) {
            const gJson = (await guestRes.json()) as { guestName?: string };
            if (gJson.guestName) activeGuest = gJson.guestName;
          }
        }

        const startAskEpoch = askMutationEpochRef.current;
        const res = await fetch(`${cleanUrl}/api/state`, {
          method: 'GET',
          headers: buildAuthHeaders(role, activePassport, activeGuest),
        });

        if (res.status === 401) {
          adminTokenRef.current = '';
          setMode('fallback');
          setLiveState(null);
          setConnectError('Session expired or wrong Admin passport.');
          if (fromModal) setConnectOpen(true);
          return false;
        }

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = (await res.json()) as BackendState;
        writeStorage(STORE_URL_KEY, cleanUrl);
        setBackendUrl(cleanUrl);

        if (role === 'admin' && data.viewerRole === 'admin') {
          if (activePassport) writeStorage(STORE_ADMIN_PASSPORT_KEY, activePassport);
          writeStorage(STORE_GUEST_NAME_KEY, '');
          setPassport(activePassport);
          setAuthRole('admin');
        } else if (role === 'guest') {
          writeStorage(STORE_GUEST_NAME_KEY, activeGuest);
          setGuestName(activeGuest);
          setAuthRole('guest');
        }

        setLiveState((prev) => {
          if (prev && askMutationEpochRef.current !== startAskEpoch) {
            return {
              ...data,
              creatorAsks: prev.creatorAsks,
              wants: prev.wants,
              doneWants: prev.doneWants,
              proposalsCount: prev.proposalsCount,
              pendingAsksCount: prev.pendingAsksCount,
              openAsksCount: prev.openAsksCount,
              skippedAsksCount: prev.skippedAsksCount,
              doneAsksCount: prev.doneAsksCount,
              allAsksCount: prev.allAsksCount,
            };
          }
          return data;
        });
        setMode('live');
        setRunning(false);
        setOfflineSince(null);
        setConnectError('');
        if (fromModal) {
          setActionMsg('');
          setConnectOpen(false);
        }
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
    [buildAuthHeaders]
  );

  // Auto-connect on mount if backend URL + saved Admin passport or Guest name exist
  const autoTriedRef = useRef(false);
  useEffect(() => {
    if (autoTriedRef.current) return;
    autoTriedRef.current = true;
    const url = getInitialBackendUrl();
    const savedPass = readStorage(STORE_ADMIN_PASSPORT_KEY) || readStorage(STORE_LEGACY_PW_KEY);
    const savedGuest = readStorage(STORE_GUEST_NAME_KEY);
    if (url && savedPass) {
      void fetchBackendState(url, 'admin', savedPass, '', false);
    } else if (url && savedGuest) {
      void fetchBackendState(url, 'guest', '', savedGuest, false);
    }
  }, [fetchBackendState]);

  // Poll every 10s when LIVE (works for both Admin and Guest)
  useEffect(() => {
    if (mode !== 'live' || !backendUrl || authRole === 'none') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchBackendState(backendUrl, authRole, passport, guestName, false);
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [mode, backendUrl, authRole, passport, guestName, fetchBackendState]);

  const handleAdminSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const targetUrl = normalizeBackendUrl(draftUrl || backendUrl || getInitialBackendUrl());
    const cleanPass = draftPw.trim();
    if (!cleanPass) {
      setConnectError('Enter your Admin passport.');
      return;
    }
    if (targetUrl && isValidHttpUrl(targetUrl)) {
      await fetchBackendState(targetUrl, 'admin', cleanPass, '', true);
    } else {
      setConnectError('Enter your Render Backend URL above first.');
      setShowUrlField(true);
    }
  };

  const handleGuestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanGuest = draftGuestName.trim().replace(/[^a-zA-Z0-9 ._-]+/g, ' ').trim().slice(0, 28);
    if (!cleanGuest) {
      setConnectError('Enter your name to continue as a Guest.');
      return;
    }
    if (/(viresh|wavelord|creator|admin|owner|developer)/i.test(cleanGuest.replace(/[_.-]+/g, ' '))) {
      setConnectError('Guests cannot use Viresh/Admin names. Tap "I\'m Viresh" if you have the Admin passport.');
      return;
    }
    const targetUrl = normalizeBackendUrl(draftUrl || backendUrl || getInitialBackendUrl());
    writeStorage(STORE_GUEST_NAME_KEY, cleanGuest);
    writeStorage(STORE_ADMIN_PASSPORT_KEY, '');
    writeStorage(STORE_LEGACY_PW_KEY, '');
    adminTokenRef.current = '';
    setPassport('');
    setGuestName(cleanGuest);
    setAuthRole('guest');
    if (dockTab === 'admin') setDockTab('needs');

    if (targetUrl && isValidHttpUrl(targetUrl)) {
      await fetchBackendState(targetUrl, 'guest', '', cleanGuest, true);
    } else {
      setConnectOpen(false);
      setActionMsg(`Entered as Guest: ${cleanGuest} (local preview — add Render URL in Switch to connect live).`);
    }
  };

  const handleLogoutOrSwitch = () => {
    adminTokenRef.current = '';
    writeStorage(STORE_ADMIN_PASSPORT_KEY, '');
    writeStorage(STORE_LEGACY_PW_KEY, '');
    writeStorage(STORE_GUEST_NAME_KEY, '');
    setPassport('');
    setDraftPw('');
    setGuestName('');
    setAuthRole('none');
    setAuthChoice('pick');
    setLiveState(null);
    setMode('fallback');
    setOfflineSince(null);
    setConnectError('');
    setActionMsg('');
    setRunning(true);
    if (dockTab === 'admin') setDockTab('needs');
    setConnectOpen(true);
  };

  const handleStep10 = () => {
    setSim((prev) => {
      let next = prev;
      for (let i = 0; i < 10; i++) next = stepSim(next);
      return next;
    });
  };

  const handleMarkDone = async (id: string, answerText?: string): Promise<AskActionResult> => {
    if (authRole !== 'admin') {
      const msg = 'Only Creator Viresh (Admin) can mark goals done.';
      setActionMsg(msg);
      return { ok: false, error: msg };
    }
    if (mode === 'live' && backendUrl) {
      askMutationEpochRef.current += 1;
      try {
        const res = await fetch(`${backendUrl}/api/want-done`, {
          method: 'POST',
          headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ id, answerText: answerText || '' }),
        });
        if (res.status === 401) {
          setConnectError('Admin passport required');
          setConnectOpen(true);
          return { ok: false, error: 'Admin passport required' };
        }
        if (res.status === 429) {
          setConnectError('Too many attempts');
          setConnectOpen(true);
          return { ok: false, error: 'Too many attempts' };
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
            const msg = 'Not built in world yet — wait until Cappy creates the place.';
            setActionMsg(msg);
            return { ok: false, error: msg };
          }
          throw new Error(errCode);
        }
        const payload = (await res.json().catch(() => ({}))) as {
          saved?: boolean;
          saveError?: string | null;
          creatorAsks?: CreatorAskItem[];
          wants?: BackendWant[];
          doneWants?: BackendWant[];
          proposalsCount?: number;
          pendingAsksCount?: number;
          openAsksCount?: number;
          skippedAsksCount?: number;
          doneAsksCount?: number;
          allAsksCount?: number;
          creatorLog?: CreatorLogEntry[];
        };
        setLiveState((prev) =>
          prev
            ? {
                ...prev,
                creatorAsks: Array.isArray(payload.creatorAsks) ? payload.creatorAsks : prev.creatorAsks,
                wants: Array.isArray(payload.wants) ? payload.wants : prev.wants,
                doneWants: Array.isArray(payload.doneWants) ? payload.doneWants : prev.doneWants,
                proposalsCount: typeof payload.proposalsCount === 'number' ? payload.proposalsCount : prev.proposalsCount,
                pendingAsksCount: typeof payload.pendingAsksCount === 'number' ? payload.pendingAsksCount : prev.pendingAsksCount,
                openAsksCount: typeof payload.openAsksCount === 'number' ? payload.openAsksCount : prev.openAsksCount,
                skippedAsksCount: typeof payload.skippedAsksCount === 'number' ? payload.skippedAsksCount : prev.skippedAsksCount,
                doneAsksCount: typeof payload.doneAsksCount === 'number' ? payload.doneAsksCount : prev.doneAsksCount,
                allAsksCount: typeof payload.allAsksCount === 'number' ? payload.allAsksCount : prev.allAsksCount,
                creatorLog: Array.isArray(payload.creatorLog) ? payload.creatorLog : prev.creatorLog,
              }
            : prev
        );
        setActionMsg(
          payload.saved === false
            ? `Marked done in memory, backup save failed${payload.saveError ? `: ${payload.saveError}` : '.'}`
            : 'Marked done & saved.'
        );
        return { ok: true, saved: payload.saved !== false, saveError: payload.saveError ?? null };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        setActionMsg(`Failed to mark done: ${msg}`);
        return { ok: false, error: msg };
      }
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
    return { ok: true, saved: true };
  };

  const handleSaveAskDraft = async (id: string, draftAnswer: string): Promise<AskActionResult> => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) {
      return { ok: false, error: 'Not connected as Admin' };
    }
    askMutationEpochRef.current += 1;
    try {
      const res = await fetch(`${backendUrl}/api/ask-draft`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, draftAnswer }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: errJson.error || `HTTP ${res.status}` };
      }
      const payload = (await res.json().catch(() => ({}))) as {
        saved?: boolean;
        saveError?: string | null;
        creatorAsks?: CreatorAskItem[];
      };
      setLiveState((prev) => {
        if (!prev) return prev;
        if (Array.isArray(payload.creatorAsks)) {
          return { ...prev, creatorAsks: payload.creatorAsks };
        }
        if (Array.isArray(prev.creatorAsks)) {
          return {
            ...prev,
            creatorAsks: prev.creatorAsks.map((a) => (a.id === id ? { ...a, draftAnswer } : a)),
          };
        }
        return prev;
      });
      return { ok: true, saved: payload.saved !== false, saveError: payload.saveError ?? null };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Request failed' };
    }
  };

  const handleUpdateAskStatus = async (
    id: string,
    status: 'pending' | 'done' | 'skipped',
    answerText?: string
  ): Promise<AskActionResult> => {
    if (authRole !== 'admin') {
      const msg = 'Only Creator Viresh (Admin) can update questions.';
      setActionMsg(msg);
      return { ok: false, error: msg };
    }
    if (mode === 'live' && backendUrl) {
      askMutationEpochRef.current += 1;
      try {
        const res = await fetch(`${backendUrl}/api/ask-status`, {
          method: 'POST',
          headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ id, status, answerText: answerText ?? '' }),
        });
        if (res.status === 401) {
          setConnectError('Admin passport required');
          setConnectOpen(true);
          return { ok: false, error: 'Admin passport required' };
        }
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const payload = (await res.json().catch(() => ({}))) as {
          saved?: boolean;
          saveError?: string | null;
          creatorAsks?: CreatorAskItem[];
          wants?: BackendWant[];
          doneWants?: BackendWant[];
          proposalsCount?: number;
          pendingAsksCount?: number;
          openAsksCount?: number;
          skippedAsksCount?: number;
          doneAsksCount?: number;
          allAsksCount?: number;
          creatorLog?: CreatorLogEntry[];
          talkMessages?: TalkMessageItem[];
        };
        setLiveState((prev) =>
          prev
            ? {
                ...prev,
                creatorAsks: Array.isArray(payload.creatorAsks) ? payload.creatorAsks : prev.creatorAsks,
                wants: Array.isArray(payload.wants) ? payload.wants : prev.wants,
                doneWants: Array.isArray(payload.doneWants) ? payload.doneWants : prev.doneWants,
                proposalsCount: typeof payload.proposalsCount === 'number' ? payload.proposalsCount : prev.proposalsCount,
                pendingAsksCount: typeof payload.pendingAsksCount === 'number' ? payload.pendingAsksCount : prev.pendingAsksCount,
                openAsksCount: typeof payload.openAsksCount === 'number' ? payload.openAsksCount : prev.openAsksCount,
                skippedAsksCount: typeof payload.skippedAsksCount === 'number' ? payload.skippedAsksCount : prev.skippedAsksCount,
                doneAsksCount: typeof payload.doneAsksCount === 'number' ? payload.doneAsksCount : prev.doneAsksCount,
                allAsksCount: typeof payload.allAsksCount === 'number' ? payload.allAsksCount : prev.allAsksCount,
                creatorLog: Array.isArray(payload.creatorLog) ? payload.creatorLog : prev.creatorLog,
                talkMessages: Array.isArray(payload.talkMessages) ? payload.talkMessages : prev.talkMessages,
              }
            : prev
        );
        if (payload.saved === false) {
          setActionMsg(
            `Updated in memory, but backup save failed${payload.saveError ? `: ${payload.saveError}` : '.'}`
          );
        } else {
          setActionMsg(
            status === 'done'
              ? answerText
                ? 'Answer saved & moved to Done.'
                : 'Question moved to Done & saved.'
              : status === 'skipped'
              ? 'Question moved to Skipped & saved.'
              : 'Question moved back to Pending & saved.'
          );
        }
        return { ok: true, saved: payload.saved !== false, saveError: payload.saveError ?? null };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        setActionMsg(`Could not update question: ${msg}`);
        return { ok: false, error: msg };
      }
    }
    const msg = 'Connect LIVE to persist question changes.';
    setActionMsg(msg);
    return { ok: false, error: msg };
  };

  const handleUndoDone = async (id: string): Promise<AskActionResult> => {
    if (authRole !== 'admin') {
      const msg = 'Only Creator Viresh (Admin) can undo done items.';
      setActionMsg(msg);
      return { ok: false, error: msg };
    }
    if (mode === 'live' && backendUrl) {
      askMutationEpochRef.current += 1;
      try {
        const res = await fetch(`${backendUrl}/api/want-undo`, {
          method: 'POST',
          headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ id }),
        });
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        const payload = (await res.json().catch(() => ({}))) as {
          saved?: boolean;
          saveError?: string | null;
          creatorAsks?: CreatorAskItem[];
          wants?: BackendWant[];
          doneWants?: BackendWant[];
          proposalsCount?: number;
          pendingAsksCount?: number;
          openAsksCount?: number;
          skippedAsksCount?: number;
          doneAsksCount?: number;
          allAsksCount?: number;
          creatorLog?: CreatorLogEntry[];
        };
        setLiveState((prev) =>
          prev
            ? {
                ...prev,
                creatorAsks: Array.isArray(payload.creatorAsks) ? payload.creatorAsks : prev.creatorAsks,
                wants: Array.isArray(payload.wants) ? payload.wants : prev.wants,
                doneWants: Array.isArray(payload.doneWants) ? payload.doneWants : prev.doneWants,
                proposalsCount: typeof payload.proposalsCount === 'number' ? payload.proposalsCount : prev.proposalsCount,
                pendingAsksCount: typeof payload.pendingAsksCount === 'number' ? payload.pendingAsksCount : prev.pendingAsksCount,
                openAsksCount: typeof payload.openAsksCount === 'number' ? payload.openAsksCount : prev.openAsksCount,
                skippedAsksCount: typeof payload.skippedAsksCount === 'number' ? payload.skippedAsksCount : prev.skippedAsksCount,
                doneAsksCount: typeof payload.doneAsksCount === 'number' ? payload.doneAsksCount : prev.doneAsksCount,
                allAsksCount: typeof payload.allAsksCount === 'number' ? payload.allAsksCount : prev.allAsksCount,
                creatorLog: Array.isArray(payload.creatorLog) ? payload.creatorLog : prev.creatorLog,
              }
            : prev
        );
        setActionMsg(
          payload.saved === false
            ? `Moved back to Pending in memory, backup save failed${payload.saveError ? `: ${payload.saveError}` : '.'}`
            : 'Moved back to Pending & saved.'
        );
        return { ok: true, saved: payload.saved !== false, saveError: payload.saveError ?? null };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed';
        setActionMsg(`Could not undo: ${msg}`);
        return { ok: false, error: msg };
      }
    }
    setSim((prev) => {
      const idx = prev.doneWants.findIndex((d) => d.id === id);
      if (idx === -1) return prev;
      const doneWants = [...prev.doneWants];
      const [restored] = doneWants.splice(idx, 1);
      return {
        ...prev,
        doneWants,
        wants: [...prev.wants, { ...restored, progress: Math.max(0, restored.goal - 1) }],
      };
    });
    return { ok: true, saved: true };
  };

  const handleSaveNow = async () => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return;
    setActionMsg('Saving...');
    try {
      const res = await fetch(`${backendUrl}/api/save`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg('Saved to memory branch.');
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Save failed.');
    }
  };

  const handleRefillBowl = async () => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return;
    setActionMsg('Refilling Home bowl...');
    try {
      const res = await fetch(`${backendUrl}/api/refill-bowl`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg('Home bowl refilled.');
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Could not refill Home bowl.');
    }
  };

  const handleAdminReset = async (scope: 'guest_chat' | 'needs') => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return;
    setActionMsg(scope === 'needs' ? 'Resetting needs...' : 'Clearing guest messages...');
    try {
      const res = await fetch(`${backendUrl}/api/admin/reset`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ scope }),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg(scope === 'needs' ? 'Needs reset to rested baseline.' : 'Guest chat & notes cleared.');
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Reset failed.');
    }
  };

  const runRescueEndpoint = async (endpoint: string, busyMsg: string, okMsg: string, body?: Record<string, unknown>) => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return;
    setActionMsg(busyMsg);
    try {
      const res = await fetch(`${backendUrl}${endpoint}`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', body ? { 'Content-Type': 'application/json' } : undefined),
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; state?: BackendState; message?: string };
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (data.state) {
        setLiveState(data.state);
      }
      setActionMsg(data.message || okMsg);
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Rescue action failed.');
    }
  };

  const handleRescueCarryHome = () =>
    runRescueEndpoint('/api/admin/rescue/carry-home', 'Carrying Cappy & friends home...', 'Viresh carried Cappy home!');

  const handleRescueGiveCoins = (amount: number, reason: string) =>
    runRescueEndpoint('/api/admin/rescue/give-coins', `Giving +${amount} coins...`, `Gave +${amount} coins.`, { amount, reason });

  const handleRescueFeed = () =>
    runRescueEndpoint('/api/admin/rescue/feed', 'Feeding Cappy...', 'Viresh fed Cappy!');

  const handleRescueWarmRest = () =>
    runRescueEndpoint('/api/admin/rescue/warm-rest', 'Warming & resting Cappy...', 'Cappy is warm and rested.');

  const handleCreateCleanSlateBackup = async (): Promise<CleanSlateBackupResult | null> => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return null;
    setActionMsg('Creating clean-slate backup on GitHub memory branch...');
    try {
      const res = await fetch(`${backendUrl}/api/admin/clean-slate-backup`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return null;
      }
      const data = (await res.json()) as CleanSlateBackupResult;
      if (res.ok && data.ok) {
        setLastBackup(data);
        setActionMsg(`Backup saved to ${data.branch || 'memory'}:${data.path}`);
        return data;
      }
      setActionMsg(data?.error || `Backup failed (HTTP ${res.status}).`);
      return { ok: false, error: data?.error || `Backup failed (HTTP ${res.status}).` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup request failed.';
      setActionMsg(msg);
      return { ok: false, error: msg };
    }
  };

  const handleRestoreCleanSlateBackup = async (
    backupPath: string
  ): Promise<{ ok: boolean; error?: string | null } | null> => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return null;
    setActionMsg(`Restoring from ${backupPath}...`);
    try {
      const res = await fetch(`${backendUrl}/api/admin/clean-slate-restore`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ path: backupPath }),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return null;
      }
      const data = (await res.json()) as { ok: boolean; error?: string | null };
      if (res.ok && data.ok) {
        setActionMsg(`Restored memory from ${backupPath}.`);
        await fetchBackendState(backendUrl, authRole, passport, guestName, false);
        return data;
      }
      setActionMsg(data?.error || `Restore failed (HTTP ${res.status}).`);
      return { ok: false, error: data?.error || `Restore failed (HTTP ${res.status}).` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed.';
      setActionMsg(msg);
      return { ok: false, error: msg };
    }
  };

  const handleTravelTo = async (targetPlace: string, modeOverride?: TravelMode) => {
    const chosenMode = modeOverride || travelMode;
    setExploreMode(false);
    setFocusOverride(null);
    if (liveState?.travel?.active) {
      setActionMsg('Already commuting right now — wait for arrival before booking another trip.');
      return;
    }
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) {
      setActionMsg('Connect LIVE as Admin to book a real-time ticket, or tap View to preview.');
      return;
    }
    setTravelBusy(true);
    setActionMsg(`Booking ${chosenMode} ticket to ${getPlaceDisplayName(targetPlace)}...`);
    try {
      const res = await fetch(`${backendUrl}/api/travel`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ place: targetPlace, mode: chosenMode }),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || payload.ok === false) {
        setActionMsg(payload.error || `Travel failed (HTTP ${res.status}).`);
        return;
      }
      if (ambientOn) {
        ambientAudio.playTravelCue(chosenMode);
      }
      setActionMsg(`Boarded ${chosenMode} toward ${getPlaceDisplayName(targetPlace)}!`);
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Could not reach backend to start travel.');
    } finally {
      setTravelBusy(false);
    }
  };

  const handleToggleCityDoor = async (doorKey: keyof CityDoorsState) => {
    if (mode !== 'live' || !backendUrl) {
      setLocalCityDoors((prev) => ({ ...prev, [doorKey]: !prev[doorKey] }));
      return;
    }
    setDoorBusy(doorKey);
    try {
      const currentVal = Boolean(liveState?.cityDoors?.[doorKey]);
      const res = await fetch(`${backendUrl}/api/city/door`, {
        method: 'POST',
        headers: buildAuthHeaders(authRole, passport, guestName, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ door: doorKey, open: !currentVal }),
      });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; cityDoors?: CityDoorsState; error?: string };
      if (!res.ok || !payload.ok) {
        setActionMsg(payload.error || `Door toggle failed (HTTP ${res.status}).`);
        return;
      }
      if (payload.cityDoors) {
        setLiveState((prev) => (prev ? { ...prev, cityDoors: payload.cityDoors } : prev));
      }
    } catch {
      setActionMsg('Could not toggle City Life door.');
    } finally {
      setDoorBusy('');
    }
  };

  const handleRideTaxi = async (targetPlace: string) => {
    if (liveState?.travel?.active) {
      setActionMsg('Finish the current journey before hailing a taxi.');
      return;
    }
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) {
      setActionMsg('Connect LIVE as Admin to take a Yellow Taxi across City Life Island.');
      return;
    }
    setTaxiBusy(true);
    setActionMsg(`Hailing a Yellow Taxi to ${getPlaceDisplayName(targetPlace)}...`);
    try {
      const res = await fetch(`${backendUrl}/api/city/taxi`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ place: targetPlace }),
      });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; state?: BackendState };
      if (!res.ok || !payload.ok) {
        setActionMsg(payload.error || `Taxi failed (HTTP ${res.status}).`);
        return;
      }
      if (payload.state) {
        setLiveState(payload.state);
      } else {
        await fetchBackendState(backendUrl, authRole, passport, guestName, false);
      }
      setFocusOverride(null);
      setActionMsg(`Taxi arrived at ${getPlaceDisplayName(targetPlace)}.`);
    } catch {
      setActionMsg('Could not reach backend for taxi ride.');
    } finally {
      setTaxiBusy(false);
    }
  };

  const handleTalkToNpc = async (npcId: string, rawMessage: string) => {
    const cleanMsg = rawMessage.trim();
    if (!cleanMsg) return;
    if (mode !== 'live' || !backendUrl) {
      setActionMsg('Connect LIVE to talk with City residents and crew.');
      return;
    }
    setNpcReplyBusy(true);
    try {
      const activeGuest = authRole === 'admin' ? undefined : guestName || 'Friend';
      const res = await fetch(`${backendUrl}/api/npc/talk`, {
        method: 'POST',
        headers: buildAuthHeaders(authRole, passport, activeGuest, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          npcId,
          message: cleanMsg,
          ...(activeGuest ? { guest_name: activeGuest } : {}),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        npcs?: NpcAgentData[];
        recentNpcDialogue?: NpcDialogueLine[];
        reply?: NpcDialogueLine;
      };
      if (!res.ok || !payload.ok) {
        setActionMsg(payload.error || `Could not talk to resident (HTTP ${res.status}).`);
        return;
      }
      setNpcDraftText('');
      setLiveState((prev) =>
        prev
          ? {
              ...prev,
              ...(Array.isArray(payload.npcs) ? { npcs: payload.npcs } : {}),
              ...(Array.isArray(payload.recentNpcDialogue) ? { recentNpcDialogue: payload.recentNpcDialogue } : {}),
            }
          : prev
      );
    } catch {
      setActionMsg('Could not reach City resident right now.');
    } finally {
      setNpcReplyBusy(false);
    }
  };

  const handleSelectNpcFromWorld = useCallback((npcId: string) => {
    setSelectedNpcId(npcId);
    setDockTab('places');
    setDockOpen(true);
  }, []);

  const handleTestEmail = async () => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) {
      setActionMsg('Connect to your live backend as Admin to send a test email.');
      return;
    }
    setActionMsg('Sending test email...');
    try {
      const res = await fetch(`${backendUrl}/api/admin/test-email`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; notifyEmail?: string };
      if (!res.ok || !json.ok) {
        setActionMsg(json.error || `Test email failed (HTTP ${res.status}).`);
        return;
      }
      setActionMsg(`Test email sent to ${json.notifyEmail || 'NOTIFY_EMAIL'}.`);
    } catch {
      setActionMsg('Could not reach backend to send test email.');
    }
  };

  const handleOpenStudio = useCallback((instrument: StudioInstrument = 'piano') => {
    setStudioInstrument(instrument);
    setStudioOpen(true);
    if (modeRef.current === 'live' && backendUrl) {
      fetch(`${backendUrl}/api/studio/songs`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { ok?: boolean; cappy?: StudioSong[]; visitor?: StudioSong[] } | null) => {
          if (!data?.ok) return;
          const merged = mergeSongBuckets(data, loadLocalStudioSongs());
          setCappySongs(merged.cappy);
          setVisitorSongs(merged.visitor);
        })
        .catch(() => {});
    }
  }, [backendUrl]);

  const handleSaveStudioSong = useCallback(
    async (song: StudioSong): Promise<{ ok: boolean; error?: string; song?: StudioSong }> => {
      const bucket: SongOwnerBucket = authRole === 'admin' && song.ownerBucket === 'cappy' ? 'cappy' : 'visitor';
      const normalizedSong: StudioSong = {
        ...song,
        ownerBucket: bucket,
        authorName: bucket === 'cappy' ? 'Cappy' : song.authorName || guestName || 'Visitor',
      };

      // Always save locally so the song works offline / in preview
      saveLocalStudioSong(normalizedSong);
      const localAfter = loadLocalStudioSongs();
      setCappySongs(localAfter.cappy);
      setVisitorSongs(localAfter.visitor);

      if (modeRef.current === 'live' && backendUrl) {
        try {
          const res = await fetch(`${backendUrl}/api/studio/songs`, {
            method: 'POST',
            headers: buildAuthHeaders(authRole, passport, guestName, { 'Content-Type': 'application/json' }),
            body: JSON.stringify(normalizedSong),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            error?: string;
            song?: StudioSong;
            songs?: { cappy?: StudioSong[]; visitor?: StudioSong[] };
          };
          if (res.ok && data.ok) {
            if (data.songs) {
              const merged = mergeSongBuckets(data.songs, loadLocalStudioSongs());
              setCappySongs(merged.cappy);
              setVisitorSongs(merged.visitor);
            }
            return { ok: true, song: data.song || normalizedSong };
          }
          return { ok: true, song: normalizedSong, error: data.error };
        } catch {
          return { ok: true, song: normalizedSong };
        }
      }
      return { ok: true, song: normalizedSong };
    },
    [authRole, backendUrl, buildAuthHeaders, guestName, passport]
  );

  const handleDeleteStudioSong = useCallback(
    async (id: string, bucket: SongOwnerBucket): Promise<void> => {
      if (bucket === 'cappy' && authRole !== 'admin') return;
      deleteLocalStudioSong(id, bucket);
      const localAfter = loadLocalStudioSongs();
      setCappySongs(localAfter.cappy);
      setVisitorSongs(localAfter.visitor);

      if (modeRef.current === 'live' && backendUrl) {
        try {
          const res = await fetch(`${backendUrl}/api/studio/songs/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: buildAuthHeaders(authRole, passport, guestName),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            songs?: { cappy?: StudioSong[]; visitor?: StudioSong[] };
          };
          if (res.ok && data.ok && data.songs) {
            const merged = mergeSongBuckets(data.songs, loadLocalStudioSongs());
            setCappySongs(merged.cappy);
            setVisitorSongs(merged.visitor);
          }
        } catch {
          // already removed locally
        }
      }
    },
    [authRole, backendUrl, buildAuthHeaders, guestName, passport]
  );

  // Sync studio songs whenever liveState refreshes
  useEffect(() => {
    if (!liveState?.studioSongs) return;
    const merged = mergeSongBuckets(liveState.studioSongs, loadLocalStudioSongs());
    setCappySongs(merged.cappy);
    setVisitorSongs(merged.visitor);
  }, [liveState?.studioSongs]);

  // Auto-open Music Studio when someone opens a shared ?song=... link
  useEffect(() => {
    if (sharedSongCheckedRef.current) return;
    sharedSongCheckedRef.current = true;
    try {
      const params = new URLSearchParams(window.location.search);
      const rawParam = params.get('song');
      if (!rawParam) return;
      const decoded = decodeSharedSongParam(rawParam);
      if (decoded) {
        setSharedSong(decoded);
        setStudioInstrument(decoded.primaryInstrument);
        setStudioOpen(true);
        setConnectOpen(false);
        return;
      }
      // Fallback: look up song ID on backend or local storage
      const localBuckets = loadLocalStudioSongs();
      const localFound =
        localBuckets.cappy.find((s) => s.id === rawParam) ||
        localBuckets.visitor.find((s) => s.id === rawParam);
      if (localFound) {
        setSharedSong(localFound);
        setStudioInstrument(localFound.primaryInstrument);
        setStudioOpen(true);
        setConnectOpen(false);
        return;
      }
      const apiBase = getInitialBackendUrl();
      if (apiBase) {
        fetch(`${apiBase}/api/studio/songs/${encodeURIComponent(rawParam)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { ok?: boolean; song?: StudioSong } | null) => {
            if (data?.ok && data.song) {
              setSharedSong(data.song);
              setStudioInstrument(data.song.primaryInstrument);
              setStudioOpen(true);
              setConnectOpen(false);
            }
          })
          .catch(() => {});
      }
    } catch {
      // ignore malformed URL params
    }
  }, []);

  const handleSwitchProvider = async (payload: { provider?: string; model?: string }) => {
    if (authRole !== 'admin') return;
    const target = payload.provider ?? payload.model ?? 'auto';
    const groqModels = liveState?.availableGroqModels?.length ? liveState.availableGroqModels : GROQ_MODEL_OPTIONS;
    const openRouterModels = liveState?.availableOpenRouterModels?.length
      ? liveState.availableOpenRouterModels
      : OPENROUTER_MODEL_OPTIONS;
    const cerebrasModels = liveState?.availableCerebrasModels?.length
      ? liveState.availableCerebrasModels
      : CEREBRAS_MODEL_OPTIONS;
    const mistralModels = liveState?.availableMistralModels?.length
      ? liveState.availableMistralModels
      : MISTRAL_MODEL_OPTIONS;
    const wantsGroq = target === 'groq' || groqModels.includes(target);
    const wantsOpenRouter = target === 'openrouter' || openRouterModels.includes(target);
    const wantsCerebras = target === 'cerebras' || cerebrasModels.includes(target);
    const wantsMistral = target === 'mistral' || mistralModels.includes(target);
    if (mode !== 'live' || !backendUrl) {
      setPreviewProviderMode(target);
      writeStorage('cappy_preview_model', target);
      setActionMsg(`Preview selection set to ${target} (connect live backend to apply on server).`);
      return;
    }
    if (wantsGroq && liveState?.hasGroqKey === false) {
      setActionMsg('No GROQ_API_KEY in Render');
      return;
    }
    if (wantsOpenRouter && liveState?.hasOpenRouterKey === false) {
      setActionMsg('No OPENROUTER_API_KEY in Render');
      return;
    }
    if (wantsCerebras && !(liveState?.providerConnections?.cerebras)) {
      setActionMsg('Cerebras - Disconnected - Setup kept (click Reconnect first).');
      return;
    }
    if (wantsCerebras && liveState?.hasCerebrasKey === false) {
      setActionMsg('No CEREBRAS_API_KEY in Render');
      return;
    }
    if (wantsMistral && (liveState?.mistralPayOnly || liveState?.providerStats?.mistral?.payOnly)) {
      setActionMsg('Mistral is pay-only, no free model.');
      return;
    }
    if (wantsMistral && (liveState?.providerConnections?.mistral ?? true) === false) {
      setActionMsg('Mistral - Disconnected - Setup kept (click Reconnect first).');
      return;
    }
    if (wantsMistral && liveState?.hasMistralKey === false) {
      setActionMsg('No MISTRAL_API_KEY in Render');
      return;
    }

    setActionMsg(`Switching to ${target}...`);
    try {
      const res = await fetch(`${backendUrl}/api/provider`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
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
      const switchData = (await res.json().catch(() => ({}))) as {
        providerMode?: string;
        hasGeminiKey?: boolean;
        hasGroqKey?: boolean;
        hasOpenRouterKey?: boolean;
        hasCerebrasKey?: boolean;
        hasMistralKey?: boolean;
        hasGrokKey?: boolean;
        keyNamesPresent?: string[];
      };
      setLiveState((prev) =>
        prev
          ? {
              ...prev,
              providerMode: switchData.providerMode || target,
              hasGeminiKey: typeof switchData.hasGeminiKey === 'boolean' ? switchData.hasGeminiKey : prev.hasGeminiKey,
              hasGroqKey: typeof switchData.hasGroqKey === 'boolean' ? switchData.hasGroqKey : prev.hasGroqKey,
              hasOpenRouterKey:
                typeof switchData.hasOpenRouterKey === 'boolean' ? switchData.hasOpenRouterKey : prev.hasOpenRouterKey,
              hasCerebrasKey:
                typeof switchData.hasCerebrasKey === 'boolean' ? switchData.hasCerebrasKey : prev.hasCerebrasKey,
              hasMistralKey:
                typeof switchData.hasMistralKey === 'boolean' ? switchData.hasMistralKey : prev.hasMistralKey,
              hasGrokKey: typeof switchData.hasGrokKey === 'boolean' ? switchData.hasGrokKey : prev.hasGrokKey,
              keyNamesPresent: Array.isArray(switchData.keyNamesPresent) ? switchData.keyNamesPresent : prev.keyNamesPresent,
            }
          : prev
      );
      setPreviewProviderMode(target);
      writeStorage('cappy_preview_model', target);
      setActionMsg(`Switched to ${target} — applies on next tick.`);
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Failed to switch provider.');
    }
  };

  const handleToggleProviderConnection = async (provider: 'cerebras' | 'mistral', connected: boolean) => {
    if (authRole !== 'admin') return;
    if (mode !== 'live' || !backendUrl) {
      setPreviewProviderConnections((prev) => ({ ...prev, [provider]: connected }));
      setActionMsg(`${provider === 'cerebras' ? 'Cerebras' : 'Mistral'} ${connected ? 'reconnected' : 'disconnected — setup kept'} (preview).`);
      return;
    }
    try {
      const res = await fetch(`${backendUrl}/api/provider/connection`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ provider, connected }),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setActionMsg(errJson?.error || `HTTP ${res.status}`);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        providerConnections?: { cerebras?: boolean; mistral?: boolean };
        providerMode?: string;
        mistralPayOnly?: boolean;
        mistralDisabledReason?: string | null;
      };
      setLiveState((prev) =>
        prev
          ? {
              ...prev,
              providerConnections: data.providerConnections || prev.providerConnections,
              providerMode: data.providerMode || prev.providerMode,
              mistralPayOnly: typeof data.mistralPayOnly === 'boolean' ? data.mistralPayOnly : prev.mistralPayOnly,
              mistralDisabledReason:
                typeof data.mistralDisabledReason !== 'undefined' ? data.mistralDisabledReason : prev.mistralDisabledReason,
            }
          : prev
      );
      setActionMsg(
        connected
          ? `${provider === 'cerebras' ? 'Cerebras' : 'Mistral'} reconnected (last resort).`
          : `${provider === 'cerebras' ? 'Cerebras' : 'Mistral'} disconnected — setup kept.`
      );
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Failed to update provider connection.');
    }
  };

  const handleTestMistralFree = async () => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) {
      setActionMsg('Connect LIVE to probe Mistral free models on Render.');
      return;
    }
    setActionMsg('Testing Mistral free models (mistral-small-3.1-24b-instruct-2503 -> mistral-tiny -> mistral-small)...');
    try {
      const res = await fetch(`${backendUrl}/api/provider/test-mistral`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
      });
      if (!res.ok) {
        setActionMsg(`Mistral test failed: HTTP ${res.status}`);
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      setActionMsg(data.message || 'Mistral test complete.');
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Mistral test failed.');
    }
  };

  const handleSuggestVisit = async (placeId: WorldPlaceId, label: string) => {
    if (authRole !== 'admin') {
      setActionMsg('Only Creator Viresh (Admin) can send island invites.');
      return;
    }
    if (mode === 'live' && backendUrl) {
      setActionMsg(`Asking Cappy about ${label}...`);
      try {
        const res = await fetch(`${backendUrl}/api/suggest-visit`, {
          method: 'POST',
          headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ place: placeId }),
        });
        if (res.status === 401) {
          setConnectError('Admin passport required');
          setConnectOpen(true);
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setActionMsg(`Invited to ${label} — Cappy will decide yes, no, or later.`);
        await fetchBackendState(backendUrl, authRole, passport, guestName, false);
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
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) return;
    setActionMsg(decision === 'yes' ? 'Approving...' : 'Declining...');
    try {
      const res = await fetch(`${backendUrl}/api/proposal`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action: decision }),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionMsg(
        decision === 'yes'
          ? 'Approved! Cappy will build it on the next tick.'
          : 'Okay — keeping the island as it is.'
      );
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Could not send proposal reply.');
    }
  };

  const handleAdminThingAction = async (payload: {
    action: 'move' | 'rotate' | 'delete' | 'resize';
    id: string;
    x?: number;
    z?: number;
    rotation?: number;
    scale?: number;
  }) => {
    if (authRole !== 'admin' || mode !== 'live' || !backendUrl) {
      setActionMsg('Admin passport required to modify island builds.');
      return;
    }
    setActionMsg(`Applying ${payload.action}...`);
    try {
      const res = await fetch(`${backendUrl}/api/admin/thing-action`, {
        method: 'POST',
        headers: buildAuthHeaders('admin', passport, '', { 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setConnectError('Admin passport required');
        setConnectOpen(true);
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionMsg(data.error || 'Failed to update build.');
        return;
      }
      setActionMsg(`Success: ${payload.action} completed.`);
      await fetchBackendState(backendUrl, authRole, passport, guestName, false);
    } catch {
      setActionMsg('Failed to reach backend.');
    }
  };

  const handleSelectThingFromWorld = useCallback((thingId: string) => {
    setHighlightedBuildId(thingId);
    setDockTab('observe');
    setDockOpen(true);
  }, []);

  const handleSendTalkMessage = async (message: string) => {
    const sendingAsAdmin = authRole === 'admin';
    const activeGuest = sendingAsAdmin ? undefined : guestName || 'Friend';

    if (mode === 'live' && backendUrl) {
      try {
        const res = await fetch(`${backendUrl}/api/talk`, {
          method: 'POST',
          headers: buildAuthHeaders(authRole, passport, activeGuest, { 'Content-Type': 'application/json' }),
          body: JSON.stringify(
            sendingAsAdmin
              ? { message, speaker: 'creator_Viresh' }
              : { message, speaker: 'guest', guest_name: activeGuest }
          ),
        });
        if (res.status === 404) {
          setActionMsg('Backend missing /api/talk — sync & redeploy Render.');
          return;
        }
        if (res.status === 413) {
          setActionMsg('Message too large for server limit (HTTP 413).');
          return { ok: false, warning: 'Message too large (HTTP 413).' };
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as {
          talkMessages?: TalkMessageItem[];
          creatorStatus?: string;
          truncated?: boolean;
          warning?: string | null;
          partsCount?: number;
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
        if (payload.truncated && payload.warning) {
          setActionMsg(`Warning: ${payload.warning}`);
        } else if ((payload.partsCount || 1) > 1) {
          setActionMsg(`Sent full message in ${payload.partsCount} parts — Cappy will read every part.`);
        } else {
          setActionMsg('Sent to Cappy — he will read it on his next tick.');
        }
        void fetchBackendState(backendUrl, authRole, passport, guestName, false);
        return {
          ok: true,
          truncated: Boolean(payload.truncated),
          warning: payload.warning || null,
          partsCount: payload.partsCount || 1,
        };
      } catch {
        setActionMsg('Could not send message.');
        return { ok: false };
      }
    }

    const nowIso = new Date().toISOString();
    const localLimit = sendingAsAdmin ? 20000 : 500;
    const localTruncated = message.length > localLimit;
    const savedText = localTruncated ? message.slice(0, localLimit) : message;
    const warning = localTruncated
      ? `Message truncated (${message.length.toLocaleString()} → ${localLimit.toLocaleString()} chars max).`
      : null;
    setLocalTalk((prev) => [
      ...prev,
      sendingAsAdmin
        ? { id: `lm_${Date.now()}`, from: 'viresh', text: savedText, truncated: localTruncated || undefined, originalLength: localTruncated ? message.length : undefined, t: nowIso }
        : { id: `lm_${Date.now()}`, from: 'guest', guestName: activeGuest, text: savedText, truncated: localTruncated || undefined, originalLength: localTruncated ? message.length : undefined, t: nowIso },
    ]);
    setActionMsg(warning ? `Warning: ${warning}` : 'Saved in local preview (connect LIVE to talk to Cappy).');
    return {
      ok: true,
      truncated: localTruncated,
      warning,
      partsCount: sendingAsAdmin && savedText.length > 4000 ? Math.ceil(savedText.length / 4000) : 1,
    };
  };

  const handleSendMedia = async (
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; error?: string; description?: string }> => {
    const sendingAsAdmin = authRole === 'admin';
    const activeGuest = sendingAsAdmin ? undefined : guestName || 'Friend';

    if (mode === 'live' && backendUrl) {
      const cleanBase = normalizeBackendUrl(backendUrl);
      const endpoint = `${cleanBase}/api/media/ingest`;
      const bodyStr = JSON.stringify(
        sendingAsAdmin
          ? { ...payload, speaker: 'creator_Viresh' }
          : { ...payload, speaker: 'guest', guest_name: activeGuest }
      );
      const payloadKb = Math.max(1, Math.round(bodyStr.length / 1024));
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 60_000);
      console.log('[MediaPipeline] Uploading', { endpoint, kind: payload.kind, payloadKb });
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: buildAuthHeaders(authRole, passport, activeGuest, { 'Content-Type': 'application/json' }),
          body: bodyStr,
          signal: controller.signal,
        });
        const rawText = await res.text();
        let data: {
          ok?: boolean;
          error?: string;
          description?: string;
          visionOk?: boolean;
          visionModel?: string | null;
          talkMessages?: TalkMessageItem[];
        } = {};
        if (rawText) {
          try {
            data = JSON.parse(rawText) as typeof data;
          } catch {
            data = { ok: false, error: `Non-JSON response (HTTP ${res.status}): ${rawText.slice(0, 140)}` };
          }
        }
        if (!res.ok || !data.ok) {
          console.error('[MediaPipeline] Server error', {
            endpoint,
            status: res.status,
            statusText: res.statusText,
            payloadKb,
            response: data,
          });
          const specificError =
            res.status === 413
              ? `HTTP 413: Attachment too large (${payloadKb} KB). Try a smaller image.`
              : res.status === 404
              ? `HTTP 404: /api/media/ingest not found on ${cleanBase} — redeploy backend.`
              : res.status === 503
              ? `HTTP 503: ${data.error || 'Backend still starting — retry in a few seconds.'}`
              : data.error || `HTTP ${res.status} ${res.statusText || ''}`.trim();
          return { ok: false, error: specificError };
        }
        console.log('[MediaPipeline] Upload OK', {
          endpoint,
          payloadKb,
          visionOk: data.visionOk,
          visionModel: data.visionModel,
        });
        if (Array.isArray(data.talkMessages)) {
          setLiveState((prev) =>
            prev ? { ...prev, talkMessages: data.talkMessages } : prev
          );
        }
        setActionMsg(
          data.visionOk === false
            ? 'Media saved to Creator Log (vision unavailable — check backend logs).'
            : 'Media analyzed & saved to Cappy’s memory + Talk.'
        );
        void fetchBackendState(cleanBase, authRole, passport, guestName, false);
        return { ok: true, description: data.description };
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const errMsg = err instanceof Error ? err.message : String(err);
        console.error('[MediaPipeline] Request failed', {
          endpoint,
          kind: payload.kind,
          payloadKb,
          isAbort,
          errorName: err instanceof Error ? err.name : typeof err,
          errorMessage: errMsg,
          error: err,
        });
        if (isAbort) {
          return {
            ok: false,
            error: `Upload timed out after 60s (${payloadKb} KB to ${endpoint}).`,
          };
        }
        return {
          ok: false,
          error: `Could not reach ${endpoint} (${errMsg || 'network/CORS error'}). Check backend deploy & ALLOWED_ORIGIN.`,
        };
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    const nowIso = new Date().toISOString();
    const kind = String(payload.kind || 'media');
    const caption = typeof payload.caption === 'string' && payload.caption.trim() ? payload.caption.trim() : `Attached ${kind}`;
    const previewDesc =
      kind === 'video_frames'
        ? `Extracted ${Array.isArray(payload.frames) ? payload.frames.length : 0} video frames (connect LIVE for Gemini Vision analysis).`
        : kind === 'audio'
        ? 'Audio clip queued locally (connect LIVE for separate transcription).'
        : 'Media queued locally (connect LIVE for Vision→Text Bridge & persistent Creator Log).';
    setLocalTalk((prev) => [
      ...prev,
      {
        id: `lmed_${Date.now()}`,
        from: sendingAsAdmin ? 'viresh' : 'guest',
        guestName: activeGuest,
        text: `[${kind.toUpperCase()}] ${caption}`,
        mediaKind: kind,
        mediaDescription: previewDesc,
        t: nowIso,
      },
    ]);
    return { ok: true, description: previewDesc };
  };

  const handleSearchCreatorLog = async (params: {
    q: string;
    kind: string;
    status: string;
  }): Promise<CreatorLogEntry[]> => {
    if (mode !== 'live' || !backendUrl || authRole !== 'admin') {
      return [];
    }
    try {
      const qs = new URLSearchParams({
        q: params.q || '',
        kind: params.kind || 'all',
        status: params.status || 'all',
      });
      const res = await fetch(`${backendUrl}/api/admin/log?${qs.toString()}`, {
        headers: buildAuthHeaders(authRole, passport, undefined),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { entries?: CreatorLogEntry[] };
      return Array.isArray(data.entries) ? data.entries : [];
    } catch {
      return [];
    }
  };

  const handleAddCreatorNote = async (type: 'note' | 'reminder' | 'guest_note', text: string) => {
    const sendingAsAdmin = authRole === 'admin';
    const activeGuest = sendingAsAdmin ? undefined : guestName || 'Friend';

    if (mode === 'live' && backendUrl) {
      try {
        const res = await fetch(`${backendUrl}/api/note`, {
          method: 'POST',
          headers: buildAuthHeaders(authRole, passport, activeGuest, { 'Content-Type': 'application/json' }),
          body: JSON.stringify(
            sendingAsAdmin
              ? { type, text, speaker: 'creator_Viresh' }
              : { type: 'guest_note', text, speaker: 'guest', guest_name: activeGuest }
          ),
        });
        if (res.status === 404) {
          setActionMsg('Backend missing /api/note — sync & redeploy Render.');
          return;
        }
        if (res.status === 413) {
          setActionMsg('Note too large for server limit (HTTP 413).');
          return { ok: false, warning: 'Note too large (HTTP 413).' };
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = (await res.json()) as {
          creatorNotes?: CreatorNoteItem[];
          truncated?: boolean;
          warning?: string | null;
        };
        if (Array.isArray(payload.creatorNotes)) {
          setLiveState((prev) =>
            prev ? { ...prev, creatorNotes: payload.creatorNotes } : prev
          );
        }
        setActionMsg(
          payload.truncated && payload.warning
            ? `Warning: ${payload.warning}`
            : sendingAsAdmin
            ? `${type === 'reminder' ? 'Reminder' : 'Note'} left for Cappy.`
            : 'Guest note left for Cappy.'
        );
        void fetchBackendState(backendUrl, authRole, passport, guestName, false);
        return { ok: true, truncated: Boolean(payload.truncated), warning: payload.warning || null };
      } catch {
        setActionMsg('Could not save note.');
        return { ok: false };
      }
    }

    const nowIso = new Date().toISOString();
    const localNoteLimit = sendingAsAdmin ? 10000 : 400;
    const localTruncated = text.length > localNoteLimit;
    const savedText = localTruncated ? text.slice(0, localNoteLimit) : text;
    const warning = localTruncated
      ? `Note truncated (${text.length.toLocaleString()} → ${localNoteLimit.toLocaleString()} chars max).`
      : null;
    setLocalNotes((prev) => [
      ...prev,
      sendingAsAdmin
        ? { id: `ln_${Date.now()}`, type, from: 'viresh', text: savedText, truncated: localTruncated || undefined, originalLength: localTruncated ? text.length : undefined, t: nowIso, status: 'unread' }
        : {
            id: `ln_${Date.now()}`,
            type: 'guest_note',
            from: 'guest',
            guestName: activeGuest,
            text: /^guest\s+/i.test(savedText) ? savedText : `Guest ${activeGuest}: ${savedText}`,
            truncated: localTruncated || undefined,
            originalLength: localTruncated ? text.length : undefined,
            t: nowIso,
            status: 'unread',
          },
    ]);
    setActionMsg(warning ? `Warning: ${warning}` : 'Note saved in local preview.');
    return { ok: true, truncated: localTruncated, warning };
  };

  const pingPresence = useCallback(() => {
    if (modeRef.current !== 'live' || !backendUrl || authRole === 'none') return;
    void fetch(`${backendUrl}/api/presence`, {
      method: 'POST',
      headers: buildAuthHeaders(authRole, passport, guestName),
    }).catch(() => {
      // non-blocking heartbeat
    });
  }, [backendUrl, authRole, passport, guestName, buildAuthHeaders]);

  const fetchTalkHistory = useCallback(async () => {
    if (modeRef.current !== 'live' || !backendUrl || authRole === 'none') return;
    try {
      const res = await fetch(`${backendUrl}/api/talk`, {
        method: 'GET',
        headers: buildAuthHeaders(authRole, passport, guestName),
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
  }, [backendUrl, authRole, passport, guestName, buildAuthHeaders]);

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
  const activeFriends: FriendStateData[] =
    isLive && Array.isArray(liveState.friends) && liveState.friends.length > 0
      ? liveState.friends
      : [
          {
            id: 'pico',
            name: 'Pico',
            species: 'yellow keskidee bird',
            place: telemetry?.picoPlace || 'mango_tree',
            x: telemetry?.picoX ?? -10.8,
            z: telemetry?.picoZ ?? 4.4,
            behavior: 'follow',
            perchTarget: null,
            doing: telemetry?.picoDoing || 'perching in palm shade',
          },
          {
            id: 'shelly',
            name: 'Shelly',
            species: 'green island turtle',
            place: activePlaceRaw,
            x: -1.6,
            z: 2.1,
            behavior: 'follow',
            doing: 'strolling calmly beside Cappy',
          },
          {
            id: 'milo',
            name: 'Milo',
            species: 'playful river otter',
            place: activePlaceRaw,
            x: 2.2,
            z: 1.8,
            behavior: 'play',
            doing: 'splashing near the shore',
          },
          {
            id: 'coco',
            name: 'Coco',
            species: 'curious island bunny',
            place: activePlaceRaw,
            x: -2.4,
            z: -1.4,
            behavior: 'wander',
            doing: 'nibbling clover near Cappy',
          },
        ];
  const activeFriend: FriendStateData | null = isLive
    ? activeFriends.find((f) => f.id === 'pico') || liveState.friend || activeFriends[0] || null
    : activeFriends[0];
  const activeTravel: TravelStateData | null = isLive ? liveState.travel || null : null;
  const activeRegion: WorldRegion = getWorldRegionForPlace(activePlaceRaw);
  const activeCityDoors: CityDoorsState = isLive
    ? liveState.cityDoors || { nightclubOpen: true, restaurantOpen: true, shopsOpen: true, hotelOpen: false }
    : localCityDoors;
  const activeNpcs: NpcAgentData[] = isLive && Array.isArray(liveState.npcs) ? liveState.npcs : [];
  const activeNpcDialogue: NpcDialogueLine[] =
    isLive && Array.isArray(liveState.recentNpcDialogue) ? liveState.recentNpcDialogue : [];

  // Live 1s countdown & landing sync during real-time travel
  useEffect(() => {
    if (!activeTravel?.active) return;
    setNowTickMs(Date.now());
    let lastRefresh = 0;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNowTickMs(now);
      if (mode === 'live' && backendUrl && authRole !== 'none') {
        const pastEta = activeTravel.etaMs ? now >= activeTravel.etaMs + 400 : false;
        if ((pastEta && now - lastRefresh >= 1800) || now - lastRefresh >= 5500) {
          lastRefresh = now;
          void fetchBackendState(backendUrl, authRole, passport, guestName, false);
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTravel?.active, activeTravel?.etaMs, mode, backendUrl, authRole, passport, guestName, fetchBackendState]);

  useEffect(() => {
    ambientAudio.setRegion(activeRegion);
  }, [activeRegion]);

  const lastAudioTravelSeqRef = useRef<number>(0);
  useEffect(() => {
    const seq = Number(activeTravel?.seq || 0);
    if (seq > 0 && seq !== lastAudioTravelSeqRef.current) {
      lastAudioTravelSeqRef.current = seq;
      if (ambientOn && activeTravel?.mode) {
        ambientAudio.playTravelCue(activeTravel.mode);
      }
    }
  }, [activeTravel?.seq, activeTravel?.mode, ambientOn]);

  useEffect(() => {
    return () => {
      ambientAudio.dispose();
    };
  }, []);

  const handleToggleAmbientSound = () => {
    const next = !ambientOn;
    setAmbientOn(next);
    ambientAudio.setEnabled(next);
    ambientAudio.setRegion(activeRegion);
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
      if (modeRef.current !== 'live' || !backendUrl || authRole === 'none') return;
      const now = Date.now();
      const urgent = Boolean(snap.stuckEvent || snap.stuckInPond || snap.arrivedNote);
      if (!urgent && now - lastTelemetryPostRef.current < 5_000) return;
      lastTelemetryPostRef.current = now;
      void fetch(`${backendUrl}/api/telemetry`, {
        method: 'POST',
        headers: buildAuthHeaders(authRole, passport, guestName, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(snap),
      }).catch(() => {
        // Non-blocking best-effort awareness sync
      });
    },
    [authRole, backendUrl, passport, guestName, buildAuthHeaders]
  );
  const isAdmin = authRole === 'admin';
  const isGuest = authRole === 'guest';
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
  const activeOpenAsksCount = activeCreatorAsks.filter((a) => {
    const s = String(a?.status || '').trim().toLowerCase();
    return !s || s === 'pending' || s === 'open';
  }).length;
  const activeProposalsCount = isLive
    ? (activeWorld?.pendingProposal ? 1 : 0) + activeOpenAsksCount
    : 0;
  const activeBuiltItems: BuiltItem[] = isLive ? liveState.builtItems || [] : [];
  const activeLearnedWords: LearnedWordItem[] = isLive
    ? liveState.learnedWords || activeWorld?.vocabulary || []
    : [];
  const activeRecentMemories: SavedMemoryItem[] = isLive
    ? liveState.recentMemories || activeWorld?.memories || []
    : [];
  const activeGrowth: GrowthSummary = isLive && liveState.growth
    ? {
        ...liveState.growth,
        totalPlaces: liveState.growth.totalPlaces ?? worldTotalPlaces,
        placesKnown: Math.min(
          liveState.growth.placesKnown ?? 0,
          liveState.growth.totalPlaces ?? worldTotalPlaces
        ),
      }
    : {
        placesKnown: Math.min(1, worldTotalPlaces),
        totalPlaces: worldTotalPlaces,
        wordsCount: activeLearnedWords.length,
        likesCount: isLive ? (liveState.likes?.length ?? 0) : 0,
        dislikesCount: isLive ? (liveState.dislikes?.length ?? 0) : 0,
        builtCount: activeBuiltItems.length,
      };
  const activeTalkMessages: TalkMessageItem[] = isLive ? liveState.talkMessages || [] : localTalk;
  const activeCreatorNotes: CreatorNoteItem[] = isLive ? liveState.creatorNotes || [] : localNotes;
  const activeUnreadLogCount = isLive ? liveState.unreadCreatorLogCount ?? 0 : 0;
  const activeCreatorStatus = exploreMode
    ? `${isGuest ? `Guest ${guestName || 'Friend'}` : 'Viresh'} is here with me (watching in Explore)`
    : isLive
    ? liveState.creatorStatus || (isGuest ? `Guest ${guestName || 'Friend'} is visiting` : 'Viresh is online / watching')
    : isGuest
    ? `Guest ${guestName || 'Friend'} (local preview)`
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
  const openRouterModelsList = liveState?.availableOpenRouterModels?.length
    ? liveState.availableOpenRouterModels
    : OPENROUTER_MODEL_OPTIONS;
  const cerebrasModelsList = liveState?.availableCerebrasModels?.length
    ? liveState.availableCerebrasModels
    : CEREBRAS_MODEL_OPTIONS;
  const mistralModelsList = liveState?.availableMistralModels?.length
    ? liveState.availableMistralModels
    : MISTRAL_MODEL_OPTIONS;
  const geminiModelsList = liveState?.availableModels?.length
    ? liveState.availableModels
    : GEMINI_MODEL_OPTIONS;
  const rawProviderMode = isLive ? (liveState?.providerMode || 'auto') : previewProviderMode;
  const inferredFromMode =
    rawProviderMode === 'openrouter' || openRouterModelsList.includes(rawProviderMode)
      ? 'openrouter'
      : rawProviderMode === 'groq' || groqModelsList.includes(rawProviderMode)
      ? 'groq'
      : rawProviderMode === 'cerebras' || cerebrasModelsList.includes(rawProviderMode)
      ? 'cerebras'
      : rawProviderMode === 'mistral' || mistralModelsList.includes(rawProviderMode)
      ? 'mistral'
      : rawProviderMode === 'gemini' || geminiModelsList.includes(rawProviderMode)
      ? 'gemini'
      : 'openrouter';
  // Show which provider/model ACTUALLY answered the last tick (not just what was requested).
  const activeProviderKey = isLive
    ? (liveState?.lastProvider || liveState?.currentProvider || inferredFromMode)
    : inferredFromMode;
  const activeProviderName =
    activeProviderKey === 'openrouter'
      ? 'OpenRouter'
      : activeProviderKey === 'groq'
      ? 'Groq'
      : activeProviderKey === 'cerebras'
      ? 'Cerebras'
      : activeProviderKey === 'mistral'
      ? 'Mistral'
      : activeProviderKey === 'fallback'
      ? 'Fallback'
      : 'Gemini';
  const activeModelName = isLive
    ? (liveState?.lastModel ||
       liveState?.currentModel ||
       (activeProviderKey === 'openrouter'
         ? openRouterModelsList[0]
         : activeProviderKey === 'groq'
         ? groqModelsList[0]
         : activeProviderKey === 'cerebras'
         ? cerebrasModelsList[0]
         : activeProviderKey === 'mistral'
         ? mistralModelsList[0]
         : activeProviderKey === 'fallback'
         ? 'fallback'
         : geminiModelsList[0]))
    : (geminiModelsList.includes(rawProviderMode) ||
       groqModelsList.includes(rawProviderMode) ||
       openRouterModelsList.includes(rawProviderMode) ||
       cerebrasModelsList.includes(rawProviderMode) ||
       mistralModelsList.includes(rawProviderMode)
       ? rawProviderMode
       : (activeProviderKey === 'openrouter'
          ? openRouterModelsList[0]
          : activeProviderKey === 'groq'
          ? groqModelsList[0]
          : activeProviderKey === 'cerebras'
          ? cerebrasModelsList[0]
          : activeProviderKey === 'mistral'
          ? mistralModelsList[0]
          : geminiModelsList[0]));
  const statusLine1 = isLive
    ? offlineSince
      ? `FALLBACK (offline ${offlineSince})`
      : liveState.fakeBrain
      ? 'LIVE (FAKE_BRAIN=1)'
      : !isAdmin
      ? `LIVE · Visiting as ${guestName || 'Guest'}`
      : rawProviderMode === 'auto'
      ? 'LIVE · Provider: Auto'
      : `LIVE · Provider: ${activeProviderName}`
    : isGuest
    ? `Preview · Guest: ${guestName || 'Friend'}`
    : 'FALLBACK · Local Preview';
  const statusLine2 =
    isLive && isAdmin
      ? `${activeProviderName} · ${activeModelName}`
      : `${clockStr} AST · ${activeSay}`;
  const providerDropdownValue =
    rawProviderMode === 'openrouter' || openRouterModelsList.includes(rawProviderMode)
      ? 'openrouter'
      : rawProviderMode === 'gemini' || geminiModelsList.includes(rawProviderMode)
      ? 'gemini'
      : rawProviderMode === 'groq' || groqModelsList.includes(rawProviderMode)
      ? 'groq'
      : rawProviderMode === 'mistral' || mistralModelsList.includes(rawProviderMode)
      ? 'mistral'
      : rawProviderMode === 'cerebras' || cerebrasModelsList.includes(rawProviderMode)
      ? 'cerebras'
      : 'auto';
  const modelDropdownValue =
    geminiModelsList.includes(rawProviderMode) ||
    groqModelsList.includes(rawProviderMode) ||
    openRouterModelsList.includes(rawProviderMode) ||
    cerebrasModelsList.includes(rawProviderMode) ||
    mistralModelsList.includes(rawProviderMode)
      ? rawProviderMode
      : 'auto';

  const handleGoToBuild = useCallback(
    (item: BuiltItem) => {
      let tx = Number.isFinite(item.x) ? Number(item.x) : NaN;
      let tz = Number.isFinite(item.z) ? Number(item.z) : NaN;
      if (!Number.isFinite(tx) || !Number.isFinite(tz)) {
        const foundThing = activeWorld?.things?.find((t) => t.id === item.id);
        const foundPlace = customPlaces.find(
          (p) => p.id === item.id || p.name.toLowerCase() === item.name.toLowerCase()
        );
        if (foundThing) {
          tx = foundThing.x;
          tz = foundThing.z;
        } else if (foundPlace) {
          tx = foundPlace.spotX ?? foundPlace.x;
          tz = foundPlace.spotZ ?? foundPlace.z;
        } else {
          const anchor = resolveWorldPlace(toWorldPlaceId(item.place, customPlaces), customPlaces);
          tx = anchor.x;
          tz = anchor.z;
        }
      }
      setView('world');
      setFocusOverride(null);
      setDockOpen(false);
      setExploreJump({ x: tx, z: tz, name: item.name, seq: Date.now() });
      setExploreMode(true);
    },
    [activeWorld, customPlaces]
  );

  const handleViewBuild = useCallback(
    (item: BuiltItem) => {
      setHighlightedBuildId(item.id);
      handleGoToBuild(item);
    },
    [handleGoToBuild]
  );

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
            cityDoors={activeCityDoors}
            env={activeEnv}
            friend={activeFriend}
            friends={activeFriends}
            travel={activeTravel}
            artPieces={liveState?.artPieces || []}
            worldData={activeWorld}
            focusOverride={focusOverride}
            exploreMode={exploreMode}
            exploreJump={exploreJump}
            joystickRef={joystickRef}
            onTelemetry={handleTelemetry}
            onSelectThing={handleSelectThingFromWorld}
            onOpenStudio={handleOpenStudio}
            onSelectNpc={handleSelectNpcFromWorld}
            onToggleCityDoor={(doorKey) => void handleToggleCityDoor(doorKey)}
          />
          <Minimap
            telemetry={telemetry}
            currentPlaceLabel={activePlaceName}
            targetPlaceLabel={targetPlaceLabel}
            customPlaces={customPlaces}
            friends={activeFriends}
            region={activeRegion}
            travel={activeTravel}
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

        <nav className="flex items-center gap-3 sm:gap-4 text-xs sm:text-sm font-medium overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setView('world')}
            className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer transition-colors ${
              view === 'world' && (!dockOpen || dockTab !== 'observe')
                ? 'text-[#eef3f8] border-b border-[#c97f4c]'
                : 'text-[#8ea4bc] hover:text-[#eef3f8]'
            }`}
          >
            World
          </button>
          <button
            type="button"
            onClick={() => {
              setView('world');
              setDockTab('observe');
              setDockOpen(true);
            }}
            className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer transition-colors flex items-center gap-1.5 ${
              view === 'world' && dockOpen && dockTab === 'observe'
                ? 'text-[#eef3f8] border-b border-[#c97f4c]'
                : 'text-[#8ea4bc] hover:text-[#eef3f8]'
            }`}
          >
            <span>Observe</span>
            {activeBuiltItems.length > 0 && (
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#5fa99c]/25 text-[#7ee0d1] border border-[#5fa99c]/35">
                {activeBuiltItems.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleOpenStudio('piano')}
            className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer transition-colors flex items-center gap-1 ${
              studioOpen
                ? 'text-[#f3c98b] border-b border-[#f3c98b]'
                : 'text-[#b8d3ce] hover:text-[#eef3f8]'
            }`}
          >
            <Music2 className="w-3.5 h-3.5" />
            <span>Studio</span>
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

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleAmbientSound}
            aria-label={ambientOn ? 'Mute ambient world sound' : 'Turn on ambient world sound'}
            title={ambientOn ? 'Ambient sound is ON — click to mute' : 'Turn on ambient world sound'}
            className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border inline-flex items-center gap-1 transition-colors ${
              ambientOn
                ? 'bg-[#5fa99c]/25 border-[#5fa99c]/60 text-[#e2faf5]'
                : 'bg-[#102236] border-[#94b3d6]/25 text-[#b7c7d8] hover:text-[#eef3f8]'
            }`}
          >
            {ambientOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{ambientOn ? 'Sound On' : 'Sound'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setView('world');
                setDockTab('admin');
                setDockOpen(true);
              }}
              className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border flex items-center gap-1.5 transition-colors ${
                dockOpen && dockTab === 'admin'
                  ? 'bg-[#5fa99c]/25 border-[#5fa99c]/60 text-[#e2faf5]'
                  : 'bg-[#102236] border-[#94b3d6]/25 text-[#b7c7d8] hover:text-[#eef3f8]'
              }`}
              title={`Active AI Model: ${activeProviderName} · ${activeModelName}`}
            >
              <SlidersHorizontal className="w-3 h-3 text-[#7ee0d1]" />
              <span className="sm:hidden">Model</span>
              <span className="hidden sm:inline">AI Model</span>
            </button>
          )}
          {authRole !== 'none' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setDraftUrl(backendUrl || getInitialBackendUrl());
                  setAuthChoice('pick');
                  setConnectError('');
                  setConnectOpen(true);
                }}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border ${
                  isAdmin
                    ? 'bg-[#c97f4c]/20 border-[#c97f4c]/55 text-[#fff3e2]'
                    : 'bg-[#5fa99c]/20 border-[#5fa99c]/50 text-[#e2faf5]'
                }`}
                title="Current mode"
              >
                {isAdmin ? '👑 Viresh' : `👋 ${guestName || 'Guest'}`}
              </button>
              <button
                type="button"
                onClick={handleLogoutOrSwitch}
                className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 border border-[#94b3d6]/22 bg-[#102236] text-[#b7c7d8] hover:text-[#eef3f8]"
              >
                Switch
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftUrl(backendUrl || getInitialBackendUrl());
                setAuthChoice('pick');
                setConnectError('');
                setConnectOpen(true);
              }}
              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 border bg-[#c97f4c] border-[#c97f4c] text-[#09131d]"
            >
              Sign In / Guest
            </button>
          )}
        </div>
      </header>

      {/* Non-blocking status banner when offline or error returned outside modal */}
      {(offlineSince || (!connectOpen && connectError)) && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-lg border border-[#c46a6a]/50 bg-[#220f14]/95 text-[#f3c4c4] text-xs whitespace-nowrap">
          {connectError || `FALLBACK · offline since ${offlineSince}`}
        </div>
      )}

      {/* Real-Time Transit Watch Card (visible to Admin & Visitors, clear of canvas center, zero skip) */}
      {view === 'world' && activeTravel?.active && (() => {
        const remainingMs = activeTravel.etaMs ? Math.max(0, activeTravel.etaMs - nowTickMs) : 0;
        const remSec = Math.ceil(remainingMs / 1000);
        const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
        const ss = String(remSec % 60).padStart(2, '0');
        const pct =
          activeTravel.startedAtMs && activeTravel.durationMs
            ? Math.max(2, Math.min(100, Math.round(((nowTickMs - activeTravel.startedAtMs) / activeTravel.durationMs) * 100)))
            : Math.max(2, Math.round((activeTravel.progress ?? 0) * 100));
        const modeIcon =
          activeTravel.mode === 'plane' ? (
            <Plane className="w-3.5 h-3.5 text-[#f3c98b]" />
          ) : activeTravel.mode === 'train' ? (
            <Train className="w-3.5 h-3.5 text-[#7ee0d1]" />
          ) : (
            <Anchor className="w-3.5 h-3.5 text-[#8ed3ea]" />
          );
        const phaseTxt =
          activeTravel.phase === 'landing'
            ? 'Approaching & landing...'
            : activeTravel.phase === 'boarding'
            ? 'Departing...'
            : 'Mid-journey';
        const latestCrew = activeNpcDialogue[0];
        return (
          <div className="fixed top-16 left-2.5 sm:left-4 z-20 max-w-[240px] sm:max-w-[280px] rounded-xl border border-[#72b9d8]/40 bg-[#07111d]/92 px-3 py-2 text-xs shadow-lg pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#eef3f8] truncate">
                {modeIcon}
                <span>
                  Onboard {activeTravel.mode === 'plane' ? 'Plane' : activeTravel.mode === 'train' ? 'Train' : 'Boat'}
                </span>
              </div>
              <span className="font-mono text-[11px] font-bold text-[#f3c98b] tabular-nums shrink-0">
                {mm}:{ss}
              </span>
            </div>
            <div className="text-[11px] text-[#9fb5cb] mt-0.5 truncate">
              {getPlaceDisplayName(activeTravel.fromPlace)} {'->'} {getPlaceDisplayName(activeTravel.toPlace)} · {phaseTxt}
            </div>
            <div className="mt-1.5 h-1.5 rounded bg-[#94b3d6]/15 overflow-hidden">
              <div className="h-full bg-[#5fa99c] transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 text-[10px] text-[#b7c7d8] truncate">
              Aboard: Cappy · Pico · Shelly · Milo · Coco
            </div>
            {latestCrew && (
              <div className="mt-1 text-[10.5px] text-[#d7e3f0] leading-snug border-t border-[#94b3d6]/12 pt-1">
                <span className="font-semibold text-[#f3c98b]">{latestCrew.npcName}:</span> {latestCrew.text}
              </div>
            )}
          </div>
        );
      })()}

      {/* Arrival Acknowledgment Card after Plane/Boat/Train touches down */}
      {view === 'world' &&
        !activeTravel?.active &&
        activeTravel?.landingAck &&
        activeTravel.landingAck !== dismissedLandingAck && (
          <div className="fixed top-16 left-2.5 sm:left-4 z-20 max-w-[280px] rounded-xl border border-[#5fa99c]/55 bg-[#0a2229]/95 px-3 py-2 text-xs text-[#e2faf5] flex items-start justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#7ee0d1]">
                Arrived Safely
              </div>
              <div className="text-xs leading-snug mt-0.5">{activeTravel.landingAck}</div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedLandingAck(activeTravel.landingAck || '')}
              aria-label="Dismiss arrival message"
              className="text-[#9fb5cb] hover:text-[#eef3f8] p-0.5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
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
                setExploreJump(null);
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
            dockOpen
              ? dockTab === 'talk'
                ? 'max-h-[86dvh] sm:max-h-[600px]'
                : 'max-h-[78dvh] sm:max-h-[560px]'
              : ''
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

          {/* Row 1: Full-width status & place readout — truncates cleanly before Hide on 360px */}
          <div className="flex items-center justify-between gap-2 px-3 pb-1.5 shrink-0 min-w-0">
            <div className="flex items-start gap-2 min-w-0 flex-1 overflow-hidden">
              <span className="font-mono text-sm text-[#c97f4c] shrink-0 leading-snug">{mood.face}</span>
              <div className="min-w-0 flex-1 overflow-hidden">
                <div className="text-[13px] font-semibold text-[#eef3f8] leading-tight truncate">
                  {activePlaceName} · {activeActionLabel}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight">
                  <span className="font-semibold text-[#eef3f8] whitespace-nowrap">{statusLine1}</span>
                  <span className="font-mono text-[10.5px] text-[#8ea4bc] truncate max-w-full">
                    {statusLine2}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] text-[#b7c7d8] leading-tight">
                  <span>
                    Friends: <span className="text-[#f4c430] font-semibold">Pico</span>
                    {activeFriend?.perchTarget ? ` (on ${activeFriend.perchTarget})` : ''}
                    {' · Shelly · Milo · Coco'}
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
                setExploreJump(null);
                setDockOpen(false);
                setExploreMode(true);
              }}
              className="min-h-[34px] px-2.5 rounded-lg border border-[#c97f4c]/55 bg-[#c97f4c]/20 text-[#eef3f8] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
              Explore
            </button>
            <button
              type="button"
              onClick={handleToggleAmbientSound}
              aria-label={ambientOn ? 'Mute ambient world sound' : 'Turn on ambient world sound'}
              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${
                ambientOn
                  ? 'border-[#5fa99c]/60 bg-[#5fa99c]/25 text-[#e2faf5]'
                  : 'border-[#94b3d6]/20 bg-[#102236] text-[#b7c7d8]'
              }`}
            >
              {ambientOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {ambientOn ? 'Sound On' : 'Sound'}
            </button>
            {isLive ? (
              <>
                <button
                  type="button"
                  onClick={() => void fetchBackendState(backendUrl, authRole, passport, guestName, false)}
                  aria-label="Refresh backend state"
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleSaveNow()}
                    aria-label="Save memory branch"
                    className="min-h-[34px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save
                  </button>
                )}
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
              {/* Row A: Single-line horizontally scrollable primary tabs (no overlap on 360px) */}
              <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-2 px-2.5 py-2 whitespace-nowrap shrink-0">
                {(
                  ['needs', 'wants', 'observe', 'learning', 'talk', 'diary'] as DockTab[]
                ).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setDockTab(tab);
                      if (tab === 'talk' || tab === 'learning') pingPresence();
                      if (tab === 'talk') void fetchTalkHistory();
                    }}
                    className={`flex-none min-h-[36px] min-w-fit px-3 py-2 rounded-lg text-[11px] font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap touch-manipulation inline-flex items-center justify-center gap-1 ${
                      dockTab === tab
                        ? 'bg-[#c97f4c]/22 text-[#eef3f8] border border-[#c97f4c]/40'
                        : 'text-[#8ea4bc] hover:text-[#eef3f8] border border-[#94b3d6]/12 bg-[#0f1f31]/55'
                    }`}
                  >
                    {tab === 'learning' && activeProposalsCount > 0
                      ? `Learn (${activeProposalsCount})`
                      : tab === 'learning'
                      ? 'Learn'
                      : tab === 'observe'
                      ? `Observe${activeBuiltItems.length > 0 ? ` (${activeBuiltItems.length})` : ''}`
                      : tab}
                  </button>
                ))}
              </div>
              {/* Row B: Separate row underneath for Places & Admin / Model */}
              <div className="flex items-center flex-wrap gap-2 px-2.5 pb-2 border-b border-[#94b3d6]/12 shrink-0">
                <button
                  type="button"
                  onClick={() => setDockTab('places')}
                  className={`flex-none min-h-[34px] px-3 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap touch-manipulation inline-flex items-center justify-center gap-1 ${
                    dockTab === 'places'
                      ? 'bg-[#c97f4c]/22 text-[#eef3f8] border border-[#c97f4c]/40'
                      : 'text-[#9fb5cb] hover:text-[#eef3f8] border border-[#94b3d6]/20 bg-[#102236]/80'
                  }`}
                >
                  Places
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDockTab('admin')}
                    className={`flex-none min-h-[34px] px-3 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap touch-manipulation inline-flex items-center justify-center gap-1.5 ${
                      dockTab === 'admin'
                        ? 'bg-[#5fa99c]/25 text-[#e2faf5] border border-[#5fa99c]/55'
                        : 'text-[#9fb5cb] hover:text-[#eef3f8] border border-[#5fa99c]/30 bg-[#102236]/80'
                    }`}
                  >
                    <span>Admin / Model</span>
                    {activeUnreadLogCount > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[#c97f4c]/30 text-[#fff3e2]">
                        {activeUnreadLogCount}
                      </span>
                    )}
                  </button>
                )}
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
                {(!isLive || isAdmin) && (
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
                )}
                <div className="sm:col-span-2 pt-2 border-t border-[#94b3d6]/12 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#b7c7d8] min-w-0">
                    <span>
                      Home door: <strong className="text-[#eef3f8]">{activeDoorLabel}</strong>
                    </span>
                    <span className="font-mono text-[11px] text-[#8ea4bc]">
                      Mangoes {activeFoodSummary.mangoes} · Coconuts {activeFoodSummary.coconuts} · Garden {activeFoodSummary.gardenReady} · Melons {activeFoodSummary.melonPatch} · Bowl {activeFoodSummary.homeBowl}
                    </span>
                  </div>
                  {isLive && isAdmin && (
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
                  {isLive &&
                    ((liveState.interests?.length ?? 0) > 0 ||
                      (liveState.likes?.length ?? 0) > 0 ||
                      (liveState.dislikes?.length ?? 0) > 0 ||
                      Boolean(liveState.openQuestion)) && (
                      <div className="pb-2.5 text-xs space-y-1.5 text-[#b7c7d8]">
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
                      ) : isAdmin ? (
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
                      ) : (
                        <div className="text-[11px] text-[#8ea4bc]">
                          Waiting for Creator Viresh (Admin) to approve.
                        </div>
                      )}
                    </div>
                  )}
                  {isAdmin && (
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
                  )}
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
                            ? 'Creator request · Admin marks Done when built'
                            : !isBuildQuestBuilt(w)
                            ? 'In progress (not built in world yet)'
                            : w.manualOnly
                            ? 'Manual quest · Viresh only'
                            : `In progress (${w.progress} of ${w.goal})`}
                        </div>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleMarkDone(w.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-[#c97f4c]/20 border border-[#c97f4c]/45 text-xs font-semibold text-[#eef3f8] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Done
                        </button>
                      )}
                    </div>
                  ))}
                  {verifiedDoneWants.length > 0 && (
                    <div className="pt-2.5 text-xs text-[#8ea4bc] space-y-1">
                      <div className="font-semibold text-[#9fb5cb]">
                        {verifiedDoneWants.length}{' '}
                        {verifiedDoneWants.length === 1 ? 'completed item' : 'completed items'}:
                      </div>
                      <div className="space-y-1">
                        {verifiedDoneWants.slice(-8).reverse().map((d) => (
                          <div key={d.id} className="flex items-center justify-between gap-2">
                            <span className="truncate">{d.text}</span>
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => void handleUndoDone(d.id)}
                                className="text-[10.5px] font-semibold text-[#7ee0d1] underline cursor-pointer shrink-0"
                              >
                                Undo
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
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

            {dockTab === 'observe' && (
              <ObservePanel
                builtItems={activeBuiltItems}
                isLive={isLive}
                onViewItem={handleViewBuild}
                onMoveItem={(id, x, z) => handleAdminThingAction({ action: 'move', id, x, z })}
                onRotateItem={(id) => handleAdminThingAction({ action: 'rotate', id })}
                onDeleteItem={(id) => handleAdminThingAction({ action: 'delete', id })}
                highlightedId={highlightedBuildId}
              />
            )}

            {dockTab === 'learning' && (
              <LearningBuildingPanel
                isLive={isLive}
                isAdmin={isAdmin}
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
                onMarkAskDone={handleMarkDone}
                onUpdateAskStatus={handleUpdateAskStatus}
                onSaveAskDraft={handleSaveAskDraft}
                onUndoDone={handleUndoDone}
                onGoToBuild={handleGoToBuild}
                onObserveBuild={(item) => {
                  setHighlightedBuildId(item.id);
                  setDockTab('observe');
                }}
              />
            )}

            {dockTab === 'talk' && (
              <TalkToCappyPanel
                isLive={isLive}
                isAdmin={isAdmin}
                guestName={guestName || 'Friend'}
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
                onSendMedia={handleSendMedia}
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

            {dockTab === 'places' && (() => {
              const inTransitNow = Boolean(activeTravel?.active);
              const inCityNow = activeRegion === 'city' && !inTransitNow;
              const remMs = inTransitNow && activeTravel?.etaMs ? Math.max(0, activeTravel.etaMs - nowTickMs) : 0;
              const remSec = Math.ceil(remMs / 1000);
              const remClock = `${String(Math.floor(remSec / 60)).padStart(2, '0')}:${String(remSec % 60).padStart(2, '0')}`;
              const selectedNpc =
                activeNpcs.find((n) => n.id === selectedNpcId) || activeNpcs[0] || null;
              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#c97f4c]">
                    <span>
                      {inTransitNow
                        ? `Onboard ${activeTravel?.mode} (${remClock} remaining)`
                        : `World: ${worldTotalPlaces} places · Region: ${activeRegion === 'city' ? 'City Life Island' : 'Home Island'}`}
                    </span>
                    <span className="text-[#8ea4bc]">Ticket mode (~2.5m):</span>
                  </div>

                  {/* Ticket Mode Selector (Boat / Plane / Train) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['plane', 'boat', 'train'] as TravelMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={inTransitNow}
                        onClick={() => setTravelMode(m)}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize border cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          travelMode === m
                            ? 'bg-[#5fa99c]/25 border-[#5fa99c]/65 text-[#e2faf5]'
                            : 'bg-[#102236] border-[#94b3d6]/18 text-[#b7c7d8]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setExploreMode(false);
                        setFocusOverride(null);
                      }}
                      className={`ml-auto min-h-[34px] px-3 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                        focusOverride === null
                          ? 'bg-[#c97f4c]/22 border-[#c97f4c]/55 text-[#eef3f8]'
                          : 'bg-[#102236] border-[#94b3d6]/18 text-[#b7c7d8]'
                      }`}
                    >
                      Follow CappyLord
                    </button>
                  </div>

                  {/* City Life Island Venues & Transport */}
                  {(() => {
                    const cityPlaces = TRAVEL_PLACE_LIST.filter((p) => p.region === 'city');
                    const countryPlaces = TRAVEL_PLACE_LIST.filter((p) => p.region !== 'city');
                    return (
                      <>
                        <div className="space-y-1.5 pt-1 border-t border-[#94b3d6]/12">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                              City Life Island ({cityPlaces.length} places)
                            </span>
                            {inTransitNow && (
                              <span className="text-[10.5px] font-mono text-[#f3c98b] tabular-nums">
                                In transit: {remClock}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {cityPlaces.map((p) => {
                              const isHere = activePlaceRaw === p.id && !inTransitNow;
                              const isFocused = focusOverride === p.id;
                              return (
                                <div
                                  key={p.id}
                                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                                    isHere
                                      ? 'bg-[#5fa99c]/16 border-[#5fa99c]/55'
                                      : 'bg-[#102236]/80 border-[#94b3d6]/18'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[#eef3f8] truncate">{p.label}</div>
                                    <div className="text-[10.5px] text-[#9fb5cb] truncate">{p.purpose}</div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      disabled={inTransitNow}
                                      onClick={() => {
                                        setExploreMode(false);
                                        setFocusOverride(p.id);
                                      }}
                                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                                        isFocused
                                          ? 'bg-[#c97f4c]/25 border-[#c97f4c]/60 text-[#eef3f8]'
                                          : 'bg-[#0b1827] border-[#94b3d6]/20 text-[#b7c7d8]'
                                      }`}
                                    >
                                      View
                                    </button>
                                    {isAdmin && isLive && !inCityNow && (
                                      <button
                                        type="button"
                                        disabled={travelBusy || inTransitNow}
                                        onClick={() => void handleTravelTo(p.id, travelMode)}
                                        className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border border-[#5fa99c]/55 bg-[#5fa99c]/22 text-[#e2faf5] cursor-pointer whitespace-nowrap disabled:opacity-45"
                                      >
                                        Ticket
                                      </button>
                                    )}
                                    {isAdmin && isLive && inCityNow && !isHere && (
                                      <button
                                        type="button"
                                        disabled={taxiBusy || inTransitNow}
                                        onClick={() => void handleRideTaxi(p.id)}
                                        className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold border border-[#f5c736]/55 bg-[#f5c736]/18 text-[#fff3cc] cursor-pointer whitespace-nowrap inline-flex items-center gap-1 disabled:opacity-45"
                                      >
                                        <Car className="w-3 h-3" />
                                        Taxi
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Other Countries (Costa Azul, Andes Ridge, Frosthaven) */}
                        <div className="space-y-1.5 pt-2 border-t border-[#94b3d6]/12">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                              Other Countries ({countryPlaces.length})
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {countryPlaces.map((p) => {
                              const isHere = activePlaceRaw === p.id && !inTransitNow;
                              const isFocused = focusOverride === p.id;
                              return (
                                <div
                                  key={p.id}
                                  className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 ${
                                    isHere
                                      ? 'bg-[#5fa99c]/16 border-[#5fa99c]/55'
                                      : 'bg-[#102236]/80 border-[#94b3d6]/18'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[#eef3f8] truncate">{p.label}</div>
                                    <div className="text-[10.5px] text-[#9fb5cb] truncate">{p.country}</div>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={inTransitNow}
                                      onClick={() => {
                                        setExploreMode(false);
                                        setFocusOverride(p.id);
                                      }}
                                      className={`flex-1 min-h-[30px] px-2 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                                        isFocused
                                          ? 'bg-[#c97f4c]/25 border-[#c97f4c]/60 text-[#eef3f8]'
                                          : 'bg-[#0b1827] border-[#94b3d6]/20 text-[#b7c7d8]'
                                      }`}
                                    >
                                      View
                                    </button>
                                    {isAdmin && isLive && !isHere && (
                                      <button
                                        type="button"
                                        disabled={travelBusy || inTransitNow}
                                        onClick={() => void handleTravelTo(p.id, travelMode)}
                                        className="flex-1 min-h-[30px] px-2 rounded-lg text-[11px] font-semibold border border-[#5fa99c]/55 bg-[#5fa99c]/22 text-[#e2faf5] cursor-pointer whitespace-nowrap disabled:opacity-45"
                                      >
                                        Ticket
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    );
                  })()}

                  {/* City Life Hinged Doors Controls */}
                  <div className="space-y-1.5 pt-2 border-t border-[#94b3d6]/12">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc] flex items-center gap-1.5">
                      <DoorOpen className="w-3.5 h-3.5 text-[#c97f4c]" />
                      City Life Doors (tap in 3D or toggle here)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['nightclubOpen', 'Club Tide Doors'],
                          ['restaurantOpen', 'Harbour Bistro Door'],
                          ['shopsOpen', 'Marina Boutique Door'],
                          ['hotelOpen', 'Harbour Hotel Door'],
                        ] as Array<[keyof CityDoorsState, string]>
                      ).map(([doorKey, label]) => {
                        const isOpen = Boolean(activeCityDoors[doorKey]);
                        return (
                          <button
                            key={doorKey}
                            type="button"
                            disabled={doorBusy === doorKey}
                            onClick={() => void handleToggleCityDoor(doorKey)}
                            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap ${
                              isOpen
                                ? 'bg-[#5fa99c]/20 border-[#5fa99c]/55 text-[#e2faf5]'
                                : 'bg-[#102236] border-[#94b3d6]/20 text-[#b7c7d8]'
                            }`}
                          >
                            {label}: {isOpen ? 'Open' : 'Closed'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Home Island Spots & Return Ticket */}
                  <div className="space-y-1.5 pt-2 border-t border-[#94b3d6]/12">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                        Home Island
                      </span>
                      {isAdmin && isLive && inCityNow && (
                        <button
                          type="button"
                          disabled={travelBusy || inTransitNow}
                          onClick={() => void handleTravelTo('pond', travelMode)}
                          className="min-h-[30px] px-3 rounded-lg text-[11px] font-semibold border border-[#c97f4c]/60 bg-[#c97f4c]/22 text-[#fff3e2] cursor-pointer disabled:opacity-45"
                        >
                          Book Return Home Ticket ({travelMode}, ~2.5m)
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {WORLD_PLACE_LIST.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          disabled={inTransitNow}
                          onClick={() => {
                            setExploreMode(false);
                            setFocusOverride(p.id);
                          }}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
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
                          disabled={inTransitNow}
                          onClick={() => {
                            setExploreMode(false);
                            setFocusOverride(cp.id);
                          }}
                          className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border cursor-pointer whitespace-nowrap disabled:opacity-45 ${
                            focusOverride === cp.id
                              ? 'bg-[#5fa99c]/25 border-[#5fa99c]/60 text-[#eef3f8]'
                              : 'bg-[#0e2a2d] border-[#5fa99c]/35 text-[#c9eee8]'
                          }`}
                        >
                          {cp.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Passport, Stamps, Souvenirs & Travel Journal */}
                  {isLive && (
                    <div className="space-y-2 pt-2 border-t border-[#94b3d6]/12">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                          Passport, Souvenirs &amp; Journal
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-mono">
                          <span className="text-[#f3c98b]">Coins: {liveState?.coins ?? 50}</span>
                          {liveState?.jetLagged && (
                            <span className="px-1.5 py-0.5 rounded bg-[#c97f4c]/25 border border-[#c97f4c]/50 text-[#fff3e2]">
                              Tired / Jet-lagged
                            </span>
                          )}
                          {liveState?.fullBelly && (
                            <span className="px-1.5 py-0.5 rounded bg-[#b8860b]/25 border border-[#d4a44d]/50 text-[#fff3cc]">
                              Full belly
                            </span>
                          )}
                          {liveState?.missedLastTrain && (
                            <span className="px-1.5 py-0.5 rounded bg-[#9b2c2c]/30 border border-[#e53e3e]/50 text-[#fed7d7]">
                              Missed last train
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-lg border border-[#94b3d6]/15 bg-[#0b1827]/80 p-2 space-y-1">
                          <div className="font-semibold text-[#5fa99c]">
                            Passport Stamps ({liveState?.passports?.length ?? 0})
                          </div>
                          {!liveState?.passports?.length ? (
                            <div className="text-[#8ea4bc] italic">No stamps yet. Land outside Home Island to collect one.</div>
                          ) : (
                            liveState.passports.map((st) => (
                              <div key={st.placeId} className="text-[#d7e3f0]">
                                {st.name} · <span className="text-[#8ea4bc]">{st.country} ({st.mode})</span>
                              </div>
                            ))
                          )}
                        </div>
                        <div className="rounded-lg border border-[#94b3d6]/15 bg-[#0b1827]/80 p-2 space-y-1">
                          <div className="font-semibold text-[#c97f4c]">
                            Home Souvenirs ({liveState?.souvenirs?.length ?? 0})
                          </div>
                          {!liveState?.souvenirs?.length ? (
                            <div className="text-[#8ea4bc] italic">No souvenirs collected yet.</div>
                          ) : (
                            liveState.souvenirs.map((sv) => (
                              <div key={sv.id} className="text-[#d7e3f0]">
                                {sv.name} · <span className="text-[#8ea4bc]">{sv.country}</span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                      {(liveState?.travelJournal?.length ?? 0) > 0 && (
                        <div className="rounded-lg border border-[#94b3d6]/15 bg-[#0b1827]/80 p-2 space-y-1 text-[11px]">
                          <div className="font-semibold text-[#eef3f8]">
                            Travel Journal ({liveState!.travelJournal!.length})
                          </div>
                          {liveState!.travelJournal!.slice(-5).reverse().map((j, i) => (
                            <div key={`${j.placeId}-${i}`} className="text-[#b7c7d8]">
                              <span className="font-mono text-[10px] text-[#8ea4bc] mr-1.5">{j.mode.toUpperCase()}</span>
                              {j.text}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="rounded-lg border border-[#94b3d6]/15 bg-[#0b1827]/80 p-2 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#eef3f8]">
                            Palm Grove Gallery / Museum ({liveState?.artPieces?.length ?? 0} pieces)
                          </span>
                          <span className="text-[10px] font-mono text-[#5fa99c]">
                            {liveState?.museumGallery?.shelvesCount ?? 4} pedestals · Home only
                          </span>
                        </div>
                        {!liveState?.artPieces?.length ? (
                          <div className="text-[#8ea4bc] italic">
                            No art pieces saved yet. The studio beside Palm Grove stocks brushes, oil, watercolour, acrylic, ink &amp; foam pens, pencils, markers, and clay.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {liveState.artPieces.map((art) => (
                              <div key={art.id} className="rounded border border-[#94b3d6]/15 bg-[#07111d]/70 p-2 space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="font-semibold text-[#eef3f8]">{art.title}</span>
                                  <span className={`text-[9.5px] px-1.5 py-0.5 rounded font-mono ${art.placement === 'museum' ? 'bg-[#5fa99c]/20 text-[#5fa99c]' : 'bg-[#c97f4c]/20 text-[#c97f4c]'}`}>
                                    {art.placement}
                                  </span>
                                </div>
                                <div className="text-[10px] text-[#8ea4bc] italic">
                                  Inspired by: {art.inspiredBy}
                                </div>
                                <div className="text-[10px] font-mono text-[#9fb5cb]">
                                  {art.medium} on {art.surface || 'canvas'} · {Array.isArray(art.tools) ? art.tools.join(', ') : 'palette'}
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
                    </div>
                  )}

                  {/* People, Transit Crew & Animal Friends */}
                  <div className="pt-2 border-t border-[#94b3d6]/12 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8ea4bc]">
                      City People, Transit Crew & Animal Friends
                    </div>
                    {activeNpcs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {activeNpcs.map((npc) => {
                          const isSel = selectedNpc?.id === npc.id;
                          return (
                            <button
                              key={npc.id}
                              type="button"
                              onClick={() => setSelectedNpcId(npc.id)}
                              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] border cursor-pointer whitespace-nowrap ${
                                isSel
                                  ? 'bg-[#c97f4c]/25 border-[#c97f4c]/60 text-[#fff3e2] font-semibold'
                                  : npc.presentNow
                                  ? 'bg-[#102236] border-[#5fa99c]/45 text-[#d7e3f0]'
                                  : 'bg-[#0b1827] border-[#94b3d6]/18 text-[#8ea4bc]'
                              }`}
                            >
                              {isSel ? `Talking to ${npc.name}` : `Talk to ${npc.name}`} ({npc.presentNow ? 'Nearby' : npc.role})
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {isLive && selectedNpc && (
                      <div className="rounded-xl border border-[#94b3d6]/18 bg-[#0b1827]/90 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#eef3f8]">
                            {selectedNpc.name} · {selectedNpc.role}
                          </span>
                          <span className="font-mono text-[10px] text-[#8ea4bc]">
                            Loops: {selectedNpc.loopCount ?? 0}
                          </span>
                        </div>
                        {selectedNpc.lastLine && (
                          <div className="text-xs text-[#d7e3f0] italic">“{selectedNpc.lastLine}”</div>
                        )}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleTalkToNpc(selectedNpc.id, npcDraftText || 'Hello! How are things here?');
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={npcDraftText}
                            onChange={(e) => setNpcDraftText(e.target.value)}
                            placeholder={`Ask ${selectedNpc.name} something...`}
                            maxLength={140}
                            className="flex-1 min-h-[36px] px-2.5 rounded-lg border border-[#94b3d6]/22 bg-[#07111d] text-xs text-[#eef3f8]"
                          />
                          <button
                            type="submit"
                            disabled={npcReplyBusy}
                            className="min-h-[36px] px-3 rounded-lg bg-[#5fa99c] text-[#07111d] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" />
                            Talk
                          </button>
                        </form>
                      </div>
                    )}

                    {activeNpcDialogue.length > 0 && (
                      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                        {activeNpcDialogue.slice(0, 8).map((line) => (
                          <div key={line.id} className="text-[11px] text-[#b7c7d8] border-b border-[#94b3d6]/10 pb-1">
                            <span className="font-semibold text-[#f3c98b]">{line.npcName}:</span>{' '}
                            <span className="text-[#eef3f8]">{line.text}</span>
                            {Number(line.loopCount || 0) > 1 && (
                              <span className="ml-1.5 font-mono text-[10px] text-[#8ea4bc]">
                                (repeated {line.loopCount}x)
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {activeFriends.map((f) => (
                        <div
                          key={f.id || f.name}
                          className="rounded-lg border border-[#94b3d6]/16 bg-[#102236]/75 px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="font-semibold text-[#eef3f8] truncate">{f.name}</div>
                          <div className="text-[10px] text-[#9fb5cb] truncate">
                            {(f.behavior || 'calm').replace('_', ' ')}
                          </div>
                        </div>
                      ))}
                    </div>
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
              );
            })()}
            {dockTab === 'admin' && isAdmin && (
              <AdminPanel
                isLive={isLive}
                providerDropdownValue={providerDropdownValue}
                modelDropdownValue={modelDropdownValue}
                activeModelName={activeModelName}
                activeProviderName={activeProviderName}
                hasGeminiKey={liveState?.hasGeminiKey}
                hasGroqKey={liveState?.hasGroqKey}
                hasOpenRouterKey={liveState?.hasOpenRouterKey}
                hasCerebrasKey={liveState?.hasCerebrasKey}
                hasMistralKey={liveState?.hasMistralKey}
                hasGrokKey={liveState?.hasGrokKey}
                keyNamesPresent={liveState?.keyNamesPresent || []}
                openRouterCooldownUntilMs={
                  liveState?.openRouterCooldownUntilMs ?? liveState?.providerStats?.openrouter?.cooldownUntilMs ?? 0
                }
                openRouterCooldownReason={
                  liveState?.openRouterCooldownReason ?? liveState?.providerStats?.openrouter?.cooldownReason ?? null
                }
                mistralPayOnly={Boolean(liveState?.mistralPayOnly ?? liveState?.providerStats?.mistral?.payOnly)}
                mistralWorkingFreeModel={
                  liveState?.mistralWorkingFreeModel ?? liveState?.providerStats?.mistral?.workingFreeModel ?? null
                }
                mistralDisabledReason={
                  liveState?.mistralDisabledReason ?? liveState?.providerStats?.mistral?.disabledReason ?? null
                }
                lastProvider={liveState?.lastProvider || null}
                lastModel={liveState?.lastModel || null}
                lastFallbackReason={liveState?.lastFallbackReason || null}
                lastAttempts={liveState?.lastAttempts || []}
                geminiModelsList={geminiModelsList}
                groqModelsList={groqModelsList}
                openRouterModelsList={openRouterModelsList}
                cerebrasModelsList={cerebrasModelsList}
                mistralModelsList={mistralModelsList}
                providerConnections={
                  isLive
                    ? {
                        cerebras: Boolean(liveState?.providerConnections?.cerebras),
                        mistral: liveState?.providerConnections?.mistral ?? true,
                      }
                    : previewProviderConnections
                }
                callsToday={liveState?.callsToday}
                callsCap={liveState?.callsCap}
                emailsToday={liveState?.emailsToday}
                emailsCap={liveState?.emailsCap}
                lastSavedAt={liveState?.lastSavedAt}
                lastError={liveState?.lastError}
                characterSheet={liveState?.characterSheet || []}
                adminLogs={liveState?.adminLogs || []}
                creatorLog={liveState?.creatorLog || []}
                unreadCreatorLogCount={liveState?.unreadCreatorLogCount ?? 0}
                pendingProposal={activeWorld?.pendingProposal || null}
                behaviorChoicesLog={liveState?.behaviorChoicesLog || []}
                moderationTrend={liveState?.moderationTrend || null}
                coins={liveState?.coins ?? 50}
                currentPlace={activePlaceName}
                hunger={activeNeeds.hunger}
                energy={activeNeeds.energy}
                inTransit={Boolean(liveState?.travel?.active)}
                jetLagged={Boolean(liveState?.jetLagged)}
                artPieces={liveState?.artPieces || []}
                npcDiscovery={liveState?.npcDiscovery || null}
                onSwitchProvider={handleSwitchProvider}
                onToggleProviderConnection={handleToggleProviderConnection}
                onTestMistralFree={handleTestMistralFree}
                onRefillBowl={handleRefillBowl}
                onSaveNow={handleSaveNow}
                onTestEmail={handleTestEmail}
                onSearchCreatorLog={handleSearchCreatorLog}
                onProposalAction={(d) => void handleProposalAction(d)}
                onAdminReset={handleAdminReset}
                onRescueCarryHome={handleRescueCarryHome}
                onRescueGiveCoins={handleRescueGiveCoins}
                onRescueFeed={handleRescueFeed}
                onRescueWarmRest={handleRescueWarmRest}
                lastBackup={lastBackup}
                onCreateCleanSlateBackup={handleCreateCleanSlateBackup}
                onRestoreCleanSlateBackup={handleRestoreCleanSlateBackup}
              />
            )}
          </div>
            </>
          )}
        </section>
      )}

      {/* 2-Tier Role Modal: Admin Passport (Viresh) vs Guest Mode */}
      {connectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050b13]/90">
          <div className="w-full max-w-sm rounded-2xl border border-[#94b3d6]/20 bg-[#0b1827] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold tracking-[0.04em] text-[#eef3f8]">
                  Visit CAPPYLORD
                </h2>
                <div className="text-[11px] text-[#8ea4bc]">
                  Status: <span className="text-[#eef3f8] font-semibold">{statusLabel}</span>
                </div>
              </div>
              {authRole !== 'none' && (
                <button
                  type="button"
                  onClick={() => setConnectOpen(false)}
                  aria-label="Close"
                  className="min-w-[36px] min-h-[36px] rounded-lg border border-[#94b3d6]/20 text-[#8ea4bc] inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {authRole !== 'none' && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#94b3d6]/18 bg-[#07121e] text-xs">
                <span className="text-[#eef3f8] font-semibold truncate">
                  {isAdmin ? '👑 Signed in: Creator Viresh (Admin)' : `👋 Signed in: Guest ${guestName}`}
                </span>
                <button
                  type="button"
                  onClick={handleLogoutOrSwitch}
                  className="text-[11px] font-semibold text-[#c97f4c] cursor-pointer shrink-0"
                >
                  Log out
                </button>
              </div>
            )}

            {authChoice === 'pick' && (
              <div className="space-y-2.5">
                <p className="text-xs text-[#9fb5cb] leading-relaxed">
                  Choose how you’re visiting Waveland Island:
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setConnectError('');
                    setAuthChoice('guest');
                  }}
                  className="w-full p-3.5 rounded-xl border border-[#5fa99c]/50 bg-[#5fa99c]/14 text-left cursor-pointer hover:bg-[#5fa99c]/22 transition-colors"
                >
                  <div className="text-sm font-bold text-[#eef3f8]">
                    👋 I’m a Guest (enter your name)
                  </div>
                  <div className="text-[11px] text-[#b7c7d8] mt-0.5">
                    Watch Cappy explore, read his world, and chat as a friend of Viresh.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setConnectError('');
                    setAuthChoice('admin');
                  }}
                  className="w-full p-3.5 rounded-xl border border-[#c97f4c]/55 bg-[#c97f4c]/14 text-left cursor-pointer hover:bg-[#c97f4c]/22 transition-colors"
                >
                  <div className="text-sm font-bold text-[#eef3f8]">
                    👑 I’m Viresh (Admin — enter passport)
                  </div>
                  <div className="text-[11px] text-[#b7c7d8] mt-0.5">
                    Full creator access: approve builds, leave reminders, manage models & resets.
                  </div>
                </button>

                <div className="pt-1 flex items-center justify-between text-[11px] text-[#8ea4bc]">
                  <button
                    type="button"
                    onClick={() => setShowUrlField((v) => !v)}
                    className="underline cursor-pointer"
                  >
                    {showUrlField ? 'Hide Render URL' : 'Change Render URL'}
                  </button>
                  {authRole === 'none' && (
                    <button
                      type="button"
                      onClick={() => setConnectOpen(false)}
                      className="text-[#8ea4bc] hover:text-[#eef3f8] cursor-pointer"
                    >
                      Watch offline preview
                    </button>
                  )}
                </div>

                {showUrlField && (
                  <div>
                    <label htmlFor="pick-backend-url" className="block text-[11px] text-[#8ea4bc] mb-1">
                      Render Backend URL
                    </label>
                    <input
                      id="pick-backend-url"
                      type="url"
                      value={draftUrl}
                      onChange={(e) => setDraftUrl(e.target.value)}
                      placeholder="https://cappy-lord.onrender.com"
                      autoComplete="off"
                      className="w-full min-h-[40px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#07121e] text-[#eef3f8] text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            {authChoice === 'guest' && (
              <form onSubmit={handleGuestSubmit} className="space-y-3">
                {(showUrlField || !draftUrl) && (
                  <div>
                    <label htmlFor="guest-backend-url" className="block text-xs text-[#8ea4bc] mb-1">
                      Render Backend URL
                    </label>
                    <input
                      id="guest-backend-url"
                      type="url"
                      value={draftUrl}
                      onChange={(e) => setDraftUrl(e.target.value)}
                      placeholder="https://cappy-lord.onrender.com"
                      autoComplete="off"
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#07121e] text-[#eef3f8] text-xs"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="guest-name-input" className="block text-xs text-[#8ea4bc] mb-1">
                    Your first name or nickname
                  </label>
                  <input
                    id="guest-name-input"
                    type="text"
                    value={draftGuestName}
                    onChange={(e) => setDraftGuestName(e.target.value)}
                    placeholder="e.g. Alicia"
                    maxLength={28}
                    required
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#07121e] text-[#eef3f8] text-sm"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={connecting}
                    className="flex-1 min-h-[44px] rounded-lg bg-[#5fa99c] text-[#07111d] text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {connecting ? 'Entering...' : 'Enter as Guest'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConnectError('');
                      setAuthChoice('pick');
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-[#94b3d6]/25 text-xs font-semibold text-[#eef3f8] cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </form>
            )}

            {authChoice === 'admin' && (
              <form onSubmit={handleAdminSubmit} className="space-y-3">
                {(showUrlField || !draftUrl) && (
                  <div>
                    <label htmlFor="admin-backend-url" className="block text-xs text-[#8ea4bc] mb-1">
                      Render Backend URL
                    </label>
                    <input
                      id="admin-backend-url"
                      type="url"
                      value={draftUrl}
                      onChange={(e) => setDraftUrl(e.target.value)}
                      placeholder="https://cappy-lord.onrender.com"
                      autoComplete="off"
                      required
                      className="w-full min-h-[42px] px-3 rounded-lg border border-[#94b3d6]/20 bg-[#07121e] text-[#eef3f8] text-xs"
                    />
                  </div>
                )}
                <div>
                  <label htmlFor="admin-passport-input" className="block text-xs text-[#8ea4bc] mb-1">
                    Admin Passport (stored in localStorage: cappy_admin_passport)
                  </label>
                  <input
                    id="admin-passport-input"
                    type="password"
                    value={draftPw}
                    onChange={(e) => setDraftPw(e.target.value)}
                    placeholder="ADMIN_PASSPORT from Render"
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
                    {connecting ? 'Verifying...' : 'Unlock Admin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConnectError('');
                      setAuthChoice('pick');
                    }}
                    className="min-h-[44px] px-3.5 rounded-lg border border-[#94b3d6]/25 text-xs font-semibold text-[#eef3f8] cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </form>
            )}

            {connectError && (
              <div className="text-xs text-[#f3c4c4]">{connectError}</div>
            )}
          </div>
        </div>
      )}

      {/* Interactive Music Studio Modal (5 playable instruments + Grand Staff + Saves + Share) */}
      <MusicStudioModal
        open={studioOpen}
        initialInstrument={studioInstrument}
        isAdmin={isAdmin}
        authorName={isAdmin ? 'Cappy' : guestName || 'Visitor'}
        cappySongs={cappySongs}
        visitorSongs={visitorSongs}
        loadedSharedSong={sharedSong}
        onSaveSong={handleSaveStudioSong}
        onDeleteSong={handleDeleteStudioSong}
        onClose={() => setStudioOpen(false)}
      />
    </div>
  );
}
