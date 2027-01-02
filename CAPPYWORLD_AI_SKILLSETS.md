# CAPPYLORD / CappyWorld — AI Skillsets & Architectural Lessons

> Reusable engineering patterns extracted directly from building and auditing CappyWorld.
> Only principles backed by real implementations in this repository are included.

---

## 1. Building a Living AI Character with Location Awareness & Real Travel Time
- **Grounded spatial state beats generic roleplay**: `server/awareness.js` feeds Cappy exact coordinates, heading, ground type, nearby objects, sounds, Trinidad time/weather, doors, coin balance, jet lag, fullness, and nearby people/friends on every tick.
- **No teleportation creates real stakes**: Enforcing 2–3 minute journeys (`server/brain.js#syncTravelProgress`) with mid-transit tool locks (`IN_TRANSIT_ALLOWED` in `server/worldTools.js`) makes leaving Home Island meaningful—visitors can literally watch him commute onboard before he lands.
- **Region-strict spatial identity**: Separate `WorldRegion` values (`island`, `city`, `beach_country`, `mountain_country`, `snow_country`) ensure weather particles (snow strictly in `frosthaven`), ambient soundscapes (`src/lib/ambientAudio.ts`), and location-bound buildings (Art Studio exclusively at Palm Grove) never bleed across places.

## 2. Avoiding Fake Data & `Math.random()` Spam in Behavior Logs
- **Event-driven logging only**: `server/cityChoices.js` appends to `behaviorChoicesLog` strictly when Cappy chooses an action via `city_choice`, and `server/brain.js#recordArtPiece` records art strictly when Cappy invokes `create_art`.
- **Deterministic trends & visuals**: `computeModerationTrend()` computes early-vs-recent averages purely from real records (returning `'gathering'` until `>= 4` choices exist), and `src/lib/buildArtStudio.ts` uses deterministic string hashing (`hashColor`) for piece visuals instead of `Math.random()`.
- **Honest empty states**: UI cards explicitly show when nothing has happened yet instead of seeding fake sample data.
- **Verification rule**: Grep gameplay/economy/art modules for `Math.random(` as part of routine checks.

## 3. Keeping Admin-Only Data Strictly Separate from Visitor-Visible Data
- **Server-side projection, never client-side hiding**: `CappyBrain.getPublicState(role)` (`server/brain.js`) sets `behaviorChoicesLog`, `moderationTrend`, and `npcDiscovery` to `undefined` for `guest` requests so private moderator data never leaves the server.
- **Consistent auth middleware**: `requireAdmin` wraps every mutating/private endpoint in `server/server.js` (`/api/admin/*`, `/api/want-*`, `/api/ask-*`, `/api/provider`, `/api/travel`, `/api/proposal`, `/api/save`, `/api/refill-bowl`).
- **Prompt isolation**: Private moderator logs (like moderation score trends and ignored-NPC tracking) are never passed into `server/gemini.js` or `server/awareness.js`, keeping the character authentic and un-coached.

## 4. Hardcoded NPCs That Plant Discovery & Self-Awareness Without Direct Spoilers
- **Modular brain-swappable design**: `server/npcEngine.js` tags every NPC with `brainType: 'hardcoded_loop' | 'llm'` and isolates generation behind a single helper so individual NPCs can upgrade to real LLM brains later without touching `brain.js`, UI, or Three.js.
- **Show patterns, never tell the punchline**: Passing factual repetition counts (`times_you_heard_this_exact_line`) lets Cappy notice loops naturally over time without ever telling him "NPCs are scripts."
- **Hide knowledge inside optional dialogue**: Every human NPC holds 1 useful `teachLine`. Ignoring them yields zero hints. Crucially, the **static system prompt** (`server/gemini.js`) and error messages (`server/cityChoices.js`) must NOT spoil unlearned mechanics (like `busk_music`), and tool guards (`server/worldTools.js`) enforce discovery (`buskingDiscovery !== 'never_learned'`) before unlocking the action.
- **Contextual escalation**: **Busker Leo** plants the idea casually when Cappy has coins, and nudges gently only when Cappy is low on coins (`< 10`) in City AND chooses to talk to him.

## 5. Natural Consequences Instead of Punishments
- **Physical & economic cause-and-effect**:
  - Partying late / dancing all night -> real coin cost + energy drop + `jetLagged` + temporary slowdown (`slowUntilMs`).
  - Staying past the last train -> `missedLastTrain` + 12-coin taxi surcharge instead of 4.
  - Overeating street food -> `fullBelly` + energy drop + slowdown.
  - Overspending in shops -> real coin depletion that can block buying a ticket home (8/10/14 coins).
- **No scolding or game-over screens**: Cappy simply feels the state in `awareness` and his own Talk responses, and recovers naturally through rest/sleep (`energy >= 0.72` clears jet lag) or discovering honest income.

## 6. Auditing a Project Without `.git` History
- **Inspect live files as the source of truth**: When `.git` is absent, run targeted `grep` patterns and read critical modules directly (`package.json`, `server/server.js`, `server/brain.js`, `server/needs.js`, `server/worldTools.js`, `server/awareness.js`, `server/gemini.js`, `src/lib/worldData.ts`, `src/App.tsx`).
- **Verify all 4 persistence layers together**: For every stateful feature, confirm it exists in (1) `createInitialState()`, (2) boot hydration, (3) `getPublicState(role)`, and (4) frontend TypeScript types.
- **Smoke-test boundaries via Node ESM**: Run lightweight `node --input-type=module` scripts importing real server modules directly with `createInitialState()` to prove invariants (e.g., blocked abroad, blocked pre-discovery, coin math, guest data redaction, `shelvesCount` scaling).

## 7. Checkpointing & Protecting Against Lower-Model Simplification
- **One vertical slice at a time**: Never combine multi-feature restorations into one giant edit. Finish, compile, lint, syntax-check, and smoke-test Step 1 before touching Step 2.
- **Explicit keep-lists & regression checks**: Run `compile_applet`, `lint_applet` (`tsc --noEmit`), `node --check server/*.js`, and targeted grep checks (e.g., zero `@google/genai` imports in `server/` and `src/`, zero prompt spoilers for unlearned mechanics) at every checkpoint.
- **Atomic safe persistence**: Isolate runtime state writes onto a dedicated `memory` branch (`server/memory.js`) with a hard guard against targeting `main`, preventing accidental redeploy loops.

## 8. Letting the Character Choose His Own Art, Placement & Future Business
- **Tools describe capability, never mandate content**: `create_art` accepts Cappy's own chosen `name`, `medium`, `surface`, `tools`, `inspired_by`, `mood`, and `placement` (`museum` vs `doorstep`). The code never auto-picks subjects or forces placement.
- **Gentle nudges over forced moves**: Leaving a piece on `doorstep` renders it visibly outside Home's front door and surfaces only a mild reflective question (`"Shouldn't you put that in your museum?"`); moving it happens only if Cappy calls `place_art`.
- **Dynamic world growth mirrors real output**: In `src/lib/buildArtStudio.ts`, gallery pedestals scale strictly from saved museum pieces (`Math.max(4, Math.ceil(museumItems.length / 2) * 2)`)—never pre-filled with fake art.
- **Same pattern for future business**: Keep inventory, pricing, and craft selection owned by Cappy's tool choices rather than hardcoded storefronts.

## 9. 3D Animation Stability & Standalone Backend Discipline
- **Hysteresis + post-pose anchor reads**: Prevent pet/bird perching jitter by splitting flight-enter (`> 1.4m`) vs land (`< 0.45m`) thresholds (`src/lib/buildHomeAndFriend.ts`) and sampling parent anchors after pose updates (`src/components/WavelandCanvas.tsx`).
- **Zero-extra-SDK REST integration**: Calling Gemini text/vision/audio via native Node `fetch` + `GEMINI_API_KEY` keeps `server/package.json` minimal (`express` only) and avoids deployment dependency mismatches.
- **Separate media-to-text bridge**: Converting images/audio into permanent searchable text descriptions (`server/mediaPipeline.js`) keeps Cappy's memory compact, queryable, and usable across model swaps.
