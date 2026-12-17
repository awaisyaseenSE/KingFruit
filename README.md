# King Fruit: Crown Rush

An original, premium-looking stylised 3D browser game about adorable fruit characters competing for
a golden crown. It is built with **Three.js + TypeScript + Vite** and targets desktop and mobile web
(planned for publication on CrazyGames).

> **Current state: Phase 3, fruit collection and evolution.** From the main menu, play as Cherry,
> collect fruit around Fruit Paradise, earn XP and evolve through Strawberry, Orange, Mango and
> Pineapple into **King Watermelon** (gold crown, royal cape). AI opponents and the competitive
> Golden Crown come in later phases (see [ROADMAP.md](ROADMAP.md)).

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
| Orbit camera | Drag with the mouse, or `Q` / `E` | Drag on the right half |
| Zoom | Mouse wheel | Pinch (right half) |
| Pause / back | `Esc` or `P`, or the pause button | Pause button (top right) |

### URL options

| Parameter | Effect |
| --- | --- |
| `?quality=low\|medium\|high` | Force a quality tier (default: auto-detected) |
| `?debug` | FPS / draw-call / triangle overlay and the `window.__kf` test hook |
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
                          PlayerAvatar (stage switching), character controller, face parts
  gameplay/               Evolution config + progression, collectibles, evolution sequence, VFX
  camera/                 Smooth third-person follow camera
  input/                  Keyboard, mouse/touch orbit, virtual joystick
  physics/                2D collision world (circles, pond, boundary)
  materials/              Procedural canvas textures and shader patches (wind, rim light, occlusion fade)
  audio/                  Audio buses + procedural UI sounds (Web Audio, no files)
  ui/                     Loading screen, main menu, HUD, pause, settings, modals, components
  ui/art/                 Original SVG logo, cherry mascot and icon set
  styles/                 Design tokens, UI kit and screen CSS
  utils/                  Math, noise, seeded RNG, geometry helpers
scripts/
  screenshot.mjs          Visual test harness (Chrome via playwright-core)
  physics-check.mjs       Automated movement / collision checks in a real browser
  touch-check.mjs         Mobile joystick / Hop button / camera-drag checks (touch events)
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
npm run test:gameplay # 21 Phase 3 checks: collection, XP, evolution, respawn, resets, leaks
npm test              # all four suites
npm run shots:p3      # Phase 3 screenshots -> screenshots/phase-3/
npm run balance       # real-time pacing bot (takes ~2-3 minutes)
node scripts/perf-check.mjs [url] [--mobile]   # render cost (draw calls, triangles, frame times)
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
