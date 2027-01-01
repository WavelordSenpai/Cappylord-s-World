// ============================================================================
// CAPPYLORD — src/lib/studioStorage.ts
// Music Studio types, exact equal-temperament MIDI / notation math,
// separate Cappy vs Visitor saves (backend + localStorage fallback),
// and URL-safe shareable link encoding/decoding.
// ============================================================================

export type StudioInstrument = 'piano' | 'steel_pan' | 'violin' | 'hang_drum' | 'guitar';
export type SongOwnerBucket = 'cappy' | 'visitor';

export interface RecordedNoteEvent {
  id: string;
  midi: number; // Exact MIDI note 21 (A0) .. 108 (C8)
  instrument: StudioInstrument;
  startMs: number; // Offset from recording start
  durationMs: number; // Held duration (defaults >= 250ms for crisp notation)
  velocity?: number; // 0..1
}

export interface StudioSong {
  id: string;
  title: string;
  ownerBucket: SongOwnerBucket; // Strictly separated: 'cappy' vs 'visitor'
  authorName: string;
  bpm: number;
  timeSignature: '4/4';
  primaryInstrument: StudioInstrument;
  notes: RecordedNoteEvent[];
  createdAt: string;
  source?: 'server' | 'local' | 'shared';
}

export const STUDIO_INSTRUMENT_META: Record<
  StudioInstrument,
  { id: StudioInstrument; label: string; shortLabel: string; description: string }
> = {
  piano: {
    id: 'piano',
    label: 'Piano (88 Keys)',
    shortLabel: 'Piano',
    description: 'Full A0–C8 concert keyboard with exact pitch',
  },
  steel_pan: {
    id: 'steel_pan',
    label: 'Steel Pan',
    shortLabel: 'Steel Pan',
    description: 'Trinidad tenor pan with shimmering Caribbean tone',
  },
  violin: {
    id: 'violin',
    label: 'Violin',
    shortLabel: 'Violin',
    description: 'Pluck (pizzicato) or bow G3–E6 strings & fingerboard',
  },
  hang_drum: {
    id: 'hang_drum',
    label: 'Hang Drum',
    shortLabel: 'Hang Drum',
    description: 'D Kurd 9-note handpan with warm resonant bloom',
  },
  guitar: {
    id: 'guitar',
    label: 'Guitar',
    shortLabel: 'Guitar',
    description: '6-string acoustic fretboard with strums & plucks',
  },
};

export const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const NOTE_NAMES_DISPLAY = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
// Diatonic letter index within octave (C=0, D=1, E=2, F=3, G=4, A=5, B=6)
const CHROMATIC_TO_DIATONIC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6] as const;
const CHROMATIC_IS_SHARP = [false, true, false, true, false, false, true, false, true, false, true, false] as const;

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteInfo(midi: number): {
  midi: number;
  name: string;
  displayName: string;
  letter: string;
  octave: number;
  isSharp: boolean;
  isBlack: boolean;
  diatonicStep: number; // Absolute diatonic index where C4 (MIDI 60) = 28 (4*7 + 0)
  freq: number;
} {
  const clamped = Math.max(21, Math.min(108, Math.round(midi)));
  const pc = ((clamped % 12) + 12) % 12;
  const octave = Math.floor(clamped / 12) - 1;
  const letter = NOTE_NAMES_SHARP[pc].charAt(0);
  const isSharp = CHROMATIC_IS_SHARP[pc];
  const diatonicStep = octave * 7 + CHROMATIC_TO_DIATONIC[pc];
  return {
    midi: clamped,
    name: `${NOTE_NAMES_SHARP[pc]}${octave}`,
    displayName: `${NOTE_NAMES_DISPLAY[pc]}${octave}`,
    letter,
    octave,
    isSharp,
    isBlack: isSharp,
    diatonicStep,
    freq: midiToFreq(clamped),
  };
}

export function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return CHROMATIC_IS_SHARP[pc];
}

// ============================================================================
// Local storage buckets (strictly separated keys: Cappy vs Visitor)
// ============================================================================
const LOCAL_CAPPY_SONGS_KEY = 'cappylord_studio_songs_cappy_v1';
const LOCAL_VISITOR_SONGS_KEY = 'cappylord_studio_songs_visitor_v1';

function readSongList(key: string): StudioSong[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s) => s && typeof s.id === 'string' && Array.isArray(s.notes));
  } catch {
    return [];
  }
}

function writeSongList(key: string, songs: StudioSong[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(songs.slice(0, 40)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalStudioSongs(): { cappy: StudioSong[]; visitor: StudioSong[] } {
  return {
    cappy: readSongList(LOCAL_CAPPY_SONGS_KEY).map((s) => ({ ...s, ownerBucket: 'cappy', source: 'local' })),
    visitor: readSongList(LOCAL_VISITOR_SONGS_KEY).map((s) => ({ ...s, ownerBucket: 'visitor', source: 'local' })),
  };
}

export function saveLocalStudioSong(song: StudioSong): void {
  const key = song.ownerBucket === 'cappy' ? LOCAL_CAPPY_SONGS_KEY : LOCAL_VISITOR_SONGS_KEY;
  const existing = readSongList(key).filter((s) => s.id !== song.id);
  writeSongList(key, [song, ...existing]);
}

export function deleteLocalStudioSong(id: string, bucket: SongOwnerBucket): void {
  const key = bucket === 'cappy' ? LOCAL_CAPPY_SONGS_KEY : LOCAL_VISITOR_SONGS_KEY;
  const next = readSongList(key).filter((s) => s.id !== id);
  writeSongList(key, next);
}

export function mergeSongBuckets(
  serverSongs: { cappy?: StudioSong[]; visitor?: StudioSong[] } | null | undefined,
  localSongs: { cappy: StudioSong[]; visitor: StudioSong[] }
): { cappy: StudioSong[]; visitor: StudioSong[] } {
  const mergeOne = (srv: StudioSong[] | undefined, loc: StudioSong[], bucket: SongOwnerBucket) => {
    const byId = new Map<string, StudioSong>();
    for (const s of loc) {
      if (s && s.id) byId.set(s.id, { ...s, ownerBucket: bucket });
    }
    if (Array.isArray(srv)) {
      for (const s of srv) {
        if (s && s.id) byId.set(s.id, { ...s, ownerBucket: bucket, source: 'server' });
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
  };
  return {
    cappy: mergeOne(serverSongs?.cappy, localSongs.cappy, 'cappy'),
    visitor: mergeOne(serverSongs?.visitor, localSongs.visitor, 'visitor'),
  };
}

// ============================================================================
// URL-safe shareable song links (?song=v1.<base64url> or ?song=<serverId>)
// ============================================================================
function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u: string): string | null {
  try {
    const padded = b64u.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

const INST_CODES: Record<StudioInstrument, number> = {
  piano: 0,
  steel_pan: 1,
  violin: 2,
  hang_drum: 3,
  guitar: 4,
};
const CODE_TO_INST: StudioInstrument[] = ['piano', 'steel_pan', 'violin', 'hang_drum', 'guitar'];

export function buildShareLinkForSong(song: StudioSong): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  // Compact tuple payload makes links work for anyone immediately, even offline!
  const compact = {
    v: 1,
    t: song.title.slice(0, 60),
    b: song.ownerBucket === 'cappy' ? 'c' : 'v',
    a: song.authorName.slice(0, 32),
    m: Math.max(40, Math.min(220, Math.round(song.bpm || 100))),
    i: INST_CODES[song.primaryInstrument] ?? 0,
    n: song.notes.slice(0, 140).map((ev) => [
      Math.round(ev.midi),
      INST_CODES[ev.instrument] ?? 0,
      Math.round(ev.startMs),
      Math.max(120, Math.round(ev.durationMs || 400)),
    ]),
  };
  const encoded = `v1.${toBase64Url(JSON.stringify(compact))}`;
  return `${base}?song=${encodeURIComponent(encoded)}`;
}

export function decodeSharedSongParam(rawParam: string): StudioSong | null {
  if (!rawParam || !rawParam.startsWith('v1.')) return null;
  const jsonStr = fromBase64Url(rawParam.slice(3));
  if (!jsonStr) return null;
  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.n)) return null;
    const notes: RecordedNoteEvent[] = parsed.n
      .slice(0, 200)
      .filter((arr: unknown): arr is number[] => Array.isArray(arr) && arr.length >= 4)
      .map((arr: number[], idx: number) => ({
        id: `sh_${idx}_${arr[2]}`,
        midi: Math.max(21, Math.min(108, Math.round(Number(arr[0]) || 60))),
        instrument: CODE_TO_INST[Number(arr[1])] || 'piano',
        startMs: Math.max(0, Number(arr[2]) || 0),
        durationMs: Math.max(120, Math.min(8000, Number(arr[3]) || 400)),
      }));
    return {
      id: `shared_${Date.now().toString(36)}`,
      title: String(parsed.t || 'Shared Song').slice(0, 60),
      ownerBucket: parsed.b === 'c' ? 'cappy' : 'visitor',
      authorName: String(parsed.a || (parsed.b === 'c' ? 'Cappy' : 'Visitor')).slice(0, 32),
      bpm: Math.max(40, Math.min(220, Number(parsed.m) || 100)),
      timeSignature: '4/4',
      primaryInstrument: CODE_TO_INST[Number(parsed.i)] || 'piano',
      notes,
      createdAt: new Date().toISOString(),
      source: 'shared',
    };
  } catch {
    return null;
  }
}

export function createStarterMelody(instrument: StudioInstrument, bucket: SongOwnerBucket): StudioSong {
  // Simple, clean C major island motif for testing playback & notation instantly
  const seq: Array<[number, number, number]> = [
    [60, 0, 500],
    [64, 500, 500],
    [67, 1000, 500],
    [72, 1500, 500],
    [71, 2000, 500],
    [67, 2500, 500],
    [64, 3000, 500],
    [60, 3500, 1000],
  ];
  return {
    id: `demo_${Date.now().toString(36)}`,
    title: 'Lagoon Breeze Motif',
    ownerBucket: bucket,
    authorName: bucket === 'cappy' ? 'Cappy' : 'Visitor',
    bpm: 120,
    timeSignature: '4/4',
    primaryInstrument: instrument,
    notes: seq.map(([midi, startMs, durationMs], idx) => ({
      id: `d_${idx}`,
      midi,
      instrument,
      startMs,
      durationMs,
      velocity: 0.8,
    })),
    createdAt: new Date().toISOString(),
    source: 'local',
  };
}
