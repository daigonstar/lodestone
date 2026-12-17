// BeaconHub: the shared Beacon Games lobby for a call. Everyone who is in the call joins the host's lobby
// on the Beacon Games main page; when the host picks a game, everyone in the lobby goes in together and
// comes back here afterwards. This file holds the pure roster logic (tested with
// `node --test beacon/app/ui/games/hub.test.js`) and the lobby screen. The wiring to the call is in chat/app.js.
(function (root) {
  const GAMES = [
    { kind: "bomber", logo: "bombers", icon: "💣", title: "Beacon Bombers", blurb: "Bomberman-style deathmatch, up to 8 players" },
    { kind: "brawl", logo: "brawl", icon: "⚔️", title: "Beacon Brawl", blurb: "Platform fighter across 5 gimmick stages" },
    { kind: "fighter", logo: "fighter", icon: "🔥", title: "Beacon Fighter", blurb: "1v1 arcade fighting game" },
    { kind: "streets", logo: "streets", icon: "🥊", title: "Beacon Streets", blurb: "Co-op beat 'em up" },
    { kind: "cards", logo: "cards", icon: "🃏", title: "Beacon Cards", blurb: "Texas Hold'em and Blackjack with the call" },
  ];

  class Model {
    constructor(host) {
      this.host = host || "";
      this.members = new Set(); // everyone who joined the lobby, wherever they are right now
      this.game = null; // { kind, host, nonce } while the host has a game running
      this.rev = 0;
      this.missing = new Map();
      if (this.host) this.members.add(this.host);
    }

    join(user) {
      if (!user || this.members.has(user)) return false;
      this.members.add(user);
      this.rev++;
      return true;
    }

    leave(user) {
      if (!user || user === this.host) return false;
      const had = this.members.delete(user);
      if (had) this.rev++;
      return had;
    }

    // Drop anyone who is no longer in the call (the host always stays). The call's own list of people can
    // trail a join message by a moment, so someone is only dropped once they have been missing for `graceMs`.
    prune(present, now = Date.now(), graceMs = 0) {
      let changed = false;
      for (const u of [...this.members]) {
        if (u === this.host || present.has(u)) { this.missing.delete(u); continue; }
        const since = this.missing.get(u) ?? now;
        this.missing.set(u, since);
        if (now - since >= graceMs) { this.members.delete(u); this.missing.delete(u); changed = true; }
      }
      if (changed) this.rev++;
      return changed;
    }

    startGame(kind, host) {
      this.game = { kind, host: host || this.host, nonce: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` };
      this.rev++;
      return this.game;
    }

    endGame() {
      if (!this.game) return false;
      this.game = null;
      this.rev++;
      return true;
    }

    // Same answer on every client: the alphabetically first member still around takes over.
    successor(present) {
      return [...this.members].filter((u) => u !== this.host && present.has(u)).sort()[0] || "";
    }

    setHost(host) {
      this.members.delete(this.host);
      this.host = host;
      this.members.add(host);
      this.rev++;
    }

    users() {
      const rest = [...this.members].filter((u) => u !== this.host).sort();
      return this.host ? [this.host, ...rest] : rest;
    }

    snapshot() {
      return { host: this.host, members: [...this.members], game: this.game ? { ...this.game } : null };
    }

    applySync(s) {
      if (!s || !Array.isArray(s.members)) return;
      if (s.host) this.host = s.host;
      this.members = new Set(s.members.filter((u) => typeof u === "string" && u));
      if (this.host) this.members.add(this.host);
      const g = s.game;
      this.game = g && GAMES.some((x) => x.kind === g.kind) && g.nonce ? { kind: g.kind, host: String(g.host || this.host), nonce: String(g.nonce) } : null;
    }
  }

  // The lobby screen. ctx: { me, host, isHost, profileOf, esc }; model: Model; h: handlers
  // { start(kind), shop(), leave(), close(), inGame: { kind, host } | null, enter() }
  function render(box, model, ctx, h) {
    const esc = ctx.esc || ((s) => String(s));
    const nameOf = (u) => esc(ctx.profileOf?.(u)?.name || u);
    const users = model.users();
    const running = model.game;
    const roster = users.map((u) => {
      const tags = [];
      if (u === model.host) tags.push('<span class="hub-tag host">Host</span>');
      if (u === ctx.me) tags.push('<span class="hub-tag you">You</span>');
      return `<li class="hub-member${u === ctx.me ? " me" : ""}"><span class="hub-dot"></span><b>${nameOf(u)}</b>${tags.join("")}</li>`;
    }).join("");
    const games = GAMES.map((g) => {
      const live = running && running.kind === g.kind;
      const act = ctx.isHost
        ? `<button type="button" class="primary" data-hub-start="${g.kind}">${live ? "Resume" : "Start"} for everyone</button>`
        : (live ? `<button type="button" class="primary" data-hub-start="${g.kind}">Join now</button>` : `<span class="muted">Host picks</span>`);
      return `<div class="hub-game${live ? " running" : ""}"><img class="hub-logo" src="/logos/${g.logo}.png" alt="${g.title}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'hub-ic',textContent:'${g.icon}'}))"><span class="hub-body"><b>${g.title}</b><small>${g.blurb}</small></span>${act}</div>`;
    }).join("");
    const waiting = users.length - 1;
    const status = running
      ? `${esc(GAMES.find((g) => g.kind === running.kind)?.title || "A game")} is running`
      : (ctx.isHost
        ? (waiting > 0 ? `${waiting} ${waiting === 1 ? "player is" : "players are"} here with you. Pick a game and everyone goes in together.` : "Waiting for people to join. Anyone who joins this call lands here automatically.")
        : `Waiting for ${nameOf(model.host)} to pick a game. You will go in together.`);
    box.innerHTML = `<div class="hub">
      <div class="hub-head"><div><img class="hub-title-logo" src="/logos/lobby.png" alt="Beacon Games"><h3>Lobby</h3><p class="muted">${status}</p></div>
        <div class="hub-actions"><button type="button" class="ghost" data-hub-shop>✦ Shop</button>${ctx.isHost ? '<button type="button" class="ghost" data-hub-close>Close lobby</button>' : '<button type="button" class="ghost" data-hub-leave>Leave lobby</button>'}</div></div>
      <div class="hub-cols"><div class="hub-roster"><h4>In the lobby (${users.length})</h4><ul>${roster}</ul></div><div class="hub-games">${games}</div></div></div>`;
    box.querySelectorAll("[data-hub-start]").forEach((b) => { b.onclick = () => h.start(b.dataset.hubStart); });
    const q = (s, fn) => { const el = box.querySelector(s); if (el) el.onclick = fn; };
    q("[data-hub-shop]", () => h.shop());
    q("[data-hub-leave]", () => h.leave());
    q("[data-hub-close]", () => h.close());
  }

  const api = { Model, GAMES, render };
  root.BeaconHub = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
