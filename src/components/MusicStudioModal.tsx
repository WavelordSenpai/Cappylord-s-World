// ============================================================================
// CAPPYLORD — src/components/MusicStudioModal.tsx
// Full interactive Music Studio with 5 playable instruments:
//   1. Piano (all 88 keys A0–C8, exact pitch, scrollable + octave jumps)
//   2. Steel Pan (circular Caribbean tenor pan)
//   3. Violin (4 open strings + fingerboard + Pluck/Bow toggle)
//   4. Hang Drum (sculpted D Kurd 9-note handpan + harmonics)
//   5. Guitar (6-string fretboard frets 0–7 + chord strummers)
// Plus Studio Mic toggle, Record/Stop/Play/Loop/Metronome, real-time accurate
// Grand Staff notation, separate Cappy vs Visitor saves, and shareable links.
// ============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Link2,
  Mic,
  MicOff,
  Music2,
  Play,
  Repeat,
  Save,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { SheetMusicStaff } from './SheetMusicStaff';
import { studioAudio } from '../lib/studioAudio';
import {
  STUDIO_INSTRUMENT_META,
  buildShareLinkForSong,
  createStarterMelody,
  isBlackKey,
  midiToNoteInfo,
  type RecordedNoteEvent,
  type SongOwnerBucket,
  type StudioInstrument,
  type StudioSong,
} from '../lib/studioStorage';

interface MusicStudioModalProps {
  open: boolean;
  initialInstrument?: StudioInstrument;
  isAdmin: boolean;
  authorName: string;
  cappySongs: StudioSong[];
  visitorSongs: StudioSong[];
  loadedSharedSong?: StudioSong | null;
  onSaveSong: (song: StudioSong) => Promise<{ ok: boolean; error?: string; song?: StudioSong }>;
  onDeleteSong: (id: string, bucket: SongOwnerBucket) => Promise<void>;
  onClose: () => void;
}

// Steel Pan notes arranged radially (outer ring = lower octave, inner ring = upper)
const STEEL_PAN_OUTER = [
  { midi: 60, label: 'C4' },
  { midi: 67, label: 'G4' },
  { midi: 62, label: 'D4' },
  { midi: 69, label: 'A4' },
  { midi: 64, label: 'E4' },
  { midi: 71, label: 'B4' },
  { midi: 66, label: 'F♯4' },
  { midi: 61, label: 'C♯4' },
  { midi: 68, label: 'G♯4' },
  { midi: 63, label: 'D♯4' },
  { midi: 70, label: 'A♯4' },
  { midi: 65, label: 'F4' },
];
const STEEL_PAN_INNER = [
  { midi: 72, label: 'C5' },
  { midi: 79, label: 'G5' },
  { midi: 74, label: 'D5' },
  { midi: 81, label: 'A5' },
  { midi: 76, label: 'E5' },
  { midi: 83, label: 'B5' },
  { midi: 77, label: 'F5' },
];
const STEEL_PAN_CENTER = [
  { midi: 84, label: 'C6' },
  { midi: 86, label: 'D6' },
  { midi: 88, label: 'E6' },
];

// Hang Drum D Kurd tuning + top harmonic pads
const HANG_DRUM_RING = [
  { midi: 57, label: 'A3' },
  { midi: 58, label: 'B♭3' },
  { midi: 60, label: 'C4' },
  { midi: 62, label: 'D4' },
  { midi: 64, label: 'E4' },
  { midi: 65, label: 'F4' },
  { midi: 67, label: 'G4' },
  { midi: 69, label: 'A4' },
];
const HANG_HARMONICS = [
  { midi: 72, label: 'C5' },
  { midi: 74, label: 'D5' },
  { midi: 76, label: 'E5' },
  { midi: 77, label: 'F5' },
];

// Violin strings (G3, D4, A4, E5) + frets/positions (0..7 semitones + high ext)
const VIOLIN_STRINGS = [
  { name: 'E5', openMidi: 76, color: '#e5eef8' },
  { name: 'A4', openMidi: 69, color: '#d6c39c' },
  { name: 'D4', openMidi: 62, color: '#c9a36f' },
  { name: 'G3', openMidi: 55, color: '#b47f4e' },
];

// Standard Acoustic Guitar (high E4 top -> low E2 bottom)
const GUITAR_STRINGS = [
  { name: 'e4', openMidi: 64, thickness: 1.5 },
  { name: 'B3', openMidi: 59, thickness: 2 },
  { name: 'G3', openMidi: 55, thickness: 2.5 },
  { name: 'D3', openMidi: 50, thickness: 3 },
  { name: 'A2', openMidi: 45, thickness: 3.5 },
  { name: 'E2', openMidi: 40, thickness: 4 },
];

const GUITAR_CHORDS: Array<{ name: string; midis: number[] }> = [
  { name: 'C', midis: [48, 52, 55, 60, 64] },
  { name: 'G', midis: [43, 47, 50, 55, 59, 67] },
  { name: 'Am', midis: [45, 52, 57, 60, 64] },
  { name: 'F', midis: [41, 48, 53, 57, 60, 65] },
  { name: 'Em', midis: [40, 47, 52, 55, 59, 64] },
  { name: 'D', midis: [50, 57, 62, 66] },
];

// Computer keyboard mapping around Middle C4 (MIDI 60)
const KEYBOARD_MIDI_MAP: Record<string, number> = {
  KeyZ: 48, KeyX: 50, KeyC: 52, KeyV: 53, KeyB: 55, KeyN: 57, KeyM: 59,
  KeyA: 60, KeyW: 61, KeyS: 62, KeyE: 63, KeyD: 64, KeyF: 65, KeyT: 66,
  KeyG: 67, KeyY: 68, KeyH: 69, KeyU: 70, KeyJ: 71, KeyK: 72, KeyO: 73,
  KeyL: 74, KeyP: 75, Semicolon: 76,
};

// All 88 piano keys: MIDI 21 (A0) .. 108 (C8)
const PIANO_ALL_88 = Array.from({ length: 88 }, (_, i) => 21 + i);
const WHITE_KEYS_88 = PIANO_ALL_88.filter((m) => !isBlackKey(m));
const WHITE_KEY_W = 28;
const BLACK_KEY_W = 18;
const PIANO_TOTAL_W = WHITE_KEYS_88.length * WHITE_KEY_W;

export function MusicStudioModal({
  open,
  initialInstrument = 'piano',
  isAdmin,
  authorName,
  cappySongs,
  visitorSongs,
  loadedSharedSong = null,
  onSaveSong,
  onDeleteSong,
  onClose,
}: MusicStudioModalProps) {
  const [instrument, setInstrument] = useState<StudioInstrument>(initialInstrument);
  const [violinMode, setViolinMode] = useState<'pluck' | 'bow'>('pluck');
  const [sustain, setSustain] = useState(false);
  const [bpm, setBpm] = useState(110);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micStatus, setMicStatus] = useState('');

  // Recording & Notation State
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopOn, setLoopOn] = useState(false);
  const [notes, setNotes] = useState<RecordedNoteEvent[]>([]);
  const [songTitle, setSongTitle] = useState('Island Session');
  const [saveBucket, setSaveBucket] = useState<SongOwnerBucket>(isAdmin ? 'cappy' : 'visitor');
  const [libraryTab, setLibraryTab] = useState<SongOwnerBucket>(isAdmin ? 'cappy' : 'visitor');
  const [activeMidiSet, setActiveMidiSet] = useState<Set<number>>(new Set());
  const [activeNoteIds, setActiveNoteIds] = useState<Set<string>>(new Set());
  const [livePreviewNotes, setLivePreviewNotes] = useState<Array<{ id: string; midi: number; atMs: number }>>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saveDrawerOpen, setSaveDrawerOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const recStartRef = useRef<number>(0);
  const recTimerRef = useRef<number | null>(null);
  const playbackTimersRef = useRef<number[]>([]);
  const pressStartByMidiRef = useRef<Map<number, { startMs: number; id: string }>>(new Map());
  const pianoScrollRef = useRef<HTMLDivElement | null>(null);
  const freePlayCursorRef = useRef<number>(0);
  const freePlayLastAtRef = useRef<number>(0);

  // Sync initial instrument when opened via 3D instrument click
  useEffect(() => {
    if (open) {
      setInstrument(initialInstrument);
    }
  }, [open, initialInstrument]);

  // Load shared link song automatically if present
  useEffect(() => {
    if (loadedSharedSong && loadedSharedSong.notes.length > 0) {
      setSongTitle(loadedSharedSong.title);
      setBpm(loadedSharedSong.bpm || 110);
      setInstrument(loadedSharedSong.primaryInstrument || 'piano');
      setNotes(loadedSharedSong.notes);
      setStatusMsg(`Loaded shared song: "${loadedSharedSong.title}" by ${loadedSharedSong.authorName}`);
      setShareUrl(window.location.href);
    }
  }, [loadedSharedSong]);

  // Scroll piano to Middle C4 on mount / switch to piano
  useEffect(() => {
    if (open && instrument === 'piano' && pianoScrollRef.current) {
      const c4Idx = WHITE_KEYS_88.indexOf(60);
      if (c4Idx >= 0) {
        const target = Math.max(0, c4Idx * WHITE_KEY_W - pianoScrollRef.current.clientWidth * 0.42);
        pianoScrollRef.current.scrollLeft = target;
      }
    }
  }, [open, instrument]);

  // Clean up mic and timers on unmount/close
  const stopPlayback = useCallback(() => {
    for (const id of playbackTimersRef.current) {
      window.clearTimeout(id);
    }
    playbackTimersRef.current = [];
    setIsPlaying(false);
    setActiveNoteIds(new Set());
  }, []);

  useEffect(() => {
    if (!open) {
      stopPlayback();
      setIsRecording(false);
      setMetronomeOn(false);
      studioAudio.stopMicMonitor();
      setMicOn(false);
    }
  }, [open, stopPlayback]);

  useEffect(() => {
    studioAudio.setSustain(sustain);
  }, [sustain]);

  // Metronome loop
  useEffect(() => {
    if (!open || !metronomeOn) return;
    let beat = 0;
    const ms = 60000 / Math.max(40, Math.min(220, bpm));
    studioAudio.playMetronomeClick(true);
    const id = window.setInterval(() => {
      beat = (beat + 1) % 4;
      studioAudio.playMetronomeClick(beat === 0);
    }, ms);
    return () => window.clearInterval(id);
  }, [open, metronomeOn, bpm]);

  // Recording clock
  useEffect(() => {
    if (!isRecording) {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
      return;
    }
    recTimerRef.current = window.setInterval(() => {
      setElapsedSec((Date.now() - recStartRef.current) / 1000);
    }, 100);
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
    };
  }, [isRecording]);

  const flashMidi = useCallback((midi: number, durationMs = 260) => {
    setActiveMidiSet((prev) => {
      const next = new Set(prev);
      next.add(midi);
      return next;
    });
    window.setTimeout(() => {
      setActiveMidiSet((prev) => {
        const next = new Set(prev);
        next.delete(midi);
        return next;
      });
    }, durationMs);
  }, []);

  const triggerNoteDown = useCallback(
    (midi: number, instOverride?: StudioInstrument, velocity = 0.82) => {
      const inst = instOverride || instrument;
      const clampedMidi = Math.max(21, Math.min(108, Math.round(midi)));
      studioAudio.playNote(inst, clampedMidi, {
        velocity,
        violinMode,
        durationSec: inst === 'violin' && violinMode === 'bow' ? 1.0 : undefined,
      });
      flashMidi(clampedMidi, inst === 'hang_drum' ? 420 : 260);

      const now = Date.now();
      const noteId = `n_${now}_${Math.random().toString(36).slice(2, 6)}`;
      setLivePreviewNotes((prev) => [...prev.slice(-12), { id: noteId, midi: clampedMidi, atMs: now }]);

      if (isRecording) {
        const startMs = Math.max(0, now - recStartRef.current);
        const ev: RecordedNoteEvent = {
          id: noteId,
          midi: clampedMidi,
          instrument: inst,
          startMs,
          durationMs: Math.round(60000 / Math.max(40, bpm)), // updated on release if held
          velocity,
        };
        pressStartByMidiRef.current.set(clampedMidi, { startMs, id: noteId });
        setNotes((prev) => [...prev.slice(-240), ev]);
      } else {
        // Free-play auto-notation: notes appear accurately on the Grand Staff immediately!
        const gap = now - freePlayLastAtRef.current;
        if (freePlayLastAtRef.current === 0 || gap > 8000) {
          freePlayCursorRef.current = 0;
        } else if (gap > 90) {
          // Quantize gentle spacing so chords stack cleanly and melody flows cleanly
          freePlayCursorRef.current += Math.min(1200, Math.max(240, gap));
        }
        freePlayLastAtRef.current = now;
        const ev: RecordedNoteEvent = {
          id: noteId,
          midi: clampedMidi,
          instrument: inst,
          startMs: freePlayCursorRef.current,
          durationMs: Math.round(60000 / Math.max(40, bpm)),
          velocity,
        };
        pressStartByMidiRef.current.set(clampedMidi, { startMs: ev.startMs, id: noteId });
        setNotes((prev) => [...prev.slice(-120), ev]);
      }
    },
    [instrument, violinMode, isRecording, bpm, flashMidi]
  );

  const triggerNoteUp = useCallback((midi: number) => {
    const held = pressStartByMidiRef.current.get(midi);
    if (!held) return;
    pressStartByMidiRef.current.delete(midi);
    const now = Date.now();
    const realDur = isRecording ? now - (recStartRef.current + held.startMs) : 0;
    if (realDur >= 140) {
      setNotes((prev) =>
        prev.map((ev) => (ev.id === held.id ? { ...ev, durationMs: Math.min(4000, Math.round(realDur)) } : ev))
      );
    }
  }, [isRecording]);

  // Computer keyboard playing when modal is open (ignored inside text inputs)
  useEffect(() => {
    if (!open) return;
    const heldKeys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const midi = KEYBOARD_MIDI_MAP[e.code];
      if (!midi || heldKeys.has(e.code)) return;
      heldKeys.add(e.code);
      triggerNoteDown(midi);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.code);
      const midi = KEYBOARD_MIDI_MAP[e.code];
      if (midi) triggerNoteUp(midi);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [open, triggerNoteDown, triggerNoteUp]);

  const handleToggleRecord = () => {
    if (isRecording) {
      setIsRecording(false);
      setStatusMsg(`Recorded ${notes.length} notes. Tap Save to keep & share!`);
    } else {
      stopPlayback();
      setNotes([]);
      setShareUrl('');
      freePlayCursorRef.current = 0;
      freePlayLastAtRef.current = 0;
      recStartRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      setStatusMsg('Recording live… play any instrument!');
    }
  };

  const playSongNotes = useCallback(
    (songNotes: RecordedNoteEvent[], shouldLoop = false) => {
      if (songNotes.length === 0) return;
      stopPlayback();
      setIsPlaying(true);
      const sorted = [...songNotes].sort((a, b) => a.startMs - b.startMs);
      const minStart = sorted[0]?.startMs || 0;
      const maxEnd = sorted.reduce(
        (m, ev) => Math.max(m, (ev.startMs - minStart) + Math.max(260, ev.durationMs || 400)),
        400
      );

      for (const ev of sorted) {
        const delay = Math.max(0, ev.startMs - minStart);
        const tId = window.setTimeout(() => {
          studioAudio.playNote(ev.instrument, ev.midi, {
            velocity: ev.velocity ?? 0.8,
            violinMode,
            durationSec: (ev.durationMs || 500) / 1000,
          });
          flashMidi(ev.midi, Math.min(480, Math.max(220, ev.durationMs || 300)));
          setActiveNoteIds((prev) => {
            const next = new Set(prev);
            next.add(ev.id);
            return next;
          });
          const endId = window.setTimeout(() => {
            setActiveNoteIds((prev) => {
              const next = new Set(prev);
              next.delete(ev.id);
              return next;
            });
          }, Math.min(600, Math.max(220, ev.durationMs || 300)));
          playbackTimersRef.current.push(endId);
        }, delay);
        playbackTimersRef.current.push(tId);
      }

      const doneId = window.setTimeout(() => {
        if (shouldLoop) {
          playSongNotes(sorted, true);
        } else {
          setIsPlaying(false);
          setActiveNoteIds(new Set());
        }
      }, maxEnd + 200);
      playbackTimersRef.current.push(doneId);
    },
    [stopPlayback, violinMode, flashMidi]
  );

  const handleToggleMic = async () => {
    if (micOn) {
      studioAudio.stopMicMonitor();
      setMicOn(false);
      setMicStatus('');
      return;
    }
    const res = await studioAudio.startMicMonitor();
    if (res.ok) {
      setMicOn(true);
      setMicStatus('Mic live (monitoring on)');
    } else {
      setMicOn(false);
      setMicStatus(res.error || 'Mic unavailable.');
    }
  };

  const handleSaveCurrentSong = async () => {
    if (notes.length === 0) {
      setStatusMsg('Play or record at least 1 note before saving.');
      return;
    }
    const cleanTitle = songTitle.trim().slice(0, 60) || 'Island Melody';
    const bucket: SongOwnerBucket = isAdmin ? saveBucket : 'visitor';
    const song: StudioSong = {
      id: `song_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      title: cleanTitle,
      ownerBucket: bucket,
      authorName: bucket === 'cappy' ? 'Cappy' : authorName || 'Visitor',
      bpm,
      timeSignature: '4/4',
      primaryInstrument: instrument,
      notes: [...notes],
      createdAt: new Date().toISOString(),
    };
    const res = await onSaveSong(song);
    if (res.ok) {
      const saved = res.song || song;
      const link = buildShareLinkForSong(saved);
      setShareUrl(link);
      setLibraryTab(bucket);
      setSaveDrawerOpen(false);
      setStatusMsg(`Saved "${saved.title}" to ${bucket === 'cappy' ? "Cappy's Saves" : 'Visitor Saves'}!`);
    } else {
      setStatusMsg(res.error || 'Could not save song.');
    }
  };

  const copyShareUrl = async (url: string, key: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      setShareUrl(url);
      setStatusMsg('Shareable link copied! Anyone opening it sees the sheet music and can play it.');
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setShareUrl(url);
      setStatusMsg('Share link ready below — tap & copy.');
    }
  };

  const handleStrumChord = (midis: number[]) => {
    midis.forEach((m, idx) => {
      window.setTimeout(() => {
        triggerNoteDown(m, 'guitar', 0.78);
      }, idx * 28);
    });
  };

  const jumpPianoToMidi = (midi: number) => {
    if (!pianoScrollRef.current) return;
    const whiteIdx = WHITE_KEYS_88.findIndex((m) => m >= midi);
    if (whiteIdx >= 0) {
      pianoScrollRef.current.scrollTo({
        left: Math.max(0, whiteIdx * WHITE_KEY_W - pianoScrollRef.current.clientWidth * 0.3),
        behavior: 'smooth',
      });
    }
  };

  // Precompute black-key X offsets for exact 88-key geometry
  const blackKeys88 = useMemo(() => {
    const out: Array<{ midi: number; leftPx: number; label: string }> = [];
    for (let i = 0; i < WHITE_KEYS_88.length; i++) {
      const wMidi = WHITE_KEYS_88[i];
      const nextMidi = wMidi + 1;
      if (nextMidi <= 108 && isBlackKey(nextMidi)) {
        out.push({
          midi: nextMidi,
          leftPx: (i + 1) * WHITE_KEY_W - BLACK_KEY_W / 2,
          label: midiToNoteInfo(nextMidi).displayName,
        });
      }
    }
    return out;
  }, []);

  if (!open) return null;

  const displayedSongs = libraryTab === 'cappy' ? cappySongs : visitorSongs;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#040a12]/90 backdrop-blur-sm">
      <div className="w-full max-w-[1140px] max-h-[95dvh] rounded-2xl border border-[#c97f4c]/40 bg-[#0b1827] text-[#eef3f8] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Studio Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#94b3d6]/15 bg-[#07121e] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#c97f4c]/20 border border-[#c97f4c]/50 flex items-center justify-center shrink-0">
              <Music2 className="w-5 h-5 text-[#f6bc7c]" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm sm:text-base tracking-wide text-[#eef3f8] truncate">
                Waveland Music Studio
              </div>
              <div className="text-[11px] text-[#9fb5cb] truncate">
                Play 5 live instruments · Auto Grand Staff notation · Save &amp; Share
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleMic()}
              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                micOn
                  ? 'border-[#e8645c] bg-[#e8645c]/25 text-[#ffdfd9]'
                  : 'border-[#94b3d6]/25 bg-[#102236] text-[#d7e3f0]'
              }`}
              title="Toggle live studio microphone monitor"
            >
              {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              {micOn ? 'Mic On' : 'Mic'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Music Studio"
              className="min-w-[36px] min-h-[36px] rounded-lg border border-[#94b3d6]/25 bg-[#102236] text-[#eef3f8] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Studio Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3">
          {/* Instrument Selector Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(STUDIO_INSTRUMENT_META) as StudioInstrument[]).map((id) => {
                const meta = STUDIO_INSTRUMENT_META[id];
                const active = instrument === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setInstrument(id)}
                    className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#c97f4c] border-[#c97f4c] text-[#07111d]'
                        : 'bg-[#102236] border-[#94b3d6]/25 text-[#d7e3f0] hover:border-[#c97f4c]/55'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] text-[#9fb5cb] flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 text-[#5fa99c]" />
              <span>{STUDIO_INSTRUMENT_META[instrument].description}</span>
            </div>
          </div>

          {/* Transport: Record, Play, Loop, Metronome, BPM, Save, Clear */}
          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-[#94b3d6]/18 bg-[#07121e]/85">
            <button
              type="button"
              onClick={handleToggleRecord}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                isRecording
                  ? 'bg-[#c4453d] border-[#ff897d] text-white animate-pulse'
                  : 'bg-[#2a1518] border-[#c46a6a]/60 text-[#ffd5cf] hover:bg-[#3a1c20]'
              }`}
            >
              {isRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Circle className="w-3.5 h-3.5 fill-current" />}
              {isRecording ? `Stop (${elapsedSec.toFixed(1)}s)` : 'Record'}
            </button>

            <button
              type="button"
              disabled={notes.length === 0}
              onClick={() => (isPlaying ? stopPlayback() : playSongNotes(notes, loopOn))}
              className="min-h-[36px] px-3 rounded-lg bg-[#5fa99c] text-[#07111d] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              {isPlaying ? 'Stop' : 'Play'}
            </button>

            <button
              type="button"
              onClick={() => setLoopOn((v) => !v)}
              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                loopOn
                  ? 'border-[#5fa99c] bg-[#5fa99c]/25 text-[#d8fbf4]'
                  : 'border-[#94b3d6]/25 bg-[#102236] text-[#9fb5cb]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              Loop
            </button>

            <button
              type="button"
              onClick={() => setMetronomeOn((v) => !v)}
              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                metronomeOn
                  ? 'border-[#c97f4c] bg-[#c97f4c]/25 text-[#ffe6c9]'
                  : 'border-[#94b3d6]/25 bg-[#102236] text-[#9fb5cb]'
              }`}
            >
              Metronome
            </button>

            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#b7c7d8] px-1">
              BPM
              <input
                type="number"
                min={40}
                max={220}
                value={bpm}
                onChange={(e) => setBpm(Math.max(40, Math.min(220, Number(e.target.value) || 100)))}
                className="w-14 px-2 py-1 rounded-md bg-[#0b1827] border border-[#94b3d6]/30 text-[#eef3f8] text-xs font-mono"
              />
            </label>

            <button
              type="button"
              onClick={() => setSaveDrawerOpen((v) => !v)}
              disabled={notes.length === 0}
              className="min-h-[36px] px-3 rounded-lg border border-[#c97f4c]/60 bg-[#c97f4c]/20 text-[#fff1dd] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Save className="w-3.5 h-3.5" />
              Save &amp; Share
            </button>

            <button
              type="button"
              onClick={() => {
                const demo = createStarterMelody(instrument, isAdmin ? 'cappy' : 'visitor');
                setSongTitle(demo.title);
                setBpm(demo.bpm);
                setNotes(demo.notes);
                setShareUrl('');
                setStatusMsg('Loaded starter motif — tap Play to hear it and watch the staff!');
              }}
              className="min-h-[36px] px-2.5 rounded-lg border border-[#94b3d6]/25 bg-[#102236] text-[#d7e3f0] text-[11px] font-medium cursor-pointer"
            >
              Try Sample
            </button>

            <button
              type="button"
              onClick={() => {
                stopPlayback();
                setIsRecording(false);
                setNotes([]);
                setShareUrl('');
                freePlayCursorRef.current = 0;
                freePlayLastAtRef.current = 0;
                setStatusMsg('Cleared sheet music.');
              }}
              className="min-h-[36px] px-2.5 rounded-lg border border-[#c46a6a]/35 bg-[#102236] text-[#f3c4c4] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>

          {/* Save & Share Drawer */}
          {saveDrawerOpen && (
            <div className="p-3 rounded-xl border border-[#c97f4c]/45 bg-[#132234] flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[180px] space-y-1">
                <label className="block text-[11px] text-[#b7c7d8] font-medium">Song Title</label>
                <input
                  type="text"
                  value={songTitle}
                  maxLength={60}
                  onChange={(e) => setSongTitle(e.target.value)}
                  placeholder="My Lagoon Song"
                  className="w-full min-h-[36px] px-3 rounded-lg bg-[#07121e] border border-[#94b3d6]/30 text-[#eef3f8] text-xs"
                />
              </div>
              {isAdmin ? (
                <div className="space-y-1">
                  <label className="block text-[11px] text-[#b7c7d8] font-medium">Save To</label>
                  <select
                    value={saveBucket}
                    onChange={(e) => setSaveBucket(e.target.value === 'visitor' ? 'visitor' : 'cappy')}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#07121e] border border-[#94b3d6]/30 text-[#eef3f8] text-xs cursor-pointer"
                  >
                    <option value="cappy">Cappy&apos;s Saves</option>
                    <option value="visitor">Visitor Saves</option>
                  </select>
                </div>
              ) : (
                <div className="text-[11px] text-[#9fb5cb] px-2 py-2">
                  Saves to <strong className="text-[#5fa99c]">Visitor Saves</strong> ({authorName || 'Visitor'})
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleSaveCurrentSong()}
                className="min-h-[36px] px-4 rounded-lg bg-[#c97f4c] text-[#07111d] text-xs font-bold cursor-pointer"
              >
                Save Recording
              </button>
            </div>
          )}

          {/* Status & Generated Share Link */}
          {(statusMsg || micStatus || shareUrl) && (
            <div className="px-3 py-2 rounded-lg border border-[#94b3d6]/20 bg-[#07121e]/75 text-[11.5px] space-y-1.5">
              {(statusMsg || micStatus) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#f6bc7c]">{statusMsg}</span>
                  {micStatus && <span className="text-[#7ee0d1] font-mono">{micStatus}</span>}
                </div>
              )}
              {shareUrl && (
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#94b3d6]/12">
                  <span className="text-[#9fb5cb] shrink-0">Shareable link:</span>
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="flex-1 min-w-[160px] px-2 py-1 rounded bg-[#04090f] border border-[#5fa99c]/35 text-[10.5px] font-mono text-[#d7faf3]"
                  />
                  <button
                    type="button"
                    onClick={() => void copyShareUrl(shareUrl, 'active')}
                    className="min-h-[28px] px-2.5 rounded bg-[#5fa99c] text-[#07111d] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'active' ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                    {copiedKey === 'active' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* AUTO MUSICAL NOTATION — Real-Time Grand Staff */}
          <SheetMusicStaff
            title={songTitle}
            authorName={isAdmin && saveBucket === 'cappy' ? 'Cappy' : authorName || 'Visitor'}
            bpm={bpm}
            notes={notes}
            activeNoteIds={activeNoteIds}
            liveNotes={livePreviewNotes}
            isRecording={isRecording}
          />

          {/* ACTIVE INSTRUMENT PLAY AREA */}
          <div className="rounded-xl border border-[#94b3d6]/20 bg-[#07121e]/90 p-3 space-y-2.5">
            {/* 1. PIANO — All 88 keys A0 (21) .. C8 (108) */}
            {instrument === 'piano' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#9fb5cb] font-semibold">Jump to octave:</span>
                    {[
                      ['A0–B1', 21],
                      ['C2–B3', 36],
                      ['Middle C4', 60],
                      ['C5–B6', 72],
                      ['C7–C8', 96],
                    ].map(([lbl, m]) => (
                      <button
                        key={String(lbl)}
                        type="button"
                        onClick={() => jumpPianoToMidi(Number(m))}
                        className="min-h-[28px] px-2 rounded border border-[#94b3d6]/25 bg-[#102236] text-[#d7e3f0] cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSustain((v) => !v)}
                      className={`min-h-[28px] px-2.5 rounded border font-semibold cursor-pointer ${
                        sustain
                          ? 'border-[#c97f4c] bg-[#c97f4c]/25 text-[#ffe6c9]'
                          : 'border-[#94b3d6]/25 bg-[#102236] text-[#9fb5cb]'
                      }`}
                    >
                      Sustain: {sustain ? 'On' : 'Off'}
                    </button>
                    <span className="text-[#8ea4bc] hidden sm:inline">Keys: A–L / W–P</span>
                  </div>
                </div>

                <div ref={pianoScrollRef} className="overflow-x-auto pb-2 touch-pan-x">
                  <div className="relative select-none" style={{ width: PIANO_TOTAL_W, height: 148 }}>
                    {/* 52 White keys */}
                    {WHITE_KEYS_88.map((midi, i) => {
                      const info = midiToNoteInfo(midi);
                      const isPressed = activeMidiSet.has(midi);
                      const isMiddleC = midi === 60;
                      return (
                        <button
                          key={midi}
                          type="button"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            triggerNoteDown(midi, 'piano');
                          }}
                          onPointerUp={() => triggerNoteUp(midi)}
                          onPointerLeave={() => triggerNoteUp(midi)}
                          aria-label={`Piano key ${info.displayName}`}
                          className={`absolute top-0 border border-[#475569]/60 rounded-b-md flex flex-col justify-end items-center pb-1.5 cursor-pointer transition-colors ${
                            isPressed
                              ? 'bg-[#f6bc7c] text-[#0b1827]'
                              : isMiddleC
                              ? 'bg-[#fff2dc] text-[#7c3e10]'
                              : 'bg-[#f8fafc] text-[#475569] hover:bg-[#e7eef5]'
                          }`}
                          style={{
                            left: i * WHITE_KEY_W,
                            width: WHITE_KEY_W,
                            height: 142,
                          }}
                        >
                          <span className="text-[8.5px] font-mono font-bold leading-none">
                            {info.letter === 'C' || midi === 21 ? info.displayName : ''}
                          </span>
                        </button>
                      );
                    })}

                    {/* 36 Black keys */}
                    {blackKeys88.map((bk) => {
                      const isPressed = activeMidiSet.has(bk.midi);
                      return (
                        <button
                          key={bk.midi}
                          type="button"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            triggerNoteDown(bk.midi, 'piano');
                          }}
                          onPointerUp={() => triggerNoteUp(bk.midi)}
                          onPointerLeave={() => triggerNoteUp(bk.midi)}
                          aria-label={`Piano key ${bk.label}`}
                          className={`absolute top-0 rounded-b-md border border-[#0b1827] z-10 flex flex-col justify-end items-center pb-1 cursor-pointer transition-colors ${
                            isPressed
                              ? 'bg-[#c97f4c] text-[#07111d]'
                              : 'bg-[#17202c] text-[#94a3b8] hover:bg-[#243244]'
                          }`}
                          style={{
                            left: bk.leftPx,
                            width: BLACK_KEY_W,
                            height: 88,
                          }}
                        >
                          <span className="text-[7px] font-mono leading-none">♯</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 2. STEEL PAN — Trinidad Tenor Pan */}
            {instrument === 'steel_pan' && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
                <div className="relative w-[300px] h-[300px] sm:w-[340px] sm:h-[340px] rounded-full bg-gradient-to-br from-[#cbd5e1] via-[#94a3b8] to-[#64748b] border-[8px] border-[#475569] shadow-[inset_0_8px_24px_rgba(0,0,0,0.45)] shrink-0">
                  {STEEL_PAN_OUTER.map((n, idx) => {
                    const ang = (idx / STEEL_PAN_OUTER.length) * Math.PI * 2 - Math.PI / 2;
                    const r = 39;
                    const pressed = activeMidiSet.has(n.midi);
                    return (
                      <button
                        key={n.midi}
                        type="button"
                        onPointerDown={() => triggerNoteDown(n.midi, 'steel_pan')}
                        className={`absolute w-11 h-11 rounded-full border-2 font-mono text-[10px] font-bold flex items-center justify-center cursor-pointer transition-transform ${
                          pressed
                            ? 'bg-[#f6bc7c] border-white text-[#07111d] scale-95'
                            : 'bg-[#dbe4ee]/65 border-[#475569]/70 text-[#0f172a] hover:bg-white/80'
                        }`}
                        style={{
                          left: `${50 + Math.cos(ang) * r}%`,
                          top: `${50 + Math.sin(ang) * r}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                      >
                        {n.label}
                      </button>
                    );
                  })}
                  {STEEL_PAN_INNER.map((n, idx) => {
                    const ang = (idx / STEEL_PAN_INNER.length) * Math.PI * 2 - Math.PI / 2;
                    const r = 21.5;
                    const pressed = activeMidiSet.has(n.midi);
                    return (
                      <button
                        key={n.midi}
                        type="button"
                        onPointerDown={() => triggerNoteDown(n.midi, 'steel_pan')}
                        className={`absolute w-9 h-9 rounded-full border font-mono text-[9.5px] font-bold flex items-center justify-center cursor-pointer transition-transform ${
                          pressed
                            ? 'bg-[#5fa99c] border-white text-[#07111d] scale-95'
                            : 'bg-[#e2e8f0]/80 border-[#334155]/70 text-[#0f172a] hover:bg-white'
                        }`}
                        style={{
                          left: `${50 + Math.cos(ang) * r}%`,
                          top: `${50 + Math.sin(ang) * r}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                      >
                        {n.label}
                      </button>
                    );
                  })}
                  {STEEL_PAN_CENTER.map((n, idx) => {
                    const offset = (idx - 1) * 18;
                    const pressed = activeMidiSet.has(n.midi);
                    return (
                      <button
                        key={n.midi}
                        type="button"
                        onPointerDown={() => triggerNoteDown(n.midi, 'steel_pan')}
                        className={`absolute w-8 h-8 rounded-full border font-mono text-[9px] font-bold flex items-center justify-center cursor-pointer ${
                          pressed
                            ? 'bg-[#c97f4c] border-white text-[#07111d]'
                            : 'bg-[#f8fafc]/90 border-[#334155] text-[#0f172a] hover:bg-[#fef3c7]'
                        }`}
                        style={{
                          left: `calc(50% + ${offset}px)`,
                          top: '50%',
                          transform: 'translate(-50%, -50%)',
                        }}
                      >
                        {n.label}
                      </button>
                    );
                  })}
                </div>
                <div className="text-xs text-[#b7c7d8] max-w-[240px] space-y-1.5">
                  <div className="font-semibold text-[#eef3f8]">Trinidad Tenor Steel Pan</div>
                  <p className="text-[#9fb5cb]">
                    Outer ring plays C4–B4, inner ring plays C5–B5, center notes play C6–E6. Tap notes quickly for classic calypso shimmer!
                  </p>
                </div>
              </div>
            )}

            {/* 3. VIOLIN — Pluck or Bow */}
            {instrument === 'violin' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#9fb5cb] font-semibold">Feel:</span>
                    <button
                      type="button"
                      onClick={() => setViolinMode('pluck')}
                      className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                        violinMode === 'pluck'
                          ? 'bg-[#c97f4c] border-[#c97f4c] text-[#07111d]'
                          : 'bg-[#102236] border-[#94b3d6]/25 text-[#d7e3f0]'
                      }`}
                    >
                      Pluck (Pizzicato)
                    </button>
                    <button
                      type="button"
                      onClick={() => setViolinMode('bow')}
                      className={`min-h-[30px] px-3 rounded-lg text-xs font-semibold border cursor-pointer ${
                        violinMode === 'bow'
                          ? 'bg-[#5fa99c] border-[#5fa99c] text-[#07111d]'
                          : 'bg-[#102236] border-[#94b3d6]/25 text-[#d7e3f0]'
                      }`}
                    >
                      Bow (Sustain)
                    </button>
                  </div>
                  <span className="text-[11px] text-[#8ea4bc]">Tap any string or fingerboard note</span>
                </div>

                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[540px] rounded-xl bg-gradient-to-r from-[#3e2210] via-[#5a3118] to-[#2b170b] border border-[#c97f4c]/35 p-3 space-y-2">
                    {VIOLIN_STRINGS.map((st, sIdx) => (
                      <div key={st.name} className="relative flex items-center gap-1.5">
                        <div className="w-11 text-[11px] font-mono font-bold text-[#f6bc7c] shrink-0">
                          {st.name}
                        </div>
                        <div className="relative flex-1 grid grid-cols-8 gap-1">
                          <div
                            className="absolute inset-x-0 top-1/2 -translate-y-1/2 pointer-events-none opacity-75"
                            style={{ height: 1.5 + sIdx * 0.7, background: st.color }}
                          />
                          {[0, 2, 3, 4, 5, 7, 9, 12].map((semi) => {
                            const midi = st.openMidi + semi;
                            const info = midiToNoteInfo(midi);
                            const pressed = activeMidiSet.has(midi);
                            return (
                              <button
                                key={`${st.name}-${semi}`}
                                type="button"
                                onPointerDown={() => triggerNoteDown(midi, 'violin')}
                                className={`relative z-10 min-h-[36px] rounded-md border font-mono text-[10.5px] font-bold cursor-pointer transition-all ${
                                  pressed
                                    ? 'bg-[#f6bc7c] border-white text-[#07111d] scale-95'
                                    : semi === 0
                                    ? 'bg-[#1a1009]/85 border-[#f6bc7c]/55 text-[#ffefd6] hover:bg-[#3d2515]'
                                    : 'bg-[#1a1009]/70 border-[#94b3d6]/25 text-[#d7e3f0] hover:bg-[#3d2515]'
                                }`}
                              >
                                {info.displayName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 4. HANG DRUM — Sculpted D Kurd Handpan */}
            {instrument === 'hang_drum' && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
                <div className="relative w-[290px] h-[290px] sm:w-[320px] sm:h-[320px] rounded-full bg-gradient-to-br from-[#5d4c3b] via-[#3a3027] to-[#1f1914] border-[6px] border-[#8b6d4a]/70 shadow-[inset_0_12px_30px_rgba(255,220,170,0.16)] shrink-0">
                  {/* Center Ding */}
                  <button
                    type="button"
                    onPointerDown={() => triggerNoteDown(50, 'hang_drum')}
                    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full border-2 font-mono text-xs font-bold flex flex-col items-center justify-center cursor-pointer transition-transform ${
                      activeMidiSet.has(50)
                        ? 'bg-[#f6bc7c] border-white text-[#07111d] scale-95'
                        : 'bg-[#7c6246]/55 border-[#d4b082]/70 text-[#fff3e2] hover:bg-[#997856]/70'
                    }`}
                  >
                    <span>D3</span>
                    <span className="text-[9px] font-normal opacity-80">Ding</span>
                  </button>

                  {HANG_DRUM_RING.map((pad, idx) => {
                    const ang = (idx / HANG_DRUM_RING.length) * Math.PI * 2 + Math.PI / 2;
                    const r = 36;
                    const pressed = activeMidiSet.has(pad.midi);
                    return (
                      <button
                        key={pad.midi}
                        type="button"
                        onPointerDown={() => triggerNoteDown(pad.midi, 'hang_drum')}
                        className={`absolute w-14 h-12 rounded-full border-2 font-mono text-[10.5px] font-bold flex items-center justify-center cursor-pointer transition-transform ${
                          pressed
                            ? 'bg-[#5fa99c] border-white text-[#07111d] scale-95'
                            : 'bg-[#69533d]/55 border-[#c7a175]/65 text-[#ffefd6] hover:bg-[#8a6d4e]/75'
                        }`}
                        style={{
                          left: `${50 + Math.cos(ang) * r}%`,
                          top: `${50 + Math.sin(ang) * r}%`,
                          transform: 'translate(-50%, -50%)',
                        }}
                      >
                        {pad.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2.5 max-w-[230px]">
                  <div className="text-xs font-semibold text-[#eef3f8]">D Kurd Handpan</div>
                  <p className="text-[11.5px] text-[#9fb5cb]">
                    Tap the center D3 Ding or any dimpled bronze tone field for meditative bell resonance.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HANG_HARMONICS.map((h) => (
                      <button
                        key={h.midi}
                        type="button"
                        onPointerDown={() => triggerNoteDown(h.midi, 'hang_drum')}
                        className={`min-h-[34px] rounded-lg border font-mono text-[11px] font-bold cursor-pointer ${
                          activeMidiSet.has(h.midi)
                            ? 'bg-[#f6bc7c] border-white text-[#07111d]'
                            : 'bg-[#102236] border-[#c97f4c]/35 text-[#ffe6c9] hover:border-[#c97f4c]'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. GUITAR — 6 Strings + Frets 0–7 + Chord Strums */}
            {instrument === 'guitar' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#9fb5cb] font-semibold mr-1">Strum chord:</span>
                  {GUITAR_CHORDS.map((ch) => (
                    <button
                      key={ch.name}
                      type="button"
                      onPointerDown={() => handleStrumChord(ch.midis)}
                      className="min-h-[30px] px-3 rounded-lg border border-[#c97f4c]/50 bg-[#c97f4c]/18 text-[#fff1dd] font-mono text-xs font-bold cursor-pointer hover:bg-[#c97f4c] hover:text-[#07111d]"
                    >
                      {ch.name}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[580px] rounded-xl bg-gradient-to-b from-[#3b2516] to-[#27180d] border border-[#c97f4c]/35 p-2.5 space-y-1.5">
                    <div className="grid grid-cols-[44px_repeat(8,minmax(0,1fr))] gap-1 text-[9.5px] font-mono text-[#c9a980] text-center">
                      <span>String</span>
                      <span>Open</span>
                      <span>1</span>
                      <span>2</span>
                      <span>3•</span>
                      <span>4</span>
                      <span>5•</span>
                      <span>6</span>
                      <span>7•</span>
                    </div>
                    {GUITAR_STRINGS.map((st) => (
                      <div key={st.name} className="grid grid-cols-[44px_repeat(8,minmax(0,1fr))] gap-1 items-center">
                        <span className="font-mono text-[11px] font-bold text-[#f6bc7c] text-center">
                          {st.name}
                        </span>
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((fret) => {
                          const midi = st.openMidi + fret;
                          const info = midiToNoteInfo(midi);
                          const pressed = activeMidiSet.has(midi);
                          return (
                            <button
                              key={`${st.name}-${fret}`}
                              type="button"
                              onPointerDown={() => triggerNoteDown(midi, 'guitar')}
                              className={`relative min-h-[30px] rounded border font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
                                pressed
                                  ? 'bg-[#5fa99c] border-white text-[#07111d]'
                                  : fret === 0
                                  ? 'bg-[#120b06] border-[#c97f4c]/55 text-[#ffefd6] hover:bg-[#3a2618]'
                                  : 'bg-[#19100a]/75 border-[#94b3d6]/18 text-[#cbd5e1] hover:bg-[#3a2618]'
                              }`}
                            >
                              {info.displayName}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SEPARATE SAVED LIBRARIES: Cappy's Saves vs Visitor Saves */}
          <div className="rounded-xl border border-[#94b3d6]/18 bg-[#07121e]/80 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLibraryTab('cappy')}
                  className={`min-h-[32px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    libraryTab === 'cappy'
                      ? 'bg-[#c97f4c]/25 border-[#c97f4c]/60 text-[#fff3e2]'
                      : 'bg-[#102236] border-[#94b3d6]/20 text-[#9fb5cb]'
                  }`}
                >
                  Cappy&apos;s Saves ({cappySongs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLibraryTab('visitor')}
                  className={`min-h-[32px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    libraryTab === 'visitor'
                      ? 'bg-[#5fa99c]/25 border-[#5fa99c]/60 text-[#e2faf5]'
                      : 'bg-[#102236] border-[#94b3d6]/20 text-[#9fb5cb]'
                  }`}
                >
                  Visitor Saves ({visitorSongs.length})
                </button>
              </div>
              <div className="text-[10.5px] text-[#8ea4bc]">
                Separate libraries · Share any saved piece with a link
              </div>
            </div>

            {displayedSongs.length === 0 ? (
              <div className="text-xs text-[#8ea4bc] italic py-3 text-center">
                {libraryTab === 'cappy'
                  ? "No songs in Cappy's Saves yet. Record a melody and save it here!"
                  : 'No Visitor saves yet. Play something, tap Record, and save it!'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {displayedSongs.map((s) => {
                  const link = buildShareLinkForSong(s);
                  const canDelete = isAdmin || s.ownerBucket === 'visitor';
                  return (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl border border-[#94b3d6]/18 bg-[#0b1827] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-xs text-[#eef3f8] truncate">{s.title}</div>
                        <div className="text-[10.5px] font-mono text-[#9fb5cb] truncate">
                          {s.authorName} · {STUDIO_INSTRUMENT_META[s.primaryInstrument]?.shortLabel || s.primaryInstrument} · {s.notes.length} notes · {s.bpm} BPM
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSongTitle(s.title);
                            setBpm(s.bpm || 110);
                            setInstrument(s.primaryInstrument || 'piano');
                            setNotes(s.notes);
                            playSongNotes(s.notes, false);
                          }}
                          className="min-h-[28px] px-2.5 rounded bg-[#5fa99c] text-[#07111d] text-[11px] font-bold cursor-pointer"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyShareUrl(link, s.id)}
                          className="min-h-[28px] px-2 rounded border border-[#c97f4c]/45 bg-[#102236] text-[#ffe6c9] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === s.id ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                          Share
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteSong(s.id, s.ownerBucket)}
                            aria-label={`Delete ${s.title}`}
                            className="min-h-[28px] px-2 rounded border border-[#c46a6a]/35 bg-[#102236] text-[#f3c4c4] text-[11px] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
