# AGENTS.md: Working on King Fruit: Crown Rush

Guidance for any developer or AI coding agent contributing to this repository.

## Ground rules

1. **Never modify, move or delete `images/`.** It holds the owner's art references. They are
   inspiration only and must never be imported, copied into `public/`, or shipped.
2. **Visual quality over feature count.** Read [ART_DIRECTION.md](ART_DIRECTION.md) before touching
   anything visible. No flat colours, no low-poly facets, no harsh lighting, no generic UI.
3. **No paid assets, APIs or backends.** Prefer procedural generation. Any external asset must be
   CC0/MIT/OFL-class and recorded in [ASSET_LICENSES.md](ASSET_LICENSES.md).
4. **Stay within the current phase.** Check [ROADMAP.md](ROADMAP.md) and stop for owner review at
   the end of each phase. Don't implement later-phase systems early.
5. **Verify visually.** Run the game and look at real screenshots before claiming a visual change
   works. Don't claim testing you didn't do.
6. **Keep [PROJECT_STATUS.md](PROJECT_STATUS.md) current** at the end of every work session.

## Commands

```bash
npm run dev                      # dev server on :5173
npm run typecheck                # tsc --noEmit
npm run build                    # typecheck + production bundle (dist/)
npm run shots                    # gameplay screenshots (needs dev server); --only a,b  --quality low  --no-mobile
npm run shots:ui                 # UI screenshots on 6 devices -> screenshots/phase-2/; --only desktop,phone-portrait
npm test                         # physics + touch + UI + gameplay checks (needs dev server)
npm run shots:p3                 # Phase 3 screenshots (stages, collectibles, effects, royal evolution)
npm run shots:p4                 # Phase 4 screenshots (crowd, power-ups, absorption, crown, results)
npm run test:match               # Phase 4 match/AI/crown/results checks (part of npm test)
npm run sim -- --seeds 1,2,3     # seeded whole-match simulations (balance data; automated, not playtests)
npm run test:progression         # Phase 5 saves/coins/shop/achievements/fairness checks (part of npm test)
npm run shots:p5                 # Phase 5 screenshots (wardrobe, sets, trophies, rewards, cosmetics catalogue)
npm run test:qa                  # Phase 6 QA (buttons, fruits, full match, audio, adaptive quality, sizes, WebKit)
npm run balance                  # real-time pacing bot
node scripts/perf-check.mjs      # draw calls / triangles / frame times (menu, gameplay, crowd of Kings, paused); --uncapped
```

The test scripts use `playwright-core` with `channel: 'chrome'`, so they need Google Chrome
installed locally. They rely on the `?debug` hook (`window.__kf.game`).

## Architecture

```
Game (core/Game.ts)       flow state machine: loading → menu (⇄ wardrobe) → starting → countdown → playing ⇄ paused → results
 ├─ SettingsStore / ProfileStore (core/Settings.ts)  LocalStorage, validated, observable
 ├─ AudioManager      Web Audio buses; procedural UI sounds (buttons carry data-sound)
 ├─ UI (ui/)          LoadingScreen, MainMenu, GameHud, PauseMenu, SettingsPanel, ComingSoonPanel, Veil
 │                    built once, shown/hidden by class; Modal is the shared panel shell
 ├─ MenuShot          menu hero-shot camera, blended into FollowCamera on Play
 ├─ GameRenderer      WebGL renderer, shadows, EffectComposer (bloom → grade → output)
 ├─ FruitParadise     builds the world in staged steps (loading progress), owns CollisionWorld
 │   ├─ WorldLayout   *single source of truth*: paths, pond SDF, bridge, platform, ground height
 │   ├─ Placement     deterministic scatter plan (trees, bushes, rocks, flower patches)
 │   └─ builders      Terrain, Paths, Trees, Flora, Rocks, Pond, Bridge, RoyalPlatform, Sky, Ambient
 ├─ PlayerAvatar      the six FruitCharacters (built at load); only the active one is in the scene
 │   └─ FruitCharacter  shared rig + procedural animation, driven by a FruitDesign (characters/fruits.ts)
 ├─ CharacterController  kinematic motor: input → velocity → collisions → ground height (per-stage tuning)
 ├─ Progression / STAGES / COLLECTIBLES (gameplay/Evolution.ts)  all balance numbers in one place
 ├─ Collectibles      instanced fruit, validated spawn points, respawn loop
 ├─ EvolutionSequence anticipation → swap → settle, on game time
 ├─ Effects           pooled particles (2 draw calls), glow orb, ground ring
 ├─ Match (gameplay/Match.ts)  Phase 4 controller: idle → countdown → active → ended (once);
 │   │                 participants (player + bots), absorption, power-ups, crown, ranking
 │   ├─ MatchConfig   *all* Phase 4 rules and numbers (match, absorption, crown, power-ups, AI)
 │   ├─ Participant   shared player/bot record (progression, power timers, stats, protection)
 │   ├─ BotBrain      AI: staggered thinking, personalities, probe steering, pond routing, stuck escape
 │   ├─ PowerUps      4 procedural pickups, pooled slots
 │   └─ CrownObjective  the Golden Crown (beam, descent, held aura); separate from the King's crown
 ├─ BotVisuals        near bots: pooled full rigs per stage; far bots: instanced baked statues
 ├─ ProfileStore (progression/Profile.ts)  Phase 5 saves: coins, cosmetics, achievements, stats, bests
 │   └─ Catalog       *all* cosmetics, sets, coin rules, achievements and personal-best definitions
 ├─ Accessories (characters/)  procedural cosmetics fitted to each fruit; worn via PlayerAvatar.setLoadout
 ├─ Wardrobe / TrophiesPanel (ui/)  shop with live 3D preview (MenuShot 'wardrobe' framing); achievements & records
 ├─ MatchHud / ResultsScreen (ui/)  timer, crown objective, rank + board, power slots, tags, results
 ├─ FollowCamera      third-person camera
 ├─ Input             keyboard, pointer orbit, VirtualJoystick, hop button
 └─ Hud               DOM overlay
```

Key conventions:

- **+Y up; the default camera looks toward -Z.** The platform is at the origin and the player spawns
  on the south path (+Z).
- **Gameplay and visuals share the same functions.** If you move a path or the pond, change
  `WorldLayout.ts` only; terrain, paths, water, placement and collisions all follow.
- **Determinism.** All scatter uses the seeded `Rng` (`utils/random.ts`). Don't use `Math.random()`
  for world layout (it's fine for cosmetic animation timing).
- **Draw-call discipline.** Static scenery is merged per material (and per spatial chunk for trees);
  repeated small things use `InstancedMesh`. Merged geometry must go through `prepForMerge`
  (position/normal/color/aWind) so attribute sets match.
- **Shader patches, not custom materials.** Extend built-in materials through
  `materials/ShaderPatches.ts` (`applyWind`, `applyRimLight`, `applySoftBottomShade`,
  `applyOcclusionFade`) so lighting, shadows and fog keep working. Shared animated uniforms live in
  `core/GlobalUniforms.ts`.
- **Quality tiers** (`core/Quality.ts`) control every density and budget. New systems must read
  their counts from `QualitySettings`.
- **One loop, one scene, screens built once.** The menu is the live world seen through
  `MenuShot`; never add a second renderer, scene or `requestAnimationFrame` loop. UI screens are
  created in `Game`'s constructor and only shown/hidden; Restart and Main Menu reuse every object
  (`resetSession`). `npm run test:ui` fails if listeners, DOM nodes, scene objects or GPU
  resources grow across cycles.
- **Input is gated by flow state.** `Input.setEnabled(state === 'playing')`; entering `playing`
  blurs focused buttons so Space can't click them. Paused frames are not rendered.
- **UI style.** Use the tokens in `styles/tokens.css` and the `button()` / `Modal` helpers. No
  `backdrop-filter`. Animate only `transform`/`opacity`, and never inside the filtered logo SVG.
  Don't show numbers for systems that don't exist yet; mark future features "coming soon".
- **Gameplay runs on game time.** Collectibles, evolutions, effects and HUD feedback timers advance
  inside `Game.tick`, so pause freezes them; `resetSession` resets every gameplay system. Don't use
  `setTimeout` for gameplay timing.
- **Balance lives in `gameplay/Evolution.ts`.** Spawn counts must not depend on the quality tier.
- **Framerate independence.** Use `damp`, `dampAngle` and `stepSpring` from `utils/math.ts`; never
  per-frame lerp constants.
- **Phase 4: same rules for everyone.** Bots go through the same `Match` code as the player (same
  controller, stage stats, fruit, XP, power-ups, absorption and crown rules). Don't give the AI
  hidden XP, extra speed, teleports or knowledge beyond its perception radius; `match-check`
  verifies each bot's XP against its event ledger.
- **Phase 6: audio and adaptive quality.** Music lives in `audio/Music.ts` (note patterns +
  small synths on the music bus; a look-ahead scheduler on the audio clock is the one allowed
  `setInterval`). Never add audio files without recording them in ASSET_LICENSES. New effects must
  use the pooled particles / rings in `Effects` and respect `density` and `reduceMotion`. The
  adaptive resolution lives in `Game.adaptQuality` and `GameRenderer.setRenderScale`.
  **World meshes release their CPU geometry after upload** (`Game.releaseStaticGeometry`): a mesh
  under `world.root` whose attributes change at runtime must call `attr.setUsage(THREE.DynamicDrawUsage)`
  (or be a Points/instanced attribute), and nothing may read world geometry arrays after loading.
- **Phase 6 review: Dash and auto-follow camera.**
  - **Dash:** the rule is `Match.tryDash` / `canDash`, numbers in `DASH` (MatchConfig). The
    player (Shift / touch Dash button) and the bots (`BotIntent.dash`, escape only) go through
    the same call. A dashing fruit can't be absorbed (`canAbsorb`), and the crown holder can't
    dash.
  - **Camera:** `FollowCamera.follow` swings the camera behind the direction of travel.
    Movement reads `inputForward` / `inputRight`, the input frame that stays locked while a
    sideways or backward direction is held. Don't read movement from `cam.forward`.
- **Phase 5: cosmetics are visual only.** Accessories attach to `FruitCharacter.mount`, never
  add colliders and never touch stage stats; skins go through `applySkinLook` (Classic leaves the
  material unpatched). Progress is committed once per finished match (`ProfileStore.commitMatch`);
  abandoned matches earn nothing. New items go in `progression/Catalog.ts` with a builder in
  `ACCESSORY_BUILDERS` and art in `ui/art/CosmeticArt.ts`. UI buttons are built once and reused
  (the leak checks count listeners).
- **Phase 4: match rules live in `gameplay/MatchConfig.ts`.** The match ends only through
  `Match.end` (guarded, exactly once). Bot rendering must stay pooled: never create a renderer,
  scene, loop or new geometry per opponent.

## Adding or changing a fruit character

1. Add a surface function to `SURFACES` in `characters/fruits.ts` (unit direction → body point,
   authored at about the cherry's size; the stage scale grows it).
2. Paint its skin in `materials/FruitTextures.ts` (seam at the back, front at u = 0.5).
3. Write a `xxxDesign()` returning a `FruitDesign`: skin mesh, colours, face placement (yaw/pitch
   angles), arms, feet, contact shadow, `top` accessory (gets the spring wobble), optional
   `extras`, `animate` and `reveal` hooks. Eyes, brows, blush, mouth, limbs and the whole
   animation set come from `FruitCharacter`.
4. Register it in `DESIGN_BUILDERS` and `STAGES` (gameplay/Evolution.ts); add a portrait to
   `ui/art/FruitPortraits.ts` and a miniature in `gameplay/Collectibles.ts` if it is collectible.
5. Check it with `npm run shots:p3` (front close-up, gameplay camera from behind and above, HUD
   portrait). Tops that matter must rise above the shoulder line.
6. Don't change `cherryDesign()` values: Phase 3 verified (geometry and material fingerprints
   against the Phase 2 build) that the cherry is identical to the approved Phase 1/2 hero.

## Definition of done (any visual or gameplay task)

- `npm run build` passes with no TypeScript errors.
- `npm test` passes (physics 11/11, touch 7/7, UI 40/40, gameplay 21/21, match 94/94, progression 68/68, QA 47/47), or the checks are updated with the new expectations.
- Screenshots reviewed at desktop and mobile sizes (`npm run shots`, `npm run shots:ui`); no console
  errors in `screenshots/**/*-console.log`.
- PROJECT_STATUS.md updated.
