# Project Status

**Last updated:** 2026-12-18
**Phase:** 6, Premium Game Polish & Optimization. **Complete; awaiting owner review.**

- Phases 1–3 are approved.
- Phases 4 and 5 were finished, and the owner moved on with the next brief. Their reports are in
  git history (`f1dec0c`, `7f9b450`).
- Nothing has been published or deployed. There are no ads, SDKs, paid assets or new
  dependencies.

**Owner review feedback (2026-12-18):** "When I move back, the map behind isn't shown." The
camera only turned when the player orbited it by hand, so running back toward the camera hid the
way ahead.
- **Change:** an auto-follow camera now eases round behind the direction of travel, with a
  locked movement frame so holding back runs straight instead of circling. Details are in
  GAME_DESIGN §7. The code is in `FollowCamera.updateInputFrame` / `follow`, wired in
  `Game.tick`.
- **Measured** (keyboard in Chrome, `bots=0`):
  - Holding S keeps the travel direction fixed at 180° while the camera swings from 0° to −177°
    in about 2 s. W afterwards continues the same way.
  - D runs straight as the camera swings 90°, and W+D curves round.
  - A 0.6 s tap of S turns the camera about 49°.
- All earlier suites were rerun on the dev server after the change (results in §2).
- Not yet felt by a human; please try it.

**Owner review feedback 2 (2026-12-18):** "The other fruit absorb me and my speed is lower; I
need a way to protect myself." The owner chose a **Dash** from four options (dash, smaller fruit
faster, hiding in bushes, harder absorbing).
- **The rule** is the same for everyone (details in GAME_DESIGN §2f, numbers in
  `MatchConfig.DASH`):
  - `Shift`, or the touch **Dash** button: a 0.3 s burst at 2.1× top speed, then a 5 s cooldown.
  - Dashing clears absorb progress, and a dashing fruit can't be absorbed.
  - The crown holder can't dash.
  - Bots dash only to escape.
- **UI:**
  - On desktop, a cooldown-ring chip sits at the bottom left, and the hints include "Shift dash".
  - On touch, the Dash button sits above-left of Hop, or above Hop on phones narrower than
    380 px.
  - The danger tip and the Escape meter mention the dash.
  - On touch screens, match tips now wait until the control hints are gone. On 320×568 and in
    landscape, the tip used to cover the hints.
- **Effects:** a procedural swish sound, plus a dust puff and a ring from the pooled particles
  and rings.
- **Measured (`test:qa`, Chrome):**
  - Speed 6.2 → 13.0 m/s during the burst, with the cooldown starting at 4.93 s.
  - A second press during the cooldown is ignored.
  - Absorb progress 0.33 → 0 on dash, with the player still alive throughout the burst.
  - The crown holder's dash is refused.
  - Bots dashed 33 times in one natural 5-minute match (seed 21, Low).
  - The touch button works.
- **Not playtested by a human.** How the dash changes balance (how often small fruit now
  escape) is untested beyond the simulation above.

**Git:** Phase 5 was committed as a checkpoint (`7f9b450`) before Phase 6 began; `images/` was
excluded and remains untouched. Phase 6 is left uncommitted for review.

---

## 1. Phase 6 deliverables

### Preparation

| Item | Status | Notes |
| --- | --- | --- |
| Review project, docs, references, git; verify Phase 5; checkpoint | ✅ | Phase 5 verified by its full production test run (all six suites passed) and a fresh build, then committed as `7f9b450`. No Phase 6 reference images exist |

### Premium UI/UX

| Item | Status | Notes |
| --- | --- | --- |
| Polish menu, wardrobe, trophies, HUD | ✅ | Shine sweep on buttons (hover and keyboard focus). Shop cards and trophy rows stagger in when a tab opens. The wardrobe picker caption shows the fruit and stage. The menu coin counter counts up and bounces after a match. Phone HUD fixes: hints no longer cover the timer in portrait, and tips stay above the controls on short screens |
| "Character selection" | ⚠️ | The game has no character selection: every match starts as Cherry and evolves. Rather than change the design, the polish went into the Wardrobe's fruit picker |
| Smooth transitions, button animations | ✅ | Existing transitions kept (menu ⇄ wardrobe slide, camera flight, veil, modal springs, results entrance). Shine, stagger and count-up added; Reduce Motion turns them off |
| Every existing button works | ✅ | QA suite clicks every button on every screen (§2) |

### Visual effects

| Item | Status | Notes |
| --- | --- | --- |
| Fruit collection particles | ✅ | A flash and a coloured ground ring added to the juice and sparkles |
| Evolution animation | ✅ | A rising light column and a ground wave added |
| Golden sparkles, crown glow | ✅ | Gold stars orbit the landed or held Golden Crown |
| Power-up effects | ✅ | Fruit Magnet: red motes drawn inward (shield bubble, speed and Double XP trails already existed) |
| Environmental animation | ✅ | Pond ripples and an occasional fish-jump splash near the camera |
| Victory celebration | ✅ | Confetti plus an 8 s fireworks show (4 s with Reduce Motion), in 7 colours with a pop sound. The results camera flattens so the sky is in frame |
| No heavy effects | ✅ | Everything uses the existing pooled particles (2 draw calls) plus 8 pooled rings, scaled by quality and Reduce Motion. Frame times unchanged (§3) |

### Sound and music

| Item | Status | Notes |
| --- | --- | --- |
| Background music | ✅ | Original procedural tracks (`audio/Music.ts`): menu, match, crown phase, results loop |
| Victory and defeat music | ✅ | Brass-and-bell fanfare; a gentle "try again" phrase; then the results loop |
| Collection, evolution, click, crown, countdown sounds | ✅ | Already present from Phases 2–5; the victory and defeat sound effects were made non-melodic so they don't clash with the music |
| Separate music and SFX volumes | ✅ | Settings had both; the Music slider is no longer marked "Coming soon" |
| Only original or free audio | ✅ | All synthesised at runtime; no audio files |

### Mobile experience

| Item | Status | Notes |
| --- | --- | --- |
| Joystick responsiveness | ✅ | The stick follows the thumb past its rim (reverse without lifting), travel scales with the screen (48–72 px), and the dead zone dropped from 12% to 8% |
| Thumb-friendly controls | ✅ | Existing layout; hints and tips now stay clear of them |
| No scrolling, zooming or selection | ✅ | iOS `gesturestart`, double-tap, long-press callouts, context menu, ctrl+wheel and page drags are blocked; panels still scroll |
| Screen sizes | ✅ | Tested at 9 sizes from 320×568 to 1920×1080 (§2) |
| HUD does not obstruct gameplay | ✅ | Overlap checks on all sizes; portrait hint and tip fixes |
| Android Chrome / iPhone Safari | ⚠️ partial | Chrome mobile emulation, plus the WebKit engine (Safari's engine) via Playwright with an iPhone viewport. **No real Android or iPhone was used** |

### Performance

| Item | Status | Notes |
| --- | --- | --- |
| Optimise models, textures, shadows, particles, draw calls | ✅ | New effects add no draw calls beyond the pools. The world's static geometry releases its CPU copy after upload. Earlier phases already did merging, instancing, LOD and per-tier shadows |
| 60 fps capable, 30+ fps low-end | ✅ on this Mac / ⚠️ phones | 60 fps here on every tier. **Adaptive resolution** steps down (to 60%) when frames fall below ~45 fps and recovers when smooth. Real low-end devices not tested |
| Automatic quality adjustment | ✅ | Adaptive resolution, on top of the Auto tier detection |
| Loading time | ⚠️ unchanged | Removed one of three shader-compile passes and shortened the final delay, but the load to the menu stayed about 2.5 s on this Mac (median of 5: 2.46 s → 2.49 s) |
| Memory | ✅ | JS heap −21 to −28 MB on every tier (−34% on Medium/High) (§3) |
| Leaks and console errors | ✅ | All leak checks pass; console clean in every suite and screenshot run |

### Quality assurance

| Item | Status | Notes |
| --- | --- | --- |
| All fruit characters | ✅ | QA suite: all six render as the active character and walk |
| AI, evolution, power-ups, crown, match completion | ✅ | Match suite (94 checks) plus a full natural QA match |
| Victory, defeat, restart, navigation | ✅ | Every button, results and pause flows |
| Earlier features still work | ✅ | All earlier suites pass on the production build |

### New and changed files

- New: `src/audio/Music.ts`, `scripts/qa-check.mjs`, `scripts/p6-shots.mjs`.
- `src/gameplay/Effects.ts`: rings, fireworks, crown sparkles, light column, magnet field,
  ripples and splash.
- `src/core/Game.ts`: music flow, effects wiring, pond ambience, adaptive resolution, static
  geometry release, compile passes.
- Other changes:
  - `Renderer.ts`: render scale.
  - `AudioManager.ts`: music API; non-melodic victory/defeat SFX; firework sound.
  - `VirtualJoystick.ts`: follow, scaled radius.
  - `main.ts`: gesture guards.
  - `Wardrobe.ts`, `Trophies.ts`, `components.ts` (`CoinCounter.animateTo`).
  - `progression.css`: Phase 6 polish.
  - `screens.css`: joystick ring scales.
  - `SettingsPanel.ts`: Music no longer "Coming soon".
- Tests: `progression-check` now waits for the menu coin count-up.

---

## 2. Testing actually performed (2026-12-17)

macOS, Google Chrome (headless, GPU via ANGLE/Metal) through `playwright-core`, plus
**Playwright's WebKit** (the Safari engine) for the compatibility checks. Phone and tablet sizes
are emulation. **No real phone or tablet was used, no human playtest was run, and the music was
verified by measuring the audio signal, not by listening.**

| Suite | Production build (`vite preview`) |
| --- | --- |
| `npm run build` (tsc + Vite) | ✅ JS 393 kB (124 kB gz) + three.js 769 kB (194 kB gz) + CSS 93 kB (19 kB gz); `dist/` 1.4 MB |
| `test:physics` | ✅ 11/11 |
| `test:touch` | ✅ 7/7 |
| `test:ui` | ✅ 40/40 |
| `test:gameplay` | ✅ 21/21 |
| `test:match` | ✅ 94/94 |
| `test:progression` | ✅ 68/68 |
| `test:qa` (new) | ✅ 40/40 (47/47 after the review changes, see below) |
| `shots:p6` | ✅ 18 PNGs reviewed, consoles clean |

**After the owner-review changes (auto-follow camera + Dash), 2026-12-18, dev server:**
build ✅, physics 11/11, touch 7/7, UI 40/40, gameplay 21/21, match 94/94, progression 68/68,
QA 47/47 (WebKit included). The seven new QA checks cover:
- the dash burst and its cooldown
- a second press during the cooldown being ignored
- escaping an absorb
- the crown-holder rule
- bot dashes in a natural match
- the touch Dash button
- no runtime errors
The layout check now also requires the Dash button and the leaderboard to clear the joystick,
Hop and each other at all nine sizes.

**`test:qa` (originally 40 checks) covers:**
- **Buttons:** every button on every screen.
  - Settings (segmented, toggles, sliders)
  - Wardrobe (5 tabs, 6 fruit buttons, Buy → Cancel, Buy → Confirm, Take off, Equip, Back)
  - Trophies (tabs, Done, ✕)
  - HUD pause, Resume, Settings, Restart, Main Menu
  - Results Play Again and Main Menu
- **Characters:** all six fruits render as the active character (one model, its own radius) and
  walk.
- **Full match:** a complete autopilot match ends in results with coins.
- **Audio** (measured RMS on the buses):
  - The menu and match tracks play, and pause ducks the music (0.095 → 0.036).
  - Music volume 0 silences music while sound effects still play.
  - The crown theme kicks in; victory music plays, then the results loop; the menu theme returns.
- **Adaptive resolution:** 30 fps frames step the resolution down to 0.6× (never lower);
  smooth frames restore 1.0×.
- **Mobile:**
  - Scrolling, selection, pinch, double-tap and the context menu are blocked; the shop grid
    still scrolls.
  - The joystick follows past its rim and reverses without lifting.
- **Layouts:** at 9 sizes (320×568, 360×740, 412×915, 740×360, 915×412, 768×1024, 1024×768,
  1366×768, 1920×1080), the menu, HUD and wardrobe are on screen with no HUD/control overlap.
- **WebKit** (iPhone viewport): loads, renders with WebGL2, plays a match, opens the wardrobe,
  no errors.

**Bugs found and fixed this phase:**
- Fireworks were invisible from the results camera (too high, behind trees, washed white).
- Magnet motes piled up as a white blob on the fruit.
- Stagger animations replayed on every shop tap.
- Portrait hints covered the match timer, and tips covered the controls on short phones (both
  from Phase 4).
- `ui-check` "Wardrobe opens the wardrobe screen" was flaky: it sampled at exactly 600 ms while
  the menu's hide transition takes ~520–620 ms. The game was fine; the check now waits (up to
  2.5 s) for the condition instead of a fixed sleep.

**Final re-verification (2026-12-18):** after the last portrait CSS fix, the production build
was rebuilt and `test:touch` (7/7), `test:ui` (40/40, run twice) and `test:qa` (40/40, WebKit
included) were rerun on it. Playwright's WebKit had been removed from the machine's cache and
was reinstalled for this (testing tool only, not a project dependency).

---

## 3. Performance (Phase 5 checkpoint `7f9b450` vs Phase 6, production builds)

`perf-check --uncapped` on this Mac (1280×720, vsync off: relative numbers).

| Tier | Scene | Phase 5 | Phase 6 |
| --- | --- | --- | --- |
| Low | plaza | 1,013k tris / 297 calls / 2.71 ms | 965k / 252 / 2.61 ms |
| Low | crowd of 5 Kings | 1,112k / 256 / 2.62 ms | 1,109k / 253 / 2.62 ms |
| Medium | plaza | 1,311k / 329 / 5.04 ms | 1,227k / 270 / 4.75 ms |
| Medium | crowd of 5 Kings | 1,631k / 405 / 5.11 ms | 1,588k / 357 / 5.14 ms |
| High | plaza | 1,827k / 305 / 6.88 ms | 1,834k / 296 / 6.63 ms |
| High | crowd of 5 Kings | 2,256k / 519 / 7.60 ms | 2,249k / 512 / 7.46 ms |
| Phone emulation (Medium) | plaza | 1,206k / 243 / 4.84 ms | 1,209k / 247 / 4.48 ms |

Bots move, so gameplay scenes vary by about ±50 calls between runs. The new effects only draw
while they play.

| Memory (JS heap after load) | Phase 5 | Phase 6 |
| --- | --- | --- |
| Low | 59.3 MB | **38.3 MB** |
| Medium | 68.4 MB | **46.3 MB** |
| High | 81.4 MB | **53.4 MB** |
| Phone emulation | 68.2 MB | **47.4 MB** |

- **Load to menu** (5 runs each, Medium): median 2.46 s (Phase 5) vs 2.49 s (Phase 6), so not
  reduced.
- **GPU resources:** geometries, textures and shader programs are unchanged.
- **Not measured:** real phones.

---

## 4. Screenshots (`screenshots/phase-6/`, all reviewed; consoles clean)

- **Effects:**
  - `fx-pickup-pop`, `fx-evolution-light-column`, `fx-magnet-field`, `fx-crown-sparkles`
  - `fx-pond-ripples-splash`
  - `victory-fireworks-a`, `victory-fireworks-b` (UI hidden), `victory-results-fireworks`
- **UI:** `menu-coin-countup`, `settings-music-and-sfx`, `menu-play-hover-shine`,
  `wardrobe-fruit-caption`.
- **Phones:** `phone-portrait-*` and `phone-landscape-*`: menu, joystick in use, and adaptive
  resolution (the overlay shows ×0.8).

---

## 5. Known issues and limitations

- **No real devices:** nothing was tested on a real Android phone or iPhone. Safari compatibility
  was checked with Playwright's WebKit engine only.
- **No human playtests**, and the music was verified by signal measurements, not by ear.
- **Load time** was not reduced (about 2.5 s here). The heaviest stages are building the trees
  (0.42 s) and shader compilation.
- **Daytime fireworks** are softer than night fireworks would be. They are in frame for the
  player's victory; the results panel covers the centre of the screen.
- **Adaptive resolution** lowers sharpness on slow devices before frame rate suffers; it does
  not change the quality tier (densities) at runtime.
- **No character selection**, by design (see §1).
- Phase 4 balance notes still apply (a lone first King can win quickly), and the coin pacing
  is calculated, not playtested.
- Ambient blossom petals can drift right in front of a close camera (seen in a screenshot); this
  is by design.

## 6. How to review

```bash
npm install
npm run dev            # dev server (see the URL it prints)
npm test               # all seven suites (dev server running); about 35 minutes
npm run test:qa        # just the Phase 6 QA suite
npm run shots:p6       # regenerate screenshots/phase-6/
```

- Turn the sound on and listen through a whole match: menu music, match music, the faster theme
  when the crown appears, then a victory or defeat.
- Pause to hear the music duck. Try the Music and Sound effects sliders separately.
- Win a match to see the fireworks.
- On a phone, try the joystick: slide past the rim and swing back.
