# Beacon Fighter — Projectiles & Arcade Hit-VFX Sprite Sheet (Nano Banana 3 Format)

> **Native Alpha Transparency:** Outputs a single `16:9` native transparent RGBA PNG (`projectiles_core.png`) covering every character's traveling projectile, impact burst, and universal Hit/Block sparks in the exact same CPS-2 / Neo Geo pixel-art style as our 7 fighters.

**Attach:** `beacon/app/ui/games/fighter/sprites/sakura_specials.png` **+** `beacon/app/ui/games/fighter/sprites/astrella_specials.png` (locks the exact pixel density, outline weight, and VFX palette across the whole roster).

---

## Sheet — `projectiles_core.png` (All Character Projectiles + Universal Hit/Block Sparks)

```text
Create a 16:9 widescreen 32-bit arcade 2D fighting-game VFX & projectile sprite sheet in classic CPS-2 / Neo Geo pixel-art style (Street Fighter Alpha 3 / Marvel vs. Capcom / King of Fighters '98). Match the EXACT pixel density, crisp pixel-art shading, and energy palette of the attached fighter sprite sheets.

BACKGROUND & TECHNICAL RULES:
- Fully transparent alpha background (empty 0% opacity background across the entire canvas, no solid color fill, no checkerboard pattern drawn into the image).
- Hard, crisp pixel-art edges only: render all energy waves, lightning bolts, comets, petals, and sparks as clean crisp pixel-art shapes with zero muddy fog bleeding across frames.
- ALL projectiles travel/point strictly to the RIGHT.
- Pure VFX objects ONLY — NEVER draw any characters, hands, arms, or people anywhere on the sheet.
- Leave generous empty transparent space between every sprite and between every row so no trail, petal, or spark ever touches a neighboring frame or canvas edge.
- No grid lines, no ground shadows, no text, no numbers, no labels, no UI.

EXACT LAYOUT — 4 HORIZONTAL ROWS (22 VFX sprites total, left to right):

Row 1 — Sakura: Sakura Wave Projectile (5 sprites, neon-pink & white):
1. Tall crescent-shaped neon-pink energy slash wave flying RIGHT with crisp white core and 3-4 tiny pink sakura petals trailing behind.
2. Second looping travel frame of the neon-pink crescent wave pulsing slightly brighter, petals shifted cleanly along the trail.
3. Third looping travel frame of the neon-pink crescent wave with sharp energy wisps flaring back.
4. Impact frame 1: explosive neon-pink starburst flash bursting outward with scattered sakura petals.
5. Impact frame 2: dissipating ring of fading pink energy shards and drifting petals.

Row 2 — Kuro: Shuriken (3 sprites) + Volt: Arc Pulse (3 sprites) = 6 sprites total:
1. Kuro Shuriken spin frame 1: crisp black-steel 4-pointed ninja shuriken flying RIGHT with a sharp crimson-red motion streak.
2. Kuro Shuriken spin frame 2: shuriken rotated 45 degrees mid-spin with crimson-red motion blur streak.
3. Kuro Shuriken impact: sharp crimson-red and white metallic cross-spark burst.
4. Volt Arc Pulse travel frame 1: crackling bright electric-cyan plasma orb flying RIGHT with jagged blue-white lightning bolts streaming behind.
5. Volt Arc Pulse travel frame 2: crackling electric-cyan plasma orb pulsing with shifted jagged lightning arcs.
6. Volt Arc Pulse impact: explosive electric-cyan shockwave ring and jagged lightning discharge burst.

Row 3 — Chrono: Time Rift Wave Projectile (5 sprites, neon-emerald & black):
1. Tall jagged vertical neon-emerald temporal slash-rift flying RIGHT with a dark black void crack in its center and crisp green lightning sparks.
2. Second looping travel frame of the neon-emerald temporal rift crackling with shifted green glitch-lines and lightning.
3. Third looping travel frame of the jagged neon-emerald rift surging forward with emerald energy shards trailing.
4. Impact frame 1: violent neon-emerald temporal shatter burst with sharp green glass-like shards exploding outward.
5. Impact frame 2: dissipating emerald glitch-sparks and fading temporal fragments.

Row 4 — Astrella: Astral Comet (4 sprites) + Universal Arcade Sparks (2 sprites) = 6 sprites total:
1. Astrella Astral Comet travel frame 1: radiant violet-and-gold cosmic star-comet flying RIGHT with a blazing 8-pointed white-gold star head and a crisp violet nebula tail speckled with tiny gold stars.
2. Astrella Astral Comet travel frame 2: blazing violet-and-gold comet pulsing brighter with swirling golden starlight ribbons trailing behind.
3. Astrella Astral Comet impact 1: majestic radiant violet-and-gold celestial starburst nova exploding outward.
4. Astrella Astral Comet impact 2: dissipating ring of crisp golden stars and fading violet cosmic dust.
5. Universal Arcade Hit Spark: classic bold CPS-2 fighting-game hit impact burst (crisp bright white core with fiery orange-yellow spiky starburst rays).
6. Universal Arcade Block Spark: classic CPS-2 fighting-game guard/block flash (crisp glowing cyan-white hexagonal energy ring with small radiating sparks).
```
