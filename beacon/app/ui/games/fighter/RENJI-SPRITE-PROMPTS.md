# Beacon Fighter — Renji 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — no chroma-keying or halo cleanup needed.

**Generation Order (for 100% scale & style lock across the whole roster):**
1. **Sheet 1 (`renji_move.png`)**: Attach `beacon/app/ui/games/portraits/renji.png` + `beacon/app/ui/games/fighter/sprites/sakura_move.png` (optional, to lock Renji's pixel density and sprite height to match Sakura's exact arcade style!).
2. **Sheet 2 (`renji_normals.png`)** & **Sheet 3 (`renji_specials.png`)**: Attach **your finished Sheet 1 (`renji_move.png`)** + `renji.png`.

---

## Sheet 1 — `renji_move.png` (Movement & Defense)
**Attach:** `renji.png` (+ `sakura_move.png` to match exact arcade pixel style & height)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / King of Fighters '98). If a second character sprite sheet is attached, match its EXACT pixel density, line weight, shading style, and relative character height (Renji slightly taller than Sakura).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits on a clean horizontal baseline per row.
- Leave generous empty transparent space between every sprite and between every row so no coat tail, blade, or limb ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached Renji portrait exactly):
- Renji ("Beacon Striker"): stoic, scarred young cyberpunk swordsman with spiky black hair and intense eyes.
- Outfit: dark weathered tactical coat with tattered hem and subtle molten-orange trim, dark armored chest/shoulder plates, dark wrapped scarf, fingerless tactical gloves, dark combat pants and armored boots.
- Weapon: black-hilted katana with a crisp glowing molten-orange cutting edge (scabbard at hip).

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Idle (4 sprites):
1. Combat-ready stoic stance, knees slightly bent, katana held low across/at his side, tattered coat resting.
2. Subtle inhale, shoulders slightly raised, scarf ends drifting slightly.
3. Peak breathing frame, slight grounded knee dip, molten blade angled slightly forward.
4. Exhale returning smoothly toward Frame 1.

Row 2 — Forward Walk (6 sprites):
1. Right foot stepping forward, katana held steady low at side.
2. Weight shifting onto front foot, back heel lifting, coat hem swaying.
3. Passing stride, torso upright, scarf trailing slightly.
4. Left foot stepping forward, shoulders balanced.
5. Weight shifting forward, coat tails streaming back.
6. Passing stride completing the loop back to Frame 1.

Row 3 — Crouch & Jump (5 sprites):
1. Low grounded crouching combat stance, katana held low horizontally.
2. Crouching guard/block, holding katana vertically in front of face.
3. Jump takeoff rising upward, knees bent, tattered coat trailing down.
4. Mid-air jump apex, compact tucked aerial silhouette.
5. Jump descent falling downward, boots preparing to land.

Row 4 — Defense & Hurt (5 sprites):
1. Standing high block, braced stance holding katana upright in front.
2. Light hitstun flinch, head snapped slightly back, torso braced.
3. Heavy hitstun recoil, leaning far back off-balance with arms flung out.
4. Airborne launched hurt pose, tumbling backward mid-air.
5. Knocked down flat on his back on the ground baseline.
```

---

## Sheet 2 — `renji_normals.png` (Normal Attacks & Throw)
**Attach:** `renji_move.png` (scale & pixel-style lock) + `renji.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Renji from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all molten-orange slash arcs, sparks, and embers as clean crisp pixel-art shapes.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no slash arc or ember overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Standing Light Slash (3 sprites):
1. Quick startup draw, hand snapping onto hilt, slight lean forward.
2. Fast crisp horizontal katana jab-slash forward with a thin molten-orange pixel streak.
3. Quick recovery pulling the katana back toward combat stance.

Row 2 — Standing Heavy Slash (4 sprites):
1. Wide two-handed wind-up, katana drawn high behind shoulder.
2. Heavy stepping lunge forward, body coiling into the cleave.
3. Massive sweeping molten-orange heavy katana cleave forward with a bold fiery pixel crescent arc and sparks.
4. Low follow-through recovery stance with tattered coat settling.

Row 3 — Crouching Low Sweep (4 sprites):
1. Low crouched wind-up, katana pulled back near the ground.
2. Extended low sweeping katana slash along the floor baseline with crisp orange sparks at the tip.
3. Sweeping follow-through with katana extended past the front boot.
4. Returning smoothly to crouched combat stance.

Row 4 — Air Slash & Solo Throw (5 sprites):
1. Mid-air jump slash startup, katana raised overhead while airborne.
2. Mid-air active downward diagonal slash with a crisp glowing molten-orange crescent arc.
3. Mid-air slash recovery tucking back into aerial pose.
4. SOLO character only (no opponent drawn): close-range forward grab reach with left hand outstretched and katana held back.
5. SOLO character only (no opponent drawn): sharp close-range pommel/hilt strike forward with a small crisp orange pixel impact burst at the hilt.
```

---

## Sheet 3 — `renji_specials.png` (Specials, Super Art & Intro/Win)
**Attach:** `renji_move.png` (scale & pixel-style lock) + `renji.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Renji from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all molten-orange flames, fire streaks, and embers as clean crisp pixel-art shapes.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no VFX touches a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Flame Dash (4 sprites):
1. Low crouched ignition stance, blade glowing bright molten orange near his side.
2. Blazing forward horizontal dash streak leaning low with crisp orange flame trails streaming behind.
3. Passing-through fiery blade flash lunging forward with a sharp horizontal flame trail.
4. Skidding halt recovery pose with small crisp orange embers trailing from boots and blade.

Row 2 — Special 2: Rising Ember Anti-Air (4 sprites):
1. Crouching coiled uppercut wind-up, katana angled down and back.
2. Soaring vertical rising flame-katana uppercut (Shoryuken-style) wrapped in a crisp molten-orange fire arc.
3. Peak aerial flame spiral spin at the top of the jump with swirling embers.
4. Grounded landing recovery touching down cleanly on the baseline.

Row 3 — Super Art: Cinder-Ward Overdrive (5 sprites):
1. Dramatic focus stance, katana held vertically before him, surrounded by a crisp pixel-art roaring orange flame aura.
2. High-speed forward dash pose leaning low with horizontal fiery orange pixel speed-lines trailing behind.
3. Massive glowing molten-orange X-slash flame eruption centered around his lunging cross-cut.
4. Decisive blazing downward finisher slam with a crisp pillar of orange flames erupting forward.
5. Cool back-turned/three-quarter sheathing pose as embers fade.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: standing stoic with hand resting on scabbard hilt, coat still.
2. Pre-fight intro: drawing the molten-orange katana cleanly forward into combat stance with small sparks.
3. Victory pose: flicking crisp orange sparks off the katana blade with a calm expression.
4. Victory pose: katana sheathed cleanly at his side, dark scarf and tattered coat blowing in the wind.
```
