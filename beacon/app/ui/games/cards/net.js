// Beacon Cards over a call. The host of the call app runs the table (table.js) and publishes what
// everyone may see; the others send what they want to do. Poker hole cards are encrypted to the person
// holding them, so the rest of the call only gets face-down cards. Confirmed spectators receive all
// hole cards encrypted to their own keys. (The host's own Beacon runs the deck, so the host is trusted
// not to peek.) Currency is either play chips or shared Beacons (capped at 100 buy-in).
(function () {
  const T = window.BeaconCardTable;
  const HEARTBEAT = 2000;
  const RESEND = 3000;

  // ---------------------------------------------------------------- private cards

  const subtle = () => window.crypto.subtle;
  const CURVE = { name: "ECDH", namedCurve: "P-256" };

  async function keyPair() {
    const pair = await subtle().generateKey(CURVE, false, ["deriveKey"]);
    return { pair, pub: Array.from(new Uint8Array(await subtle().exportKey("raw", pair.publicKey))) };
  }

  async function sharedKey(mine, theirPub) {
    const their = await subtle().importKey("raw", new Uint8Array(theirPub), CURVE, false, []);
    return subtle().deriveKey({ name: "ECDH", public: their }, mine.pair.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }

  async function seal(key, value) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const data = await subtle().encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
    return { iv: Array.from(iv), data: Array.from(new Uint8Array(data)) };
  }

  async function open(key, box) {
    const plain = await subtle().decrypt({ name: "AES-GCM", iv: new Uint8Array(box.iv) }, key, new Uint8Array(box.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // ---------------------------------------------------------------- one table in one call

  // hooks: save(), balance(currency), setBalance(currency, v), persist(), note(text), view(view, secrets)
  class Session {
    constructor(hooks) {
      this.hooks = hooks;
      this.ctx = null;
      this.host = "";
      this.table = null;     // host only
      this.view = null;      // the last table anyone published
      this.secrets = {};
      this.lobby = window.BeaconGameLobby ? new window.BeaconGameLobby.Lobby("") : null;
      this.lobbyConfig = null; // host's pre-table settings: { mode, currency, size, rival }
      this.keys = keyPair();
      this.peers = new Map(); // host: user -> their public key
      this.departed = new Set();
      this.wantSeat = false;
      this.spectating = false;
      this.watchingTable = false;
      this.confirmed = false;
      this.sit = 0;
      this.seatInfo = null;
      this.currency = "chips";
      this.held = 0;          // poker stack that is mine, at the table or on its way there
      this.liveRound = 0;     // the Blackjack round my balance is following
      this.closedRound = 0;
      this.atRisk = 0;
      this.sentV = -1;
      this.sentAt = 0;
      this.heardAt = 0;
      // Request numbers: each request carries a bigger number than the last, so the host can ignore
      // a repeat (a double click, or a message delivered twice) instead of applying it again.
      this.rid = 0;
      this.rids = new Map();
      this.lastBeat = 0;
      this.lastAsk = 0;
      this.outbox = Promise.resolve();
      this.inbox = Promise.resolve();
      this.timer = setInterval(() => this.tick(), 100);
    }

    get me() { return this.ctx?.me || ""; }
    get isHost() { return !!this.ctx?.isHost; }

    myName() { return this.ctx?.profileOf?.(this.me)?.name || this.me; }

    // Called on every mount: also how we hear that the host changed (the old one left).
    attach(ctx) {
      const newHost = this.host !== ctx.host;
      this.ctx = ctx;
      this.host = ctx.host;
      if (this.lobby) {
        this.lobby.setHost(ctx.host);
        this.lobby.join(this.me, { role: this.spectating ? "spectator" : "player", name: this.myName() });
      }
      if (ctx.isHost) {
        if (!this.table && this.view) this.takeOver();
        this.publish();
      } else {
        this.table = null;
        if (newHost || !this.view) this.hello();
      }
      this.hooks.view(this.view, this.secrets);
    }

    takeOver() {
      this.table = T.Table.restore(this.view);
      for (const u of this.departed) {
        this.table.leave(u);
        this.lobby?.leave(u);
      }
      this.departed.clear();
      this.hooks.note("The host left. You're running the table now; a hand in progress was called off and its bets returned.");
    }

    send(action, extra) {
      if (!this.ctx) return Promise.resolve();
      return this.ctx.sendApp({ app: "cards", action, ...extra });
    }

    async hello() {
      const k = await this.keys;
      this.send("hello", { user: this.me, key: k.pub, role: this.spectating ? "spectator" : "player", name: this.myName() });
    }

    async sendRole() {
      const k = await this.keys;
      this.send("role", { user: this.me, key: k.pub, role: this.spectating ? "spectator" : "player", name: this.myName() });
    }

    async sendJoin() {
      const k = await this.keys;
      if (!this.wantSeat || this.isHost) return;
      this.lastAsk = Date.now();
      this.send("join", { user: this.me, key: k.pub, ...this.seatInfo });
    }

    setConfig(cfg) {
      if (!this.isHost) return;
      this.lobbyConfig = cfg ? { ...cfg } : null;
      this.publish();
    }

    // Choose Player or Spectator in the lobby (or switch to Spectator from a table).
    setRole(role) {
      const spec = role === "spectator";
      if (spec && this.wantSeat) this.standUp();
      this.spectating = spec;
      if (!spec) this.watchingTable = false;
      this.lobby?.setRole(this.me, spec ? "spectator" : "player");
      if (this.isHost) this.publish();
      else {
        this.sendRole();
        this.hooks.view(this.view, this.secrets);
      }
    }

    // Start watching an active table as a spectator (sees all cards).
    spectateTable() {
      if (this.wantSeat) this.standUp();
      this.spectating = true;
      this.watchingTable = true;
      this.lobby?.setRole(this.me, "spectator");
      if (this.isHost) this.publish();
      else {
        this.sendRole();
        this.hooks.view(this.view, this.secrets);
      }
    }

    stopWatching() {
      this.watchingTable = false;
      this.hooks.view(this.view, this.secrets);
    }

    // Sit down (or buy back in). `chips` leaves the balance at a poker table.
    takeSeat(info, table) {
      if (this.isHost && !this.table) this.table = new T.Table(table);
      const mode = this.table?.mode || this.view?.mode;
      const currency = this.table?.currency || this.view?.currency || table?.currency || "chips";
      if (!mode) return false;
      const maxBuyIn = currency === "beacons" ? T.BEACONS_MAX_BUY_IN : T.CHIPS_MAX_BUY_IN;
      // Return any previous held stack to its original currency before re-buying.
      if (this.held > 0) {
        this.hooks.setBalance(this.currency, this.hooks.balance(this.currency) + this.held);
      }
      this.currency = currency;
      this.sit = Math.max(Date.now(), this.sit + 1);
      this.confirmed = false;
      this.spectating = false;
      this.watchingTable = false;
      this.lobby?.setRole(this.me, "player");
      this.liveRound = this.closedRound = this.atRisk = this.held = 0;
      const bal = Math.floor(this.hooks.balance(currency));
      let chips = bal;
      if (mode === "poker") {
        chips = Math.min(info.buyIn || maxBuyIn, maxBuyIn, bal);
        if (chips < (currency === "beacons" ? 2 : 10)) return false;
        this.hooks.setBalance(currency, bal - chips);
        this.held = chips;
      }
      this.wantSeat = true;
      this.seatInfo = { name: info.name, char: info.char, chips, sit: this.sit };
      this.hooks.persist();
      if (this.isHost) {
        this.table.join(this.me, this.seatInfo);
        this.table.tick(Date.now());
        this.publish();
      } else this.sendJoin();
      return true;
    }

    // Get up: poker chips/beacons come back to the balance. Bets already in play stay on the table.
    standUp() {
      if (!this.wantSeat) return;
      this.cashOut();
      if (this.isHost && this.table) {
        this.table.leave(this.me);
        this.closeIfEmpty();
        this.publish();
      } else this.send("stand", { user: this.me });
    }

    // Chips/Beacons on the table come home. A Blackjack bet still riding comes back too (the table was closed
    // under it), unless I chose to walk away: see forfeit().
    cashOut() {
      const ret = this.held + this.atRisk;
      if (ret > 0) this.hooks.setBalance(this.currency, this.hooks.balance(this.currency) + ret);
      this.held = this.atRisk = 0;
      this.wantSeat = this.confirmed = false;
      this.hooks.persist();
    }

    forfeit() {
      this.atRisk = 0;
      this.hooks.persist();
    }

    // The other people with a seat (or waiting for one), falling back to other lobby members.
    seated() {
      const table = [...(this.view?.seats || []), ...(this.view?.waiting || [])];
      const active = table.filter((s) => s.user && !s.gone && s.user !== this.me).map((s) => s.user);
      if (active.length) return active;
      if (!this.lobby) return [];
      const pls = this.lobby.players().filter((u) => u !== this.me);
      return pls.length ? pls : this.lobby.spectators().filter((u) => u !== this.me);
    }

    closeIfEmpty() {
      if (this.table && !this.table.humans().length && !this.table.waiting.length) {
        this.table = null;
        this.view = null;
        this.secrets = {};
      }
    }

    // True while a request is on its way and the table hasn't answered.
    pending() { return this.view?.v === this.sentV && Date.now() - this.sentAt < RESEND; }

    request(msg) {
      if (this.isHost) {
        if (!this.table?.request(this.me, msg, Date.now())) return false;
        this.table.tick(Date.now());
        this.publish();
      } else {
        this.sentV = this.view?.v;
        this.sentAt = Date.now();
        this.rid = Math.max(Date.now() * 1000, this.rid + 1);
        window.BeaconNetLog?.add?.("cards", `REQ ${msg.type}${msg.move ? ":" + msg.move : ""} rid=${this.rid} table_v=${this.sentV}`);
        this.send("req", { user: this.me, msg, rid: this.rid });
      }
      return true;
    }

    tick() {
      if (!this.ctx) return;
      const now = Date.now();
      if (this.isHost) {
        const changed = this.table?.tick(now);
        if (changed || now - this.lastBeat > HEARTBEAT) this.publish();
      } else {
        if (this.wantSeat && !this.confirmed && now - this.lastAsk > RESEND) this.sendJoin();
        // Something we asked for never changed the table: say so, rather than leave a dead button.
        if (this.sentAt && now - this.sentAt > RESEND) {
          // Only complain if nothing at all came back from the host since we asked.
          if (this.view?.v === this.sentV && this.heardAt < this.sentAt) {
            window.BeaconNetLog?.add?.("cards", `NO-ANSWER rid=${this.rid} after ${now - this.sentAt} ms (nothing from the host)`);
            this.hooks.note("No answer from the host. Try again.");
          } else if (this.view?.v === this.sentV) {
            window.BeaconNetLog?.add?.("cards", `UNCHANGED rid=${this.rid}: host answered but the table did not change (request refused)`);
          }
          this.sentAt = 0;
        }
      }
    }

    // Host: show the table here, and send it to the call.
    publish() {
      if (!this.isHost) return;
      this.lastBeat = Date.now();
      const view = this.table ? this.table.view() : null;
      const mySecrets = !this.table ? {}
        : this.wantSeat ? this.table.secrets(this.me)
        : this.spectating ? this.table.spectatorSecrets(this.me)
        : {};
      const theirs = [];
      if (this.table) {
        const sent = new Set([this.me]);
        for (const s of this.table.humans()) {
          if (!sent.has(s.user) && this.peers.has(s.user)) {
            sent.add(s.user);
            theirs.push([s.user, this.table.secrets(s.user)]);
          }
        }
        for (const u of (this.lobby?.spectators() || [])) {
          if (!sent.has(u) && this.peers.has(u)) {
            sent.add(u);
            theirs.push([u, this.table.spectatorSecrets(u)]);
          }
        }
      }
      const host = this.me;
      const lobby = this.lobby ? this.lobby.snapshot() : null;
      const config = this.lobbyConfig ? { ...this.lobbyConfig } : null;
      this.outbox = this.outbox.then(async () => {
        const k = await this.keys;
        const boxes = {};
        for (const [user, cards] of theirs) boxes[user] = await seal(await sharedKey(k, this.peers.get(user)), cards);
        if (this.isHost) await this.send("state", { host, key: k.pub, view, secrets: boxes, lobby, config });
      }).catch((e) => console.warn("cards: could not publish the table", e));
      this.apply(view, mySecrets);
    }

    // Take in a published table, and keep my own balance in step with it.
    apply(view, secrets) {
      if (this.sentAt && view?.v !== this.sentV) {
        window.BeaconNetLog?.add?.("cards", `ANSWER rid=${this.rid} in ${Date.now() - this.sentAt} ms (table_v ${this.sentV} -> ${view?.v})`);
        this.sentAt = 0;
      }
      this.view = view;
      this.secrets = secrets;
      if (this.wantSeat) {
        const mine = view?.seats.find((s) => s.user === this.me && s.sit === this.sit && !s.gone);
        const queued = view?.waiting.find((w) => w.user === this.me && w.sit === this.sit);
        if (mine || queued) {
          this.confirmed = true;
          if (view.mode === "poker") this.held = (mine ? mine.stack : 0) + (queued ? queued.chips : 0);
          else if (mine) this.followBlackjack(view, mine);
        } else if (this.confirmed) {
          this.cashOut();
          this.hooks.note(view ? "You're no longer at the table." : "The table closed.");
        }
      }
      if (!view) this.watchingTable = false;
      this.hooks.persist();
      this.hooks.view(view, secrets);
    }

    followBlackjack(view, mine) {
      if (mine.hands.length && view.round !== this.closedRound) {
        this.hooks.setBalance(this.currency, mine.chips);
        this.liveRound = view.round;
        const open = view.phase === "player" || view.phase === "dealer";
        this.atRisk = open ? mine.hands.reduce((n, h) => n + h.bet, 0) : 0;
        if (view.phase === "done") this.closedRound = view.round;
      } else if (this.liveRound && view.aborted === this.liveRound && this.closedRound !== this.liveRound) {
        this.hooks.setBalance(this.currency, mine.chips);
        this.closedRound = this.liveRound;
        this.atRisk = 0;
      }
    }

    handle(d, ctx) {
      this.ctx = ctx;
      this.host = ctx.host;
      if (ctx.isHost) {
        if (!this.table && this.view) this.takeOver();
        if (!d.user || d.user === this.me) return;
        if (d.key) this.peers.set(d.user, d.key);
        if (d.action === "hello") {
          this.lobby?.join(d.user, { role: d.role || "player", name: d.name || d.user });
        } else if (d.action === "role") {
          this.lobby?.join(d.user, { role: d.role || "player", name: d.name || d.user });
          if (d.role === "spectator" && this.table) {
            this.table.leave(d.user);
            this.closeIfEmpty();
          }
        } else if (d.action === "join") {
          this.lobby?.join(d.user, { role: "player", name: d.name || d.user });
          this.table?.join(d.user, d);
        } else if (d.action === "req" && d.msg) {
          // Publish even when the request was refused (stale click, not their turn), so the sender
          // gets a fresh table back instead of silence.
          const rid = Number(d.rid) || 0;
          const last = this.rids.get(d.user) || 0;
          if (rid && rid <= last) {
            window.BeaconNetLog?.add?.("cards", `HOST ignored repeat rid=${rid}`);
          } else {
            if (rid) this.rids.set(d.user, rid);
            const ok = this.table?.request(d.user, d.msg, Date.now());
            window.BeaconNetLog?.add?.("cards", `HOST request ${d.msg.type}${d.msg.move ? ":" + d.msg.move : ""} rid=${rid} ${ok ? "applied" : "refused (not their turn, or out of date)"}`);
          }
        } else if (d.action === "stand") {
          this.table?.leave(d.user);
          this.closeIfEmpty();
        } else if (d.action === "leave") {
          this.lobby?.leave(d.user);
          this.table?.leave(d.user);
          this.closeIfEmpty();
        } else return;
        this.publish();
        return;
      }
      if (d.action !== "state" || d.host !== ctx.host) return;
      this.heardAt = Date.now();
      this.departed.clear(); // only needed if we take over before the next table arrives
      if (d.lobby && this.lobby) this.lobby.applySync(d.lobby);
      if (d.config !== undefined) this.lobbyConfig = d.config;
      this.inbox = this.inbox.then(async () => {
        let secrets = {};
        const box = d.secrets?.[this.me];
        if (box) secrets = await open(await sharedKey(await this.keys, d.key), box);
        if (this.isHost || d.host !== this.host) return;
        const seated = d.view?.mode === "poker" && d.view.seats.some((s) => s.user === this.me && !s.gone);
        const needSpec = this.spectating && !!d.view;
        if ((seated || needSpec) && !box && Date.now() - this.lastAsk > 1000) {
          this.lastAsk = Date.now();
          this.hello();
        }
        this.apply(d.view, secrets);
      }).catch((e) => console.warn("cards: could not read the table", e));
    }

    removeUser(u) {
      if (!u || u === this.me) return;
      if (this.isHost) {
        this.lobby?.leave(u);
        if (this.table) {
          this.table.leave(u);
          this.closeIfEmpty();
        }
        this.publish();
      } else this.departed.add(u);
    }

    // Host: anyone who dropped out of the call leaves the lobby and table.
    prune(present) {
      if (!this.isHost) return;
      const lobbyGone = this.lobby ? this.lobby.allUsers().filter((u) => u !== this.me && !present.has(u)) : [];
      const tableGone = this.table ? [...this.table.humans(), ...this.table.waiting].map((s) => s.user).filter((u) => u !== this.me && !present.has(u)) : [];
      const gone = new Set([...lobbyGone, ...tableGone]);
      for (const u of gone) this.removeUser(u);
    }

    // Leaving the app or the call. app.js has already told the others.
    close() {
      if (this.wantSeat) this.cashOut();
      clearInterval(this.timer);
      this.ctx = null;
      this.table = null;
    }
  }

  window.BeaconCardNet = { Session };
})();
