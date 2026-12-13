# Beacon Fighter — Volt 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — zero chroma-keying needed.
> **Floating / Hovering Fighter:** Volt hovers slightly above the ground on glowing cyan boot-thrusters (like Magneto / Iron Man in MvC) — her "walk" is a sleek forward hover-glide!

**Generation Order (for 100% roster scale & style lock):**
1. **Sheet 1 (`volt_move.png`)**: Attach `beacon/app/ui/games/portraits/volt.png` **+** `beacon/app/ui/games/fighter/sprites/sakura_move.png` (locks Volt to Sakura/Renji/Kuro's exact CPS-2/SNK pixel density, outlines, and height).
2. **Sheet 2 (`volt_normals.png`)** & **Sheet 3 (`volt_specials.png`)**: Attach **your finished Sheet 1 (`volt_move.png`)** + `volt.png`.

---

## Sheet 1 — `volt_move.png` (Movement & Defense — Floating Hover Fighter)
**Attach:** `volt.png` + `sakura_move.png` (to match exact arcade pixel style & height)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / Marvel vs. Capcom / King of Fighters '98). Match the EXACT pixel density, outline thickness, shading style, and character height of the attached Sakura sprite sheet reference (Volt is athletic and same overall scale as Sakura, unarmed floating cyber-valkyrie with no sword).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits aligned along a clean horizontal row baseline.
- Anatomically clean: strictly two arms and two hands only in every frame (never draw an extra hand or stray limb).
- Leave generous empty transparent space between every sprite and between every row so no thruster flame, spark, or limb ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached Volt portrait exactly):
- Volt ("Cyber Valkyrie"): sleek, tactical female cyborg with a short dark-blue bob haircut, glowing translucent cyan holographic visor, white-and-cobalt winged Valkyrie ear-comm fin, and cobalt chin-guard.
- Outfit: form-fitting white, cobalt-blue, and dark-gunmetal cybernetic Valkyrie exosuit with crisp glowing electric-cyan seams/conduits, armored shock-gauntlets (unarmed — NO sword or weapon), and sleek armored thruster boots emitting small crisp cyan plasma-jet flames underneath.
- FLOATING POSTURE: Volt floats/hovers effortlessly off the ground on her glowing cyan boot-thrusters in combat (one knee slightly bent, toes pointed downward like a hovering arcade fighter). Only knocked-down Frame 5 lies flat on the ground.

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Hover Idle (4 sprites):
1. Floating hovering combat stance, knees slightly bent, toes angled downward with small crisp cyan thruster jets under both boots, gauntlets poised in a tactical guard.
2. Smooth gentle upward hover bob, thruster flames slightly brighter, cyan sparks at gauntlets.
3. Peak hover float, hair and arms subtly shifted, visor gleaming.
4. Gentle downward hover bob returning smoothly toward Frame 1.

Row 2 — Forward Hover Glide / Walk (6 sprites):
1. Leaning slightly forward into a sleek hovering glide, boot thrusters angling backward with crisp cyan jet trails.
2. Gliding forward smoothly, torso angled into flight, cyan thruster flames pulsing slightly longer.
3. Mid-glide cruise pose, trailing leg tucked slightly back, gauntlets ready.
4. Slight bob upward while continuing smooth forward hover-glide, cyan jet flames flickering.
5. Mid-glide cruise with small crisp electric-cyan sparks trailing off heels.
6. Subtle hover settle completing a seamless looping forward glide back to Frame 1.

Row 3 — Low Hover Crouch & High Boost Jump (5 sprites):
1. Low hovering crouch close to the ground, knees bent tight, short cyan boot-thruster jets steadying her low.
2. Low hovering guard/block, armored forearms crossed in front of visor with a small crisp cyan hex-shield spark.
3. High-altitude jet-boost takeoff soaring steeply upward with bright crisp cyan thruster plumes under boots.
4. High mid-air hover apex, compact graceful tucked aerial flight pose.
5. Controlled thrusters-slowing descent floating downward cleanly.

Row 4 — Defense & Hurt (5 sprites):
1. Floating high guard/block, hovering upright with armored forearms crossed and a crisp cyan energy barrier spark.
2. Light hitstun flinch mid-hover, head snapped back, boot thrusters sputtering slightly.
3. Heavy hitstun recoil knocked backward mid-air, arms flung out, thrusters sparking.
4. Airborne launched hurt pose, tumbling backward out of control mid-air.
5. Knocked down flat on her back on the ground baseline, thrusters off.
```

---

## Sheet 2 — `volt_normals.png` (Normal Attacks & Throw — Floating Hover Fighter)
**Attach:** `volt_move.png` (scale & pixel-style lock) + `volt.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, floating hover posture, sprite height, pixel density, outline thickness, and color palette of Volt from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all electric-cyan lightning arcs, shock-sparks, and boot-thruster jets as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame. Unarmed floating cyber-valkyrie (no swords).
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no lightning arc overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Hovering Light Palm/Jab (3 sprites):
1. Floating startup pose, lead gauntlet pulling back slightly with cyan sparks on knuckles.
2. Fast hovering straight electric-cyan jab/palm strike forward with a crisp cyan pixel spark streak.
3. Smooth recovery snapping gauntlet back into floating guard.

Row 2 — Hovering Heavy Arc-Slash / Kick (4 sprites):
1. Floating chamber wind-up, body twisting mid-air on cyan boot thrusters.
2. Explosive jet-boosted forward spin launching into a heavy strike.
3. Full-extension hovering high electric-cyan roundhouse kick sweeping forward with a bold jagged cyan-and-white lightning arc trail.
4. Smooth mid-air recovery stabilizing back into floating hover stance.

Row 3 — Low Hover Sweep (4 sprites):
1. Low hovering crouch wind-up skimming just above the ground.
2. Extended low jet-propelled sliding kick skimming along the ground baseline with crisp electric-cyan sparks and boot-thruster trail.
3. Low sweeping follow-through gliding forward.
4. Smooth return to low hovering crouch stance.

Row 4 — Aerial Dive-Kick & Solo Throw (5 sprites):
1. High mid-air attack startup, leg chambered high while hovering.
2. Active downward diagonal jet-boosted dive-kick with a crisp crackling electric-cyan arc around her boot.
3. Mid-air recovery stabilizing back into graceful hover pose.
4. SOLO character only (no opponent drawn): hovering close-range forward tactical grab reach with both gauntlets outstretched.
5. SOLO character only (no opponent drawn): hovering close-range double-palm electric shock-blast thrust forward with a crisp cyan pixel lightning burst.
```

---

## Sheet 3 — `volt_specials.png` (Specials, Super Art & Intro/Win — Floating Hover Fighter)
**Attach:** `volt_move.png` (scale & pixel-style lock) + `volt.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, floating hover posture, sprite height, pixel density, outline thickness, and color palette of Volt from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all electric-cyan lightning bolts, plasma beams, and boot-thruster jets as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame. Unarmed floating cyber-valkyrie (no swords).
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no VFX touches a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Arc Pulse (4 sprites):
1. Floating hover stance charging crisp crackling cyan electricity between both open gauntlets at her side.
2. Hovering thrust of both palms forward firing a jagged electric-cyan lightning burst and shockwave ring right in front of her hands.
3. Extended hovering follow-through with trailing cyan pixel arcs crackling off fingertips.
4. Controlled recovery stabilizing back into floating tactical guard.

Row 2 — Special 2: Valkyrie Rise Anti-Air (4 sprites):
1. Low hovering jet-boost wind-up with bright cyan thruster sparks igniting under both boots.
2. Soaring vertical rising electric-cyan uppercut/knee strike (Shoryuken-style) wrapped in a crackling blue-white lightning spiral.
3. Peak aerial hover-spin flourish surrounded by crisp electric-cyan arcs.
4. Controlled thruster descent returning smoothly to floating hover height.

Row 3 — Super Art: Overclock Railbeam (5 sprites):
1. Dramatic mid-air overclock focus stance, hovering upright with visor blazing bright cyan, gauntlets crossed at chest surrounded by a crackling electric-cyan lightning aura.
2. Floating braced firing stance pulling both gauntlets back as a bright white-cyan plasma core condenses between her palms.
3. Massive twin-gauntlet horizontal electric-cyan plasma railbeam blast erupting forward while hovering, boot thrusters flaring backward against the recoil.
4. Hovering recoil follow-through with cyan sparks venting off her shoulder armor.
5. Poised hovering finisher lowering her smoking gauntlets with calm tactical precision.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: descending smoothly from above on crisp cyan boot-thruster jets, visor powering on.
2. Pre-fight intro: settling cleanly into her floating combat hover with electric-charged gauntlets raised.
3. Victory pose: hovering effortlessly as electric cyan arcs dissipate cleanly off her right gauntlet.
4. Victory pose: hovering tall and confident with arms relaxed, tapping the side of her glowing cyan visor with two fingers in a calm tactical smirk.
```
