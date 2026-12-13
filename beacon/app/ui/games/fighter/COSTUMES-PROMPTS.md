# Beacon Fighter — Alternate Costumes Guide (Nano Banana 3 Frame-for-Frame Restyle)

> **Why this is so fast & clean:** Because we already locked all 8 fighters' base sheets (`*_move.png`, `*_normals.png`, `*_specials.png`), we use **Nano Banana 3 image-to-image restyling**: attach the fighter's existing sheet (`<char>_move.png`, `<char>_normals.png`, or `<char>_specials.png`) and swap **only their outfit** while keeping every pose, frame position, baseline, and VFX identical!
> **Folder structure:** `beacon/app/ui/games/fighter/sprites/skins/<theme>/<char>_{move,normals,specials}.png`
> (`streetwear`, `beach`, `cyber`, `festival`, `ultimate`)

---

## Master Nano Banana 3 Restyle Prompt Template

**For Sheet 1 (`_move.png`):** Attach `<char>_move.png` + `<char>.png` (portrait).
**For Sheet 2 (`_normals.png`) & Sheet 3 (`_specials.png`):** Attach `<char>_normals.png` (or `_specials.png`) **+** your newly generated **Costume Sheet 1** so the new outfit stays 100% consistent across all 3 sheets!

```text
Redraw the attached 16:9 32-bit arcade fighting-game sprite sheet FRAME-FOR-FRAME in the exact same CPS-2 / Neo Geo pixel-art style.

STRICT LOCK RULES:
- Keep the EXACT same 4-row layout, exact same sprite count per row, exact same poses, exact same facing direction (RIGHT), exact same sprite positions, scale, and VFX energy colors as the attached sprite sheet.
- Fully transparent alpha background (empty 0% opacity space, no solid color fill, no checkerboard).
- Anatomically clean: strictly two arms and two hands only in every frame.
- ONLY change the character's clothing/outfit/accessories to the alternate costume described below — keep their face, hair identity, proportions, and fighting poses faithful to the original sheet.

ALTERNATE COSTUME TO APPLY:
[PASTE CHARACTER + THEME DESCRIPTION FROM BELOW]
```

---

## 1. Streetwear (`streetwear`) — *Neo-Kurokawa Off-Duty Techwear*
- **Renji**: Matte-black oversized cyberpunk techwear hoodie with orange reflective straps, dark utility cargo joggers, high-top black-and-orange sneakers, fingerless gloves, holding his molten-orange katana.
- **Sakura**: Cropped blush-pink and charcoal streetwear bomber jacket over a white graphic crop-tee, pleated dark-crimson cargo mini-skirt, chunky pink-and-white high-top sneakers, pink ribbon still in her hair, holding her neon-pink katana.
- **Kuro**: Sleek matte-black ninja techwear windbreaker with hood up and black streetwear respirator mask, crimson lanyard/straps, tapered black cargo pants, dark combat sneakers, holding his crimson ninjato.
- **Volt**: Sleek cropped cobalt-and-white reflective techwear jacket over a dark bodysuit, glowing cyan visor & winged headset, athletic tech-leggings with cyan trim, glowing cyan hover-sneakers.
- **Ignis**: Sleeveless flame-trimmed black streetwear basketball jersey over muscular arms with white wrist tape, baggy charcoal cargo joggers, bright red-and-gold retro high-top sneakers.
- **Chrono**: Designer dark-emerald puffer vest over a black turtleneck with glowing green tech-zippers, neon-mint visor, slim dark tactical cargos, sleek black-and-emerald street sneakers, holding his emerald chrono-blade.
- **Astrella**: Stylish oversized midnight-indigo knit cardigan with subtle gold star embroidery over a sleek dark dress, crescent-moon hairclip, sheer dark tights and platform star-buckled boots, holding her star-staff.
- **Kaelen Voss**: Razor-sharp modern tailored black luxury overcoat draped over a dark charcoal turtleneck and silver chain, tailored black slacks, glossy obsidian dress shoes, glowing violet cufflinks.

---

## 2. Beach Wear (`beach`) — *Summer Arcade Resort Classics*
- **Renji**: Open unbuttoned dark-charcoal Hawaiian/flame-print resort shirt over athletic torso, black board shorts with orange trim, sports sandals, dark sunglasses pushed up into his spiky hair, wielding a charred wooden bokken glowing with orange heat.
- **Sakura**: Stylish pink-and-crimson athletic halter-neck two-piece swimsuit with a breezy translucent pink-floral wrap pareo tied at her waist, barefoot/sandals, pink hibiscus & ribbon in her hair, wielding a sleek pink-glowing beach parasol/katana.
- **Kuro**: Sleek matte-black short-sleeve surfer rashguard with crimson clan stripe, black ninja face-gaiter still pulled up over his nose/mouth, black-and-crimson board shorts, barefoot/water shoes, wielding his crimson blade.
- **Volt**: Sporty white-and-cobalt two-piece cyber-swimsuit with glowing cyan trim, translucent cyan beach-visor shades, sleek cyan ankle-hover rings keeping her floating barefoot above the sand.
- **Ignis**: Bare muscular chest with fiery-red flame-patterned board shorts, gold dog-tags, white athletic wrist wraps, barefoot/flip-flops, big cocky summer grin.
- **Chrono**: Unbuttoned dark-emerald silk resort shirt with palm-circuit print, neon-green tinted beach shades/visor, dark-green swim trunks, sandals, wielding a glowing emerald energy blade.
- **Astrella**: Elegant midnight-indigo and gold-trimmed starry halter one-piece swimsuit with a flowing sheer lavender-starlight beach sarong floating behind her, golden crescent hairpiece, floating barefoot with her star-staff.
- **Kaelen Voss**: Impeccably tailored open black linen resort shirt over a lean chest, sleek black swim shorts with violet trim, dark luxury sunglasses, silver watch, completely unbothered aristocratic demeanor.

---

## 3. Cyber (`cyber`) — *Archon Overclocked Full-Chrome Exosuits*
- **Renji**: Full dark-titanium samurai cyber-exosuit with glowing molten-orange circuit ribs, armored mechanical gauntlets, half-visor cybernetic jaw guard, high-frequency plasma katana.
- **Sakura**: Sleek pearl-white and neon-pink cyber-ronin mech-armor plates over a dark bodysuit, glowing pink holographic ribbon-fins, high-tech energy-blade katana.
- **Kuro**: Full stealth-obsidian cyber-shinobi nanosuit with glowing crimson optical visor slits, sleek carbon-fiber armor blades on forearms, hard-light crimson energy ninjato.
- **Volt**: Heavy-grade Valkyrie Mk.II white-and-gold orbital combat exosuit with twin glowing cyan hard-light wing emitters on her back and full glowing cyan battle-visor.
- **Ignis**: Industrial heavy-duty crimson-and-gunmetal cybernetic brawler exo-frame with giant hydraulic molten-orange power-gauntlets and glowing furnace vents on his shoulders.
- **Chrono**: Full neon-emerald Archon Chronos-Prototype exo-armor with glowing holographic timeline rings built into his gauntlets, full sleek emerald helmet-visor, hard-light plasma blade.
- **Astrella**: Ethereal white-gold and violet cyber-celestial oracle suit with floating holographic golden halo rings behind her shoulders and a glowing hard-light plasma star-staff.
- **Kaelen Voss**: Regal obsidian-and-chrome Archon Sovereign exo-coat with pulsing violet-purple Phase-Weave core plates across his chest and cybernetic neural-conduit gauntlets.

---

## 4. Festival (`festival`) — *Neo-Kurokawa Summer Matsuri*
- **Renji**: Dark charcoal-and-molten-orange patterned traditional summer yukata with one sleeve slipped off a dark undersleeve, orange obi sash, wooden geta sandals, fox-mask clipped at his waist, holding his molten katana.
- **Sakura**: Gorgeous ornate pink-and-crimson cherry-blossom festival furisode yukata with gold obi bow, glowing pink hairpin ornaments, white tabi and zori sandals, holding her neon-pink katana.
- **Kuro**: Traditional matte-black festival happi coat with bold crimson Ash-Veil crest on the back, traditional white-and-crimson kitsune fox half-mask covering his lower face, crimson hachimaki headband, black shinobi tabi.
- **Volt**: Stylized modern cobalt-and-white neo-yukata jacket with electric-cyan wave patterns, glowing cyan cyber-fox ears/visor, floating gracefully in high-tech geta sandals.
- **Ignis**: Open crimson-and-gold festival happi coat tied with a thick braided gold rope sash over his bare muscular chest, dark festival shorts, white shin wraps and wooden geta sandals.
- **Chrono**: Sleek dark-emerald and black silk kimono haori with glowing green clockwork-and-crane patterns, neon-green visor, dark hakama pants, sandals, holding his emerald blade.
- **Astrella**: Magnificent starry midnight-indigo and gold celestial kimono robe with flowing ribbon sleeves, golden crescent-moon hairpin, glowing miniature paper-lantern stars orbiting her star-staff.
- **Kaelen Voss**: Aristocratic jet-black silk formal kimono and haori embroidered with subtle glowing violet lightning patterns, silver-threaded obi sash, dark formal geta sandals.

---

## 5. Ultimate (`ultimate`) — *Awakened / Prestige Final Forms*
- **Renji (*Cinder-Lord Awakened*)**: Tattered dark-obsidian samurai armor blazing with molten-gold cracks, flowing flame-edged cape, glowing amber eyes, katana wreathed in blinding white-gold and orange fire.
- **Sakura (*Imperial Blossom Empress*)**: Radiant crimson-and-white armored imperial ronin robe trimmed in gleaming gold, floating halo of glowing neon-pink cherry blossoms around her shoulders, crystalline pink energy katana.
- **Kuro (*Ash-Veil Phantom King*)**: Pitch-black spectral shadow armor with glowing crimson cracks, twin tattered shadow-flame scarves, blazing red eyes visible beneath a horned obsidian shinobi crown-mask, glowing blood-crimson blade.
- **Volt (*Valkyrie Prime*)**: Gleaming white, platinum, and electric-cyan angelic cyber-valkyrie armor with radiant hard-light cyan energy wings unfurled behind her back and blazing blue-white visor.
- **Ignis (*Solar-Core Titan*)**: Hair blazing like living golden-white fire, shredded gold-trimmed crimson martial-arts wraps over glowing magma-veined muscular arms, roaring solar-gold aura on his fists.
- **Chrono (*Sovereign of Time*)**: White-and-emerald regal futuristic trenchcoat lined with glowing gold-green clockwork sigils, translucent floating emerald halo-clock behind his head, blinding emerald plasma blade.
- **Astrella (*Supernova Goddess*)**: Transcendent white-gold and deep-cosmos starry goddess gown with a radiant floating golden crescent-and-sun crown, shimmering galaxy nebula flowing in her cloak, blazing golden-violet Astral Staff.
- **Kaelen Voss (*The Hollow God*)**: Immaculate obsidian-and-platinum sovereign coat dissolving at the hem into pure violet Phase-Weave energy, glowing pale-violet eyes, miniature rotating purple Loom conduit rings orbiting his shoulders permanently.
