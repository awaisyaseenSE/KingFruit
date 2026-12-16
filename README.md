# King Fruit: Crown Rush

An original, premium-looking stylised 3D browser game about adorable fruit characters competing for
a golden crown. It is built with **Three.js + TypeScript + Vite** and targets desktop and mobile web
(planned for publication on CrazyGames).

> **Current state: Phase 1, foundation and Fruit Paradise.** A fully playable cherry hero explores a
> hand-composed garden. AI opponents, evolution, power-ups and the crown objective come in later
> phases (see [ROADMAP.md](ROADMAP.md)).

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

### URL options

| Parameter | Effect |
| --- | --- |
| `?quality=low\|medium\|high` | Force a quality tier (default: auto-detected) |
| `?debug` | FPS / draw-call / triangle overlay and the `window.__kf` test hook |
| `?tm=agx\|neutral` | Compare tone-mapping operators (default ACES) |

## Project layout

```
src/
  main.ts                 entry point
  core/                   Game loop, renderer + post-processing, quality tiers, shared uniforms
  world/                  Fruit Paradise: layout, terrain, paths, trees, flora, pond, bridge, platform, sky, ambient life
  characters/             Cherry rig + animation, character controller, reusable face parts
  camera/                 Smooth third-person follow camera
  input/                  Keyboard, mouse/touch orbit, virtual joystick
  physics/                2D collision world (circles, pond, boundary)
  materials/              Procedural canvas textures and shader patches (wind, rim light, occlusion fade)
  ui/                     HUD (loading, logo, area title, hints)
  styles/                 CSS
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
npm run shots         # screenshots of scripted scenes (desktop + phone) -> screenshots/
npm run test:physics  # 11 gameplay assertions (movement, collision, bridge, platform, jump)
npm run test:touch    # virtual joystick, Hop button and camera drag via real touch events
npm test              # both test suites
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
