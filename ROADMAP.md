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

## Phase 2: Premium UI/UX ✅ (awaiting review)

- Original logo, design system (tokens, candy buttons, framed panels, ribbons, controls, icons).
- Illustrated loading screen with real progress, mascot and tips.
- Main menu over the live 3D world with the 3D cherry (wave, bounce, eye contact) and a camera
  flight into gameplay; coins (0); Wardrobe and Trophies marked "coming soon".
- Gameplay HUD (current fruit, pause), pause menu (resume, restart, settings, main menu).
- Settings saved to LocalStorage: graphics tier (reload to apply), look sensitivity, invert look,
  camera distance, reduce motion, music volume (no music yet), sound-effect volume (procedural UI
  sounds).
- Responsive layouts (desktop, phone portrait and landscape, tablet), safe areas.
- UI tests (flow, persistence, leak checks) and a render-cost comparison against Phase 1.

## Phase 3: Crown objective and game loop

- Golden crown model (gold metal, gems) that spawns on the cushion; pick up, carry and drop.
- Match flow: countdown → play → results; crown-time scoring; HUD timer and score (the
  `MatchTimer` and `Leaderboard` components are ready).
- Audio: music loop and gameplay SFX (footsteps, hop, land, crown pickup) from CC0 sources; the
  music volume setting already exists.
- Juice drops (collectibles) and the evolution meter (`XpBar` is ready); coins start being earned.

## Phase 4: Evolution and the fruit cast

- Strawberry, Orange, Mango, Pineapple and King Watermelon (crown and royal cape) on the shared rig.
- Evolution transition effect (squash → pop → new fruit), stat changes per stage.
- Wardrobe / character screen (cosmetic only), replacing the "coming soon" panel.

## Phase 5: AI opponents

- Navigation over the path graph plus collision world; utility AI (forage, contest, chase, flee).
- Bump and steal mechanics, knockback, crown pop.
- Name tags and off-screen crown indicator.

## Phase 6: Power-ups, trophies and polish

- Sugar Rush, Jelly Shield, Magnet Leaf, Seed Shot; fruit-crate spawners (`AbilityButton` is ready).
- Trophies (achievements), replacing the "coming soon" panel.
- VFX pass (dust puffs, juice splashes, crown sparkle), camera shake, haptics on mobile.
- Performance pass on real low-end Android/iOS devices; texture and geometry budgets.

## Phase 7: Platform release (CrazyGames)

- CrazyGames SDK (loading events, gameplay start/stop, ad breaks between matches, rewarded cosmetic).
- Localisation-ready strings.
- QA matrix (Chrome/Safari/Firefox/Edge, iOS/Android), submission build.
