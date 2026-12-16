# Asset and Dependency Licences

King Fruit: Crown Rush ships **no third-party images, models, textures or sounds**. Every model is
generated from code (Three.js primitives, lathes, tubes and displaced spheres) and every texture is
painted at load time on an HTML canvas (`src/materials/Textures.ts`). This keeps the project free of
licence risk for commercial publication (e.g. CrazyGames).

## Runtime dependencies (shipped in the build)

| Package | Version | Licence | Use | Notes |
| --- | --- | --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | 0.187.0 | MIT | 3D rendering, post-processing, geometry utilities | Commercial use permitted; keep the MIT notice. |
| [@fontsource/fredoka](https://fontsource.org/fonts/fredoka) | 5.3.1 | SIL Open Font License 1.1 | UI font (Fredoka, by The Fredoka Project Authors) | Free to bundle and embed in commercial software; the font cannot be sold on its own. |

## Development-only dependencies (not shipped)

| Package | Version | Licence | Use |
| --- | --- | --- | --- |
| vite | 8.4.4 | MIT | Dev server and bundler |
| typescript | 7.0.2 | Apache-2.0 | Type checking |
| @types/three | 0.187.0 | MIT | Type definitions |
| playwright-core | 1.66.0 | Apache-2.0 | Automated screenshots and gameplay checks (drives the local Chrome) |

## Original project assets

| Asset | Source | Licence |
| --- | --- | --- |
| All 3D models (cherry, trees, fruit, flowers, rocks, bridge, platform, butterflies, clouds) | Generated in code in `src/` | Project-owned |
| All textures (cherry skin, eyes, leaf, cobblestones, marble emblem, banner, carpet, butterfly wings, grass detail) | Painted procedurally in `src/materials/Textures.ts` | Project-owned |
| Crown logo (`src/ui/Hud.ts`) and favicon (`public/favicon.svg`) | Hand-written SVG | Project-owned |

## Reference images (`images/`)

The `images/` folder holds the art references supplied by the project owner (downloaded from
sites such as PromptBase, Etsy, Behance, CGTrader, DeviantArt and others). They are **used only as
visual inspiration** and are:

- **not** imported by any source file,
- **not** placed in `public/`, and
- **not** included in the production build (`dist/`).

Do not copy them into the game, trace them, or ship them. Many of them are copyrighted by their
respective authors.

## Adding new assets

Before adding any external asset, record it here with its source URL, author, licence and how it
is used. Only accept CC0, CC-BY (with attribution), MIT, OFL or similarly permissive licences that
allow commercial use. No paid or "editorial use only" assets.
