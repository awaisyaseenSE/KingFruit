# Project Status

**Last updated:** 2026-12-16
**Phase:** 1, Foundation and Fruit Paradise. **Complete; awaiting owner review.**
Per the brief, work stops here until Phase 1 is reviewed. No Phase 2 work has started.

---

## 1. Phase 1 deliverables

| Requirement | Status | Where |
| --- | --- | --- |
| Clean modular TypeScript + Vite + Three.js project | ✅ | `src/` (core, world, characters, camera, input, physics, materials, ui, utils) |
| Docs: README, AGENTS, GAME_DESIGN, ART_DIRECTION, ROADMAP, PROJECT_STATUS, ASSET_LICENSES | ✅ | repo root |
| References reviewed (all 31 images + 3 README.txt) and documented | ✅ | `ART_DIRECTION.md` §2 |
| `images/` preserved, untouched and not shipped | ✅ | not imported anywhere; absent from `dist/` |
| Lush grass | ✅ | 42k instanced wind-swaying blades (high tier), bend away from the player |
| Curved pathways | ✅ | 5 cobblestone paths + a round plaza, terrain-conforming with soft edges |
| Stylised fruit trees | ✅ | 40 trees inside the play area (cherry, orange, apple, lemon, peach, blossom; 12 hand-placed) + 120-tree forest ring with rounded pines; ~800 hanging/fallen fruits |
| Flowers and bushes | ✅ | 7 flower styles (2,800 on high, in 85 patches + meadow sprinkle), 80 bushes (flowering / berry) |
| Rounded decorative rocks | ✅ | 66 lumpy rocks with moss caps (pond rim, path sides, rim boulders) |
| Pond with animated water | ✅ | Custom water shader: depth tint, ripples, Fresnel sky, sun glints, animated foam; lily pads, lotus, reeds |
| Wooden bridge | ✅ | Arched plank bridge with posts, rails and piles; walkable |
| Floating ambient particles | ✅ | Pollen motes, drifting blossom petals, butterflies |
| Soft sunlight and shadows | ✅ | Warm sun + sky fill, soft PCF shadows following the player, baked contact AO |
| Central royal platform (future crown spot) | ✅ | Two marble tiers, gold trim, emblem inlay, red carpets, pedestal + velvet cushion, golden halo, light column, bollards, banners |
| Cherry: glossy red, stem + leaf, big animated eyes, cute face, small feet | ✅ | `src/characters/CherryCharacter.ts`, `parts/` |
| Idle breathing, blinking, squash and stretch | ✅ | plus gaze wander, idle hop, landing squash, stem spring, expression blending |
| WASD + arrows, smooth accel/decel, responsive rotation | ✅ | `CharacterController.ts` |
| Smooth elevated third-person camera | ✅ | `FollowCamera.ts` (look-ahead, orbit, zoom, terrain clearance) |
| Mobile virtual joystick | ✅ | floating joystick + Hop button + right-half camera drag |
| Basic environment collision | ✅ | 259 circle colliders in a spatial hash (trees, bushes, rocks, platform props, bridge rails) + pond SDF + world boundary |
| Production build | ✅ | `npm run build` |

Extras added because they serve the brief: a hop (Space or the Hop button, to show off squash and
stretch), foliage that dissolves when it would hide the player or block the camera, three quality
tiers, and automated visual and gameplay test scripts.

---

## 2. Testing actually performed (2026-12-16)

**Environment:** macOS, Google Chrome (headless, GPU via ANGLE/Metal) driven by `playwright-core`.
Desktop at 1600×900 on the **high** tier; phone emulation at 390×844 @2x with touch, which
auto-detected the **medium** tier. A low-tier pass was also rendered at 1600×900.

| Check | Result |
| --- | --- |
| `npm run build` (tsc + Vite) | ✅ passes. JS 108 kB + three.js 769 kB (≈232 kB gzipped total), `dist/` ≈ 1.0 MB including fonts |
| Production bundle served with `vite preview` | ✅ loads (~2 s), renders, 0 console errors; physics checks 11/11 against it |
| `npm run test:physics` | ✅ 11/11: acceleration, deceleration, pond blocking, bridge crossing (deck peaks at 1.71 m), tree collision, platform tier climbing, pedestal collision, world boundary, jump/land, no runtime errors |
| `npm run test:touch` | ✅ 5/5: touch detection, joystick forward, joystick right, Hop button, right-half camera orbit |
| `npm run shots` (9 desktop + 3 phone scenes) | ✅ reviewed visually; 0 console warnings or errors |
| Frame rate on this Mac (from the `?debug` overlay) | 57–60 fps on high (desktop) and medium (phone emulation) |

Screenshots from the final run are in `screenshots/` (git-ignored): `desktop-spawn`,
`desktop-closeup`, `desktop-closeup-side`, `desktop-walking`, `desktop-jump`, `desktop-platform`,
`desktop-pond-bridge`, `desktop-orchard`, `desktop-overview`, `mobile-spawn`, `mobile-walking`,
`mobile-platform`.

### Issues found through the screenshots and fixed

1. **Milky, washed-out image.** Bloom was catching all the sunlit grass and lighting was too hot.
   Raised the bloom threshold, lowered the fill light and toned down albedos (rocks, cobbles,
   marble, grass).
2. **All trees disappeared.** A sign error in the occlusion shader (three's `vViewPosition` is
   negated). Fixed.
3. **Camera inside canopies / large dithered slices.** Replaced per-fragment near-fading with
   per-tree fading (`aCenter` attribute). Fruit now fades with its tree instead of floating.
4. **Butterflies flying through the cherry.** They now flutter away from the player.
5. **Seam down the cherry's back.** Made the skin texture wrap seamlessly and removed the groove.
6. **Carpets broken at the step edges, and flickering where they meet the path.** Draped over the
   lips and raised above the path ribbons.
7. **Mostly blank frame on mobile at some camera angles.** Glossy specular highlights overflowed
   the half-float HDR buffer to Inf; bloom then smeared it across the screen. Added an HDR sanitise
   pass before bloom. Also removed CSS `backdrop-filter` from the HUD (expensive over a WebGL canvas
   on phones).
8. **Mobile hints overlapping the joystick.** Moved below the logo on touch devices.

---

## 3. Known limitations and what was *not* verified

- **No real phone or tablet has been tested.** Mobile was checked only through Chrome's device
  emulation on a Mac GPU, so the 60 fps figures are **not** representative of real mobile hardware.
  The medium tier still pushes about 1.4M triangles per frame (shadow pass included). Real-device
  profiling (especially low-end Android) is needed before release; budgets are in `core/Quality.ts`.
- Not tested in Safari or Firefox (only Chrome).
- No audio yet (planned for Phase 2).
- The occlusion fade uses screen-door dithering, which shows a fine dot pattern during the brief
  transition when a tree is close to the camera.
- Fallen cherry pairs on the ground stand upright on their stems (cosmetic).
- Banner shadows are rectangular (the pointed tip isn't alpha-tested in the shadow pass).
- World loading takes roughly 1.5–2 s on this machine (procedural generation). It may be slower on
  phones; the loading screen reports progress.

---

## 4. Suggested next steps (Phase 2, after review)

1. Golden crown model and pick-up/carry/drop on the Royal Platform.
2. Match flow (countdown → play → results) with crown-time scoring and HUD.
3. Audio pass (CC0 music and SFX, mute toggle).
4. Real-device performance pass on at least one mid-range Android phone and one iPhone.

## 5. How to review

```bash
npm install
npm run dev            # open http://localhost:5173 (add ?debug for the FPS overlay)
```

Try: walk to the platform and hop up the tiers, cross the bridge, walk under the orchard trees
(foliage clears around you), orbit the camera with drag or Q/E, and open the page on a phone on the
same network (Vite prints a "Network" URL).
