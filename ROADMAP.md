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

## Phase 3: Fruit collection and evolution ✅ (awaiting review)

- Shared fruit rig; Strawberry, Orange, Mango, Pineapple and King Watermelon (crown, cape) built
  alongside the unchanged Cherry, with the full animation set and a collection cheer.
- Collectible fruit (five kinds plus rare golden fruit): instanced, validated spawn points, respawning.
- XP and a data-driven evolution system: size, speed, collision and pickup radius, camera framing.
- Collection juice, floating XP, evolution sequence, royal celebration, procedural sounds.
- HUD: fruit, level, XP bar with the next fruit, fruit counter.
- Render cost cut ~25% on Medium (tree fruit merged per chunk, no tiny fruit shadows on Medium).

## Phase 4: Crown Rush *(proposal, scope to be confirmed by the owner)*

- The Golden Crown on the Royal Platform: pick up, carry, drop, steal.
- Match flow: countdown → play → results; crown-time scoring; match timer and leaderboard
  (components already exist in `ui/components.ts`).
- AI opponents on the shared fruit rig (navigation over the path graph, forage / contest / chase /
  flee), bump-and-steal, name tags, off-screen crown indicator.
- Music (the Music volume setting already exists).

## Phase 5: Power-ups, trophies and polish *(proposal)*

- Sugar Rush, Jelly Shield, Magnet Leaf, Seed Shot (`AbilityButton` is ready).
- Trophies and Wardrobe (cosmetic only), replacing the "coming soon" panels; coin economy.
- Performance pass on real low-end Android/iOS devices.

## Phase 6: Platform release (CrazyGames) *(proposal)*

- CrazyGames SDK (loading events, gameplay start/stop, ad breaks between matches, rewarded cosmetic).
- Localisation-ready strings; QA matrix (Chrome/Safari/Firefox/Edge, iOS/Android); submission build.
