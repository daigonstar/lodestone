# Beacon Fighter — Astrella 3-Sheet 32-Bit Sprite Pack (Nano Banana 3 Format)

> **Native Alpha Transparency:** Nano Banana 3 outputs native transparent RGBA PNGs — zero chroma-keying needed.
> **Prestige Cosmic Fighter:** Astrella is the most expensive unlock in Beacon Fighter — she levitates serenely on cosmic energy, commanding radiant violet-and-gold Astral sigils, starlight beams, and celestial pillars.

**Generation Order (for 100% roster scale & style lock):**
1. **Sheet 1 (`astrella_move.png`)**: Attach `beacon/app/ui/games/portraits/astrella.png` **+** `beacon/app/ui/games/fighter/sprites/volt_move.png` (locks Astrella to the exact CPS-2/SNK pixel density, outline weight, and floating fighter height).
2. **Sheet 2 (`astrella_normals.png`)** & **Sheet 3 (`astrella_specials.png`)**: Attach **your finished Sheet 1 (`astrella_move.png`)** + `astrella.png`.

---

## Sheet 1 — `astrella_move.png` (Movement & Defense — Levitating Astral Mage)
**Attach:** `astrella.png` + `volt_move.png` (to match exact arcade pixel style & floating height)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / Darkstalkers / King of Fighters '98). Match the EXACT pixel density, outline thickness, shading style, and floating character height of the attached Volt sprite sheet reference (Astrella is a regal, serene levitating astral mage, same overall roster scale).

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art outlines with zero soft outer glow, zero bloom, and zero drop shadows bleeding into the transparent background.
- Every sprite faces RIGHT, has the exact same character height and proportions, and sits aligned along a clean horizontal row baseline.
- Anatomically clean: strictly two arms and two hands only in every frame (never draw an extra hand or stray limb).
- Leave generous empty transparent space between every sprite and between every row so no cloak hem, staff tip, or star mote ever touches a neighboring frame or canvas edge.
- SOLO character only: never draw a second character, opponent, or duplicate in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

CHARACTER DESIGN (match the attached Astrella portrait exactly):
- Astrella ("The Last Astral Mage"): calm, wise, immensely powerful young woman with long flowing lavender-violet hair, a glowing golden crescent-moon ornament nestled in her hair, and serene violet eyes.
- Outfit: deep midnight-indigo starry mage cloak and layered tunic-dress richly trimmed with ornate gold filigree embroidery and tiny starry patterns, dark leggings, and sleek indigo-and-gold boots.
- Weapon: slender silver-lavender Astral Staff topped with a radiant 8-pointed crystal star glowing bright white-violet and gold.
- SERENE LEVITATION: Astrella floats effortlessly off the ground in combat with faint crisp violet-and-gold star sparkles beneath her boots (no jet flames — pure mystical levitation). Only knocked-down Frame 5 lies flat on the ground.

EXACT LAYOUT — 4 HORIZONTAL ROWS (20 sprites total, left to right):

Row 1 — Levitating Idle (4 sprites):
1. Serenely hovering upright off the ground, star-staff held gracefully in right hand, left hand poised softly, starry cloak and lavender hair floating weightlessly with tiny crisp gold-violet star motes.
2. Smooth gentle upward levitation bob, hair and cloak hem drifting upward slightly.
3. Peak serene float, star-staff crystal gleaming bright, tiny golden stars drifting.
4. Gentle downward levitation bob returning smoothly toward Frame 1.

Row 2 — Forward Astral Glide / Walk (6 sprites):
1. Regal, effortless forward levitating glide, leaning subtly forward, starry cloak billowing behind, staff angled smoothly back.
2. Gliding forward gracefully, long lavender hair streaming gently behind, tiny crisp violet-gold star motes trailing.
3. Mid-glide float with boots poised gracefully off the ground, serene expression.
4. Subtle upward float shift while continuing smooth forward glide, cloak rippling.
5. Mid-glide cruise with crisp gold stardust trailing behind cloak hem.
6. Gentle float settle completing a seamless looping forward astral glide back to Frame 1.

Row 3 — Low Hover Crouch & Celestial Ascent Jump (5 sprites):
1. Low levitating kneel close to the ground, cloak pooling gracefully, staff held diagonally.
2. Low hovering guard/block, holding staff forward conjuring a crisp glowing violet-and-gold circular Astral rune barrier in front of her.
3. Graceful ascending levitation rising steeply upward with a small crisp violet-gold starlight ring under her boots.
4. High mid-air levitation apex, majestic poised aerial silhouette with cloak flaring slightly.
5. Serene controlled floating descent drifting downward smoothly.

Row 4 — Defense & Hurt (5 sprites):
1. Floating high guard/block, serene upright hover with staff raised projecting a crisp glowing violet-gold Astral sigil shield in front.
2. Light hitstun flinch mid-air, head tilted slightly back, cloak ruffling.
3. Heavy hitstun recoil pushed backward mid-air, arms flung out, hair whipping.
4. Airborne launched hurt pose, tumbling backward mid-air.
5. Knocked down flat on her back on the ground baseline, staff resting at her side.
```

---

## Sheet 2 — `astrella_normals.png` (Normal Attacks & Throw — Astral Mage)
**Attach:** `astrella_move.png` (scale & pixel-style lock) + `astrella.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, levitating posture, sprite height, pixel density, outline thickness, and color palette of Astrella from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all violet-and-gold starlight arcs, cosmic sparks, and astral runes as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no staff tip or magic arc ever overlaps another frame.
- SOLO character only: never draw an opponent or second person in any frame (including the throw).
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (16 sprites total, left to right):

Row 1 — Standing Light Starlight Flick (3 sprites):
1. Serene startup pose raising the star-staff slightly, crystal tip brightening.
2. Effortless graceful forward flick of her star-staff releasing a sharp crisp violet-and-gold starlight spark flash ahead of the tip.
3. Calm recovery returning smoothly to levitating stance.

Row 2 — Standing Heavy Nebula Sweep (4 sprites):
1. Regal wind-up drawing her star-staff back as glowing golden-violet stars gather around the crystal.
2. Sweeping forward motion gliding smoothly into the cast.
3. Wide majestic arc sweep of her staff unleashing a bold glowing violet-and-gold crescent nebula wave packed with crisp pixel stars.
4. Serene follow-through recovery with starry cloak settling gracefully.

Row 3 — Low Astral Shockwave Sweep (4 sprites):
1. Low hovering crouch wind-up angling her star-staff down toward the ground baseline.
2. Sweeping the staff tip low along the ground baseline, sending a crisp glowing violet-and-gold star-rune shockwave forward along the floor.
3. Low graceful follow-through with starlight sparks trailing.
4. Smooth return to low hovering crouch stance.

Row 4 — Air Starlight Arc & Solo Telekinetic Throw (5 sprites):
1. High mid-air startup raising her star-staff gracefully overhead while levitating.
2. Mid-air active downward diagonal staff sweep releasing a radiant violet-and-gold meteor-starlight crescent arc.
3. Mid-air recovery stabilizing serenely back into floating pose.
4. SOLO character only (no opponent drawn): calm hovering forward reach with her left palm open summoning a tiny crisp violet-gold astral rune in front of her hand.
5. SOLO character only (no opponent drawn): sharp effortless palm-push unleashing a crisp bursting violet-and-gold telekinetic gravity star-burst right in front of her hand.
```

---

## Sheet 3 — `astrella_specials.png` (Specials, Super Art & Intro/Win — Prestige Boss-Tier Power)
**Attach:** `astrella_move.png` (scale & pixel-style lock) + `astrella.png`

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game sprite sheet matching the EXACT character design, levitating posture, sprite height, pixel density, outline thickness, and color palette of Astrella from the attached Sheet 1 sprite reference.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all violet-and-gold astral magic circles, starlight comets, celestial pillars, and cosmic beams as clean crisp pixel-art shapes.
- Strictly two arms and two hands only in every frame.
- Every sprite faces RIGHT, keeps the exact same scale as Sheet 1, and has generous empty transparent spacing between frames and rows so no magic circle or beam overlaps a neighboring sprite.
- SOLO character only: never draw an opponent or second person in any frame.
- No grid lines, no ground shadows, no text, no numbers, no labels.

EXACT LAYOUT — 4 HORIZONTAL ROWS (17 sprites total, left to right):

Row 1 — Special 1: Astral Comet (4 sprites):
1. Regal hovering cast stance drawing her star-staff back as a bright golden-violet star core condenses at the crystal tip.
2. Thrusting her staff forward through a crisp glowing violet-gold circular rune ring, launching a blazing cosmic comet spear forward.
3. Extended hovering follow-through with sparkling violet-and-gold stardust streaming from the staff tip.
4. Calm recovery settling back into levitating combat posture.

Row 2 — Special 2: Celestial Pillar Anti-Air (4 sprites):
1. Low hovering focus pose holding her star-staff close to her chest as golden runes ignite beneath her.
2. Rising majestically skyward holding her staff straight up as a radiant vertical vortex pillar of violet-and-gold starlight spirals upward around her.
3. Peak celestial levitation pose at the top of the pillar with arms gracefully open and crisp golden stars orbiting her.
4. Serene floating descent returning smoothly to combat hover height.

Row 3 — Super Art: Eclipse Convergence (5 sprites):
1. Transcendent levitating focus stance hovering upright with eyes glowing bright violet, a grand ornate glowing violet-and-gold Astral magic circle blazing behind her back.
2. Arms spreading wide in regal command as golden crescent energy and swirling violet starlight condense into a blazing cosmic core in front of her.
3. Cataclysmic forward release thrusting her star-staff and free palm forward, unleashing a massive horizontal violet-gold cosmic galaxy-beam packed with crisp pixel stars.
4. Graceful floating recoil as radiant golden-violet stardust and crescent sparks rain down around her.
5. Majestic, untouchable hovering finisher lowering her glowing star-staff calmly as the astral halo fades.

Row 4 — Intro & Victory (4 sprites):
1. Pre-fight intro: descending serenely from above through a crisp glowing violet-and-gold Astral sigil ring, hair and starry cloak floating weightlessly.
2. Pre-fight intro: settling smoothly into her regal levitating combat posture as her star-staff crystal ignites.
3. Victory pose: flourishing her star-staff in a graceful circle conjuring a shimmering ring of crisp golden stars around her.
4. Victory pose: levitating tall and serene with her starry cloak billowing gently, holding her glowing star-staff vertically at her side as her golden crescent moon gleams.
```
