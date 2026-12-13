# Beacon Fighter — Kuro 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — zero chroma-keying needed.

**Generation Order (for 100% roster scale & style lock):**
1. **Sheet 1 (`kuro_move.png`)**: Attach `beacon/app/ui/games/portraits/kuro.png` **+** `beacon/app/ui/games/fighter/sprites/renji_move.png` (locks Kuro to Renji & Sakura's exact CPS-2/SNK pixel density, outlines, and height ratio).
2. **Sheet 2 (`kuro_normals.png`)** & **Sheet 3 (`kuro_specials.png`)**: Attach **your finished Sheet 1 (`kuro_move.png`)** + `kuro.png`.

---

## Sheet 1 — `kuro_move.png` (Movement & Defense)
**Attach:** `kuro.png` + `renji_move.png` (to match exact arcade pixel style & height)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / King of Fighters '98). Match the EXACT pixel density, outline thickness, shading style, and character height of the attached Renji sprite sheet reference (Kuro is lean and slightly crouched/agile, same overall roster scale).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits on a clean horizontal baseline per row.
- Anatomically clean: strictly two arms and two hands only in every frame (never draw an extra hand or stray limb).
- Leave generous empty transparent space between every sprite and between every row so no scarf tail, blade, or limb ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached Kuro portrait exactly):
- Kuro ("Shadow Shinobi"): cold, laser-focused cyberpunk ninja wearing a fitted matte-black shinobi hood and lower face mask, with piercing glowing crimson-red eyes.
- Outfit: long flowing deep-crimson scarf with twin streaming tails behind his neck, sleek black tactical shinobi suit with dark graphite armor plates on chest, shoulders, forearms, and shins, fingerless dark gloves, shuriken pouches at waist, black shinobi tabi boots.
- Weapon: sleek straight black-steel ninjato (short ninja sword) with a crisp crimson-red cutting edge, held in a sharp single-handed or reverse shinobi grip (scabbard strapped across his back).

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Idle (4 sprites):
1. Low, coiled shinobi combat stance, knees bent, ninjato held low and ready in right hand, left hand poised open in front, crimson scarf resting.
2. Subtle breathing shift, shoulders lowering slightly, crimson scarf tails drifting.
3. Focused coiled frame, ninjato angled slightly forward, scarf rippling.
4. Smooth return toward Frame 1.

Row 2 — Forward Walk (6 sprites):
1. Stealthy forward shinobi stride, right foot stepping forward, ninjato held steady low at side.
2. Weight shifting forward onto front foot, back heel lifting, crimson scarf trailing.
3. Passing stride, lean forward posture, arms balanced cleanly.
4. Left foot stepping forward, agile silent footwork.
5. Weight shifting onto front foot, twin scarf tails streaming back.
6. Passing stride completing the loop cleanly back to Frame 1.

Row 3 — Crouch & Jump (5 sprites):
1. Very low crouched shinobi ambush stance, ninjato held low and flat.
2. Crouching guard/block, ninjato raised diagonally in front of face/chest.
3. Agile jump takeoff springing upward, crimson scarf trailing downward.
4. Mid-air jump apex, tight acrobatic tucked ninja silhouette.
5. Cat-like jump descent falling downward, feet preparing to land silently.

Row 4 — Defense & Hurt (5 sprites):
1. Standing high guard/block, braced shinobi stance parrying with ninjato upright.
2. Light hitstun flinch, head jerked back, scarf whipping.
3. Heavy hitstun recoil, leaning far back off-balance with arms flung out.
4. Airborne launched hurt pose, tumbling backward mid-air.
5. Knocked down flat on his back on the ground baseline.
```

---

## Sheet 2 — `kuro_normals.png` (Normal Attacks & Throw)
**Attach:** `kuro_move.png` (scale & pixel-style lock) + `kuro.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Kuro from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all crimson-red slash arcs, dark shadow smoke wisps, and sparks as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no slash arc overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Standing Light Slash (3 sprites):
1. Quick coiled startup, ninjato snapped back near hip.
2. Blistering fast horizontal reverse-grip ninjato slash forward with a razor-thin crimson pixel streak.
3. Instant recovery snapping back into shinobi stance.

Row 2 — Standing Heavy Slash (4 sprites):
1. Low coiled assassin wind-up, ninjato drawn behind shoulder with dark shadow wisps.
2. Explosive forward lunge, torso twisting into the strike.
3. Wide sweeping crimson-and-black shadow ninjato cleave with a sharp crimson crescent arc and dark smoke pixels.
4. Low follow-through recovery stance with crimson scarf settling.

Row 3 — Crouching Low Sweep (4 sprites):
1. Low crouched wind-up, body coiled close to the floor.
2. Extended low shinobi ankle-level blade sweep along the ground baseline with crisp crimson sparks.
3. Low follow-through with ninjato extended forward.
4. Smooth return to crouched shinobi stance.

Row 4 — Air Slash & Solo Throw (5 sprites):
1. Mid-air jump slash startup, ninjato raised overhead while airborne.
2. Mid-air active downward diagonal slash with a crisp crimson-red crescent arc.
3. Mid-air slash recovery tucking back into agile aerial pose.
4. SOLO character only (no opponent drawn): close-range forward grab reach with left hand outstretched and ninjato held back.
5. SOLO character only (no opponent drawn): sharp close-range elbow/pommel strike forward with a crisp crimson pixel impact spark.
```

---

## Sheet 3 — `kuro_specials.png` (Specials, Super Art & Intro/Win)
**Attach:** `kuro_move.png` (scale & pixel-style lock) + `kuro.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Kuro from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all crimson-red slashes, dark shadow smoke puffs, and steel shuriken as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no VFX touches a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Shuriken Fan (4 sprites):
1. Quick coiled ninja throwing stance, hand pulling 3 dark steel shuriken from waist pouch.
2. Whipping arm forward releasing a fan of 3 spinning black-steel shuriken with crisp crimson speed streaks right in front of his hand.
3. Extended throwing follow-through with crimson scarf whipping forward.
4. Cool recovery snapping back into balanced shinobi stance.

Row 2 — Special 2: Shadow Blink (4 sprites):
1. Low crouched ninja hand-seal stance with crisp dark-black and crimson smoke curling around his boots.
2. Mid-vanish silhouette dissolving half into a crisp dark shadow-smoke swirl with glowing crimson eyes.
3. Explosive reappearance lunging forward out of dark smoke with a sharp crimson rising blade thrust.
4. Silent grounded landing recovery crouch.

Row 3 — Super Art: Ash-Veil Execution (5 sprites):
1. Dramatic focus stance, ninjato held vertically before his mask, glowing crimson eyes and a crisp dark-shadow & crimson aura swirling around him.
2. High-speed shadow-dash pose leaning ultra-low with dark black-and-crimson pixel speed-lines trailing behind.
3. Massive razor-sharp crimson X-slash shadow eruption centered around his lunging cross-cut.
4. Lethal low horizontal execution cut with crimson sparks and dark ash wisps bursting outward.
5. Cold, motionless standing finisher pose facing slightly away, ninjato lowered at his side.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: emerging silently out of a crisp puff of dark shadow smoke at his feet, hand reaching to back scabbard.
2. Pre-fight intro: drawing the crimson-edged ninjato smoothly into his low, cold combat stance.
3. Victory pose: flicking crimson sparks cleanly off the ninjato blade before sheathing it behind his back.
4. Victory pose: standing cold and still with arms folded, ninjato sheathed on his back, twin crimson scarf tails blowing in the wind.
```
