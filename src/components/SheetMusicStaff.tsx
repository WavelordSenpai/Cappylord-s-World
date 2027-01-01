// ============================================================================
// CAPPYLORD — src/components/SheetMusicStaff.tsx
// Accurate real-time Grand Staff (Treble + Bass Clef) SVG musical notation.
// Every MIDI note A0 (21) .. C8 (108) maps to its exact diatonic line/space
// with automatic ledger lines (including Middle C4), sharps, 8va/8vb markers,
// real rhythmic note values (whole/half/quarter/eighth/sixteenth), chords,
// bar lines, measure numbers, live highlight, and SVG sheet music export.
// ============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, EyeOff } from 'lucide-react';
import { midiToNoteInfo, type RecordedNoteEvent } from '../lib/studioStorage';

interface SheetMusicStaffProps {
  title?: string;
  authorName?: string;
  bpm: number;
  notes: RecordedNoteEvent[];
  activeNoteIds?: Set<string>;
  liveNotes?: Array<{ id: string; midi: number; atMs: number }>;
  isRecording?: boolean;
}

type RhythmicKind = 'whole' | 'half' | 'quarter' | 'eighth' | 'sixteenth';

const STEP_H = 5; // half-space in px (line spacing = 10px)
const TREBLE_TOP_Y = 56; // F5 (step 38)
const TREBLE_BOTTOM_Y = TREBLE_TOP_Y + 40; // E4 (step 30) = 96
const BASS_TOP_Y = 136; // A3 (step 26)
const BASS_BOTTOM_Y = BASS_TOP_Y + 40; // G2 (step 18) = 176
const LEFT_MARGIN = 86;
const COL_STEP_BASE = 42;
const STAFF_HEIGHT = 218;

// Absolute diatonic step helper: C4 (MIDI 60) -> 4*7 + 0 = 28
const E4_STEP = 30;
const B4_STEP = 34;
const F5_STEP = 38;
const G2_STEP = 18;
const D3_STEP = 22;
const A3_STEP = 26;

function durationToRhythm(durationMs: number, bpm: number): { kind: RhythmicKind; beats: number } {
  const beatMs = 60000 / Math.max(40, Math.min(220, bpm || 100));
  const beats = durationMs / beatMs;
  if (beats >= 3.2) return { kind: 'whole', beats: 4 };
  if (beats >= 1.6) return { kind: 'half', beats: 2 };
  if (beats >= 0.72) return { kind: 'quarter', beats: 1 };
  if (beats >= 0.36) return { kind: 'eighth', beats: 0.5 };
  return { kind: 'sixteenth', beats: 0.25 };
}

interface PositionedNote {
  event: RecordedNoteEvent;
  displayName: string;
  clef: 'treble' | 'bass';
  step: number; // Possibly octave-shifted for 8va / 8vb
  rawStep: number;
  octaveShift: -1 | 0 | 1; // +1 means 8va (shown lower, played higher); -1 means 8vb
  y: number;
  isSharp: boolean;
  rhythm: RhythmicKind;
  beats: number;
  headOffsetX: number;
}

interface ChordColumn {
  key: string;
  beatIndex: number; // quantized beat position from 0
  measureIndex: number;
  x: number;
  notes: PositionedNote[];
  maxBeats: number;
}

function mapMidiToStaff(ev: RecordedNoteEvent, bpm: number): PositionedNote {
  const info = midiToNoteInfo(ev.midi);
  const clef: 'treble' | 'bass' = info.midi >= 60 ? 'treble' : 'bass';
  let step = info.diatonicStep;
  let octaveShift: -1 | 0 | 1 = 0;

  if (clef === 'treble') {
    // Shift notes above C7 (step 49) down an octave visually with 8va bracket
    if (step > 49) {
      step -= 7;
      octaveShift = 1;
    }
  } else {
    // Shift notes below C2 (step 14) up an octave visually with 8vb bracket
    if (step < 14) {
      step += 7;
      octaveShift = -1;
    }
  }

  const y =
    clef === 'treble'
      ? TREBLE_BOTTOM_Y - (step - E4_STEP) * STEP_H
      : BASS_BOTTOM_Y - (step - G2_STEP) * STEP_H;

  const { kind, beats } = durationToRhythm(ev.durationMs || 500, bpm);

  return {
    event: ev,
    displayName: info.displayName,
    clef,
    step,
    rawStep: info.diatonicStep,
    octaveShift,
    y,
    isSharp: info.isSharp,
    rhythm: kind,
    beats,
    headOffsetX: 0,
  };
}

function ledgerLineYs(clef: 'treble' | 'bass', step: number): number[] {
  const ys: number[] = [];
  if (clef === 'treble') {
    // Below E4 (30): ledger lines at even steps 28 (C4), 26, 24...
    for (let s = E4_STEP - 2; s >= step; s -= 2) {
      ys.push(TREBLE_BOTTOM_Y - (s - E4_STEP) * STEP_H);
    }
    // Above F5 (38): ledger lines at even steps 40 (A5), 42 (C6), 44...
    for (let s = F5_STEP + 2; s <= step; s += 2) {
      ys.push(TREBLE_BOTTOM_Y - (s - E4_STEP) * STEP_H);
    }
  } else {
    // Below G2 (18): ledger lines at 16 (E2), 14 (C2)...
    for (let s = G2_STEP - 2; s >= step; s -= 2) {
      ys.push(BASS_BOTTOM_Y - (s - G2_STEP) * STEP_H);
    }
    // Above A3 (26): ledger lines at 28 (C4), 30...
    for (let s = A3_STEP + 2; s <= step; s += 2) {
      ys.push(BASS_BOTTOM_Y - (s - G2_STEP) * STEP_H);
    }
  }
  return ys;
}

function assignChordOffsets(notes: PositionedNote[]) {
  const byClef = { treble: [] as PositionedNote[], bass: [] as PositionedNote[] };
  for (const n of notes) byClef[n.clef].push(n);
  for (const clef of ['treble', 'bass'] as const) {
    const arr = byClef[clef].sort((a, b) => a.step - b.step);
    for (let i = 1; i < arr.length; i++) {
      if (Math.abs(arr[i].step - arr[i - 1].step) <= 1 && arr[i - 1].headOffsetX === 0) {
        arr[i].headOffsetX = 11;
      }
    }
  }
}

export function SheetMusicStaff({
  title = 'Untitled Piece',
  authorName = 'Studio Session',
  bpm,
  notes,
  activeNoteIds,
  liveNotes,
  isRecording = false,
}: SheetMusicStaffProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [showLabels, setShowLabels] = useState(true);

  const beatMs = 60000 / Math.max(40, Math.min(220, bpm || 100));

  const { columns, barLines, svgWidth, latestInfo } = useMemo(() => {
    const sorted = [...notes].sort((a, b) => a.startMs - b.startMs || a.midi - b.midi);
    const groups: Array<{ startMs: number; items: RecordedNoteEvent[] }> = [];
    for (const ev of sorted) {
      const last = groups[groups.length - 1];
      if (last && Math.abs(ev.startMs - last.startMs) <= 90) {
        last.items.push(ev);
      } else {
        groups.push({ startMs: ev.startMs, items: [ev] });
      }
    }

    const cols: ChordColumn[] = [];
    const bars: Array<{ x: number; measureNum: number }> = [];
    let cursorX = LEFT_MARGIN + 22;
    let lastMeasure = 0;

    for (let gIdx = 0; gIdx < groups.length; gIdx++) {
      const grp = groups[gIdx];
      const beatIndex = grp.startMs / beatMs;
      const measureIndex = Math.floor(beatIndex / 4);
      if (gIdx > 0 && measureIndex > lastMeasure) {
        bars.push({ x: cursorX - 10, measureNum: measureIndex + 1 });
        cursorX += 20;
        lastMeasure = measureIndex;
      }
      const positioned = grp.items.map((ev) => mapMidiToStaff(ev, bpm));
      assignChordOffsets(positioned);
      const maxBeats = positioned.reduce((m, n) => Math.max(m, n.beats), 0.5);
      const spacing = Math.max(COL_STEP_BASE, Math.min(76, COL_STEP_BASE * (maxBeats >= 2 ? 1.55 : maxBeats >= 1 ? 1.15 : 0.92)));
      cols.push({
        key: `${gIdx}_${grp.startMs}`,
        beatIndex,
        measureIndex,
        x: cursorX,
        notes: positioned,
        maxBeats,
      });
      cursorX += spacing;
    }

    // Add live preview chord at right if notes are pressed outside recording
    const effectiveEnd = Math.max(cursorX + 90, 680);
    const lastEvent = sorted[sorted.length - 1];
    const latest = lastEvent ? midiToNoteInfo(lastEvent.midi) : null;
    const latestRhythm = lastEvent ? durationToRhythm(lastEvent.durationMs || 500, bpm).kind : null;

    return {
      columns: cols,
      barLines: bars,
      svgWidth: effectiveEnd,
      latestInfo: latest ? { ...latest, rhythm: latestRhythm } : null,
    };
  }, [notes, bpm, beatMs]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && (isRecording || notes.length > 0)) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [columns.length, isRecording, notes.length]);

  const handleExportSvg = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(svgEl);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'sheet-music'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Determine the most recent pitch even if playing freely
  const liveLatest =
    liveNotes && liveNotes.length > 0 ? midiToNoteInfo(liveNotes[liveNotes.length - 1].midi) : null;
  const readoutNote = liveLatest || latestInfo;

  return (
    <div className="rounded-xl border border-[#d6cbb2]/40 bg-[#fbf6ec] text-[#1c1a17] overflow-hidden">
      {/* Paper header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#dfd4bc] bg-[#f4ecdc]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-serif font-bold text-[13px] text-[#1c1a17] truncate">
              {title}
            </span>
            <span className="text-[10.5px] font-mono text-[#6a5d46]">
              ♩ = {bpm} · 4/4
            </span>
          </div>
          <div className="text-[10.5px] text-[#6a5d46] truncate">
            {authorName} · {notes.length} {notes.length === 1 ? 'note' : 'notes'}
            {readoutNote ? (
              <span className="ml-2 font-mono font-semibold text-[#9a4b1f]">
                {readoutNote.displayName} ({readoutNote.freq.toFixed(1)} Hz)
                {!liveLatest && latestInfo?.rhythm ? ` · ${latestInfo.rhythm}` : ''}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className="min-h-[28px] px-2 rounded-md border border-[#cbbda0] bg-[#fbf6ec] text-[#3a3125] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            {showLabels ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            Labels
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            disabled={notes.length === 0}
            className="min-h-[28px] px-2 rounded-md border border-[#cbbda0] bg-[#fbf6ec] text-[#3a3125] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <Download className="w-3 h-3" />
            SVG
          </button>
        </div>
      </div>

      {/* Scrollable Grand Staff SVG */}
      <div ref={scrollRef} className="overflow-x-auto overflow-y-hidden bg-[#fbf6ec] px-2 py-1">
        <svg
          ref={svgRef}
          xmlns="http://www.w3.org/2000/svg"
          width={svgWidth}
          height={STAFF_HEIGHT}
          viewBox={`0 0 ${svgWidth} ${STAFF_HEIGHT}`}
          className="block select-none"
        >
          <rect x="0" y="0" width={svgWidth} height={STAFF_HEIGHT} fill="#fbf6ec" />

          {/* Grand Staff Brace + Opening Barline */}
          <path
            d={`M 18 ${TREBLE_TOP_Y} C 6 ${TREBLE_TOP_Y + 24}, 20 ${(TREBLE_BOTTOM_Y + BASS_TOP_Y) / 2 - 10}, 10 ${(TREBLE_BOTTOM_Y + BASS_TOP_Y) / 2} C 20 ${(TREBLE_BOTTOM_Y + BASS_TOP_Y) / 2 + 10}, 6 ${BASS_BOTTOM_Y - 24}, 18 ${BASS_BOTTOM_Y}`}
            fill="none"
            stroke="#1c1a17"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line x1="22" y1={TREBLE_TOP_Y} x2="22" y2={BASS_BOTTOM_Y} stroke="#1c1a17" strokeWidth="1.8" />

          {/* Treble Staff (5 horizontal lines: F5, D5, B4, G4, E4) */}
          {[0, 1, 2, 3, 4].map((i) => (
            <line
              key={`tr-${i}`}
              x1="22"
              y1={TREBLE_TOP_Y + i * 10}
              x2={svgWidth - 16}
              y2={TREBLE_TOP_Y + i * 10}
              stroke="#3b3328"
              strokeWidth="1"
            />
          ))}

          {/* Bass Staff (5 horizontal lines: A3, F3, D3, B2, G2) */}
          {[0, 1, 2, 3, 4].map((i) => (
            <line
              key={`bs-${i}`}
              x1="22"
              y1={BASS_TOP_Y + i * 10}
              x2={svgWidth - 16}
              y2={BASS_TOP_Y + i * 10}
              stroke="#3b3328"
              strokeWidth="1"
            />
          ))}

          {/* Treble & Bass Clef Symbols */}
          <text
            x="26"
            y={TREBLE_BOTTOM_Y - 2}
            fontSize="54"
            fontFamily="Georgia, 'Times New Roman', serif"
            fill="#1c1a17"
          >
            𝄞
          </text>
          <text
            x="28"
            y={BASS_TOP_Y + 34}
            fontSize="40"
            fontFamily="Georgia, 'Times New Roman', serif"
            fill="#1c1a17"
          >
            𝄢
          </text>

          {/* 4/4 Time Signature */}
          <g fill="#1c1a17" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize="20" textAnchor="middle">
            <text x="68" y={TREBLE_TOP_Y + 18}>4</text>
            <text x="68" y={TREBLE_TOP_Y + 37}>4</text>
            <text x="68" y={BASS_TOP_Y + 18}>4</text>
            <text x="68" y={BASS_TOP_Y + 37}>4</text>
          </g>

          {/* Measure 1 label */}
          <text x={LEFT_MARGIN} y={TREBLE_TOP_Y - 20} fontSize="9.5" fontFamily="monospace" fill="#7d6e54">
            m.1
          </text>

          {/* Measure Bar Lines */}
          {barLines.map((b) => (
            <g key={`bar-${b.measureNum}`}>
              <line
                x1={b.x}
                y1={TREBLE_TOP_Y}
                x2={b.x}
                y2={BASS_BOTTOM_Y}
                stroke="#4a4033"
                strokeWidth="1.2"
              />
              <text x={b.x + 3} y={TREBLE_TOP_Y - 20} fontSize="9.5" fontFamily="monospace" fill="#7d6e54">
                m.{b.measureNum}
              </text>
            </g>
          ))}

          {/* Double End Barline */}
          <line x1={svgWidth - 20} y1={TREBLE_TOP_Y} x2={svgWidth - 20} y2={BASS_BOTTOM_Y} stroke="#1c1a17" strokeWidth="1" />
          <line x1={svgWidth - 16} y1={TREBLE_TOP_Y} x2={svgWidth - 16} y2={BASS_BOTTOM_Y} stroke="#1c1a17" strokeWidth="3" />

          {/* Empty state guidance */}
          {columns.length === 0 && (
            <text
              x="280"
              y={(TREBLE_BOTTOM_Y + BASS_TOP_Y) / 2 + 4}
              textAnchor="middle"
              fontSize="12"
              fill="#84755b"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
            >
              Play any instrument below — notes appear here in real time on the Grand Staff.
            </text>
          )}

          {/* Engraved Noteheads, Ledger Lines, Accidentals, Stems, Flags & 8va/8vb */}
          {columns.map((col) => {
            // Stem direction per clef inside this chord column
            const renderClefStem = (clef: 'treble' | 'bass') => {
              const subset = col.notes.filter((n) => n.clef === clef && n.rhythm !== 'whole');
              if (subset.length === 0) return null;
              const midStep = clef === 'treble' ? B4_STEP : D3_STEP;
              const avgStep = subset.reduce((s, n) => s + n.step, 0) / subset.length;
              const stemUp = avgStep < midStep;
              const ys = subset.map((n) => n.y);
              const minY = Math.min(...ys);
              const maxY = Math.max(...ys);
              const isActive = subset.some((n) => activeNoteIds?.has(n.event.id));
              const color = isActive ? '#c95a1e' : '#1c1a17';
              const stemX = stemUp ? col.x + 5.8 : col.x - 5.8;
              const yStart = stemUp ? maxY : minY;
              const yEnd = stemUp ? minY - 30 : maxY + 30;
              const hasFlag = subset.some((n) => n.rhythm === 'eighth' || n.rhythm === 'sixteenth');
              const twoFlags = subset.some((n) => n.rhythm === 'sixteenth');

              return (
                <g key={`${col.key}-stem-${clef}`}>
                  <line x1={stemX} y1={yStart} x2={stemX} y2={yEnd} stroke={color} strokeWidth="1.45" />
                  {hasFlag && (
                    <path
                      d={
                        stemUp
                          ? `M ${stemX} ${yEnd} Q ${stemX + 10} ${yEnd + 6}, ${stemX + 7} ${yEnd + 16}`
                          : `M ${stemX} ${yEnd} Q ${stemX + 10} ${yEnd - 6}, ${stemX + 7} ${yEnd - 16}`
                      }
                      fill="none"
                      stroke={color}
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  )}
                  {twoFlags && (
                    <path
                      d={
                        stemUp
                          ? `M ${stemX} ${yEnd + 7} Q ${stemX + 10} ${yEnd + 13}, ${stemX + 7} ${yEnd + 22}`
                          : `M ${stemX} ${yEnd - 7} Q ${stemX + 10} ${yEnd - 13}, ${stemX + 7} ${yEnd - 22}`
                      }
                      fill="none"
                      stroke={color}
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  )}
                </g>
              );
            };

            return (
              <g key={col.key}>
                {renderClefStem('treble')}
                {renderClefStem('bass')}

                {col.notes.map((n) => {
                  const nx = col.x + n.headOffsetX;
                  const isActive = Boolean(activeNoteIds?.has(n.event.id));
                  const fillColor = isActive ? '#c95a1e' : '#1c1a17';
                  const isHollow = n.rhythm === 'whole' || n.rhythm === 'half';
                  const ledgers = ledgerLineYs(n.clef, n.step);

                  return (
                    <g key={n.event.id}>
                      {/* Active highlight halo */}
                      {isActive && (
                        <ellipse cx={nx} cy={n.y} rx="10" ry="7.5" fill="#f5a553" opacity="0.45" />
                      )}

                      {/* Exact Ledger Lines */}
                      {ledgers.map((ly) => (
                        <line
                          key={`${n.event.id}-l-${ly}`}
                          x1={nx - 10}
                          y1={ly}
                          x2={nx + 10}
                          y2={ly}
                          stroke="#3b3328"
                          strokeWidth="1.15"
                        />
                      ))}

                      {/* Sharp Accidental */}
                      {n.isSharp && (
                        <text
                          x={nx - 15}
                          y={n.y + 4.5}
                          fontSize="14"
                          fontFamily="Georgia, serif"
                          fontWeight="700"
                          fill={fillColor}
                        >
                          ♯
                        </text>
                      )}

                      {/* Notehead */}
                      <ellipse
                        cx={nx}
                        cy={n.y}
                        rx={n.rhythm === 'whole' ? 6.8 : 6.1}
                        ry={4.6}
                        transform={n.rhythm === 'whole' ? undefined : `rotate(-18 ${nx} ${n.y})`}
                        fill={isHollow ? '#fbf6ec' : fillColor}
                        stroke={fillColor}
                        strokeWidth={n.rhythm === 'whole' ? 2.1 : 1.7}
                      />

                      {/* 8va / 8vb extreme octave indicator */}
                      {n.octaveShift === 1 && (
                        <text
                          x={nx}
                          y={TREBLE_TOP_Y - 8}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontFamily="Georgia, serif"
                          fontStyle="italic"
                          fontWeight="700"
                          fill="#6b4a26"
                        >
                          8va
                        </text>
                      )}
                      {n.octaveShift === -1 && (
                        <text
                          x={nx}
                          y={BASS_BOTTOM_Y + 26}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontFamily="Georgia, serif"
                          fontStyle="italic"
                          fontWeight="700"
                          fill="#6b4a26"
                        >
                          8vb
                        </text>
                      )}

                      {/* Optional exact note name label */}
                      {showLabels && (
                        <text
                          x={nx}
                          y={n.clef === 'treble' ? Math.max(20, Math.min(n.y - 10, TREBLE_TOP_Y - 8)) : Math.min(BASS_BOTTOM_Y + 18, Math.max(n.y + 15, BASS_BOTTOM_Y + 12))}
                          textAnchor="middle"
                          fontSize="8"
                          fontFamily="monospace"
                          fontWeight="600"
                          fill={isActive ? '#c95a1e' : '#6a5d46'}
                        >
                          {n.displayName}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
