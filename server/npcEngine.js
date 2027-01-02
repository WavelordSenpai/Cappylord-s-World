// ============================================================================
// CAPPYLORD — server/npcEngine.js
// Modular, brain-swappable NPC engine for Transit Crew, City Life Locals,
// and conversational loops for Animal Friends.
//
// Phase 1 uses brainType: 'hardcoded_loop' — predictable 3-4 phrase cycles and
// generic non-answering deflect loops when asked open questions.
// Later, individual NPCs can swap `brainType` to 'llm' inside stepNpcBrain()
// without touching server/brain.js, UI, or 3D world code.
// ============================================================================

import { getTravelPlaceRegion, getTrinidadNow } from './needs.js';

export const NPC_BRAIN_MODES = Object.freeze(['hardcoded_loop', 'llm']);

export const NPC_DEFS = Object.freeze([
  // ── Transit Crew (active during 2–3 minute commutes) ──────────────────────
  {
    id: 'pilot_maya',
    name: 'Pilot Maya',
    kind: 'human',
    role: 'Skyline Pilot',
    homeRegion: 'transit',
    homePlace: 'plane',
    brainType: 'hardcoded_loop',
    x: 0.0,
    z: -2.4,
    shirtColor: '#254a74',
    accentColor: '#e8c468',
    phrases: [
      'Good day, Captain Cappy! Seatbelts fastened—smooth skies over the channel.',
      'Checking altitude and crosswinds. Coastal runway straight ahead on schedule!',
      'Clear skies today! Coffee or mango juice while we cruise toward landing?',
      'Flaps set, gear down—enjoy the view from the cockpit window!',
    ],
    teachKey: 'plane_landing_rest',
    teachLabel: 'Long flights cause jet lag — rest at Harbour Hotel or Home to recover',
    teachLine: 'Long flights tire out your legs and head! Rest up at Harbour Hotel or back Home after landing so you feel sharp again.',
    questionDeflects: [
      'Haha, flight manual says stay cheerful and watch the horizon!',
      'Good question! All instruments green—right on schedule.',
      "That's above my flight chart, buddy, just happy flying!",
    ],
  },
  {
    id: 'capt_cruz',
    name: 'Capt. Cruz',
    kind: 'human',
    role: 'Harbour Captain',
    homeRegion: 'transit',
    homePlace: 'boat',
    brainType: 'hardcoded_loop',
    x: 0.0,
    z: -2.5,
    shirtColor: '#f0ece1',
    accentColor: '#1f4f78',
    phrases: [
      'Ahoy there, Cappy! Steady wake behind the stern today.',
      'Harbour buoy ahead—sea breeze smells like salt and sugarcane.',
      'Keep your balance on deck, sailor! City pier comes up soon.',
      'All engines humming nicely across the channel!',
    ],
    teachKey: 'boat_cheapest_fare',
    teachLabel: 'Boat tickets cost 8 coins — cheapest ride home (train 10, plane 14)',
    teachLine: 'Little sailor tip: the boat is the cheapest ride across the channel at 8 coins. Train runs 10, plane runs 14.',
    questionDeflects: [
      'Aye aye, just watching the tide and keeping the helm true!',
      'Harbour charts never explain that one, little buddy!',
      'Ocean breeze answers most things if you listen long enough, haha!',
    ],
  },
  {
    id: 'conductor_mateo',
    name: 'Conductor Mateo',
    kind: 'human',
    role: 'Coastal Rail Conductor',
    homeRegion: 'transit',
    homePlace: 'train',
    brainType: 'hardcoded_loop',
    x: 0.0,
    z: -2.3,
    shirtColor: '#5c3324',
    accentColor: '#d99a4e',
    phrases: [
      'Tickets please! Next stop across the causeway—right on time.',
      'Clackety-clack over the sea bridge! Love that rail rhythm.',
      'Watch the water sparkling beside the tracks—best seat on the train!',
      'Brakes warming up as the city lights come into view!',
    ],
    teachKey: 'last_train_surcharge',
    teachLabel: 'Missing the last train means paying a 12-coin taxi surcharge instead of 4 coins',
    teachLine: 'Keep an eye on the clock! If you miss the last train home, the late taxi costs 12 coins instead of 4.',
    questionDeflects: [
      'All aboard! Timetable says keep rolling right on track!',
      'Oh, I just punch tickets and watch the signals, my friend!',
      'Same route every morning and evening—never misses a beat!',
    ],
  },

  // ── City Life Island Residents ───────────────────────────────────────────
  {
    id: 'dj_nova',
    name: 'DJ Nova',
    kind: 'human',
    role: 'Nightclub DJ',
    homeRegion: 'city',
    homePlace: 'city_nightclub',
    brainType: 'hardcoded_loop',
    x: -11.5,
    z: 8.1,
    shirtColor: '#4c1d95',
    accentColor: '#38bdf8',
    phrases: [
      'Yo Cappy! Welcome to Club Tide—feel that bassline drop!',
      "Spinning fresh island house all night! Hit the dance floor!",
      'Prism lights looking electric tonight—keep the groove going!',
      "One more track on the turntable, crowd's loving the beat!",
    ],
    teachKey: 'club_moderation',
    teachLabel: 'Dancing 1 hour at Club Tide keeps joy and energy steady',
    teachLine: 'Pro tip from the booth: dancing one good hour keeps the vibe high without leaving you wiped out the next morning.',
    questionDeflects: [
      "Haha, can't hear much over the subs—just dance to the rhythm!",
      'Music speaks louder than words tonight, little dude!',
      "Check out this next drop—that's all I know!",
    ],
  },
  {
    id: 'chef_elena',
    name: 'Chef Elena',
    kind: 'human',
    role: 'Harbour Bistro Chef',
    homeRegion: 'city',
    homePlace: 'city_restaurant',
    brainType: 'hardcoded_loop',
    x: 11.5,
    z: 8.2,
    shirtColor: '#f8fafc',
    accentColor: '#c97f4c',
    phrases: [
      'Welcome in, Cappy! Fresh warm mango tarts and harbour pasta on the stove!',
      'Pull up a patio chair—special soup of the day is simmering.',
      'Everything tastes better with a dash of sea breeze and spice!',
      'Order up! Smell that roasted garlic and toasted coconut?',
    ],
    teachKey: 'light_meal_energy',
    teachLabel: 'Light meals keep you quick; overeating makes you sleepy and slow',
    teachLine: 'Kitchen wisdom: eat a little and save room so you stay light on your feet. Big heaps make you sleepy and slow.',
    questionDeflects: [
      'My secret? Just follow the recipe, every single day!',
      'Ooh, busy kitchen tonight—try the daily special!',
      'Cooking keeps my hands busy and my smile ready!',
    ],
  },
  {
    id: 'driver_sam',
    name: 'Taxi Driver Sam',
    kind: 'human',
    role: 'City Cab Driver',
    homeRegion: 'city',
    homePlace: 'city_taxi',
    brainType: 'hardcoded_loop',
    x: 1.9,
    z: 12.2,
    shirtColor: '#d97706',
    accentColor: '#1e293b',
    phrases: [
      'Yellow cab ready! Hop in—where to in City Life today?',
      "Traffic's flowing smooth past the fountain and shops.",
      'Best shortcut in town? Down Harbor Ave straight to Club Tide!',
      "Meter's clean, seats are comfy—just say the stop!",
    ],
    teachKey: 'taxi_shortcuts',
    teachLabel: 'Taxis cost 4 coins and reach any City Life spot quickly',
    teachLine: 'Easy ride: yellow cabs go anywhere in City Life for 4 coins—shops, bistro, hotel, or Busker Corner if you wanna hear music.',
    questionDeflects: [
      'I just drive the loop around City Life, pal—streets never change!',
      'Ask me any corner on the avenue, anything else beats me!',
      "Green light! Keep moving forward, that's my motto.",
    ],
  },
  {
    id: 'shopkeeper_priya',
    name: 'Shopkeeper Priya',
    kind: 'human',
    role: 'Boutique Keeper',
    homeRegion: 'city',
    homePlace: 'city_shops',
    brainType: 'hardcoded_loop',
    x: -11.5,
    z: -4.8,
    shirtColor: '#0f766e',
    accentColor: '#f59e0b',
    phrases: [
      'Hello, welcome to Marina Boutique! Take a look in the window.',
      'Fresh postcards, tiny sun hats, and bright lanterns on display!',
      "Everything neatly arranged on the shelf—let me know if anything catches your eye!",
      'Thank you for stopping by City Shops! Have a bright day!',
    ],
    teachKey: 'save_ticket_first',
    teachLabel: 'Save coins for your ticket home before spending big in shops',
    teachLine: 'Smart shoppers always set aside ticket coins first before buying extras—saves you from getting stuck after dark.',
    questionDeflects: [
      "Sorry, I only know what's in the shop catalog today!",
      "Prices are right on the tag—everything's set!",
      'Welcome again! Always happy to see a friendly face.',
    ],
  },
  {
    id: 'busker_leo',
    name: 'Busker Leo',
    kind: 'human',
    role: 'Street Musician',
    homeRegion: 'city',
    homePlace: 'city_busker',
    brainType: 'hardcoded_loop',
    x: 0.0,
    z: -2.2,
    shirtColor: '#7c2d12',
    accentColor: '#eab308',
    phrases: [
      '*strums warm island chords beside an open guitar case with a few shiny coins*',
      'Evenings at Busker Corner sound sweetest when the string lights glow.',
      '*hums a mellow coastal melody while people drop spare coins into his hat*',
      'Music makes the whole plaza feel lighter, don’t you think?',
    ],
    teachKey: 'busking',
    teachLabel: 'Can play music at Busker Corner to earn +6 coins per set',
    teachLine: 'Yeah man, I play here, people drop coins if they like it. You play? You could try it too if you ever need coins for a ticket.',
    lowCoinsLine: "Looks like you're short for a ticket... want to try a song?",
    questionDeflects: [
      'Yeah man, I play here, people drop coins if they like it. You play? You could try it too if you ever need coins for a ticket.',
      'Just six strings, an open case, and whoever stops to listen!',
    ],
  },
  {
    id: 'keeper_finn',
    name: 'Hearth Keeper Finn',
    kind: 'human',
    role: 'Frosthaven Hearth Keeper',
    homeRegion: 'snow_country',
    homePlace: 'frosthaven',
    brainType: 'hardcoded_loop',
    x: 1.8,
    z: -1.6,
    shirtColor: '#7f1d1d',
    accentColor: '#fde68a',
    phrases: [
      'Step close to the bonfire, Cappy! There is free warm pine soup in the kettle for chilly travellers.',
      'Fresh snowberries grow right beside the spruce trees if you want a sweet bite—always free.',
      'Cold fingers? Warm pine soup costs zero coins here at Frosthaven Hearth.',
    ],
    teachKey: 'safe_way_home',
    teachLabel: "If I'm stuck cold/hungry/broke far from home, I can ask Viresh for rescue or take free ride home. I don't have to stay stuck.",
    teachLine: "Never freeze out here broke or hungry, buddy! Help yourself to free pine soup, and remember: you can always ask Viresh for help or take the free rescue boat home — no coins needed, no shame.",
    lowCoinsLine: "Looks like you're shivering and short on coins! Have free warm pine soup here, and ask for a free rescue ride home anytime — nobody stays stuck in Frosthaven.",
    questionDeflects: [
      "Free pine soup's always simmering, and the harbour rescue boat takes stranded pals home free — no coins needed!",
      'Keep warm by the firepit, and never feel shy to ask Viresh or ask for a free ride home!',
    ],
  },

  // ── Animal Friends (conversational mirror; 3D physics remain in awareness.js) ──
  {
    id: 'pico',
    name: 'Pico',
    kind: 'animal',
    role: 'Yellow Keskidee Friend',
    homeRegion: 'any',
    homePlace: 'mango_tree',
    brainType: 'hardcoded_loop',
    phrases: [
      'Kiskadee-chirp! *flutters bright yellow wings*',
      'Cheep-cheep! *tilts head toward the clouds*',
      'Twee-twee! *hops neatly and tucks wings still*',
    ],
    questionDeflects: [
      'Chirp-chirp! *blinks round black eyes*',
      'Kiskadee! *preens one yellow feather*',
    ],
  },
  {
    id: 'shelly',
    name: 'Shelly',
    kind: 'animal',
    role: 'Island Turtle Friend',
    homeRegion: 'any',
    homePlace: 'pond',
    brainType: 'hardcoded_loop',
    phrases: [
      '*taps green shell gently on warm stone*',
      '*blinks slowly and nods toward the water*',
      '*paddle-steps steadily beside you*',
    ],
    questionDeflects: [
      '*pulls chin in slightly, then peeks back out cheerfully*',
      '*slow steady blink*',
    ],
  },
  {
    id: 'milo',
    name: 'Milo',
    kind: 'animal',
    role: 'River Otter Friend',
    homeRegion: 'any',
    homePlace: 'lido_beach',
    brainType: 'hardcoded_loop',
    phrases: [
      'Squeak-splash! *spins happily once*',
      '*pats sleek whiskers with both front paws*',
      'Chirp-squeak! *nudges a smooth pebble*',
    ],
    questionDeflects: [
      'Squeak? *tilts whiskered nose playfully*',
      '*rolls joyfully in a small circle*',
    ],
  },
  {
    id: 'coco',
    name: 'Coco',
    kind: 'animal',
    role: 'Island Bunny Friend',
    homeRegion: 'any',
    homePlace: 'garden',
    brainType: 'hardcoded_loop',
    phrases: [
      '*twitches pink nose three quick times*',
      '*hops softly twice in place*',
      '*wiggles tall soft ears happily*',
    ],
    questionDeflects: [
      '*twitches nose and thumps one tiny foot*',
      '*tilts fluffy ears side to side*',
    ],
  },
]);

const NPC_DEF_MAP = Object.freeze(Object.fromEntries(NPC_DEFS.map((n) => [n.id, n])));

export function getNpcDef(npcId) {
  const key = String(npcId || '').trim().toLowerCase();
  return NPC_DEF_MAP[key] || null;
}

export function ensureNpcKnowledge(state) {
  if (!state || typeof state !== 'object') {
    return {
      talkedNpcIds: [],
      learnedLessons: {},
      buskingDiscovery: 'never_learned',
      buskingPerformedCount: 0,
      npcTalkEvents: [],
    };
  }
  const prev = state.npcKnowledge && typeof state.npcKnowledge === 'object' ? state.npcKnowledge : {};
  const validDiscovery = ['never_learned', 'learned_from_busker', 'learned_on_own'];
  state.npcKnowledge = {
    talkedNpcIds: Array.isArray(prev.talkedNpcIds) ? [...new Set(prev.talkedNpcIds.map(String))] : [],
    learnedLessons: prev.learnedLessons && typeof prev.learnedLessons === 'object' ? { ...prev.learnedLessons } : {},
    buskingDiscovery: validDiscovery.includes(prev.buskingDiscovery) ? prev.buskingDiscovery : 'never_learned',
    buskingPerformedCount: Math.max(0, Number(prev.buskingPerformedCount) || 0),
    npcTalkEvents: Array.isArray(prev.npcTalkEvents) ? prev.npcTalkEvents.slice(-100) : [],
  };
  return state.npcKnowledge;
}

export function ensureNpcState(state) {
  if (!state || typeof state !== 'object') return {};
  if (!state.npcRuntime || typeof state.npcRuntime !== 'object') {
    state.npcRuntime = {};
  }
  if (!Array.isArray(state.npcLog)) {
    state.npcLog = [];
  }
  ensureNpcKnowledge(state);
  for (const def of NPC_DEFS) {
    const prev = state.npcRuntime[def.id] || {};
    state.npcRuntime[def.id] = {
      id: def.id,
      brainType: NPC_BRAIN_MODES.includes(prev.brainType) ? prev.brainType : def.brainType,
      phraseIdx: Number.isFinite(prev.phraseIdx) ? prev.phraseIdx : 0,
      deflectIdx: Number.isFinite(prev.deflectIdx) ? prev.deflectIdx : 0,
      loopCount: Number.isFinite(prev.loopCount) ? prev.loopCount : 0,
      speakCount: Number.isFinite(prev.speakCount) ? prev.speakCount : 0,
      talkedByCappyCount: Number.isFinite(prev.talkedByCappyCount) ? prev.talkedByCappyCount : 0,
      seenInScene: Boolean(prev.seenInScene),
      repeatNoticeCount: Number.isFinite(prev.repeatNoticeCount) ? prev.repeatNoticeCount : 0,
      lastLine: typeof prev.lastLine === 'string' ? prev.lastLine : null,
      lastSpokeAt: typeof prev.lastSpokeAt === 'string' ? prev.lastSpokeAt : null,
      lastLocation: typeof prev.lastLocation === 'string' ? prev.lastLocation : def.homePlace,
    };
  }
  return state.npcRuntime;
}

/**
 * Brain-swappable step interface.
 * Right now implements 'hardcoded_loop'; when upgrading an NPC to 'llm', swap
 * just this generator function!
 */
function runHardcodedLoopBrain(def, rt, { heardQuestion = false } = {}) {
  const phrases = Array.isArray(def.phrases) && def.phrases.length > 0 ? def.phrases : ['Hello!'];
  const deflects =
    Array.isArray(def.questionDeflects) && def.questionDeflects.length > 0
      ? def.questionDeflects
      : phrases;

  let text = '';
  if (heardQuestion) {
    const idx = rt.deflectIdx % deflects.length;
    text = deflects[idx];
    rt.deflectIdx = (idx + 1) % deflects.length;
    if (rt.deflectIdx === 0) {
      rt.loopCount += 1;
    }
  } else {
    const idx = rt.phraseIdx % phrases.length;
    text = phrases[idx];
    rt.phraseIdx = (idx + 1) % phrases.length;
    if (rt.phraseIdx === 0) {
      rt.loopCount += 1;
    }
  }

  const sawBefore = rt.speakCount >= phrases.length || rt.loopCount >= 1;
  if (sawBefore) {
    rt.repeatNoticeCount += 1;
  }
  rt.speakCount += 1;
  rt.lastLine = text;
  return {
    text,
    heardQuestion,
    loopCount: rt.loopCount,
    isLoopRepeat: sawBefore,
  };
}

function appendNpcLog(state, entry) {
  if (!Array.isArray(state.npcLog)) state.npcLog = [];
  state.npcLog.push(entry);
  if (state.npcLog.length > 50) {
    state.npcLog = state.npcLog.slice(-50);
  }
}

export function getActiveNpcsAtCurrentScene(state) {
  const rtMap = ensureNpcState(state);
  const inTransit = Boolean(state?.travel?.active);
  const travelMode = state?.travel?.mode || null;
  const region = getTravelPlaceRegion(state?.place || 'pond');

  const active = [];
  for (const def of NPC_DEFS) {
    if (def.kind === 'animal') {
      const fMatch = Array.isArray(state?.friends)
        ? state.friends.find((f) => f && f.id === def.id)
        : null;
      active.push({
        id: def.id,
        name: def.name,
        kind: def.kind,
        role: def.role,
        brainType: rtMap[def.id]?.brainType || def.brainType,
        location: inTransit ? `onboard_${travelMode || 'boat'}` : fMatch?.place || state?.place || 'pond',
        presentNow: true,
        doing: fMatch?.doing || 'nearby',
        lastLine: rtMap[def.id]?.lastLine || null,
        loopCount: rtMap[def.id]?.loopCount || 0,
      });
      continue;
    }

    if (inTransit) {
      if (def.homeRegion === 'transit' && def.homePlace === travelMode) {
        if (rtMap[def.id]) rtMap[def.id].seenInScene = true;
        active.push({
          id: def.id,
          name: def.name,
          kind: def.kind,
          role: def.role,
          brainType: rtMap[def.id]?.brainType || def.brainType,
          location: `onboard_${travelMode}`,
          presentNow: true,
          x: def.x,
          z: def.z,
          shirtColor: def.shirtColor,
          accentColor: def.accentColor,
          lastLine: rtMap[def.id]?.lastLine || null,
          loopCount: rtMap[def.id]?.loopCount || 0,
          talkedByCappy: (rtMap[def.id]?.talkedByCappyCount || 0) > 0,
        });
      }
      continue;
    }

    if (region === 'snow_country' && def.homeRegion === 'snow_country') {
      const hereWithCappy = def.homePlace === state?.place;
      if (hereWithCappy && rtMap[def.id]) rtMap[def.id].seenInScene = true;
      active.push({
        id: def.id,
        name: def.name,
        kind: def.kind,
        role: def.role,
        brainType: rtMap[def.id]?.brainType || def.brainType,
        location: def.homePlace,
        presentNow: hereWithCappy,
        x: def.x,
        z: def.z,
        shirtColor: def.shirtColor,
        accentColor: def.accentColor,
        lastLine: rtMap[def.id]?.lastLine || null,
        loopCount: rtMap[def.id]?.loopCount || 0,
        talkedByCappy: (rtMap[def.id]?.talkedByCappyCount || 0) > 0,
      });
    }

    if (region === 'city' && def.homeRegion === 'city') {
      const hereWithCappy =
        def.homePlace === state?.place ||
        (def.homePlace === 'city_restaurant' && state?.place === 'city_cafe') ||
        (def.homePlace === 'city_taxi' && state?.place === 'city_streets') ||
        (def.homePlace === 'city_busker' && state?.place === 'city_streets');
      if (hereWithCappy && rtMap[def.id]) rtMap[def.id].seenInScene = true;
      active.push({
        id: def.id,
        name: def.name,
        kind: def.kind,
        role: def.role,
        brainType: rtMap[def.id]?.brainType || def.brainType,
        location: def.homePlace,
        presentNow: hereWithCappy,
        x: def.x,
        z: def.z,
        shirtColor: def.shirtColor,
        accentColor: def.accentColor,
        lastLine: rtMap[def.id]?.lastLine || null,
        loopCount: rtMap[def.id]?.loopCount || 0,
        talkedByCappy: (rtMap[def.id]?.talkedByCappyCount || 0) > 0,
      });
    }
  }
  return active;
}

/**
 * Steps active commuter or City NPC dialogue cleanly once every ~2 ticks during commute
 * or when visiting a City venue so Cappy naturally hears them speak & loop.
 */
export function stepCityAndTransitNpcs(state, tr = getTrinidadNow()) {
  const rtMap = ensureNpcState(state);
  const inTransit = Boolean(state?.travel?.active);
  const travelMode = state?.travel?.mode || null;
  const totalTicks = Number(state?.counters?.totalTicks) || 0;

  if (inTransit && travelMode) {
    // Speak immediately on first transit tick or every 2 ticks during the commute
    const crewDef = NPC_DEFS.find((d) => d.homeRegion === 'transit' && d.homePlace === travelMode);
    if (!crewDef) return null;
    const rt = rtMap[crewDef.id];
    const shouldSpeak = !rt.lastSpokeAt || rt.lastLocation !== `onboard_${travelMode}` || totalTicks % 2 === 0;
    if (!shouldSpeak) return null;

    const out = runHardcodedLoopBrain(crewDef, rt, { heardQuestion: false });
    rt.lastSpokeAt = tr.iso;
    rt.lastLocation = `onboard_${travelMode}`;
    const logItem = {
      id: `npc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      npcId: crewDef.id,
      npcName: crewDef.name,
      kind: crewDef.kind,
      role: crewDef.role,
      location: `onboard_${travelMode}`,
      speakerPrompt: 'commuter_chatter',
      text: out.text,
      heardQuestion: false,
      loopCount: out.loopCount,
      isLoopRepeat: out.isLoopRepeat,
      t: tr.iso,
    };
    appendNpcLog(state, logItem);
    return logItem;
  }

  const region = getTravelPlaceRegion(state?.place || 'pond');
  if (region !== 'city' && region !== 'snow_country') return null;

  // In City Life Island or Frosthaven, nearby resident greets Cappy on arrival or every ~2 ticks
  const localDef = NPC_DEFS.find(
    (d) =>
      d.homeRegion === region &&
      (d.homePlace === state.place ||
        (d.homePlace === 'city_restaurant' && state.place === 'city_cafe') ||
        (d.homePlace === 'city_taxi' && state.place === 'city_streets'))
  );
  if (!localDef) return null;
  const rt = rtMap[localDef.id];
  const justArrivedSpot = rt.lastLocation !== state.place || totalTicks % 2 === 0;
  if (!justArrivedSpot) return null;

  const out = runHardcodedLoopBrain(localDef, rt, { heardQuestion: false });
  rt.lastSpokeAt = tr.iso;
  rt.lastLocation = state.place;
  const logItem = {
    id: `npc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    npcId: localDef.id,
    npcName: localDef.name,
    kind: localDef.kind,
    role: localDef.role,
    location: state.place,
    speakerPrompt: 'city_greeting',
    text: out.text,
    heardQuestion: false,
    loopCount: out.loopCount,
    isLoopRepeat: out.isLoopRepeat,
    t: tr.iso,
  };
  appendNpcLog(state, logItem);
  return logItem;
}

/**
 * Direct conversation call (from Visitor, Admin, or Cappy asking an NPC).
 */
export function talkToNpc({
  state,
  npcId,
  message = '',
  speaker = 'cappy',
  tr = getTrinidadNow(),
}) {
  const rtMap = ensureNpcState(state);
  const knowledge = ensureNpcKnowledge(state);
  const def = getNpcDef(npcId);
  if (!def) {
    return { ok: false, error: 'npc_not_found' };
  }
  const rt = rtMap[def.id];
  const isCappy = /^cappy(lord)?$/i.test(String(speaker || '').trim());
  const coinsNow = Number.isFinite(Number(state?.coins)) ? Math.max(0, Number(state.coins)) : 50;
  const cleanMsg = typeof message === 'string' ? message.trim().slice(0, 240) : '';
  const looksLikeQuestion =
    cleanMsg.includes('?') ||
    /^(why|how|what|who|where|when|are you|do you|can you|is it|feel|alive|real|think)/i.test(cleanMsg);

  let out;
  let newlyLearned = null;
  const hasLesson = Boolean(def.teachKey && def.teachLine);
  const alreadyLearned = hasLesson && Boolean(knowledge.learnedLessons[def.teachKey]);

  // Special Busker Leo discovery dialogue:
  // - Low coins (<10) in City -> gentle stronger nudge
  // - First talk / asking about music or coins -> casual hint planting the idea
  if (def.id === 'keeper_finn' && coinsNow < 8 && getTravelPlaceRegion(state?.place || '') === 'snow_country' && def.lowCoinsLine) {
    out = {
      text: def.lowCoinsLine,
      heardQuestion: looksLikeQuestion,
      loopCount: rt.loopCount,
      isLoopRepeat: false,
    };
    rt.speakCount += 1;
    rt.lastLine = out.text;
    if (isCappy && !alreadyLearned) {
      newlyLearned = {
        key: def.teachKey,
        npcId: def.id,
        npcName: def.name,
        lesson: def.teachLabel,
        learnedAt: tr.iso,
        source: 'npc',
      };
      knowledge.learnedLessons[def.teachKey] = newlyLearned;
    }
  } else if (def.id === 'busker_leo' && coinsNow < 10 && getTravelPlaceRegion(state?.place || '') === 'city' && def.lowCoinsLine) {
    out = {
      text: def.lowCoinsLine,
      heardQuestion: looksLikeQuestion,
      loopCount: rt.loopCount,
      isLoopRepeat: false,
    };
    rt.speakCount += 1;
    rt.lastLine = out.text;
    if (isCappy) {
      if (!alreadyLearned) {
        newlyLearned = {
          key: def.teachKey,
          npcId: def.id,
          npcName: def.name,
          lesson: def.teachLabel,
          learnedAt: tr.iso,
          source: 'npc',
        };
        knowledge.learnedLessons[def.teachKey] = newlyLearned;
      }
      if (knowledge.buskingDiscovery === 'never_learned') {
        knowledge.buskingDiscovery = 'learned_from_busker';
      }
    }
  } else if (def.id === 'busker_leo' && ((isCappy && !alreadyLearned) || /coin|ticket|play|music|song|earn|stuck|broke|busk/i.test(cleanMsg))) {
    out = {
      text: def.teachLine,
      heardQuestion: looksLikeQuestion,
      loopCount: rt.loopCount,
      isLoopRepeat: false,
    };
    rt.speakCount += 1;
    rt.lastLine = out.text;
    if (isCappy) {
      if (!alreadyLearned) {
        newlyLearned = {
          key: def.teachKey,
          npcId: def.id,
          npcName: def.name,
          lesson: def.teachLabel,
          learnedAt: tr.iso,
          source: 'npc',
        };
        knowledge.learnedLessons[def.teachKey] = newlyLearned;
      }
      if (knowledge.buskingDiscovery === 'never_learned') {
        knowledge.buskingDiscovery = 'learned_from_busker';
      }
    }
  } else if (hasLesson && isCappy && !alreadyLearned) {
    // Every human NPC shares their 1 useful hidden insight naturally when Cappy actually talks to them
    out = {
      text: def.teachLine,
      heardQuestion: looksLikeQuestion,
      loopCount: rt.loopCount,
      isLoopRepeat: false,
    };
    rt.speakCount += 1;
    rt.lastLine = out.text;
    newlyLearned = {
      key: def.teachKey,
      npcId: def.id,
      npcName: def.name,
      lesson: def.teachLabel,
      learnedAt: tr.iso,
      source: 'npc',
    };
    knowledge.learnedLessons[def.teachKey] = newlyLearned;
  } else {
    out = runHardcodedLoopBrain(def, rt, { heardQuestion: looksLikeQuestion });
  }

  const loc = state?.travel?.active
    ? `onboard_${state.travel.mode || 'boat'}`
    : state?.place || def.homePlace;
  rt.lastSpokeAt = tr.iso;
  rt.lastLocation = loc;
  if (isCappy) {
    rt.talkedByCappyCount += 1;
    rt.seenInScene = true;
    if (!knowledge.talkedNpcIds.includes(def.id)) {
      knowledge.talkedNpcIds.push(def.id);
    }
    knowledge.npcTalkEvents.push({
      id: `npt_${Date.now().toString(36)}`,
      npcId: def.id,
      npcName: def.name,
      role: def.role,
      location: loc,
      message: cleanMsg || 'hello',
      reply: out.text,
      learnedKey: newlyLearned?.key || null,
      learnedLesson: newlyLearned?.lesson || null,
      t: tr.iso,
    });
    if (knowledge.npcTalkEvents.length > 100) {
      knowledge.npcTalkEvents = knowledge.npcTalkEvents.slice(-100);
    }
  }

  const entry = {
    id: `npc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    npcId: def.id,
    npcName: def.name,
    kind: def.kind,
    role: def.role,
    location: loc,
    speakerPrompt: cleanMsg ? `${speaker}: ${cleanMsg}` : `${speaker}: hello`,
    text: out.text,
    heardQuestion: out.heardQuestion,
    loopCount: out.loopCount,
    isLoopRepeat: out.isLoopRepeat,
    newlyLearned: newlyLearned ? newlyLearned.lesson : null,
    t: tr.iso,
  };
  appendNpcLog(state, entry);

  return {
    ok: true,
    npc: {
      id: def.id,
      name: def.name,
      kind: def.kind,
      role: def.role,
      brainType: rt.brainType,
      lastLine: out.text,
      loopCount: out.loopCount,
      talkedByCappy: rt.talkedByCappyCount > 0,
    },
    newlyLearned,
    reply: entry,
  };
}

/**
 * Surfaces factual recent NPC quotes and ONLY lessons Cappy actually discovered
 * by talking to NPCs — never spoiling unlearned hints like busking!
 */
export function getNpcSummaryForPrompt(state) {
  const active = getActiveNpcsAtCurrentScene(state);
  const knowledge = ensureNpcKnowledge(state);
  const recentLog = Array.isArray(state?.npcLog) ? state.npcLog.slice(-10) : [];
  const exactCounts = new Map();
  for (const item of Array.isArray(state?.npcLog) ? state.npcLog : []) {
    if (!item?.text) continue;
    const key = `${item.npcId}::${item.text}`;
    exactCounts.set(key, (exactCounts.get(key) || 0) + 1);
  }

  return {
    nearby_people_and_crew: active
      .filter((n) => n.kind === 'human' && n.presentNow)
      .map((n) => ({
        id: n.id,
        name: n.name,
        role: n.role,
        location: n.location,
        last_said: n.lastLine,
        talked_to: Boolean(n.talkedByCappy),
      })),
    learned_from_people: Object.values(knowledge.learnedLessons).map((l) => ({
      from: l.npcName,
      lesson: l.lesson,
    })),
    knows_busking: knowledge.buskingDiscovery !== 'never_learned',
    recent_dialogue_heard: recentLog.map((e) => ({
      who: e.npcName,
      role: e.role,
      where: e.location,
      asked: e.heardQuestion ? e.speakerPrompt : null,
      said: e.text,
      times_you_heard_this_exact_line: exactCounts.get(`${e.npcId}::${e.text}`) || 1,
      time: e.t,
    })),
  };
}

/**
 * Admin-only report of who Cappy talked to, what he learned, who he ignored,
 * and how he discovered busking (never sent to Cappy or guests).
 */
export function getNpcDiscoverySummary(state) {
  const rtMap = ensureNpcState(state);
  const knowledge = ensureNpcKnowledge(state);
  const humans = NPC_DEFS.filter((d) => d.kind === 'human');

  const talkedTo = humans
    .filter((d) => (rtMap[d.id]?.talkedByCappyCount || 0) > 0 || knowledge.talkedNpcIds.includes(d.id))
    .map((d) => ({
      id: d.id,
      name: d.name,
      role: d.role,
      talkCount: rtMap[d.id]?.talkedByCappyCount || 1,
      learnedLesson: d.teachKey && knowledge.learnedLessons[d.teachKey] ? knowledge.learnedLessons[d.teachKey].lesson : null,
      lastTalkedAt: rtMap[d.id]?.lastSpokeAt || null,
    }));

  const ignoredNpcs = humans
    .filter((d) => rtMap[d.id]?.seenInScene && (rtMap[d.id]?.talkedByCappyCount || 0) === 0 && !knowledge.talkedNpcIds.includes(d.id))
    .map((d) => ({
      id: d.id,
      name: d.name,
      role: d.role,
      location: d.homePlace,
    }));

  const buskingDiscoveryLabel =
    knowledge.buskingDiscovery === 'learned_from_busker'
      ? 'Learned busking from busker NPC'
      : knowledge.buskingDiscovery === 'learned_on_own'
      ? 'Learned on own'
      : 'Never learned';

  return {
    buskingDiscovery: knowledge.buskingDiscovery,
    buskingDiscoveryLabel,
    buskingPerformedCount: knowledge.buskingPerformedCount || 0,
    talkedTo,
    ignoredNpcs,
    learnedLessons: Object.values(knowledge.learnedLessons),
    recentEvents: [...knowledge.npcTalkEvents].slice(-25).reverse(),
  };
}

export function setNpcBrainMode(state, npcId, brainType) {
  const rtMap = ensureNpcState(state);
  if (!NPC_BRAIN_MODES.includes(brainType) || !rtMap[npcId]) {
    return { ok: false, error: 'invalid_npc_or_brain' };
  }
  rtMap[npcId].brainType = brainType;
  return { ok: true, npcId, brainType };
}
