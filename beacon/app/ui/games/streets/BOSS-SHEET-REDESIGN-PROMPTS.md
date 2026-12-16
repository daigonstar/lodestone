# Boss sheet redesign: keep the exact sheet, change only the boss

Attach the boss's current sheet from `sheets/` (the `_2k_transparent.png` files: 2048x2048-class 2K, transparent background). Each sheet is 2048x1152 and has 3 rows:
row 1 = 6 walk frames, row 2 = 4 attack frames (wind-up, step, strike with effect, recover), row 3 = 4 hurt/fall frames (hit, stagger, falling, lying down).
Note: Exo-Captain and Pyro-Juggernaut both start from the SAME sheet (the Bruiser), so run it twice with a different DESIGN.

Files:
- sheets/exo_captain_and_pyro_juggernaut_base_sheet_2k_transparent.png (use for Exo-Captain AND Pyro-Juggernaut)
- sheets/shadow_captain_base_sheet_2k_transparent.png
- sheets/arch_cantor_base_sheet_2k_transparent.png

## PROMPT (paste, then replace DESIGN with the block for that boss)
Edit this image. It is a game sprite sheet with 3 rows of frames. Keep the exact structure of the sheet: the same 2048x1152 (2K) image, the same number of frames in each row (6, then 4, then 4), every frame in exactly the same position, the same size, the same pose, the same facing direction, the same feet baseline, the same spacing and the same fully transparent background (PNG with alpha channel). Do not move, add, remove, resize, crop or re-pose any frame. Do not change the attack effect arcs' position or timing (keep an effect in the same frame, in the same place, just recoloured to match the new design).

Change ONLY the character's appearance, in every single frame identically, so it is the same new character throughout: DESIGN

Keep the pixel-art style, line weight and size. Follow each frame's existing pose exactly while redrawing the new outfit, weapon and features onto that pose. Output at 2K resolution (2048x1152) as a PNG with a fully transparent background, crisp pixel edges, no anti-aliased halo, no text, no grid lines, no shadows, no new background.

## DESIGNS
Exo-Captain (cyan): A towering Archon officer in matte white-and-steel plate armour, broader than the original, a crested helmet with one wide cyan visor slit, a huge rectangular riot shield with a cyan emblem on the left arm and a heavy shock-baton where the original holds a weapon, a tattered Syndicate banner on the back. Attack effects in cyan.

Pyro-Juggernaut (orange): A massive blackened-iron foundry mech-suit with riveted plates, a small head sunk between huge shoulder pauldrons, an exposed glowing orange furnace belly, twin exhaust stacks on the back venting fire and smoke, one arm a hammer-fist and the other a flamethrower cannon. Attack effects in orange fire.

Shadow Captain (crimson): A lean shinobi in a long ragged ash-grey high-collared coat, a half-face mask with one red eye, a long crimson scarf, a second katana on the back, red glowing sword edges, bare scarred forearms, wooden geta sandals. Not a skin-tight suit. Slash arcs stay red.

Arch-Cantor (violet): A gaunt choir figure in a tall layered white-and-violet glass-panel robe with a tall stained-glass crown, a faceless mirror mask, long thin arms with glowing violet fingertips, a tuning-fork trident staff in place of the weapon. Keep the original hover/robe silhouette and legs hidden by the robe. Effects in violet glass-shard light.

If Gemini cannot output real transparency (you see a grey/white checkerboard or a solid colour), add: "Use a flat solid green #00B140 background instead" and send it back; I key the green out. The green sheets (`_green.png`, 1024x576) are still in the folder.

## If Gemini drifts (frames move, extra frames appear)
Re-send with: "You changed the layout. Redo it. The frames' positions and poses must be identical to the attached sheet, pixel for pixel; only the character's costume, colours and weapon change." Then send me the result and I will cut it with the same frame table the game already uses.
