# Beacon Fighter — Sakura 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — no chroma-keying or halo cleanup needed.

**Generation Order (for 100% scale & style lock):**
1. **Sheet 1 (`sakura_move.png`)**: Attach `beacon/app/ui/games/portraits/sakura.png` (and optionally `beacon/story/images/ep10b-the-vault-breach.jpg` for her full outfit).
2. **Sheet 2 (`sakura_normals.png`)** & **Sheet 3 (`sakura_specials.png`)**: Attach **your finished Sheet 1 (`sakura_move.png`)** + `sakura.png`.

---

## Sheet 1 — `sakura_move.png` (Movement & Defense)
**Attach:** `sakura.png` (+ `ep10b-the-vault-breach.jpg` optional)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / King of Fighters '98).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits on a clean horizontal baseline per row.
- Leave generous empty transparent space between every sprite and between every row so no hair, blade, or limb ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached portrait exactly):
- Sakura ("Blossom Ronin"): fiery, determined young cyberpunk ronin woman with long dark hair tied on the side with a pink ribbon.
- Outfit: patterned pink-and-crimson short kimono haori jacket over a dark crimson high-collar tunic, dark fingerless combat gloves with forearm wraps, crimson pleated combat skirt/hakama, dark shin wraps and boots.
- Weapon: sleek steel katana with a crisp neon-pink cutting edge.

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Idle (4 sprites):
1. Combat-ready ronin stance, knees slightly bent, katana held low in front, hair and ribbon resting.
2. Subtle inhale, shoulders slightly raised, ribbon drifting slightly.
3. Peak breathing frame, slight crouch dip, katana angled slightly forward.
4. Exhale returning smoothly toward Frame 1.

Row 2 — Forward Walk (6 sprites):
1. Right foot stepping forward, katana held steady at hip.
2. Weight shifting onto front foot, back heel lifting.
3. Passing stride, torso upright, hair trailing slightly.
4. Left foot stepping forward, arms counter-balanced.
5. Weight shifting forward, ribbon streaming back.
6. Passing stride completing the loop back to Frame 1.

Row 3 — Crouch & Jump (5 sprites):
1. Low agile crouching combat stance, katana held low horizontally.
2. Crouching guard/block, holding katana vertically in front of face.
3. Jump takeoff rising upward, knees bent, coat tails trailing down.
4. Mid-air jump apex, compact tucked aerial silhouette.
5. Jump descent falling downward, feet preparing to land.

Row 4 — Defense & Hurt (5 sprites):
1. Standing high block, braced stance holding katana upright in front.
2. Light hitstun flinch, head snapped slightly back, torso steady.
3. Heavy hitstun recoil, leaning far back off-balance with arms flung out.
4. Airborne launched hurt pose, spinning backward mid-air.
5. Knocked down flat on her back on the ground baseline.
```

---

## Sheet 2 — `sakura_normals.png` (Normal Attacks & Throw)
**Attach:** `sakura_move.png` (scale & pixel-style lock) + `sakura.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Sakura from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all neon-pink slash arcs, sparks, and sakura petals as clean crisp pixel-art shapes with no messy fog or muddy halo bleeding out.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no slash arc or petal overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Standing Light Slash (3 sprites):
1. Quick startup draw, hand snapping onto hilt, slight lean forward.
2. Fast horizontal katana flick-slash forward with a thin crisp neon-pink pixel streak and 2-3 tiny pink petals.
3. Quick recovery pulling the katana back toward combat stance.

Row 2 — Standing Heavy Slash (4 sprites):
1. Agile two-handed wind-up, katana drawn high behind shoulder.
2. Lunging step forward, body coiling into the swing.
3. Wide sweeping heavy katana cleave forward with a bold crescent neon-pink pixel slash arc and crisp sakura petals.
4. Low follow-through recovery stance with hair and ribbon settling.

Row 3 — Crouching Low Sweep (4 sprites):
1. Low crouched wind-up, katana pulled back near the ground.
2. Extended low sliding katana sweep along the floor baseline with crisp pink pixel sparks and petals at the tip.
3. Sweeping follow-through with katana extended past the front foot.
4. Returning smoothly to crouched combat stance.

Row 4 — Air Slash & Solo Throw (5 sprites):
1. Mid-air jump slash startup, katana raised overhead while airborne.
2. Mid-air active downward diagonal slash with a crisp glowing neon-pink crescent arc and petals.
3. Mid-air slash recovery tucking back into aerial pose.
4. SOLO character only (no opponent drawn): close-range forward grab reach with left hand outstretched and katana held back.
5. SOLO character only (no opponent drawn): sharp close-range pommel/hilt thrust forward with a small crisp pink pixel impact burst at the hilt.
```

---

## Sheet 3 — `sakura_specials.png` (Specials, Super Art & Intro/Win)
**Attach:** `sakura_move.png` (scale & pixel-style lock) + `sakura.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, sprite height, pixel density, outline thickness, and color palette of Sakura from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all neon-pink energy waves, petal spirals, and aura flames as clean crisp pixel-art shapes.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no VFX touches a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Sakura Wave (4 sprites):
1. Low iaido draw stance, katana near hip with crisp neon-pink energy gathering along the blade.
2. Explosive forward slash releasing a tall crescent wave of neon-pink energy and crisp sakura petals in front of the blade.
3. Extended follow-through lunging forward with a trailing stream of pink petals.
4. Poised recovery stepping back into balanced ronin stance.

Row 2 — Special 2: Blossom Spiral Anti-Air (4 sprites):
1. Coiled crouching uppercut wind-up, katana angled down and back.
2. Soaring vertical rising upward slash (Shoryuken-style) wrapped in a crisp spiraling ribbon of neon-pink energy and sakura petals.
3. Peak aerial spiral spin flourish at the top of the jump with swirling pink petals.
4. Agile landing recovery touching down cleanly on the baseline.

Row 3 — Super Art: Kurogane Storm (5 sprites):
1. Dramatic focus stance, katana held vertically before her face, surrounded by a crisp pixel-art aura of swirling neon-pink energy and petals.
2. High-speed forward dash pose leaning low with horizontal pink pixel speed-lines trailing behind.
3. Massive glowing neon-pink X-slash petal-storm eruption centered around her lunging cross-cut.
4. Decisive low finishing cleave slamming forward with crisp sakura petals bursting outward.
5. Confident poised finishing stance, blade angled down to the side, hair and ribbon flowing.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: standing poised with left hand on scabbard, right hand gripping hilt, 2-3 drifting pink petals.
2. Pre-fight intro: drawing the gleaming pink-edged katana smoothly forward into an eager, fiery combat stance.
3. Victory pose: flourishing the katana gracefully back toward its scabbard with a confident smile.
4. Victory pose: katana sheathed, hand resting on hilt, hair and pink ribbon blowing in the breeze with floating sakura petals.
```
