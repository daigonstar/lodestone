# Lodestone Beacon: Five-Season Story and Roster Roadmap

**Contains spoilers.** Characters and canon are in [LORE.md](LORE.md). Each season adds new
playable fighters, who also unlock as chat bots. The bots only know the chapter the server is
set to (see the technical plan below), so this file's secrets never reach them early.

## The secret at the centre (Seasons 1 to 5)

**Chrono and Kaelen Voss are the same person.** Voss is the older Chrono, looped back to the
Hollowing to start the cycle. Young Chrono hunts Voss for erasing his family, not knowing it was
himself. The past cannot be changed, only repeated, so killing Voss ends nothing. Only killing the
Chrono who will become him ends the loop. The Season 1 Time Scars that replay the Hollowing are
the loop's scars.

Clues already in Season 1: Voss calls Chrono "my favorite little thief of time" (ep 5, ep 12),
and the Time Scars replay the Hollowing on a loop.

---

## Season 1: *The Shattered Grid* (Live, 12 episodes)

Renji, Sakura, Kuro, Volt, Astrella, Ignis and Chrono, plus Echo-09 (Vex), Seraphine and Takeda-0.
The Loom's outer ring breaks, Voss escapes, Takeda dies, and Mira's guilt is out.

## Season 2: *Fractured Mirrors* (Voss is pursued and killed)

*Theme: hunting Voss while the team's secrets surface.*

- **Ch 1, Lantern's Guilt.** Mira becomes playable (orbiting blade-drones, EMP traps). Astrella
  turns cold toward her, and Volt questions whether she was freed or reassigned.
- **Ch 2, Blood of the Kurogane.** Kenji, Sakura's stern older brother and heir to the house, arrives
  to take her home. Ignis steps in and nearly gives away his secret.
- **Ch 3, Zero Hour.** Nyx, a flickering anomaly born inside one of Chrono's Time Scars, remembers
  events that have not happened yet. Even Chrono is rattled.
- **Ch 4, The Architect's Gambit.** Voss destroys a Beacon safe-house. Chrono nearly kills one of
  the team for a clean shot, and Astrella draws a hard line.
- **Ch 5 to 8:** the chase. **Voss dies.** Everyone, Astrella included, believes it is over.
- *Seed:* Dr. Apex works for "a second patron" he never names.

## Season 3: *The Third Patron* (Beacon cleans up the remnants)

*Theme: the war's leftovers hide something worse.*

- The Beacon dismantles what remains of the Red Circuit, the Glass Choir and Syndicate contractors.
- They find **Dr. Apex**, a geneticist whose labs predate the Hollowing. Chrono, alone with him,
  accepts a serum that amplifies his powers.
- The serum shows Chrono horrific visions of the future: **an eldritch threat** from beyond
  reality. It also makes him unreadable to Astrella, who can no longer track him.
- Late in the season: Apex's orders came from Voss. **Voss planned this**, and the reveal that
  Chrono is Voss comes as the season ends.

## Season 4: *The Weight of Ash* (Chrono spirals)

*Theme: rebuilding against a man becoming his enemy.*

- Renji and the Beacon try to rebuild Cinder-Ward. Chrono keeps getting in the way.
- Chrono takes up Voss's notes, his Loom plans and his coat. He becomes Voss, literally.
- Astrella cannot hunt him unseen, and will not strike first: there must always be an Astral Mage,
  and she cannot risk dying. Her restraint costs the team.
- Ignis and Sakura get a real moment. It has to matter in Season 5.

## Season 5: *The Last Loop* (Chrono becomes Voss)

*Theme: ending the cycle, and what it costs.*

- Chrono, now fully Voss, rebuilds the Loom to rewind to the day of the Hollowing and begin a new
  cycle before the eldritch threat arrives.
- **Chrono kills Ignis.** Renji leaves in a rage, then comes back.
- **Renji kills Chrono**, one on one. The loop ends.
- The season ends as the eldritch horror arrives anyway.

---

## Technical Plan for Scaling Quarterly Releases

1. **Single Shared Character Manifest (`characters.json`):**
   - Store each character's `id`, `name`, `title`, `color`, `season`, `chapter`, `portrait`, game stats, and bot `system_prompt` in one shared data file so adding a quarterly character automatically registers them in both **Beacon Games** and **Beacon Bots**.
2. **Server-Configurable Story Chapter:**
   - Add a **Story Chapter** selector in the Beacon Admin Panel (e.g. `S1-Q1`, `S1-Q2`, ...) so as new chapters release, the server injects that chapter's lore delta into the bots — letting bots naturally reference new events, betrayals, and characters without spoiling earlier chapters for new communities.
3. **Unlockable Cosmetics & Lore Drops:**
   - Tie quarterly chapters to themed stages, costumes, and rare bot reactions in Beacon chat.
