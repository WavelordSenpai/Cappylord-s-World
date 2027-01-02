import {
  POND_EXIT_RAMPS,
  TRAVEL_PLACE_LIST,
  WORLD_PLACE_LIST,
  type DynamicPlaceData,
  type FriendStateData,
  type LiveTelemetrySnapshot,
  type TravelStateData,
  type WorldRegion,
} from '../lib/worldData';

interface MinimapProps {
  telemetry: LiveTelemetrySnapshot | null;
  currentPlaceLabel: string;
  targetPlaceLabel: string;
  customPlaces?: DynamicPlaceData[];
  friends?: FriendStateData[] | null;
  region?: WorldRegion;
  travel?: TravelStateData | null;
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

const FRIEND_COLORS: Record<string, string> = {
  pico: '#f4c430',
  shelly: '#62b870',
  milo: '#b87b4c',
  coco: '#f5ccd6',
};

export function Minimap({
  telemetry,
  currentPlaceLabel,
  targetPlaceLabel,
  customPlaces = [],
  friends = null,
  region = 'island',
  travel = null,
  weather = 'sunny',
  dayPhase = 'day',
}: MinimapProps) {
  const isTransit = Boolean(travel?.active);
  const transitProgress =
    isTransit && travel?.startedAtMs && travel?.durationMs
      ? Math.max(0, Math.min(1, (Date.now() - travel.startedAtMs) / travel.durationMs))
      : Math.max(0, Math.min(1, Number(travel?.progress ?? 0)));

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

  const modeLabel =
    travel?.mode === 'plane' ? 'Plane' : travel?.mode === 'train' ? 'Train' : 'Boat';
  const caption = isTransit
    ? `Onboard ${modeLabel} · ${Math.round(transitProgress * 100)}%`
    : dist >= 2 && targetPlaceLabel && targetPlaceLabel !== currentPlaceLabel
    ? `At ${currentPlaceLabel} -> ${targetPlaceLabel}, ${dist}m${passing ? `, passing ${passing}` : ''}`
    : `At ${currentPlaceLabel} · ${telemetry?.groundType?.replace('_', ' ') || 'grass'}`;

  const regionBgFill = isTransit
    ? '#0e2c44'
    : region === 'city'
    ? '#28313d'
    : region === 'beach_country'
    ? '#2d6278'
    : region === 'mountain_country'
    ? '#2d4642'
    : region === 'snow_country'
    ? '#607a94'
    : '#142d2b';
  const regionStroke = isTransit
    ? '#66b9d9'
    : region === 'city'
    ? '#9ca8b8'
    : region === 'beach_country'
    ? '#7ad4e8'
    : region === 'mountain_country'
    ? '#8cb8a2'
    : region === 'snow_country'
    ? '#dcebf7'
    : '#3c7a78';

  const regionalPlaces = TRAVEL_PLACE_LIST.filter((p) => p.region === region);
  const activeFriends = Array.isArray(friends) && friends.length > 0 ? friends : null;

  // Transit crossing line coordinates & labels
  const toRegion = (travel?.toRegion || 'island') as WorldRegion;
  const fromRegion = (travel?.fromRegion || 'island') as WorldRegion;
  const shortLabel = (r: WorldRegion) =>
    r === 'city'
      ? 'CITY'
      : r === 'beach_country'
      ? 'COSTA'
      : r === 'mountain_country'
      ? 'ANDES'
      : r === 'snow_country'
      ? 'FROST'
      : 'HOME';
  const destColor =
    toRegion === 'city'
      ? '#3a4554'
      : toRegion === 'beach_country'
      ? '#d4ad64'
      : toRegion === 'mountain_country'
      ? '#4b6e58'
      : toRegion === 'snow_country'
      ? '#dce8f2'
      : '#1b4d3f';
  const routeStartX = 18;
  const routeEndX = SIZE - 18;
  const routeY = HALF;
  const vehicleSvgX = routeStartX + (routeEndX - routeStartX) * transitProgress;

  return (
    <div className="fixed top-16 right-2.5 sm:right-4 z-20 flex flex-col items-end gap-1 pointer-events-none select-none max-w-[156px]">
      <div className="rounded-xl border border-[#94b3d6]/25 bg-[#07111d]/92 p-1">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="block">
          {/* Region base silhouette */}
          <circle cx={HALF} cy={HALF} r={HALF - 4} fill={regionBgFill} stroke={regionStroke} strokeWidth="0.9" />

          {isTransit ? (
            <>
              {/* Real-time Crossing between regions */}
              <circle cx="18" cy={routeY} r="9.5" fill="#1b4d3f" stroke="#79ba9e" strokeWidth="0.8" />
              <rect x={SIZE - 26} y={routeY - 9} width="17" height="18" rx="3" fill={destColor} stroke="#b4c2d4" strokeWidth="0.8" />
              <line
                x1="18"
                y1={routeY}
                x2={SIZE - 18}
                y2={routeY}
                stroke="#8ed3ea"
                strokeWidth="1.4"
                strokeDasharray="3 2.5"
                opacity="0.85"
              />
              <circle cx={vehicleSvgX} cy={routeY} r="4.4" fill="#f3c98b" stroke="#07111d" strokeWidth="1.1" />
              <text x="18" y={routeY + 18} textAnchor="middle" fill="#a7cbb8" fontSize="6" fontFamily="monospace">
                {shortLabel(fromRegion)}
              </text>
              <text x={SIZE - 18} y={routeY + 18} textAnchor="middle" fill="#d7e3f0" fontSize="6" fontFamily="monospace">
                {shortLabel(toRegion)}
              </text>
            </>
          ) : region === 'island' ? (
            <>
              <ellipse cx={HALF} cy={HALF} rx="10" ry="8" fill="#1f9bb0" opacity="0.72" />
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
              <path d={`M ${SIZE - 18} 10 Q ${SIZE - 12} ${HALF} ${SIZE - 18} ${SIZE - 10} L ${SIZE - 4} ${SIZE - 10} L ${SIZE - 4} 10 Z`} fill="#198da3" opacity="0.55" />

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
            </>
          ) : region === 'city' ? (
            <>
              {/* City Life Island roads, central plaza & ocean bay */}
              <path d={`M ${SIZE - 16} 8 Q ${SIZE - 12} ${HALF} ${SIZE - 16} ${SIZE - 8} L ${SIZE - 4} ${SIZE - 8} L ${SIZE - 4} 8 Z`} fill="#1a8da6" opacity="0.6" />
              <rect x="20" y={toSvg(0, 4)[1]} width={SIZE - 40} height={toSvg(0, 16)[1] - toSvg(0, 4)[1]} rx="2" fill="none" stroke="#536073" strokeWidth="3.2" opacity="0.85" />
              <rect x="10" y={HALF - 3} width={SIZE - 26} height="6" rx="1" fill="#46505e" opacity="0.88" />
              <circle cx={HALF} cy={toSvg(0, 7.5)[1]} r="3.6" fill="#3faac0" opacity="0.78" />
              {regionalPlaces.map((p) => {
                const [px, py] = toSvg(p.x, p.z);
                const col =
                  p.id === 'city_nightclub'
                    ? '#d978b2'
                    : p.id === 'city_restaurant'
                    ? '#e2985c'
                    : p.id === 'city_taxi'
                    ? '#f5c736'
                    : p.id === 'city_hotel'
                    ? '#f4e4bd'
                    : p.id === 'city_street_food'
                    ? '#ef7354'
                    : p.id === 'city_photo_booth'
                    ? '#38b2ac'
                    : p.id === 'city_busker'
                    ? '#f7b955'
                    : p.id === 'city_souvenir_shop'
                    ? '#62b870'
                    : '#e6b07e';
                return <circle key={p.id} cx={px} cy={py} r="2.2" fill={col} opacity="0.92" />;
              })}
            </>
          ) : region === 'beach_country' ? (
            <>
              {/* Costa Azul golden beach + east turquoise lagoon */}
              <circle cx={HALF - 3} cy={HALF} r="28" fill="#ebd093" opacity="0.86" />
              <path d={`M ${SIZE - 22} 8 Q ${SIZE - 14} ${HALF} ${SIZE - 22} ${SIZE - 8} L ${SIZE - 4} ${SIZE - 8} L ${SIZE - 4} 8 Z`} fill="#1ab3cc" opacity="0.75" />
              <rect x={toSvg(14, -3)[0]} y={toSvg(14, -3.5)[1]} width="12" height="4" rx="1" fill="#9b6b43" />
              <circle cx={toSvg(0, 2)[0]} cy={toSvg(0, 2)[1]} r="2.6" fill="#ff9f45" />
            </>
          ) : region === 'mountain_country' ? (
            <>
              {/* Andes Ridge highland plateau, alpine creek & peaks */}
              <circle cx={HALF} cy={HALF} r="31" fill="#4f7d52" opacity="0.82" />
              <line x1={toSvg(3, -18)[0]} y1={toSvg(3, -18)[1]} x2={toSvg(6, 18)[0]} y2={toSvg(6, 18)[1]} stroke="#3ba8c4" strokeWidth="3.5" opacity="0.85" />
              <polygon points="22,22 28,12 34,22" fill="#e6edf5" opacity="0.8" />
              <polygon points="62,20 69,10 76,20" fill="#e6edf5" opacity="0.8" />
              <rect x={toSvg(-8.5, -8)[0]} y={toSvg(-8.5, -8)[1]} width="9" height="7" rx="1" fill="#7c4f2d" />
            </>
          ) : (
            <>
              {/* Frosthaven snow village, frozen pond & cabins */}
              <circle cx={HALF} cy={HALF} r="32" fill="#e7f0f7" opacity="0.88" />
              <circle cx={toSvg(6.5, 4.5)[0]} cy={toSvg(6.5, 4.5)[1]} r="7" fill="#a2ddf2" opacity="0.85" />
              <rect x={toSvg(-8.5, -8.5)[0]} y={toSvg(-8.5, -8.5)[1]} width="7" height="6" rx="1" fill="#6d472c" />
              <rect x={toSvg(6, -9.5)[0]} y={toSvg(6, -9.5)[1]} width="7" height="6" rx="1" fill="#6d472c" />
              <circle cx={toSvg(0, 0.5)[0]} cy={toSvg(0, 0.5)[1]} r="2.6" fill="#ff9f45" />
            </>
          )}

          {!isTransit && (
            <>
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

              {/* Animal friends (Pico, Shelly, Milo, Coco) */}
              {activeFriends ? (
                activeFriends.map((f) => {
                  const fid = (f.id || f.name || '').toLowerCase();
                  const fxVal = fid === 'pico' && telemetry ? telemetry.picoX : f.x ?? cx;
                  const fzVal = fid === 'pico' && telemetry ? telemetry.picoZ : f.z ?? cz;
                  const [fx, fy] = toSvg(fxVal, fzVal);
                  const col = FRIEND_COLORS[fid] || '#f4c430';
                  return <circle key={fid} cx={fx} cy={fy} r="2.2" fill={col} stroke="#07111d" strokeWidth="0.65" />;
                })
              ) : (
                <circle cx={picoX} cy={picoY} r="2.4" fill="#f4c430" stroke="#07111d" strokeWidth="0.7" />
              )}

              {/* Cappy dot + facing arrow */}
              <line x1={capX} y1={capY} x2={ax} y2={ay} stroke="#fff3de" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx={capX} cy={capY} r="3.2" fill="#c97f4c" stroke="#fff3de" strokeWidth="0.9" />
            </>
          )}
        </svg>
      </div>
      <div className="rounded-lg bg-[#07111d]/92 border border-[#94b3d6]/20 px-2 py-1 text-[9.5px] leading-tight text-[#d7e3f0] text-right">
        <div className="font-medium break-words">{caption}</div>
        <div className="text-[#9fb5cb] font-mono text-[9px] tabular-nums">
          {isTransit ? 'REAL-TIME COMMUTE' : `${telemetry?.heading || 'S'} · ${weather} · ${dayPhase}`}
        </div>
      </div>
    </div>
  );
}

