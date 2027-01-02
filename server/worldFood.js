// ============================================================================
// CAPPYLORD — server/worldFood.js
// Natural Polynesian / Trinidad food ecosystem + slow regrow + carrying.
// Rule: We put food in the world. Cappy chooses to eat, pick up, drop, or
// ignore it. ZERO auto-feeding, ZERO scripted feelings.
// ============================================================================

import { WORLD_PLACES, clamp01, getTrinidadNow } from './needs.js';

export const FOOD_DEFS = Object.freeze([
  {
    id: 'mango',
    name: 'mango',
    label: 'Mangoes',
    place: 'mango_tree',
    x: -11.4,
    z: 4.8,
    maxAmount: 6,
    initialAmount: 5,
    hungerRestore: 0.36,
    taste: 'sweet ripe Trinidad mango',
    regrowMinutes: 8,
  },
  {
    id: 'coconut',
    name: 'coconut',
    label: 'Coconuts',
    place: 'lido_beach',
    x: 16.5,
    z: 2.3,
    maxAmount: 5,
    initialAmount: 3,
    hungerRestore: 0.3,
    taste: 'cool coconut water and soft jelly',
    regrowMinutes: 10,
  },
  {
    id: 'watermelon',
    name: 'watermelon',
    label: 'Watermelon & Pumpkin',
    place: 'home',
    x: -6.1,
    z: -9.5,
    maxAmount: 4,
    initialAmount: 3,
    hungerRestore: 0.42,
    taste: 'juicy sun-warmed island watermelon',
    regrowMinutes: 11,
  },
  {
    id: 'pumpkin',
    name: 'pumpkin',
    label: 'Pumpkin',
    place: 'home',
    x: -6.6,
    z: -10.8,
    maxAmount: 3,
    initialAmount: 2,
    hungerRestore: 0.38,
    taste: 'sweet golden island pumpkin',
    regrowMinutes: 12,
  },
  {
    id: 'carrot_lettuce',
    name: 'carrots and lettuce',
    label: 'Garden Veggies',
    place: 'home',
    x: 4.6,
    z: -10.2,
    maxAmount: 5,
    initialAmount: 4,
    hungerRestore: 0.28,
    taste: 'crisp garden carrots and fresh lettuce',
    regrowMinutes: 9,
  },
  {
    id: 'grass',
    name: 'grass and leaves',
    label: 'Grass & Leaves',
    place: 'garden',
    x: 8.6,
    z: 2.5,
    maxAmount: 8,
    initialAmount: 8,
    hungerRestore: 0.16,
    taste: 'fresh green grass and hibiscus leaves',
    regrowMinutes: 5,
  },
  {
    id: 'home_bowl',
    name: 'home food bowl',
    label: 'Home Bowl',
    place: 'home',
    x: 1.65,
    z: -9.25,
    maxAmount: 4,
    initialAmount: 3,
    hungerRestore: 0.4,
    taste: 'sliced fruit waiting inside Home ceramic bowl',
    regrowMinutes: 0, // Refilled by Viresh via UI
  },
  // ── Country & Frosthaven Free / Safe Food Sources ─────────────────────────
  {
    id: 'frosthaven_soup',
    name: 'warm pine soup',
    label: 'Hearth Warm Pine Soup (Free)',
    place: 'frosthaven',
    x: 1.8,
    z: -1.6,
    maxAmount: 5,
    initialAmount: 4,
    hungerRestore: 0.48,
    taste: 'steaming warm spiced winter vegetable soup shared free at the Frosthaven hearth stall',
    regrowMinutes: 5,
    free: true,
  },
  {
    id: 'frosthaven_berries',
    name: 'winter snowberries',
    label: 'Winter Snowberries (Free)',
    place: 'frosthaven',
    x: -2.2,
    z: 1.7,
    maxAmount: 6,
    initialAmount: 4,
    hungerRestore: 0.32,
    taste: 'sweet frosted winter berries growing beside the snow-capped spruce trees',
    regrowMinutes: 6,
    free: true,
  },
  {
    id: 'andes_berries',
    name: 'alpine berries',
    label: 'Alpine Lodge Berries (Free)',
    place: 'andes_ridge',
    x: 1.5,
    z: 1.4,
    maxAmount: 5,
    initialAmount: 4,
    hungerRestore: 0.34,
    taste: 'sweet mountain berries and warm lodge tea beside the creek bridge',
    regrowMinutes: 7,
    free: true,
  },
  {
    id: 'costa_coconut',
    name: 'coastal coconut',
    label: 'Costa Azul Coconuts (Free)',
    place: 'costa_azul',
    x: -1.8,
    z: 1.5,
    maxAmount: 5,
    initialAmount: 4,
    hungerRestore: 0.34,
    taste: 'chilled fresh coastal coconut by the cabanas',
    regrowMinutes: 7,
    free: true,
  },
]);

export function createInitialFoods(nowMs = Date.now()) {
  const out = {};
  for (const def of FOOD_DEFS) {
    out[def.id] = {
      id: def.id,
      name: def.name,
      place: def.place,
      x: def.x,
      z: def.z,
      amount: def.initialAmount,
      maxAmount: def.maxAmount,
      hunger_restore: def.hungerRestore,
      taste: def.taste,
      regrowMinutes: def.regrowMinutes,
      free: Boolean(def.free),
      lastRegrowMs: nowMs,
    };
  }
  return out;
}

export function normalizeFoods(rawFoods, nowMs = Date.now()) {
  const base = createInitialFoods(nowMs);
  if (!rawFoods || typeof rawFoods !== 'object') return base;
  for (const def of FOOD_DEFS) {
    const saved = rawFoods[def.id];
    if (saved && typeof saved === 'object') {
      base[def.id] = {
        ...base[def.id],
        amount: Math.max(0, Math.min(def.maxAmount, Number.isFinite(Number(saved.amount)) ? Math.round(Number(saved.amount)) : def.initialAmount)),
        lastRegrowMs: Number.isFinite(Number(saved.lastRegrowMs)) ? Number(saved.lastRegrowMs) : nowMs,
      };
    }
  }
  return base;
}

export function tickFoodRegrow(foods, nowMs = Date.now()) {
  if (!foods || typeof foods !== 'object') return false;
  let changed = false;
  for (const def of FOOD_DEFS) {
    const item = foods[def.id];
    if (!item || !def.regrowMinutes || def.regrowMinutes <= 0) continue;
    if (item.amount >= def.maxAmount) {
      item.lastRegrowMs = nowMs;
      continue;
    }
    const intervalMs = def.regrowMinutes * 60_000;
    if (nowMs - (item.lastRegrowMs || 0) >= intervalMs) {
      item.amount = Math.min(def.maxAmount, item.amount + 1);
      item.lastRegrowMs = nowMs;
      changed = true;
    }
  }
  return changed;
}

export function findFoodItem(foods, query, cappyPlace = 'pond') {
  if (!foods || typeof foods !== 'object') return null;
  const q = String(query || '').trim().toLowerCase();
  const list = Object.values(foods);
  const localFoods = list.filter((f) => f && f.place === cappyPlace && f.amount > 0);
  if (q) {
    // 1. Prefer exact or partial matches right at Cappy's current place first!
    const localMatch = localFoods.find(
      (f) => f.id === q || f.name.toLowerCase() === q || f.id.includes(q) || f.name.toLowerCase().includes(q) || q.includes(f.id)
    );
    if (localMatch) return localMatch;
    if (localFoods.length > 0 && /food|eat|meal|snack|soup|warm|berry|berries|fruit|stew|emergency|free/.test(q)) {
      return localFoods[0];
    }

    const exact = list.find(
      (f) => f.id === q || f.name.toLowerCase() === q
    );
    if (exact && exact.amount > 0) return exact;
    const partial = list.find(
      (f) => (f.id.includes(q) || f.name.toLowerCase().includes(q) || q.includes(f.id)) && f.amount > 0
    );
    if (partial) return partial;
    if (q.includes('soup') && foods.frosthaven_soup?.amount > 0 && cappyPlace === 'frosthaven') {
      return foods.frosthaven_soup;
    }
    if (q.includes('berr') && foods.frosthaven_berries?.amount > 0 && cappyPlace === 'frosthaven') {
      return foods.frosthaven_berries;
    }
    if (q.includes('carrot') || q.includes('lettuce') || q.includes('veggie')) {
      if (foods.carrot_lettuce?.amount > 0) return foods.carrot_lettuce;
    }
    if (q.includes('bowl')) {
      if (foods.home_bowl?.amount > 0) return foods.home_bowl;
    }
    if (q.includes('melon')) {
      if (foods.watermelon?.amount > 0) return foods.watermelon;
    }
  }
  // Fallback ONLY if already at a place with available food (never force a random tele-eat)
  if (localFoods.length > 0) return localFoods[0];
  if (cappyPlace === 'market' || cappyPlace === 'food_court') {
    return {
      id: cappyPlace === 'market' ? 'mango' : 'fruit_plate',
      name: cappyPlace === 'market' ? 'market mango' : 'island fruit meal',
      place: cappyPlace,
      amount: 1,
      hunger_restore: 0.42,
      taste: 'fresh island fruit plate',
      ephemeral: true,
    };
  }
  return null;
}

export function getNearbyFoodForPrompt(foods, cappyX, cappyZ, cappyPlace) {
  if (!foods || typeof foods !== 'object') return [];
  const list = Object.values(foods).map((f) => {
    const dist = Math.round(Math.hypot((f.x ?? 0) - cappyX, (f.z ?? 0) - cappyZ) * 10) / 10;
    return {
      name: f.name,
      id: f.id,
      place: f.place,
      distance_m: f.place === cappyPlace ? Math.min(dist, 5) : dist,
      amount: f.amount,
      cost_coins: 0,
      free: true,
      hunger_restore: f.hunger_restore,
      taste: f.taste,
    };
  });
  // Always surface food at Cappy's current place first, then sort by distance
  list.sort((a, b) => {
    const aHere = a.place === cappyPlace ? 0 : 1;
    const bHere = b.place === cappyPlace ? 0 : 1;
    if (aHere !== bHere) return aHere - bHere;
    return a.distance_m - b.distance_m;
  });
  const near = list.filter((f) => f.amount > 0 && (f.place === cappyPlace || f.distance_m <= 16));
  return (near.length > 0 ? near : list.filter((f) => f.amount > 0)).slice(0, 6);
}

export function getFoodSummaryCounts(foods) {
  if (!foods || typeof foods !== 'object') {
    return { mangoes: 0, coconuts: 0, gardenReady: 0, melonPatch: 0, homeBowl: 0, frosthavenFood: 0 };
  }
  const garden = foods.carrot_lettuce?.amount ?? 0;
  const melon = (foods.watermelon?.amount ?? 0) + (foods.pumpkin?.amount ?? 0);
  const frosthavenFood = (foods.frosthaven_soup?.amount ?? 0) + (foods.frosthaven_berries?.amount ?? 0);
  return {
    mangoes: foods.mango?.amount ?? 0,
    coconuts: foods.coconut?.amount ?? 0,
    gardenReady: garden,
    melonPatch: melon,
    homeBowl: foods.home_bowl?.amount ?? 0,
    grass: foods.grass?.amount ?? 0,
    frosthavenFood,
  };
}

export function applySpecificFoodHunger(needs, hungerRestore = 0.35) {
  const restore = Number.isFinite(Number(hungerRestore)) ? Number(hungerRestore) : 0.35;
  return {
    ...needs,
    hunger: clamp01((needs.hunger ?? 0.5) + restore),
    joy: clamp01((needs.joy ?? 0.5) + 0.06),
  };
}
