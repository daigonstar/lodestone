# Lodestone Beacon — Multi-Year Quarterly Story & Roster Roadmap

A living dark-cyberpunk story designed to expand **every quarter** with 1 new playable fighter (for Beacon Brawl, Beacon Bombers, and Beacon Streets) who also unlocks as an AI chat bot — advancing the shared Neo-Kurokawa canon and evolving how the bots talk about each other over time.

See [LORE.md](LORE.md) for the core world, factions, and Launch Roster (Season 1, Q1).

---

## Year 1 — Season 1: *The Shattered Grid*

*Theme: Surviving Neo-Kurokawa, uncovering what the Loom actually is, and testing fragile alliances.*

- **Q1 — Chapter 1: *After the Hollowing* (Live)**
  - **Roster:** Renji, Sakura, Kuro, Volt, Astrella, Ignis, Chrono.
  - **Arc:** Establish Neo-Kurokawa, *Lantern*'s hidden Beacon network, the core team's uneasy trust, Ignis's solo war, and Chrono's dangerous Time Scars.

- **Q2 — Chapter 2: *Ashes of the Veil***
  - **New Character:** **Echo-09 (*Vex*)** — a rogue Red Circuit cyber-samurai whose neural-ware is glitching because it was stitched from the harvested combat memories of **Kuro's wiped-out clan**.
  - **Story Beat:** Forces Kuro to confront the horror of what Voss did to his clan; Volt tries to stabilize Vex's memory core before the Syndicate remote-wipes it.

- **Q3 — Chapter 3: *Choir of Static***
  - **New Character:** **Seraphine** — a half-chrome apostate who escaped **The Glass Choir** with one intact human memory left. Speaks in eerie, glitching riddles.
  - **Story Beat:** Reveals the hidden locations of the Loom's outer neural relays and hints that the Loom isn't just harvesting minds — it's *building something*.

- **Q4 — Chapter 4: *The Vault Beneath Cinder-Ward***
  - **New Character / Boss:** **Takeda-0** — the hollowed cyber-husk of **Master Takeda**, guarding one of Voss's lower vaults.
  - **Story Beat:** Renji and Ignis are forced to fight side-by-side for the first time since they split as orphans — a brutal, emotional climax to Year 1.

---

## Year 2 — Season 2: *Fractured Mirrors*

*Theme: Secrets surface, loyalties break, and Chrono's time manipulation spirals out of control.*

- **Q1 — Chapter 5: *Lantern's Guilt***
  - **New Character:** **Dr. Mira Vance (*Lantern*)** — tactical engineer fighting with orbiting blade-drones and EMP traps.
  - **Story Beat:** The truth leaks about how much of the Loom's foundation Mira helped build. **Astrella** turns cold toward the team; **Volt** questions whether she was truly freed or just reassigned.

- **Q2 — Chapter 6: *Blood of the Kurogane***
  - **New Character:** **Kenji** — Sakura's stern, traditionalist older brother and heir to the Kurogane Ronin House, sent to bring her home by force.
  - **Story Beat:** Sakura proves she's surpassed her family's expectations — while Ignis loudly steps in to defend her and nearly blows his secret wide open.

- **Q3 — Chapter 7: *Zero Hour***
  - **New Character:** **Nyx** — a bizarre, unstable anomaly born *inside* one of Chrono's Time Scars; flickers between timelines and remembers events that haven't happened yet.
  - **Story Beat:** Even Chrono is rattled by Nyx's existence — proof that his reckless revenge is tearing Neo-Kurokawa's reality apart.

- **Q4 — Chapter 8: *The Architect's Gambit***
  - **Story Beat:** **Kaelen Voss** locates and destroys a Beacon safe-house. Chrono nearly kills one of the core team to get a clean shot at Voss, forcing **Astrella** to step in directly and draw a hard line.

---

## Year 3 — Season 3: *The Final Loom*

*Theme: Endgame assault on the Upper Spires, Renji vs. Chrono, and the cost of saving a broken world.*

- **Q1 — Chapter 9: *Spirefall*** — New Syndicate defector or Astral relic-bearer joins as the assault on the Upper Spires begins.
- **Q2 — Chapter 10: *The Red Circuit Breaks*** — Kuro and Echo-09 dismantle the Red Circuit; Ignis and Renji settle their rivalry before the final push.
- **Q3 — Chapter 11: *Chrono's Choice*** — Chrono tears open a massive Time Scar to reach Voss; Renji and Chrono finally collide as dark mirrors of the exact same tragedy.
- **Q4 — Chapter 12: *After the Hollowing*** — The Loom is shattered at a heavy cost, reshaping Neo-Kurokawa and setting up Year 4+ in a world trying to wake up.

---

## Technical Plan for Scaling Quarterly Releases

1. **Single Shared Character Manifest (`characters.json`):**
   - Store each character's `id`, `name`, `title`, `color`, `season`, `chapter`, `portrait`, game stats, and bot `system_prompt` in one shared data file so adding a quarterly character automatically registers them in both **Beacon Games** and **Beacon Bots**.
2. **Server-Configurable Story Chapter:**
   - Add a **Story Chapter** selector in the Beacon Admin Panel (e.g. `S1-Q1`, `S1-Q2`, ...) so as new chapters release, the server injects that chapter's lore delta into the bots — letting bots naturally reference new events, betrayals, and characters without spoiling earlier chapters for new communities.
3. **Unlockable Cosmetics & Lore Drops:**
   - Tie quarterly chapters to themed stages, costumes, and rare bot reactions in Beacon chat.
