import { useState } from 'react';
import type { BuiltItem } from './LearningAndTalkPanels';

interface ObservePanelProps {
  builtItems: BuiltItem[];
  isLive: boolean;
  onViewItem: (item: BuiltItem) => void;
  onMoveItem: (id: string, x: number, z: number) => Promise<void>;
  onRotateItem: (id: string) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  highlightedId?: string | null;
}

function getItemEmoji(kind: string, name: string): string {
  const low = `${kind} ${name}`.toLowerCase();
  if (low.includes('sword') || low.includes('blade') || low.includes('dagger')) return '🗡️';
  if (low.includes('bench') || low.includes('cushion') || low.includes('mat')) return '🪑';
  if (low.includes('lantern') || low.includes('torch') || low.includes('light')) return '🏮';
  if (low.includes('bowl') || low.includes('food') || low.includes('mango')) return '🍲';
  if (low.includes('tree') || low.includes('palm') || low.includes('mango')) return '🌴';
  if (low.includes('flower') || low.includes('hibiscus')) return '🌺';
  if (low.includes('stone') || low.includes('pebble')) return '🪨';
  if (low.includes('path')) return '🛤️';
  return '🛖';
}

function getItemStatus(item: BuiltItem): { text: string; color: string } {
  const distDoor = Math.hypot((item.x || 0) - (-0.8), (item.z || 0) - (-7.6));
  if (distDoor < 1.4) {
    return { text: 'Near doorway (check clearance)', color: 'text-[#ffcf70]' };
  }
  if (item.place === 'home' || (Math.abs((item.x || 0) - (-0.8)) < 3.2 && Math.abs((item.z || 0) - (-10.4)) < 2.8)) {
    return { text: 'Inside Home · Safe wall slot', color: 'text-[#7ec2e6]' };
  }
  if (item.rotation && item.rotation !== 0) {
    return { text: 'Standing · Rotated clear', color: 'text-[#5fa99c]' };
  }
  return { text: 'Standing · Clear path', color: 'text-[#5fa99c]' };
}

export function ObservePanel({
  builtItems,
  isLive,
  onViewItem,
  onMoveItem,
  onRotateItem,
  onDeleteItem,
  highlightedId,
}: ObservePanelProps) {
  const [filterPlace, setFilterPlace] = useState<string>('all');
  const [showMap, setShowMap] = useState<boolean>(true);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [editX, setEditX] = useState<string>('');
  const [editZ, setEditZ] = useState<string>('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const placesList = ['all', 'home', 'pond', 'gazebo', 'beach', 'cliff', 'music_corner', 'food_court', 'library'];

  const filteredItems = builtItems.filter((item) => {
    if (filterPlace === 'all') return true;
    return String(item.place || '').toLowerCase().includes(filterPlace);
  });

  const handleStartMove = (item: BuiltItem) => {
    setMovingId(item.id);
    setEditX(String(item.x ?? 0));
    setEditZ(String(item.z ?? 0));
  };

  const handleSaveMove = async (id: string) => {
    const xNum = parseFloat(editX);
    const zNum = parseFloat(editZ);
    if (!Number.isFinite(xNum) || !Number.isFinite(zNum)) {
      setActionMsg('Please enter valid numeric coordinates.');
      return;
    }
    setMovingId(null);
    setActionMsg(null);
    await onMoveItem(id, xNum, zNum);
  };

  return (
    <div className="space-y-3 text-xs pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#94b3d6]/15">
        <div>
          <div className="font-semibold text-[#eef3f8] text-[13px]">
            🔭 Observe Island Builds ({builtItems.length})
          </div>
          <div className="text-[11px] text-[#8ea4bc]">
            Inspect, jump camera, reposition, or remove Cappy&apos;s creations.
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowMap(!showMap)}
            className="min-h-[32px] px-2.5 rounded-lg border border-[#94b3d6]/35 bg-[#102236] text-[#eef3f8] font-medium cursor-pointer"
          >
            {showMap ? 'Hide Map' : 'Show All on Map'}
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="p-2 rounded-lg bg-[#c97f4c]/18 border border-[#c97f4c]/40 text-[#eef3f8]">
          {actionMsg}
        </div>
      )}

      {/* Place Filter Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
        {placesList.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setFilterPlace(p)}
            className={`min-h-[28px] px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              filterPlace === p
                ? 'bg-[#5fa99c] text-[#07111d] font-bold'
                : 'border border-[#94b3d6]/20 bg-[#07121e]/80 text-[#8ea4bc] hover:text-[#eef3f8]'
            }`}
          >
            {p.charAt(0).toUpperCase() + p.slice(1).replace('_', ' ')}
          </button>
        ))}
      </div>

      {/* Top-down Map Overview */}
      {showMap && (
        <div className="relative rounded-xl border border-[#94b3d6]/20 bg-[#07121e] p-3 text-center space-y-2">
          <div className="text-[11px] font-semibold text-[#8ea4bc] uppercase tracking-wide">
            Island Build Radar (Tap any dot to focus)
          </div>
          <div className="relative w-full h-44 rounded-lg bg-[#04090f] border border-[#94b3d6]/10 flex items-center justify-center overflow-hidden">
            {/* Lagoon / Pond center */}
            <div className="absolute w-14 h-14 rounded-full bg-[#1e4a68]/45 border border-[#3b82a6]/40 flex items-center justify-center text-[10px] text-[#7ec2e6]">
              Pond
            </div>
            {/* Home spot */}
            <div className="absolute top-6 left-10 text-[9px] text-[#c97f4c] font-mono">Home (-0.8, -10.4)</div>
            {/* Gazebo spot */}
            <div className="absolute bottom-6 right-10 text-[9px] text-[#5fa99c] font-mono">Gazebo (9.8, -12.6)</div>

            {/* Render item dots */}
            {builtItems.map((item) => {
              // Map island coords roughly to 0-100%
              const leftPct = Math.max(5, Math.min(95, 50 + (item.x || 0) * 2.2));
              const topPct = Math.max(5, Math.min(95, 50 + (item.z || 0) * 2.2));
              const isHighlight = item.id === highlightedId;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={`${item.name} (${item.place})`}
                  onClick={() => onViewItem(item)}
                  className={`absolute w-5 h-5 rounded-full flex items-center justify-center text-xs transition-transform hover:scale-125 cursor-pointer shadow ${
                    isHighlight ? 'bg-[#ffcf70] ring-2 ring-white animate-pulse' : 'bg-[#5fa99c] text-[#07111d]'
                  }`}
                  style={{ left: `${leftPct}%`, top: `${topPct}%`, transform: 'translate(-50%, -50%)' }}
                >
                  {getItemEmoji(item.kind, item.name)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Cards List */}
      <div className="space-y-2.5">
        {filteredItems.length === 0 ? (
          <div className="text-center py-6 text-[#8ea4bc] italic bg-[#07121e]/60 rounded-xl border border-[#94b3d6]/10">
            No island builds found matching &quot;{filterPlace}&quot;.
          </div>
        ) : (
          filteredItems.map((item) => {
            const isHighlight = item.id === highlightedId;
            const isEditing = movingId === item.id;
            return (
              <div
                key={item.id}
                className={`p-3 rounded-xl border transition-all space-y-2 bg-[#07121e]/85 ${
                  isHighlight ? 'border-[#ffcf70] bg-[#1a2938]' : 'border-[#94b3d6]/18 hover:border-[#5fa99c]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#102236] border border-[#94b3d6]/20 flex items-center justify-center text-lg shadow-inner">
                      {getItemEmoji(item.kind, item.name)}
                    </div>
                    <div>
                      <div className="font-semibold text-[#eef3f8] text-[13px]">
                        {item.name || item.kind}
                      </div>
                      <div className="text-[11px] text-[#8ea4bc] flex items-center gap-2 font-mono">
                        <span>Place: <strong className="text-[#5fa99c]">{item.place}</strong></span>
                        <span>·</span>
                        <span>x:{item.x ?? 0}, z:{item.z ?? 0}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-[#7891ad] bg-[#04090f] px-2 py-0.5 rounded border border-[#94b3d6]/10">
                    {item.date ? item.date.slice(11, 16) : 'built'}
                  </div>
                </div>

                {isEditing ? (
                  <div className="flex items-center gap-2 pt-1 border-t border-[#94b3d6]/10">
                    <span className="text-[11px] text-[#8ea4bc]">New X, Z:</span>
                    <input
                      type="number"
                      step="0.1"
                      value={editX}
                      onChange={(e) => setEditX(e.target.value)}
                      placeholder="X"
                      className="w-16 px-2 py-1 rounded bg-[#04090f] border border-[#94b3d6]/30 text-[#eef3f8] text-xs font-mono"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={editZ}
                      onChange={(e) => setEditZ(e.target.value)}
                      placeholder="Z"
                      className="w-20 px-2 py-1 rounded bg-[#04090f] border border-[#94b3d6]/30 text-[#eef3f8] text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveMove(item.id)}
                      className="px-2.5 py-1 rounded bg-[#5fa99c] text-[#07111d] font-bold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingId(null)}
                      className="px-2 py-1 rounded border border-[#94b3d6]/30 text-[#8ea4bc] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-1 border-t border-[#94b3d6]/10 flex-wrap gap-1.5">
                    {(() => {
                      const st = getItemStatus(item);
                      return (
                        <div className={`text-[11px] italic flex items-center gap-1.5 ${st.color}`}>
                          <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
                          Status: {st.text}
                        </div>
                      );
                    })()}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewItem(item)}
                        className="min-h-[30px] px-2.5 rounded-lg border border-[#5fa99c]/40 bg-[#5fa99c]/15 text-[#eef3f8] font-semibold cursor-pointer"
                      >
                        View
                      </button>
                      {isLive && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStartMove(item)}
                            className="min-h-[30px] px-2 rounded-lg border border-[#94b3d6]/25 bg-[#102236] text-[#eef3f8] font-medium cursor-pointer"
                          >
                            Move
                          </button>
                          <button
                            type="button"
                            onClick={() => void onRotateItem(item.id)}
                            className="min-h-[30px] px-2 rounded-lg border border-[#94b3d6]/25 bg-[#102236] text-[#eef3f8] font-medium cursor-pointer"
                          >
                            Rotate
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteItem(item.id)}
                            className="min-h-[30px] px-2 rounded-lg border border-[#c46a6a]/40 bg-[#c46a6a]/15 text-[#f3c4c4] font-medium cursor-pointer"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
