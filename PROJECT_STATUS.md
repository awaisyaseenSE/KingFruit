# Project Status

**Last updated:** 2026-12-16
**Phase:** 2, Premium UI/UX. **Complete; awaiting owner review.**
Phase 1 (Foundation and Fruit Paradise) was approved. No Phase 3 work has started.

Git: the repository was initialised before Phase 2 with a checkpoint commit of Phase 1
(`33db46c`). The Phase 2 changes are left uncommitted so they can be reviewed with
`git diff` / `git status` against that checkpoint.

---

## 1. Phase 2 deliverables

| Requirement | Status | Where |
| --- | --- | --- |
| Reviewed all Phase 2 references (27 images + `README.txt`) and documented the UI direction | ✅ | `ART_DIRECTION.md` §8 |
| Original logo "KING FRUIT / CROWN RUSH": rounded gold lettering, layered depth, jewelled crown, cherry ribbon, fruit ornaments | ✅ | `src/ui/art/Logo.ts` (SVG) |
| Design system: royal gold, forest green, lime, cream, cherry red; candy buttons, framed panels, ribbons, custom SVG icons | ✅ | `src/styles/tokens.css`, `ui-kit.css`, `src/ui/art/icons.ts`, `src/ui/dom.ts`, `src/ui/Modal.ts` |
| Loading screen: logo, animated cherry mascot, framed striped progress bar, fruit decorations, tips, smooth hand-off | ✅ | `src/ui/LoadingScreen.ts`. Progress comes from the real build steps (15 distinct values measured); no artificial delay beyond a 0.2 s hand-off |
| Main menu over the live 3D world, the 3D cherry featured (blinks, eye contact, waves every 7–12 s, hops, smiles while Play is hovered) | ✅ | `src/ui/MainMenu.ts`, `src/camera/MenuShot.ts`, `CherryCharacter.wave/setViewerFocus/setEager` |
| Large golden Play button → smooth camera flight into gameplay | ✅ | `Game.startPlay` (1.65 s blend from the menu shot into `FollowCamera`) |
| Coin balance (0), Wardrobe and Trophies entries clearly marked "Soon" | ✅ | They open an honest "Coming in a future update" panel; nothing fake |
| Settings button, ambient particles, entrance/exit animations | ✅ | Existing 3D pollen, petals and butterflies, plus CSS sparkle motes around the logo |
| Gameplay HUD: pause button, current fruit indicator, mobile controls, FPS only with `?debug` | ✅ | `GameHud` in `src/ui/Screens.ts` |
| Reusable components for later phases (XP bar, match timer, leaderboard, coins, ability button) | ✅ | `src/ui/components.ts`; not shown in gameplay; preview with `?debug&uikit` |
| Pause menu: Resume, Restart, Settings, Main Menu | ✅ | `PauseMenu`; pausing freezes the simulation and stops rendering; input is disabled |
| Restart without duplicating entities or listeners | ✅ | `Game.resetSession` reuses every object; verified by the leak checks (§2) |
| Settings: graphics (Auto/Low/Medium/High), look sensitivity, camera distance, invert vertical look, reduce motion, music volume, sound effects volume; saved to LocalStorage | ✅ | `src/core/Settings.ts`, `src/ui/SettingsPanel.ts` |
| Graphics setting connected to the quality system | ✅ | `resolveTier()` in `core/Quality.ts`. A different tier applies after a reload (it sets the world's density at build time); the panel says so and offers "Reload now" |
| Audio honesty | ✅ | **Sound effects work**: procedural UI sounds (no files) follow the SFX volume. **There is no music yet**: the Music slider is stored and labelled "Coming soon" |
| Responsive: desktop, phone portrait, phone landscape, tablets; safe areas; no overflow | ✅ | Verified at 1600×900, 1280×720, 390×844, 844×390, 820×1180 and 1180×820 |
| Screenshots in `screenshots/phase-2/` | ✅ | 34 PNGs (loading, menu, settings, coming-soon, play transition, HUD, pause, pause-settings per device, UI kit) |
| Production build | ✅ | `npm run build` |

Small changes to Phase 1 code (all regression-tested):

- **Session start spot.** Play and Restart now start at `WORLD.start` (south edge of the plaza,
  at the foot of the red carpet, facing the Royal Platform), which is also where the cherry poses
  in the menu. `WORLD.spawn` is unchanged and still used by the tests.
- **Opening shot cleared.** Bushes and rocks in the start camera corridor are filtered out of the
  finished scatter plan. Every other placement is unchanged; the RNG sequence is not affected.
- **Butterflies avoid the camera** as well as the player (they used to fill the low menu shot).
- **Input** has an enabled flag (gameplay only), sensitivity and invert settings, and Esc/P for
  pause. **FollowCamera** gained `reset()`, a preferred distance and a calmer look-ahead option.

---

## 2. Testing actually performed (2026-12-16)

**Environment:** macOS, Google Chrome (headless, GPU via ANGLE/Metal) driven by `playwright-core`;
phone and tablet sizes use Chrome device emulation with touch. **No real phone or tablet was used.**

| Check | Result |
| --- | --- |
| `npm run build` | ✅ JS 164 kB (54 kB gzipped) + three.js 769 kB (194 kB gzipped) + CSS 46 kB (11 kB gzipped); `dist/` 1.2 MB |
| `npm run test:physics` (Phase 1 regression) | ✅ 11/11, now started through the real Play button |
| `npm run test:touch` (Phase 1 regression) | ✅ 5/5, started by tapping Play |
| `npm run test:ui` (new) | ✅ 40/40 (see below) |
| All three suites against the production bundle (`vite preview`) | ✅ 11/11, 5/5, 40/40 |
| `npm run shots:ui` (6 devices) and `npm run shots` (Phase 1 scenes) | ✅ reviewed visually; 0 console warnings or errors on every device |

**What `test:ui` covers** (real clicks and keys): loading progress is real and monotonic (0 → 100
in 15 steps); menu shows logo, Play, coins = 0 and settings; movement keys do nothing on the menu;
Wardrobe/Trophies open and close (button, Escape); every settings control applies live and
persists; choosing Low offers a reload, and after "Reload now" the game runs Low with the other
settings kept; Defaults and Done work; Play goes `starting` → `playing` in about 1.7 s; HUD
shows pause and "Cherry"; the menu view offset is cleared in gameplay; the cherry moves; the pause
button pauses; **no movement and no rendered frames while paused**; Resume works; Space hops
after resuming (no stray button focus); Esc pauses and resumes; blur auto-pauses; Settings from
pause returns to pause; Restart puts the cherry back at the start facing the platform; Main Menu
returns to the menu with the HUD hidden.

**Leak check:** after one warm-up cycle, 6 full cycles of Play → pause → Restart → pause →
Settings → Main Menu → Trophies:

| | Baseline | After 6 cycles |
| --- | --- | --- |
| Live DOM event listeners | 71 | 71 |
| DOM elements | 494 | 494 |
| Scene objects | 289 | 289 |
| GPU textures / shader programs | 33 / 85 | 33 / 85 |
| GPU geometries uploaded (scene holds 166) | 153 | 154 (lazy upload as new areas come into view; never above the scene's set) |
| JS heap after forced GC | 41.7 MB | 41.8 MB |

### Performance (Phase 1 checkpoint vs Phase 2, same camera spots, `scripts/perf-check.mjs`)

| Spot (medium tier, 1280×720) | Phase 1 tris / calls | Phase 2 tris / calls |
| --- | --- | --- |
| Main menu | n/a | 1,412k / 245 |
| Phase 1 spawn view | 1,423k / 233 | 1,416k / 230 |
| Plaza | 1,420k / 232 | 1,414k / 241 |
| Orchard | 1,308k / 162 | 1,301k / 162 |
| Pond | 1,267k / 160 | 1,260k / 172 |
| Paused | n/a | 0 frames rendered in 2 s |

Phone emulation (390×844, medium) gives the same picture: menu 1,367k, gameplay spots
1,255k–1,358k (Phase 1: 1,262k–1,365k). Draw calls vary by about ±12 with butterflies and petals
in view. Frame times were 16.7 ms average and 16.8 ms p95 everywhere: this Mac is capped at 60 Hz, so
the numbers only show there were no drops, **not** how a phone would perform. The UI adds no
render passes, and the menu uses the same scene and loop as gameplay.

### Issues found through screenshots and fixed

1. **Sleepy eyes in the menu close-up.** The happy squint closed the lids at close range. Waving
   and Play-hover now only brighten the smile; the squint is kept for running and landing.
2. **Flat, faceted foreground flowers in the first menu shot.** Moved the hero shot to the plaza
   (cobblestone foreground, red carpet and throne behind) and placed the camera so the platform
   sits in the open middle of the screen.
3. **Logo cherries covering the "K"** and a sparkle on the "T": decorations moved.
4. **Settings taller than a phone screen** (footer cut off): panels are now capped to the visible
   viewport with a scrolling body.
5. **Touch hints colliding with the area title** in phone landscape: hints moved to the bottom
   centre between the joystick and Hop.
6. **Squeezed Quality label** in the two-column phone-landscape settings: segmented rows stack.
7. **A bush right in front of the opening gameplay camera**: cleared from the start corridor.
8. **A butterfly filling the menu shot**: butterflies now steer away from the camera.
9. **Empty debug FPS pill on the loading screen**: hidden until it has text.

---

## 3. Known limitations and what was *not* verified

- **No real-device testing.** Phones and tablets were emulated in desktop Chrome on a Mac GPU.
  The medium tier is still about 1.4M triangles per frame, as before; real-device profiling is
  still required (budgets in `core/Quality.ts`).
- Not tested in Safari or Firefox. `:has()`, `100dvh` and `paint-order` are used; all are
  supported in current Safari/Firefox, but that was not checked.
- **No music.** Only procedural UI sound effects exist. Audio output was not listened to in
  headless runs; the tests check the code paths, not what it sounds like.
- Changing graphics quality requires a reload (about 2–4 s here) rather than switching live.
- Under the menu column, the grass at the path edge near the low camera is soft and blade-free (by
  design for path borders, but noticeable up close). It sits mostly behind the menu shade.
- The 2D mascot is drawn to match the 3D cherry, but its top lobes read slightly apple-like.
- Coins are always 0 (no way to earn them yet, by design).
- Phase 1 limitations still apply (dither pattern during foliage fades, upright fallen cherries,
  rectangular banner shadows).

---

## 4. Suggested next steps (Phase 3, after review)

1. Golden crown model and pick-up/carry/drop on the Royal Platform.
2. Match flow (countdown → play → results) using the prepared `MatchTimer` and `Leaderboard`.
3. Music and gameplay SFX (CC0), wired to the existing volume settings.
4. Real-device performance pass (one mid-range Android phone, one iPhone).

## 5. How to review

```bash
npm install
npm run dev            # http://localhost:5173  (add ?debug for the FPS overlay, ?debug&uikit for the component preview)
npm test               # physics 11 + touch 5 + UI 40 checks (dev server running)
npm run shots:ui       # regenerate screenshots/phase-2/
```

Try: watch the loading screen, let the cherry wave on the menu, hover Play, open Settings and the
two "Soon" entries, press Play, walk, press Esc, Restart, then return to the Main Menu. Resize
the window or use the browser's device mode for portrait and landscape phones.
