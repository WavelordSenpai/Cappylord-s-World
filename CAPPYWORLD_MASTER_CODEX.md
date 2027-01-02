# CAPPYLORD / CappyWorld — Master Codex

> Canonical reference extracted strictly from project files.
> Anything not present in code is explicitly labeled `NOT IN FILES - from conversation only` or `NOT BUILT YET`.
> Unrelated platform sections (e.g., Buddy, Bubble, Stripe, payments): **NOT APPLICABLE TO CAPPYWORLD**.

---

## 1. What is this project? What is CappyWorld?
CappyWorld (**CAPPYLORD**, defined in `metadata.json` and `server/package.json`) is a live, autonomous 3D capybara world built as a React + Vite + Three.js frontend paired with a standalone Express + Node.js (`>=20`) backend.
- **Home setting**: Waveland, Tunapuna, Trinidad (real Trinidad AST time, seasonal/weather snapshot via `server/worldEnv.js`).
- **Core nature**: A persistent living-world simulation with real-time travel across regions, an economy of coins/tickets/choices, autonomous tool use, persistent GitHub `memory`-branch saves, talkable NPCs, animal friends, a Home-only Art Studio & growing Museum, a Music Studio, media ingestion, and dual Admin vs Visitor views.

---

## 2. What does it do? What is it FOR?
CappyWorld lets an autonomous capybara (CAPPYLORD) live, walk, travel, rest, eat, learn, talk, compose music, create art, and make everyday decisions in a cozy 3D world while his creator (Viresh) and visiting guests watch, talk with him, leave notes, explore in 3D, and interact with nearby NPCs.
- **Core features in files**:
  - **Talk**: Direct conversation between Cappy, Viresh (Admin), and guests (`GET /api/talk`, `POST /api/talk`, `POST /api/note`, `src/components/LearningAndTalkPanels.tsx`).
  - **Admin Panel** (Viresh only): Provider/model switcher, refill food bowl, save now, test email, searchable Creator Log, Behavior & Choices Log with moderation trend, Art Studio & Museum summary, NPC Conversations & Discovery Log, Character Sheet, proposal approval (`yes`/`no`), and reset controls (`src/components/AdminPanel.tsx`).
  - **Email**: Notification emails sent via **Resend HTTPS API** (`server/mail.js`, requires `RESEND_API_KEY` + `NOTIFY_EMAIL`, daily cap enforced; Gmail/SMTP is NOT used because Render free tier blocks SMTP).
  - **Observe**: Real-time read-only dashboard of Cappy's place, needs, mood, diary, memories, and status (`src/components/ObservePanel.tsx`).
  - **Learn**: Learned vocabulary (`world.vocabulary`), memories (`world.memories`), and NPC-taught lessons (`state.npcKnowledge.learnedLessons`).
  - **Music Studio**: Interactive musical instrument studio with saved songs stored persistently via backend routes (`GET/POST/DELETE /api/studio/songs`, `src/components/MusicStudioModal.tsx`, `src/components/SheetMusicStaff.tsx`, `src/lib/studioAudio.ts`, `src/lib/studioStorage.ts`).
  - **Files & Media Ingestion**: File vault UI (`src/components/FileVault.tsx`) backed by `server/mediaPipeline.js` (`GET /api/media/health`, `POST /api/media/ingest` up to 12 MB JSON). Downloads image URLs into real bytes, runs vision-to-text descriptions via REST `generateContent`, and runs audio transcription via REST `generateContent`, storing permanent text descriptions in Cappy's searchable Creator Log.
  - **Link Viewing**: Safe link viewer tool (`view_link` in `server/worldTools.js` + `server/linkViewer.js`) so Cappy can read links sent by Viresh.
  - **Ambient Audio**: Procedural Web Audio soundscapes per region (`src/lib/ambientAudio.ts`, muted by default until toggled On, master gain `0.55`).
  - **3D Explore Mode**: Visitors/Admin can walk around in 3D with joystick/controls, click NPCs, click City doors, open Music Studio instruments, or inspect dynamic user/Cappy builds (`src/components/WavelandCanvas.tsx`, `src/components/Minimap.tsx`).

---

## 3. Who is Cappy? What kind of being is he? What is Palm Grove?
- **Cappy (`CAPPYLORD`)**: An autonomous capybara living in Waveland, Tunapuna, Trinidad (`server/gemini.js`, `src/lib/buildCappy.ts`). His system prompt explicitly frames him as a living being with no preset hobbies, no preset likes/dislikes, and no scripted feelings—he reacts honestly based on `awareness`, memory, weather, coins, tiredness, friends, and conversations.
- **Palm Grove (`mango_tree`)**: A tropical grove spot on Home Island (`(-12.0, 3.8)`). It is the **exclusive** location of Cappy's ONE **Art Studio Pavilion** (`(-15.6, 5.8)`) and **growing Gallery / Museum Wing** (`(-18.6, 3.0)`), built in `src/lib/buildArtStudio.ts`. There is NO art studio in City Life or any other country.

---

## 4. Who is Viresh? Who is the creator / admin / moderator?
- **Viresh Singh** (username `The.Wavelord` / `thewavelord`, Tunapuna, Trinidad; admin email in metadata: `VireshSingh18@gmail.com`) is permanently locked in `server/gemini.js` as Cappy's **creator, admin, and moderator**.
- Auth flow in `server/server.js`: `POST /api/auth/admin` issues/validates the Admin passport; `requireAdmin` guards all moderator-only endpoints.
- Viresh approves big world expansions (`create_place`, `expand_map` proposals), manages LLM providers/models, views private behavior/moderation/discovery logs, edits Ask/Want statuses, refills the Home food bowl, triggers manual saves, and sends test emails.

---

## 5. Who are the visitors? What can visitors see vs what can only Admin see?
- **Visitors (Guests)**: Authenticated via `POST /api/auth/guest` with a guest name (friends/family visiting the island; explicitly NOT Cappy's creator in `server/gemini.js`).
- **Visitor-visible**:
  - Live 3D world (Home Island, City Life Island, Costa Azul, Andes Ridge, Frosthaven, active transit journeys).
  - Public state from `GET /api/state`: Cappy's location, mood, needs, diary, talk chat, notes, learned words, memories, growth counts, passport stamps, souvenirs, travel journal, coins, active NPCs & public dialogue, Palm Grove Gallery / Museum pieces & pedestals, Music Studio songs, Observe, and Learn panels.
  - Interactive `Talk to` buttons for NPCs in City Life and on transit (`POST /api/npc/talk`) and City door toggles (`POST /api/city/door`).
- **Admin-only (strictly stripped to `undefined` for guests in `getPublicState`)**:
  - `behaviorChoicesLog` (every real City Life choice made, time, energy next morning, coins spent/saved, consequence, got-home time).
  - `moderationTrend` (average moderation %, trend direction/delta, total spent/saved, missed train count, tired count).
  - `npcDiscovery` (who Cappy talked to, what lessons he learned, ignored NPCs, `buskingDiscoveryLabel`, sets performed, recent Cappy NPC talk events).
  - `characterSheet`, `adminLogs`, `creatorLog` (searchable), provider/model switching, email tests, proposal approvals, manual travel/taxi commands, bowl refill, force save, reset tools, and `/api/want-*` / `/api/ask-*` moderation routes.

---

## 6. What places exist? Home vs City vs Countries?
All defined in `src/lib/worldData.ts` (and mirrored in `server/needs.js` / `server/worldTools.js`):

### Home Island (`region: 'island'`) — 13 core spots
1. `pond` (Pond)
2. `boat_dock` (Pier / Boat Dock)
3. `gazebo` (Gazebo)
4. `barrel_den` (Barrel Den)
5. `library` (Outdoor Library)
6. `mango_tree` (Palm Grove — **Art Studio + Growing Museum live here ONLY**)
7. `lido_beach` (Beach)
8. `lookout` (Cliff)
9. `market` (Market)
10. `food_court` (Food Court)
11. `music_corner` (Music Corner)
12. `garden` (Garden)
13. `home` (Home — hinged front door `homeDoorOpen` + doorstep display at `(-2.5, -6.5)`)

### City Life Island (`region: 'city'`) — 11 spots
1. `city_streets` (Boulevard, crosswalks, streetlights that turn on at night, plaza fountain, circling yellow taxis)
2. `city_shops` (Marina Boutique — hinged door `shopsOpen`)
3. `city_cafe` (Terrace bistro & pastries)
4. `city_restaurant` (Harbour Bistro — hinged door `restaurantOpen`)
5. `city_nightclub` (Club Tide Nightclub — double hinged doors `nightclubOpen`, mirror ball, pulsing dance floor, DJ booth)
6. `city_taxi` (Taxi Stand — ride yellow cabs inside City Life)
7. `city_street_food` (Street Food Stall — sizzling grill, awning, stools, lantern)
8. `city_photo_booth` (Photo Booth — curtain, marquee, flash panel)
9. `city_busker` (Busker / Live Music Corner — rug, mic, acoustic guitar, open guitar case with shiny coins, tip hat, **Busker Leo**)
10. `city_souvenir_shop` (Souvenir Shop)
11. `city_hotel` (Harbour Hotel — hinged lobby door `hotelOpen`, overnight rest)

### Separate Countries (each its own 3D scene, atmosphere & ambient audio)
1. `costa_azul` — **Costa Azul** (`region: 'beach_country'`): sunny golden beach, turquoise ocean, cabanas, surfboards, bonfire.
2. `andes_ridge` — **Andes Ridge** (`region: 'mountain_country'`): crisp alpine peaks, emerald pines, creek bridge, timber lodge.
3. `frosthaven` — **Frosthaven** (`region: 'snow_country'`): snowy village, **falling snow strictly here**, frozen pond, timber cabins, sled, bonfire.

---

## 7. How does travel work? Is it instant or real-time? What happens if he is mid-journey?
- **Real-time only — NO teleport, NO skip**:
  - Modes: `boat` (**8 coins**), `train` (**10 coins**), `plane` (**14 coins**) (`server/cityChoices.js#ECONOMY.TICKET_COST`).
  - Journey runs 2–3 minutes real-time tracked by `startedAtMs`, `durationMs`, `etaMs`, `progress` in `state.travel`.
  - 3D transit rigs built in `src/lib/buildTravelWorld.ts`: boat deck + wake, seaplane fly + runway landing, train car + coastal rail causeway.
  - Visitors watch Cappy and transit crew onboard mid-journey.
- **Mid-journey locks**:
  - `server/worldTools.js` restricts tools while `travel.active === true` strictly to `IN_TRANSIT_ALLOWED` (e.g. `talk_to_npc`, `save_memory`, `write_diary_entry`, `learn_word`, `set_mood`, `dream`, `ask_question`). Home actions, eating, art creation, city choices, busking, and teleporting are blocked.
  - `server/brain.js` keeps `decision.target = prevPlace` until `etaMs` completes in `syncTravelProgress()`.
- **On arrival / landing**:
  - Landing acknowledgement saved on `travel.landingAck` (e.g., `"I have landed in ..."`).
  - **Passport stamp**: Added for non-island destinations (deduplicated per `placeId`).
  - **Souvenir**: Max 1 per destination **country** (never Home Island).
  - **Travel Journal**: Entry written on cross-region trips.
  - **Jet Lag**: `jetLagged = true` and `energy -= 0.18` on cross-region trips; clears when sleeping/resting once `energy >= 0.72`.
  - **Return trip**: Cappy must have enough coins and book a ticket back.

---

## 8. Who are his friends? How do they behave? Are they real brains or hardcoded loops?
- **4 Animal Friends** (all `brainType: 'hardcoded_loop'` in `server/npcEngine.js`, 3D physics in `src/lib/buildHomeAndFriend.ts` & `src/lib/buildAnimalFriends.ts`, behaviors stepped by rule-based logic in `server/awareness.js`):
  - **Pico** (yellow keskidee bird) — follows, flies smoothly, perches motionlessly on Cappy's head or back with flight hysteresis (`> 1.4m` fly, `< 0.45m` land) and zero-lag anchor reading.
  - **Shelly** (green island turtle)
  - **Milo** (river otter)
  - **Coco** (island bunny)
- **Supported behaviors**: `follow`, `wander`, `play`, `party`, `rest`, `perched_head`, `perched_back`, plus stay-home preference when friends stay back on Home Island.
- **Real brain or hardcoded?**: Rule-based / hardcoded loops today. Designed in `server/npcEngine.js` with `brainType` (`'hardcoded_loop' | 'llm'`) and `setNpcBrainMode()` so individual NPCs/friends can later upgrade to `'llm'` without rebuilding `brain.js`, UI, or 3D code.

---

## 9. Who are the NPCs? How do they talk? Do they repeat?
Defined in `server/npcEngine.js` (`NPC_DEFS`), 3D meshes built in `src/lib/buildCityNpcs.ts` (every NPC mesh tagged with `userData.npcId` so clicking opens Talk):

| NPC ID | Name | Role | Location | Hidden Teachable Lesson (`teachKey`) |
|---|---|---|---|---|
| `pilot_maya` | Pilot Maya | Skyline Pilot | Onboard `plane` | `plane_landing_rest`: long flights cause jet lag; rest at Harbour Hotel or Home |
| `capt_cruz` | Capt. Cruz | Harbour Captain | Onboard `boat` | `boat_cheapest_fare`: boat ticket is cheapest (8 coins vs 10 train / 14 plane) |
| `conductor_mateo` | Conductor Mateo | Coastal Rail Conductor | Onboard `train` | `last_train_surcharge`: missing last train adds 12-coin taxi surcharge vs 4 |
| `dj_nova` | DJ Nova | Nightclub DJ | `city_nightclub` | `club_moderation`: dancing 1 hour keeps joy and energy steady |
| `chef_elena` | Chef Elena | Harbour Bistro Chef | `city_restaurant` | `light_meal_energy`: light meals keep you quick; overeating makes you sleepy/slow |
| `driver_sam` | Taxi Driver Sam | City Cab Driver | `city_taxi` | `taxi_shortcuts`: taxis cost 4 coins and reach any City Life spot quickly |
| `shopkeeper_priya` | Shopkeeper Priya | Boutique Keeper | `city_shops` | `save_ticket_first`: save coins for ticket home before spending big in shops |
| `busker_leo` | Busker Leo | Street Musician | `city_busker` | `busking`: hints at playing music at Busker Corner for coins (+6 per set); extra nudge when `coins < 10` in City |

- **How they talk & repeat**:
  - Currently `brainType: 'hardcoded_loop'` — predictable 3–4 phrase cycles plus `questionDeflects` for open questions.
  - Repetition metrics (`loopCount`, `repeatNoticeCount`, `times_you_heard_this_exact_line`) are passed factually to Cappy's awareness **without** telling him they are scripts.
  - **Discovery gating**: Passive greetings never reveal an NPC's hidden lesson. Cappy ONLY learns a lesson when he directly talks to that NPC (`talk_to_npc`).
  - **Busker Leo** is present playing guitar with an open coin case & tip hat BEFORE Cappy runs out of coins. If Cappy talks to him normally, Leo plants the idea casually; if Cappy is stuck with `< 10` coins in City, Leo nudges gently (`"Looks like you're short for a ticket... want to try a song?"`). Until Cappy discovers busking, `busk_music` is blocked and zero free hints appear in `gemini.js` or `awareness.js`. Once learned/performed, he owns that knowledge permanently.
  - **UI**: Every NPC button in the `Places` tab shows `Talk to {npc.name}` so visitors/Admin can also chat with them directly.

---

## 10. What can Cappy choose for himself vs what is decided for him?
- **Cappy chooses freely**:
  - Where to walk/travel and which travel mode (`boat`/`train`/`plane`) to book.
  - Which City Life option to take (`late_night`, `last_train`, `spending`, `nightclub`, `street_food`, `shop`) via `city_choice`.
  - Whether to talk to or ignore any NPC (`talk_to_npc`), and whether to perform music at Busker Corner (`busk_music`, only after discovering it).
  - Whether to open/close doors (`open_door`/`close_door`), eat/pick up/drop food, daydream, learn words, write diary entries, save memories, or send questions.
  - **Art Studio (`create_art`, `place_art`)**: tool selection (`large_palette`, `full_colour_spectrum`, `brushes`, `ink_pens`, `foam_pens`, `pencils`, `markers`, `clay`), medium (`oil_paint`, `watercolour`, `acrylic`, `ink`, `pencil`, `marker`, `clay_pottery_sculpture`), surface (`canvas`, `paper`, `wood`, `clay_blocks`), title, inspiration, mood, and placement (`museum` vs `doorstep`). If placed on `doorstep`, only a gentle nudge appears (`"Shouldn't you put that in your museum?"`) without forcing a move.
  - **Business vision** (Cappy choosing what to sell himself, like selling drawings): `NOT IN FILES - from conversation only` (**NOT BUILT YET**).
- **Decided / enforced by code**:
  - Numeric need decay/recovery, exact coin balances, ticket/taxi costs, cooldowns (`BUSK_COOLDOWN_MS = 10 min`, `SLOW_DURATION_MS = 25 min`).
  - Travel durations (no teleport/skip) and mid-transit action locks.
  - Hard safety rules (cozy Polynesian theme, no alcohol/drugs/hallucinogenics, no deleting base structures, `create_art` locked strictly to Home Island, Admin approval required for `create_place`/`expand_map`).
  - `npc_brain = 'hardcoded_loop'` mode assignment and Admin-only visibility boundaries.

---

## 11. What is the Admin Behavior Log? What is tracked, what is NEVER faked?
- **Private to Viresh (Admin only)** in `src/components/AdminPanel.tsx` (never passed to guests or Cappy's prompt):
  - **Behavior & Choices Log (`behaviorChoicesLog`)**: Tracks every real `city_choice` Cappy makes—`choiceMade`, `date`, `time`, `place`, `gotHomeTime` (updated upon returning Home), `energyNextMorning`, `coinsBefore`, `coinsSpent`, `coinsSaved`, `coinsAfter`, `friendsInvolved`, `consequence`, and `moderateScore`.
  - **Moderation Trend (`moderationTrend`)**: Computed purely from real entries (`totalChoices`, `avgModerationPct`, `trendDirection`: `'gathering' | 'improving' | 'steady' | 'slipping'`, `trendDeltaPct`, `totalCoinsSpent`, `totalCoinsSaved`, `missedTrainCount`, `tiredCount`).
  - **NPC Conversations & Discovery Log (`npcDiscovery`)**: Tracks `buskingDiscoveryLabel` (`'Learned busking from busker NPC'` / `'Learned on own'` / `'Never learned'`), `buskingPerformedCount`, `talkedTo` (with lesson learned), `ignoredNpcs` (seen in scene but never talked to), and recent Cappy NPC talk events.
  - **Art Studio & Museum Gallery**: Shows all real saved pieces (`title`, `medium`, `surface`, `tools`, `inspiredBy`, `mood`, `placement`, date).
- **What is NEVER faked**:
  - Zero `Math.random()` art pieces or fake choices.
  - Zero fabricated `coinsSaved`, `moderateScore`, or dummy discovery records. Empty logs render honest empty-state messages.

---

## 12. Built vs Placeholder / Stub vs Not Built Yet

### Built & Verified in Files
- Full 3D Home Island (13 spots), City Life Island (11 spots incl. Street Food, Photo Booth, Busker Corner w/ Busker Leo & coin case/hat, Souvenir Shop, Harbour Hotel), Costa Azul, Andes Ridge, Frosthaven (snow strictly in Frosthaven).
- Real-time 2–3 min boat/plane/train travel with onboard 3D rigs, transit crew, mid-journey lock, landing ack, passport stamps, 1 souvenir/country, travel journal, jet lag + rest recovery.
- 4 animal friends (Pico smooth zero-lag perching hysteresis, Shelly, Milo, Coco) with calm movement and stay-home preference.
- Modular `npcEngine.js` with 8 human NPCs (all with 1 hidden lesson), `Talk to` UI buttons, repeat detection, Busker discovery logic, and Admin NPC Discovery Log.
- City Economy & 6 safe temptations (`late_night`, `last_train`, `spending`, `nightclub`, `street_food`, `shop`), real coins (`50` start, boat `8`, train `10`, plane `14`, taxi `4`, missed train surcharge `12`, busking `+6`), natural consequences, private Admin Behavior Log + moderation trend.
- Home-only Art Studio & dynamically growing 3D Gallery / Museum (`src/lib/buildArtStudio.ts`), `create_art` / `place_art`, full tool/medium/surface catalog, doorstep gentle nudge, visitor Gallery browser & Admin view.
- Talk, Admin, Email (Resend HTTPS), Observe, Learn, Music Studio (persistent songs), File Vault & Media Ingestion (`mediaPipeline.js`), Safe Link Viewer, Header Sound On/Off (`ambientAudio.ts`).

### Placeholder / Transitional
- **NPC & Friend Brains**: All NPCs and animal friends currently run `brainType: 'hardcoded_loop'`; the `'llm'` branch hook is architected for future upgrade without rebuilding callers.
- **Root `package.json` `@google/genai` entry**: Present in root manifest from template, unused by `server/` and `src/` (all Gemini calls use native REST `fetch`).
- **Art Gallery `artMadeToday` cross-link inside `behaviorChoicesLog`**: Field exists on log entries (`''` default) and is displayed in `AdminPanel.tsx`, not yet auto-populated per day from `artPieces`.

### NOT Built Yet (DO NOT Claim Built)
- **Cappy's Business / Shop** (Cappy choosing what to sell himself, e.g., selling drawings): `NOT IN FILES - from conversation only`.
- **Female Cappy / Family**: `NOT IN FILES - from conversation only`.
- **Emailing Viresh's brothers / external family**: `NOT IN FILES - from conversation only` (only `NOTIFY_EMAIL` admin notifications exist via Resend).
- **Live LLM-driven NPC brains** (`brainType: 'llm'` execution body inside `npcEngine.js`).

---

## Technical Stack & Key Files (from files only)
- **Frontend**: React 19, Vite 8, TypeScript 7, Tailwind CSS 4 (`@tailwindcss/vite`), Three.js `0.188.0`, `lucide-react`.
- **Backend**: Node.js `>=20`, Express `4.21.2` (`server/package.json`), native `fetch` + `GEMINI_API_KEY` (zero `@google/genai` imports in `server/` or `src/`).
- **Persistence**: GitHub Git Data API committing atomically to a dedicated `memory` branch (`server/memory.js`, never `main`).
- **Email**: Resend HTTPS API (`server/mail.js`, `RESEND_API_KEY`, `NOTIFY_EMAIL`).
- **Key Backend Files**: `server/server.js`, `server/brain.js`, `server/needs.js`, `server/worldTools.js`, `server/awareness.js`, `server/gemini.js`, `server/llm.js`, `server/fallback.js`, `server/npcEngine.js`, `server/cityChoices.js`, `server/mediaPipeline.js`, `server/linkViewer.js`, `server/memory.js`, `server/mail.js`, `server/worldEnv.js`, `server/worldFood.js`.
- **Key Frontend Files**: `src/App.tsx`, `src/lib/worldData.ts`, `src/lib/ambientAudio.ts`, `src/lib/buildCappy.ts`, `src/lib/buildHomeAndFriend.ts`, `src/lib/buildAnimalFriends.ts`, `src/lib/buildCityNpcs.ts`, `src/lib/buildTravelWorld.ts`, `src/lib/buildArtStudio.ts`, `src/lib/buildDynamicWorld.ts`, `src/lib/proceduralTextures.ts`, `src/lib/studioAudio.ts`, `src/lib/studioStorage.ts`, `src/lib/cappySim.ts`, `src/components/WavelandCanvas.tsx`, `src/components/AdminPanel.tsx`, `src/components/Minimap.tsx`, `src/components/ObservePanel.tsx`, `src/components/LearningAndTalkPanels.tsx`, `src/components/MusicStudioModal.tsx`, `src/components/SheetMusicStaff.tsx`, `src/components/FileVault.tsx`.
- **Key API Routes (`server/server.js`)**:
  - Public/Session: `GET /health`, `POST /api/auth/admin`, `POST /api/auth/guest`, `GET /api/state`, `GET/POST /api/talk`, `POST /api/note`, `POST /api/presence`, `POST /api/telemetry`, `POST /api/npc/talk`, `POST /api/city/door`, `GET /api/media/health`, `POST /api/media/ingest`, `GET/POST /api/studio/songs`, `GET/DELETE /api/studio/songs/:id`.
  - Admin-only (`requireAdmin`): `POST /api/want-done`, `POST /api/ask-draft`, `POST /api/ask-status`, `POST /api/want-undo`, `POST /api/admin/thing-action`, `POST /api/provider`, `POST /api/suggest-visit`, `POST /api/travel`, `POST /api/city/taxi`, `POST /api/proposal`, `POST /api/refill-bowl`, `POST /api/save`, `POST /api/admin/reset`, `POST /api/admin/test-email`, `GET /api/admin/log`.

## Secrets / Value (Environment Variable Names Only)
Defined/read in server files (never hardcoded in UI or repo): `GEMINI_API_KEY`, `GROQ_API_KEY` (optional provider in Admin), `GITHUB_TOKEN`, `GITHUB_REPO`, `MEMORY_BRANCH`, `MAIN_BRANCH`, `RESEND_API_KEY` / `EMAIL_API_KEY`, `NOTIFY_EMAIL`.
