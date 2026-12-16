# Streets boss art: copy-and-paste Gemini prompts

For each boss: attach the named reference image, paste the prompt, send. Reference frames are cut from the current
sprite sheets (tinted to the boss colour), small and centred on flat green (#00B140), 16:9.

Files (this folder): exo_captain_ref_16x9.png, shadow_captain_ref_16x9.png, arch_cantor_ref_16x9.png, pyro_juggernaut_ref_16x9.png
Only the sprite reference frames are used. No existing portraits are attached anywhere.

======================================================================
## 1. PORTRAITS (attach ONLY the boss's sprite reference frame)

Shared style line used in every portrait prompt: painted pixel art, square 384x384, shoulders-up bust, dark moody background, strong rim light in the boss colour, 32-bit game portrait, no text, no border.

### 1a. Tunnel Exo-Captain (attach exo_captain_ref_16x9.png)
Using the attached sprite as the only reference for the character's design, colours and armour, create a square 384x384 painted pixel-art character portrait, shoulders-up. He is the Tunnel Exo-Captain: heavy grey Archon exo-armour with a bright cyan visor, a tall helmet crest, cyan shoulder lights and a Syndicate banner over one shoulder. Background: a transit tunnel with cyan strip lights, cyan rim light. Dark, moody, menacing. No text, no border.

### 1b. Ash-Veil Shadow Captain (attach shadow_captain_ref_16x9.png)
Using the attached sprite as the only reference for the character's design, colours and armour, create a square 384x384 painted pixel-art character portrait, shoulders-up. He is the Ash-Veil Shadow Captain: a veteran shinobi captain in dark armour with crimson glowing seams, an ash-grey scarf over the lower face, a torn crimson sash, a katana with a glowing red edge over his shoulder, scarred calm eyes, older and more dangerous than a normal shinobi. Background: a rooftop at dusk with drifting ash, crimson rim light. No text, no border.

### 1c. Glass Choir Arch-Cantor (attach arch_cantor_ref_16x9.png)
Using the attached sprite as the only reference for the character's design, colours and robes, create a square 384x384 painted pixel-art character portrait, shoulders-up. He is the Glass Choir Arch-Cantor: a tall cantor in white and violet glass-shard vestments, a mirrored porcelain mask with one cracked eye-slit glowing violet, a crown of floating glass shards, a tuning-fork trident staff at his shoulder. Background: a gothic underground temple of stained glass in dark violet, violet rim light. Serene and menacing. No text, no border.

### 1d. Foundry Pyro-Juggernaut (attach pyro_juggernaut_ref_16x9.png)
Using the attached sprite as the only reference for the character's design, colours and armour, create a square 384x384 painted pixel-art character portrait, shoulders-up. He is the Foundry Pyro-Juggernaut: a hulking foundry exo-suit in soot-black plating with molten orange seams, a furnace core glowing in the chest plate, a narrow orange-glow visor, steam venting from the shoulder pipes, one oversized flamethrower arm. Background: a foundry crucible with molten metal and sparks, orange rim light. No text, no border.

======================================================================
## 2. SPRITE SHEETS (image prompts; attach the boss reference frame)
Method: edit-in-place on a slot guide is best (see GEMINI_ATTACK_SHEETS.md). If you do not have a slot guide yet, use these one-row prompts and run each move as its own image. Every prompt ends with the same footer.

FOOTER (paste at the end of every sprite prompt):
Flat solid green background (#00B140), no text, no numbers, no grid lines, no borders, no shadows, no ground, no extra characters.

### 2a. Tunnel Exo-Captain (attach exo_captain_ref_16x9.png)
Pixel art sprite strip of this exact character: heavy Archon exo-armour, cyan visor, a taller helmet crest, cyan shoulder lights, and add a riot shield on the left arm. Same pixel style and size as the reference. One single horizontal row of 6 frames, left to right, showing a heavy shield-bash then overhead smash: 1 stance with the shield raised; 2 leaning back, right fist cocked; 3 shield-bash lunge forward; 4 shield hits, cyan spark burst; 5 overhead fist smash coming down; 6 recover to stance. Side view, facing right, every frame the same size, feet on the same baseline, wide empty gaps between frames, nothing crossing into a neighbouring frame. [FOOTER]

### 2b. Ash-Veil Shadow Captain (attach shadow_captain_ref_16x9.png)
Pixel art sprite strip of this exact character: crimson-seamed shinobi captain, and add a long ash-grey scarf trailing behind him and a second short blade in the left hand (twin blades). Same pixel style and size as the reference, lower stance than a normal shinobi. One single horizontal row of 6 frames showing a fast crossing slash combo: 1 low stance; 2 coils back with both blades; 3 dashes forward as a red blur, scarf streaming; 4 crossing X slash with red arcs; 5 follow-through, arcs fading; 6 back to low stance. Side view, facing right, every frame the same size, feet on the same baseline, wide empty gaps between frames, effects stay inside their own frame. [FOOTER]

### 2c. Glass Choir Arch-Cantor (attach arch_cantor_ref_16x9.png)
Pixel art sprite strip of this exact character: white and violet robed cantor with a cracked mirror mask, and add a ring of small floating glass shards orbiting him. He floats about 12 pixels above the ground. Same pixel style and size as the reference. One single horizontal row of 6 frames showing a casting move: 1 hovering, staff held upright; 2 staff raised, shards gather; 3 shards spin into a ring; 4 staff thrust forward, violet shockwave rings; 5 shards fly forward; 6 settles back to hover. Side view, facing right, every frame the same size, same baseline, wide empty gaps between frames, nothing crossing into a neighbouring frame. [FOOTER]

### 2d. Foundry Pyro-Juggernaut (attach pyro_juggernaut_ref_16x9.png)
Pixel art sprite strip of this exact character: a hulking foundry exo-suit in soot-black plating with molten orange seams, wider and heavier than the reference, steam venting from the shoulders, a flamethrower cannon on the right arm. Same pixel style and size as the reference. One single horizontal row of 6 frames showing a ground slam and flame blast: 1 stance; 2 both fists raised overhead; 3 slams both fists down, ground cracks with orange light; 4 flame burst erupting forward from the cannon arm; 5 flames dying, embers and steam; 6 back to stance. Side view, facing right, every frame the same size, same baseline, wide empty gaps between frames, effects stay inside their own frame. [FOOTER]

======================================================================
## 3. WALK VIDEOS (Gemini video; attach the boss reference frame as the first frame)
Pattern: Locked-off camera, flat green screen, [BOSS], walks in place facing right in a seamless 8-step loop, [STYLE]. No camera movement, no zoom, no shadows, no text, the character stays centred and the same size the whole time. Keep the pixel-art look of the reference, do not smooth it.

- Exo-Captain (exo_captain_ref_16x9.png): [BOSS] = the heavy cyan-visored Archon exo-captain with a riot shield; [STYLE] = a stomping, deliberate, armoured march, shield arm steady, fist swinging low.
- Shadow Captain (shadow_captain_ref_16x9.png): [BOSS] = the crimson-seamed shinobi captain with the scarf and twin blades; [STYLE] = a low, silent, gliding stalk, scarf trailing behind, blades held back.
- Arch-Cantor (arch_cantor_ref_16x9.png): [BOSS] = the white and violet robed cantor with the cracked mirror mask and a ring of glass shards; [STYLE] = hovering and drifting forward with no foot steps, robe swaying, shards slowly orbiting, small up-and-down bob.
- Pyro-Juggernaut (pyro_juggernaut_ref_16x9.png): [BOSS] = the huge soot-black foundry exo-suit with molten orange seams and a flamethrower arm; [STYLE] = heavy ground-shaking slow steps, whole body rocking, steam puffing from the shoulders, the cannon arm swinging slightly.

======================================================================
Send the results back (mp4 into ~/Downloads, images here) and I cut them with the same scripts as the heroes.

======================================================================
## 4. Full redesign sheets: see SHEET_REDESIGN_PROMPTS.md (edit-in-place on the current sheets; this replaces the old section 4).
