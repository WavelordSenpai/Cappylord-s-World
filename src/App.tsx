import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FastForward, Pause, Play } from 'lucide-react';
import { WavelandCanvas } from './components/WavelandCanvas';
import { FileVault } from './components/FileVault';
import {
  PLACES,
  PLACE_LABELS,
  createInitialSim,
  formatClock,
  getMood,
  stepSim,
  type PlaceId,
  type SimState,
} from './lib/cappySim';

type ViewMode = 'world' | 'files';
type DockTab = 'needs' | 'wants' | 'diary' | 'places';

export default function App() {
  const [view, setView] = useState<ViewMode>('world');
  const [sim, setSim] = useState<SimState>(() => createInitialSim());
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<1 | 10>(1);
  const [dockOpen, setDockOpen] = useState(true);
  const [dockTab, setDockTab] = useState<DockTab>('needs');
  const [focusOverride, setFocusOverride] = useState<PlaceId | null>(null);

  useEffect(() => {
    if (!running) return;
    const ms = speed === 10 ? 180 : 1200;
    const timer = window.setInterval(() => {
      setSim((prev) => stepSim(prev));
    }, ms);
    return () => window.clearInterval(timer);
  }, [running, speed]);

  const mood = getMood(sim.needs);
  const clockStr = formatClock(sim.trinidadHour, sim.trinidadMinute);

  const handleStep10 = () => {
    setSim((prev) => {
      let next = prev;
      for (let i = 0; i < 10; i++) next = stepSim(next);
      return next;
    });
  };

  const handleMarkDone = (id: string) => {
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

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#07111d] text-[#eef3f8]">
      {/* Live 3D Waveland Viewport */}
      {view === 'world' && (
        <WavelandCanvas
          place={sim.place}
          isSleeping={sim.phase === 'sleeping'}
          moodScore={mood.score}
          trinidadHour={sim.trinidadHour}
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
          {view === 'world' ? (
            <button
              type="button"
              onClick={handleStep10}
              className="min-h-[36px] px-3 rounded-lg bg-[#c97f4c] text-[#09131d] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#d8905f] cursor-pointer whitespace-nowrap shrink-0"
            >
              <FastForward className="w-3.5 h-3.5" />
              +10m
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView('world')}
              className="min-h-[36px] px-3 rounded-lg border border-[#94b3d6]/25 bg-[#102236] text-[#eef3f8] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Back to 3D
            </button>
          )}
        </div>
      </header>

      {/* Files View */}
      {view === 'files' && <FileVault />}

      {/* Collapsible Bottom Dock (solid/rgba surface — no backdrop-blur over WebGL) */}
      {view === 'world' && (
        <section
          className={`fixed left-1/2 -translate-x-1/2 bottom-0 sm:bottom-4 z-20 w-full sm:w-[min(920px,94vw)] bg-[#0b1827]/95 border border-[#94b3d6]/16 sm:rounded-2xl rounded-t-2xl transition-transform duration-200 ease-out ${
            dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-60px)]'
          }`}
        >
          {/* Compact summary header row */}
          <div className="flex items-center justify-between gap-3 px-4 h-[60px] border-b border-[#94b3d6]/12">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-mono text-sm text-[#c97f4c] shrink-0">{mood.face}</span>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#eef3f8] truncate">
                  {PLACE_LABELS[sim.place]} · {sim.phase === 'sleeping' ? 'Night sleep' : sim.action || 'idle'}
                </div>
                <div className="text-xs text-[#8ea4bc] truncate">
                  {sim.lastSay} · {clockStr} AST
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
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
                onClick={() => setDockOpen((o) => !o)}
                className="min-h-[38px] px-2.5 rounded-lg border border-[#94b3d6]/20 bg-[#102236] text-[#eef3f8] text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                {dockOpen ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {/* Dock tabs */}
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

          {/* Dock body */}
          <div className="p-4 max-h-56 overflow-y-auto">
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
                  const val = sim.needs[k];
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
                  <span className="text-[#8ea4bc]">Solitary preview · ticks</span>
                  <span className="font-mono tabular-nums text-[#eef3f8]">{sim.totalTicks}</span>
                </div>
              </div>
            )}

            {dockTab === 'wants' && (
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_168px] gap-4 items-start">
                <div className="divide-y divide-[#94b3d6]/10">
                  {sim.wants.map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#eef3f8] truncate">{w.text}</div>
                        <div className="text-xs text-[#8ea4bc] font-mono tabular-nums">
                          {w.manualOnly ? 'Manual quest · Viresh only' : `${w.progress} / ${w.goal}`}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleMarkDone(w.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#c97f4c]/20 border border-[#c97f4c]/45 text-xs font-semibold text-[#eef3f8] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Done
                      </button>
                    </div>
                  ))}
                  {sim.doneWants.length > 0 && (
                    <div className="pt-2.5 text-xs text-[#8ea4bc]">
                      Done: {sim.doneWants.map((d) => d.text).join(' · ')}
                    </div>
                  )}
                </div>

                {sim.latestSvg && (
                  <div className="flex flex-col items-center p-2 rounded-xl border border-[#94b3d6]/15 bg-[#06101b]">
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sim.latestSvg)}`}
                      alt="Sample crystal drawing"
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
                {sim.diary.map((entry, idx) => (
                  <div key={`${entry.t}-${idx}`} className="py-2 first:pt-0 last:pb-0 text-xs">
                    <div className="text-[#8ea4bc] font-mono tabular-nums">
                      {entry.t} · {PLACE_LABELS[entry.place]} · {entry.action} · {entry.by}
                    </div>
                    <div className="text-[#eef3f8] mt-0.5">{entry.say}</div>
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
    </div>
  );
}
