# Project Status

**Last updated:** 2026-12-17
**Phase:** 4, Competitive AI & Golden Crown. **Complete; awaiting owner review.**
Phases 1–3 are approved. Nothing from later phases has started: no online multiplayer, new maps,
shop, coins, achievements, daily rewards, real money, ads, CrazyGames SDK or paid assets/backends.

Git: Phase 3 was committed as a checkpoint (`c322d4d`) before Phase 4 began. The checkpoint
excludes `images/Phase3-images/` and `images/Phase4-images/`, which remain untracked and untouched.
The Phase 4 changes are left uncommitted for review (`git status` / `git diff`).

---

## 1. Phase 4 deliverables

| Requirement | Status | Where / notes |
| --- | --- | --- |
| Read docs, code, Phase 3 results; checkpoint Phase 3 | ✅ | Commit `c322d4d` |
| Reviewed `images/Phase4-images/` incl. `README.txt` | ✅ | `ART_DIRECTION.md` §10. Not imported, copied or shipped (`dist/` has no images; `src/` never references `images/`) |
| ~10 AI opponents, fewer on Low, fixed per match | ✅ | 10 on Medium/High, 6 on Low (`MATCH.bots`) |
| Original names, distinct readable looks from existing models | ✅ | 12 original names with accent colours; bots use the six approved fruit models (stage = model) |
| Five personalities | ✅ | Collector, Hunter, Survivor, Opportunist, Crown Hunter (`PERSONALITIES`); all five appear in every 10-bot match |
| Navigation (paths, bridge, platform; avoid water, trees, rocks, walls); no loops/stuck | ✅ | `BotBrain`: 11 steering probes against the collision world, pond routing via the bridge and a shore ring, stuck detection with target ban + escape. Simulations: 0 stuck, 0 in water, 0 out of bounds |
| Bots collect real fruit, same XP rules, evolve through all six stages | ✅ | Same `Match` code path as the player; XP verified per bot against its event ledger |
| Chase weaker, flee stronger, use power-ups, compete with each other | ✅ | Tested (hunt / flee scenarios, bot-on-bot absorption, bots pick up power-ups, Kings chase the holder) |
| Staggered updates; no cheats or impossible knowledge | ✅ | Think every ~0.22 s + reaction + jitter, staggered start; 34 m perception; speed never above the stage limit × power-up/crown factor (measured) |
| Size-based nonviolent absorption, sustained contact, equal stages immune | ✅ | 1-stage gap, 0.75 s contact, progress decays on escape |
| Danger/vulnerability indicators, particles, sounds, XP rewards | ✅ | Red/green/cream name tags, "Escape!" / "Absorbing…" meters, red vignette, juice burst, procedural sounds; reward 12 + 8 × victim stage |
| No instant unavoidable eliminations, no farming, shield + spawn protection respected | ✅ | 3.5 s spawn protection, 30 s same-pair cooldown, Golden Shield blocks |
| Safe respawn with configurable XP penalty | ✅ | 2.5 s; farthest spawn from bigger fruit; loses 35% of in-stage XP, never a stage |
| Match flow with explicit states, results exactly once | ✅ | menu → camera → 3-2-1 → play → crown/time-out → results → Play Again / Main Menu |
| 5-minute matches; time-out ranking with tie-breaks, communicated | ✅ | XP → crown time → fruit collected; rule shown on the results screen |
| Golden Crown (separate from the cosmetic crown): spawn with announcement, beam, direction indicator, message | ✅ | `CrownObjective`; toast, gold beam, edge arrow, objective pill; 15 s descent |
| Kings-only capture; floating crown/aura; 20 s defence countdown; AI Kings pursue; HUD holder/time | ✅ | |
| Fair stealing with progress, transfer immunity, countdown reset; invalid holder → return | ✅ | 1.1 s contact, 3.5 s immunity, shield blocks stealing |
| Simultaneous contacts, timer expiry, pause, restart, repeated sessions | ✅ | All tested (§2) |
| Four power-ups with model, icon, colours, pickup feedback, sound, duration indicator; fair; no stacking | ✅ | Speed Boost, Golden Shield, Fruit Magnet, Double XP; max 2 effects, same kind refreshes |
| HUD: stage, XP, timer, rank, live board, fruit, power-ups, crown, holder, countdown, pause; responsive; tips | ✅ | Checked on desktop, phone portrait and phone landscape (emulated) |
| Results: victory and friendly defeat, real stats, timeout vs crown distinguished, no coins | ✅ | `ui/Results.ts` |
| Audio: absorb, power-up, crown spawn/capture/steal, ticks, victory, defeat; SFX setting; Reduce Motion | ✅ | All procedural on the SFX bus. **Not listened to** in headless tests (code paths only) |
| Performance: shared assets, pooling, LOD, culling, staggered AI, spatial grid, capped particles; measured vs Phase 3 | ✅ | §3 |
| Session: fresh matches, pause freezes all, exact resume, restart resets, menu mascot, no leaks | ✅ | §2 |
| Tests + seeded simulations; screenshots in `screenshots/phase-4/`; dev and production builds | ✅ | §2, §4 |
| Docs | ✅ | PROJECT_STATUS, GAME_DESIGN §2d, ART_DIRECTION §10, ROADMAP, README, AGENTS, ASSET_LICENSES |

### New files

`src/gameplay/`: `MatchConfig.ts` (every Phase 4 rule), `Match.ts` (controller), `Participant.ts`,
`BotBrain.ts` (AI), `BotVisuals.ts` (rig/statue LOD), `PowerUps.ts`, `CrownObjective.ts`;
`src/ui/`: `MatchHud.ts`, `Results.ts`; `scripts/`: `match-check.mjs`, `match-sim.mjs`, `p4-shots.mjs`.

### Changes to existing Phase 1–3 behaviour

- **Play now starts a match:** a 3-2-1 countdown replaces the area title card; pause works during
  the countdown; the game ends in a results screen; Restart and Main Menu also work from it.
- **Fruit count** is 18 + 2 per participant (40 with 10 bots, the Phase 3 number; 32 on Low)
  and the layout is reseeded every match (Phase 3 used one fixed layout).
- **Collectibles** accept several collectors, the magnet, a spatial grid query and a per-match count.
- **Characters:** `FruitCharacter` can build a low-detail version (used only to bake distant bot
  statues); skin geometry is cached per fruit. The player's models are unchanged.
- **HUD:** new top-centre timer/objective, rank and leaderboard on the right, power-up timers under
  the XP bar. `Leaderboard` reuses its rows.
- **Debug-only:** `?seed=`, `?bots=` (0 = solo), `debugTimeScale`, `debugAutopilot`,
  `debugParticipantStage`, `debugPlaceBot`, `debugLandCrown`, `match.debugEnd`,
  `powerups.debugArrange`; reachable only through `?debug`.
- **Test suites:** physics and gameplay checks now run with `bots=0` (solo, deterministic) so they
  keep testing the Phase 1–3 rules in isolation; ui/touch checks run with opponents. Waits were
  lengthened for the countdown; the UI leak check now bounds GPU uploads by everything the game
  owns (scene + pooled models) because near-bot rigs are attached only while in use.

---

## 2. Testing actually performed (2026-12-17)

macOS, Google Chrome (headless, GPU via ANGLE/Metal) through `playwright-core`. Phone sizes are
Chrome device emulation with touch. **No real phone or tablet was used, no human playtest was
run, and the sounds were not listened to.**

| Check | Dev server | Production build (`vite preview`) |
| --- | --- | --- |
| `npm run build` (tsc + Vite) | ✅ | JS 301 kB (97 kB gz) + three.js 769 kB (194 kB gz) + CSS 70 kB (15 kB gz); `dist/` 1.3 MB |
| `test:physics` | ✅ 11/11 | ✅ 11/11 |
| `test:touch` | ✅ 7/7 | ✅ 7/7 |
| `test:ui` | ✅ 40/40 | ✅ 40/40 |
| `test:gameplay` (solo) | ✅ 21/21 | ✅ 21/21 |
| `test:match` (new) | ✅ 94/94 | ✅ 94/94 |
| `shots:p4` | ✅ 17 PNGs reviewed, 0 console warnings/errors | — |

The production run used the final code. The dev-server runs came before the last change, which
moved the crown arrow below the timer and hid it while the crown is on screen.

**`test:match` (94 checks) covers:**
- **Start:** no match on the menu; the countdown is shown and nobody can move; pausing freezes it;
  exactly one GO; 10 bots with unique names and colours; all five personalities; safe spawns.
- **AI (80 s of natural play at 4×):** every bot travels (450–590 m) and collects (13–34 fruit);
  they evolve; 0 in water, 0 out of bounds, 0 stuck, 0 above their speed limit; they pick up
  power-ups; decisions include fruit, hunt, flee, power-up and wander; **every bot's XP equals its
  collect/absorb event ledger**; any absorptions had a stage gap of at least 1.
- **Pursuit and avoidance:** a Hunter closes 7 m → 1 m on a cherry; a Survivor runs from a
  Pineapple (5.5 m → 13 m).
- **Absorption:**
  - It is not instant: progress is about 40% after 0.3 s. Then absorbed, with a 20 XP reward and
    a −10 XP in-stage penalty (the stage is kept).
  - HUD toast; safe respawn with protection; protection, the repeat cooldown and the shield all
    block it; another attacker still can absorb.
  - Equal stages are pushed apart; escape decays the progress; two attackers produce one absorption.
  - A bot absorbs the player, and the player's input is ignored until respawn.
- **Power-ups:**
  - Each kind is picked up by walking into it: full duration, HUD slot shown.
  - Speed: 6.2 → 8.4 m/s. Magnet: pulls fruit from 4.5 m (control: none without it). Double: 5 → 10 XP.
  - They expire on time, with an event and the slot hidden. Same kind refreshes; at most 2 kinds.
- **Crown:**
  - Nothing until the first King, then spawn, announcement and a "lands in 15 s" pill.
  - It cannot be taken while descending, nor by a non-King. A King captures it (×0.92 speed, HUD
    "Defend the crown!").
  - Transfer immunity; steal progress is shown; a steal by sustained contact resets the defence;
    a shield blocks stealing; stealing back works.
  - An invalid holder returns the crown; two Kings arriving on the same frame produce one capture;
    pause freezes the defence.
- **Results:** a bot crown victory gives the player a defeat screen with the real winner and rank;
  one end event and one results screen; results freeze the match and Escape does nothing.
  Player crown victory shows "Victory!" with "Crown defended".
- **Time-out and ties:** a time-out ends at 0:00; ties are broken by crown time, then fruit (order
  3, 2, 1 as built); labelled "Time's Up!" / "Time-out win" with the rule shown. A crown defence and
  the time-out on the same frame end once, won by the crown.
- **Pause and replay:**
  - Pause freezes match time, absorption, power-up, crown-arrival and respawn timers; resume continues.
  - Play Again resets every participant, the crown, power-ups and stats.
  - Main Menu restores the cherry with no match, bots, crown or results.
  - 5 replay cycles (results → Play Again → results → Main Menu → Play): menu snapshots identical
    (listeners 73, DOM 1014, objects 429, geometries 238, rig pool 12, textures 45, programs 119);
    heap 77.7 → 78.1 MB.
- **Mobile, portrait and landscape:** the joystick moves the player in a match; the timer, rank,
  crown pill and power-ups are visible; nothing overlaps the joystick, Hop or other HUD items, and
  nothing is off screen; the leaderboard is hidden in the compact layouts.

**Bugs found by testing and fixed this phase:**
- Results could be missed when an end was forced between frames (pending event queue added).
- Bots got stuck at pond waypoints (shore ring added; the waypoint already reached is skipped).
- Phone portrait: the results panel overflowed. Phone landscape: the results title was clipped and
  the crown pill hit the XP medal.
- The crown arrow covered the HUD and showed while the crown was on screen.
- The held objective crown looked too much like the King's cosmetic crown (now larger, higher,
  with a brighter aura).
- `?bots` parsing turned "missing" into 0 bots in debug sessions.

### Balance: automated simulations (not human play)

`npm run sim`: whole matches at 6× with an autopilot player (an Opportunist bot), Low quality,
10 bots, seeds 101–1010:

| Measure | Result |
| --- | --- |
| Outcome | **5 crown victories, 5 time-outs** |
| Duration | crown wins 155–177 s; time-outs 300 s; average 234 s |
| First King | 120–180 s, average 142 s; first capture average 157 s |
| Absorptions / steals per match | 6–17 / 0 (crown wins) or 4–6 (time-outs) |
| Autopilot player | King in 5/10, average rank 4.5, 0 wins |
| Health | 0 stuck, 0 in water, 0 out of bounds, 0 repeat absorptions, 0 errors |

Tuning history (earlier configs): first runs ended in ~2 min with an uncontested first King every
time → more fruit per participant, catch-up XP, a 15 s crown descent, holder ×0.92, steal 1.1 s,
immunity 3.5 s. The remaining pattern is bimodal (see §5): a lone first King wins ~35 s after
becoming King; with several Kings the crown changes hands and the match goes to time.

The solo pacing bot (`npm run balance`, Phase 3 numbers) was not re-run; solo collection rules
did not change.

---

## 3. Performance (Phase 3 checkpoint `c322d4d` vs Phase 4, production builds)

`scripts/perf-check.mjs` on this Mac (1280×720, shadow pass included). "Crowd" is new: every bot
within ~4–7 m of the platform, five of them Kings, camera at the plaza. Triangles / draw calls:

| Tier | Spot | Phase 3 | Phase 4 | Phase 4 crowd (5 Kings) |
| --- | --- | --- | --- | --- |
| Low (6 bots) | plaza | 926k / 232 | 967–973k / 254–255 | 1,120k / 258–261 |
| Medium (10 bots) | plaza | 1,064k / 248–251 | 1,258–1,285k / 285–334 | 1,584–1,628k / 372–435 |
| High (10 bots) | plaza | 1,669k / 256 | 1,847–1,901k / 273–339 | 2,245–2,290k / 519–577 |
| Phone emulation (Medium) | plaza | 1,000k / 222 | 1,189k / 275 | 1,524k / 323 |
| all | main menu | unchanged (no bots on the menu) | | |

Counts vary between runs because the bots move.

**Frame times.** With vsync (the normal case) every scene on every tier, including the crowd, ran
at 16.7 ms average / 16.7–16.8 ms p95 (60 fps, no drops). The one exception was a single hitch
once on High at the plaza, which did not repeat in two more runs. To compare real cost, the new
`--uncapped` mode turns vsync off (headless, so treat these as relative):

| Tier | Plaza, Phase 3 → Phase 4 (avg ms) | Phase 4 crowd avg / p95 (ms) |
| --- | --- | --- |
| Low | 2.6 → 4.2 | 4.5 / 7.3 |
| Medium | 6.2 → 8.0 | 9.4 / 15.6 |
| High | 10.9 → 12.5 | 19.7 / 31.1 |
| Phone emulation (Medium, 390×844 @2×) | 9.5 → 9.7 | 12.2 / 15.3 |

**Memory and load** (after load, GC'd): geometries 173–178 → 270–480 (baked statues and pooled
rigs), textures 26–39 → 31–45, programs 50–102 → 56–116, JS heap 45–54 → 59–81 MB. Load to menu
on this Mac about 1.9–2.7 s (Phase 3: 1.8–2.6 s); one outlier of 5.4 s on High.

**What keeps it bounded:**
- Near bots use full rigs from a fixed pool: 1 / 2 / 3 per stage on Low / Medium / High, within
  11 / 14 / 17 m of the camera. Far bots are instanced low-detail statues baked per stage,
  13–25 draw calls for all of them.
- Bot AI thinks a few times per second, staggered; the fruit grid is 8 m.
- Shields and trails are pooled, and particles stay inside the existing pool.
- Paused: 0 frames rendered.

**Not claimed:** phone or tablet performance. The High crowd case is the heaviest measured scene
(≈2.3M triangles); it held 60 fps on this Mac with vsync.

---

## 4. Screenshots (`screenshots/phase-4/`, all reviewed; console logs clean)

- Desktop 1600×900, High:
  - `countdown`, `gameplay-crowd` (HUD, live board, name tags)
  - `powerups-lineup` (all four models), `powerup-active` (shield bubble + speed, HUD timers)
  - `absorb-approach`, `absorb-progress` (meter), `absorb-burst` (toast, +XP)
  - `crown-descending` (beam, objective pill), `crown-landed`, `crown-captured`, `crown-defense-chase`
  - `victory` (crown defended), `defeat-timeout` (Time's Up, bot winner, real rank)
- Phone portrait 390×844 and landscape 844×390 (emulated): `*-hud-crown`, `*-victory`

---

## 5. Known issues and limitations

- **No real-device testing and no human playtests.** All balance data comes from bots.
- **Bimodal outcome:**
  - If the first King gets the crown before anyone else becomes King, nobody can steal it, and
    they win about 35 s after becoming King. This happened in 5 of 10 simulations.
  - Otherwise several Kings trade the crown and the match usually ends on time.
  - Options for later, after playtests: a longer descent, faster catch-up near the end, or a
    longer defence when no rival King exists.
- The autopilot player never won a simulation, because it plays like an average bot. Whether the
  AI is too strong for real players needs playtesting.
- **Sounds were not listened to.** No music yet.
- **High-tier crowd cost:** the crowd scene with five Kings reaches ≈2.3M triangles and 520–580
  draw calls. It held 60 fps here, but it is the first thing to watch on weaker GPUs.
- Bots don't use Hop strategically (only to unstick); they don't swim or take shortcuts across
  the pond.
- Name tags can overlap each other in dense crowds.
- On phones the portrait tip bubble can briefly cover the player for 5 s (once per tip).
- Earlier-phase limitations remain (Phase 3: cape fur edge from some angles, chain reads as a belt
  from the front; Phase 1/2: foliage fade dither, soft near-camera grass under the menu).

## 6. How to review

```bash
npm install
npm run dev            # http://localhost:5173  (?debug for the FPS overlay; ?debug&seed=7 for a fixed match)
npm test               # physics 11 + touch 7 + UI 40 + gameplay 21 + match 94 (dev server running)
npm run shots:p4       # regenerate screenshots/phase-4/
npm run sim -- --seeds 1,2,3      # seeded whole-match simulations
npm run perf -- --quality medium [--uncapped]
```

Press Play and wait for the 3-2-1:
- Collect fruit and watch the rank and leaderboard. Red names can absorb you; green names you can
  absorb by staying pressed against them.
- Grab power-ups.
- Once anyone reaches King Watermelon, the Golden Crown descends on the platform. As a King, claim
  it and survive 20 s, or steal it from the holder.
- Also try: pausing during the countdown, a steal, or an absorption; Play Again; Main Menu; and
  Reduce Motion.
