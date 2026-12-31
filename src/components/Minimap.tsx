import { POND_EXIT_RAMPS, WORLD_PLACE_LIST, type DynamicPlaceData, type LiveTelemetrySnapshot } from '../lib/worldData';

interface MinimapProps {
  telemetry: LiveTelemetrySnapshot | null;
  currentPlaceLabel: string;
  targetPlaceLabel: string;
  customPlaces?: DynamicPlaceData[];
  weather?: string;
  dayPhase?: string;
}

const SIZE = 96;
const HALF = SIZE / 2;
const MAP_RANGE = 29; // maps -29..29 to 0..SIZE

function toSvg(x: number, z: number): [number, number] {
  const sx = HALF + (x / MAP_RANGE) * (HALF - 7);
  const sy = HALF + (z / MAP_RANGE) * (HALF - 7);
  return [
    Math.max(5, Math.min(SIZE - 5, sx)),
    Math.max(5, Math.min(SIZE - 5, sy)),
  ];
}

export function Minimap({
  telemetry,
  currentPlaceLabel,
  targetPlaceLabel,
  customPlaces = [],
  weather = 'sunny',
  dayPhase = 'day',
}: MinimapProps) {
  const cx = telemetry?.x ?? 0;
  const cz = telemetry?.z ?? 0;
  const tx = telemetry?.targetX ?? cx;
  const tz = telemetry?.targetZ ?? cz;
  const yaw = telemetry?.yaw ?? 0;
  const dist = Math.round(telemetry?.distanceToTarget ?? 0);
  const passing = telemetry?.passingLabel || '';

  const [capX, capY] = toSvg(cx, cz);
  const [tgtX, tgtY] = toSvg(tx, tz);
  const [picoX, picoY] = toSvg(telemetry?.picoX ?? -10, telemetry?.picoZ ?? 4);
  const [viewX, viewY] = toSvg(telemetry?.viewer?.x ?? 0, telemetry?.viewer?.z ?? 0);

  // Heading arrow tip (in SVG: +X east, +Y south)
  const arrowLen = 7.5;
  const ax = capX + Math.sin(yaw) * arrowLen;
  const ay = capY + Math.cos(yaw) * arrowLen;

  const caption =
    dist >= 2 && targetPlaceLabel && targetPlaceLabel !== currentPlaceLabel
      ? `At ${currentPlaceLabel} -> ${targetPlaceLabel}, ${dist}m${passing ? `, passing ${passing}` : ''}`
      : `At ${currentPlaceLabel} · ${telemetry?.groundType?.replace('_', ' ') || 'grass'}`;

  return (
    <div className="fixed top-16 right-2.5 sm:right-4 z-20 flex flex-col items-end gap-1 pointer-events-none select-none max-w-[152px]">
      <div className="rounded-xl border border-[#94b3d6]/25 bg-[#07111d]/82 p-1 backdrop-blur-sm">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="block">
          {/* Island silhouette */}
          <circle cx={HALF} cy={HALF} r={HALF - 4} fill="#142d2b" stroke="#3c7a78" strokeWidth="0.9" />
          {/* Pond water oval */}
          <ellipse cx={HALF} cy={HALF} rx="10" ry="8" fill="#1f9bb0" opacity="0.72" />
          {/* 4 N/S/E/W Pond exit ramps */}
          {POND_EXIT_RAMPS.map((ramp) => {
            const [x1, y1] = toSvg(ramp.innerX, ramp.innerZ);
            const [x2, y2] = toSvg(ramp.bankX, ramp.bankZ);
            return (
              <line
                key={ramp.id}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#e6d4b7"
                strokeWidth="2.1"
                strokeLinecap="round"
                opacity="0.9"
              />
            );
          })}
          {/* East lagoon edge */}
          <path d={`M ${SIZE - 18} 10 Q ${SIZE - 12} ${HALF} ${SIZE - 18} ${SIZE - 10} L ${SIZE - 4} ${SIZE - 10} L ${SIZE - 4} 10 Z`} fill="#198da3" opacity="0.55" />

          {/* Core & custom places */}
          {WORLD_PLACE_LIST.map((p) => {
            const [px, py] = toSvg(p.x, p.z);
            const isHome = p.id === 'home';
            return isHome ? (
              <rect
                key={p.id}
                x={px - 2.6}
                y={py - 2.6}
                width="5.2"
                height="5.2"
                rx="0.9"
                fill="#e2a866"
                stroke="#07111d"
                strokeWidth="0.6"
              />
            ) : (
              <circle key={p.id} cx={px} cy={py} r="2.1" fill="#8bb49c" opacity="0.85" />
            );
          })}
          {customPlaces.map((cp) => {
            const [px, py] = toSvg(cp.x, cp.z);
            return <polygon key={cp.id} points={`${px},${py - 2.8} ${px + 2.5},${py + 2} ${px - 2.5},${py + 2}`} fill="#5fa99c" />;
          })}

          {/* Path line to target */}
          {dist >= 2 && (
            <line
              x1={capX}
              y1={capY}
              x2={tgtX}
              y2={tgtY}
              stroke="#f4c46a"
              strokeWidth="1.2"
              strokeDasharray="2.5 2"
              opacity="0.9"
            />
          )}

          {/* Explore viewer dot */}
          {telemetry?.viewer?.active && (
            <circle cx={viewX} cy={viewY} r="2.4" fill="#63d2ff" stroke="#07111d" strokeWidth="0.7" />
          )}

          {/* Pico the Keskidee bird (bright yellow dot) */}
          <circle cx={picoX} cy={picoY} r="2.4" fill="#f4c430" stroke="#07111d" strokeWidth="0.7" />

          {/* Cappy dot + facing arrow */}
          <line x1={capX} y1={capY} x2={ax} y2={ay} stroke="#fff3de" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx={capX} cy={capY} r="3.2" fill="#c97f4c" stroke="#fff3de" strokeWidth="0.9" />
        </svg>
      </div>
      <div className="rounded-lg bg-[#07111d]/82 border border-[#94b3d6]/20 px-2 py-1 text-[9.5px] leading-tight text-[#d7e3f0] text-right">
        <div className="font-medium break-words">{caption}</div>
        <div className="text-[#9fb5cb] font-mono text-[9px]">
          {telemetry?.heading || 'S'} · {weather} · {dayPhase}
        </div>
      </div>
    </div>
  );
}
