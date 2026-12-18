# Asset and Dependency Licences

King Fruit: Crown Rush ships **no third-party images, models, textures or sounds**. Every model is
generated from code (Three.js primitives, lathes, tubes and displaced spheres) and every texture is
painted at load time on an HTML canvas (`src/materials/Textures.ts`). This keeps the project free of
licence risk for commercial publication (e.g. CrazyGames).

## Runtime dependencies (shipped in the build)

| Package | Version | Licence | Use | Notes |
| --- | --- | --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | 0.187.0 | MIT | 3D rendering, post-processing, geometry utilities | Commercial use permitted; keep the MIT notice. |
| [@fontsource/fredoka](https://fontsource.org/fonts/fredoka) | 5.3.1 | SIL Open Font License 1.1 | UI font (Fredoka, by The Fredoka Project Authors), weights 400/500/600/700 | Free to bundle and embed in commercial software; the font cannot be sold on its own. |

## Development-only dependencies (not shipped)

| Package | Version | Licence | Use |
| --- | --- | --- | --- |
| vite | 8.4.4 | MIT | Dev server and bundler |
| typescript | 7.0.2 | Apache-2.0 | Type checking |
| @types/three | 0.187.0 | MIT | Type definitions |
| playwright-core | 1.66.0 | Apache-2.0 | Automated screenshots and gameplay checks (drives the local Chrome) |


Phase 6 also used Playwright's bundled **WebKit** browser (downloaded into the developer's
Playwright cache with `npx playwright-core install webkit`) to test the Safari engine. It is not
a project dependency and is not shipped.
## Original project assets

| Asset | Source | Licence |
| --- | --- | --- |
| All 3D models (cherry, trees, fruit, flowers, rocks, bridge, platform, butterflies, clouds) | Generated in code in `src/` | Project-owned |
| All textures (cherry skin, eyes, leaf, cobblestones, marble emblem, banner, carpet, butterfly wings, grass detail) | Painted procedurally in `src/materials/Textures.ts` | Project-owned |
| Game logo, cherry mascot illustration, UI icon set, coin/trophy/hat illustrations (`src/ui/art/`) | Hand-written SVG (Phase 2) | Project-owned |
| Loading-screen scenery (hills, clouds, flowers, leaf clusters) | Hand-written SVG/CSS in `src/ui/LoadingScreen.ts`, `src/styles/screens.css` | Project-owned |
| UI and gameplay sound effects (tap, play, toggle, open/close, slider tick, fruit pickup, golden fruit, evolution, royal fanfare) | Synthesised at runtime with the Web Audio API (`src/audio/AudioManager.ts`); no audio files | Project-owned |
| Phase 3 fruit characters, crown, cape, collectibles (3D) | Generated in code (`src/characters/fruits.ts`, `src/gameplay/Collectibles.ts`) | Project-owned |
| Fruit skins (strawberry seeds, orange peel, mango gradient, pineapple scales, watermelon stripes), particle sprites | Painted procedurally (`src/materials/FruitTextures.ts`, `src/gameplay/Effects.ts`) | Project-owned |
| Fruit portraits, basket icon, "KING FRUIT!" title | Hand-written SVG (`src/ui/art/FruitPortraits.ts`, `src/ui/Screens.ts`, `src/ui/art/Logo.ts`) | Project-owned |
| Phase 4 power-ups (speed orb, shield, magnet, double-star), Golden Crown trophy, light beam, shield bubbles | Generated in code (`src/gameplay/PowerUps.ts`, `src/gameplay/CrownObjective.ts`, `src/gameplay/Effects.ts`) | Project-owned |
| Phase 4 HUD and results art (power-up glyphs, arrow, laurels, results layout) | Hand-written SVG/CSS (`src/ui/art/icons.ts`, `src/ui/Results.ts`, `src/styles/screens.css`) | Project-owned |
| Phase 4 sounds (absorb, power-up, crown spawn/capture/steal, countdown, defence ticks, victory, defeat) | Synthesised at runtime with the Web Audio API (`src/audio/AudioManager.ts`); no audio files | Project-owned |
| Phase 5 cosmetics: skins (shader recolour), crowns, laurel, headband, tricorn hat, eye patch, monocle, capes, sash, parrot, wings | Generated in code (`src/characters/Accessories.ts`, `src/materials/ShaderPatches.ts`) | Project-owned |
| Phase 5 item and achievement illustrations, wardrobe/trophies UI | Hand-written SVG/CSS (`src/ui/art/CosmeticArt.ts`, `src/ui/Wardrobe.ts`, `src/ui/Trophies.ts`, `src/styles/progression.css`) | Project-owned |
| Phase 5 sounds (coin, purchase, equip, achievement, deny) | Synthesised at runtime with the Web Audio API (`src/audio/AudioManager.ts`) | Project-owned |
| Phase 6 music (menu, match, crown, results, victory and defeat themes) and firework sound | Original compositions played by procedural Web Audio synths (`src/audio/Music.ts`, `src/audio/AudioManager.ts`); no audio files, no samples | Project-owned |
| AI opponent names (Juicy Jo, Pip Pop, …) | Original, written for this project (`src/gameplay/MatchConfig.ts`) | Project-owned |
| Favicon (`public/favicon.svg`) | Hand-written SVG | Project-owned |

## Reference images (`images/`)

The `images/` folder holds the art references supplied by the project owner (downloaded from
sites such as PromptBase, Etsy, Behance, CGTrader, DeviantArt and others). They are **used only as
visual inspiration** and are:

- **not** imported by any source file,
- **not** placed in `public/`, and
- **not** included in the production build (`dist/`).

This includes the Phase 4 concept images in `images/Phase4-images/` and the Phase 3 concept
images in `images/Phase3-images/` (AI-generated concepts supplied by the owner as guidance) and the Phase 2 UI/UX references in `images/Phase2-images/` (Behance, Dribbble, Pikbest,
Fiverr, app-store screenshots and similar). The logo, buttons, panels and icons were designed
from scratch following the rules in `ART_DIRECTION.md` §8; nothing was traced or copied.

Do not copy them into the game, trace them, or ship them. Many of them are copyrighted by their
respective authors.

## Adding new assets

Before adding any external asset, record it here with its source URL, author, licence and how it
is used. Only accept CC0, CC-BY (with attribution), MIT, OFL or similarly permissive licences that
allow commercial use. No paid or "editorial use only" assets.
