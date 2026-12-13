# Beacon Fighter — Ignis 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — zero chroma-keying needed.

**Generation Order (for 100% roster scale & style lock):**
1. **Sheet 1 (`ignis_move.png`)**: Attach `beacon/app/ui/games/portraits/ignis.png` **+** `beacon/app/ui/games/fighter/sprites/renji_move.png` (locks Ignis to Renji/Sakura/Kuro/Volt's exact CPS-2/SNK pixel density and height — Ignis slightly broader/more muscular than Renji).
2. **Sheet 2 (`ignis_normals.png`)** & **Sheet 3 (`ignis_specials.png`)**: Attach **your finished Sheet 1 (`ignis_move.png`)** + `ignis.png`.

---

## Sheet 1 — `ignis_move.png` (Movement & Defense)
**Attach:** `ignis.png` + `renji_move.png` (to match exact arcade pixel style & height)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / King of Fighters '98). Match the EXACT pixel density, outline thickness, shading style, and roster scale of the attached Renji sprite sheet reference (Ignis is slightly broader-shouldered and more muscular than Renji, unarmed brawler with no weapon).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits on a clean horizontal baseline per row.
- Anatomically clean: strictly two arms and two hands only in every frame (never draw an extra hand or stray limb). No scarf or cape.
- Leave generous empty transparent space between every sprite and between every row so no flame or limb ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached Ignis portrait exactly):
- Ignis ("Inferno Brawler"): hotheaded, muscular young powerhouse brawler with wild spiky fiery-orange hair and a fierce confident grin.
- Outfit: torn-sleeve crimson martial-arts gi vest with black-and-gold trimmed lapels over bare muscular arms and chest, black martial-arts belt, loose dark charcoal gi pants, white cloth hand-and-forearm wraps with glowing red-orange knuckle wraps (unarmed — NO sword or weapon), and sturdy dark combat boots/shin wraps.

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Idle (4 sprites):
1. Energetic brawler fighting stance, knees bent, wrapped fists raised in a classic aggressive Street Fighter boxing/karate guard.
2. Upward bounce shift in his brawler rhythm, fists bobbing slightly, confident grin.
3. Coiled aggressive dip, shoulders forward, tiny crisp orange ember sparks near knuckles.
4. Smooth return toward Frame 1.

Row 2 — Forward Walk (6 sprites):
1. Heavy confident forward brawler march, right foot stepping forward, fists raised in guard.
2. Weight shifting onto front boot, back heel lifting cleanly.
3. Passing stride, broad chest upright, arms steady in guard.
4. Left foot stepping forward, grounded powerhouse footwork.
5. Weight shifting forward onto front boot.
6. Passing stride completing the loop cleanly back to Frame 1.

Row 3 — Crouch & Jump (5 sprites):
1. Low grounded brawler crouch, fists braced low and ready.
2. Crouching guard/block, muscular wrapped forearms crossed tight in front of face.
3. Powerful jump takeoff springing upward, knees bent, gi flaps flaring slightly.
4. Mid-air jump apex, compact aggressive tucked aerial silhouette.
5. Heavy jump descent falling downward, boots bracing for impact.

Row 4 — Defense & Hurt (5 sprites):
1. Standing high guard/block, braced wide stance with wrapped forearms crossed upright in front.
2. Light hitstun flinch, jaw snapped slightly back, stance braced.
3. Heavy hitstun recoil, leaning far back off-balance with arms flung wide.
4. Airborne launched hurt pose, tumbling backward mid-air.
5. Knocked down flat on his back on the ground baseline.
```

---

## Sheet 2 — `ignis_normals.png` (Normal Attacks & Throw)
**Attach:** `ignis_move.png` (scale & pixel-style lock) + `ignis.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Ignis from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all golden-orange fire arcs, sparks, and punch trails as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame. Unarmed brawler (no swords, no scarf).
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no flame overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Standing Light Jab (3 sprites):
1. Quick coiled punch startup, lead fist pulling back slightly.
2. Snappy straight left jab punch forward with a small crisp orange-yellow pixel spark at the knuckles.
3. Quick recovery snapping fist back to brawler guard.

Row 2 — Standing Heavy Haymaker (4 sprites):
1. Wide twisting torso wind-up, right fist pulled way back igniting with crisp orange flames.
2. Heavy stepping lunge forward driving his shoulder into the swing.
3. Massive blazing right haymaker hook swinging forward with a bold golden-orange flame arc and sparks.
4. Follow-through recovery stance with faint embers trailing off his fist.

Row 3 — Crouching Low Sweep (4 sprites):
1. Low crouched wind-up, hand planted near the floor for leverage.
2. Heavy extended low spinning leg sweep along the ground baseline with crisp orange impact sparks.
3. Sweeping follow-through with leg extended forward.
4. Smooth return to crouched brawler stance.

Row 4 — Air Smash & Solo Throw (5 sprites):
1. Mid-air jump attack startup, both fists raised high overhead while airborne.
2. Mid-air active downward flaming double-fist hammer smash with a crisp golden-orange fire arc.
3. Mid-air recovery tucking back into aerial pose.
4. SOLO character only (no opponent drawn): close-range forward brawler grab reach with both hands outstretched.
5. SOLO character only (no opponent drawn): explosive close-range blazing gut-punch thrust forward with a crisp orange-yellow pixel impact burst.
```

---

## Sheet 3 — `ignis_specials.png` (Specials, Super Art & Intro/Win)
**Attach:** `ignis_move.png` (scale & pixel-style lock) + `ignis.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Ignis from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all golden-orange fire pillars, shockwaves, and flames as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame. Unarmed brawler (no swords, no scarf).
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no VFX touches a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Inferno Rush (4 sprites):
1. Low coiled bull-rush startup crouch with crisp orange flames igniting along his leading fist and shoulder.
2. Blazing forward horizontal rocket-punch tackle flying forward engulfed in roaring golden-orange flame streaks.
3. Full-impact extended flaming punch thrust forward with a fiery burst ahead of his fist.
4. Heavy skidding halt recovery stance with small dust and embers at his boots.

Row 2 — Special 2: Volcano Fist Anti-Air (4 sprites):
1. Low crouched coiled uppercut wind-up, right fist blazing bright yellow-orange near the floor.
2. Soaring vertical rising flaming uppercut (classic Shoryuken pose) wrapped in a tall roaring golden-orange fire spiral.
3. Peak aerial uppercut pose at the top of the jump with swirling orange flames and sparks.
4. Heavy grounded landing crouch recovering cleanly on the baseline.

Row 3 — Super Art: Cinder Cataclysm (5 sprites):
1. Dramatic roaring power-up stance, fists clenched at his sides, head thrown back shouting inside a crisp blazing golden-orange flame aura.
2. Blistering forward charging dash leaning low with roaring flame trails streaming behind him.
3. Massive leaping downward overhead flaming punch slam diving forward with blazing fists.
4. Earth-shattering ground-punch impact on one knee, fist slamming the baseline as a tall golden-orange volcanic fire eruption bursts upward in front of him.
5. Cocky grinning standing finisher shaking embers off his smoking right fist.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: slamming his two wrapped fists together in front of his chest with a crisp burst of orange sparks.
2. Pre-fight intro: dropping eagerly into his aggressive fiery brawler stance with a wide grin.
3. Victory pose: pumping his flaming right fist triumphantly high into the air with a burst of golden sparks.
4. Victory pose: standing tall and cocky with a huge grin, arms crossed over his chest (no scarf, no weapons).
```
