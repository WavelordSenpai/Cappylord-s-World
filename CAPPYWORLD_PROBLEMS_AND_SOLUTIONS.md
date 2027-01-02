# CAPPYLORD / CappyWorld — Problems and Solutions

> Exhaustive audit of bugs, regressions, and architectural fixes verified directly from the project files.
> For each entry: **Problem -> Cause -> Solution -> How to prevent next time**.
> Items not backed by a file are explicitly marked `NOT IN FILES - from conversation only`.

---

## 1. Lower-Model Simplification & Feature Regression
- **Problem**: During a temporary drop to a lower model tier (`gemini-3.5-flash`), separate features were narrowed, merged, or hidden—specifically separate destination countries collapsing into `city_streets`, ambient sound controls disappearing from easy reach, and City Life extras missing. (Full rollback diff is `NOT IN FILES - from conversation only` because no `.git` history exists in the workspace container; verified current state directly from live source files.)
- **Cause**: Without automated regression checks or `.git` history in the workspace, broad rewrites silently replaced multi-region handlers and UI toggles with simpler stubs.
- **Solution**: Audited the live codebase directly file-by-file, then restored features incrementally one checkpoint at a time:
  1. Restored `costa_azul` (`beach_country`), `andes_ridge` (`mountain_country`), and `frosthaven` (`snow_country`) as real separate 3D environments and region soundscapes in `src/lib/buildTravelWorld.ts`, `src/lib/worldData.ts`, `src/lib/ambientAudio.ts`, `src/components/Minimap.tsx`, `server/awareness.js`, `server/needs.js`, and `server/brain.js`.
  2. Restored/added the 5 City Life extras: `city_street_food`, `city_photo_booth`, `city_busker`, `city_souvenir_shop`, and `city_hotel` (with hinged door `hotelOpen`).
  3. Restored the header Sound On/Off toggle with audible gain (`masterGain.gain.setTargetAtTime(0.55, ...)` in `src/lib/ambientAudio.ts`).
  4. Verified each checkpoint independently with `compile_applet`, `lint_applet` (`tsc --noEmit`), `node --check server/*.js`, and targeted Node ESM smoke tests before starting the next step.
- **How to prevent next time**:
  - Maintain a checkpoint workflow (verify one feature set completely before touching the next).
  - Run `compile_applet`, `lint_applet`, `node --check server/*.js`, and smoke tests after every edit.
  - Keep `CAPPYWORLD_MASTER_CODEX.md` synced to GitHub as the canonical feature checklist before delegating work to smaller models.

---

## 2. Countries Narrowed to `city_streets`
- **Problem**: Costa Azul, Andes Ridge, and Frosthaven had been narrowed into redirects to `city_streets` instead of rendering as distinct 3D countries with their own atmosphere and weather.
- **Cause**: Region lookup/building logic treated non-island destinations generically instead of mapping each country ID to its own `WorldRegion`, 3D scene group, fog/sky atmosphere, and ambient sound profile.
- **Solution**:
  - Defined distinct place entries and regions in `src/lib/worldData.ts`:
    - `costa_azul` -> `beach_country`
    - `andes_ridge` -> `mountain_country`
    - `frosthaven` -> `snow_country`
  - Built separate 3D scenes in `src/lib/buildTravelWorld.ts` and distinct atmosphere profiles via `getRegionAtmosphere(region, isNight)`.
  - Restricted snow particle rendering in `src/components/WavelandCanvas.tsx` strictly to `snow_country` (never on Home Island in Trinidad).
  - Restored matching ambient audio soundscapes in `src/lib/ambientAudio.ts` and descriptive sound cues in `server/awareness.js`.
- **How to prevent next time**:
  - Assert every `WORLD_PLACE_LIST` entry resolves to its intended `WorldRegion` and renders a non-empty 3D group in smoke checks.

---

## 3. Pico Perching Jitter & Glitch
- **Problem**: Pico (the yellow keskidee bird friend) jittered rapidly between flying and resting when hovering near Cappy's head or back perch anchor.
- **Cause**: Two issues combined:
  1. Single-threshold distance checks caused rapid oscillation between flight and perch states right at the boundary.
  2. Reading perch anchors out of sync with Cappy's pose update introduced 1-frame lag, producing visible wobble while resting.
- **Solution**:
  - Added clean flight-to-perch **hysteresis** in `src/lib/buildHomeAndFriend.ts` (line 504): start flying only when distance `> 1.4m`, land smoothly only when `< 0.45m`.
  - Read exact live `head` and `back` perch anchor world positions immediately **after** Cappy's pose update in `src/components/WavelandCanvas.tsx` (line 2769) for zero-lag motionless locking when `behavior === 'perched_head' || behavior === 'perched_back'`.
- **How to prevent next time**:
  - Always use separate enter/exit thresholds (hysteresis) for spatial state transitions in 3D animation loops.
  - Sample attached/perched child anchors strictly after parent bone/pose transforms have updated for the current frame.

---

## 4. Fake `Math.random()` Art & Behavior Log Spam
- **Problem**: Earlier builds risked polluting Cappy's Art Gallery and Admin Behavior Log with synthetic/random entries (`Math.random()` tick spawners, fake `coinsSaved`, or invented `moderateScore` values).
- **Cause**: Auto-triggering creative or behavioral logs inside tick loops or UI fallbacks creates illusionary progress that does not reflect real decisions made by Cappy.
- **Solution**:
  - Removed fake random art spawners; art pieces are now created **only** when Cappy explicitly invokes the `create_art` tool at Home Island (`server/worldTools.js` + `server/brain.js#recordArtPiece`).
  - Built `server/cityChoices.js` with **zero** `Math.random()` calls and real deterministic coin arithmetic (`coinsBefore`, `coinsSpent`, `coinsSaved`, `coinsAfter`). Every `behaviorChoicesLog` entry is appended strictly when Cappy chooses an option via `city_choice`.
  - Built `src/lib/buildArtStudio.ts` with deterministic color hashing (`hashColor`) and **zero** `Math.random()` calls.
  - Note: remaining `Math.random()` calls in the project are strictly limited to cosmetic visual particle scatter (rain/snow positions in `WavelandCanvas.tsx`, white noise audio buffer in `ambientAudio.ts`) and random ID suffixes (`brain.js`, `npcEngine.js`).
- **How to prevent next time**:
  - Run `grep -n "Math\.random("` on gameplay/behavior/art/economy modules during verification.
  - Enforce empty honest states in the UI when Cappy has not yet made a choice or art piece (`"No real City Life choices recorded yet."`, `"No art pieces created yet."`).

---

## 5. State Not Persisted & Missing from `/api/state`
- **Problem**: New fields—`passports`, `souvenirs`, `travelJournal`, `jetLagged`, `artPieces`, `artStudio`, `museumGallery`, `cityChoices`, `behaviorChoicesLog`, `coins`, and `npcKnowledge`—were either dropped on server reload (`boot()`) or omitted from `/api/state` (`getPublicState()`).
- **Cause**: `server/brain.js` merged loaded JSON from the `memory` branch selectively onto `defaults`, so any newly introduced state key that wasn't explicitly hydrated on boot or returned inside `getPublicState()` reset silently on restart.
- **Solution**:
  - Added explicit hydration + safe shape normalization for every field in `server/brain.js` boot loading (lines 250–305): `passports`, `souvenirs`, `travelJournal`, `jetLagged`, `fullBelly`, `missedLastTrain`, `slowUntilMs`, `lastBuskAtMs`, `artStudio` (locked to `location: 'mango_tree'`), `artPieces`, `museumGallery`, `cityChoices`, `behaviorChoicesLog`, `npcKnowledge`, and `coins`.
  - Added matching defaults inside `createInitialState()` in `server/needs.js`.
  - Exposed public fields cleanly inside `getPublicState(role)` in `server/brain.js` while strictly gating private moderator fields (`behaviorChoicesLog`, `moderationTrend`, `npcDiscovery`) to `isAdmin ? ... : undefined`.
- **How to prevent next time**:
  - Whenever adding a state field, update all 4 sites together: (1) `createInitialState()` in `server/needs.js`, (2) boot hydration in `server/brain.js`, (3) `getPublicState(role)` in `server/brain.js`, and (4) TypeScript `BackendState` in `src/App.tsx`.

---

## 6. Travel Arrival Bugs (Foreign Stamp on Home, Souvenir Duplication, Jet Lag Never Clearing)
- **Problem**:
  1. Returning to Home Island risked issuing a foreign passport stamp.
  2. Souvenirs could duplicate per venue/spot inside the same country instead of capping at 1 per country.
  3. `jetLagged` turned `true` on long trips and never cleared after resting or sleeping.
- **Cause**: Arrival logic in `syncTravelProgress()` lacked region-boundary checks (`destRegion !== 'island'`, `crossedRegion`), deduplicated souvenirs by `placeId` instead of `country`, and had no recovery condition tied to sleep/rest energy.
- **Solution** (verified in `server/brain.js` lines 615–680 & line 3067):
  - **Passport stamps**: Added only when `destRegion !== 'island'` and `!this.state.passports.some((p) => p.placeId === destId)`.
  - **Souvenirs**: Added only when `destRegion !== 'island'` and deduplicated by country (`!this.state.souvenirs.some((s) => s.country === countryName)`), guaranteeing max 1 souvenir per country.
  - **Travel Journal**: Appended only when `crossedRegion` is true.
  - **Jet Lag**: Set `jetLagged = true` (and `energy -= 0.18`) only on real cross-region journeys; automatically clears in `server/brain.js` line 3067 when `(category === 'sleep' || category === 'rest') && needs.energy >= 0.72`.
  - **Got-home timestamp**: When arriving back on Home Island (`destRegion === 'island'`), updates the latest unresolved `behaviorChoicesLog` entry's `gotHomeTime` and clears `missedLastTrain`.
- **How to prevent next time**:
  - Smoke-test full round trips (`island -> city -> island`, `city_streets -> city_shops`, `frosthaven`) and assert stamps, souvenirs, and jet lag transitions.

---

## 7. Sound Control Buried & Audio Too Quiet
- **Problem**: The ambient sound On/Off toggle was difficult to find and procedural soundscapes were too quiet when turned on.
- **Cause**: The audio button sat tucked inside a dock panel rather than the persistent header, and `masterGain` ran too low to hear gentle ocean/wind/city beds clearly.
- **Solution**:
  - Kept the sound engine in `src/lib/ambientAudio.ts` with smooth Web Audio gain ramping to `0.55` (`this.masterGain.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.35)`).
  - Kept distinct ambient profiles per `WorldRegion` (`island`, `city`, `beach_country`, `mountain_country`, `snow_country`) plus transit chimes.
  - Surfaced Sound On/Off cleanly in the top header UI in `src/App.tsx`.
- **How to prevent next time**:
  - Keep global audio toggles in the persistent header bar and check audible gain levels across desktop and mobile speakers.

---

## 8. Free Spoilers Leaking Busking Before Discovery
- **Problem**: During implementation of City Life Coins & Busker Corner, `server/gemini.js`, `server/cityChoices.js`, and `server/awareness.js` previously hinted directly at `busk_music` (`+6 coins`), which bypassed the intended discovery mechanic where Cappy must talk to **Busker Leo** (or ask for help) to learn busking exists.
- **Cause**: Economy helper text and the static system prompt documented `busk_music` globally instead of gating knowledge behind `state.npcKnowledge.buskingDiscovery`.
- **Solution**:
  - Removed all `busk_music` mentions from `server/gemini.js` (`SYSTEM_PROMPT_TEMPLATE`) and `server/cityChoices.js` insufficient-coin error messages.
  - Added `buskingDiscovery` tracking (`'never_learned' | 'learned_from_busker' | 'learned_on_own'`) inside `server/npcEngine.js` (`ensureNpcKnowledge`).
  - Gated `busk_music` in `server/worldTools.js` and `earnCoinsAtBusker()` in `server/cityChoices.js` so it returns `busking_not_discovered_yet` until Cappy learns it.
  - Gated `awareness.low_coins_note` in `server/awareness.js` so unlearned Cappy receives no spoiler, while learned Cappy remembers what he discovered.
- **How to prevent next time**:
  - Add automated grep checks verifying unlearned mechanics never appear in static prompts, and test both pre-discovery (blocked) and post-discovery (unlocked) states in smoke tests.

---

## 9. `create_art` Allowed Mid-Transit / Mismatched Home-Island Checks
- **Problem**: `server/worldTools.js` previously allowed `create_art` on Home Island without checking `state.travel?.active`, while `server/brain.js#recordArtPiece` only checked `state.place === 'mango_tree'` (stricter than `worldTools.js`).
- **Cause**: Validation logic diverged between the tool gatekeeper (`worldTools.js`) and the brain recorder (`brain.js`).
- **Solution**:
  - Added `state.travel?.active` check to `create_art` in `server/worldTools.js`.
  - Aligned `server/brain.js#recordArtPiece` to accept any Home Island spot (walking/placing Cappy at `mango_tree` when creating) while strictly rejecting all travel regions and active transit.
  - Added `syncMuseumGallery()` so `museumGallery.items` and `museumGallery.shelvesCount = Math.max(4, Math.ceil(museumItems.length / 2) * 2)` stay in sync whenever art is created or moved via `place_art`.
- **How to prevent next time**:
  - Test tool calls across all boundary states (Home Island, City Life, other countries, active transit) against both `executeWorldTool` and `CappyBrain`.

---

## 10. `@google/genai` Dependency vs Server-Side REST Pattern
- **Problem**: The root `package.json` includes `@google/genai` (template dependency), which risks causing backend crashes or bloat if imported inside `server/*.js` when deploying the standalone Express server (`server/package.json` only lists `express`).
- **Cause**: Root Vite template bundles extra packages not installed in `server/package.json`.
- **Solution**:
  - Verified zero `@google/genai` imports anywhere in `server/` or `src/`.
  - Implemented all LLM calls (`server/llm.js`), vision/audio media ingestion (`server/mediaPipeline.js`), and Gemini calls exclusively via native Node `fetch` + `GEMINI_API_KEY`.
- **How to prevent next time**:
  - Run `grep -rn "@google/genai" server/ src/` during every audit/verification pass.

---

## 11. Other Audit Notes Found in Files
- **Smoke test mock gap (`CappyBrain.getPublicState`)**: Calling `getPublicState()` on a partial manual mock object crashed on missing `counters.totalTicks` and `sleep.lastDream`. Always initialize test state via `createInitialState()` from `server/needs.js`.
- **Duplicate admin/guest route discipline**: All moderator-only routes (`/api/want-done`, `/api/ask-draft`, `/api/ask-status`, `/api/want-undo`, `/api/admin/*`, `/api/provider`, `/api/suggest-visit`, `/api/travel`, `/api/city/taxi`, `/api/proposal`, `/api/refill-bowl`, `/api/save`) are protected by `requireAdmin` in `server/server.js`.
- **Persistence safety stop**: `server/memory.js` explicitly throws if `MEMORY_BRANCH === MAIN_BRANCH` (`main`) so diary/state commits never trigger an infinite Render redeploy loop.
- **No `.git` repo in container**: Because the runtime workspace lacks `.git`, historical diffs cannot be inspected via `git log`; audits must inspect live source files directly and verify invariants programmatically.
