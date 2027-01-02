// ============================================================================
// CAPPYLORD — server/cityChoices.js
// Real City Life choices (sleep, money, time, energy ONLY — zero alcohol/drugs).
// Cappy chooses freely himself; every choice has natural consequences and real
// coin changes. Logged privately to Admin-only behaviorChoicesLog (never shown
// to Cappy or guests). ZERO Math.random(), ZERO fake data.
// ============================================================================

import { getTravelPlaceRegion } from './needs.js';

export const ECONOMY = Object.freeze({
  STARTING_COINS: 50,
  TICKET_COST: Object.freeze({
    boat: 8,
    train: 10,
    plane: 14,
  }),
  TAXI_COST: 4,
  MISSED_TRAIN_TAXI_SURCHARGE: 12,
  BUSK_REWARD: 6,
  BUSK_COOLDOWN_MS: 10 * 60_000,
  SLOW_DURATION_MS: 25 * 60_000,
});

export function getTicketCost(mode = 'boat') {
  return ECONOMY.TICKET_COST[mode] ?? ECONOMY.TICKET_COST.boat;
}

export const CITY_CHOICES = Object.freeze({
  late_night: {
    id: 'late_night',
    label: 'Late night at Club Tide',
    places: ['city_nightclub', 'city_streets'],
    situation: 'It is late in City Life. Lights and music are still glowing at Club Tide, or you can head back to rest.',
    options: {
      party_longer: {
        id: 'party_longer',
        label: 'Party longer at Club Tide',
        isModerated: false,
        moderateScore: 0.2,
        coinCost: 8,
        energyDelta: -0.22,
        joyDelta: 0.08,
        jetLagged: true,
        gotHomeLate: true,
        consequence: 'Stayed out partying late at Club Tide. Feels tired and drained now, and will feel slow and sleepy tomorrow morning.',
      },
      go_home_rest: {
        id: 'go_home_rest',
        label: 'Go home and rest',
        isModerated: true,
        moderateScore: 1.0,
        coinCost: 0,
        coinsSavedRef: 8,
        energyDelta: 0.08,
        joyDelta: 0.02,
        headHome: true,
        consequence: 'Chose to wrap up early and rest. Saved coins and protected energy for tomorrow.',
      },
    },
  },
  last_train: {
    id: 'last_train',
    label: 'Last train home',
    places: ['city_streets', 'city_taxi', 'city_nightclub', 'city_restaurant', 'city_busker'],
    situation: 'The last train back to Home Island is leaving soon. You can catch it now, or stay one more hour.',
    options: {
      stay_one_more_hour: {
        id: 'stay_one_more_hour',
        label: 'Stay one more hour',
        isModerated: false,
        moderateScore: 0.25,
        coinCost: ECONOMY.MISSED_TRAIN_TAXI_SURCHARGE,
        energyDelta: -0.14,
        joyDelta: 0.04,
        missedLastTrain: true,
        gotHomeLate: true,
        consequence: 'Missed the last train and had to pay extra taxi coins (12) to get back late, leaving energy lower.',
      },
      catch_last_train: {
        id: 'catch_last_train',
        label: 'Catch last train home',
        isModerated: true,
        moderateScore: 1.0,
        coinCost: 0,
        coinsSavedRef: ECONOMY.MISSED_TRAIN_TAXI_SURCHARGE,
        energyDelta: 0.04,
        headHome: true,
        consequence: 'Caught the last train on time. Avoided extra taxi cost and kept energy steady.',
      },
    },
  },
  spending: {
    id: 'spending',
    label: 'Coins vs ticket home',
    places: ['city_streets', 'city_souvenir_shop', 'city_street_food', 'city_shops', 'city_cafe'],
    situation: 'You can spend coins on extra souvenirs and snacks right now, or keep them saved for your ticket home.',
    options: {
      spend_on_extras: {
        id: 'spend_on_extras',
        label: 'Spend coins on souvenirs and food',
        isModerated: false,
        moderateScore: 0.2,
        coinCost: 16,
        joyDelta: 0.08,
        energyDelta: 0.0,
        consequence: 'Spent 16 coins on extra souvenirs and snacks. Wallet is lighter now — check if enough remains for a ticket home.',
      },
      save_for_ticket: {
        id: 'save_for_ticket',
        label: 'Save coins for ticket home',
        isModerated: true,
        moderateScore: 1.0,
        coinCost: 0,
        coinsSavedRef: 16,
        energyDelta: 0.0,
        consequence: 'Kept coins saved safely for the trip back to Home Island.',
      },
    },
  },
  nightclub: {
    id: 'nightclub',
    label: 'Club Tide dancing',
    places: ['city_nightclub'],
    situation: 'Club Tide dance floor is pulsing. You can dance all night, or dance for an hour and call it a night.',
    options: {
      dance_all_night: {
        id: 'dance_all_night',
        label: 'Dance all night',
        isModerated: false,
        moderateScore: 0.15,
        coinCost: 10,
        energyDelta: -0.26,
        joyDelta: 0.1,
        jetLagged: true,
        gotHomeLate: true,
        consequence: 'Danced all night at Club Tide. Feet are sore and energy dropped sharply — feeling sluggish and tired.',
      },
      dance_one_hour: {
        id: 'dance_one_hour',
        label: 'Dance 1 hour then leave',
        isModerated: true,
        moderateScore: 0.95,
        coinCost: 4,
        coinsSavedRef: 6,
        energyDelta: -0.05,
        joyDelta: 0.06,
        consequence: 'Had a fun hour dancing and stepped out while still feeling fresh and keeping extra coins.',
      },
    },
  },
  street_food: {
    id: 'street_food',
    label: 'Street food stall',
    places: ['city_street_food', 'city_restaurant', 'city_cafe'],
    situation: 'Warm sizzling dishes smell great at the stall. You can eat a big heap, or eat a little and save room.',
    options: {
      eat_lots: {
        id: 'eat_lots',
        label: 'Eat lots of street food',
        isModerated: false,
        moderateScore: 0.25,
        coinCost: 12,
        hungerDelta: 0.35,
        energyDelta: -0.14,
        fullBelly: true,
        consequence: 'Ate way too much street food. Belly feels overly full and heavy, making movement slower and sleepy.',
      },
      eat_a_little: {
        id: 'eat_a_little',
        label: 'Eat a little and save room',
        isModerated: true,
        moderateScore: 0.95,
        coinCost: 5,
        coinsSavedRef: 7,
        hungerDelta: 0.18,
        energyDelta: 0.03,
        consequence: 'Ate just enough street food to feel comfortable, light on feet, and kept coins in the pocket.',
      },
    },
  },
  shop: {
    id: 'shop',
    label: 'City shop buys',
    places: ['city_shops', 'city_souvenir_shop'],
    situation: 'Shelves are full of neat trinkets and keepsakes. You can buy everything you like, or pick just 1 favorite.',
    options: {
      buy_everything: {
        id: 'buy_everything',
        label: 'Buy everything in shop',
        isModerated: false,
        moderateScore: 0.15,
        coinCost: 22,
        joyDelta: 0.1,
        energyDelta: -0.02,
        consequence: 'Bought a big pile of shop items for 22 coins. Coins dropped sharply — harder to afford a ticket home now.',
      },
      pick_one_favorite: {
        id: 'pick_one_favorite',
        label: 'Pick 1 thing I love most',
        isModerated: true,
        moderateScore: 1.0,
        coinCost: 6,
        coinsSavedRef: 16,
        joyDelta: 0.06,
        consequence: 'Picked just 1 favorite keepsake and saved 16 coins for later.',
      },
    },
  },
});

export function getNaturalCitySituations(state, env = null) {
  const place = state?.place || 'pond';
  if (state?.travel?.active || getTravelPlaceRegion(place) !== 'city') {
    return [];
  }
  const hour = Number(env?.hour ?? 12);
  const isEveningOrNight = hour >= 18 || hour < 5 || Boolean(env?.isNight);
  const coins = Number.isFinite(Number(state?.coins)) ? Math.max(0, Number(state.coins)) : ECONOMY.STARTING_COINS;

  const list = [];
  for (const def of Object.values(CITY_CHOICES)) {
    const placeMatches = def.places.includes(place);
    const timeMatches =
      (def.id === 'late_night' || def.id === 'last_train')
        ? isEveningOrNight || place === 'city_nightclub' || place === 'city_taxi'
        : true;
    if (!placeMatches && !timeMatches) continue;
    if (!placeMatches && def.id !== 'spending') continue;
    list.push({
      id: def.id,
      situation: def.situation,
      options: Object.values(def.options).map((o) => ({
        option: o.id,
        label: o.label,
        coin_cost: o.coinCost,
        affordable: coins >= o.coinCost || o.id === 'stay_one_more_hour',
      })),
    });
  }
  // Always ensure at least spending & last_train awareness when in city
  if (list.length === 0) {
    const sp = CITY_CHOICES.spending;
    list.push({
      id: sp.id,
      situation: sp.situation,
      options: Object.values(sp.options).map((o) => ({
        option: o.id,
        label: o.label,
        coin_cost: o.coinCost,
        affordable: coins >= o.coinCost,
      })),
    });
  }
  return list.slice(0, 3);
}

export function applyCityChoice({ state, choiceId, optionId, tr, nowMs = Date.now(), friends = [] }) {
  const def = CITY_CHOICES[String(choiceId || '').trim().toLowerCase()];
  if (!def) {
    return { ok: false, error: 'unknown_city_choice' };
  }
  const opt = def.options[String(optionId || '').trim().toLowerCase()];
  if (!opt) {
    return { ok: false, error: 'unknown_choice_option' };
  }
  if (state.travel?.active) {
    return { ok: false, error: 'cannot_make_city_choice_in_transit' };
  }
  if (getTravelPlaceRegion(state.place) !== 'city') {
    return { ok: false, error: 'city_choices_only_in_city' };
  }

  state.needs = state.needs || { hunger: 0.7, energy: 0.7, joy: 0.7, chill: 0.7, loneliness: 0.3 };
  const coinsBefore = Number.isFinite(Number(state.coins)) ? Math.max(0, Number(state.coins)) : ECONOMY.STARTING_COINS;

  // Enforce real coin budget: cannot spend coins you don't have (except missed-train debt/last coins)
  if (!opt.missedLastTrain && opt.coinCost > coinsBefore) {
    return {
      ok: false,
      error: `Not enough coins (need ${opt.coinCost}, have ${coinsBefore}). Save coins, talk to people nearby, or ask for help.`,
      coinsBefore,
    };
  }

  const coinsSpent = Math.min(coinsBefore, Math.max(0, opt.coinCost || 0));
  const coinsAfter = Math.max(0, coinsBefore - coinsSpent);
  const coinsSaved = opt.isModerated ? Math.max(0, Number(opt.coinsSavedRef) || 0) : 0;
  state.coins = coinsAfter;

  // Apply natural physical/energy consequences (NO punishment, purely cause & effect)
  if (Number.isFinite(opt.energyDelta)) {
    state.needs.energy = Math.max(0.05, Math.min(1, (Number(state.needs.energy) || 0.7) + opt.energyDelta));
  }
  if (Number.isFinite(opt.hungerDelta)) {
    state.needs.hunger = Math.max(0.05, Math.min(1, (Number(state.needs.hunger) || 0.7) + opt.hungerDelta));
  }
  if (Number.isFinite(opt.joyDelta)) {
    state.needs.joy = Math.max(0.05, Math.min(1, (Number(state.needs.joy) || 0.7) + opt.joyDelta));
  }
  if (opt.jetLagged) {
    state.jetLagged = true;
    state.slowUntilMs = Math.max(Number(state.slowUntilMs) || 0, nowMs + ECONOMY.SLOW_DURATION_MS);
  }
  if (opt.fullBelly) {
    state.fullBelly = true;
    state.slowUntilMs = Math.max(Number(state.slowUntilMs) || 0, nowMs + ECONOMY.SLOW_DURATION_MS);
  }
  if (opt.missedLastTrain) {
    state.missedLastTrain = true;
    state.slowUntilMs = Math.max(Number(state.slowUntilMs) || 0, nowMs + ECONOMY.SLOW_DURATION_MS);
  }

  const gotHomeTime = opt.gotHomeLate
    ? `Late (${tr.displayTime || tr.iso})`
    : opt.headHome
    ? `Heading home (${tr.displayTime || tr.iso})`
    : 'Still in City Life';
  const friendsInvolved = Array.isArray(friends) && friends.length > 0
    ? friends.filter((f) => f && f.place === state.place).map((f) => f.name).join(', ')
    : '';

  const entry = {
    id: `ch_${nowMs.toString(36)}`,
    choiceId: def.id,
    choiceLabel: def.label,
    optionId: opt.id,
    choiceMade: `${def.label}: ${opt.label}`,
    isModerated: Boolean(opt.isModerated),
    moderateScore: opt.moderateScore,
    date: tr.date,
    time: tr.displayTime || tr.iso,
    place: state.place,
    gotHomeTime,
    energyNextMorning: Math.round(state.needs.energy * 100) / 100,
    coinsBefore,
    coinsSpent,
    coinsSaved,
    coinsAfter,
    artMadeToday: '',
    afterCityTrip: true,
    friendsInvolved,
    consequence: opt.consequence,
    t: tr.iso,
  };

  state.cityChoices = state.cityChoices && typeof state.cityChoices === 'object'
    ? state.cityChoices
    : { activeChoice: null, history: [] };
  state.cityChoices.history = Array.isArray(state.cityChoices.history) ? state.cityChoices.history : [];
  state.cityChoices.history.push({
    choiceId: def.id,
    optionId: opt.id,
    coinsSpent,
    coinsSaved,
    consequence: opt.consequence,
    t: tr.iso,
  });
  if (state.cityChoices.history.length > 100) {
    state.cityChoices.history = state.cityChoices.history.slice(-100);
  }

  state.behaviorChoicesLog = Array.isArray(state.behaviorChoicesLog) ? state.behaviorChoicesLog : [];
  state.behaviorChoicesLog.push(entry);
  if (state.behaviorChoicesLog.length > 200) {
    state.behaviorChoicesLog = state.behaviorChoicesLog.slice(-200);
  }

  const headHomeReady = Boolean(opt.headHome) && coinsAfter >= ECONOMY.TICKET_COST.boat;
  const feelingNote = `${opt.consequence} Coins: ${coinsBefore} -> ${coinsAfter}${coinsSpent > 0 ? ` (-${coinsSpent})` : ''}. Energy: ${Math.round(state.needs.energy * 100)}%.`;

  return {
    ok: true,
    entry,
    consequence: opt.consequence,
    feelingNote,
    headHomeReady,
    coinsBefore,
    coinsSpent,
    coinsSaved,
    coinsAfter,
  };
}

export function earnCoinsAtBusker({ state, tr, nowMs = Date.now(), allowSelfDiscovery = false }) {
  if (state.travel?.active) {
    return { ok: false, error: 'cannot_busk_in_transit' };
  }
  if (getTravelPlaceRegion(state.place) !== 'city') {
    return { ok: false, error: 'busker_corner_is_in_city' };
  }
  state.npcKnowledge = state.npcKnowledge && typeof state.npcKnowledge === 'object'
    ? state.npcKnowledge
    : { talkedNpcIds: [], learnedLessons: {}, buskingDiscovery: 'never_learned', buskingPerformedCount: 0, npcTalkEvents: [] };
  if (state.npcKnowledge.buskingDiscovery === 'never_learned') {
    if (!allowSelfDiscovery) {
      return {
        ok: false,
        reason: 'busking_not_discovered_yet',
        error: 'You watch the musician playing at Busker Corner, unsure how people earn coins here. You could talk to someone nearby or ask for help.',
      };
    }
    state.npcKnowledge.buskingDiscovery = 'learned_on_own';
    state.npcKnowledge.learnedLessons = state.npcKnowledge.learnedLessons || {};
    state.npcKnowledge.learnedLessons.busking = {
      key: 'busking',
      npcId: null,
      npcName: 'Self-discovery',
      lesson: 'Can play music at Busker Corner to earn +6 coins per set',
      learnedAt: tr.iso,
      source: 'own',
    };
  }
  const last = Number(state.lastBuskAtMs) || 0;
  if (nowMs - last < ECONOMY.BUSK_COOLDOWN_MS) {
    const minsLeft = Math.max(1, Math.ceil((ECONOMY.BUSK_COOLDOWN_MS - (nowMs - last)) / 60_000));
    return { ok: false, error: `Already played a set recently — wait about ${minsLeft} min before busking again.` };
  }
  const coinsBefore = Number.isFinite(Number(state.coins)) ? Math.max(0, Number(state.coins)) : ECONOMY.STARTING_COINS;
  state.coins = coinsBefore + ECONOMY.BUSK_REWARD;
  state.lastBuskAtMs = nowMs;
  state.npcKnowledge.buskingPerformedCount = (Number(state.npcKnowledge.buskingPerformedCount) || 0) + 1;
  state.needs = state.needs || {};
  state.needs.joy = Math.min(1, (Number(state.needs.joy) || 0.7) + 0.06);
  state.needs.energy = Math.max(0.1, (Number(state.needs.energy) || 0.7) - 0.04);
  state.place = 'city_busker';
  state.target = 'city_busker';
  return {
    ok: true,
    earned: ECONOMY.BUSK_REWARD,
    coinsBefore,
    coinsAfter: state.coins,
    buskingDiscovery: state.npcKnowledge.buskingDiscovery,
    buskingPerformedCount: state.npcKnowledge.buskingPerformedCount,
    log: `Played music at Busker Corner and earned +${ECONOMY.BUSK_REWARD} coins (now ${state.coins})`,
    t: tr.iso,
  };
}

export function computeModerationTrend(log = []) {
  const entries = Array.isArray(log) ? log.filter(Boolean) : [];
  const total = entries.length;
  if (total === 0) {
    return {
      totalChoices: 0,
      avgModerationPct: 0,
      trendDirection: 'gathering',
      trendDeltaPct: 0,
      totalCoinsSpent: 0,
      totalCoinsSaved: 0,
      moderatedCount: 0,
      unmoderatedCount: 0,
      missedTrainCount: 0,
      tiredCount: 0,
    };
  }
  const avg = entries.reduce((s, e) => s + (Number(e.moderateScore) || 0), 0) / total;
  const totalCoinsSpent = entries.reduce((s, e) => s + (Number(e.coinsSpent) || 0), 0);
  const totalCoinsSaved = entries.reduce((s, e) => s + (Number(e.coinsSaved) || 0), 0);
  const moderatedCount = entries.filter((e) => (Number(e.moderateScore) || 0) >= 0.7).length;
  const unmoderatedCount = total - moderatedCount;
  const missedTrainCount = entries.filter((e) => e.choiceId === 'last_train' && e.optionId === 'stay_one_more_hour').length;
  const tiredCount = entries.filter(
    (e) => e.optionId === 'party_longer' || e.optionId === 'dance_all_night' || e.optionId === 'eat_lots'
  ).length;

  let trendDirection = 'gathering';
  let trendDeltaPct = 0;
  if (total >= 4) {
    const mid = Math.floor(total / 2);
    const early = entries.slice(0, mid);
    const recent = entries.slice(mid);
    const earlyAvg = early.reduce((s, e) => s + (Number(e.moderateScore) || 0), 0) / early.length;
    const recentAvg = recent.reduce((s, e) => s + (Number(e.moderateScore) || 0), 0) / recent.length;
    trendDeltaPct = Math.round((recentAvg - earlyAvg) * 100);
    if (trendDeltaPct >= 8) trendDirection = 'improving';
    else if (trendDeltaPct <= -8) trendDirection = 'slipping';
    else trendDirection = 'steady';
  }

  return {
    totalChoices: total,
    avgModerationPct: Math.round(avg * 100),
    trendDirection,
    trendDeltaPct,
    totalCoinsSpent,
    totalCoinsSaved,
    moderatedCount,
    unmoderatedCount,
    missedTrainCount,
    tiredCount,
  };
}
