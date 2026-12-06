// BeaconGameLobby — shared lobby roster, Player/Spectator roles, and Ready gating across Beacon games.
// Pure logic with no DOM or network code, tested via `node --test beacon/app/ui/games/lobby.test.js`.
(function (root) {
  class Lobby {
    constructor(host) {
      this.host = host || "";
      this.members = new Map(); // user -> { role: "player" | "spectator", ready: boolean, meta: object }
      if (this.host) {
        this.members.set(this.host, { role: "player", ready: true, meta: {} });
      }
    }

    setHost(host) {
      this.host = host || "";
      if (this.host && !this.members.has(this.host)) {
        this.members.set(this.host, { role: "player", ready: true, meta: {} });
      }
    }

    join(user, opts = {}) {
      if (!user) return;
      const cur = this.members.get(user);
      const role = opts.role === "spectator" ? "spectator" : (opts.role === "player" ? "player" : (cur?.role || "player"));
      const { role: _r, ready: _rd, ...rest } = opts;
      const meta = { ...(cur?.meta || {}), ...rest };
      const ready = role === "spectator" ? false : (user === this.host ? true : (typeof opts.ready === "boolean" ? opts.ready : !!cur?.ready));
      this.members.set(user, { role, ready, meta });
    }

    leave(user) {
      if (!user) return false;
      return this.members.delete(user);
    }

    setRole(user, role) {
      if (!user) return;
      const next = role === "spectator" ? "spectator" : "player";
      const cur = this.members.get(user) || { role: next, ready: false, meta: {} };
      const changed = cur.role !== next;
      cur.role = next;
      if (next === "spectator") cur.ready = false;
      else if (user === this.host) cur.ready = true;
      else if (changed) cur.ready = false;
      this.members.set(user, cur);
    }

    setReady(user, ready) {
      if (!user) return;
      const cur = this.members.get(user);
      if (!cur || cur.role === "spectator") return;
      cur.ready = user === this.host ? true : !!ready;
    }

    clearReady() {
      for (const [u, m] of this.members) {
        m.ready = u === this.host && m.role === "player";
      }
    }

    roleOf(user) {
      return this.members.get(user)?.role || "player";
    }

    isSpectator(user) {
      return this.members.get(user)?.role === "spectator";
    }

    isReady(user) {
      const m = this.members.get(user);
      if (!m || m.role === "spectator") return false;
      return user === this.host || !!m.ready;
    }

    metaOf(user) {
      return this.members.get(user)?.meta || {};
    }

    players() {
      const out = [];
      for (const [u, m] of this.members) {
        if (m.role !== "spectator") out.push(u);
      }
      return out;
    }

    spectators() {
      const out = [];
      for (const [u, m] of this.members) {
        if (m.role === "spectator") out.push(u);
      }
      return out;
    }

    allUsers() {
      return [...this.members.keys()];
    }

    readySummary() {
      const pls = this.players();
      const ready = pls.filter((u) => this.isReady(u)).length;
      return { ready, total: pls.length };
    }

    canStart(opts = {}) {
      const minPlayers = opts.minPlayers ?? 1;
      const pls = this.players();
      if (pls.length < minPlayers) return false;
      return pls.every((u) => this.isReady(u));
    }

    prune(present) {
      let changed = false;
      for (const u of [...this.members.keys()]) {
        if (u !== this.host && !present.has(u)) {
          this.members.delete(u);
          changed = true;
        }
      }
      return changed;
    }

    snapshot() {
      const list = [];
      for (const [user, m] of this.members) {
        list.push({ user, role: m.role, ready: m.ready, meta: { ...m.meta } });
      }
      return { host: this.host, members: list };
    }

    applySync(snap) {
      if (!snap || !Array.isArray(snap.members)) return;
      if (snap.host) this.host = snap.host;
      const next = new Map();
      for (const item of snap.members) {
        if (!item?.user) continue;
        const role = item.role === "spectator" ? "spectator" : "player";
        const ready = role === "spectator" ? false : (item.user === this.host ? true : !!item.ready);
        next.set(item.user, { role, ready, meta: { ...(item.meta || {}) } });
      }
      this.members = next;
    }
  }

  const api = { Lobby };
  root.BeaconGameLobby = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
