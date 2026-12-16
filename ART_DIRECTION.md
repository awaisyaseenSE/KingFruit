# King Fruit: Crown Rush — Art Direction

This document is the visual rulebook for the game. It was written after reviewing every image in
`images/` (31 references across three folders) and the three `README.txt` notes. The references are
**inspiration only**: no reference image, character or layout is copied or shipped. Everything in
the game is modelled and painted procedurally in code.

---

## 1. North star

> **Premium, toy-like 3D fruit characters living in a sun-drenched storybook garden.**

The target feel is a high-end animated film still turned into a playable casual game: soft, rounded,
glossy, warm and readable at a glance on a phone screen.

Three words to test every asset against: **Juicy · Rounded · Alive**.

---

## 2. What the references taught us

### 2.1 `images/Main-character-reference/` (11 images)

The folder note (Urdu) asks for: big, shiny, expressive eyes; cute small hands and feet; glossy fruit
material; natural fruit shape and surface detail; soft shadows and beautiful lighting; cute
expressions and smooth animation.

| Observation across the references | Rule we adopted |
| --- | --- |
| The fruit body *is* the character: the silhouette stays a recognisable fruit, not a humanoid with a fruit head. | Body = the whole fruit. Limbs are small add-ons. |
| Eyes are huge (about 30–40% of face width), glossy, with **two catchlights** (large upper, small lower) and a warm brown or deep-red iris. Some designs add a lash line. | `CartoonEye`: tall oval sclera, painted iris cap, 3 unlit catchlights, body-coloured lids with a dark lash line. |
| Skin reads as wet or glossy: sharp specular plus a soft broad highlight, with a warm rim at the silhouette. | `MeshPhysicalMaterial` with clearcoat plus a Fresnel rim patch (fake subsurface). |
| Natural surface detail is subtle (cherry lenticels, orange pores, strawberry seeds). It's never noisy. | Procedural skin textures with low-contrast detail. |
| Hands are tiny mittens or rounded nubs; feet are bean-shaped shoes in a darker tone of the body colour. | Capsule arms with mitten hands; glossy bean shoes with a flat sole and toe spring. |
| Expressions are simple: open smile, tongue, raised brows, rosy cheeks. | Live-deforming mouth (open/smile/width), brows, blush patches. |
| Cherry-specific: deep crimson with darker poles, curved green stem from a dimple, one glossy leaf. | Implemented exactly that for the hero cherry. |

### 2.2 `images/environment-references/` (14 images)

The folder note asks for an environment as soft, rounded and colourful as the characters, with
no low-poly blocks or Minecraft-like graphics.

| Observation | Rule |
| --- | --- |
| Curving **cobblestone paths** lead the eye to a focal point (houses, a tree, a castle). | Paths curve and all converge on the Royal Platform. |
| **Arched wooden bridges over lily ponds** recur (Lovely Lake, Shadow of the Cherry Trees, Disney oasis). | A peanut-shaped pond with an arched plank bridge, lily pads, lotus and reeds. |
| Tree canopies are **clusters of soft rounded clumps**, lighter on top, darker underneath, often heavy with oversized fruit. | Clumped canopies with vertex-painted gradients and hanging glossy fruit. |
| Dense **flower borders** line paths and water (berry garden, spring wonderland). | Flower patches biased toward path and pond edges, plus a ring around the plaza. |
| Light is warm late-morning sun with soft blue sky fill; shadows are soft and readable, never black. | Warm directional sun, cool hemisphere fill, PCF soft shadows, ACES tone mapping. |
| Depth comes from atmospheric haze and layered rolling hills. | Distance fog plus two rings of rounded hills plus a forest ring. |
| Rounded pine trees (Lovely Lake) add vertical rhythm. | Tiered, scalloped rounded pines in the outer forest. |

### 2.3 `images/King-Fruit-final-character/` (7 images)

The folder note says the watermelon reference is 2D, but the King must be a fully 3D character like
the other fruits.

| Observation | Rule for King Watermelon (future phase) |
| --- | --- |
| Round watermelon body with dark/light green **stripes**; some show the red flesh as a face panel. | Fully modelled round melon with procedural stripe texture; the face sits on the rind (no slice cut-away). |
| **Golden crown** (jewels, finials) and **royal cape** (red/blue with white fur trim) sell the royalty. | Metallic gold crown with ruby and emerald gems; velvet cape with a fur collar, physically animated with a cloth-like vertex wave. |
| Big glossy eyes, blush and a confident smile keep it cute rather than villainous. | Same eye rig as every fruit, plus a slightly heavier brow for authority. |
| Royal props (sceptre, round dais) appear in several references. | The Royal Platform already establishes the throne dais and crown anchor. |

---

## 3. Character rules (all fruits)

1. **Silhouette first.** Each fruit must be identifiable in silhouette at 64 px tall.
2. **Proportions.** Body ≈ 1.1 m tall in-world. Eyes ≈ 0.19 × body radius × 2. Hands and feet
   ≤ 15% of body width.
3. **Shared rig.** Every fruit uses `CartoonEye`, `CartoonMouth`, `createBlush` and `createBrow`
   from `src/characters/parts/`. A new fruit only supplies a `surface(dir)` function (its shape),
   skin material and accessories (stem, leaves, crown).
4. **Materials.** Skin: `MeshPhysicalMaterial` with `clearcoat 1`, `clearcoatRoughness ≤ 0.1`,
   roughness 0.25–0.4, plus `applyRimLight` in a lighter, warmer tone of the skin.
5. **Animation vocabulary** (already implemented for Cherry):
   - Idle breathing (volume-preserving squash), random blinks and occasional double blinks,
     eye wandering, occasional happy hop.
   - Locomotion: step bounce, alternating feet with toe lift, arm swing, forward lean and turn banking.
   - Squash and stretch with a spring (jelly overshoot) on take-off, in the air and on landing.
   - Secondary motion on stems and leaves via springs.
   - Expressions blend from parameters (`happy`, `surprised`) and never switch abruptly.

### Planned cast (later phases)

| Fruit | Shape | Skin | Accessories | Personality |
| --- | --- | --- | --- | --- |
| **Cherry** (done) | Round with a top dimple | Deep crimson, lenticels | Curved stem plus leaf | Cheerful, bouncy |
| **Strawberry** | Rounded heart/cone | Red with embossed golden seeds | Leafy calyx crown | Sweet, shy |
| **Orange** | Sphere | Pitted peel (bump), orange gradient | Nub stem plus leaf | Energetic, loud |
| **Mango** | Kidney/teardrop | Green → yellow → red blush gradient | Short stem plus leaf | Laid-back |
| **Pineapple** | Tall ellipsoid | Diamond scale pattern (displaced) | Spiky leaf crown | Brave, sporty |
| **King Watermelon** | Large sphere | Wavy dark/light stripes | Gold crown, velvet cape with fur trim | Regal but kind |

---

## 4. Environment rules

- **No hard edges.** Rocks are lumpy spheres with flattened bases. Platforms use lathe profiles
  with bevels. Planks are rounded boxes.
- **Composition.** Every view should have a path or line leading toward the platform or the pond.
  Hero trees are hand-placed to frame the spawn view; the rest is a deterministic scatter.
- **Density where it's seen.** Grass tufts and flowers concentrate at path edges, pond banks and the
  plaza ring; open meadow stays calmer so the character reads clearly.
- **Grounding.** Every object sits in baked contact AO painted into the terrain vertex colours, and
  near the player it also casts real-time soft shadows.
- **Life.** Wind sway (grass, flowers, foliage, reeds, banners), drifting petals, pollen motes and
  butterflies. Motion is gentle; nothing jitters.

---

## 5. Lighting and rendering

| Element | Setting |
| --- | --- |
| Sun | `#fff0d4`, intensity 2.6, direction (0.55, 0.82, 0.42); 2048² shadow map following the player, PCF with radius 2.5 |
| Sky fill | Hemisphere `#cfe8ff` / `#4a7a30`, intensity 0.75 |
| Reflections | PMREM environment from the same gradient sky, a green ground disc and two soft light panels, so glossy fruit reflects sky above and meadow below |
| Tone mapping | ACES Filmic, exposure 1.0 (`?tm=agx` / `?tm=neutral` for comparison) |
| Post | Very gentle bloom (strength 0.16, threshold 1.25, so only true highlights glow), +8% saturation, slight warm grade, soft vignette |
| Fog | Linear `#bfe3f2`, 55 → 210 m (atmospheric depth only) |

**Avoid:** heavy bloom, pure-black shadows, high-contrast noise textures, flat unlit colours,
grey or desaturated palettes, and sharp low-poly facets.

---

## 6. Palette

| Role | Hex |
| --- | --- |
| Cherry skin (mid / dark) | `#d91b2c` / `#7d0818` |
| Leaf / stem | `#4ea52f` / `#3f7524` |
| Meadow (light / mid / dark) | `#68b03c` / `#4a9531` / `#327a28` |
| Cobblestone | `#c4b8a3` – `#a99a82` on mortar `#9e865c` |
| Water (shallow / deep) | `#56cbbf` / `#0f6f94` |
| Wood | `#b9824f`, `#a9733f`, `#c99561` |
| Royal gold | `#f0bf55` (metal), `#e6b44a` (cloth trim) |
| Royal red | `#b3142d` (carpet), `#a8102c` (velvet) |
| Marble | `#e3d6bd` / `#cdbd9e` |
| Blossom | `#ef8fb5` → `#fff0f6` |

---

## 7. UI direction

- Font: **Fredoka** (rounded, friendly, SIL OFL), weights 400/600/700.
- Surfaces: cream cards `rgba(255,248,236,0.8)` with soft blur and warm drop shadows; no glossy
  "AI dashboard" chrome.
- Accents: cherry red for primary emphasis, royal gold for crown/premium, leaf green for status.
- Touch: floating joystick (left half), large golden **Hop** button (right). Hints sit above the
  controls on touch devices and fade once the player moves.
- Keep the HUD minimal. The world is the star.
