# Project Status

**Last updated:** 2026-12-16
**Phase:** 3, Fruit Collection & Evolution. **Complete; awaiting owner review.**
Phases 1 and 2 are approved. No Phase 4 work (AI, Crown Rush, timer, leaderboard, combat,
abilities, shop, coins, ads, SDK, maps) has started.

Git: Phase 2 was committed as a checkpoint (`84c618e`) before Phase 3 began, without the new
`images/Phase3-images/` folder. The Phase 3 changes are left uncommitted for review with
`git diff` / `git status`.

---

## 1. Phase 3 deliverables

| Requirement | Status | Where / notes |
| --- | --- | --- |
| Reviewed all references incl. 14 Phase 3 PNGs + `README.txt` | ✅ | `ART_DIRECTION.md` §9 |
| Cherry preserved | ✅ | Ported to the shared rig unchanged. Its 40 meshes were compared with the Phase 2 build: identical geometry and materials (only the live-animated mouth strips differ, by design) |
| Strawberry, Orange, Mango, Pineapple, King Watermelon | ✅ | `src/characters/fruits.ts`: own body shapes, procedural skins (seeds + pits, peel pores, gradient, diamond scales, stripes), calyx/stems/leaves/leaf crown; the King has a jewelled gold crown, velvet cape with ermine trim and a gold chain |
| Full animation set on every fruit | ✅ | Shared `FruitCharacter`: breathing, blinking, gaze, walk bounce, squash & stretch, turning lean, hop/landing, stem/leaf spring, plus a new **cheer** on pickup; cape flutter for the King |
| Collectibles (5 fruits + rare golden) | ✅ | `src/gameplay/Collectibles.ts`: instanced miniatures reusing the character shapes and skins, bob/spin, glow ring and soft shadow |
| Valid, reachable spawns; controlled respawn; pooling/instancing | ✅ | 360 points validated against the collision world (trees, rocks, bushes, props, water except the bridge, boundary, crown cushion); 40 slots; respawn after 4–8 s, ≥ 9 m from the player; nothing allocated after load |
| Centralised XP/evolution config with the brief's thresholds | ✅ | `src/gameplay/Evolution.ts` (0 / 50 / 125 / 250 / 450 / 750) |
| Each evolution changes model, size, movement stats, pickup radius, collision radius, camera distance, fruit indicator | ✅ | `Game.applyStage`, `PlayerAvatar.setStage`, `FollowCamera.setStageFraming` |
| Collection feedback | ✅ | Pop animation, juice droplets + sparkles, floating "+XP", character cheer, animated XP bar pulse, counter bump, procedural pickup sound (pitch rises with fruit value; golden arpeggio) on the SFX volume |
| Evolution animation | ✅ | 1.3 s: anticipation (squash, wobble, soft gold glow, sparkles spiralling in) → pop into the next fruit with a burst and ground ring → banner with the new fruit's name and stage; camera eases to the new framing; player keeps control. Reduce Motion: 0.7 s, no shake, fewer particles |
| Final royal evolution | ✅ | Crown drops on, cape unfurls, fanfare, gold/red confetti, "KING FRUIT!" celebration, then subtle golden motes; play continues (no victory condition) |
| HUD | ✅ | Current fruit portrait + name, level star, XP bar with "x / y XP" and the next fruit's portrait ("Max" crown at the end), fruits collected, pause. No timers, opponents, leaderboards or abilities shown |
| Session management | ✅ | Play/Restart start fresh (XP, stage, model, stats, deterministic collectible layout, counters, effects); Main Menu restores the cherry mascot; pause freezes collectibles, evolution, particles and HUD timers |
| Performance work | ✅ | See §3: Medium frame cost −25% |
| Screenshots in `screenshots/phase-3/` | ✅ | 32 PNGs (+ regression folders) |
| Docs updated | ✅ | PROJECT_STATUS, ART_DIRECTION §9, GAME_DESIGN §2c, ROADMAP, README, AGENTS, ASSET_LICENSES |

### Changes to existing Phase 1 / Phase 2 behaviour

- **Rendering:** tree fruit is now merged per spatial chunk (one draw call per chunk, culled with
  the chunk) instead of five always-drawn instanced meshes, and **Medium no longer casts shadows
  from the small hanging fruit** (Low never did; High still does). Visual difference is hard to
  see (compared side by side in `screenshots/phase-3/regression-world-*`).
- **Area title subtitle** now reads "Collect fruit to grow into the King!".
- **The HUD** grew the XP bar and fruit counter (Phase 2 had only the fruit badge and pause).
- **Character code:** `CherryCharacter` became the shared `FruitCharacter` + `cherryDesign()`;
  `CharacterController` tuning is per instance; `FollowCamera` has stage framing.
- **Menu background** now also shows floating collectible fruit around the plaza.
- Debug-only hooks were added for tests and screenshots (`debugSetStage`, `debugIntent`,
  `debugPhoto`, `collectibles.debugArrange`); they are reachable only through `?debug`.

---

## 2. Testing actually performed (2026-12-16)

macOS, Google Chrome (headless, GPU via ANGLE/Metal) via `playwright-core`; phone sizes are
Chrome device emulation with touch. **No real phone or tablet was used.**

| Check | Result |
| --- | --- |
| `npm run build` | ✅ JS 233 kB (75 kB gzipped) + three.js 769 kB (194 kB gzipped) + CSS 54 kB (12 kB gzipped); `dist/` 1.3 MB |
| `npm run test:physics` (Phase 1) | ✅ 11/11 |
| `npm run test:touch` | ✅ 7/7 (5 original + joystick and Hop with King Watermelon) |
| `npm run test:ui` (Phase 2) | ✅ 40/40 |
| `npm run test:gameplay` (new) | ✅ 21/21 |
| Screenshots (`shots:p3`, Phase 2 UI regression, Phase 1 orchard regression) | ✅ reviewed; 0 console warnings/errors |

**`test:gameplay` covers:** all 360 spawn points free of obstacles/water/boundary; every active fruit
on a validated point; no collection in the menu; collection by real keyboard movement; XP = sum of
collected values and the HUD counter matches; respawn restores the active count; **a complete
progression Cherry → Strawberry → Orange → Mango → Pineapple → King Watermelon** by collecting
(71 fruits, stages advance one at a time and in order; after each, exactly one model attached and
the stage's collision radius, speed and scale applied); King crown visible, HUD at max, camera
pulled back; the King crosses the bridge and climbs the platform; pausing mid-evolution freezes the
timeline, collectible animation and particles, and resuming completes it; Restart resets XP,
stage, model, radius, HUD and reproduces the same fresh fruit layout; Main Menu restores the cherry;
4 full cycles (collect, royal evolution, restart, menu) with no growth in listeners (71), DOM nodes
(680), scene objects (292), geometries (182), textures (43), programs (108); heap 54.5 → 54.6 MB;
no runtime errors or WebGL warnings.

**Bugs found by testing and fixed:** the fresh fruit layout after Restart depended on the previous
session (non-deterministic spacing check); the golden-fruit instance buffer could be overrun by a
debug arrangement (WebGL warning); the evolution glow read as a hard soap bubble; the strawberry's
calyx sat in a crater below its shoulders (invisible from the front); the King looked like a red
bucket from behind (cape too high and wide); the celebration title covered the King on desktop and
phone landscape and overlapped the XP row in portrait; the Mango portrait read as an orange;
"Stage 4 of 6" wrapped on phones; juice droplets were too small to see at gameplay distance.

### Progression pacing (`npm run balance`, real time)

A bot steering straight to the nearest fruit (real controller and collision):

| Run | Strawberry | Orange | Mango | Pineapple | King | Fruits |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 12 s | 24 s | 37 s | 90 s | **151 s** | 80 |
| 2 | 9 s | 28 s | 45 s | 69 s | **119 s** | 71 |

Tuning applied after the first measurements (King in 108–132 s): 46 → 40 fruits on the map,
golden fruit 60 → 40 XP and 8% → 6% chance. The bot is near-optimal; human players who explore
should take roughly 3–5 minutes (an estimate, not measured with people).

---

## 3. Performance (Phase 2 checkpoint vs Phase 3, `scripts/perf-check.mjs`)

Triangles / draw calls per frame at the same camera spots (shadow pass included):

| Tier (1280×720) | Spot | Phase 2 | Phase 3 (Cherry) | Phase 3 (King) |
| --- | --- | --- | --- | --- |
| Low | plaza | 1,013k / 217 | 926k / 232 | 1,036k / 274 |
| Medium | plaza | 1,414k / 241 | **1,065k / 251** | 1,180k / 281 |
| Medium | orchard | 1,301k / 162 | 956k / 172 | 998k / 190 |
| Medium | main menu | 1,412k / 242 | 1,063k / 252 | — |
| High | plaza | 1,819k / 239 | 1,669k / 256 | 1,798k / 301 |
| Phone emulation (Medium) | plaza | 1,358k / 217 | 1,000k / 223 | 1,065k / 266 |

- Medium: **−25% triangles** with Phase 3 content (collectibles ~40k, effects, one active fruit).
  Where it came from: tree fruit was ~37% of the frame (always drawn twice, incl. shadows).
- King Watermelon costs ~+110k triangles and ~+30 draw calls over the cherry (crown, cape, trim);
  the crown and jewellery were merged per material (−15 draw calls).
- Draw calls: +10 to +16 with the cherry (collectibles: 2 per kind + shadow + glow; particles: 2).
- Memory: geometries 161 → 174 (224 with the King's parts uploaded), textures 33 → 40, shader
  programs 85 → 103, JS heap ~35 → ~53 MB (all six characters and their textures stay resident so
  evolutions never hitch; stable across sessions).
- Load to menu: ~1.8 s → ~2.0 s (Medium), ~1.9 → ~2.3 s (High), measured on this Mac.
- Paused: 0 frames rendered.
- Frame times were 16.7 ms average, 16.8 ms p95 everywhere: this Mac is capped at 60 Hz, so this
  only shows there were no drops. **It says nothing about phone performance.**

---

## 4. Known bugs and limitations

- **No real-device testing** (phones/tablets emulated only); Safari and Firefox untested.
- Frame budget on real mid/low-end phones is unknown; Medium is now ~1.0–1.2M triangles.
- The bot estimate of pacing is not a substitute for playtesting with people.
- Audio is synthesised; it was not listened to during headless tests (code paths only). No music yet.
- From some angles the King's cape front edges are seen as narrow white fur strips at his sides.
- The chain across the King's belly can read a little like a belt from straight in front.
- The evolution glow and sparkles are additive and can look stronger against very bright cobbles.
- The near-camera grass under the menu column is still soft (Phase 2 limitation).
- Phase 1 limitations remain (foliage fade dither, upright fallen cherries, rectangular banner
  shadows).

## 5. How to review

```bash
npm install
npm run dev            # http://localhost:5173  (?debug for the FPS overlay)
npm test               # physics 11 + touch 7 + UI 40 + gameplay 21 (dev server running)
npm run shots:p3       # regenerate screenshots/phase-3/
npm run balance        # ~2–3 minute pacing bot
```

Play from the menu, collect fruit (watch the XP bar and the next-fruit icon), evolve through all six
stages, and keep exploring as King Watermelon. Try pausing during an evolution, Restart, and Main
Menu. Turn on Reduce Motion in Settings to see the calmer evolution.
