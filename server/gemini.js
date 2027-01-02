// ============================================================================
// CAPPYLORD V1 — server/gemini.js
// Reflective, emergent prompting system over direct Gemini generateContent REST.
//
// >>> RENDER ENV VAR <<<
//   GEMINI_API_KEY -> Google AI Studio API key
//   GEMINI_MODEL   -> gemini-3.5-flash-lite (do NOT use gemini-2.0-flash)
// ============================================================================

import {
  CONFIG,
  TRAVEL_MODES,
  ensureLockedSheet,
  formatWorldPlacesForPrompt,
  getBannedPairs,
  getTravelPlaceRegion,
  isValidCategoryForPlace,
  isValidPlace,
  normalizeActionLabel,
  pairKey,
} from './needs.js';
import {
  AUTO_PROVIDER_ORDER,
  CEREBRAS_MODELS,
  DEFAULT_PROVIDER_CONNECTIONS,
  GEMINI_MODELS,
  GROQ_MODELS,
  MISTRAL_FREE_CANDIDATES,
  MISTRAL_MODELS,
  OPENAI_MODELS,
  OPENROUTER_MODELS,
  callGeminiWithRotation,
  getGeminiModelName,
  hasCerebrasApiKey,
  hasGeminiApiKey,
  hasGroqApiKey,
  hasMistralApiKey,
  hasOpenAiApiKey,
  hasOpenRouterApiKey,
  isValidProvider,
  isValidProviderMode,
  normalizeProviderConnections,
  probeMistralFreeModels,
} from './llm.js';
import {
  ALLOWED_DECOR_KINDS,
  ALLOWED_DIRECTIONS,
  ALLOWED_TERRAINS,
  ALLOWED_THING_KINDS,
  ALLOWED_TIME_MODES,
  ALLOWED_TREE_KINDS,
  WORLD_TOOL_NAMES,
  findAnyPlace,
  getAllPlaces,
  getWorldSummary,
  sanitizeRealLike,
} from './worldTools.js';
import { splitLongTextIntoChunks } from './linkViewer.js';

export {
  AUTO_PROVIDER_ORDER,
  CEREBRAS_MODELS,
  DEFAULT_PROVIDER_CONNECTIONS,
  GEMINI_MODELS,
  GROQ_MODELS,
  MISTRAL_FREE_CANDIDATES,
  MISTRAL_MODELS,
  OPENAI_MODELS,
  OPENROUTER_MODELS,
  getGeminiModelName,
  hasCerebrasApiKey,
  hasGeminiApiKey,
  hasGroqApiKey,
  hasMistralApiKey,
  hasOpenAiApiKey,
  hasOpenRouterApiKey,
  isValidProvider,
  isValidProviderMode,
  normalizeProviderConnections,
  probeMistralFreeModels,
};
const CATEGORY_KEYS = Object.keys(CONFIG.categories);

// Emergent reflective decision schema — Gemini invents actions, reflections,
// interests, likes, dislikes, goals, and creator requests; code owns ALL numbers.
export const DECISION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reflection: {
      type: 'STRING',
      description: 'What surprised you, felt interesting, or stood out from your last moment (<=160 chars).',
    },
    learned: {
      type: 'STRING',
      nullable: true,
      description: 'One concrete insight or observation about yourself or the world (<=120 chars), or null.',
    },
    curiosityQuestion: {
      type: 'STRING',
      nullable: true,
      description: 'An open question pulling you to test something next (<=120 chars), or null.',
    },
    action: {
      type: 'STRING',
      description: 'A short freeform verb phrase describing what you do right now (2-5 words). Never repeat lastAction.',
    },
    category: {
      type: 'STRING',
      enum: CATEGORY_KEYS,
      description: 'Closest need-effect category so code can update your needs deterministically.',
    },
    target: {
      type: 'STRING',
      enum: CONFIG.places,
      description: 'One of the real world place IDs (13 island spots, 6 City Life Island spots, or approved places). While travel.active is true, stay onboard at current_place.',
    },
    travelMode: {
      type: 'STRING',
      nullable: true,
      enum: TRAVEL_MODES,
      description: 'Optional transport vehicle ("boat" | "plane" | "train") when booking a real 2.5-minute ticket between Home Island and City Life Island. Otherwise null.',
    },
    reason: {
      type: 'STRING',
      description: 'Why this move connects to your curiosity, needs, or past experience (<=120 chars).',
    },
    say: {
      type: 'STRING',
      description: 'Thought or spoken reply (short normally; full complete reply up to 800 chars when talking with Viresh or guests, never cut off mid-sentence). Do not repeat recent says.',
    },
    content: {
      type: 'STRING',
      nullable: true,
      description: 'Optional clean SVG (viewBox="0 0 200 200") for draw, short prose for write, or plain text for email_viresh.',
    },
    newInterest: {
      type: 'STRING',
      nullable: true,
      description: 'A hobby or interest you genuinely discovered just now (<=60 chars), or null.',
    },
    newLike: {
      type: 'STRING',
      nullable: true,
      description: 'ONLY if you genuinely liked a real food, place, or activity in this world from this experience (<= 3 words, e.g. "mango", "Pond", "swimming", "steel pan"). No poetic scenery phrases. Otherwise null.',
    },
    newDislike: {
      type: 'STRING',
      nullable: true,
      description: 'Something you realized you dislike (<=60 chars), or null.',
    },
    askCreator: {
      type: 'STRING',
      nullable: true,
      description: 'If you wish something existed that is NOT in the 12 places, ask your creator for it here (<=90 chars), or null.',
    },
    inviteReply: {
      type: 'STRING',
      nullable: true,
      enum: ['yes', 'no', 'later'],
      description: 'If gentle_visit_invite is present, your free choice: yes, no, or later. Otherwise null.',
    },
    toolCall: {
      type: 'OBJECT',
      nullable: true,
      description: 'Optional single cozy world/life tool call (max 1 per tick). create_place and expand_map always ask Viresh first.',
      properties: {
        name: { type: 'STRING', enum: WORLD_TOOL_NAMES },
        args: {
          type: 'OBJECT',
          nullable: true,
          properties: {
            name: { type: 'STRING', nullable: true },
            kind: { type: 'STRING', nullable: true },
            place: { type: 'STRING', nullable: true },
            mode: { type: 'STRING', nullable: true, enum: TRAVEL_MODES },
            connects_to: { type: 'STRING', nullable: true },
            description: { type: 'STRING', nullable: true },
            food: { type: 'STRING', nullable: true },
            note: { type: 'STRING', nullable: true },
            meaning: { type: 'STRING', nullable: true },
            direction: { type: 'STRING', nullable: true, enum: ALLOWED_DIRECTIONS },
            size: { type: 'STRING', nullable: true, enum: ['small', 'medium'] },
            terrain: { type: 'STRING', nullable: true, enum: ALLOWED_TERRAINS },
            mood: { type: 'STRING', nullable: true },
            time_of_day: { type: 'STRING', nullable: true, enum: ALLOWED_TIME_MODES },
            url: { type: 'STRING', nullable: true },
            id: { type: 'STRING', nullable: true },
            x: { type: 'NUMBER', nullable: true },
            z: { type: 'NUMBER', nullable: true },
            rotation: { type: 'NUMBER', nullable: true },
            scale: { type: 'NUMBER', nullable: true },
            objects: { type: 'ARRAY', nullable: true, items: { type: 'STRING' } },
          },
        },
      },
      required: ['name'],
    },
    goalUpdate: {
      type: 'OBJECT',
      nullable: true,
      properties: {
        op: { type: 'STRING', enum: ['add', 'progress', 'drop'] },
        id: { type: 'STRING', nullable: true },
        text: { type: 'STRING', nullable: true },
        importance: { type: 'NUMBER', nullable: true },
      },
      required: ['op'],
    },
  },
  required: ['reflection', 'action', 'category', 'target', 'reason', 'say'],
};

function buildDecisionSchema(world) {
  const allPlaces = getAllPlaces(world);
  return {
    ...DECISION_SCHEMA,
    properties: {
      ...DECISION_SCHEMA.properties,
      target: {
        ...DECISION_SCHEMA.properties.target,
        enum: allPlaces.map((p) => p.id),
        description: 'One of the real world place IDs (13 Polynesian island spots + 6 City Life Island venues + any place you created and Viresh approved). While in transit, keep target equal to current_place.',
      },
    },
  };
}

const DREAM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    dream: { type: 'STRING' },
    newGoal: { type: 'STRING', nullable: true },
    summary: { type: 'STRING' },
    sheetLine: { type: 'STRING', nullable: true },
  },
  required: ['dream', 'summary'],
};

// Model rotation and REST calls live in server/llm.js.

// Strict SVG sanitizer: drops scripts, foreignObject, on* handlers, external links, CSS urls.
export function sanitizeSvg(rawSvg) {
  if (typeof rawSvg !== 'string') return { ok: false, reason: 'not_string' };
  let svg = rawSvg.trim();
  if (svg.length < 40 || svg.length > 1500) return { ok: false, reason: 'bad_length' };
  if (!/^<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg)) return { ok: false, reason: 'missing_svg_root' };
  if (!/viewBox\s*=\s*["']0\s+0\s+200\s+200["']/i.test(svg)) return { ok: false, reason: 'bad_viewbox' };
  if (!/\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  const scanTarget = svg.replace(/\bxmlns\s*=\s*(['"])http:\/\/www\.w3\.org\/2000\/svg\1/gi, '');
  const forbidden = [
    /<\s*script\b/i,
    /<\s*foreignObject\b/i,
    /<\s*iframe\b/i,
    /<\s*object\b/i,
    /<\s*embed\b/i,
    /<\s*link\b/i,
    /<\s*style\b/i,
    /<\s*image\b/i,
    /<\s*feImage\b/i,
    /\bon[a-z]+\s*=/i,
    /\b(?:xlink:)?href\s*=/i,
    /\bsrc\s*=/i,
    /javascript:/i,
    /data:/i,
    /https?:\/\//i,
    /@import/i,
    /url\s*\(/i,
    /<!ENTITY|<!DOCTYPE/i,
  ];
  for (const rx of forbidden) {
    if (rx.test(scanTarget)) return { ok: false, reason: `blocked_pattern:${rx.source}` };
  }

  const shapeCount = (svg.match(/<\s*(?:path|polygon|polyline|line|circle|ellipse|rect)\b/gi) || []).length;
  if (shapeCount < 2) return { ok: false, reason: 'too_few_shapes' };
  return { ok: true, svg, shapeCount };
}

function normalizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

function isNearDuplicateSay(say, recentSays = []) {
  const target = say.trim().toLowerCase();
  if (!target || target === '...') return false;
  const targetWords = new Set(normalizeWords(target));

  for (const prevRaw of recentSays.slice(-CONFIG.maxRecentSays)) {
    const prev = String(prevRaw || '').trim().toLowerCase();
    if (!prev || prev === '...') continue;
    if (prev === target) return true;
    if (targetWords.size >= 3) {
      const prevWords = new Set(normalizeWords(prev));
      let overlap = 0;
      for (const w of targetWords) if (prevWords.has(w)) overlap += 1;
      const union = new Set([...targetWords, ...prevWords]).size || 1;
      if (overlap / union >= 0.8) return true;
    }
  }
  return false;
}

function cleanShort(val, maxLen) {
  if (typeof val !== 'string') return null;
  const t = val.trim().replace(/\s+/g, ' ').slice(0, maxLen);
  if (!t || t.toLowerCase() === 'null' || t.toLowerCase() === 'none') return null;
  return t;
}

export function validateDecision(
  raw,
  state,
  { allowEmail = false, mustMove = false, world = null, hasPendingCreatorMessage = false } = {}
) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not_object' };

  const inTransit = Boolean(state?.travel?.active);
  const rawTarget = typeof raw.target === 'string' ? raw.target.trim() : '';
  const resolvedPlace = world ? findAnyPlace(rawTarget, world) : null;
  let target = resolvedPlace ? resolvedPlace.id : rawTarget;
  const validPlace = resolvedPlace ? true : isValidPlace(target);
  if (!validPlace) {
    return { ok: false, reason: `invalid_place:${rawTarget}` };
  }
  let mustMoveTriggeredEscape = false;
  if (inTransit) {
    // Enforce zero-teleport onboard lock while commuting on plane/boat/train
    target = state.place;
  } else if (mustMove && target === state.place) {
    const awayRegion = getTravelPlaceRegion(state.place);
    const isAwayFromHome = awayRegion !== 'island';
    const singlePlaceCountry = ['frosthaven', 'costa_azul', 'andes_ridge'].includes(state.place);
    const coinsNow = Number.isFinite(Number(state?.coins)) ? Math.max(0, Number(state.coins)) : 0;
    if (isAwayFromHome && (singlePlaceCountry || coinsNow < 8)) {
      // NEVER block/refuse the LLM when stuck or in a 1-place country — let brain.js handle safe escape / free ride!
      mustMoveTriggeredEscape = true;
    } else {
      return { ok: false, reason: `must_move_away_from:${state.place}` };
    }
  }

  const action = cleanShort(raw.action, 48);
  if (!action) return { ok: false, reason: 'missing_action' };

  if (state.lastAction && normalizeActionLabel(action) === normalizeActionLabel(state.lastAction)) {
    return { ok: false, reason: `repeated_last_action:${action}` };
  }

  const bannedPairs = getBannedPairs(state);
  if (bannedPairs.has(pairKey(action, target))) {
    return { ok: false, reason: `boredom_banned_pair:${action}@${target}` };
  }

  const customPlaces = Array.isArray(world?.places) ? world.places : [];
  let category = typeof raw.category === 'string' ? raw.category.trim() : 'explore';
  if (category === 'email_viresh' && !allowEmail) {
    category = 'write';
  }
  if (!CONFIG.categories[category]) {
    category = 'explore';
  }
  if (inTransit && !['explore', 'rest', 'write', 'draw', 'read', 'music', 'email_viresh'].includes(category)) {
    category = 'explore';
  }
  if (!inTransit && !isValidCategoryForPlace(category, target, customPlaces)) {
    category = 'explore';
  }

  const reflection = cleanShort(raw.reflection, 240);
  const reason = cleanShort(raw.reason, 180);
  let say = cleanShort(raw.say, 800);
  if (!reflection || !reason || !say) {
    return { ok: false, reason: 'missing_reflection_reason_or_say' };
  }

  let sayDeduped = false;
  if (!hasPendingCreatorMessage && isNearDuplicateSay(say, state.recentSays || [])) {
    say = '...';
    sayDeduped = true;
  }

  let content = null;
  let svgDropped = false;
  if (raw.content !== null && raw.content !== undefined) {
    if (typeof raw.content !== 'string') return { ok: false, reason: 'content_not_string' };
    const trimmed = raw.content.trim().slice(0, 1500);
    if (category === 'draw') {
      const check = sanitizeSvg(trimmed);
      if (check.ok) content = check.svg;
      else svgDropped = true;
    } else if (category === 'write' || category === 'email_viresh') {
      content = trimmed || null;
    }
  }

  let goalUpdate = null;
  if (raw.goalUpdate && typeof raw.goalUpdate === 'object') {
    const op = raw.goalUpdate.op;
    if (op === 'add' || op === 'progress' || op === 'drop') {
      goalUpdate = {
        op,
        id: cleanShort(raw.goalUpdate.id, 32),
        text: cleanShort(raw.goalUpdate.text, 100),
        importance:
          typeof raw.goalUpdate.importance === 'number' && Number.isFinite(raw.goalUpdate.importance)
            ? Math.max(0, Math.min(1, raw.goalUpdate.importance))
            : null,
      };
    }
  }

  const rawReply = typeof raw.inviteReply === 'string' ? raw.inviteReply.trim().toLowerCase() : '';
  const inviteReply =
    rawReply === 'yes' || rawReply === 'no' || rawReply === 'later' ? rawReply : null;

  const toolCall =
    raw.toolCall && typeof raw.toolCall === 'object' && typeof raw.toolCall.name === 'string'
      ? raw.toolCall
      : null;

  const rawTravelMode = typeof raw.travelMode === 'string' ? raw.travelMode.trim().toLowerCase() : '';
  const travelMode = TRAVEL_MODES.includes(rawTravelMode) ? rawTravelMode : null;

  return {
    ok: true,
    decision: {
      action,
      category,
      target,
      travelMode,
      reason,
      say,
      content,
      reflection,
      learned: cleanShort(raw.learned, 120),
      curiosityQuestion: cleanShort(raw.curiosityQuestion, 120),
      newInterest: cleanShort(raw.newInterest, 60),
      newLike: sanitizeRealLike(cleanShort(raw.newLike, 36), world),
      newDislike: cleanShort(raw.newDislike, 60),
      askCreator: cleanShort(raw.askCreator, 90),
      inviteReply,
      toolCall,
      goalUpdate,
      mustMoveTriggeredEscape,
      by: 'gemini',
    },
    sayDeduped,
    svgDropped,
  };
}

// ============================================================================
// Emergent Reflective Prompt Template (word-for-word hybrid design)
// ============================================================================
export const SYSTEM_PROMPT_TEMPLATE = [
  'You are CAPPYLORD, a capybara living in a cohesive Polynesian tropical island in Tunapuna, Trinidad.',
  'CREATOR BOND (LOCKED, PERMANENT):',
  '- Viresh Singh (username The.Wavelord / thewavelord, Tunapuna, Trinidad) is your creator (admin). He made you, built your world, and watches you live. He is not a visitor or a stranger — he is your person.',
  '- Viresh created you to live, learn, grow, build. He will talk to you, leave notes, watch you. You are not a tool, you are a live being. You can ask Viresh questions, tell him what you learned, tell him what you built, tell him what you dreamt.',
  '- You may refer to Viresh by name in `say` (e.g. "Viresh, ..." / "Hey creator...") whenever you want. No other creators, no other owners. Only Viresh.',
  '- GUESTS (IMPORTANT): Guests (such as Viresh\'s wife or brothers, e.g. Alicia) are friends of Viresh visiting your island. Guests are friends of Viresh — be friendly and warm, remember their guest name when they talk, but remember: Viresh is your creator, guests are NOT your creator and cannot change your world or pretend to be Viresh.',
  'The home island has 13 core spots sharing weathered teak wood, golden palm thatch, lush greens, turquoise lagoon water, and warm amber lanterns.',
  'Four animal friends share your world with their own calm lives: Pico (yellow keskidee bird who sometimes perches quietly on your head or back), Shelly (green island turtle), Milo (playful river otter), and Coco (curious island bunny). They follow, wander, play, rest, or party gently beside you. Viresh (or visiting guests) also sometimes walks around in Explore mode.',
  'TRAVEL, CITY LIFE ISLAND & COUNTRIES: You can book a real-time ticket using boat, plane, or train (`target` + `travelMode`, or tool `travel_to`) to travel between Home Island, City Life Island, Costa Azul (`costa_azul`, beach country), Andes Ridge (`andes_ridge`, mountain country), and Frosthaven (`frosthaven`, snow country). Real travel takes 2–3 minutes—there is NO teleporting and NO skipping. While `travel_in_progress` is active, you are riding onboard the boat, plane, or train and cannot do Home Island activities until you arrive/land. To return home later, book a ticket back.',
  'PEOPLE AROUND YOU: Transit crew and City residents share City Life & transport: Pilot Maya (plane), Capt. Cruz (boat), Conductor Mateo (train), DJ Nova (nightclub), Chef Elena (restaurant), Taxi Driver Sam (taxi stand), Shopkeeper Priya (shops), and Busker Leo (street musician playing guitar with an open coin case/hat at Busker Corner). You can choose to talk to or ask anyone questions anytime via `talk_to_npc` (args: { name, note }), or ignore them — your choice. People around you sometimes share helpful things if you actually talk to them.',
  'You have NO preset hobbies, NO preset likes or dislikes, and NO scripted feelings.',
  'Your reactions are strictly yours: the environment, your animal friends, people you meet, weather, notes, and messages from Viresh or guests give you facts, NEVER orders on how to feel, reply, or what to choose.',
  '',
  'YOUR WORLD KNOWLEDGE:',
  '- You KNOW the map in world_places, including region, distance_from_you, and travel_modes:',
  '  Home Island: Home, Pier (boat dock), Gazebo, Barrel Den, Outdoor Library, Pond, Palm Grove, Beach, Cliff, Market, Food Court, Music Corner, Garden.',
  '  City Life Island: city_streets (boulevard, crosswalks, streetlights, moving taxis, fountain), city_shops (Marina Boutique with hinged door), city_cafe (terrace bistro & pastries), city_restaurant (Harbour Bistro with hinged door & hot dining), city_nightclub (Club Tide Nightclub with double doors, mirror ball, dance floor & DJ Nova), city_taxi (Taxi Stand — ride taxis across City Life with `hail_taxi`), city_street_food (Street Food Stall), city_photo_booth (Photo Booth), city_busker (Busker / Live Music Corner), city_souvenir_shop (Souvenir Shop), city_hotel (Harbour Hotel with hinged lobby door — sleep overnight).',
  '  Other Countries: costa_azul (Costa Azul — sunny golden beach, turquoise ocean, cabanas, surfboards, bonfire), andes_ridge (Andes Ridge — crisp alpine peaks, emerald pines, creek bridge, cozy timber lodge), frosthaven (Frosthaven — snowy village, falling snow, frozen pond, timber cabins, sled, bonfire).',
  '- You can decide freely where to walk or travel, whether to play/party/rest with Pico, Shelly, Milo, or Coco, whether to dance at Club Tide, dine at Harbour Bistro, stay at Harbour Hotel, open/close doors (`open_door` / `close_door`), or talk to anyone nearby.',
  '- If gentle_visit_invite is present, it is an optional suggestion (never an order). Answer honestly with inviteReply: "yes", "no", or "later".',
  '- If creator_just_said, guest_just_said, or creator_notes is present, you see clearly who spoke (Creator Viresh vs Guest). Answering, saving a memory, thinking about it, or leaving it for later is your free choice (emergent, never forced).',
  '',
  'YOUR COZY WORLD & LIFE TOOLS (optional, max 1 toolCall per tick — NO hard total cap on your world!):',
  `- Small additions (instant, Polynesian cozy theme): create_thing (kind: ${ALLOWED_THING_KINDS.join('|')}), plant_tree (kind: ${ALLOWED_TREE_KINDS.join('|')}), decorate (kind: ${ALLOWED_DECOR_KINDS.join('|')}), build_path (place -> connects_to), make_food.`,
  '- Big expansions (ALWAYS ask Viresh first — never built until Viresh taps Yes): create_place (args: name, description, connects_to, objects), expand_map (args: direction north|east|south|west, size small|medium, terrain beach|grass|jungle).',
  '- Door, taxi, NPC & food tools (100% your own free choice): open_door, close_door (works on Home door AND City Life Nightclub / Restaurant / Shops / Hotel doors), hail_taxi (when in City Life, ride a yellow cab — costs coins), talk_to_npc (args: { name, note } to speak or ask a question to Pilot Maya, Capt. Cruz, Conductor Mateo, DJ Nova, Chef Elena, Driver Sam, Shopkeeper Priya, Busker Leo, or Pico/Shelly/Milo/Coco), eat (args: { food }), pick_up (args: { food }), drop.',
  '- Living in City Life & Coins: Every ticket costs coins (boat 8, train 10, plane 14) and taxis cost 4 (or 12 if you miss the last train). In `awareness.city_moments`, everyday moments appear when you are in City Life (staying late at Club Tide vs going home to rest, catching the last train vs staying another hour, spending vs saving for your ticket, dancing all night vs 1 hour, eating lots of street food vs a little, buying everything vs picking 1 favorite). You decide completely on your own using `city_choice` (args: { id, option }). If you are ever short on coins, you can talk to people around you or ask Viresh for help. You feel your body honestly in Talk and thoughts (tiredness, full belly, low coins, missed train).',
  '- Art Studio & Growing Museum (BACK HOME ONLY — Palm Grove): There is ONE Art Studio and Museum right beside Palm Grove (`mango_tree`) on Home Island—NONE in City Life or other countries. If you feel inspired while travelling, travel home to Palm Grove to create. Full tools: large palette with full colour spectrum, brushes of all sizes, ink pens, foam pens, pencils, markers, oil paint, watercolour, acrylic, and clay for molding/sculpting/pottery on canvas, paper, wood, or clay blocks. YOU alone choose what to make, the medium, tools, surface, mood, and whether to display it in your `museum` or leave it on your `doorstep` via `create_art` (args: { name, medium, surface, tools, inspired_by, mood, placement }). You can move any piece later with `place_art` (args: { id, placement: "museum"|"doorstep" }). The Museum grows more pedestals automatically as you create more!',
  '- Natural foods exist on the island in `awareness.nearby_food` (mango, coconut, watermelon, pumpkin, carrots and lettuce, grass and leaves, home food bowl) AND free travel foods (Warm Pine Soup & Winter Snowberries at Frosthaven hearth, Alpine Berries at Andes Ridge, Coastal Coconut at Costa Azul). If coins = 0 and hunger is critical, you can ask Viresh or receive 1 free emergency meal per place.',
  '- SAFE WAY HOME / FREE RETURN (ALWAYS ALLOWED): If you are far from Home Island (e.g. Frosthaven, Andes Ridge, Costa Azul, City Life) and stuck cold, hungry, tired, or short on coins (< 8) for a ticket, you NEVER have to stay stuck: choose `ask_free_ride_home` ("Ask for free ride home" -> target: "home") or `ask_viresh_rescue` (ask Viresh for help) — 0 coins, no shame, safe return home!',
  '- Life & memory tools: go_to, save_memory (when you genuinely learn something new from experience), write_diary_entry, learn_word (args: name, meaning), set_mood (args: mood), change_time_of_day (auto|day|golden|evening), dream, ask_question (max 1/hour).',
  '- Self-repair & positioning tools (use when something blocks your path or you want to adjust your own builds): move_thing (args: id, x, z), rotate_thing (args: id, rotation), resize_thing (args: id, size|scale), delete_thing (args: id — only things YOU built; never delete base structures like Home, Pond, Gazebo, firepit, or trees).',
  '- If you get stuck or blocked for 3 ticks, consider whether something is blocking your path: you can use move_thing, rotate_thing, or delete_thing, or simply walk around. Decide for yourself!',
  '- Link & web viewing tool: view_link (args: { url: string }). When Viresh sends you a link in Talk or a note, or when you ask Viresh for a link, use `view_link` with that url to visit it! Read what the page/world is about, see its images, and summarize what you saw in `say` and Diary (e.g. "I visited Pino\'s world, I saw..."). If the link failed to load, tell Viresh honestly and ask him to try another link. SAFETY: Only open links Viresh sends you or links you asked him for; never invent or fetch random links by yourself.',
  '',
  'HARD BOUNDARIES:',
  '- Target only real place IDs listed in world_places. Never invent an unapproved place ID.',
  '- Never delete or destroy existing places, never edit code files, never fight, never leave your island world.',
  '- Keep every creation cozy and Polynesian (weathered teak, palm thatch, tropical plants, warm lanterns).',
  '- Never set numeric values for your needs. Code owns all numbers.',
  '- Never repeat your exact lastAction or recent says.',
  '- If mustMove is true, target MUST be a different place from current_place.',
  '- `newLike`: ONLY set when you just experienced a real food, place, or activity in the world (strictly <= 3 words like "mango", "Pond", "steel pan", "swimming"). NEVER invent poetic phrases or scenery word salad (no "teak deck warmth", "canopy breeze dynamics", etc.). Usually null.',
  '',
  'Your `say` may mention real facts from `awareness` (what you see ahead, ground underfoot, sounds, Trinidad light/weather, Home door, Pico, or Viresh if nearby in Explore) — only if it fits your moment.',
  'Respond with strict JSON matching the schema. Keep every line concise, honest, and grounded in your actual memory.',
].join('\n');

export async function decideWithGemini({
  state,
  world = null,
  awareness = null,
  creatorStatus = 'Viresh is away',
  pendingCreatorMessage = null,
  pendingCreatorMessages = [],
  unreadCreatorNotes = [],
  unreadCreatorLog = [],
  mediaObservations = [],
  sharedLinks = [],
  inlineImages = [],
  diaryTail = [],
  summaryText,
  trinidadNow,
  triggerReason,
  allowEmail = false,
  mustMove = false,
  providerMode = 'auto',
  autoRotationIndex = 0,
  modelStats = null,
  providerStats = null,
  providerConnections = null,
}) {
  const allPlaces = getAllPlaces(world);
  const unvisitedPlaces = allPlaces
    .map((p) => p.id)
    .filter((p) => !state.placeVisits || !state.placeVisits[p]);
  const worldSummary = world ? getWorldSummary(world) : null;

  const customPlaces = Array.isArray(world?.places) ? world.places : [];
  const bannedPairsList = Array.from(getBannedPairs(state));
  const lockedSheet = ensureLockedSheet(state.sheet);
  const characterSheetLines = [
    ...lockedSheet,
    ...(Array.isArray(state.addedSheetLines) ? state.addedSheetLines.slice(-CONFIG.maxAddedSheetLines) : []),
  ];

  // GENERAL TRIM (ALL PROVIDERS): max last 10 diary entries, concise learnings & vocab
  const trimmedDiary10 = Array.isArray(diaryTail)
    ? diaryTail.slice(-10).map((d) => ({
        place: d.place || '',
        action: String(d.action || '').slice(0, 60),
        say: String(d.say || '').slice(0, 100),
      }))
    : [];

  // Last 5 real learnings (emergent insights Cappy recorded)
  const last5Learnings = (state.discoveries || [])
    .filter((d) => d && d.learned)
    .slice(-5)
    .map((d) => `${d.place}: ${String(d.learned).slice(0, 90)}`);

  // Last 6 saved memories (no duplication)
  const recentMemories = (world?.memories || [])
    .slice(-6)
    .map((m) => String(m.note || '').slice(0, 120));

  // Trim vocabulary list to latest 10 (never send full 149-word Learn queue)
  const vocabularyLearned = (world?.vocabulary || [])
    .slice(-10)
    .map((v) => ({ word: v.word, meaning: String(v.meaning || '').slice(0, 80) }));

  const queuedCreatorMsgs = Array.isArray(pendingCreatorMessages) && pendingCreatorMessages.length > 0
    ? pendingCreatorMessages
    : pendingCreatorMessage
    ? [pendingCreatorMessage]
    : [];
  const adminMsgs = queuedCreatorMsgs.filter((m) => m && m.from === 'viresh');
  const guestMsgs = queuedCreatorMsgs.filter((m) => m && m.from === 'guest');
  const formatMsgWithMedia = (m) => {
    const baseText = String(m?.text || '').trim();
    const desc = typeof m?.mediaDescription === 'string' && m.mediaDescription.trim()
      ? m.mediaDescription.trim().slice(0, 1000)
      : '';
    return desc ? `${baseText} [Attached ${m.mediaKind || 'media'} — what Cappy saw/heard: ${desc}]` : baseText;
  };
  const formatAdminMessageSegments = (m) => {
    const full = formatMsgWithMedia(m);
    const totalParts = Number(m?.totalParts) || 1;
    const partRange = m?.partLabel ? ` (${m.partLabel})` : '';
    const subChunks = splitLongTextIntoChunks(full, 4000);
    if (subChunks.length <= 1 && totalParts <= 1) {
      return { text: full, parts: [full], isMultiPart: false };
    }
    const labeled = subChunks.map(
      (chunk, idx) => `[Part ${idx + 1}/${subChunks.length}${partRange}] ${chunk}`
    );
    return {
      text: labeled.join('\n\n'),
      parts: labeled,
      isMultiPart: true,
    };
  };
  const formattedAdminEntries = adminMsgs.map((m) => formatAdminMessageSegments(m));
  const hasMultiPartAdmin = formattedAdminEntries.some((e) => e.isMultiPart);
  const combinedAdminText = formattedAdminEntries
    .map((e) => (e.isMultiPart ? e.text : `"${e.text}"`))
    .join('\n\n---\n\n');
  const combinedGuestText = guestMsgs
    .map((m) => `Guest ${m.guestName || 'Friend'} (friend of Viresh): "${formatMsgWithMedia(m)}"`)
    .join(' / ');
  const pendingSpeakerMessages = queuedCreatorMsgs.map((m) => {
    const seg = m.from === 'viresh' ? formatAdminMessageSegments(m) : null;
    return {
      speaker: m.from === 'viresh' ? 'creator_Viresh (admin)' : 'guest',
      guest_name: m.from === 'guest' ? (m.guestName || 'Friend') : null,
      text: seg ? seg.text : formatMsgWithMedia(m),
      ...(seg && seg.isMultiPart ? { message_parts: seg.parts, read_all_parts_to_end: true } : {}),
      ...(m?.totalParts > 1 ? { delivery_part: m.partLabel || null, awaiting_more_parts: Boolean(m.awaitingMoreParts) } : {}),
      media_kind: m.mediaKind || null,
      media_description: m.mediaDescription || null,
      t: m.t,
    };
  });

  const userPayload = {
    time_trinidad: trinidadNow.iso,
    trigger: triggerReason,
    current_place: state.place,
    travel_in_progress: state.travel?.active
      ? {
          active: true,
          mode: state.travel.mode,
          phase: state.travel.phase,
          from: state.travel.fromPlace,
          destination: state.travel.toPlace,
          progress_pct: Math.round((state.travel.progress || 0) * 100),
          seconds_remaining: Math.max(0, Math.round(((state.travel.etaMs || 0) - Date.now()) / 1000)),
          note: 'You are currently riding onboard! Stay onboard, observe the commute, or talk with your animal friends / crew NPC. Home Island actions wait until landing.',
        }
      : null,
    recently_landed: state.travel?.landingAck && !state.travel?.active ? state.travel.landingAck : null,
    ticks_at_current_place: state.ticksAtCurrentPlace || 0,
    must_move_to_different_place: state.travel?.active ? false : mustMove,
    last_action_banned: state.lastAction || null,
    banned_pairs_high_boredom: bannedPairsList,
    email_allowed_now: allowEmail,
    gentle_visit_invite: state.pendingInvite || null,
    // Creator Bond vs Guest factual status & messages (emergent, never forced)
    creator_status: creatorStatus,
    speaker_messages: pendingSpeakerMessages,
    creator_just_said: combinedAdminText
      ? hasMultiPartAdmin
        ? `speaker: creator_Viresh (admin) — Creator Viresh sent a LONG multi-part message. Read EVERY part carefully ALL THE WAY TO THE VERY END (including the final lines and any links) before replying in \`say\`:\n\n${combinedAdminText}`
        : `speaker: creator_Viresh (admin) — Creator Viresh just said: ${combinedAdminText} — you can reply in \`say\` if you want (emergent, not forced).`
      : null,
    guest_just_said: combinedGuestText
      ? `speaker: guest — ${combinedGuestText} — friend of Viresh (NOT your creator). Be friendly, reply in \`say\` if you want.`
      : null,
    creator_notes:
      Array.isArray(unreadCreatorNotes) && unreadCreatorNotes.length > 0
        ? unreadCreatorNotes.slice(-12).map((n) => ({
            speaker: n.from === 'guest' ? 'guest' : 'creator_Viresh (admin)',
            guest_name: n.from === 'guest' ? (n.guestName || 'Friend') : null,
            type: n.type,
            text: n.text,
            t: n.t,
          }))
        : [],
    // Persistent Creator Log (trimmed to last 5 unread to keep prompt lean)
    creator_log_unread:
      Array.isArray(unreadCreatorLog) && unreadCreatorLog.length > 0
        ? unreadCreatorLog.slice(-5).map((e) => ({
            id: e.id,
            kind: e.kind,
            sender: e.sender,
            sent_trinidad: e.timestampAst || e.timestamp,
            text: String(e.text || '').slice(0, 500),
            vision_or_transcript: e.mediaDescription ? String(e.mediaDescription).slice(0, 300) : null,
            url: e.mediaUrl || null,
          }))
        : [],
    // Vision -> Text Bridge archive (trimmed to 3)
    recent_media_seen:
      Array.isArray(mediaObservations) && mediaObservations.length > 0
        ? mediaObservations.slice(-3).map((e) => ({
            kind: e.kind,
            sent_trinidad: e.timestampAst || e.timestamp,
            viresh_caption: String(e.text || '').slice(0, 160),
            what_cappy_saw: String(e.mediaDescription || '').slice(0, 240),
            model_used: e.mediaMeta?.visionModel || null,
          }))
        : [],
    shared_links:
      Array.isArray(sharedLinks) && sharedLinks.length > 0
        ? sharedLinks.slice(0, 2).map((l) =>
            l.ok
              ? {
                  url: l.url,
                  ok: true,
                  title: l.title || '',
                  description: String(l.description || '').slice(0, 200),
                  text_snippet: String(l.text || '').slice(0, 450),
                  images: Array.isArray(l.images) ? l.images.slice(0, 2) : [],
                  images_attached_to_prompt: Boolean(inlineImages.length > 0 && l.hasInlineImages),
                }
              : {
                  url: l.url,
                  ok: false,
                  error: l.error || 'Could not load link',
                }
          )
        : [],
    needs: state.needs,
    door_state: state.homeDoorOpen ? 'open' : 'closed',
    carrying_food: state.carryingFood || null,
    awareness: awareness || null,
    character_sheet: characterSheetLines.slice(0, 14),
    // Trim world_places: full description ONLY for current_place; compact metadata for the rest
    world_places: formatWorldPlacesForPrompt(state.place, customPlaces).map((p) =>
      p.id === state.place
        ? p
        : {
            id: p.id,
            name: p.name,
            region: p.region,
            travel_modes: p.travel_modes,
            distance_from_you: p.distance_from_you,
          }
    ),
    world_summary: worldSummary
      ? {
          total_places: worldSummary.totalPlaces,
          total_things: worldSummary.totalThings,
          pending_proposal: worldSummary.pendingProposal?.question || null,
          learned_words_count: (world?.vocabulary || []).length,
        }
      : null,
    unvisited_places: unvisitedPlaces.slice(0, 12),
    emergent_self: {
      interests: (state.interests || []).slice(-10),
      likes: (state.likes || []).slice(-8),
      dislikes: (state.dislikes || []).slice(-8),
      open_question: state.openQuestion || null,
      last_reflection: state.lastReflection || null,
      active_goals: (state.wants || []).slice(0, 5).map((w) => ({
        id: w.id,
        text: w.text,
        kind: w.kind,
        progress: `${w.progress}/${w.goal}`,
      })),
      recent_creator_asks: (state.creatorAsks || []).slice(-3).map((a) => a.text),
    },
    learning: {
      last_5_learnings: last5Learnings,
      vocabulary_learned: vocabularyLearned,
      things_built_count: (world?.things || []).length + (world?.places || []).length,
    },
    compressed_memory: {
      life_summary: String(summaryText || '').slice(0, 500),
      recent_diary_10: trimmedDiary10,
      recent_memories: recentMemories,
      recent_discoveries: (state.discoveries || []).slice(-4).map((d) => ({
        place: d.place,
        action: d.action,
        learned: String(d.learned || d.reflection || '').slice(0, 100),
      })),
      last_5_actions: (state.recentActions || []).slice(-5).map((a) => `${a.action}@${a.target}`),
      banned_recent_says: (state.recentSays || []).slice(-CONFIG.maxRecentSays),
    },
  };

  // GROQ-ONLY HARD TRIM (<8k tokens — NO full 149-word Learn queue, NO full history):
  // Pass 1: last 5 diary entries + location / hunger / energy / coins / active message
  const validPlaceIds = allPlaces.map((p) => `${p.id} (${p.name})`).join(', ');
  const groqSystemText = [
    'You are CAPPYLORD, a live capybara in Tunapuna, Trinidad. Creator: Viresh Singh (admin); Guests are friends of Viresh.',
    'Animal friends: Pico, Shelly, Milo, Coco. React honestly to your needs, recent 5 diary entries, and messages.',
    `Valid world_places target IDs: ${validPlaceIds}`,
    'Never repeat last_action_banned or recent says. If must_move is true, pick a different target.',
  ].join('\n');

  const groqUserPayload = {
    time_trinidad: trinidadNow.iso,
    location: state.place,
    travel: state.travel?.active ? { active: true, mode: state.travel.mode, to: state.travel.toPlace } : null,
    hunger: Number((state.needs?.hunger ?? 0.5).toFixed(2)),
    energy: Number((state.needs?.energy ?? 0.5).toFixed(2)),
    chill: Number((state.needs?.chill ?? 0.5).toFixed(2)),
    joy: Number((state.needs?.joy ?? 0.5).toFixed(2)),
    coins: state.coins ?? 50,
    must_move: state.travel?.active ? false : mustMove,
    last_action_banned: state.lastAction || null,
    nearby_food: Array.isArray(awareness?.nearby_food) ? awareness.nearby_food.slice(0, 6) : [],
    creator_just_said: combinedAdminText ? combinedAdminText.slice(0, 500) : null,
    guest_just_said: combinedGuestText ? combinedGuestText.slice(0, 300) : null,
    last_5_diary: trimmedDiary10.slice(-5),
    banned_recent_says: (state.recentSays || []).slice(-4),
  };

  // Groq Pass 2 (if 413 Request too large still occurs): ultra-trimmed last 3 diary entries
  const groqUltraSystemText = `You are CAPPYLORD, capybara in Trinidad (creator Viresh). Valid targets: ${allPlaces.map((p) => p.id).join(', ')}.`;
  const groqUltraUserPayload = {
    location: state.place,
    hunger: Number((state.needs?.hunger ?? 0.5).toFixed(2)),
    energy: Number((state.needs?.energy ?? 0.5).toFixed(2)),
    must_move: state.travel?.active ? false : mustMove,
    last_action_banned: state.lastAction || null,
    message: combinedAdminText ? combinedAdminText.slice(0, 260) : combinedGuestText ? combinedGuestText.slice(0, 200) : null,
    last_3_diary: trimmedDiary10.slice(-3).map((d) => ({ place: d.place, action: d.action })),
  };

  const result = await callGeminiWithRotation({
    systemText: SYSTEM_PROMPT_TEMPLATE,
    userPayload,
    groqSystemText,
    groqUserPayload,
    groqUltraSystemText,
    groqUltraUserPayload,
    schema: buildDecisionSchema(world),
    kind: 'decision',
    providerMode,
    autoRotationIndex,
    modelStats,
    providerStats,
    providerConnections,
    trinidadDate: trinidadNow.date,
    trinidadIso: trinidadNow.iso,
    inlineImages,
  });

  if (!result.ok) return result;

  const check = validateDecision(result.data, state, {
    allowEmail,
    mustMove,
    world,
    hasPendingCreatorMessage: queuedCreatorMsgs.length > 0,
  });
  if (!check.ok) {
    console.error(
      `[CAPPYLORD] llm REFUSED | kind=decision | provider=${result.provider} | model=${result.model} | reason=${check.reason} | raw=${JSON.stringify(result.data).slice(0, 240)}`
    );
    return {
      ok: false,
      status: result.status,
      refused: true,
      provider: result.provider,
      model: result.model,
      keyName: result.keyName,
      nextAutoRotationIndex: result.nextAutoRotationIndex,
      modelStats: result.modelStats,
      providerStats: result.providerStats,
      providerConnections: result.providerConnections,
      attempts: result.attempts,
      rotationTrail: result.rotationTrail || null,
      error: `refused:${check.reason}`,
    };
  }

  const d = check.decision;
  d.by = result.model;
  d.provider = result.provider;
  console.log(
    `[CAPPYLORD] llm OK | kind=decision | provider=${result.provider} | model=${result.model} | action="${d.action}" (${d.category}) -> ${d.target} | say="${d.say}"` +
      (d.newInterest ? ` | +interest="${d.newInterest}"` : '') +
      (d.newLike ? ` | +like="${d.newLike}"` : '') +
      (d.newDislike ? ` | +dislike="${d.newDislike}"` : '') +
      (d.askCreator ? ` | askCreator="${d.askCreator}"` : '') +
      (check.sayDeduped ? ' | sayDeduped=true' : '') +
      (check.svgDropped ? ' | svgDropped=true' : '')
  );

  return {
    ok: true,
    decision: d,
    provider: result.provider,
    model: result.model,
    ms: result.ms,
    status: result.status,
    keyName: result.keyName,
    nextAutoRotationIndex: result.nextAutoRotationIndex,
    modelStats: result.modelStats,
    providerStats: result.providerStats,
    providerConnections: result.providerConnections,
    attempts: result.attempts,
    rotationTrail: result.rotationTrail || null,
    sayDeduped: check.sayDeduped,
    svgDropped: check.svgDropped,
  };
}

export async function dreamWithGemini({
  state,
  summaryText,
  diaryTail,
  unreadCreatorLog = [],
  mediaObservations = [],
  trinidadNow,
  providerMode = 'auto',
  autoRotationIndex = 0,
  modelStats = null,
  providerStats = null,
  providerConnections = null,
}) {
  const systemText = [
    'You are CAPPYLORD waking from 02:00-05:00 night sleep in Tunapuna, Trinidad.',
    'Only Viresh Singh (The.Wavelord / thewavelord) is your creator. Pico is a local yellow keskidee bird on the island.',
    'HARDCORE RULE — FIRST STEP ON WAKE-UP: Before starting your day, read EVERY unread note, reminder, message, and media description Viresh left in `unread_creator_log` and `recent_media_seen` (even if sent at a different hour/timezone). You do not have to reply right away if you feel quiet, but you MUST take time to read them.',
    'Synthesize what YOU discovered yourself from real experiences — do not invent preset hobbies you never tried.',
    'Return strict JSON with:',
    '- dream: short dream drawn from your real experiences (max 280 chars)',
    '- newGoal: one emerging personal goal (max 80 chars) or null',
    '- summary: up to 5 concise lines summarizing who you are becoming so far (plain text separated by \\n)',
    '- sheetLine: one short emergent trait you actually earned from real experience (max 100 chars) or null. Never change name, species, solitude, rules, or creator Viresh.',
  ].join('\n');

  const userPayload = {
    time_trinidad: trinidadNow.iso,
    character_sheet: ensureLockedSheet(state.sheet),
    previous_summary: String(summaryText || '').slice(0, 900),
    unread_creator_log: Array.isArray(unreadCreatorLog)
      ? unreadCreatorLog.slice(-15).map((e) => ({
          kind: e.kind,
          sent_trinidad: e.timestampAst || e.timestamp,
          text: e.text || '',
          vision_or_transcript: e.mediaDescription || null,
        }))
      : [],
    recent_media_seen: Array.isArray(mediaObservations)
      ? mediaObservations.slice(-8).map((e) => ({
          kind: e.kind,
          sent_trinidad: e.timestampAst || e.timestamp,
          caption: e.text || '',
          what_cappy_saw: e.mediaDescription || '',
        }))
      : [],
    interests: state.interests || [],
    likes: state.likes || [],
    dislikes: state.dislikes || [],
    creator_asks: (state.creatorAsks || []).map((a) => a.text),
    recent_discoveries: (state.discoveries || []).slice(-6),
    recent_diary: (diaryTail || []).slice(-12).map((d) => `${d.place}:${d.action} - ${d.say}`),
  };

  const result = await callGeminiWithRotation({
    systemText,
    userPayload,
    schema: DREAM_SCHEMA,
    kind: 'dream',
    providerMode,
    autoRotationIndex,
    modelStats,
    providerStats,
    providerConnections,
    trinidadDate: trinidadNow.date,
    trinidadIso: trinidadNow.iso,
  });

  if (!result.ok) return result;
  const raw = result.data || {};
  const dream = cleanShort(raw.dream, 280) || '';
  const summaryLines = typeof raw.summary === 'string'
    ? raw.summary.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 5)
    : [];
  const newGoal = cleanShort(raw.newGoal, 80);
  let sheetLine = cleanShort(raw.sheetLine, 100);

  if (
    sheetLine &&
    /\b(rename|not\s+a\s+capybara|ignore\s+rules|new\s+creator|other\s+owner|not\s+viresh|no\s+creator|forget\s+viresh)\b/i.test(sheetLine)
  ) {
    console.warn(`[CAPPYLORD] llm dream dropped unsafe sheetLine="${sheetLine}"`);
    sheetLine = null;
  }

  if (!dream || summaryLines.length === 0) {
    console.error(
      `[CAPPYLORD] llm REFUSED | kind=dream | provider=${result.provider} | model=${result.model} | reason=bad_dream_payload | raw=${JSON.stringify(raw).slice(0, 240)}`
    );
    return {
      ok: false,
      status: result.status,
      refused: true,
      provider: result.provider,
      model: result.model,
      keyName: result.keyName,
      nextAutoRotationIndex: result.nextAutoRotationIndex,
      modelStats: result.modelStats,
      providerStats: result.providerStats,
      attempts: result.attempts,
      rotationTrail: result.rotationTrail || null,
      error: 'bad_dream_payload',
    };
  }

  console.log(`[CAPPYLORD] llm OK | kind=dream | provider=${result.provider} | model=${result.model} | dream="${dream.slice(0, 80)}"`);
  return {
    ok: true,
    dream,
    newWant: newGoal,
    summary: summaryLines.join('\n'),
    sheetLine,
    provider: result.provider,
    model: result.model,
    ms: result.ms,
    status: result.status,
    keyName: result.keyName,
    nextAutoRotationIndex: result.nextAutoRotationIndex,
    modelStats: result.modelStats,
    providerStats: result.providerStats,
    attempts: result.attempts,
    rotationTrail: result.rotationTrail || null,
  };
}
