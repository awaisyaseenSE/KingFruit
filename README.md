# King Fruit: Crown Rush

An original, premium-looking stylised 3D browser game about adorable fruit characters competing for
a golden crown. It is built with **Three.js + TypeScript + Vite** and targets desktop and mobile web
(planned for publication on CrazyGames).

> **Current state: Phase 6, premium polish and optimisation** (on top of Phase 5's progression).
> Original procedural music, fireworks and richer effects, a follow-joystick for phones and
> adaptive resolution.
>
> **Phase 5, progression and customisation.** Play 5-minute matches against up to
> 10 AI fruits (evolve to **King Watermelon**, absorb rivals, claim and defend the **Golden
> Crown**). Finished matches earn coins. Spend them in the **Wardrobe** on skins, hats, faces and
> outfits (Golden, Royal, Ninja and Pirate sets), shown on a live 3D fruit you can spin. Unlock
> achievements, beat personal bests and see your stats in **Trophies**. Cosmetics are purely
> visual; there is no real money anywhere. See [GAME_DESIGN.md](GAME_DESIGN.md) §2d–2e.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve dist/ locally
```

Requires Node 18+ (developed on Node 26).

### Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move | `W A S D` or arrow keys | Floating joystick (touch anywhere on the left half) |
| Hop | `Space` | **Hop** button |
| Dash (escape; 5 s cooldown) | `Shift` | **Dash** button (above-left of Hop) |
| Orbit camera | Drag with the mouse, or `Q` / `E` | Drag on the right half |
| Zoom | Mouse wheel | Pinch (right half) |
| Pause / back | `Esc` or `P`, or the pause button | Pause button (top right) |

### URL options

| Parameter | Effect |
| --- | --- |
| `?quality=low\|medium\|high` | Force a quality tier (default: auto-detected) |
| `?debug` | FPS / draw-call / triangle overlay and the `window.__kf` test hook |
| `?debug&seed=N` | Fixed match seed (bot spawns, personalities, fruit and power-up layout) |
| `?debug&bots=N` | Number of AI opponents (0–12; 0 = solo, used by the Phase 1–3 test suites) |
| `?debug&uikit` | Opens a preview of every UI component, including ones prepared for later phases |
| `?debug&holdloading` | Keeps the loading screen up until `window.__kfRelease()` is called (for screenshots) |
| `?tm=agx\|neutral` | Compare tone-mapping operators (default ACES) |

## Project layout

```
src/
  main.ts                 entry point
  core/                   Game loop, renderer + post-processing, quality tiers, shared uniforms
  world/                  Fruit Paradise: layout, terrain, paths, trees, flora, pond, bridge, platform, sky, ambient life
  characters/             Shared fruit rig + animation (FruitCharacter), the six fruit designs,
                          PlayerAvatar (stage switching, cosmetics), Accessories (fitted cosmetics),
                          character controller, face parts
  gameplay/               Evolution config + progression, collectibles, evolution sequence, VFX;
                          Phase 4: MatchConfig (all match rules), Match (controller), Participant,
                          BotBrain (AI), BotVisuals (rig/statue LOD), PowerUps, CrownObjective
  camera/                 Smooth third-person follow camera
  input/                  Keyboard, mouse/touch orbit, virtual joystick
  physics/                2D collision world (circles, pond, boundary)
  materials/              Procedural canvas textures and shader patches (wind, rim light, occlusion fade)
  audio/                  Audio buses + procedural UI sounds (Web Audio, no files)
  ui/                     Loading screen, main menu, HUD, pause, settings, modals, components,
                          MatchHud (timer, crown, rank, board, power-ups, tags), Results,
                          Wardrobe (shop + 3D preview), Trophies (achievements, records)
  progression/            Phase 5: Catalog (cosmetics, sets, coin rules, achievements), Profile (saves)
  ui/art/                 Original SVG logo, cherry mascot and icon set
  styles/                 Design tokens, UI kit and screen CSS
  utils/                  Math, noise, seeded RNG, geometry helpers
scripts/
  screenshot.mjs          Visual test harness (Chrome via playwright-core)
  physics-check.mjs       Automated movement / collision checks in a real browser
  touch-check.mjs         Mobile joystick / Hop button / camera-drag checks (touch events)
  match-check.mjs         Phase 4 match, AI, absorption, power-up, crown, results and leak checks
  match-sim.mjs           Seeded whole-match simulations (balance data)
  progression-check.mjs   Phase 5 saves, coins, shop, achievements, fairness and layout checks
images/                   Art reference images (inspiration only, never shipped)
```

## Testing

With the dev server running (`npm run dev`):

```bash
npm run shots         # gameplay scenes (desktop + phone) -> screenshots/
npm run shots:ui      # every UI screen on 6 device sizes -> screenshots/phase-2/
npm run test:physics  # 11 gameplay assertions (movement, collision, bridge, platform, jump)
npm run test:touch    # virtual joystick, Hop button and camera drag via real touch events
npm run test:ui       # 40 UI checks: every button, pause gating, settings persistence, leaks
npm run test:gameplay # 21 Phase 3 checks: collection, XP, evolution, respawn, resets, leaks (solo)
npm run test:match    # 94 Phase 4 checks: match flow, AI, absorption, power-ups, crown, results, leaks, mobile HUD
npm run test:progression  # 68 Phase 5 checks: saves, coins, shop, achievements, fairness, phones, leaks
npm run test:qa       # Phase 6 QA: every button, all fruits, a full match, audio, 9 screen sizes, WebKit
npm test              # all seven suites
npm run shots:p3      # Phase 3 screenshots -> screenshots/phase-3/
npm run shots:p4      # Phase 4 screenshots -> screenshots/phase-4/
npm run shots:p5      # Phase 5 screenshots -> screenshots/phase-5/ (wardrobe, sets, trophies, rewards, catalogue)
npm run sim -- --seeds 1,2,3   # seeded whole-match simulations at 6x speed (balance data)
npm run balance       # real-time solo pacing bot (takes ~2-3 minutes)
npm run perf -- [url] [--quality q] [--mobile] [--uncapped] [--cosmetics]   # draw calls, triangles, frame times
```

Both scripts drive the locally installed **Google Chrome** through `playwright-core` (no browser
download needed).

## Documentation

- [GAME_DESIGN.md](GAME_DESIGN.md): game concept and systems
- [ART_DIRECTION.md](ART_DIRECTION.md): visual rules derived from the reference images
- [ROADMAP.md](ROADMAP.md): phased plan
- [PROJECT_STATUS.md](PROJECT_STATUS.md): what's done, how it was tested, known issues
- [AGENTS.md](AGENTS.md): conventions for contributors and AI agents
- [ASSET_LICENSES.md](ASSET_LICENSES.md): third-party licences

## Licence

Proprietary. All rights reserved. Third-party components are listed in
[ASSET_LICENSES.md](ASSET_LICENSES.md).
