# Roadmap

Each phase ends with a review by the project owner before the next one starts.

## Phase 1: Foundation and Fruit Paradise ✅ (awaiting review)

- Vite + TypeScript + Three.js project, modular architecture, docs.
- Fruit Paradise environment: terrain, cobblestone paths, plaza, royal platform, pond with
  animated water, arched bridge, fruit trees, bushes, flowers, grass, rocks, sky, clouds, hills,
  petals, pollen, butterflies.
- Playable Cherry with full animation set; movement, camera, collision, mobile joystick.
- Quality tiers, production build, automated screenshot and gameplay checks.

## Phase 2: Crown objective and game loop

- Golden crown model (gold metal, gems) that spawns on the cushion; pick up, carry and drop.
- Match flow: countdown → play → results; crown-time scoring; HUD timer and score.
- Audio: music loop and SFX (footsteps, hop, land, crown pickup) from CC0 sources, plus a mute toggle.
- Juice drops (collectibles) and the evolution meter (UI only).

## Phase 3: Evolution and the fruit cast

- Strawberry, Orange, Mango, Pineapple and King Watermelon (crown and royal cape) on the shared rig.
- Evolution transition effect (squash → pop → new fruit), stat changes per stage.
- Character select or skins screen (cosmetic only).

## Phase 4: AI opponents

- Navigation over the path graph plus collision world; utility AI (forage, contest, chase, flee).
- Bump and steal mechanics, knockback, crown pop.
- Name tags and off-screen crown indicator.

## Phase 5: Power-ups and polish

- Sugar Rush, Jelly Shield, Magnet Leaf, Seed Shot; fruit-crate spawners.
- VFX pass (dust puffs, juice splashes, crown sparkle), camera shake, haptics on mobile.
- Performance pass on real low-end Android/iOS devices; texture and geometry budgets.

## Phase 6: Platform release (CrazyGames)

- CrazyGames SDK (loading events, gameplay start/stop, ad breaks between matches, rewarded cosmetic).
- Settings (quality, sensitivity, audio), localisation-ready strings.
- QA matrix (Chrome/Safari/Firefox/Edge, iOS/Android), submission build.
