# Streets boss art: Gemini prompts

Same method as the heroes: make a plain flat-green (16:9) reference of the boss, small and centred, then run the
Gemini image/video prompts. Magenta background instead of green for anything green. Frames are cut by script.
Style for all: 32-bit pixel art, clean readable silhouette, side view facing right, same scale as a hero (boss about 1.3x).

## Portraits (384x384, shoulders-up, painted pixel-art, dark moody background, rim light in the boss colour)
Existing faces to keep consistent: Exo-Captain = `archon_commander.png`, Echo-09 = `vex.png`, Takeda = `takeda.png`.
The three below currently use stand-in portraits cut from their sprites (`arch_cantor`, `pyro_juggernaut`, `shadow_captain`); replace them with real art.

1. **Glass Choir Arch-Cantor** (violet #c084fc): "Tall robed cantor in white and violet glass-shard vestments, a mirrored
   porcelain mask with one cracked eye-slit glowing violet, tall crown of floating glass shards, a trident-tuning-fork staff.
   Gothic temple of stained glass behind. Serene and menacing."
2. **Foundry Pyro-Juggernaut** (orange #f97316): "Hulking foundry exo-suit, soot-black plating with molten orange seams,
   a furnace core glowing in the chest, a slit visor, steam venting from the shoulders, one oversized flamethrower arm.
   Foundry crucible with molten metal behind."
3. **Ash-Veil Shadow Captain** (crimson #f43f5e): "Veteran shinobi captain, ash-grey scarf and half-mask, a torn crimson
   sash, a katana with a red glowing edge, scarred eyes, rooftop at dusk with drifting ash. Calm, older and more
   dangerous than the Red Circuit grunts."
4. Optional: **Tunnel Exo-Captain** with a distinct cyan visor and a Syndicate flag across one shoulder so he reads
   differently from ordinary Riot Captains.

## Sprite sheets (one per boss; same slot-guide method as the hero attacks, see GEMINI_ATTACK_SHEETS.md)
Rows: idle 6, walk 8, attack 1 (melee) 6, attack 2 (ranged/special) 6, hurt 2, knocked down 2.
Each boss must differ from its grunt in silhouette, not only colour:
- **Exo-Captain**: bigger helmet crest, cyan shoulder lights, a riot shield on the left arm.
- **Shadow Captain**: longer scarf trailing behind, twin short blades, lower stance; red afterimage on dashes.
- **Arch-Cantor**: floats a few px above the ground, glass shards orbiting; singing/casting pose for ranged.
- **Pyro-Juggernaut**: heavier and wider than the Bruiser, flame arm cannon, smoking vents; ground slam as attack 2.

Video prompt pattern for walks: "Locked-off camera, flat green screen, [boss description], walks left to right in a
seamless 8-step cycle, [movement style], no camera movement, no shadows, character stays centred."
Movement styles: Exo-Captain stomping and deliberate; Shadow Captain gliding, silent, low; Arch-Cantor hovering and
drifting; Pyro-Juggernaut heavy, ground-shaking, slow.
