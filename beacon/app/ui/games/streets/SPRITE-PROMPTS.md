# Beacon Streets — Neo-Kurokawa Enemy & Boss Sprite-Sheet Prompts

All 12 sheets follow the exact **4-row 32-bit arcade beat-'em-up sprite sheet** layout used by `beatemup.js` (`1024×559` RGBA PNG):
- **Row 1 (top):** 2 Idle frames + 4 Walk frames (6 frames total, facing right)
- **Row 2:** 3 Light Attack frames (wind-up, strike, recovery)
- **Row 3:** 3 Heavy Attack frames
- **Row 4 (bottom):** 2–3 Special / Hurt / Knockdown frames

Generate on a **solid bright magenta (`#FF00FF`) background** with no drop shadows or ground lines so we can cleanly key out transparency and auto-extract `ENEMY_FRAMES` bounding boxes.

---

## Stage 1 — Cinder-Ward Rooftops

### 1. `stage1_thug.png` — **Hollow Husk**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style (Streets of Rage 4 / classic Capcom 32-bit era), all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Hollow Husk" from Neo-Kurokawa — gaunt cyber-slum civilian in a tattered dark grey jacket, dull metallic neural port at the temple, lifeless glowing pale-violet eyes, hunched zombie-like brawler posture.

Row 1 (6 sprites): 2 eerie swaying idle frames + 4 shambling walk frames.
Row 2 (3 sprites): 3 wild lunging claw/punch attack frames.
Row 3 (3 sprites): 3 heavy overhead slam frames with faint violet neural sparks.
Row 4 (2 sprites): 1 hit-recoil frame + 1 knocked-down flat on back frame.
```

### 2. `stage1_sprinter.png` — **Red Circuit Scout**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Red Circuit Scout" — sleek, lean matte-black Syndicate cyber-assassin with a thin glowing crimson visor slit, dark scarf, and twin high-frequency crimson daggers.

Row 1 (6 sprites): 2 crouched combat idle frames + 4 fast leaning sprint frames.
Row 2 (4 sprites): 4 rapid twin-dagger slash frames with crimson blade trails.
Row 3 (3 sprites): 3 lunging dash-stab frames.
Row 4 (3 sprites): 1 hit-stagger frame + 1 airborne tumble frame + 1 downed frame.
```

### 3. `stage1_boss_enforcer.png` — **BOSS: Echo-09 (Vex)**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art boss sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, larger imposing boss proportions, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: "Echo-09 (Vex)" — battle-damaged Red Circuit cyber-samurai in scarred matte-black armor with one missing shoulder guard, cracked visor flickering cyan-and-red, pulsing red neural collar, wielding a curved high-frequency shinobi katana.

Row 1 (5 sprites): 2 menacing low shinobi idle frames + 3 stalking walk frames.
Row 2 (3 sprites): 3 fast katana draw-slash frames with crimson energy arc.
Row 3 (3 sprites): 3 heavy overhead crimson-and-cyan glitch-cleave frames.
Row 4 (3 sprites): 1 smoke-dash special frame + 1 stagger hurt frame + 1 kneeling defeat frame.
```

---

## Stage 2 — Sub-Grid Catacombs & Cinder Vault

### 4. `stage2_magma_trooper.png` — **Glass Choir Zealot**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Glass Choir Zealot" — eerie hooded cyberpunk cultist in dark violet-trimmed robes, smooth featureless mirrored chrome mask, wielding a crackling violet shock-staff.

Row 1 (6 sprites): 2 eerie swaying idle frames + 4 gliding walk frames.
Row 2 (3 sprites): 3 horizontal shock-staff thrust frames with purple sparks.
Row 3 (3 sprites): 3 overhead staff slam frames releasing a violet energy pulse.
Row 4 (2 sprites): 1 hurt recoil frame + 1 collapsed robe downed frame.
```

### 5. `stage2_magma_hound.png` — **Syndicate Cyber-Hound**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Syndicate Cyber-Hound" — sleek quad-legged black-and-chrome robotic hunter beast with glowing violet optical sensors, serrated plasma jaws, and trailing neural cables.

Row 1 (6 sprites): 2 prowling idle frames + 4 fast bounding run frames.
Row 2 (3 sprites): 3 leaping bite attack frames with violet sparks.
Row 3 (3 sprites): 3 charging ram/pounce frames.
Row 4 (2 sprites): 1 knocked-back spark frame + 1 disabled downed frame.
```

### 6. `stage2_boss_golem.png` — **BOSS: Takeda-0 (Hollowed Master)**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art boss sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, tall imposing boss proportions, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: "Takeda-0" — the hollowed cybernetic husk of elderly sword-master Takeda: gaunt, white-haired, wearing a tattered dark haori reinforced with black Syndicate cyber-plating, glowing pale-violet eyes and severed neural cables at his neck, gripping a scorched violet-edged katana.

Row 1 (5 sprites): 2 calm terrifying iaido idle frames + 3 measured stalking steps.
Row 2 (3 sprites): 3 blistering iaido horizontal katana slash frames with pale-violet arc.
Row 3 (3 sprites): 3 devastating leaping downward cleave frames.
Row 4 (3 sprites): 1 violet energy shockwave special + 1 hurt stagger + 1 peaceful kneeling defeat frame.
```

---

## Stage 3 — Dock 19 & Archon Gate

### 7. `stage3_riot_trooper.png` — **Aegis Riot Trooper**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: An "Aegis Riot Trooper" — bulky matte-black Archon Syndicate heavy trooper with a translucent glowing cyan hexagonal Phase-Weave riot shield and an electric shock-baton.

Row 1 (6 sprites): 2 guarded shield-up idle frames + 4 heavy marching walk frames.
Row 2 (3 sprites): 3 shock-baton swing frames.
Row 3 (3 sprites): 3 charging hexagonal shield-bash frames.
Row 4 (2 sprites): 1 shield-broken stagger frame + 1 knocked-down frame.
```

### 8. `stage3_commando.png` — **Syndicate Marksman**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Syndicate Marksman" — tactical Archon cyberpunk commando in dark charcoal armor with glowing amber targeting visor and a long plasma rail-carbine.

Row 1 (6 sprites): 2 aiming idle frames + 4 tactical combat walk frames.
Row 2 (3 sprites): 3 standing plasma-carbine shot frames with golden muzzle flash.
Row 3 (3 sprites): 3 kneeling charged rail-shot frames.
Row 4 (2 sprites): 1 hit-recoil frame + 1 downed frame.
```

### 9. `stage3_boss_commander.png` — **BOSS: Red Circuit Captain**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art boss sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, imposing armored boss proportions, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: "Red Circuit Captain" — towering elite Archon cyber-samurai commander in obsidian-and-crimson exo-armor with twin shoulder thrusters, glowing red horned kabuto visor, wielding a massive high-frequency odachi greatblade.

Row 1 (5 sprites): 2 imposing battle-ready idle frames + 3 heavy advancing steps.
Row 2 (3 sprites): 3 sweeping crimson odachi slash frames.
Row 3 (3 sprites): 3 thruster-boosted dash-cleave frames.
Row 4 (3 sprites): 1 shoulder-mounted plasma volley special + 1 hurt stagger + 1 downed defeat frame.
```

---

## Stage 4 — The Archon Spire & Loom Core

### 10. `stage4_hazmat.png` — **Loom Technician**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Loom Technician" — sinister Archon lab enforcer in a white-and-black sealed bio-cyber suit, glowing violet full-face visor, carrying a neural-siphon arc emitter.

Row 1 (6 sprites): 2 tense idle frames + 4 brisk walk frames.
Row 2 (3 sprites): 3 close-range violet arc-zap attack frames.
Row 3 (3 sprites): 3 ground-shock siphon burst frames.
Row 4 (2 sprites): 1 hurt recoil frame + 1 downed frame.
```

### 11. `stage4_mutant.png` — **Hollowed Construct**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, large hulking brute proportions, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: A "Hollowed Construct" — horrifying heavy cybernetic brute fused with glowing violet Loom crystal conduits along its back and oversized chrome smasher arms.

Row 1 (6 sprites): 2 hunched heavy breathing idle frames + 4 lumbering stomp frames.
Row 2 (3 sprites): 3 massive sweeping chrome-arm haymaker frames.
Row 3 (3 sprites): 3 double-fist violet shockwave ground-slam frames.
Row 4 (2 sprites): 1 heavy stagger frame + 1 crashing downed frame.
```

### 12. `stage4_boss_dr_apex.png` — **FINAL BOSS: Kaelen Voss (The Hollow Architect)**
```text
16:9 widescreen 32-bit arcade beat-'em-up pixel-art final boss sprite sheet on a flat solid #FF00FF magenta background, crisp anime fighting game sprite style, tall commanding silhouette, all sprites facing RIGHT, evenly spaced in 4 horizontal rows, no ground shadows, no text, no labels, no grid lines.

Character: "Kaelen Voss (The Hollow Architect)" — tall, aristocratic cyberpunk mastermind in a sleek high-collared black coat traced with glowing violet neural filaments, silver-streaked dark hair, surrounded by orbiting floating violet Loom crystal shards.

Row 1 (5 sprites): 2 floating/poised aristocratic idle frames + 3 gliding advance frames.
Row 2 (3 sprites): 3 effortless hand-wave violet energy lance attack frames.
Row 3 (3 sprites): 3 sweeping orbiting-shard storm frames.
Row 4 (3 sprites): 1 devastating Loom violet beam special + 1 hurt recoil + 1 defeated kneeling frame.
```
