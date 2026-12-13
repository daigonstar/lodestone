# Beacon Fighter — Chrono 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — zero chroma-keying needed.

**Generation Order (for 100% roster scale & style lock):**
1. **Sheet 1 (`chrono_move.png`)**: Attach `beacon/app/ui/games/portraits/chrono.png` **+** `beacon/app/ui/games/fighter/sprites/renji_move.png` (locks Chrono to Renji/Sakura/Kuro/Volt/Ignis's exact CPS-2/SNK pixel density and height).
2. **Sheet 2 (`chrono_normals.png`)** & **Sheet 3 (`chrono_specials.png`)**: Attach **your finished Sheet 1 (`chrono_move.png`)** + `chrono.png`.

---

## Sheet 1 — `chrono_move.png` (Movement & Defense)
**Attach:** `chrono.png` + `renji_move.png` (to match exact arcade pixel style & height)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / King of Fighters '98). Match the EXACT pixel density, outline thickness, shading style, and character height of the attached Renji sprite sheet reference (Chrono is lean, tall, and same overall roster height as Renji).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits on a clean horizontal baseline per row.
- Anatomically clean: strictly two arms and two hands only in every frame (never draw an extra hand or stray limb). No scarf.
- Leave generous empty transparent space between every sprite and between every row so no coat tail, blade, or limb ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached Chrono portrait exactly):
- Chrono ("Time Phantom"): arrogant, erratic young cyberpunk time-manipulator with slicked-back dark-green hair, opaque glowing neon-mint/emerald visor covering his eyes, dark earpieces and cheek guards, and a smug smirk.
- Outfit: long tall-collared dark emerald-green and charcoal cyberpunk trenchcoat with glowing neon-green circuit-line patterns on the collar, lapels, and shoulders, diagonal dark chest strap, dark armored gloves, dark tactical combat pants, and armored boots.
- Weapon: sleek katana with a crisp glowing neon-emerald energy blade held effortlessly in one hand.

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Idle (4 sprites):
1. Arrogant, poised fighting stance, knees slightly bent, neon-emerald chrono-blade held low in his right hand, left hand casually raised slightly with tiny green temporal sparks.
2. Subtle breathing shift, trenchcoat tails shifting gently, glowing visor steady.
3. Confident coiled dip, blade angled slightly forward, faint green pixel sparks.
4. Smooth return toward Frame 1.

Row 2 — Forward Walk (6 sprites):
1. Confident, swaggering forward combat stride, right foot stepping forward, blade held steady at hip.
2. Weight shifting onto front boot, back heel lifting, trenchcoat swaying.
3. Passing stride, tall upright arrogant posture, arms balanced cleanly.
4. Left foot stepping forward, sharp composed footwork.
5. Weight shifting forward onto front boot, coat tails trailing slightly.
6. Passing stride completing the loop cleanly back to Frame 1.

Row 3 — Crouch & Jump (5 sprites):
1. Low crouched combat stance, neon-green blade held low horizontally.
2. Crouching guard/block, holding chrono-blade upright with a small crisp neon-green temporal shield spark.
3. Agile jump takeoff rising upward, emerald trenchcoat flaring slightly downward.
4. Mid-air jump apex, sleek tucked aerial silhouette.
5. Controlled jump descent falling downward, boots preparing to land.

Row 4 — Defense & Hurt (5 sprites):
1. Standing high guard/block, braced stance parrying with chrono-blade upright and a crisp neon-green barrier spark.
2. Light hitstun flinch, head snapped slightly back, stance braced.
3. Heavy hitstun recoil, leaning far back off-balance with arms flung out.
4. Airborne launched hurt pose, tumbling backward mid-air.
5. Knocked down flat on his back on the ground baseline.
```

---

## Sheet 2 — `chrono_normals.png` (Normal Attacks & Throw)
**Attach:** `chrono_move.png` (scale & pixel-style lock) + `chrono.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Chrono from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all neon-emerald slash arcs, jagged green temporal lightning, and glitch sparks as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame. No scarf.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no slash arc overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Standing Light Slash (3 sprites):
1. Effortless quick startup draw, right hand snapping chrono-blade back slightly.
2. Blistering fast one-handed horizontal neon-emerald jab-slash forward with a thin jagged green lightning streak.
3. Casual recovery snapping blade back to stance.

Row 2 — Standing Heavy Slash (4 sprites):
1. Wide arrogant wind-up, chrono-blade drawn high behind shoulder crackling with green temporal sparks.
2. Sharp lunging step forward driving into the cut.
3. Massive sweeping neon-emerald heavy katana cleave forward with a bold jagged green lightning crescent arc and temporal glass-shard sparks.
4. Low follow-through recovery stance with trenchcoat tails settling.

Row 3 — Crouching Low Sweep (4 sprites):
1. Low crouched wind-up, blade pulled back near the floor.
2. Extended low lunging neon-green blade sweep along the ground baseline with crisp green lightning sparks.
3. Sweeping follow-through with chrono-blade extended forward.
4. Smooth return to crouched combat stance.

Row 4 — Air Slash & Solo Throw (5 sprites):
1. Mid-air jump slash startup, chrono-blade raised overhead while airborne.
2. Mid-air active downward diagonal slash with a crisp glowing neon-emerald crescent arc and green sparks.
3. Mid-air slash recovery tucking cleanly back into aerial pose.
4. SOLO character only (no opponent drawn): condescending close-range forward grab reach with left hand outstretched and blade held back.
5. SOLO character only (no opponent drawn): sharp close-range palm temporal-shock burst forward with a crisp neon-green clockwork impact spark.
```

---

## Sheet 3 — `chrono_specials.png` (Specials, Super Art & Intro/Win)
**Attach:** `chrono_move.png` (scale & pixel-style lock) + `chrono.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Chrono from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all neon-emerald time rifts, holographic clock rings, jagged green lightning, and glitch streaks as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame. No scarf.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no VFX touches a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Time Rift (4 sprites):
1. Arrogant coiled draw stance with neon-green temporal lightning crackling along his chrono-blade.
2. Explosive forward slash slicing open a jagged vertical neon-emerald temporal rift crackle right in front of his blade.
3. Extended follow-through lunging forward as green temporal shards scatter from the slash.
4. Poised recovery stepping smoothly back into stance.

Row 2 — Special 2: Phase Rewind / Glitch Warp (4 sprites):
1. Low crouched phase-shift stance with jagged neon-green glitch lines distorting around his boots.
2. Mid-warp silhouette partially dissolving into crisp glowing neon-green temporal static and speed-lines.
3. Explosive reappearance rising upward in a fierce diagonal neon-emerald anti-air blade uppercut.
4. Smooth grounded landing recovery crouch.

Row 3 — Super Art: Chronos Fracture (5 sprites):
1. Dramatic arrogant focus stance, left hand raised snapping his fingers as a crisp glowing neon-green holographic clock-face ring and lightning aura erupt behind him.
2. Ultra-fast forward temporal glitch-dash leaning low with jagged neon-green speed-lines trailing behind.
3. Massive glowing neon-emerald X-rift time-shatter slash eruption centered around his lunging cross-cut.
4. Decisive downward temporal cleave slamming forward as crisp neon-green glass-like time shards burst upward.
5. Insufferably smug standing finisher lowering his chrono-blade with one hand adjusting his glowing green visor.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: stepping casually out of a jagged vertical neon-green time-rift behind him, coat billowing slightly.
2. Pre-fight intro: flicking his glowing neon-emerald chrono-blade forward into his arrogant combat stance with a smirk.
3. Victory pose: raising his left hand for a condescending finger-snap as crisp neon-green clockwork sparks dissipate around him.
4. Victory pose: standing tall and insufferably smug, left hand tucked into his trenchcoat pocket, right hand adjusting his glowing green visor (no scarf).
```
