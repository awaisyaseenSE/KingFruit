# Roadmap

Each phase ends with a review by the project owner before the next one starts. Phase 2 was
redefined by the owner as the UI/UX phase; the gameplay phases moved down one step.

## Phase 1: Foundation and Fruit Paradise ✅ (approved)

- Vite + TypeScript + Three.js project, modular architecture, docs.
- Fruit Paradise environment: terrain, cobblestone paths, plaza, royal platform, pond with
  animated water, arched bridge, fruit trees, bushes, flowers, grass, rocks, sky, clouds, hills,
  petals, pollen, butterflies.
- Playable Cherry with full animation set; movement, camera, collision, mobile joystick.
- Quality tiers, production build, automated screenshot and gameplay checks.

## Phase 2: Premium UI/UX ✅ (approved)

- Original logo, design system, loading screen, main menu over the live world, HUD, pause menu,
  saved settings, responsive layouts, UI tests.

## Phase 3: Fruit collection and evolution ✅ (approved)

- Shared fruit rig; Strawberry, Orange, Mango, Pineapple and King Watermelon (crown, cape) built
  alongside the unchanged Cherry, with the full animation set and a collection cheer.
- Collectible fruit (five kinds plus rare golden fruit): instanced, validated spawn points, respawning.
- XP and a data-driven evolution system: size, speed, collision and pickup radius, camera framing.
- Collection juice, floating XP, evolution sequence, royal celebration, procedural sounds.
- HUD: fruit, level, XP bar with the next fruit, fruit counter.
- Render cost cut ~25% on Medium (tree fruit merged per chunk, no tiny fruit shadows on Medium).

## Phase 4: Competitive AI and the Golden Crown ✅ (done; the owner moved on to Phase 5)

- 5-minute offline matches with a 3-2-1 countdown, explicit match states, results exactly once.
- 6–10 AI opponents (by quality tier) on the shared fruit rigs, with original names and five
  personalities (Collector, Hunter, Survivor, Opportunist, Crown Hunter); same rules as the player.
- Size-based, nonviolent absorption with sustained contact, rewards, an in-stage XP penalty, safe
  respawn, spawn protection, anti-farming cooldown.
- Four power-ups (Speed Boost, Golden Shield, Fruit Magnet, Double XP) with 3D models, HUD timers,
  sounds and effects.
- The Golden Crown: spawns with the first King, descends in a gold beam, Kings-only capture,
  steal by sustained contact, transfer immunity, 20 s continuous defence to win.
- Competitive HUD (timer, crown objective and defence bar, rank, live leaderboard, power-up timers,
  name tags, crown arrow, contextual tips) and Victory / Time's Up / Try Again results with real stats.
- Bot LOD (pooled rigs near, instanced statues far), staggered AI, spatial fruit grid.

## Phase 5: Progression and customisation ✅ (awaiting review)

- Coins from finished matches (transparent breakdown on the results screen), no real money.
- 18 cosmetics in 4 slots (skins, hats, faces, outfits) and 4 sets (Golden, Royal, Ninja,
  Pirate): procedural, fitted to every fruit, purely visual.
- Wardrobe and Shop with a live, rotatable 3D preview on any evolution stage, try-on, two-tap
  buying and unlock celebrations.
- 18 achievements (some unlock cosmetics), personal bests, lifetime statistics, Trophies screen,
  menu badges.
- Versioned, validated LocalStorage saves (migration from Phase 2, safe fallback).

## Phase 6: Playtesting and polish *(proposal)*

- Human playtests of match balance (crown timing, absorption, catch-up) and the coin economy,
  then tuning.
- Music (the Music volume setting already exists).
- Performance pass on real low-end Android/iOS devices.

## Phase 7: Platform release (CrazyGames) *(proposal)*

- CrazyGames SDK (loading events, gameplay start/stop, ad breaks between matches, rewarded cosmetic).
- Localisation-ready strings; QA matrix (Chrome/Safari/Firefox/Edge, iOS/Android); submission build.
