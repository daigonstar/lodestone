// Lodestone Beacon interface. Talks only to its own plug-in on 127.0.0.1, with the per-launch secret from
// the address (#t=...). Everything shown from communities and other people is escaped or set as text.
"use strict";

const _hashToken = new URLSearchParams(location.hash.slice(1)).get("t");
if (_hashToken) sessionStorage.setItem("beacon_token", _hashToken);
const TOKEN = _hashToken || sessionStorage.getItem("beacon_token") || "";
history.replaceState(null, "", location.pathname); // don't leave the secret in the address bar

const $ = (s) => document.querySelector(s);
// Persistent UI storage backed by Beacon's prefs.json on disk (localStorage is lost whenever
// Beacon's local HTTP port changes across restarts or updates).
const uiStore = (() => {
  const data = Object.create(null);
  let pending = null, timer = null;
  const flush = () => {
    timer = null;
    if (!pending) return;
    const patch = pending;
    pending = null;
    api("/api/prefs/ui", patch).catch(() => {});
  };
  const queue = (k, v) => {
    (pending ||= {})[k] = v;
    if (!timer) timer = setTimeout(flush, 150);
  };
  return {
    get(k) {
      if (Object.prototype.hasOwnProperty.call(data, k)) return data[k];
      try { return localStorage.getItem(k); } catch { return null; }
    },
    set(k, v) {
      const s = String(v);
      data[k] = s;
      try { localStorage.setItem(k, s); } catch {}
      queue(k, s);
    },
    del(k) {
      delete data[k];
      try { localStorage.removeItem(k); } catch {}
      queue(k, null);
    },
    hydrate(obj, migrateKeys = []) {
      const toMigrate = {};
      let hasMigrate = false;
      if (obj && typeof obj === "object") {
        for (const [k, v] of Object.entries(obj)) {
          if (typeof v === "string") {
            data[k] = v;
            try { localStorage.setItem(k, v); } catch {}
          }
        }
      }
      for (const k of migrateKeys) {
        if (!Object.prototype.hasOwnProperty.call(data, k)) {
          try {
            const v = localStorage.getItem(k);
            if (v !== null) { data[k] = v; toMigrate[k] = v; hasMigrate = true; }
          } catch {}
        }
      }
      if (hasMigrate) api("/api/prefs/ui", toMigrate).catch(() => {});
    },
  };
})();
// An icon from the sprite in index.html (angular line icons; the cyan spark comes from --spark in the CSS).
const ic = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function applyColors(root = document) {
  for (const el of root.querySelectorAll("[data-color]")) el.style.color = el.dataset.color;
  for (const el of root.querySelectorAll("[data-bg]")) el.style.background = el.dataset.bg;
}
async function openSearchDialog() {
  const { ch } = current();
  if (!ch || !ch.ready) return;
  let msgs = [];
  try {
    const r = await api(`/api/messages?server=${encodeURIComponent(state.sel.server)}&channel=${encodeURIComponent(ch.id)}`);
    msgs = (r.messages || []).slice().reverse();
  } catch (e) { return toast(e.message, true); }
  ask(`Search #${ch.name}`, `<input id="srch-q" placeholder="Search decrypted messages…" autocomplete="off" autofocus><div id="srch-res" class="search-results"></div>`, null);
  const qEl = $("#srch-q"), resEl = $("#srch-res");
  const draw = () => {
    const q = qEl.value.trim().toLowerCase();
    const hits = (q ? msgs.filter((m) => (m.body || "").toLowerCase().includes(q) || (m.sender || "").toLowerCase().includes(q)) : msgs).slice(0, 30);
    resEl.innerHTML = hits.length
      ? hits.map((m) => `<button type="button" class="search-hit" data-seq="${m.seq}"><b>${esc(profileOf(m.sender).name || m.sender)} <small class="muted">${new Date(m.sent_at * 1000).toLocaleString()}</small></b><span>${esc((m.body || "").slice(0, 140))}</span></button>`).join("")
      : `<p class="muted">No matching messages in #${esc(ch.name)}.</p>`;
  };
  qEl.oninput = draw;
  resEl.onclick = (e) => {
    const b = e.target.closest("[data-seq]");
    if (!b) return;
    $("#dlg").close();
    const row = $(`#msgs .msg[data-seq="${CSS.escape(b.dataset.seq)}"]`);
    if (row) { row.scrollIntoView({ block: "center" }); row.classList.add("mentions-me"); setTimeout(() => row.classList.remove("mentions-me"), 1800); }
  };
  draw();
}
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    const { ch } = current();
    if (ch && ch.ready) { e.preventDefault(); openSearchDialog(); }
  }
});
const state = { servers: [], bridge: false, sel: { server: "", community: "", channel: "" }, me: "", showMembers: false, profiles: {}, prefs: { theme: "lodestone", accent: "" } };

async function api(path, body) {
  const r = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: { "x-beacon-token": TOKEN, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}

function toast(text, bad) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.toggle("bad", !!bad);
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 5000);
}

function applyTheme(vars) {
  if (state.prefs.theme !== "lodestone") return; // another theme is chosen
  for (const [k, v] of Object.entries(vars || {})) if (k.startsWith("--") && typeof v === "string") document.documentElement.style.setProperty(k, v);
}

// ---------- data ----------
function communities() {
  return state.servers.flatMap((h) => (h.communities || []).map((s) => ({ ...s, server: h.url, me: h.username })));
}
function current() {
  const sp = communities().find((s) => s.server === state.sel.server && s.id === state.sel.community);
  const ch = sp && sp.channels.find((c) => c.id === state.sel.channel);
  return { sp, ch };
}

async function loadState() {
  try {
    const s = await api("/api/state");
    state.servers = s.servers;
    state.identity = s.identity;
    state.mentions = await api("/api/mentions").catch(() => ({}));
    state.pairing = s.pairing || [];
    state.bridge = s.bridge;
    applyTheme(s.theme);
    for (const h of s.servers) if (h.error) toast(`${h.url}: ${h.error}`, true);
    await Promise.all(s.servers.map((h) => loadProfiles(h.url)));
  } catch (e) { toast(e.message, true); }
  const all = communities();
  if (!all.some((s) => s.server === state.sel.server && s.id === state.sel.community)) {
    const first = all[0];
    state.sel = first ? { server: first.server, community: first.id, channel: "" } : { server: "", community: "", channel: "" };
  }
  const { sp } = current();
  if (sp && !sp.channels.some((c) => c.id === state.sel.channel && !isCallKind(c.kind) && c.can_read !== false)) { const text = sp.channels.filter((c) => !isCallKind(c.kind) && c.can_read !== false); state.sel.channel = (text.find((c) => c.ready) || text[0] || {}).id || ""; }
  render();
  if (!document.hidden && (document.hasFocus() || Date.now() - lastActive < 60 * 1000)) {
    syncAutoOnline();
  }
}

// ---------- channel list: categories, child channels, right-click menus ----------
const collapsedCats = new Set();
const KIND_NAMES = { text: "Text", voice: "Voice", rehearsal: "Rehearsal", forum: "Forum", announcement: "Announcement", media: "Media" };
// Rehearsal rooms are still being tested: only shown and creatable on the "Test builds" update channel or when running a nightly build.
const rehearsalEnabled = () => state.prefs.update_channel === "test" || state.nightly === true;
const isCallKind = (k) => k === "voice" || k === "rehearsal";
const kindMark = (c) => ({ forum: ic("forum"), announcement: ic("megaphone"), media: ic("image"), voice: ic("volume"), rehearsal: ic("drum") })[c.kind] || "#";
function channelRowHTML(sp, c, child) {
  if (c.kind === "rehearsal" && !rehearsalEnabled()) return "";
  const kids = child ? [] : sp.channels.filter((k) => k.parent === c.id);
  const lockNote = (c.private ? `<span class="rule" title="Private: only chosen people can read it">${ic("lock")}</span>` : "") + (c.post_rule === "admins" ? `<span class="rule" title="Only admins can post here">${ic("lock")}</span>` : "");
  // A private channel you manage but aren't on the list for: shown dimmed, can't be opened.
  if (c.can_read === false) return `<div class="ch locked ${child ? "child" : ""}" data-ctx-channel="${esc(c.id)}" data-drag-ch="${esc(c.id)}" title="Private, and you're not on its list. You can still manage it (right-click).">${kindMark(c)} ${esc(c.name)}<span class="rule">${ic("lock")}</span></div>`;
  const wait = c.ready ? "" : ' <span class="wait">(waiting for keys)</span>';
  const row = isCallKind(c.kind)
    ? `<button class="ch vc ${child ? "child" : ""}" data-voice="${esc(c.id)}" data-ctx-channel="${esc(c.id)}" data-drag-ch="${esc(c.id)}" title="${c.ready ? (c.kind === "rehearsal" ? "Join rehearsal (ultra-low-latency audio priority)" : "Join the call") : "Waiting for keys: someone already in this channel needs to have Beacon open to let you in"}">${kindMark(c)} ${esc(c.name)}${wait}</button><div class="vc-people ${child ? "child" : ""}" data-vc="${esc(c.id)}"></div>`
    : `<button class="ch ${child ? "child" : ""} ${c.id === state.sel.channel ? "on" : ""}" data-channel="${esc(c.id)}" data-ctx-channel="${esc(c.id)}" data-drag-ch="${esc(c.id)}">${kindMark(c)} ${esc(c.name)}${lockNote}${wait}${mentionBadge(sp.server, c.id)}</button>`;
  return row + kids.map((k) => channelRowHTML(sp, k, true)).join("");
}
function channelListHTML(sp) {
  const catIds = new Set((sp.categories || []).map((c) => c.id));
  const top = sp.channels.filter((c) => !dmPeer(sp, c) && (!c.parent || !sp.channels.some((p) => p.id === c.parent)));
  const loose = top.filter((c) => !c.category || !catIds.has(c.category));
  let html = `<div class="loose-drop" data-drop-loose>${loose.filter((c) => !isCallKind(c.kind)).map((c) => channelRowHTML(sp, c)).join("")}</div>`;
  if (loose.some((c) => isCallKind(c.kind))) html += '<h4 class="chhead">Voice</h4>' + loose.filter((c) => isCallKind(c.kind)).map((c) => channelRowHTML(sp, c)).join("");
  for (const cat of sp.categories || []) {
    const open = !collapsedCats.has(cat.id);
    html += `<button type="button" class="cat-head ${open ? "open" : ""}" data-cat="${esc(cat.id)}" data-ctx-cat="${esc(cat.id)}" data-drag-cat="${esc(cat.id)}"><span class="chev" aria-hidden="true"></span><span>${esc(cat.name)}</span></button>`;
    if (open) html += top.filter((c) => c.category === cat.id).map((c) => channelRowHTML(sp, c)).join("");
  }
  const dms = sp.channels.filter((c) => c.can_read !== false && dmPeer(sp, c));
  if (dms.length) {
    html += '<h4 class="chhead">Direct messages</h4>' + dms.map((c) => {
      const u = dmPeer(sp, c);
      return `<button class="ch ${c.id === state.sel.channel ? "on" : ""}" data-channel="${esc(c.id)}" data-dm-user="${esc(u)}" title="Double-click to open in a small window">${ic("lock")} ${esc(profileOf(u, sp.server).name || u)}${c.ready ? "" : ' <span class="wait">(waiting for keys)</span>'}${mentionBadge(sp.server, c.id)}</button>`;
    }).join("");
  }
  return html;
}
document.addEventListener("click", (e) => {
  if (dragSuppressClick) { dragSuppressClick = false; return; }
  const h = e.target.closest("[data-cat]");
  if (!h) return;
  collapsedCats.has(h.dataset.cat) ? collapsedCats.delete(h.dataset.cat) : collapsedCats.add(h.dataset.cat);
  render();
});

// Moving categories and channels (used by drag-and-drop, right-click menu, and settings).
function channelSiblings(sp, c) {
  const catIds = new Set((sp.categories || []).map((x) => x.id));
  if (c.parent) return sp.channels.filter((x) => x.parent === c.parent);
  const top = sp.channels.filter((x) => !x.parent || !sp.channels.some((p) => p.id === x.parent));
  if (c.category && catIds.has(c.category)) return top.filter((x) => x.category === c.category);
  return top.filter((x) => (!x.category || !catIds.has(x.category)) && (isCallKind(c.kind) ? isCallKind(x.kind) : !isCallKind(x.kind)));
}
async function moveCategoryBy(sp, id, dir) {
  const cats = (sp.categories || []).map((x) => x.id);
  const i = cats.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= cats.length) return;
  [cats[i], cats[j]] = [cats[j], cats[i]];
  await refreshAfter(() => manage("PUT", `/v1/communities/${sp.id}/category-order`, { categories: cats }));
}
async function moveChannelBy(sp, id, dir) {
  const c = sp.channels.find((x) => x.id === id);
  if (!c) return;
  const sibs = channelSiblings(sp, c);
  const si = sibs.findIndex((x) => x.id === id), sj = si + dir;
  if (si < 0 || sj < 0 || sj >= sibs.length) return;
  const order = sp.channels.map((x) => x.id);
  const a = order.indexOf(id), b = order.indexOf(sibs[sj].id);
  [order[a], order[b]] = [order[b], order[a]];
  await refreshAfter(() => manage("PUT", `/v1/communities/${sp.id}/channel-order`, { channels: order }));
}

// Sidebar pointer drag-and-drop for admins: reorder categories and move/reorder channels.
let dragSuppressClick = false;
document.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const list = e.target.closest("[data-ctx-list]");
  if (!list) return;
  const { sp } = current();
  if (!sp || !isAdmin(sp)) return;
  const catEl = e.target.closest("[data-drag-cat]");
  const chEl = !catEl && e.target.closest("[data-drag-ch]");
  const srcEl = catEl || chEl;
  if (!srcEl) return;
  const kind = catEl ? "cat" : "ch";
  const srcId = catEl ? catEl.dataset.dragCat : chEl.dataset.dragCh;
  const srcCh = kind === "ch" ? sp.channels.find((x) => x.id === srcId) : null;
  if (kind === "ch" && !srcCh) return;
  const startX = e.clientX, startY = e.clientY;
  let active = false, drop = null;
  const clearMarks = () => {
    list.querySelectorAll(".drop-above, .drop-below, .drop-into").forEach((el) => el.classList.remove("drop-above", "drop-below", "drop-into"));
  };
  const onMove = (ev) => {
    if (!active && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
    if (!active) { active = true; srcEl.classList.add("dragging"); document.body.classList.add("dragging-nav"); }
    clearMarks();
    drop = null;
    const hit = document.elementFromPoint(ev.clientX, ev.clientY);
    if (!hit || !list.contains(hit)) return;
    if (kind === "cat") {
      const t = hit.closest("[data-drag-cat]");
      if (!t || t.dataset.dragCat === srcId) return;
      const r = t.getBoundingClientRect();
      const after = ev.clientY > r.top + r.height / 2;
      t.classList.add(after ? "drop-below" : "drop-above");
      drop = { kind: "cat", id: t.dataset.dragCat, after };
      return;
    }
    const tCat = hit.closest("[data-drag-cat]");
    if (tCat) {
      if (srcCh.parent && sp.channels.some((k) => k.parent === srcId)) return;
      tCat.classList.add("drop-into");
      drop = { kind: "into-cat", catId: tCat.dataset.dragCat };
      return;
    }
    const tCh = hit.closest("[data-drag-ch]");
    if (tCh && tCh.dataset.dragCh !== srcId) {
      const tgt = sp.channels.find((x) => x.id === tCh.dataset.dragCh);
      if (!tgt) return;
      const r = tCh.getBoundingClientRect();
      const after = ev.clientY > r.top + r.height / 2;
      tCh.classList.add(after ? "drop-below" : "drop-above");
      drop = { kind: "ch", tgt, after };
      return;
    }
    const loose = hit.closest("[data-drop-loose]");
    if (loose) {
      loose.classList.add("drop-into");
      drop = { kind: "into-cat", catId: null };
    }
  };
  const onUp = async () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    srcEl.classList.remove("dragging");
    document.body.classList.remove("dragging-nav");
    clearMarks();
    if (!active) return;
    dragSuppressClick = true;
    setTimeout(() => { dragSuppressClick = false; }, 50);
    if (!drop) return;
    if (kind === "cat" && drop.kind === "cat") {
      const cats = (sp.categories || []).map((x) => x.id).filter((x) => x !== srcId);
      const idx = cats.indexOf(drop.id);
      if (idx < 0) return;
      cats.splice(drop.after ? idx + 1 : idx, 0, srcId);
      return refreshAfter(() => manage("PUT", `/v1/communities/${sp.id}/category-order`, { categories: cats }));
    }
    if (kind === "ch") {
      if (drop.kind === "into-cat") {
        const patch = {};
        if (srcCh.parent) patch.parent = null;
        if ((srcCh.category || null) !== drop.catId) patch.category = drop.catId;
        if (!Object.keys(patch).length) return;
        return refreshAfter(async () => {
          await manage("PATCH", `/v1/channels/${srcId}`, patch);
        });
      }
      if (drop.kind === "ch") {
        const tgt = drop.tgt;
        const patch = {};
        const hasKids = sp.channels.some((k) => k.parent === srcId);
        // Move into target's parent or category when dropping beside a channel in another group.
        if (tgt.parent && !hasKids) {
          if (srcCh.parent !== tgt.parent) patch.parent = tgt.parent;
        } else {
          if (srcCh.parent) patch.parent = null;
          const tgtCat = tgt.category || null;
          if ((srcCh.category || null) !== tgtCat) patch.category = tgtCat;
        }
        const order = sp.channels.map((x) => x.id).filter((x) => x !== srcId);
        const idx = order.indexOf(tgt.id);
        if (idx < 0) return;
        order.splice(drop.after ? idx + 1 : idx, 0, srcId);
        return refreshAfter(async () => {
          if (Object.keys(patch).length) await manage("PATCH", `/v1/channels/${srcId}`, patch);
          await manage("PUT", `/v1/communities/${sp.id}/channel-order`, { channels: order });
        });
      }
    }
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
});

const hasPerm = (sp, perm) => {
  if (!sp) return false;
  if (sp.your_role === "owner") return true;
  if (sp.your_permissions && perm in sp.your_permissions) return !!sp.your_permissions[perm];
  return sp.your_role === "admin";
};
const isAdmin = (sp) => hasPerm(sp, "manage_channels");
const catOptions = (sp, sel) => `<option value="">No category</option>` + (sp.categories || []).map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("");
const parentOptions = (sp, self, sel) => `<option value="">None (top level)</option>` + sp.channels.filter((c) => c.kind === "text" && !c.parent && c.id !== self).map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? "selected" : ""}># ${esc(c.name)}</option>`).join("");
const refreshAfter = async (fn) => { try { await fn(); await loadState(); } catch (err) { toast(err.message, true); } };

function editChannelDialog(id) {
  const { sp } = current();
  const c = sp.channels.find((x) => x.id === id);
  if (!c) return;
  const hasKids = sp.channels.some((k) => k.parent === id);
  ask(`Edit ${c.kind === "rehearsal" ? "rehearsal channel" : c.kind === "voice" ? "voice channel" : "channel"}`, `<label>Name<input name="name" maxlength="64" required value="${esc(c.name)}"></label>
    ${isCallKind(c.kind) ? "" : `<label>Topic<input name="topic" maxlength="300" placeholder="Optional" value="${esc(c.topic || "")}"></label>`}
    <label>Category<select name="category">${catOptions(sp, c.category)}</select></label>
    <label>Child of<select name="parent" ${hasKids ? "disabled" : ""}>${parentOptions(sp, id, c.parent)}</select></label>
    ${hasKids ? '<p class="muted">This channel has children, so it can\'t become a child itself.</p>' : '<p class="muted">A child channel sits under its parent text channel in the list.</p>'}`, "Save", async (f) => {
      const body = { name: f.get("name"), category: f.get("category") || null };
      if (!isCallKind(c.kind)) body.topic = f.get("topic");
      if (!hasKids) body.parent = f.get("parent") || null;
      await manage("PATCH", `/v1/channels/${id}`, body);
      await loadState();
    });
}

// "Who can read" controls shared by the new-channel and permissions dialogs.
function readFields(sp, c) {
  const priv = !!(c && c.private);
  const chosen = new Set(c ? c.access || [] : []);
  const boxes = [...sp.members].sort((a, b) => a.username.localeCompare(b.username)).map((m) => {
    const you = !c && m.username === sp.me; // the creator is always on a new channel's list
    return `<label class="check"><input type="checkbox" name="who" value="${esc(m.username)}" ${chosen.has(m.username) || you ? "checked" : ""} ${you ? "disabled" : ""}> ${esc(m.username)}${you ? " (you)" : ""}</label>`;
  }).join("");
  return `<label>Who can read
      <select name="read" data-read><option value="all" ${priv ? "" : "selected"}>Everyone in the community</option><option value="some" ${priv ? "selected" : ""}>Only chosen people (private)</option></select></label>
    <fieldset class="access" data-access ${priv ? "" : "hidden"}><legend>Chosen people</legend>${boxes}</fieldset>
    <p class="muted">A private channel is hidden from everyone else, and its messages and files are encrypted for the chosen people's devices only. Owners and admins can change the list, but can't read it unless they're on it. People taken off the list keep what they already read.</p>
    <label class="check"><input type="checkbox" name="share_history" ${c?.share_history ? "checked" : ""}> Share message history with new members</label>
    <p class="muted">When on, online members' devices automatically send past messages (end-to-end encrypted) to new members who join this channel.</p>`;
}
document.addEventListener("change", (e) => {
  const sel = e.target.closest("[data-read]");
  const fs = sel && sel.closest("form")?.querySelector("[data-access]");
  if (fs) fs.hidden = sel.value !== "some";
});
const readBody = (f) => ({ ...(f.get("read") === "some" ? { private: true, access: f.getAll("who") } : { private: false }), share_history: f.get("share_history") === "on" });

function permissionsDialog(id) {
  const { sp } = current();
  const c = sp.channels.find((x) => x.id === id);
  if (!c) return;
  ask(`Permissions: # ${c.name}`, `<label>Who can post
      <select name="rule"><option value="everyone" ${c.post_rule !== "admins" ? "selected" : ""}>Everyone in the community</option><option value="admins" ${c.post_rule === "admins" ? "selected" : ""}>Only admins and the owner</option></select></label>
    <p class="muted">Reactions are messages too, so with "Only admins" members can't react either.</p>
    ${readFields(sp, c)}`, "Save", async (f) => {
      await manage("PATCH", `/v1/channels/${id}`, { post_rule: f.get("rule"), ...readBody(f) });
      await loadState();
    });
}

function deleteChannelDialog(id) {
  const { sp } = current();
  const c = sp.channels.find((x) => x.id === id);
  if (!c) return;
  if (sp.channels.length <= 1) return toast("A community needs at least one channel.", true);
  confirmBox(`Delete "${c.name}" and all its messages for everyone? Its child channels move up to the top level. This can't be undone.`, "Delete channel").then((yes) => {
    if (!yes) return;
    refreshAfter(async () => {
      await manage("DELETE", `/v1/channels/${id}`);
      if (state.sel.channel === id) state.sel.channel = "";
    });
  });
}

function categoryDialog(id) {
  const { sp } = current();
  const cat = id && (sp.categories || []).find((c) => c.id === id);
  ask(cat ? "Rename category" : "New category", `<label>Name<input name="name" maxlength="64" required placeholder="Games" value="${esc(cat ? cat.name : "")}"></label>`, cat ? "Save" : "Create", async (f) => {
    if (cat) await manage("PATCH", `/v1/categories/${id}`, { name: f.get("name") });
    else await manage("POST", `/v1/communities/${sp.id}/categories`, { name: f.get("name") });
    await loadState();
  });
}

function deleteCategoryDialog(id) {
  const { sp } = current();
  const cat = (sp.categories || []).find((c) => c.id === id);
  if (!cat) return;
  confirmBox(`Delete the category "${cat.name}"? Its channels stay, without a category.`, "Delete category").then((yes) => yes && refreshAfter(() => manage("DELETE", `/v1/categories/${id}`)));
}

function showCtxMenu(e, html, onPick) {
  const menu = $("#srv-menu");
  menu.innerHTML = html;
  menu.classList.remove("hidden");
  menu.style.left = Math.min(e.clientX, innerWidth - menu.offsetWidth - 8) + "px";
  menu.style.top = Math.min(e.clientY, innerHeight - menu.offsetHeight - 8) + "px";
  menu.onclick = (ev) => {
    const btn = ev.target.closest("button");
    if (!btn || btn.disabled) return;
    menu.classList.add("hidden");
    onPick(btn);
  };
}

// Right-click: a channel, a category heading, or the empty part of the list. Admins only; everyone else gets the normal menu.
document.addEventListener("contextmenu", (e) => {
  const list = e.target.closest("[data-ctx-list]");
  if (!list) return;
  const { sp } = current();
  if (!sp || !isAdmin(sp)) return;
  e.preventDefault();
  const chEl = e.target.closest("[data-ctx-channel]");
  const catEl = e.target.closest("[data-ctx-cat]");
  let items, id = "";
  if (chEl) {
    const c = sp.channels.find((x) => x.id === chEl.dataset.ctxChannel);
    if (!c) return;
    const sibs = channelSiblings(sp, c);
    const si = sibs.findIndex((x) => x.id === c.id);
    items = `<div class="menu-title">${kindMark(c)} ${esc(c.name)}</div>
      <button type="button" data-m="edit">Edit channel…</button>
      ${isCallKind(c.kind) ? "" : '<button type="button" data-m="perms">Manage permissions…</button>'}
      ${c.kind !== "text" || c.parent ? "" : '<button type="button" data-m="child">New child channel…</button>'}
      <button type="button" data-m="ch-up" ${si > 0 ? "" : "disabled"}>Move up</button>
      <button type="button" data-m="ch-down" ${si >= 0 && si < sibs.length - 1 ? "" : "disabled"}>Move down</button>
      <hr><button type="button" class="danger-text" data-m="delete">Delete channel…</button>`;
    id = c.id;
  } else if (catEl) {
    const cats = sp.categories || [];
    const ci = cats.findIndex((x) => x.id === catEl.dataset.ctxCat);
    const cat = cats[ci];
    if (!cat) return;
    items = `<div class="menu-title">${esc(cat.name)}</div>
      <button type="button" data-m="cat-channel">New channel here…</button>
      <button type="button" data-m="cat-rename">Rename category…</button>
      <button type="button" data-m="cat-up" ${ci > 0 ? "" : "disabled"}>Move category up</button>
      <button type="button" data-m="cat-down" ${ci < cats.length - 1 ? "" : "disabled"}>Move category down</button>
      <hr><button type="button" class="danger-text" data-m="cat-delete">Delete category…</button>`;
    id = cat.id;
  } else {
    items = `<button type="button" data-m="new-channel">New channel…</button><button type="button" data-m="new-cat">New category…</button>`;
  }
  showCtxMenu(e, items, (btn) => {
    const act = btn.dataset.m;
    ({
      edit: () => editChannelDialog(id), perms: () => permissionsDialog(id), delete: () => deleteChannelDialog(id),
      child: () => channelDialog({ parent: id }), "cat-channel": () => channelDialog({ category: id }),
      "ch-up": () => moveChannelBy(sp, id, -1), "ch-down": () => moveChannelBy(sp, id, 1),
      "cat-up": () => moveCategoryBy(sp, id, -1), "cat-down": () => moveCategoryBy(sp, id, 1),
      "cat-rename": () => categoryDialog(id), "cat-delete": () => deleteCategoryDialog(id),
      "new-channel": () => channelDialog(), "new-cat": () => categoryDialog(),
    })[act]?.();
  });
});

// Right-click a message, forum post, or comment to edit or delete it (author or role permission).
document.addEventListener("contextmenu", (e) => {
  const target = e.target.closest("[data-ctx-msg]");
  if (!target) return;
  const { sp, ch } = current();
  if (!sp || !ch) return;
  const seq = Number(target.dataset.seq);
  const sender = target.dataset.sender || "";
  const canEdit = sender === sp.me || hasPerm(sp, "edit_any_message");
  const canDelete = sender === sp.me || hasPerm(sp, "delete_any_message");
  const isPost = !!(target.dataset.postCard || target.dataset.post);
  const canReply = !!seq && ch.kind !== "forum" && ch.kind !== "media" && ch.ready && !(ch.post_rule === "admins" && !hasPerm(sp, "post_announcements")) && !target.dataset.reply && !isPost;
  const fc = forumCache[ch.id], openPost = fc?.posts.find((p) => p.seq === forumView[ch.id]);
  const canSolve = !!(target.dataset.reply && openPost && (openPost.sender === sp.me || hasPerm(sp, "edit_any_message")));
  const isSolution = canSolve && fc.meta[openPost.seq]?.solved === seq;
  if (!seq || (!canEdit && !canDelete && !canReply && !canSolve)) return;
  e.preventDefault();
  const delLabel = isPost ? "Delete post…" : target.dataset.reply ? "Delete comment…" : "Delete message…";
  const editLabel = isPost ? "Edit post…" : target.dataset.reply ? "Edit comment…" : "Edit message…";
  const items = `${canSolve ? `<button type="button" data-msg-act="solve">${isSolution ? "Clear solution mark" : "Mark as solution"}</button>` : ""}${canReply ? '<button type="button" data-msg-act="reply">Reply</button>' : ""}${canEdit ? `<button type="button" data-msg-act="edit">${editLabel}</button>` : ""}${canDelete ? `<button type="button" class="danger-text" data-msg-act="delete">${delLabel}</button>` : ""}`;
  showCtxMenu(e, items, async (btn) => {
    const act = btn.dataset.msgAct;
    if (act === "reply") { startReply(target); return; }
    if (act === "solve") { await setPostMeta(ch, openPost.seq, { solved: isSolution ? 0 : seq }); return; }
    if (act === "edit") {
      const cur = target.dataset.body ?? "";
      ask("Edit message", `<label>Message<textarea name="text" rows="5" maxlength="8000">${esc(cur)}</textarea></label>${dlgAttachHTML("Attach a picture or file (replaces the current one)")}`, "Save", async (f) => {
        const text = String(f.get("text") || "").trim();
        const file = att.get();
        if (!text && !file) throw new Error("Message can't be empty");
        const extra = file ? { name: file.name || "pasted image", data: await fileBase64(file) } : {};
        await api("/api/edit", { server: state.sel.server, channel: ch.id, seq, text, ...extra });
        await loadMessages();
      });
      const att = wireDlgAttach($("#dlg-body textarea"));
      return;
    }
    if (act === "delete") {
      const prompt = isPost
        ? "Delete this post and all its comments for everyone? This can't be undone."
        : "Delete this message for everyone? This can't be undone.";
      if (!(await confirmBox(prompt, isPost ? "Delete post" : "Delete"))) return;
      try {
        await api("/api/delete", { server: state.sel.server, channel: ch.id, seq });
        if (forumView[ch.id] === seq) delete forumView[ch.id];
        await loadMessages();
      } catch (err) { toast(err.message, true); }
    }
  });
});

document.addEventListener("click", (e) => {
  const q = e.target.closest("[data-jump]");
  if (!q) return;
  const target = $(`#msgs .msg[data-seq="${CSS.escape(q.dataset.jump)}"]`);
  if (!target) return toast("That message isn't loaded on this device", true);
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  target.classList.remove("flash");
  void target.offsetWidth;
  target.classList.add("flash");
});

// ---------- replying to a message ----------
// The reply reference (the original's sequence number) travels inside the encrypted message, so the server
// never sees which message it answers. The quote is built here from the original, which this device has.
function startReply(row) {
  state.replyTo = { server: state.sel.server, channel: state.sel.channel, seq: Number(row.dataset.seq), sender: row.dataset.sender || "", body: row.dataset.body || "" };
  showReplyBar();
  $("#text")?.focus();
}
function showReplyBar() {
  const old = $("#reply-bar");
  const rt = state.replyTo;
  if (!rt || rt.server !== state.sel.server || rt.channel !== state.sel.channel) { old?.remove(); return; }
  const row = $(".compose-row");
  if (!row) return;
  const bar = old || document.createElement("div");
  bar.id = "reply-bar";
  bar.className = "reply-bar";
  bar.innerHTML = "";
  const txt = document.createElement("span");
  const who = document.createElement("strong");
  who.textContent = profileOf(rt.sender).name || rt.sender;
  txt.append("Replying to ", who, ": ", quoteText(rt.body));
  const x = document.createElement("button");
  x.type = "button";
  x.className = "reply-cancel";
  x.title = "Cancel reply";
  x.textContent = "×";
  x.onclick = () => { state.replyTo = null; bar.remove(); };
  bar.append(txt, x);
  if (!old) row.before(bar);
}
function quoteText(body) {
  const t = String(body || "").replace(/\s+/g, " ").trim();
  return t.length > 100 ? t.slice(0, 100) + "…" : t || "(attachment)";
}

// ---------- identity: first run ----------
// Before anything else the person makes (or brings back) their identity: a key that lives on this PC, the same
// name on every server, and the way back in on a new PC or phone. The recovery phrase is shown once, with a
// confirmation, and again from the profile dialog.
const gate = { step: "choose", phrase: "", fingerprint: "", username: "", link: null };
function syncGate() {
  const need = (state.identity && !state.identity.exists) || gate.step === "phrase";
  let el = $("#gate");
  if (!need) { el?.remove(); return false; }
  if (!el) { el = document.createElement("div"); el.id = "gate"; el.className = "gate"; document.body.append(el); }
  renderGate(el);
  return true;
}
function renderGate(el) {
  const logo = `<div class="gate-mark">${ic("beacon")}</div>`;
  if (gate.step === "phrase") {
    el.innerHTML = `<div class="gate-card">${logo}<h1>Save your recovery phrase</h1>
      <p class="muted">These 24 words are the only way to get your identity back on a new PC or phone. Write them down and keep them somewhere safe. Anyone who has them is you, so never share them. Nobody else keeps a copy, so we can't recover them for you.</p>
      <ol class="phrase">${gate.phrase.split(" ").map((w) => `<li><span>${esc(w)}</span></li>`).join("")}</ol>
      <div class="row"><button type="button" class="ghost" id="g-copy">Copy words</button><span class="muted">Identity fingerprint <code>${esc(gate.fingerprint)}</code></span></div>
      <label class="row gate-ok"><input type="checkbox" id="g-saved" class="w-auto"> I've saved my recovery phrase</label>
      <div class="row end"><button type="button" class="primary" id="g-done" disabled>Continue</button></div></div>`;
    $("#g-copy").onclick = () => navigator.clipboard?.writeText(gate.phrase).then(() => toast("Copied. Paste it somewhere safe, then clear your clipboard."), () => toast("Select the words and copy them", true));
    $("#g-saved").onchange = (e) => { $("#g-done").disabled = !e.target.checked; };
    $("#g-done").onclick = () => { gate.step = "choose"; gate.phrase = ""; render(); };
    return;
  }
  const tab = gate.step === "restore" ? "restore" : gate.step === "link" ? "link" : "new";
  el.innerHTML = `<div class="gate-card">${logo}<h1>Welcome to Beacon</h1>
    <p class="muted">Beacon makes a private key for you on this PC. It's your name on every Beacon server, and it's how your other devices sign in. No company holds it. If you already use Beacon on another device, link to it and all your servers come back.</p>
    <div class="gate-tabs"><button type="button" data-g="new" class="${tab === "new" ? "on" : ""}">I'm new</button><button type="button" data-g="link" class="${tab === "link" ? "on" : ""}">Sign in with my other device</button><button type="button" data-g="restore" class="${tab === "restore" ? "on" : ""}">Advanced: recovery words</button></div>
    ${tab === "new" ? `<form id="g-form" class="stack"><label>Choose your username<input name="username" maxlength="32" autocomplete="off" spellcheck="false" required placeholder="2 to 32: a-z 0-9 _ . -"></label><p class="err" id="g-err"></p><button class="primary">Continue</button></form>` : ""}
    ${tab === "restore" ? `<form id="g-form" class="stack"><label>Your 24 recovery words, or your recovery code<textarea name="phrase" rows="3" required autocomplete="off" spellcheck="false"></textarea></label><label>One server you were on<input name="server" autocomplete="off" spellcheck="false" placeholder="beacon.yourdomain.com"></label><p class="muted">Beacon signs in there and brings back all your other servers from it. Leave it empty to restore only the identity.</p><label>Your username (only if you left the server empty)<input name="username" maxlength="32" autocomplete="off" spellcheck="false" placeholder="The name you use on your servers"></label><p class="err" id="g-err"></p><button class="primary">Restore</button></form>` : ""}
    ${tab === "link" ? (gate.link ? `<div class="stack"><p>Waiting for approval. On your other device, approve the request only if it shows:</p><p><code class="big">${esc(gate.link.fingerprint)}</code></p><p class="muted" id="g-status">Waiting…</p></div>`
      : `<form id="g-form" class="stack"><p class="muted">On your other device open your name → <b>Devices…</b> → <b>Add a device</b>, and copy the pairing text it shows (or scan its QR code with the phone app, once there is one). Paste it here.</p><label>Pairing text<input name="link" autocomplete="off" spellcheck="false" required placeholder="beacon-pair:1|…"></label><p class="err" id="g-err"></p><button class="primary">Link this PC</button></form>
      <form id="g-phone" class="stack"><p class="muted">Or use your phone: the Beacon phone app scans a QR code shown here and approves this PC, handing over your identity.</p><label>Server's domain<input name="server" autocomplete="off" spellcheck="false" placeholder="beacon.yourdomain.com"></label><p class="err" id="g-perr"></p><button type="submit" class="ghost">Show a QR code for my phone</button></form><div id="g-phone-box"></div>`) : ""}
  </div>`;
  el.onclick = (e) => { const b = e.target.closest("[data-g]"); if (b) { gate.step = b.dataset.g; gate.link = null; clearInterval(pairPoll); renderGate(el); } };
  const pf = $("#g-phone");
  if (pf) pf.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await phoneOffer(String(new FormData(pf).get("server") || ""), $("#g-phone-box"), async (s) => {
        gate.step = "choose"; await loadState(); render();
        toast(s.identity_imported ? "Signed in. This PC now has your identity." : "Signed in.");
      });
    } catch (err) { $("#g-perr").textContent = err.message; }
  };
  const form = $("#g-form");
  if (!form) return;
  const show = (msg) => { $("#g-err").textContent = msg; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      if (tab === "new") {
        const r = await api("/api/identity/create", { username: f.get("username") });
        // No recovery words to write down: sign in on other devices by QR. The words stay under your profile as a last-resort backup.
        Object.assign(gate, { step: "choose", phrase: "", fingerprint: r.fingerprint, username: r.username });
        await loadState();
        render();
        toast("You're set up. To use Beacon on another device, link it from your name → Devices. Your recovery words are under your profile if you ever need them.");
      } else if (tab === "restore") {
        const rr = await api("/api/identity/restore", { phrase: f.get("phrase"), username: f.get("username") || "", server: f.get("server") || "" });
        gate.step = "choose";
        await loadState();
        render();
        toast(rr.restored?.length ? `Welcome back. ${rr.restored.length} server${rr.restored.length === 1 ? "" : "s"} restored.${rr.failed?.length ? ` ${rr.failed.length} couldn't be reached; use “Reconnect to a server” on the home page later.` : ""}` : "Identity restored. Use “Reconnect to a server” on the home page for servers you were on.");
      } else {
        const r = await api("/api/pair/claim", { link: String(f.get("link")) });
        gate.link = { fingerprint: r.fingerprint, server: r.server };
        await loadState();
        renderGate(el);
        clearInterval(pairPoll);
        pairPoll = setInterval(async () => {
          try {
            const s = await api("/api/pair/check", { server: r.server });
            if (s.status === "approved") { clearInterval(pairPoll); gate.link = null; gate.step = "choose"; await loadState(); render(); toast((s.identity_imported ? "Linked. This PC now has your identity." : "Linked.") + (s.history_messages ? ` Copied ${s.history_messages} earlier messages.` : "")); }
            if (s.status === "refused") { clearInterval(pairPoll); const m = $("#g-status"); if (m) m.textContent = "The request was refused or the code expired."; }
          } catch (err) { const m = $("#g-status"); if (m) m.textContent = err.message; }
        }, 3000);
      }
    } catch (err) { show(err.message); }
  };
}

// ---------- rendering ----------
function render() {
  if (syncGate()) return;
  const all = communities();
  $("#communities-list").innerHTML = `<span class="logo">${ic("beacon")} Beacon</span><button class="srv home ${state.home || !all.length ? "on" : ""}" id="home-btn" title="Home: join or create communities">${ic("home")}</button><button class="srv home" id="games-btn" title="Beacon Games and Shop: play on your own, no call needed">${ic("gamepad")}</button><div class="srv-sep"></div>` + all.map((s) => `<button class="srv ${!state.home && s.server === state.sel.server && s.id === state.sel.community ? "on" : ""}" data-community="${esc(s.id)}" data-server="${esc(s.server)}" title="${esc(s.name)}"><span class="srv-ic">${iconHTML(s)}</span><span class="srv-name">${esc(s.name)}</span></button>`).join("")
    + `<button class="srv add" id="add-community" title="Join or create a community">${ic("plus")}</button>`;
  const { sp, ch } = current();
  if (!sp || state.home) return renderHome();
  const admin = hasPerm(sp, "manage_channels");
  const canAnnounce = hasPerm(sp, "post_announcements");
  $("#channels").innerHTML = `<h2><span>${esc(sp.name)}</span><button class="gear" data-act="settings" title="Community settings">${ic("settings")}</button></h2><div class="server" title="${esc(sp.server)}">${esc(sp.me)} · ${esc(sp.server.replace(/^https?:\/\//, ""))}</div>
    <div class="chlist" data-ctx-list>${channelListHTML(sp)}</div>
    <div class="side-actions"><button data-act="invite">Invite people</button>${admin ? '<button class="ghost" data-act="channel">New channel</button>' : ""}</div>
    ${meBar()}`;
  renderVoice();
  renderMembers(sp);
  if (!ch) { $("#chat").innerHTML = ""; $("#chat").dataset.key = ""; return; }
  // The chat area is only rebuilt when you switch channel or it changes (name, topic, keys arriving).
  // Refreshes (every few seconds, and on live events) used to rebuild it, which jumped the message list
  // and threw away anything you were typing.
  const srv = myServer();
  const chatKey = JSON.stringify([state.sel.server, ch.id, ch.name, ch.topic || "", !!ch.ready, ch.post_rule, canAnnounce, ch.kind, !!srv.giphy_enabled]);
  if ($("#chat").dataset.key === chatKey && $("#msgs")) return;
  $("#chat").dataset.key = chatKey;
  $("#chat").innerHTML = `<header><h3>${kindMark(ch)} ${esc(dmPeer(sp, ch) ? "Direct message with " + (profileOf(dmPeer(sp, ch), sp.server).name || dmPeer(sp, ch)) : ch.name)}${ch.topic ? `<span class="topic">${esc(ch.topic)}</span>` : ""}</h3><button class="gear" id="search-msgs" title="Search messages (Ctrl+K)">🔍</button><button class="gear" id="toggle-members" title="Show or hide members">${ic("users")}</button><span class="lock" title="Only members' devices can read this channel; the server stores ciphertext.">${ic("lock")} end-to-end encrypted</span></header>
    <div class="msgs ${ch.kind === "media" ? "gallery" : ""}" id="msgs"></div><button type="button" class="new-msgs hidden" id="new-msgs">New messages ↓</button>
    <div id="typing-bar" class="typing-bar hidden" aria-live="polite"></div>
    <div class="composer">${ch.ready && ch.post_rule === "admins" && !canAnnounce
      ? `<p class="muted read-only">${ic("lock")} Only admins can post in this channel.</p>`
      : ch.ready && ch.kind === "forum"
      ? `<div id="forum-bar" class="forum-bar"></div>`
      : ch.ready
      ? `<div id="pending" class="pending hidden"></div><div class="compose-row"><button type="button" class="emoji-btn" id="attach-btn" title="Attach a file or image (or paste / drop one)">${ic("attach")}</button><textarea id="text" placeholder="${ch.kind === "media" ? "Attach a picture or file, add a caption if you like, then press Enter" : "Message (Enter to send, Shift+Enter for a new line)"}" maxlength="8000"></textarea>${srv.giphy_enabled ? '<button type="button" class="emoji-btn gif-btn" id="gif-btn" title="Send an encrypted GIF from GIPHY">GIF</button>' : ""}<button type="button" class="emoji-btn" id="emoji-btn" title="Emoji">${ic("smile")}</button></div>`
      : '<p class="muted">You\'re a member, but your device doesn\'t have this channel\'s keys yet. Messages are end-to-end encrypted, so someone already in the channel has to have Beacon open to let you in. It happens automatically as soon as one of them is online.</p>'}</div>`;
  // Stick to the newest message only while you're at the bottom; pictures that finish loading keep
  // you there. Scrolled up, you stay where you are.
  const msgs = $("#msgs");
  msgs.onscroll = () => {
    const bottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
    msgs.dataset.stick = bottom ? "1" : "";
    if (bottom) $("#new-msgs").classList.add("hidden");
  };
  msgs.addEventListener("load", () => { if (msgs.dataset.stick) msgs.scrollTop = msgs.scrollHeight; }, true);
  $("#new-msgs").onclick = () => { msgs.scrollTop = msgs.scrollHeight; $("#new-msgs").classList.add("hidden"); };
  loadMessages();
  renderTypingBar();
  $("#search-msgs").onclick = openSearchDialog;
  $("#toggle-members").onclick = () => { state.showMembers = !state.showMembers; renderMembers(current().sp); };
  const t = $("#text");
  if (t) {
    $("#emoji-btn").onclick = (e) => openPicker(e.currentTarget, (emo) => insertAtCursor(t, emo), false);
    const gb = $("#gif-btn");
    if (gb) gb.onclick = () => giphyPickerDialog(ch);
    $("#attach-btn").onclick = () => $("#attach-file").click();
    t.addEventListener("paste", (e) => {
      const f = [...(e.clipboardData?.files || [])][0];
      if (f) { e.preventDefault(); setPending(f); }
    });
    showPending();
    showReplyBar();
    t.focus();
    mentionPicker(t);
    t.addEventListener("input", () => sendTyping(state.sel.server, state.sel.channel));
    t.addEventListener("keydown", async (e) => {
      if (e.defaultPrevented) return;
      if (e.key !== "Enter" || e.shiftKey) return;
      e.preventDefault();
      const text = t.value.trim();
      if (!text && !state.pending) return;
      if (current().ch?.kind === "media" && !state.pending) return toast("This is a media channel: attach a picture or file to add it", true);
      t.disabled = true;
      try {
        if (state.pending) {
          const f = state.pending;
          const data = await fileBase64(f);
          await api("/api/upload", { server: state.sel.server, channel: state.sel.channel, name: f.name || "pasted image", data, caption: text });
          setPending(null);
        } else {
          const rt = state.replyTo && state.replyTo.server === state.sel.server && state.replyTo.channel === state.sel.channel ? state.replyTo.seq : undefined;
          await api("/api/send", { server: state.sel.server, channel: state.sel.channel, text, reply_to: rt });
          state.replyTo = null;
          $("#reply-bar")?.remove();
        }
        t.value = "";
      } catch (err) { toast(err.message, true); }
      t.disabled = false;
      t.focus();
    });
  }
}

// ---------- home ----------
// The welcome page: what this is, joining and creating communities, your servers. Shown on first run and from
// the ⌂ button.
function renderHome() {
  $("#members").classList.add("hidden");
  const all = communities();
  const servers = state.servers.filter((h) => h.username);
  const idName = state.identity?.username || "";
  $("#channels").innerHTML = `<h2><span>Home</span></h2><div class="server">Lodestone Beacon</div>
    <div class="chlist">${all.length ? '<h4 class="chhead">Your communities</h4>' : ""}${all.map((s) => `<button class="ch" data-community="${esc(s.id)}" data-server="${esc(s.server)}">${esc(s.name)}</button>`).join("")}</div>
    ${servers.length ? meBar() : ""}`;
  renderVoice();
  if (state.wizard) { $("#chat").dataset.key = ""; return renderWizard(); }
  // Only rebuild the Home page when its data actually changes, and keep the user's scroll position
  // when it does, so periodic refreshes and live events never snap the page or updates list back to the top.
  const homeKey = JSON.stringify([
    "home",
    idName,
    all.map((s) => [s.server, s.id, s.name, s.icon || "", s.banner || "", (s.members || []).length, (s.channels || []).length]),
    servers.map((h) => [h.url, h.username]),
    state.pairing || [],
    state.prefs.update_channel || "stable",
  ]);
  if ($("#chat").dataset.key === homeKey && $(".home-page")) return;
  const prevHomeScroll = $(".home-page")?.scrollTop ?? 0;
  const prevNewsScroll = $("#home-news-list")?.scrollTop ?? 0;
  $("#chat").dataset.key = homeKey;
  $("#chat").innerHTML = `<div class="home-page">
    <div class="hero">
      <div class="hero-mark"><span class="hero-rings" aria-hidden="true"></span>${ic("beacon")}</div>
      <h1>Beacon</h1>
      <p class="hero-sub">Find your people. Keep it private.</p>
    </div>
    ${all.length ? `<h3 class="home-h">Your communities</h3><div class="cc-grid">${all.map(communityCard).join("")}</div>` : ""}
    ${all.length ? '<h3 class="home-h">Join or create</h3>' : ""}
    <div class="home-cards">
      <section class="card">
        <div class="card-head"><span class="card-ic">${ic("link")}</span><div><h3>Join a community</h3><p class="muted">Paste a friend's invite link.</p></div></div>
        <form id="home-join" class="stack">
          <input name="link" placeholder="beacon.example.com/join/…" autocomplete="off" spellcheck="false" required>
          <input name="username" placeholder="${esc(idName ? `Username there (blank = @${idName})` : "Your username (first time on that server)")}" autocomplete="off" spellcheck="false">
          <button class="primary">Join</button>
        </form>
      </section>
      <section class="card">
        <div class="card-head"><span class="card-ic">${ic("plus")}</span><div><h3>Create a community</h3>
        ${servers.length ? `<p class="muted">Start your own, then invite people.</p>` : `<p class="muted">Join one with an invite first, or set up your own server.</p>`}</div></div>
        ${servers.length ? `<form id="home-create" class="stack">
            <input name="name" maxlength="64" placeholder="Community name, e.g. Friday raids" required>
            ${servers.length > 1 ? `<select name="server">${servers.map((h) => `<option value="${esc(h.url)}">on ${esc(h.url.replace(/^https?:\/\//, ""))}</option>`).join("")}</select>` : `<input type="hidden" name="server" value="${esc(servers[0].url)}"><small class="muted">on ${esc(servers[0].url.replace(/^https?:\/\//, ""))}</small>`}
            <button class="primary">Create</button>
          </form>` : ""}
      </section>
    </div>
    <div class="home-more">
      <button type="button" class="ghost" data-act="pair">${ic("users")} Sign in with another device</button>
      <button type="button" class="ghost" data-act="reconnect">${ic("link")} Reconnect to a server</button>
      <button type="button" class="ghost" data-act="setup">${ic("settings")} Set up your own server</button>
    </div>
    ${(state.pairing || []).map((p) => `<p class="muted">Waiting for approval as <b>${esc(p.username)}</b> on ${esc(p.url.replace(/^https?:\/\//, ""))}… Your other device should show <code>${esc(p.fingerprint)}</code>.</p>`).join("")}
    <details class="tips-box"><summary>Getting around</summary>
    <div class="tips">
      <div class="tip">${ic("users")}<p><b>Communities</b> are along the top; <b>right-click</b> one to invite people, open its settings or leave it.</p></div>
      <div class="tip">${ic("volume")}<p><b>Voice channels</b> are calls: click one to join, and click it again to see everyone.</p></div>
      <div class="tip">${ic("camera")}<p>In a call, use <b>mute</b>, <b>deafen</b>, <b>camera</b>, <b>screen share</b> and <b>leave</b>. ${ic("settings")} picks your microphone, speakers and camera.</p></div>
      <div class="tip">${ic("screen")}<p>Someone sharing their screen shows a banner in the call: press <b>Watch</b> to see it.</p></div>
      <div class="tip">${ic("shield")}<p>Your status, profile, look and devices are under your name at the bottom left.</p></div>
    </div></details>
    <section class="card news-card" id="home-news-panel">
      <div class="row row-between mb-sm">
        <div><h3>Beacon News &amp; Updates</h3><p class="muted" id="news-sub">Release notes for your update channel</p></div>
        <select id="news-channel" aria-label="Update channel" class="w-auto">
          <option value="stable" ${state.prefs.update_channel !== "test" ? "selected" : ""}>Stable</option>
          <option value="test" ${state.prefs.update_channel === "test" ? "selected" : ""}>Test builds</option>
        </select>
      </div>
      <div id="home-news-list" class="news-list"><p class="muted">Loading Beacon release notes…</p></div>
    </section>
    <p class="muted test-note">${ic("beacon")} Early test build for testers: expect rough edges, and don't rely on it for anything important yet. Everything is end-to-end encrypted. Problems? Tell whoever invited you.</p>
  </div>`;
  const renderNewsList = (data) => {
    const list = $("#home-news-list");
    if (!list) return;
    if (!data) { list.innerHTML = '<p class="muted">Loading Beacon release notes…</p>'; return; }
    if (data.error) { list.innerHTML = `<p class="muted">${esc(data.error)}</p>`; return; }
    const sub = $("#news-sub");
    if (sub) sub.textContent = `Current: v${data.current_version} · Channel: ${data.channel === "test" ? "Test builds" : "Stable"}`;
    const rels = data.releases || [];
    if (!rels.length) { list.innerHTML = '<p class="muted">No releases found for this update channel.</p>'; return; }
    const fmtNewsItem = (s) => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
    list.innerHTML = rels.map((rel) => {
      const date = rel.published_at ? new Date(rel.published_at).toLocaleDateString() : "";
      const feat = rel.features?.length ? `<div class="news-sec"><b>✨ New Features</b><ul>${rel.features.map((x) => `<li>${fmtNewsItem(x)}</li>`).join("")}</ul></div>` : "";
      const fix = rel.fixes?.length ? `<div class="news-sec"><b>🐛 Bug Fixes</b><ul>${rel.fixes.map((x) => `<li>${fmtNewsItem(x)}</li>`).join("")}</ul></div>` : "";
      const other = !feat && !fix && rel.other?.length ? `<div class="news-sec"><ul>${rel.other.slice(0, 6).map((x) => `<li>${fmtNewsItem(x)}</li>`).join("")}</ul></div>` : "";
      return `<article class="news-rel">
        <div class="row row-between"><b>${esc(rel.name || rel.tag)}</b><span class="muted small">${rel.prerelease ? '<span class="news-tag">Test build</span> ' : ""}${esc(date)}</span></div>
        ${feat}${fix}${other || (!feat && !fix ? '<p class="muted small">No changelog details in this release.</p>' : "")}
      </article>`;
    }).join("");
  };
  const fetchNews = async (ch) => {
    try {
      const data = await api(`/api/news${ch ? `?channel=${encodeURIComponent(ch)}` : ""}`);
      state.news = data;
      state.prefs.update_channel = data.channel;
      renderNewsList(data);
    } catch (err) {
      renderNewsList({ error: err.message });
    }
  };
  const chSel = $("#news-channel");
  if (chSel) chSel.onchange = async (e) => {
    const ch = e.target.value;
    state.prefs.update_channel = ch;
    renderNewsList(null);
    await api("/api/news/channel", { channel: ch }).catch(() => {});
    fetchNews(ch);
  };
  if (state.news && state.news.channel === (state.prefs.update_channel || "stable")) renderNewsList(state.news);
  else fetchNews(state.prefs.update_channel || "stable");
  if (prevHomeScroll) { const hp = $(".home-page"); if (hp) hp.scrollTop = prevHomeScroll; }
  if (prevNewsScroll) { const nl = $("#home-news-list"); if (nl) nl.scrollTop = prevNewsScroll; }
  $("#home-join").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const r = await api("/api/join", { link: f.get("link"), username: f.get("username") || null });
      state.home = false;
      state.sel = { server: r.server, community: r.community, channel: "" };
      await loadState();
    } catch (err) { toast(err.message, true); }
  };
  const create = $("#home-create");
  if (create) create.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const server = f.get("server");
      const r = await api("/api/communities", { server, name: f.get("name") });
      state.home = false;
      state.sel = { server, community: r.community, channel: "" };
      await loadState();
      toast("Community created. Invite people from the left, or right-click its icon.");
    } catch (err) { toast(err.message, true); }
  };
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() || "?";
}

async function loadMessages() {
  const { ch } = current();
  if (!ch || !ch.ready) return;
  const box = $("#msgs");
  try {
    const r = await api(`/api/messages?server=${encodeURIComponent(state.sel.server)}&channel=${encodeURIComponent(ch.id)}`);
    if (state.sel.channel !== ch.id || !box.isConnected) return;
    if (state.mentions?.[`${state.sel.server}|${ch.id}`] || state.unread?.[`${state.sel.server}|${ch.id}`]) {
      clearMentions(state.sel.server, ch.id);
      document.querySelector(`.ch[data-channel="${CSS.escape(ch.id)}"] .mention-badge`)?.remove();
      document.querySelector(`.ch[data-channel="${CSS.escape(ch.id)}"] .unread-diamond`)?.remove();
    }
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    const reacts = new Map();
    for (const x of r.reactions || []) { if (!reacts.has(x.seq)) reacts.set(x.seq, []); reacts.get(x.seq).push(x); }
    const makeRow = (m) => {
      const row = document.createElement("div");
      row.className = "msg" + (isOnlyEmoji(m.body) ? " big-emoji" : "");
      row.dataset.seq = m.seq;
      row.dataset.sender = m.sender;
      row.dataset.body = m.body;
      row.dataset.ctxMsg = "1";
      const time = document.createElement("time");
      time.textContent = new Date(m.sent_at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (m.edited_at) {
        const ed = document.createElement("small");
        ed.className = "edited";
        ed.textContent = " (edited)";
        ed.title = "Edited " + new Date(m.edited_at * 1000).toLocaleString();
        time.append(ed);
      }
      const who = document.createElement("span");
      const prof = profileOf(m.sender);
      who.className = "who" + (m.sender === r.me ? " me" : "") + (m.sender.startsWith("⚠") ? " warn" : "");
      who.textContent = prof.name || m.sender;
      if (prof.color && !m.sender.startsWith("⚠")) who.style.color = prof.color;
      who.title = "@" + m.sender;
      row.append(avatarEl(m.sender));
      if (prof.name && prof.name !== m.sender) { const at = document.createElement("small"); at.className = "at"; at.textContent = "@" + m.sender; who.append(at); }
      const cosBadge = profileTitleBadgeHTML(m.sender);
      if (cosBadge) {
        const tw = document.createElement("span");
        tw.innerHTML = cosBadge;
        if (tw.firstElementChild) who.append(" ", tw.firstElementChild);
      }
      if (m.sender.startsWith("⚠")) who.title = "This sender's encryption key doesn't match what the server lists for them";
      const body = document.createElement("span");
      body.className = "body";
      body.append(renderMarkdown(m.body, r.me));
      if (r.me && mentionsMe(m.body, r.me) && m.sender !== r.me) row.classList.add("mentions-me");
      const add = document.createElement("button");
      add.className = "react-add";
      add.type = "button";
      add.title = "Add a reaction";
      add.textContent = "+";
      add.dataset.reactAdd = m.seq;
      row.append(time, who);
      if (m.reply_to) {
        const orig = r.messages.find((x) => x.seq === m.reply_to);
        const q = document.createElement("button");
        q.type = "button";
        q.className = "quote" + (orig ? "" : " gone");
        q.dataset.jump = m.reply_to;
        if (orig) {
          const qs = document.createElement("strong");
          qs.textContent = profileOf(orig.sender).name || orig.sender;
          q.append("↩ ", qs, " ", quoteText(orig.body));
        } else q.textContent = "↩ Original message not available";
        row.append(q);
      }
      row.append(body, add);
      if (m.attachment) row.append(attachmentEl(m));
      const list = reacts.get(m.seq);
      if (list) {
        const chips = document.createElement("div");
        chips.className = "chips";
        for (const x of list) {
          const c = document.createElement("button");
          c.type = "button";
          const mine = x.users.includes(r.me);
          c.className = "chip" + (mine ? " mine" : "");
          c.dataset.react = m.seq;
          c.dataset.emoji = x.emoji;
          c.dataset.on = mine ? "0" : "1";
          c.title = x.users.join(", ");
          c.textContent = `${x.emoji} ${x.users.length}`;
          chips.append(c);
        }
        row.append(chips);
      }
      return row;
    };
    if (ch.kind === "forum") return renderForum(box, ch, r, makeRow, reacts);
    box.classList.remove("forum-thread");
    // Rows are kept and updated in place: only new messages are added, and a row is redrawn only when its
    // reactions change. Rebuilding everything made pictures reload (and the list jump while you read).
    box.querySelector(":scope > p.muted")?.remove();
    // A media channel is a gallery: only messages with a picture or file.
    const shown = ch.kind === "media" ? r.messages.filter((m) => m.attachment) : r.messages;
    const existing = new Map([...box.querySelectorAll(":scope > .msg")].map((x) => [x.dataset.seq, x]));
    let prev = null, added = 0;
    for (const m of shown) {
      const key = JSON.stringify([m.body, m.edited_at || 0, m.reply_to || 0, reacts.get(m.seq) || []]);
      let row = existing.get(String(m.seq));
      if (!row) added++;
      if (!row || row.dataset.key !== key) {
        const fresh = makeRow(m);
        fresh.dataset.key = key;
        if (row) row.replaceWith(fresh);
        row = fresh;
      }
      const want = prev ? prev.nextElementSibling : box.firstElementChild;
      if (want !== row) box.insertBefore(row, want);
      existing.delete(String(m.seq));
      prev = row;
    }
    for (const gone of existing.values()) gone.remove();
    if (!shown.length) box.innerHTML = ch.kind === "media" ? '<p class="muted">Nothing here yet. Attach a picture or file below to add the first one.</p>' : ch.kind === "announcement" ? '<p class="muted">No announcements yet. Announcements sent before you joined can\'t be read on this device, by design.</p>' : '<p class="muted">No messages yet. Messages sent before you joined can\'t be read on this device, by design.</p>';
    const first = !box.dataset.seen;
    if (atBottom || first) { box.scrollTop = box.scrollHeight; box.dataset.stick = "1"; }
    else if (added) $("#new-msgs")?.classList.remove("hidden");
    box.dataset.seen = "1";
    applyColors(box);
  } catch (e) { toast(e.message, true); }
}

// ---------- forum channels: posts with titles, each with its own replies ----------
const forumView = {}; // channel id -> the open post's sequence number (none = the list of posts)
const forumUi = {}; // channel id -> { q: search text, sort, status, label }
const forumCache = {}; // channel id -> { posts, meta, replies } from the last draw (for the right-click menu)
const POST_STATUS = { open: "Open", planned: "Planned", in_progress: "In progress", fixed: "Fixed", wontfix: "Won't fix" };
const POST_LABEL = { bug: "Bug", feature: "Feature", question: "Question", docs: "Docs" };
const postStatus = (meta) => (meta && POST_STATUS[meta.status] ? meta.status : "open");
// Which posts have been read: remembered on this device only (never sent anywhere).
function forumSeenStore() { try { return JSON.parse(localStorage.getItem("beacon.forumSeen") || "{}"); } catch { return {}; } }
function forumSeen(ch, update) {
  const k = `${state.sel.server}|${ch.id}`;
  const all = forumSeenStore();
  const first = !all[k];
  const cur = all[k] || (all[k] = {});
  const changed = update(cur, first);
  if (changed || first) try { localStorage.setItem("beacon.forumSeen", JSON.stringify(all)); } catch {}
  return cur;
}
const chip = (cls, text, title) => `<span class="fchip ${cls}"${title ? ` title="${esc(title)}"` : ""}>${esc(text)}</span>`;
const isTicket = (meta) => !!meta?.ticket;
function metaChips(meta, solved) {
  const st = postStatus(meta);
  return `${isTicket(meta) ? chip("st-" + st, POST_STATUS[st]) : ""}${(meta?.labels || []).filter((l) => POST_LABEL[l]).map((l) => chip("lb-" + l, POST_LABEL[l])).join("")}${solved ? chip("st-fixed", isTicket(meta) ? "✓ Solved" : "✓ Answered") : ""}${meta?.locked ? chip("locked", "🔒 Locked", "No new replies") : ""}`;
}
async function setPostMeta(ch, seq, patch) {
  try { await api("/api/post-meta", { server: state.sel.server, channel: ch.id, seq, patch }); await loadMessages(); }
  catch (err) { toast(err.message, true); }
}
function renderForum(box, ch, r, makeRow, reacts) {
  box.classList.remove("gallery");
  const posts = r.messages.filter((m) => m.title && !m.thread);
  const replies = new Map();
  for (const m of r.messages) if (m.thread) { if (!replies.has(m.thread)) replies.set(m.thread, []); replies.get(m.thread).push(m); }
  const meta = r.meta || {};
  forumCache[ch.id] = { posts, meta, replies };
  const open = posts.find((p) => p.seq === forumView[ch.id]);
  if (!open) delete forumView[ch.id];
  const ui = (forumUi[ch.id] ||= { q: "", sort: "activity", status: "", label: "", type: "" });
  const key = JSON.stringify([open ? open.seq : 0, ui, meta, r.messages.map((m) => [m.seq, m.body, m.edited_at || 0, reacts.get(m.seq) || null, m.attachment?.id || 0])]);
  const bar = $("#forum-bar");
  const barKey = open ? `post:${open.seq}:${meta[open.seq]?.locked ? 1 : 0}` : "list";
  const { sp } = current();
  const canPost = !(ch.post_rule === "admins" && !hasPerm(sp, "post_announcements"));
  if (bar && bar.dataset.view !== barKey) {
    bar.dataset.view = barKey;
    if (open) {
      bar.innerHTML = meta[open.seq]?.locked ? `<p class="muted read-only">${ic("lock")} This post is locked: no new replies.</p>` : canPost ? `<div id="pending" class="pending hidden"></div><div class="compose-row"><button type="button" class="emoji-btn" id="attach-btn" title="Attach a file or image (or paste / drop one)">${ic("attach")}</button><textarea id="forum-reply" placeholder="Reply (Enter to send, Shift+Enter for a new line)" maxlength="8000"></textarea></div>` : `<p class="muted read-only">${ic("lock")} Only admins can reply in this channel.</p>`;
      const t = $("#forum-reply");
      if (t) {
        t.focus();
        $("#attach-btn").onclick = () => $("#attach-file").click();
        t.addEventListener("paste", (e) => {
          const f = [...(e.clipboardData?.files || [])][0];
          if (f) { e.preventDefault(); setPending(f); }
        });
        showPending();
        t.addEventListener("keydown", async (e) => {
          if (e.key !== "Enter" || e.shiftKey || e.defaultPrevented) return;
          e.preventDefault();
          const text = t.value.trim();
          if (!text && !state.pending) return;
          t.disabled = true;
          try {
            if (state.pending) {
              const f = state.pending;
              await api("/api/upload", { server: state.sel.server, channel: ch.id, name: f.name || "pasted image", data: await fileBase64(f), caption: text, thread: open.seq });
              setPending(null);
            } else await api("/api/send", { server: state.sel.server, channel: ch.id, text, thread: open.seq });
            t.value = "";
          }
          catch (err) { toast(err.message, true); }
          t.disabled = false;
          t.focus();
        });
      }
    } else {
      bar.innerHTML = (canPost ? `<button type="button" class="primary" id="new-post">New post</button>` : `<p class="muted read-only">${ic("lock")} Only admins can start posts in this channel.</p>`) + `<div class="forum-tools"><input type="search" id="f-q" placeholder="Search posts" value="${esc(ui.q)}"><select id="f-sort" title="Sort"><option value="activity">Latest activity</option><option value="new">Newest</option><option value="replies">Most replies</option><option value="votes">Most votes</option></select><select id="f-type" title="Show only"><option value="">Tickets and discussions</option><option value="ticket">Tickets only</option><option value="discussion">Discussions only</option></select><select id="f-status" title="Show only"><option value="">Any status</option>${Object.entries(POST_STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select><select id="f-label" title="Show only"><option value="">Any label</option>${Object.entries(POST_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></div>`;
      const b = $("#new-post");
      if (b) b.onclick = () => newPostDialog(ch);
      $("#f-type").value = ui.type || ""; $("#f-sort").value = ui.sort; $("#f-status").value = ui.status; $("#f-label").value = ui.label;
      const redo = () => { ui.q = $("#f-q").value; ui.type = $("#f-type").value; ui.sort = $("#f-sort").value; ui.status = $("#f-status").value; ui.label = $("#f-label").value; loadMessages(); };
      for (const id of ["#f-q", "#f-type", "#f-sort", "#f-status", "#f-label"]) $(id).addEventListener(id === "#f-q" ? "input" : "change", redo);
    }
  }
  if (box.dataset.fkey === key && box.dataset.fview === barKey) return;
  box.dataset.fkey = key;
  box.dataset.fview = barKey;
  box.replaceChildren();
  box.dataset.stick = "";
  const lastSeq = (p) => Math.max(p.sender === r.me ? 0 : p.seq, ...(replies.get(p.seq) || []).filter((m) => m.sender !== r.me).map((m) => m.seq));
  const votes = (p) => (reacts.get(p.seq) || []).find((x) => x.emoji === "👍") || { users: [] };
  if (open) {
    box.classList.add("forum-thread");
    forumSeen(ch, (cur) => { const v = Math.max(open.seq, ...(replies.get(open.seq) || []).map((m) => m.seq)); if ((cur[open.seq] || 0) >= v) return false; cur[open.seq] = v; return true; });
    const pm = meta[open.seq] || {};
    const canManage = open.sender === r.me || hasPerm(sp, "edit_any_message");
    const canPin = hasPerm(sp, "edit_any_message");
    const head = document.createElement("div");
    head.className = "forum-head";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "ghost";
    back.textContent = "← All posts";
    back.onclick = () => { delete forumView[ch.id]; loadMessages(); };
    const h = document.createElement("h2");
    h.className = "forum-title";
    h.textContent = open.title;
    head.append(back, h);
    const info = document.createElement("div");
    info.className = "forum-info";
    const v = votes(open);
    const mine = v.users.includes(r.me);
    info.innerHTML = `<div class="fchips">${(pm.pinned ? chip("pinned", "📌 Pinned") : "")}${metaChips(pm, pm.solved)}</div>
      <button type="button" class="vote${mine ? " mine" : ""}" id="f-vote" title="${mine ? "Remove your vote" : "Vote for this"}">👍 ${v.users.length}</button>
      ${canManage ? `<label class="ftog"><input type="checkbox" id="f-ticket"${isTicket(pm) ? " checked" : ""}> Track as a ticket</label>${isTicket(pm) ? `<label class="fctl">Status <select id="f-st">${Object.entries(POST_STATUS).map(([k, t]) => `<option value="${k}"${postStatus(pm) === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <span class="fctl">Labels ${Object.entries(POST_LABEL).map(([k, t]) => `<label class="ftog"><input type="checkbox" data-lb="${k}"${(pm.labels || []).includes(k) ? " checked" : ""}> ${t}</label>`).join("")}</span>` : ""}
      <button type="button" class="ghost" id="f-lock">${pm.locked ? "Unlock replies" : "Lock replies"}</button>${pm.solved ? '<button type="button" class="ghost" id="f-unsolve">Clear solution</button>' : ""}${canPin ? `<button type="button" class="ghost" id="f-pin">${pm.pinned ? "Unpin" : "Pin to top"}</button>` : ""}` : ""}`;
    const opRow = makeRow(open);
    opRow.classList.add("forum-op");
    opRow.dataset.post = "1";
    box.append(head, info, opRow);
    info.querySelector("#f-vote").onclick = () => setReaction(open.seq, "👍", !mine);
    if (canManage) {
      info.querySelector("#f-ticket").onchange = (e) => setPostMeta(ch, open.seq, { ticket: e.target.checked });
      const st = info.querySelector("#f-st");
      if (st) st.onchange = (e) => setPostMeta(ch, open.seq, { status: e.target.value });
      for (const c of info.querySelectorAll("[data-lb]")) c.onchange = () => setPostMeta(ch, open.seq, { labels: [...info.querySelectorAll("[data-lb]:checked")].map((x) => x.dataset.lb) });
      info.querySelector("#f-lock").onclick = () => setPostMeta(ch, open.seq, { locked: !pm.locked });
      info.querySelector("#f-unsolve")?.addEventListener("click", () => setPostMeta(ch, open.seq, { solved: 0 }));
      info.querySelector("#f-pin")?.addEventListener("click", () => setPostMeta(ch, open.seq, { pinned: !pm.pinned }));
    }
    for (const m of replies.get(open.seq) || []) {
      const rRow = makeRow(m);
      rRow.classList.add("forum-comment");
      rRow.dataset.reply = "1";
      if (pm.solved === m.seq) {
        rRow.classList.add("solution");
        const badge = document.createElement("div");
        badge.className = "solution-badge";
        badge.textContent = "✓ Marked as the solution";
        rRow.prepend(badge);
      }
      box.append(rRow);
    }
    box.scrollTop = box.scrollHeight;
    return;
  }
  box.classList.remove("forum-thread");
  if (!posts.length) { box.innerHTML = '<p class="muted">No posts yet. Start one with "New post". Posts made before you joined can\'t be read on this device, by design.</p>'; return; }
  const seen = forumSeen(ch, (cur, first) => { if (first) for (const p of posts) cur[p.seq] = lastSeq(p); return first; });
  const last = (p) => Math.max(p.sent_at, ...(replies.get(p.seq) || []).map((m) => m.sent_at));
  const q = ui.q.trim().toLowerCase();
  const shown = posts.filter((p) => {
    const pm = meta[p.seq];
    if (ui.type === "ticket" && !isTicket(pm)) return false;
    if (ui.type === "discussion" && isTicket(pm)) return false;
    if (ui.status && postStatus(pm) !== ui.status) return false;
    if (ui.label && !(pm?.labels || []).includes(ui.label)) return false;
    if (q && !`${p.title} ${p.body} ${profileOf(p.sender).name || p.sender}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const cmp = { activity: (a, b) => last(b) - last(a), new: (a, b) => b.seq - a.seq, replies: (a, b) => (replies.get(b.seq) || []).length - (replies.get(a.seq) || []).length, votes: (a, b) => votes(b).users.length - votes(a).users.length || last(b) - last(a) }[ui.sort] || ((a, b) => last(b) - last(a));
  shown.sort((a, b) => (meta[b.seq]?.pinned ? 1 : 0) - (meta[a.seq]?.pinned ? 1 : 0) || cmp(a, b));
  if (!shown.length) { box.innerHTML = '<p class="muted">No posts match these filters.</p>'; return; }
  for (const p of shown) {
    const rs = replies.get(p.seq) || [];
    const pm = meta[p.seq] || {};
    const card = document.createElement("div");
    card.className = "post-card";
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.dataset.ctxMsg = "1";
    card.dataset.seq = p.seq;
    card.dataset.sender = p.sender;
    card.dataset.body = p.body;
    card.dataset.postCard = "1";
    const prof = profileOf(p.sender);
    const unread = lastSeq(p) > (seen[p.seq] || 0);
    const t = document.createElement("div");
    t.className = "post-title";
    t.innerHTML = `${unread ? '<span class="unread-dot" title="New since you last looked"></span>' : ""}${pm.pinned ? "📌 " : ""}<b></b>`;
    t.querySelector("b").textContent = p.title;
    const chips = document.createElement("div");
    chips.className = "fchips";
    chips.innerHTML = metaChips(pm, pm.solved && rs.some((m) => m.seq === pm.solved));
    const snip = document.createElement("span");
    snip.className = "post-snip";
    snip.textContent = (p.attachment ? "📎 " : "") + plainMarkdown(p.body).slice(0, 160);
    const foot = document.createElement("div");
    foot.className = "post-foot";
    const v = votes(p);
    const meta2 = document.createElement("small");
    meta2.className = "post-meta";
    meta2.textContent = `${prof.name || p.sender} · ${rs.length === 1 ? "1 reply" : `${rs.length} replies`} · last activity ${new Date(last(p) * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;
    const vb = document.createElement("button");
    vb.type = "button";
    vb.className = "vote" + (v.users.includes(r.me) ? " mine" : "");
    vb.title = v.users.includes(r.me) ? "Remove your vote" : "Vote for this";
    vb.textContent = `👍 ${v.users.length}`;
    vb.onclick = (e) => { e.stopPropagation(); setReaction(p.seq, "👍", !v.users.includes(r.me)); };
    foot.append(meta2, vb);
    card.append(t, chips, snip, foot);
    const go = () => { forumView[ch.id] = p.seq; loadMessages(); };
    card.onclick = go;
    card.onkeydown = (e) => { if (e.key === "Enter" && e.target === card) go(); };
    box.append(card);
  }
}
const POST_TEMPLATES = {
  "": "",
  bug: "**What happened**\n\n**What you expected**\n\n**Steps to reproduce**\n1. \n\n**Version / system**\n",
  feature: "**What you'd like**\n\n**Why it would help**\n",
};
function newPostDialog(ch) {
  ask("New post", `<label>Title<input name="title" maxlength="120" required placeholder="What's this about?"></label>
    <label>Type<select name="tpl"><option value="">Discussion (not tracked)</option><option value="bug">Ticket: bug report (template)</option><option value="feature">Ticket: feature request (template)</option></select></label>
    <label>Post<textarea name="text" maxlength="8000" required rows="8" placeholder="Write the first message"></textarea></label>${dlgAttachHTML("Attach a picture or file (or paste one)")}`, "Post", async (f) => {
      const file = att.get();
      const tpl = String(f.get("tpl") || "");
      const sent = file
        ? await api("/api/upload", { server: state.sel.server, channel: ch.id, name: file.name || "pasted image", data: await fileBase64(file), caption: String(f.get("text") || "").trim(), title: f.get("title") })
        : await api("/api/send", { server: state.sel.server, channel: ch.id, title: f.get("title"), text: f.get("text") });
      if (tpl && sent?.seq) await api("/api/post-meta", { server: state.sel.server, channel: ch.id, seq: sent.seq, patch: { ticket: true, labels: [tpl] } }).catch((e) => toast(e.message, true));
      await loadMessages();
    });
  const att = wireDlgAttach($("#dlg-body textarea"));
  const ta = $("#dlg-body textarea"), sel = $("#dlg-body select[name=tpl]");
  let lastTpl = "";
  sel.onchange = () => { if (!ta.value.trim() || ta.value === POST_TEMPLATES[lastTpl]) ta.value = POST_TEMPLATES[sel.value]; lastTpl = sel.value; };
}

// ---------- members and status ----------
const STATUS_WORDS = { online: "Online", away: "Away", busy: "Busy", invisible: "Invisible", offline: "Offline" };
function myServer() { return state.servers.find((h) => h.url === state.sel.server) || state.servers[0] || {}; }
function meBar() {
  const h = myServer();
  const st = h.status || "online";
  const dot = st === "invisible" ? "offline" : st;
  return `<button class="me-bar" id="me-bar" title="Set your status"><span class="dot ${dot}"></span><span class="grow"><b>${esc(h.username || "")}</b><small>${esc(h.status_text || STATUS_WORDS[st])}</small></span>▾</button>`;
}
function spotifyHTML(sp) {
  if (!sp?.title) return "";
  const label = sp.artist ? `${sp.title} — ${sp.artist}` : sp.title;
  return `<span class="spotify-act" title="Listening on Spotify">${ic("music")} <span>${esc(label)}</span>${sp.track_id ? `<button type="button" class="ghost" data-listen="${esc(sp.track_id)}">Listen along</button>` : ""}</span>`;
}
function renderMembers(sp) {
  const el = $("#members");
  if (!sp || !state.showMembers) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  const roles = sp.roles || [{ name: "owner" }, { name: "admin" }, { name: "member" }];
  const roleIdx = new Map(roles.map((r, i) => [r.name, i]));
  const sorted = [...sp.members].sort((a, b) => (roleIdx.get(a.role) ?? 99) - (roleIdx.get(b.role) ?? 99) || a.username.localeCompare(b.username));
  const on = sorted.filter((m) => m.presence !== "offline"), off = sorted.filter((m) => m.presence === "offline");
  const row = (m) => {
    const prof = profileOf(m.username);
    const fCls = profileFrameClass(m.username);
    const tBadge = profileTitleBadgeHTML(m.username);
    return `<div class="member ${m.presence}" data-member="${esc(m.username)}" title="Click or right-click for options · ${esc(STATUS_WORDS[m.presence] || m.presence)}${m.status_text ? " · " + esc(m.status_text) : ""}">
      <span class="av-wrap ${fCls}" data-avatar-user="${esc(m.username)}">${avatarHTML(m.username)}<span class="dot ${esc(m.presence)}"></span></span><span class="grow"><span class="mline">${m.identity_status === "changed" ? `<span class="id-warn" title="This person's identity changed since you first saw them. Right-click for details.">${ic("shield")}</span>` : ""}<span class="mname" ${prof.color ? `data-color="${esc(prof.color)}"` : ""}>${esc(prof.name || m.username)}</span>${tBadge ? " " + tBadge : ""}${dmBadge(sp, m.username)}${m.role === "owner" ? '<span class="badge" title="Owner">' + ic("crown") + '</span>' : m.role === "admin" ? '<span class="badge" title="Admin">' + ic("shield") + '</span>' : ""}</span>
      <small>${prof.name && prof.name !== m.username ? "@" + esc(m.username) + (m.status_text ? " · " : "") : ""}${esc(m.status_text || "")}</small>${prof.playing && m.presence !== "offline" ? `<small class="playing" title="Playing ${esc(prof.playing)}">${ic("gamepad")} ${esc(prof.playing)}</small>` : ""}${m.presence !== "offline" ? spotifyHTML(prof.spotify) : ""}</span></div>`;
  };
  el.innerHTML = `<div class="members-head"><span>Members (${sp.members.length})</span><button type="button" class="ghost" id="close-members" title="Close members list">×</button></div><h4>Online — ${on.length}</h4>${on.map(row).join("")}<h4>Offline — ${off.length}</h4>${off.map(row).join("")}`;
  applyColors(el);
  $("#close-members").onclick = () => { state.showMembers = false; renderMembers(current().sp); };
}

function viewMemberProfile(sp, m) {
  const prof = profileOf(m.username);
  const name = prof.name || m.username;
  const st = STATUS_WORDS[m.presence] || m.presence || "offline";
  const fCls = profileFrameClass(m.username);
  const tBadge = profileTitleBadgeHTML(m.username);
  ask(name, `
    <div class="row row-center mb-md">
      <span class="av-wrap av-lg ${fCls}">${avatarHTML(m.username)}<span class="dot ${esc(m.presence)}"></span></span>
      <div>
        <b ${prof.color ? `data-color="${esc(prof.color)}"` : ""}>${esc(name)}</b> ${tBadge}
        <div class="muted small">@${esc(m.username)} · ${esc(m.role)}</div>
        <div class="muted small">${esc(st)}${m.status_text ? " — " + esc(m.status_text) : ""}</div>
      </div>
    </div>
    ${prof.playing && m.presence !== "offline" ? `<p class="playing">${ic("gamepad")} Playing <b>${esc(prof.playing)}</b>${playingFor(prof.playing_since)}</p>` : ""}
    ${prof.spotify?.title && m.presence !== "offline" ? `<p>${spotifyHTML(prof.spotify)}</p>` : ""}
    <p class="muted small">${m.devices.length} device${m.devices.length === 1 ? "" : "s"} registered</p>
  `, null);
}

const dmNameFor = (a, b) => "dm-" + [a, b].sort().join("-");
const dmChannelFor = (sp, user) => (sp.channels || []).find((c) => c.private && c.kind === "text" && c.name === dmNameFor(sp.me, user));
// A direct message is a private two-person channel named dm-<a>-<b>. Returns its id, creating it first if needed.
async function ensureDm(sp, targetUser) {
  const existing = dmChannelFor(sp, targetUser);
  if (existing) return existing.id;
  const r = await api("/api/channels", {
    server: sp.server,
    community: sp.id,
    name: dmNameFor(sp.me, targetUser),
    kind: "text",
    private: true,
    access: [targetUser],
  });
  await loadState();
  return r.channel;
}
async function openDmWith(sp, targetUser) {
  state.sel.channel = await ensureDm(sp, targetUser);
  voice.view = false;
  clearMentions(sp.server, state.sel.channel);
  render();
}
// Who a DM channel is with (null if it isn't a DM of yours).
function dmPeer(sp, c) {
  if (!c.private || c.kind !== "text" || !c.name.startsWith("dm-")) return null;
  return (sp.members || []).map((m) => m.username).find((u) => u !== sp.me && c.name === dmNameFor(sp.me, u)) || null;
}
// Red unread count for a person, from the unread count of your DM channel with them.
function dmBadge(sp, user) {
  const c = dmChannelFor(sp, user);
  const n = c ? (state.mentions || {})[`${sp.server}|${c.id}`] : 0;
  return n ? `<span class="dm-badge" title="${n} unread direct message${n > 1 ? "s" : ""}">${n > 9 ? "9+" : n}</span>` : "";
}

// ---------- pop-out DM windows: double-click a person ----------
const dmWins = new Map(); // "server|channel" -> { el, sp, user, channel }
async function openDmPopout(sp, user) {
  if (user === sp.me) return;
  let id;
  try { id = await ensureDm(sp, user); } catch (e) { return toast(e.message, true); }
  const key = `${sp.server}|${id}`;
  if (dmWins.has(key)) { const w = dmWins.get(key); w.el.classList.remove("min"); w.el.style.zIndex = ++dmWins.z; w.el.querySelector("textarea")?.focus(); return; }
  dmWins.z = (dmWins.z || 50) + 1;
  const el = document.createElement("div");
  el.className = "dm-win";
  el.style.zIndex = dmWins.z;
  el.style.right = 20 + dmWins.size * 24 + "px";
  el.style.bottom = 20 + dmWins.size * 24 + "px";
  const prof = profileOf(user, sp.server);
  el.innerHTML = `<div class="dm-head"><span class="av-wrap">${avatarHTML(user)}</span><b>${esc(prof.name || user)}</b><small>@${esc(user)}</small><span class="grow"></span><button type="button" data-dm="min" title="Minimise">–</button><button type="button" data-dm="close" title="Close">×</button></div>
    <div class="dm-msgs"></div>
    <form class="dm-form"><textarea rows="1" placeholder="Message ${esc(prof.name || user)}…"></textarea></form>`;
  document.body.append(el);
  const w = { el, server: sp.server, user, channel: id, key };
  dmWins.set(key, w);
  // Drag by the header.
  const head = el.querySelector(".dm-head");
  head.onpointerdown = (e) => {
    if (e.target.closest("button")) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    el.style.zIndex = ++dmWins.z;
    head.setPointerCapture(e.pointerId);
    head.onpointermove = (m) => {
      el.style.left = Math.max(0, Math.min(window.innerWidth - 80, m.clientX - dx)) + "px";
      el.style.top = Math.max(0, Math.min(window.innerHeight - 40, m.clientY - dy)) + "px";
      el.style.right = el.style.bottom = "auto";
    };
    head.onpointerup = () => { head.onpointermove = head.onpointerup = null; };
  };
  el.onclick = (e) => {
    const b = e.target.closest("[data-dm]");
    if (b?.dataset.dm === "close") { el.remove(); dmWins.delete(key); }
    else if (b?.dataset.dm === "min") el.classList.toggle("min");
    else { el.style.zIndex = ++dmWins.z; if (!el.classList.contains("min")) clearMentions(sp.server, id); }
  };
  const ta = el.querySelector("textarea");
  ta.onkeydown = async (e) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return;
    try { await api("/api/send", { server: sp.server, channel: id, text }); ta.value = ""; refreshDmWin(w); }
    catch (err) { toast(err.message, true); }
  };
  await refreshDmWin(w);
  ta.focus();
}
async function refreshDmWin(w) {
  const box = w.el.querySelector(".dm-msgs");
  try {
    const r = await api(`/api/messages?server=${encodeURIComponent(w.server)}&channel=${encodeURIComponent(w.channel)}`);
    if (!w.el.isConnected) return;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.replaceChildren();
    if (!r.messages.length) {
      const p = document.createElement("p");
      p.className = "muted small";
      p.textContent = "No messages yet. Say hello! Only the two of you can read this.";
      box.append(p);
    }
    for (const m of r.messages) {
      const row = document.createElement("div");
      row.className = "dm-msg" + (m.sender === r.me ? " mine" : "");
      const body = document.createElement("span");
      body.className = "body";
      body.append(renderMarkdown(m.body, r.me));
      const t = document.createElement("time");
      t.textContent = new Date(m.sent_at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      row.append(body, t);
      box.append(row);
    }
    if (atBottom || !box.dataset.seen) box.scrollTop = box.scrollHeight;
    box.dataset.seen = "1";
    if (!w.el.classList.contains("min") && document.visibilityState === "visible") clearMentions(w.server, w.channel);
  } catch (e) { box.textContent = e.message; }
}
function dmWinFor(server, channel) { return dmWins.get(`${server}|${channel}`); }

function openMemberMenu(e, username) {
  const { sp } = current();
  if (!sp) return;
  const m = sp.members.find((x) => x.username === username);
  if (!m) return;
  const menu = $("#member-menu");
  const prof = profileOf(m.username);
  const owner = sp.your_role === "owner";
  const me = m.username === sp.me;
  const canRoles = hasPerm(sp, "manage_roles") && !me && m.role !== "owner" && (m.role !== "admin" || owner);
  const canMod = !me && (owner || (m.role !== "owner" && m.role !== "admin"));
  const canKick = canMod && hasPerm(sp, "kick_members");
  const canBan = canMod && hasPerm(sp, "ban_members");
  const roles = (sp.roles || [{ name: "owner" }, { name: "admin" }, { name: "member" }]).filter((r) => r.name !== "owner" && (r.name !== "admin" || owner));

  menu.innerHTML = `
    <div class="menu-title">${esc(prof.name || m.username)}<small>@${esc(m.username)} · ${esc(m.role)}</small></div>
    ${m.identity_status === "changed" ? `<div class="id-warn-box">Identity changed. The account @${esc(m.username)} used to belong to <code>${esc(m.pinned_fingerprint || "")}</code> and now shows ${m.identity_missing ? "<b>no identity at all</b>" : `<code>${esc(m.identity_fingerprint || "")}</code>`}. It may be a genuine new device after a recovery, or someone taking the name over. Ask them (call or in person) to read you their fingerprint before you trust it.</div><button type="button" data-mm="trust">I've checked, trust the new identity</button><hr>` : ""}
    ${m.identity_changed ? `<div class="muted id-note">Identity changed on ${esc(fmtDate(m.identity_changed))} (their account was reconnected by the server's admin).</div>` : ""}
    <button type="button" data-mm="profile">View profile</button>
    ${!me ? `<button type="button" data-mm="dm">Direct message</button><button type="button" data-mm="dmwin">Open in a small window</button>` : ""}
    ${!me && (state.servers || []).find((h) => h.url === sp.server)?.server_admin ? `<button type="button" data-mm="letin">Let back in on a new identity…</button>` : ""}
    ${(canRoles || canKick || canBan) ? "<hr>" : ""}
    ${canRoles && m.role === "member" && roles.some((r) => r.name === "admin") ? `<button type="button" data-mm="promote">Promote to Admin</button>` : ""}
    ${canRoles ? `<button type="button" data-mm="role">Change role…</button>` : ""}
    ${canKick ? `<button type="button" data-mm="kick">Kick from community</button>` : ""}
    ${canBan ? `<button type="button" class="danger-text" data-mm="ban">Block / Ban user</button>` : ""}
  `;
  menu.classList.remove("hidden");
  const x = Math.min(e.clientX || 0, window.innerWidth - menu.offsetWidth - 10);
  const y = Math.min(e.clientY || 0, window.innerHeight - menu.offsetHeight - 10);
  menu.style.left = Math.max(8, x) + "px";
  menu.style.top = Math.max(8, y) + "px";

  menu.onclick = async (ev) => {
    const b = ev.target.closest("[data-mm]");
    if (!b) return;
    menu.classList.add("hidden");
    const act = b.dataset.mm;
    const u = m.username;
    try {
      if (act === "profile") viewMemberProfile(sp, m);
      else if (act === "letin") {
        if (await confirmBox(`Only do this if ${u} really lost their identity and you've confirmed it is them (for example on a call). The code replaces the identity on their account: their old devices stop working, everyone in the community will see their identity changed, and they can read new messages only. Make a code for @${u}?`, "Make a code")) {
          const r = await api("/api/reconnect/issue", { server: sp.server, username: u });
          ask("Give them this code", `<p>Give @${esc(u)} this one-time code (valid 24 hours). They choose <b>Reconnect to a server</b> on their new identity and enter it.</p><p><code class="big">${esc(r.code)}</code></p>`, "Done", async () => {});
        }
      }
      else if (act === "trust") {
        if (await confirmBox(`Only trust ${u}'s new identity if they confirmed it to you (fingerprint ${m.identity_fingerprint || "none"}).`, "Trust it")) {
          await api("/api/identity/accept", { server: sp.server, username: u, fingerprint: m.identity_fingerprint || "none" });
          toast(`Trusting ${u}'s new identity`);
          await loadState();
        }
      }
      else if (act === "dm") await openDmWith(sp, u);
      else if (act === "dmwin") await openDmPopout(sp, u);
      else if (act === "promote") {
        await api("/api/manage", { server: sp.server, method: "PUT", path: `/v1/communities/${sp.id}/members/${encodeURIComponent(u)}/role`, body: { role: "admin" } });
        toast(`Promoted ${u} to admin`);
        await loadState();
      } else if (act === "role") {
        ask(`Role for ${prof.name || u}`, `<label>Role<select name="role">${roles.map((r) => `<option value="${esc(r.name)}" ${m.role === r.name ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>`, "Save", async (f) => {
          await api("/api/manage", { server: sp.server, method: "PUT", path: `/v1/communities/${sp.id}/members/${encodeURIComponent(u)}/role`, body: { role: f.get("role") } });
          await loadState();
        });
      } else if (act === "kick") {
        if (await confirmBox(`Kick ${u} from the community? They can rejoin with an invite.`, "Kick")) {
          await api("/api/manage", { server: sp.server, method: "DELETE", path: `/v1/communities/${sp.id}/members/${encodeURIComponent(u)}` });
          toast(`Kicked ${u}`);
          await loadState();
        }
      } else if (act === "ban") {
        if (await confirmBox(`Block / ban ${u}? They will be removed and blocked from rejoining.`, "Block / Ban")) {
          await api("/api/manage", { server: sp.server, method: "DELETE", path: `/v1/communities/${sp.id}/members/${encodeURIComponent(u)}?ban=true` });
          toast(`Blocked ${u}`);
          await loadState();
        }
      }
    } catch (err) { toast(err.message, true); }
  };
}

$("#members").addEventListener("click", (e) => {
  if (e.target.closest("#close-members") || e.target.closest("[data-listen]")) return;
  const row = e.target.closest(".member[data-member]");
  if (row) { e.stopPropagation(); openMemberMenu(e, row.dataset.member); }
});
$("#members").addEventListener("dblclick", (e) => {
  const row = e.target.closest(".member[data-member]");
  if (!row) return;
  $("#member-menu")?.classList.add("hidden");
  const { sp } = current();
  if (sp) openDmPopout(sp, row.dataset.member);
});
$("#members").addEventListener("contextmenu", (e) => {
  const row = e.target.closest(".member[data-member]");
  if (row) { e.preventDefault(); e.stopPropagation(); openMemberMenu(e, row.dataset.member); }
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#member-menu")) $("#member-menu")?.classList.add("hidden");
});
document.addEventListener("click", (e) => {
  const bar = e.target.closest("#me-bar");
  const menu = $("#status-menu");
  if (bar) {
    const r = bar.getBoundingClientRect();
    $("#menu-giphy")?.classList.toggle("hidden", !myServer().server_admin);
    menu.classList.remove("hidden");
    menu.style.left = r.left + "px";
    menu.style.top = Math.max(8, r.top - menu.offsetHeight - 6) + "px";
    return;
  }
  if (!e.target.closest("#status-menu")) menu.classList.add("hidden");
});
async function setStatus(status, text) {
  try { await api("/api/status", { status, text }); await loadState(); } catch (e) { toast(e.message, true); }
}
$("#status-menu").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  $("#status-menu").classList.add("hidden");
  const h = myServer();
  if (b.dataset.status) {
    setAutoAway(false);
    setManualAway(b.dataset.status === "away");
    return setStatus(b.dataset.status, h.status_text || "");
  }
  if (b.hasAttribute("data-profile")) return profileDialog();
  if (b.hasAttribute("data-appearance")) return appearanceDialog();
  if (b.hasAttribute("data-devices")) return devicesDialog();
  if (b.hasAttribute("data-sound")) return soundDialog();
  if (b.hasAttribute("data-notifications")) return notificationsDialog();
  if (b.hasAttribute("data-giphy")) return serverGiphyDialog();
  ask("Status message", `<label>What are you up to? <span class="muted">(up to 80 characters; empty to clear)</span><input name="text" maxlength="80" value="${esc(h.status_text || "")}"></label>`, "Save", (f) => setStatus(h.status || "online", String(f.get("text") || "")));
};

async function serverGiphyDialog() {
  const srv = myServer();
  if (!srv?.url) return;
  let info = { configured: false, source: "none" };
  try { info = await api(`/api/server/giphy?server=${encodeURIComponent(srv.url)}`); } catch (e) { return toast(e.message, true); }
  ask("Server GIPHY API key", `
    <p class="muted">As a server admin, you can set a GIPHY API key for <b>${esc(srv.url)}</b>. Beacon caches searches on the server to limit API calls, and encrypts chosen GIFs before sending.</p>
    <p class="muted small">Current status: <b>${info.configured ? (info.source === "env" ? "Configured via BEACON_GIPHY_KEY" : "Configured in server database") : "Not set"}</b></p>
    <label>GIPHY API key <small class="muted">(leave blank to clear the saved key)</small><input name="key" autocomplete="off" placeholder="Paste GIPHY API key"></label>
  `, "Save", async (f) => {
    await api("/api/server/giphy", { server: srv.url, key: String(f.get("key") || "") });
    await loadState();
    toast("GIPHY settings updated");
  });
}

function giphyPickerDialog(ch) {
  const srv = state.sel.server;
  ask("Send GIF (encrypted)", `
    <div class="row mb-sm">
      <input id="gif-q" class="grow" placeholder="Search GIPHY…">
      <button type="button" class="primary" id="gif-go">Search</button>
    </div>
    <p class="muted small">Chosen GIFs are downloaded on your device and sent end-to-end encrypted.</p>
    <div id="gif-grid" class="gif-grid"><p class="muted">Loading trending GIFs…</p></div>
  `, null);
  const run = async (q = "") => {
    const grid = $("#gif-grid");
    if (!grid) return;
    grid.innerHTML = '<p class="muted">Loading…</p>';
    try {
      const { gifs } = await api(`/api/giphy/search?server=${encodeURIComponent(srv)}&q=${encodeURIComponent(q)}`);
      if (!gifs.length) { grid.innerHTML = '<p class="muted">No GIFs found.</p>'; return; }
      grid.innerHTML = gifs.map((g, i) => `<button type="button" class="gif-item" data-gif-i="${i}" title="${esc(g.title)}"><img src="${esc(g.preview)}" alt="${esc(g.title)}"></button>`).join("");
      grid.onclick = async (e) => {
        const b = e.target.closest("[data-gif-i]");
        if (!b) return;
        const g = gifs[Number(b.dataset.gifI)];
        if (!g) return;
        b.disabled = true;
        toast("Encrypting and sending GIF…");
        $("#dlg").close();
        try {
          await api("/api/giphy/send", { server: srv, channel: ch.id, url: g.url, title: g.title });
          await loadMessages();
        } catch (err) { toast(err.message, true); }
      };
    } catch (e) { grid.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  $("#gif-go").onclick = () => run($("#gif-q").value);
  $("#gif-q").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); run($("#gif-q").value); } };
  run("");
}
// Automatic status: you show as Online whenever Beacon is focused or interacted with, and go
// Away automatically after 15 minutes without using Beacon (not while you're in a call). You come back to Online
// immediately when you focus or interact with the app. A status you pick yourself (Away, Busy, Invisible) is never changed.
const AUTO_AWAY_KEY = "beacon.autoAway";
const MANUAL_AWAY_KEY = "beacon.manualAway";
let lastActive = Date.now();
let autoAway = uiStore.get(AUTO_AWAY_KEY) === "1";
let manualAway = uiStore.get(MANUAL_AWAY_KEY) === "1";
let presenceSyncing = false;
function setAutoAway(on) { autoAway = on; if (on) uiStore.set(AUTO_AWAY_KEY, "1"); else uiStore.del(AUTO_AWAY_KEY); }
function setManualAway(on) { manualAway = on; if (on) uiStore.set(MANUAL_AWAY_KEY, "1"); else uiStore.del(MANUAL_AWAY_KEY); }
async function syncAutoOnline() {
  if (presenceSyncing || manualAway) return;
  const srv = myServer();
  if (!srv || !srv.url) return; // Wait until state.servers has loaded so we don't drop the flag early!
  if (srv.status === "away") {
    presenceSyncing = true;
    setAutoAway(false);
    try { await setStatus("online", srv.status_text || ""); } finally { presenceSyncing = false; }
  } else if (autoAway && srv.status && srv.status !== "away") {
    setAutoAway(false);
  }
}
function markActive() {
  lastActive = Date.now();
  if (!manualAway) syncAutoOnline();
}
for (const ev of ["mousemove", "keydown", "mousedown", "wheel", "touchstart", "pointerdown", "focus"]) addEventListener(ev, markActive, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) markActive(); });
setInterval(() => {
  const inCall = !!voice.call;
  const focused = !document.hidden && document.hasFocus();
  if (inCall || focused) lastActive = Date.now();
  const srv = myServer();
  if (!srv || !srv.url) return;
  if (!manualAway && srv.status === "away" && (focused || Date.now() - lastActive < 60 * 1000)) {
    syncAutoOnline();
  } else if (!autoAway && !manualAway && !inCall && srv.status === "online" && Date.now() - lastActive > 15 * 60 * 1000) {
    setAutoAway(true);
    setStatus("away", srv.status_text || "");
  } else if (autoAway && srv.status && srv.status !== "away") {
    setAutoAway(false);
  }
}, 15000);

// ---------- profiles ----------
async function loadProfiles(server) {
  try {
    const r = await api(`/api/profiles?server=${encodeURIComponent(server)}`);
    const map = {};
    for (const p of r.profiles) map[p.user] = p;
    if (r.me.user) map[r.me.user] = { ...(map[r.me.user] || {}), user: r.me.user, name: r.me.name, color: r.me.color, has_avatar: r.me.has_avatar, frame: r.me.frame || "", badge_title: r.me.badge_title || "", playing: r.me.playing };
    state.profiles[server] = map;
    if (r.me.user && !state._syncedCosmeticsServers?.has(server)) {
      if (!state._syncedCosmeticsServers) state._syncedCosmeticsServers = new Set();
      state._syncedCosmeticsServers.add(server);
      const localCos = localCosmeticIds();
      const srvFrame = (r.me.frame || "").trim();
      const srvTitle = (r.me.badge_title || "").trim();
      if (localCos.frame !== srvFrame || localCos.badge_title !== srvTitle) {
        syncProfileCosmetics(true);
      }
    }
  } catch {}
}
function profileOf(user, server = state.sel.server) {
  return (state.profiles[server] || {})[user] || {};
}
const avatars = new Map();
function avatarKey(user, server = state.sel.server) { return `${server}|${user}`; }
function avatarHTML(user) {
  const p = profileOf(user);
  const url = avatars.get(avatarKey(user));
  if (p.has_avatar && url) return `<img class="av" src="${esc(url)}" alt="">`;
  if (p.has_avatar && !avatars.has(avatarKey(user))) loadAvatar(user);
  const letter = [...(p.name || user || "?")][0].toUpperCase();
  return `<span class="av av-letter" ${p.color ? `data-bg="${esc(p.color)}"` : ""}>${esc(letter)}</span>`;
}
function isLocalUser(user) {
  if (!user) return false;
  const srv = typeof myServer === "function" ? myServer() : null;
  return user === state.me || (srv && user === srv.username);
}
function localCosmeticIds() {
  const cos = window.BeaconCosmetics?.getProfileCosmetics?.();
  const fid = cos?.frame?.id && cos.frame.id !== "none" ? String(cos.frame.id) : "";
  const tid = cos?.title?.id && cos.title.id !== "none" ? String(cos.title.id) : "";
  return { frame: fid, badge_title: tid };
}
let _lastSyncedCosKey = "";
let _cosSyncTimer = null;
function syncProfileCosmetics(force = false) {
  const { frame, badge_title } = localCosmeticIds();
  const key = `${frame}|${badge_title}`;
  if (!force && key === _lastSyncedCosKey) return;
  _lastSyncedCosKey = key;
  clearTimeout(_cosSyncTimer);
  _cosSyncTimer = setTimeout(() => {
    api("/api/profile", { frame, badge_title }).catch(() => {});
  }, 120);
}
function profileFrameClass(user) {
  if (isLocalUser(user) && window.BeaconCosmetics?.getProfileCosmetics) {
    return window.BeaconCosmetics.getProfileCosmetics().frameClass || "";
  }
  const fid = String(profileOf(user).frame || "").trim().toLowerCase();
  if (!fid || fid === "none" || !/^[a-z0-9_-]{1,32}$/.test(fid)) return "";
  return `bc-frame-${fid}`;
}
function profileTitleDef(user) {
  if (isLocalUser(user) && window.BeaconCosmetics?.getProfileCosmetics) {
    const t = window.BeaconCosmetics.getProfileCosmetics().title;
    return t && t.badge ? t : null;
  }
  const tid = String(profileOf(user).badge_title || "").trim().toLowerCase();
  if (!tid || tid === "none") return null;
  const titles = window.BeaconCosmetics?.TITLES || [];
  const t = titles.find((x) => x.id === tid);
  return t && t.badge ? t : null;
}
function profileTitleBadgeHTML(user) {
  const t = profileTitleDef(user);
  if (!t || !t.badge) return "";
  return `<span class="bc-title-pill bc-title-${esc(t.tier || "base")}">${esc(t.badge)}</span>`;
}
window.BeaconProfileCosmetics = (user) => ({
  frameClass: profileFrameClass(user),
  title: profileTitleDef(user),
});
window.addEventListener("beacon:cosmetics-changed", () => {
  syncProfileCosmetics(false);
  try { if (typeof render === "function") render(); } catch {}
});

function avatarEl(user) {
  const span = document.createElement("span");
  const fCls = profileFrameClass(user);
  span.className = fCls ? `av-wrap ${fCls}` : "av-wrap";
  span.dataset.avatarUser = user;
  span.innerHTML = avatarHTML(user);
  return span;
}
function loadAvatar(user) {
  const server = state.sel.server, key = avatarKey(user, server);
  avatars.set(key, "");
  fetch(`/api/avatar?server=${encodeURIComponent(server)}&user=${encodeURIComponent(user)}`, { headers: { "x-beacon-token": TOKEN } })
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => {
      if (!b) return;
      avatars.set(key, URL.createObjectURL(b));
      // Fill in every place this person's picture is shown (keeps any status dot beside it).
      for (const el of document.querySelectorAll(`[data-avatar-user="${CSS.escape(user)}"]`)) {
        const old = el.querySelector(".av");
        if (old) old.outerHTML = avatarHTML(user);
      }
    });
}
function forgetAvatars(server) {
  for (const [k, u] of avatars) if (k.startsWith(server + "|")) { if (u) URL.revokeObjectURL(u); avatars.delete(k); }
}

function profileDialog() {
  const h = myServer();
  const me = profileOf(h.username, h.url);
  let pic; // undefined = keep, "" = remove, base64 = new
  ask("Your profile", `<div class="row row-top">
      <div class="icon-preview" id="pf-preview">${avatarHTML(h.username)}</div>
      <div class="flex-1">
        <label>Display name <span class="muted">(up to 32 characters; empty shows @${esc(h.username)})</span><input name="name" maxlength="32" value="${esc(me.name || "")}"></label>
        <label>Name colour</label>
        <div class="row"><input type="color" name="color" value="${esc(me.color || "#7c5cff")}"><label class="row m-0"><input type="checkbox" name="nocolor" ${me.color ? "" : "checked"} class="w-auto"> Default colour</label></div>
        <div class="row mt-sm"><button type="button" id="pf-pic">Choose picture…</button><button type="button" class="ghost" id="pf-rm">Remove picture</button><button type="button" class="ghost" id="pf-cosmetics">✦ Frame &amp; Title</button></div>
      </div></div>
      <p class="muted">Your profile is sent end-to-end encrypted to the people in your communities; the server can't see it. Others always see your @username beside your display name.</p>
      <div class="set-row"><div class="grow"><b>Your identity</b><br><span class="muted">Fingerprint</span> <code>${esc(state.identity?.fingerprint || "")}</code></div><button type="button" class="ghost" id="pf-phrase">Show recovery phrase</button><button type="button" class="ghost" id="pf-recqr">Recovery QR…</button></div>
      <div id="pf-phrase-box"></div>
      <div class="set-row"><div class="grow"><b>This PC</b><br><span class="muted">Take a server off this PC, or remove every account from it. Your accounts on the servers are not deleted.</span></div></div>
      ${(state.servers || []).filter((x) => x.username).map((x) => `<div class="set-row"><div class="grow"><code>${esc(x.url.replace(/^https?:\/\//, ""))}</code> as @${esc(x.username)}</div><button type="button" class="ghost danger-text" data-rmsrv="${esc(x.url)}">Remove from this PC</button></div>`).join("")}
      <div class="set-row"><div class="grow"><b>Remove all accounts from this PC</b></div><button type="button" class="ghost danger-text" id="pf-wipe">Remove everything…</button></div>`,
    "Save", async (f) => {
      const body = { name: String(f.get("name") || ""), color: f.get("nocolor") ? "" : String(f.get("color") || "") };
      if (pic !== undefined) body.avatar = pic;
      await api("/api/profile", body);
      forgetAvatars(h.url);
      await loadProfiles(h.url);
      render();
    });
  document.querySelectorAll("[data-rmsrv]").forEach((b) => (b.onclick = async () => {
    const url = b.dataset.rmsrv;
    if (!(await confirmBox(`Remove ${url.replace(/^https?:\/\//, "")} from this PC? Its keys and messages here are deleted. Your account on the server stays, and signing in again with your identity brings it back.`, "Remove"))) return;
    try { await api("/api/server/remove", { server: url }); toast("Removed from this PC"); await loadState(); render(); } catch (e) { toast(e.message, true); }
  }));
  $("#pf-wipe").onclick = async () => {
    // Is there another way back in? Another device on any server counts.
    let other = false;
    for (const x of (state.servers || []).filter((v) => v.username)) {
      try { const d = await api(`/api/devices?server=${encodeURIComponent(x.url)}`); if ((d.devices || []).some((v) => !v.this)) other = true; } catch {}
    }
    const warn = other
      ? "This removes your identity, keys, server list and stored messages from this PC. Your accounts on the servers stay, and your other device can still sign you in. Beacon Games saves are kept."
      : "WARNING: this is the only device we know of for your account, and there may be no saved recovery method. If you wipe it and don't have your 24 recovery words, your account can't be recovered, and nobody (including the server owner) can get your messages back. Your accounts on the servers stay, but you'd be locked out. Beacon Games saves are kept.";
    if (!(await confirmBox(warn, other ? "Remove everything" : "I understand, remove everything", "wipe"))) return;
    try {
      const r = await api("/api/wipe", { confirm: "wipe" });
      document.querySelector("dialog")?.close?.();
      await loadState(); render();
      toast(r.ok ? "This PC has been wiped." : "Wiped, but some data couldn't be deleted. Close Beacon and delete the rest by hand.", !r.ok);
    } catch (e) { toast(e.message, true); }
  };
  $("#pf-phrase").onclick = async () => {
    try {
      const { phrase } = await api("/api/identity/phrase");
      $("#pf-phrase-box").innerHTML = `<p class="muted">Anyone with these words is you. Keep them private.</p><ol class="phrase">${phrase.split(" ").map((w) => `<li><span>${esc(w)}</span></li>`).join("")}</ol>`;
    } catch (e) { toast(e.message, true); }
  };
  $("#pf-recqr").onclick = async () => {
    try {
      const { text } = await api("/api/identity/recovery");
      $("#pf-phrase-box").innerHTML = `<p class="muted"><b>Keep this private.</b> Anyone who has this code is you. Save a screenshot or print it somewhere safe (not a shared photo album). To get back in on a new device, choose “Advanced: recovery words” and paste the text below, or scan the QR code with the Beacon phone app.</p><div class="pair-qr"><img id="rec-qr" alt="Recovery QR code" width="180" height="180"></div><textarea readonly rows="3" class="w-full">${esc(text)}</textarea>`;
      qrInto("#rec-qr", text);
    } catch (e) { toast(e.message, true); }
  };
  $("#pf-pic").onclick = () => $("#avatar-file").click();
  const pfCos = $("#pf-cosmetics");
  if (pfCos) pfCos.onclick = () => { $("#dlg")?.close?.(); window.BeaconCosmetics?.openShop?.({ tab: "profile" }, () => render()); };
  $("#pf-rm").onclick = () => { pic = ""; $("#pf-preview").innerHTML = `<span class="av av-letter">${esc([...(h.username || "?")][0].toUpperCase())}</span>`; };
  $("#avatar-file").onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 256 * 1024) return toast("Profile pictures can be at most 256 KiB", true);
    pic = await fileBase64(file);
    $("#pf-preview").innerHTML = `<img class="av" src="${esc(URL.createObjectURL(file))}" alt="">`;
  };
}

// ---------- devices and pairing ----------
let pairPoll = null;
async function devicesDialog() {
  const h = myServer();
  let d;
  try { d = await api(`/api/devices?server=${encodeURIComponent(h.url)}`); } catch (e) { return toast(e.message, true); }
  const list = d.devices.map((x) => `<div class="set-row"><div class="grow">${x.this ? "<b>This device</b>" : "Another device"}<br><small><code>${esc(x.fingerprint)}</code></small></div>
      ${x.this ? "" : `<button type="button" class="danger" data-rm="${esc(x.key)}">Remove</button>`}</div>`).join("");
  ask("Your devices", `<p class="muted">Each device has its own key. Removing one takes it out of every channel: it can't read anything new.</p>${list}
      <div id="pair-box"><button type="button" class="primary" id="pair-start">Add a device…</button></div>`, null, null);
  $("#dlg-body").onclick = async (e) => {
    const rm = e.target.closest("[data-rm]");
    if (rm) {
      if (!(await confirmBox("Remove this device? It will no longer be able to read new messages.", "Remove device"))) return;
      try { await api("/api/devices/remove", { server: h.url, device_key: rm.dataset.rm }); toast("Device removed"); } catch (err) { toast(err.message, true); }
      return;
    }
    if (e.target.closest("#pair-start")) startPairing(h);
    const dec = e.target.closest("[data-decide]");
    if (dec) {
      try {
        const d = await api("/api/pair/decide", { server: h.url, device_key: dec.dataset.key, approve: dec.dataset.decide === "yes" });
        toast(dec.dataset.decide !== "yes" ? "Device refused"
          : d.history_messages ? `Device added with your last ${d.history_messages} messages. It joins your channels in a few seconds.`
          : d.history_failed ? "Device added, but your message history couldn't be copied. It joins your channels in a few seconds."
          : "Device added. It joins your channels in a few seconds.");
        clearInterval(pairPoll);
        $("#dlg").close();
      } catch (err) { toast(err.message, true); }
    }
  };
  $("#dlg").addEventListener("close", () => clearInterval(pairPoll), { once: true });
}
// A QR code is drawn by the app (nothing is sent anywhere) and fetched with the page's secret, like icons.
async function qrInto(sel, text) {
  const img = $(sel);
  if (!img) return;
  try {
    const r = await fetch(`/api/qr?text=${encodeURIComponent(text)}`, { headers: { "x-beacon-token": TOKEN } });
    if (r.ok) img.src = URL.createObjectURL(await r.blob());
  } catch {}
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#pair-copy")) return;
  const i = $("#pair-text");
  i.select();
  navigator.clipboard?.writeText(i.value).then(() => toast("Pairing text copied"), () => toast("Press Ctrl+C to copy"));
});
async function startPairing(h) {
  let p;
  try { p = await api("/api/pair/start", { server: h.url }); } catch (e) { return toast(e.message, true); }
  const box = $("#pair-box");
  const show = (waiting) => {
    box.innerHTML = `<div class="pair-code"><div class="pair-qr"><img id="pair-qr" alt="Pairing QR code" width="180" height="180"></div>
      <p>On the new device, scan this QR code with the Beacon phone app, or choose <b>Sign in with another device</b> and paste this text:</p>
      <div class="row"><input readonly id="pair-text" value="${esc(p.link)}"><button type="button" class="ghost" id="pair-copy">Copy</button></div>
      <p class="muted">Or enter server <code>${esc(p.server)}</code> and code <code class="big">${esc(p.code)}</code> by hand (that way it only links the account, without handing over your identity). Valid for 10 minutes, once.</p>
      ${waiting.length ? waiting.map((w) => `<div class="set-row"><div class="grow">A device is asking to join. Approve only if it shows<br><code class="big">${esc(w.fingerprint)}</code></div>
        <button type="button" class="primary" data-decide="yes" data-key="${esc(w.key)}">Approve</button><button type="button" class="danger" data-decide="no" data-key="${esc(w.key)}">Refuse</button></div>`).join("") : '<p class="muted">Waiting for the new device…</p>'}</div>`;
  };
  show([]);
  qrInto("#pair-qr", p.link);
  clearInterval(pairPoll);
  let shown = "";
  pairPoll = setInterval(async () => {
    try {
      const d = await api(`/api/devices?server=${encodeURIComponent(h.url)}`);
      // Redraw only when the waiting list changes, so the Approve button doesn't move under the pointer.
      const key = d.waiting.map((w) => w.key).join(",");
      if (key !== shown) { shown = key; show(d.waiting); qrInto("#pair-qr", p.link); }
    } catch {}
  }, 3000);
}
// Show a QR code for the Beacon phone app to scan. The phone approves this PC (after comparing the fingerprint) and
// hands over your identity, sealed with a key that only travels in the QR code. `onApproved` runs once it has.
async function phoneOffer(server, box, onApproved) {
  if (!server.trim()) throw new Error("Enter the server's domain first");
  const o = await api("/api/pair/offer", { server });
  box.innerHTML = `<div class="pair-code"><div class="pair-qr"><img id="phone-qr" alt="QR code for the Beacon phone app" width="180" height="180"></div>
    <p>In the Beacon phone app choose <b>Approve a PC</b> and scan this. Approve only if the phone shows<br><code class="big">${esc(o.fingerprint)}</code></p>
    <p class="muted" id="phone-status">Waiting for your phone… The code works for 10 minutes.</p>
    <div class="row"><input readonly id="phone-text" value="${esc(o.link)}"><button type="button" class="ghost" id="phone-copy">Copy text</button></div>
    <p class="muted">If the phone's camera can't read the code, copy this text to the phone (it works the same way, for 10 minutes).</p></div>`;
  qrInto("#phone-qr", o.link);
  clearInterval(pairPoll);
  pairPoll = setInterval(async () => {
    const m = $("#phone-status");
    if (Date.now() / 1000 > o.expires) { clearInterval(pairPoll); if (m) m.textContent = "This QR code has expired. Make a new one."; return; }
    try {
      const s = await api("/api/pair/offer-check", { server: o.server });
      if (s.status === "approved") { clearInterval(pairPoll); onApproved(s); }
    } catch (err) { if (m) m.textContent = err.message; }
  }, 2000);
}
document.addEventListener("click", (e) => {
  if (e.target.closest("#phone-open")) phoneDialog();
  if (e.target.closest("#phone-copy")) { const i = $("#phone-text"); i.select(); navigator.clipboard?.writeText(i.value).then(() => toast("Text copied"), () => toast("Press Ctrl+C to copy")); }
});
function phoneDialog() {
  ask("Sign in with my phone", `<p class="muted">Open the Beacon phone app, choose <b>Approve a PC</b> and scan the QR code that appears here.</p>
    <label>Server's domain<input name="server" placeholder="beacon.yourdomain.com" autocomplete="off" spellcheck="false" required></label><div id="phone-box"></div>`, "Show QR code", async (f) => {
      await phoneOffer(String(f.get("server") || ""), $("#phone-box"), () => { $("#dlg").close(); toast("Signed in. Your channels appear as your phone adds this PC."); loadState(); });
      return false;
    });
  $("#dlg").addEventListener("close", () => clearInterval(pairPoll), { once: true });
}
function pairDialog() {
  ask("Sign in with another device", `<p class="muted">On a device where you're already signed in, open your name → <b>Devices…</b> → <b>Add a device</b>, then paste the pairing text it shows.</p>
    <label>Pairing text<input name="link" placeholder="beacon-pair:1|…" autocomplete="off" spellcheck="false"></label>
    <p class="muted">Or enter the server and code by hand:</p>
    <label>Server's domain<input name="server" placeholder="beacon.yourdomain.com" autocomplete="off" spellcheck="false"></label>
    <label>Code<input name="code" autocomplete="off" spellcheck="false"></label>
    <p><button type="button" class="ghost" id="phone-open">Use my phone's QR scanner instead…</button></p>`, "Continue", async (f) => {
      const link = String(f.get("link") || "").trim();
      if (!link && !(f.get("server") && f.get("code"))) throw new Error("Paste the pairing text, or enter the server and code");
      const r = await api("/api/pair/claim", link ? { link } : { server: String(f.get("server")), code: String(f.get("code")) });
      await loadState();
      waitForApproval(r);
    });
}
function waitForApproval(r) {
  ask("Waiting for approval", `<p>Signing in as <b>${esc(r.username)}</b>. On your other device, approve the request only if it shows:</p><p><code class="big">${esc(r.fingerprint)}</code></p><p class="muted" id="pair-status">Waiting…</p>`, null, null);
  clearInterval(pairPoll);
  pairPoll = setInterval(async () => {
    try {
      const s = await api("/api/pair/check", { server: r.server });
      if (s.status === "approved") { clearInterval(pairPoll); $("#dlg").close(); toast("Signed in. Your channels appear as your other device adds this one."); loadState(); }
      if (s.status === "refused") { clearInterval(pairPoll); $("#pair-status").textContent = "The request was refused or the code expired."; }
    } catch (e) { $("#pair-status").textContent = e.message; }
  }, 3000);
  $("#dlg").addEventListener("close", () => clearInterval(pairPoll), { once: true });
}

// ---------- appearance ----------
const THEMES = [["lodestone", "Lodestone (follows Lodestone's colours)"], ["midnight", "Midnight"], ["light", "Light"], ["contrast", "High contrast"]];
function applyPrefs() {
  document.documentElement.dataset.theme = state.prefs.theme;
  // Lodestone's colours are set inline (they'd beat any theme), so clear them for other themes.
  if (state.prefs.theme !== "lodestone") for (const k of ["--bg", "--bg-2", "--bg-3", "--line", "--text", "--muted", "--danger"]) document.documentElement.style.removeProperty(k);
  document.documentElement.style.removeProperty("--accent");
  if (state.prefs.accent) document.documentElement.style.setProperty("--accent", state.prefs.accent);
}
async function loadPrefs() {
  try { state.prefs = await api("/api/prefs"); state.nightly = !!state.prefs.nightly; } catch {}
  uiStore.hydrate(state.prefs.ui, [AUTO_AWAY_KEY, HIDE_NOVIDEO_KEY, GRID_SIZE_KEY, GRID_KEY, LAYOUTS_KEY, ACTIVE_LAYOUT_KEY]);
  autoAway = uiStore.get(AUTO_AWAY_KEY) === "1";
  voice.hideNoVideo = uiStore.get(HIDE_NOVIDEO_KEY) === "1";
  applyPrefs();
  if (voice.call) renderStage();
}
// " · 1h 20m" for how long someone has been playing (from the start time they shared), or "".
function playingFor(since) {
  if (!since) return "";
  const mins = Math.floor((Date.now() / 1000 - since) / 60);
  if (!Number.isFinite(mins) || mins < 0) return "";
  const text = mins < 1 ? "just started" : mins < 60 ? mins + "m" : Math.floor(mins / 60) + "h " + (mins % 60) + "m";
  return ` <span class="muted small">· ${text}</span>`;
}
// Tell Beacon which of its own games is open and where you are in it, so "Show what I'm playing" can
// share it (the app only does so if you ticked that box). Nothing leaves this page otherwise.
let lastGameActivity = "";
setInterval(() => {
  const kind = soloGame?.kind || (callApp.kind in GAME_TITLES && callApp.joined !== false ? callApp.kind : "");
  const title = kind ? GAME_TITLES[kind] : "";
  const detail = kind ? String(window.BeaconActivityDetail?.[kind] || "") : "";
  const key = title + "|" + detail;
  // Resent every ~10 s even when unchanged: the app drops it after 30 s of silence (game closed).
  if (!title && !lastGameActivity) return;
  lastGameActivity = key === "|" ? "" : key;
  api("/api/activity/game", { title, detail }).catch(() => {});
}, 10000);
function notificationsDialog() {
  const mode = state.prefs.notify_desktop || "all";
  const activity = state.prefs.notify_activity !== false;
  ask("Notifications", `
    <label>Desktop &amp; Lodestone notifications
      <select name="notify_desktop">
        <option value="all" ${mode === "all" ? "selected" : ""}>All messages</option>
        <option value="mentions" ${mode === "mentions" ? "selected" : ""}>Mentions &amp; DMs only</option>
        <option value="off" ${mode === "off" ? "selected" : ""}>Off</option>
      </select>
    </label>
    <label class="row m-0"><input type="checkbox" name="notify_activity" ${activity ? "checked" : ""} class="w-auto"> Show a grey diamond (◆) next to channels with new activity</label>
    <label class="row m-0"><input type="checkbox" name="detect_games" ${state.prefs.detect_games ? "checked" : ""} class="w-auto"> Show what I'm playing to my communities: ${state.bridge ? "" : "the Steam game found on this PC, and "}Beacon's own games with the stage. Only the title, stage and start time are shared.</label>
    <div class="row"><button type="button" class="ghost" id="notify-test-btn">Test desktop notification</button></div>
    <p class="muted small">Saved on this PC. End-to-end encrypted message text is never sent to desktop notifications.</p>
  `, "Save", async (f) => {
    const body = {
      notify_desktop: String(f.get("notify_desktop") || "all"),
      notify_activity: !!f.get("notify_activity"),
    };
    body.detect_games = !!f.get("detect_games");
    await api("/api/prefs/notifications", body);
    state.prefs = { ...state.prefs, ...body };
    render();
  });
  const testBtn = $("#notify-test-btn");
  if (testBtn) testBtn.onclick = async () => {
    try {
      const res = await api("/api/prefs/notifications/test", {});
      if (res && res.via === "bridge") return toast("Test desktop notification sent");
    } catch {}
    try {
      if (!("Notification" in window)) return toast("Desktop notifications aren't available in this browser", true);
      const fire = () => new Notification("Lodestone Beacon", { body: "Notifications are working!", silent: false });
      if (Notification.permission === "granted") fire();
      else Notification.requestPermission().then((p) => {
        if (p === "granted") fire();
        else toast("Notification permission was not granted", true);
      });
    } catch { toast("Couldn't trigger desktop notification", true); }
  };
}

function appearanceDialog() {
  ask("Appearance", `<label>Theme<select name="theme">${THEMES.map(([k, l]) => `<option value="${k}" ${state.prefs.theme === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
    <label>Accent colour</label>
    <div class="row"><input type="color" name="accent" value="${esc(state.prefs.accent || "#7c5cff")}"><label class="row m-0"><input type="checkbox" name="noaccent" ${state.prefs.accent ? "" : "checked"} class="w-auto"> Theme's own accent</label></div>
    <p class="muted">Saved on this PC.</p>`, "Save", async (f) => {
      const prefs = { theme: String(f.get("theme")), accent: f.get("noaccent") ? "" : String(f.get("accent") || "") };
      await api("/api/prefs", prefs);
      state.prefs = { ...state.prefs, ...prefs };
      if (prefs.theme === "lodestone") for (const k of ["--bg", "--bg-2", "--bg-3", "--line", "--text", "--muted"]) document.documentElement.style.removeProperty(k);
      applyPrefs();
      if (prefs.theme === "lodestone") loadState();
    });
}

// ---------- attachments ----------
const MAX_FILE = 10 * 1024 * 1024;
const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const fileBase64 = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(new Error("Couldn't read the file")); r.readAsDataURL(f); });

function setPending(f) {
  if (f && f.size > MAX_FILE) return toast(`Files can be at most ${fmtSize(MAX_FILE)}`, true);
  state.pending = f || null;
  showPending();
}
function showPending() {
  const el = $("#pending");
  if (!el) return;
  const f = state.pending;
  el.classList.toggle("hidden", !f);
  if (!f) return (el.innerHTML = "");
  el.innerHTML = `<span>📎 ${esc(f.name || "pasted image")} <small class="muted">${fmtSize(f.size)} · press Enter to send, with your message as its caption</small></span><button type="button" class="ghost" id="pending-x" title="Remove">${ic("close")}</button>`;
  $("#pending-x").onclick = () => setPending(null);
  ($("#text") || $("#forum-reply"))?.focus();
}
$("#attach-file").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) setPending(f); };
document.addEventListener("dragover", (e) => { if (($("#text") || $("#forum-reply")) && e.dataTransfer?.types?.includes("Files")) e.preventDefault(); });
document.addEventListener("drop", (e) => {
  const f = [...(e.dataTransfer?.files || [])][0];
  if (!f) return;
  if ($("#dlg").open) { const z = $("#dlg-body .dlg-attach"); if (z) { e.preventDefault(); z.setFile(f); } return; }
  if ($("#text") || $("#forum-reply")) { e.preventDefault(); setPending(f); }
});

// A picture or file in a dialog (new forum post, edit): choose, paste (Ctrl+V) or drop one.
const dlgAttachHTML = (hint) => `<div class="dlg-attach"><button type="button" class="ghost" data-pick>${ic("attach")} ${hint || "Attach a picture or file"}</button><span class="muted" data-name></span><button type="button" class="ghost hidden" data-clear title="Remove">${ic("close")}</button><input type="file" class="hidden" data-input></div>`;
// Call after ask(): returns { get() } for the chosen file (or null). Pasting in the dialog's text box attaches too.
function wireDlgAttach(textarea) {
  const z = $("#dlg-body .dlg-attach");
  let file = null;
  const show = () => {
    z.querySelector("[data-name]").textContent = file ? `${file.name || "pasted image"} · ${fmtSize(file.size)}` : "";
    z.querySelector("[data-clear]").classList.toggle("hidden", !file);
  };
  z.setFile = (f) => {
    if (f && f.size > MAX_FILE) return toast(`Files can be at most ${fmtSize(MAX_FILE)}`, true);
    file = f || null;
    show();
  };
  z.querySelector("[data-pick]").onclick = () => z.querySelector("[data-input]").click();
  z.querySelector("[data-input]").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) z.setFile(f); };
  z.querySelector("[data-clear]").onclick = () => z.setFile(null);
  textarea?.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) { e.preventDefault(); z.setFile(f); } });
  return { get: () => file };
}

// Decrypted files come from the plug-in with the page's secret, so they're fetched and shown as blobs.
const fileUrls = new Map();
async function fileUrl(seq, id = "") {
  const key = `${state.sel.server}|${state.sel.channel}|${seq}|${id}`;
  if (fileUrls.has(key)) return fileUrls.get(key);
  const r = await fetch(`/api/file?server=${encodeURIComponent(state.sel.server)}&channel=${encodeURIComponent(state.sel.channel)}&seq=${seq}`, { headers: { "x-beacon-token": TOKEN } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Couldn't open the file");
  const url = URL.createObjectURL(await r.blob());
  fileUrls.set(key, url);
  return url;
}
function attachmentEl(m) {
  const a = m.attachment;
  const wrap = document.createElement("div");
  wrap.className = "attach";
  if (String(a.mime).startsWith("image/")) {
    const img = document.createElement("img");
    img.alt = a.name;
    img.className = "attach-img";
    img.title = `${a.name} · ${fmtSize(a.size)} · click to enlarge`;
    fileUrl(m.seq, a.id).then((u) => (img.src = u)).catch((e) => { wrap.textContent = e.message; });
    img.onclick = () => { $("#lightbox-img").src = img.src; $("#lightbox").classList.remove("hidden"); };
    wrap.append(img);
  } else {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "attach-file";
    b.textContent = `${a.name} · ${fmtSize(a.size)} · Save`;
    b.onclick = async () => {
      try {
        const link = document.createElement("a");
        link.href = await fileUrl(m.seq, a.id);
        link.download = a.name;
        link.click();
      } catch (e) { toast(e.message, true); }
    };
    wrap.append(b);
  }
  return wrap;
}
$("#lightbox").onclick = (e) => { if (e.target === $("#lightbox") || e.target === $("#lightbox-close")) $("#lightbox").classList.add("hidden"); };
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#lightbox").classList.contains("hidden")) $("#lightbox").classList.add("hidden"); });

// ---------- emoji ----------
const isOnlyEmoji = (t) => /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s){1,24}$/u.test(t) && /\p{Extended_Pictographic}/u.test(t) && [...t.replace(/\s/g, "")].length <= 16;

function insertAtCursor(el, text) {
  const [a, b] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
  el.value = el.value.slice(0, a) + text + el.value.slice(b);
  el.selectionStart = el.selectionEnd = a + text.length;
  el.focus();
}

const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🎉", "🔥", "👀"];
let pick = null;
function openPicker(anchor, onPick, quick) {
  pick = onPick;
  const p = $("#picker");
  $("#picker-search").value = "";
  $("#picker-tabs").innerHTML = (quick ? `<button type="button" data-g="-1" title="Quick">⭐</button>` : "")
    + EMOJI.map((g, i) => `<button type="button" data-g="${i}" title="${esc(g[0])}">${g[1][0][0]}</button>`).join("");
  showGroup(quick ? -1 : 0);
  p.classList.remove("hidden");
  const r = anchor.getBoundingClientRect();
  const w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + "px";
  p.style.top = (r.top - h - 6 > 8 ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 8)) + "px";
  $("#picker-search").focus();
}
function closePicker() { $("#picker").classList.add("hidden"); pick = null; }
function emojiButtons(list) {
  return list.map(([e, n]) => `<button type="button" data-emo="${esc(e)}" title="${esc(n)}">${e}</button>`).join("");
}
function showGroup(i) {
  for (const b of $("#picker-tabs").children) b.classList.toggle("on", b.dataset.g === String(i));
  $("#picker-grid").innerHTML = i < 0 ? emojiButtons(QUICK.map((e) => [e, ""])) : emojiButtons(EMOJI[i][1]);
  $("#picker-grid").scrollTop = 0;
}
$("#picker-tabs").onclick = (e) => { const b = e.target.closest("[data-g]"); if (b) showGroup(Number(b.dataset.g)); };
$("#picker-search").oninput = (e) => {
  const q = e.target.value.trim().toLowerCase();
  if (!q) return showGroup(0);
  for (const b of $("#picker-tabs").children) b.classList.remove("on");
  const hits = EMOJI.flatMap((g) => g[1]).filter(([, n]) => n.includes(q)).slice(0, 200);
  $("#picker-grid").innerHTML = hits.length ? emojiButtons(hits) : '<p class="muted">No emoji found</p>';
};
$("#picker-search").onkeydown = (e) => {
  if (e.key === "Escape") closePicker();
  if (e.key === "Enter") { e.preventDefault(); const b = $("#picker-grid [data-emo]"); if (b) b.click(); }
};
$("#picker-grid").onclick = (e) => {
  const b = e.target.closest("[data-emo]");
  if (!b || !pick) return;
  const f = pick;
  closePicker();
  f(b.dataset.emo);
};
document.addEventListener("mousedown", (e) => {
  if (pick && !e.target.closest("#picker") && !e.target.closest("#emoji-btn") && !e.target.closest("[data-react-add]")) closePicker();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pick) closePicker(); });

async function setReaction(seq, emoji, on) {
  try { await api("/api/react", { server: state.sel.server, channel: state.sel.channel, seq: Number(seq), emoji, on }); loadMessages(); }
  catch (err) { toast(err.message, true); }
}
document.addEventListener("click", (e) => {
  const add = e.target.closest("[data-react-add]");
  if (add) return openPicker(add, (emo) => setReaction(add.dataset.reactAdd, emo, true), true);
  const chip = e.target.closest("[data-react]");
  if (chip) setReaction(chip.dataset.react, chip.dataset.emoji, chip.dataset.on === "1");
});

// ---------- community icons ----------
// Icons come from the server through the plug-in (the page can't send its secret with a plain <img>),
// so they're fetched once and shown from a local blob.
const icons = new Map();
function iconHTML(s) {
  const key = s.server + "|" + s.id;
  const url = icons.get(key);
  if (url) return `<img src="${esc(url)}" alt="">`;
  if (s.has_icon && !icons.has(key)) {
    icons.set(key, "");
    fetch(`/api/icon?server=${encodeURIComponent(s.server)}&community=${encodeURIComponent(s.id)}`, { headers: { "x-beacon-token": TOKEN } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b) { icons.set(key, URL.createObjectURL(b)); render(); } });
  }
  return esc(initials(s.name));
}
function forgetIcon(s) {
  const key = s.server + "|" + s.id;
  const url = icons.get(key);
  if (url) URL.revokeObjectURL(url);
  icons.delete(key);
}

// Banners (shown on a community's card on the home page) are fetched the same way as icons.
const banners = new Map();
function bannerHTML(s) {
  const key = s.server + "|" + s.id;
  const url = banners.get(key);
  if (url) return `<img src="${esc(url)}" alt="">`;
  if (s.has_banner && !banners.has(key)) {
    banners.set(key, "");
    fetch(`/api/banner?server=${encodeURIComponent(s.server)}&community=${encodeURIComponent(s.id)}`, { headers: { "x-beacon-token": TOKEN } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => { if (b) { banners.set(key, URL.createObjectURL(b)); render(); } });
  }
  return "";
}
function forgetBanner(s) {
  const key = s.server + "|" + s.id;
  const url = banners.get(key);
  if (url) URL.revokeObjectURL(url);
  banners.delete(key);
}
// A community on the home page: its banner (or a colour picked from its name), icon, name and description.
function communityCard(s) {
  const tone = [...s.name].reduce((n, c) => n + c.codePointAt(0), 0) % 6;
  const people = (s.members || []).length;
  return `<button type="button" class="cc" data-community="${esc(s.id)}" data-server="${esc(s.server)}">
    <span class="cc-banner tone${tone}">${bannerHTML(s)}</span>
    <span class="cc-body"><span class="icon-preview cc-icon">${iconHTML(s)}</span>
      <span class="cc-text"><b>${esc(s.name)}</b><small>${esc(s.description || `${people} ${people === 1 ? "person" : "people"}`)}</small></span></span>
  </button>`;
}

// ---------- community settings ----------
/** A confirmation using Beacon's own dialog (native confirm() isn't reliable inside Lodestone's frame).
 *  With `typed`, the person has to type that text to confirm. */
function confirmBox(text, okLabel, typed) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    ask("Are you sure?", `<p>${esc(text)}</p>${typed ? `<label>Type <b>${esc(typed)}</b> to confirm<input name="typed" autocomplete="off"></label>` : ""}`, okLabel, (f) => {
      if (typed && f.get("typed") !== typed) throw new Error("That doesn't match");
      finish(true);
    });
    $("#dlg").addEventListener("close", () => finish(false), { once: true });
  });
}

const manage = (method, path, body) => api("/api/manage", { server: state.sel.server, method, path, body });
const fmtDate = (t) => new Date(t * 1000).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

const PERM_LABELS = [
  ["manage_community", "Manage community", "Edit community name, description, icon and banner"],
  ["manage_channels", "Manage channels", "Create, edit, reorder and delete channels and categories"],
  ["manage_roles", "Manage roles", "Create, edit and delete custom roles, and assign them"],
  ["kick_members", "Remove members", "Kick members from the community"],
  ["ban_members", "Ban members", "Ban and unban members"],
  ["manage_invites", "Manage invites", "View and revoke any member's invites"],
  ["post_announcements", "Post in announcements", "Post in announcement and read-only channels"],
  ["edit_any_message", "Edit any message", "Edit other people's messages (otherwise only your own)"],
  ["delete_any_message", "Delete any message", "Delete other people's messages (otherwise only your own)"],
];

function openSettings(tab) {
  const { sp } = current();
  if (!sp) return;
  const admin = hasPerm(sp, "manage_community") || hasPerm(sp, "manage_channels");
  const tabs = [
    ["overview", "Overview"],
    ...(hasPerm(sp, "manage_channels") ? [["channels", "Channels"]] : []),
    ["members", "Members"],
    ...(hasPerm(sp, "manage_roles") ? [["roles", "Roles"]] : []),
    ...(hasPerm(sp, "ban_members") ? [["bans", "Bans"]] : []),
    ["invites", "Invites"],
  ];
  if (!tabs.some(([k]) => k === tab)) tab = "overview";
  $("#set-title").textContent = `${sp.name}: settings`;
  $("#set-tabs").innerHTML = tabs.map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === tab ? "on" : ""}">${l}</button>`).join("");
  if (!$("#settings").open) $("#settings").showModal();
  ({ overview: tabOverview, channels: tabChannels, members: tabMembers, roles: tabRoles, bans: tabBans, invites: tabInvites })[tab](sp, admin);
}
$("#set-close").onclick = () => $("#settings").close();
$("#set-tabs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) openSettings(b.dataset.tab); };
async function after(tab, fn) {
  try { await fn(); await loadState(); if (current().sp) openSettings(tab); else $("#settings").close(); }
  catch (e) { toast(e.message, true); }
}

function tabOverview(sp) {
  const body = $("#set-body");
  const owner = sp.your_role === "owner";
  const canEdit = hasPerm(sp, "manage_community");
  body.innerHTML = `<div class="row row-top">
      <div class="icon-preview">${iconHTML(sp)}</div>
      <div class="flex-1">
        <label>Name<input id="s-name" maxlength="64" value="${esc(sp.name)}" ${canEdit ? "" : "disabled"}></label>
        <label>Description<textarea id="s-desc" class="desc" maxlength="500" ${canEdit ? "" : "disabled"}>${esc(sp.description || "")}</textarea></label>
      </div></div>
    ${canEdit ? `<div class="s-banner"><span class="cc-banner tone0">${bannerHTML(sp)}</span><div><b>Banner</b><p class="muted">Shown on your community's card on everyone's home page. A wide picture works best (up to 512 KiB).</p>
      <div class="row"><button type="button" class="ghost" id="s-banner">Change banner…</button>${sp.has_banner ? '<button type="button" class="ghost" id="s-banner-rm">Remove banner</button>' : ""}</div></div></div>` : ""}
    ${canEdit ? `<div class="row end"><button type="button" class="ghost" id="s-icon">Change icon…</button>${sp.has_icon ? '<button type="button" class="ghost" id="s-icon-rm">Remove icon</button>' : ""}<button type="button" class="primary" id="s-save">Save</button></div>` : ""}
    <p class="muted mt-md">Community names, descriptions, icons, banners, channel names and topics are visible to the server. Messages are not.</p>
    <div class="row end mt-md">
      ${owner ? '<button type="button" class="danger" id="s-delete">Delete community…</button>' : '<button type="button" class="danger" id="s-leave">Leave community</button>'}
    </div>`;
  if (canEdit) {
    const preserveOverview = async (fn) => {
      const n = $("#s-name")?.value, d = $("#s-desc")?.value;
      const dirtyN = n !== undefined && n !== sp.name, dirtyD = d !== undefined && d !== (sp.description || "");
      await after("overview", fn);
      if (dirtyN && $("#s-name")) $("#s-name").value = n;
      if (dirtyD && $("#s-desc")) $("#s-desc").value = d;
    };
    $("#s-save").onclick = () => after("overview", () => manage("PATCH", `/v1/communities/${sp.id}`, { name: $("#s-name").value, description: $("#s-desc").value }));
    $("#s-icon").onclick = () => $("#icon-file").click();
    $("#icon-file").onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f) return;
      if (f.size > 256 * 1024) return toast("Icons can be at most 256 KiB", true);
      const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(f); });
      forgetIcon(sp);
      preserveOverview(() => api("/api/icon", { server: sp.server, community: sp.id, data }));
    };
    $("#s-banner").onclick = () => $("#banner-file").click();
    $("#banner-file").onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f) return;
      if (f.size > 512 * 1024) return toast("Banners can be at most 512 KiB", true);
      const data = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(f); });
      forgetBanner(sp);
      preserveOverview(() => api("/api/banner", { server: sp.server, community: sp.id, data }));
    };
    const brm = $("#s-banner-rm");
    if (brm) brm.onclick = () => { forgetBanner(sp); preserveOverview(() => manage("DELETE", `/v1/communities/${sp.id}/banner`)); };
    const rm = $("#s-icon-rm");
    if (rm) rm.onclick = () => { forgetIcon(sp); after("overview", () => manage("DELETE", `/v1/communities/${sp.id}/icon`)); };
  }
  const del = $("#s-delete");
  if (del) del.onclick = () => deleteServer(sp);
  const leave = $("#s-leave");
  if (leave) leave.onclick = () => leaveServer(sp);
}

// Leaving or deleting a community, from its settings or its right-click menu.
async function leaveServer(sp) {
  if (sp.your_role === "owner") return toast("You own this community: make someone else the owner first (Community settings → Members), or delete it.", true);
  if (!(await confirmBox(`Leave "${sp.name}"? You'll need a new invite to come back.`, "Leave community"))) return;
  await endServer(sp, "DELETE", `/v1/communities/${sp.id}/members/${encodeURIComponent(sp.me)}`, `You left ${sp.name}.`);
}
async function deleteServer(sp) {
  if (!(await confirmBox(`This deletes "${sp.name}", its channels and all their messages for everyone.`, "Delete community", sp.name))) return;
  await endServer(sp, "DELETE", `/v1/communities/${sp.id}`, `${sp.name} was deleted.`);
}
async function endServer(sp, method, path, done) {
  try {
    if (voice.call && voice.call.server === sp.server && sp.channels.some((c) => c.id === voice.call.channel)) await callAction("leave");
    await api("/api/manage", { server: sp.server, method, path });
    if ($("#settings").open) $("#settings").close();
    forgetIcon(sp);
    if (state.sel.community === sp.id) state.sel = { server: "", community: "", channel: "" };
    toast(done);
    await loadState();
  } catch (e) { toast(e.message, true); }
}

// Right-click a community for its menu.
document.addEventListener("contextmenu", (e) => {
  const b = e.target.closest(".srv[data-community]");
  if (!b) { if (!e.target.closest("[data-ctx-list], [data-ctx-msg]")) $("#srv-menu").classList.add("hidden"); return; }
  e.preventDefault();
  const sp = communities().find((s) => s.server === b.dataset.server && s.id === b.dataset.community);
  if (!sp) return;
  const owner = sp.your_role === "owner";
  const items = `<div class="menu-title">${esc(sp.name)}<small>${esc(sp.server.replace(/^https?:\/\//, ""))}</small></div>
    <button type="button" data-srv="invite">Invite people</button>
    <button type="button" data-srv="settings">Community settings</button>
    <hr>
    ${owner ? '<button type="button" class="danger-text" data-srv="delete">Delete community…</button><small class="menu-note">You own it: to leave, make someone else the owner first.</small>'
      : '<button type="button" class="danger-text" data-srv="leave">Leave community</button>'}`;
  showCtxMenu(e, items, async (btn) => {
    const act = btn.dataset.srv;
    if (!act) return;
    if (act === "leave") return leaveServer(sp);
    if (act === "delete") return deleteServer(sp);
    // Invite and settings act on the selected community: select this one first.
    state.sel = { server: sp.server, community: sp.id, channel: "" };
    await loadState();
    if (act === "invite") inviteDialog();
    else openSettings("overview");
  });
});
document.addEventListener("click", (e) => { if (!e.target.closest("#srv-menu")) $("#srv-menu").classList.add("hidden"); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#srv-menu").classList.add("hidden"); });

function tabChannels(sp) {
  const cats = sp.categories || [];
  const chans = sp.channels;
  const catHTML = cats.length
    ? `<h4>Categories</h4>` + cats.map((c, i) => `<div class="set-row" data-cat-row="${esc(c.id)}">
        <div class="grow"><b>${esc(c.name)}</b></div>
        <button type="button" data-cat-act="up" ${i ? "" : "disabled"} title="Move category up">↑</button>
        <button type="button" data-cat-act="down" ${i < cats.length - 1 ? "" : "disabled"} title="Move category down">↓</button>
        <button type="button" class="danger" data-cat-act="delete">Delete</button></div>`).join("")
    : "";
  $("#set-body").innerHTML = catHTML
    + (cats.length ? "<h4>Channels</h4>" : "")
    + chans.map((c, i) => `<div class="set-row" data-ch="${esc(c.id)}">
      <div class="grow"><input data-f="name" maxlength="64" value="${esc(c.name)}"><input data-f="topic" maxlength="300" placeholder="Topic (optional)" value="${esc(c.topic || "")}" class="mt-xs"></div>
      <button type="button" data-ch-act="up" ${i ? "" : "disabled"} title="Move up">↑</button>
      <button type="button" data-ch-act="down" ${i < chans.length - 1 ? "" : "disabled"} title="Move down">↓</button>
      <button type="button" data-ch-act="save">Save</button>
      <button type="button" class="danger" data-ch-act="delete" ${chans.length > 1 ? "" : "disabled"}>Delete</button></div>`).join("")
    + `<div class="row end"><button type="button" class="ghost" id="set-new-cat">New category</button><button type="button" class="primary" data-act="channel">New channel</button></div>`;
  $("#set-new-cat").onclick = () => categoryDialog();
  $("#set-body").onclick = async (e) => {
    const cb = e.target.closest("[data-cat-act]");
    if (cb) {
      const id = cb.closest("[data-cat-row]").dataset.catRow;
      const act = cb.dataset.catAct;
      if (act === "delete") {
        if (!(await confirmBox("Delete this category? Its channels stay, without a category.", "Delete category"))) return;
        return after("channels", () => manage("DELETE", `/v1/categories/${id}`));
      }
      const order = cats.map((c) => c.id);
      const i = order.indexOf(id), j = act === "up" ? i - 1 : i + 1;
      [order[i], order[j]] = [order[j], order[i]];
      return after("channels", () => manage("PUT", `/v1/communities/${sp.id}/category-order`, { categories: order }));
    }
    const b = e.target.closest("[data-ch-act]");
    if (!b) return;
    const row = b.closest("[data-ch]");
    const id = row.dataset.ch;
    const act = b.dataset.chAct;
    if (act === "save") return after("channels", () => manage("PATCH", `/v1/channels/${id}`, { name: row.querySelector('[data-f="name"]').value, topic: row.querySelector('[data-f="topic"]').value }));
    if (act === "delete") {
      if (!(await confirmBox("Delete this channel and all its messages for everyone?", "Delete channel"))) return;
      return after("channels", () => manage("DELETE", `/v1/channels/${id}`));
    }
    const order = chans.map((c) => c.id);
    const i = order.indexOf(id), j = act === "up" ? i - 1 : i + 1;
    [order[i], order[j]] = [order[j], order[i]];
    after("channels", () => manage("PUT", `/v1/communities/${sp.id}/channel-order`, { channels: order }));
  };
}

function tabRoles(sp) {
  const owner = sp.your_role === "owner";
  const roles = sp.roles || [
    { name: "owner", color: "", builtin: true, permissions: Object.fromEntries(PERM_LABELS.map(([k]) => [k, true])) },
    { name: "admin", color: "", builtin: true, permissions: Object.fromEntries(PERM_LABELS.map(([k]) => [k, true])) },
    { name: "member", color: "", builtin: true, permissions: {} },
  ];
  const editRoleDialog = (role) => {
    const isNew = !role;
    const r = role || { name: "", color: "", builtin: false, permissions: {} };
    const canName = !r.builtin;
    const checks = PERM_LABELS.map(([k, label, hint]) => {
      const disabled = (!owner && k === "manage_roles") ? "disabled" : "";
      return `<label class="pick" title="${esc(hint)}"><input type="checkbox" name="perm_${k}" ${r.permissions?.[k] ? "checked" : ""} ${disabled}><span><b>${esc(label)}</b><br><small class="muted">${esc(hint)}</small></span></label>`;
    }).join("");
    ask(isNew ? "New role" : `Edit role: ${r.name}`, `
      <label>Role name<input name="name" maxlength="32" value="${esc(r.name)}" ${canName ? "required" : "disabled"} placeholder="e.g. moderator"></label>
      <label>Colour (optional)<input name="color" type="text" maxlength="7" value="${esc(r.color || "")}" placeholder="#7c5cff"></label>
      <h4>Permissions</h4><div class="pick-list">${checks}</div>
    `, isNew ? "Create" : "Save", async (f) => {
      const permissions = {};
      for (const [k] of PERM_LABELS) permissions[k] = !!f.get("perm_" + k);
      const color = String(f.get("color") || "").trim();
      if (isNew) {
        await after("roles", () => manage("POST", `/v1/communities/${sp.id}/roles`, { name: f.get("name"), color, permissions }));
      } else {
        const body = { color, permissions };
        if (canName) body.new_name = f.get("name");
        await after("roles", () => manage("PATCH", `/v1/communities/${sp.id}/roles/${encodeURIComponent(r.name)}`, body));
      }
    });
  };
  $("#set-body").innerHTML = `<p class="muted">Roles control what members can do. Users can only edit or delete their own messages unless their role allows otherwise.</p>`
    + roles.map((r) => {
      const enabledCount = PERM_LABELS.filter(([k]) => r.permissions?.[k]).length;
      const canEdit = r.name !== "owner" && (r.name !== "admin" || owner);
      return `<div class="set-row" data-role="${esc(r.name)}">
        <div class="grow"><b ${r.color ? `data-color="${esc(r.color)}"` : ""}>${esc(r.name)}</b> ${r.builtin ? '<small class="muted">(built-in)</small>' : ""}<br><small class="muted">${r.name === "owner" ? "All permissions" : `${enabledCount} of ${PERM_LABELS.length} permissions`}</small></div>
        ${canEdit ? '<button type="button" data-r-act="edit">Edit…</button>' : ""}
        ${!r.builtin ? '<button type="button" class="danger" data-r-act="delete">Delete</button>' : ""}
      </div>`;
    }).join("")
    + `<div class="row end"><button type="button" class="primary" id="new-role">New role</button></div>`;
  $("#new-role").onclick = () => editRoleDialog(null);
  $("#set-body").onclick = async (e) => {
    const b = e.target.closest("[data-r-act]");
    if (!b) return;
    const name = b.closest("[data-role]").dataset.role;
    const r = roles.find((x) => x.name === name);
    if (b.dataset.rAct === "edit" && r) editRoleDialog(r);
    if (b.dataset.rAct === "delete" && (await confirmBox(`Delete role "${name}"? Members with this role will become members.`, "Delete role"))) {
      after("roles", () => manage("DELETE", `/v1/communities/${sp.id}/roles/${encodeURIComponent(name)}`));
    }
  };
}

function tabMembers(sp) {
  const owner = sp.your_role === "owner";
  const canRoles = hasPerm(sp, "manage_roles");
  const canKick = hasPerm(sp, "kick_members");
  const canBan = hasPerm(sp, "ban_members");
  const roles = sp.roles || [{ name: "owner" }, { name: "admin" }, { name: "member" }];
  const roleMap = new Map(roles.map((r, i) => [r.name, { ...r, idx: i }]));
  const assignable = roles.filter((r) => r.name !== "owner" && (r.name !== "admin" || owner));
  const list = [...sp.members].sort((a, b) => (roleMap.get(a.role)?.idx ?? 99) - (roleMap.get(b.role)?.idx ?? 99) || a.username.localeCompare(b.username));
  $("#set-body").innerHTML = list.map((m) => {
    const me = m.username === sp.me;
    const canAssign = canRoles && !me && m.role !== "owner" && (m.role !== "admin" || owner);
    const canMod = !me && (owner || (m.role !== "owner" && m.role !== "admin"));
    const rc = roleMap.get(m.role)?.color;
    return `<div class="set-row" data-user="${esc(m.username)}"><div class="grow"><b>${esc(m.username)}</b> ${me ? "<small>(you)</small>" : ""}<br><small><span ${rc ? `data-color="${esc(rc)}"` : ""}>${esc(m.role)}</span> · ${m.devices.length} device${m.devices.length === 1 ? "" : "s"}</small></div>
      ${canAssign ? `<select data-m-act="role">${assignable.map((r) => `<option value="${esc(r.name)}" ${m.role === r.name ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select>` : ""}
      ${owner && !me && m.role !== "owner" ? '<button type="button" data-m-act="transfer">Make owner…</button>' : ""}
      ${canMod && canKick ? '<button type="button" data-m-act="kick">Remove</button>' : ""}
      ${canMod && canBan ? '<button type="button" class="danger" data-m-act="ban">Ban</button>' : ""}</div>`;
  }).join("");
  $("#set-body").onchange = (e) => {
    const sel = e.target.closest('[data-m-act="role"]');
    if (!sel) return;
    const u = sel.closest("[data-user]").dataset.user;
    after("members", () => manage("PUT", `/v1/communities/${sp.id}/members/${encodeURIComponent(u)}/role`, { role: sel.value }));
  };
  $("#set-body").onclick = async (e) => {
    const b = e.target.closest("[data-m-act]");
    if (!b || b.tagName === "SELECT") return;
    const u = b.closest("[data-user]").dataset.user;
    const path = `/v1/communities/${sp.id}/members/${encodeURIComponent(u)}`;
    const act = b.dataset.mAct;
    if (act === "kick" && (await confirmBox(`Remove ${u} from the community? They can rejoin with an invite.`, "Remove"))) after("members", () => manage("DELETE", path));
    if (act === "ban" && (await confirmBox(`Ban ${u}? They're removed and can't rejoin until unbanned.`, "Ban"))) after("members", () => manage("DELETE", path + "?ban=true"));
    if (act === "transfer" && (await confirmBox(`Make ${u} the owner? You'll become an admin.`, "Make owner", u))) after("members", () => manage("POST", `/v1/communities/${sp.id}/transfer`, { username: u }));
  };
}

async function tabBans(sp) {
  const body = $("#set-body");
  body.innerHTML = '<p class="muted">Loading…</p>';
  try {
    const { bans } = await manage("GET", `/v1/communities/${sp.id}/bans`);
    body.innerHTML = bans.length ? bans.map((u) => `<div class="set-row" data-user="${esc(u)}"><div class="grow">${esc(u)}</div><button type="button" data-unban>Unban</button></div>`).join("") : '<p class="muted">Nobody is banned.</p>';
    body.onclick = (e) => {
      const b = e.target.closest("[data-unban]");
      if (b) after("bans", () => manage("DELETE", `/v1/communities/${sp.id}/bans/${encodeURIComponent(b.closest("[data-user]").dataset.user)}`));
    };
  } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

async function tabInvites(sp) {
  const body = $("#set-body");
  body.innerHTML = '<p class="muted">Loading…</p>';
  try {
    const { invites } = await manage("GET", `/v1/communities/${sp.id}/invites`);
    body.innerHTML = `<p class="muted">The server keeps only a scrambled copy of each code, so links can't be shown again. Revoke ones you no longer want.</p>`
      + (invites.length ? invites.map((i) => `<div class="set-row" data-inv="${esc(i.id)}"><div class="grow">Invite <code>${esc(i.id.slice(0, 6))}</code> by ${esc(i.created_by)}<br><small>${i.uses} of ${i.max_uses} uses · expires ${esc(fmtDate(i.expires))}</small></div><button type="button" class="danger" data-revoke>Revoke</button></div>`).join("") : '<p class="muted">No active invites.</p>')
      + `<div class="row end"><button type="button" class="primary" data-act="invite">New invite</button></div>`;
    body.onclick = (e) => {
      const b = e.target.closest("[data-revoke]");
      if (b) after("invites", () => manage("DELETE", `/v1/communities/${sp.id}/invites/${b.closest("[data-inv]").dataset.inv}`));
    };
  } catch (e) { body.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

// ---------- dialogs ----------
function ask(title, body, okText, onOk) {
  $("#dlg-title").textContent = title;
  $("#dlg-body").innerHTML = body;
  applyColors($("#dlg-body"));
  $("#dlg-err").textContent = "";
  $("#dlg-ok").textContent = okText || "OK";
  $("#dlg-ok").classList.toggle("hidden", !onOk);
  $("#dlg-cancel").textContent = onOk ? "Cancel" : "Close";
  $("#dlg-form").onsubmit = async (e) => {
    e.preventDefault();
    if (!onOk) return $("#dlg").close();
    $("#dlg-ok").disabled = true;
    try { if ((await onOk(new FormData($("#dlg-form")))) !== false) $("#dlg").close(); }
    catch (err) { $("#dlg-err").textContent = err.message; }
    $("#dlg-ok").disabled = false;
  };
  $("#dlg").showModal();
  const first = $("#dlg-body input");
  if (first) first.focus();
}
$("#dlg-cancel").onclick = () => $("#dlg").close();
function enableBackdropClose(dlg) {
  let downOutside = false;
  const isOutside = (e) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dlg.addEventListener("pointerdown", (e) => { downOutside = e.target === dlg && isOutside(e); });
  dlg.addEventListener("click", (e) => {
    if (downOutside && e.target === dlg && isOutside(e)) dlg.close();
    downOutside = false;
  });
}
enableBackdropClose($("#dlg"));
enableBackdropClose($("#settings"));

function joinDialog() {
  ask("Join a community", `<label>Invite link<input name="link" placeholder="beacon.yourdomain.com/join/…" autocomplete="off" spellcheck="false" required></label>
    <label>Your username on that server <span class="muted">(only the first time)</span><input name="username" autocomplete="off" spellcheck="false" placeholder="2 to 32: a-z 0-9 _ . -"></label>`,
    "Join", async (f) => {
      const r = await api("/api/join", { link: f.get("link"), username: f.get("username") || null });
      state.sel = { server: r.server, community: r.community, channel: "" };
      await loadState();
    });
}

// On a PC with your restored identity: get back into the account you had on a server, with no approval needed.
function reconnectDialog() {
  ask("Reconnect to a server", `<p class="muted">If you restored your identity from its recovery phrase, this brings this PC back into your account on a server you were already on. Your username there is kept.</p>
    <label>Server's domain<input name="server" placeholder="beacon.yourdomain.com" autocomplete="off" spellcheck="false" required></label>
    <label>Code from the server's admin <span class="muted">(only if you lost your old identity completely; the admin can give you one, and everyone in the community will see your identity changed)</span><input name="code" autocomplete="off" spellcheck="false"></label>`, "Reconnect", async (f) => {
      const code = String(f.get("code") || "").trim();
      const r = await api(code ? "/api/reconnect" : "/api/recover", code ? { server: String(f.get("server")), code } : { server: String(f.get("server")) });
      await loadState();
      toast(`Back in as @${r.username}. Your channels appear as other members' apps add this PC; older messages stay on your old PC.`);
    });
}

function setupDialog() {
  ask("Set up a new server", `<p class="muted">After starting a Beacon server (see the README), its log shows a one-time setup code. The first account becomes the server's admin.</p>
    <label>Server's domain<input name="server" placeholder="beacon.yourdomain.com" autocomplete="off" spellcheck="false" required></label>
    <label>Setup code<input name="code" autocomplete="off" required></label>
    <label>Your username<input name="username" autocomplete="off" spellcheck="false" required></label>`,
    "Set up", async (f) => {
      const r = await api("/api/setup", { server: f.get("server"), code: f.get("code"), username: f.get("username") });
      await loadState();
      newServerDialog(r.server);
    });
}

// ---------- guided server setup ----------
// A page (not a dialog) that walks through running a Beacon server, on this device or another one, then
// signing in as its admin and making the first community. It only explains and checks: nothing is
// downloaded or started for you.
const copyBtn = (text) => `<button type="button" class="ghost copy" data-copy="${esc(text)}">Copy</button>`;
const cmd = (text) => `<div class="cmd"><code>${esc(text)}</code>${copyBtn(text)}</div>`;
function setupDialog() { if ($("#dlg").open) $("#dlg").close(); state.wizard = { step: "where" }; state.home = true; render(); }
function renderWizard() {
  const w = state.wizard;
  const here = w.where === "here";
  const order = ["where", ...(here ? ["reach"] : []), "run", "connect", "done"];
  const labels = { where: "Where", reach: "Who", run: "Run it", connect: "Connect", done: "First community" };
  const i = order.indexOf(w.step);
  const steps = `<ol class="wiz-steps">${order.map((k, n) => `<li class="${n < i ? "past" : n === i ? "now" : ""}"><span>${n < i ? ic("check") : n + 1}</span>${labels[k]}</li>`).join("")}</ol>`;
  const nav = (back, next, nextLabel = "Continue") => `<div class="row end wiz-nav">${back ? `<button type="button" class="ghost" data-wiz="${back}">Back</button>` : ""}${next ? `<button type="button" class="primary" data-wiz="${next}">${nextLabel}</button>` : ""}</div>`;
  let body = "";
  if (w.step === "where") {
    body = `<h2>Where will the server run?</h2><p class="muted">A server is the program that passes your community's encrypted messages along. It never sees what's in them.</p>
      <div class="wiz-choices">
        <button type="button" class="wiz-choice" data-wiz-where="here"><span class="card-ic">${ic("gamepad")}</span><b>On this device</b><small>Simplest to start. It only works while this computer is on and online.</small></button>
        <button type="button" class="wiz-choice" data-wiz-where="other"><span class="card-ic">${ic("stream")}</span><b>On another device</b><small>A home server, NAS, Raspberry Pi or rented server that stays on all the time.</small></button>
      </div>
      <div class="row end wiz-nav"><button type="button" class="ghost" data-wiz="exit">Cancel</button></div>`;
  } else if (w.step === "reach") {
    body = `<h2>Who will use it?</h2>
      <div class="wiz-choices">
        <button type="button" class="wiz-choice ${w.reach === "local" ? "on" : ""}" data-wiz-reach="local"><span class="card-ic">${ic("home")}</span><b>Just me, to try it out</b><small>Only this computer can reach it. Nothing to set up on your router or with a domain.</small></button>
        <button type="button" class="wiz-choice ${w.reach === "net" ? "on" : ""}" data-wiz-reach="net"><span class="card-ic">${ic("users")}</span><b>Me and my friends</b><small>Needs a domain name, and a way to reach this computer from the internet.</small></button>
      </div>${nav("where", null)}`;
  } else if (w.step === "run") {
    const local = here && w.reach === "local";
    const where = here ? "on this computer" : "on the other device";
    body = `<h2>${local ? "Start a server on this computer" : `Start the server ${where}`}</h2>` + (local ? `
      <p class="muted">Beacon can run a small server for you, reachable only from this computer (it can't be reached from the internet). It's the same server program friends would use, and your data stays in Beacon's own folder. Voice calls are off in this mode.</p>
      <p class="err" id="wiz-err"></p>
      <div class="row end wiz-nav"><button type="button" class="ghost" data-wiz="reach">Back</button><button type="button" class="primary" id="wiz-start">Start it for me</button></div>` : `
      <p class="muted">You need Docker on ${here ? "this computer" : "that device"}. Copy the <b>beacon</b> folder (it holds <code>compose.yml</code>) there, open a terminal in it, and run, with your own domain:</p>
      ${cmd("BEACON_DOMAIN=beacon.yourdomain.com docker compose up -d")}
      ${cmd("docker compose logs beacon")}
      <p class="muted">The second command shows the <b>one-time setup code</b>; copy it.</p>
      <div class="wiz-note"><b>Make it reachable.</b> Point your domain at ${here ? "this computer" : "that device"} and forward the ports the compose file opens on your router. If you use a reverse proxy or a Cloudflare Tunnel instead, the README has a variant (<code>compose.proxy.yml</code>). ${here ? "Friends can only join while this computer is on." : ""}</div>
      <div class="wiz-note"><b>Voice and video</b> travel over UDP: forward port 7881 and set <code>BEACON_MEDIA_ADDR</code> (see the README). Text chat works without it.</div>` ) + (local ? "" : nav(here ? "reach" : "where", "connect"));
  } else if (w.step === "connect") {
    const local = here && w.reach === "local";
    body = `<h2>Connect and create your admin account</h2>
      <form id="wiz-form" class="stack">
        <label>Server address<div class="row"><input name="server" autocomplete="off" spellcheck="false" required value="${esc(w.server || (local ? "localhost:8080" : ""))}" placeholder="beacon.yourdomain.com"><button type="button" class="ghost" id="wiz-check">Check</button></div></label>
        <p class="muted" id="wiz-probe"></p>
        <label>Setup code<input name="code" autocomplete="off" required value="${esc(w.code || "")}" placeholder="From the server's output"></label>
        <label>Your username on this server<input name="username" autocomplete="off" spellcheck="false" value="${esc(state.identity?.username || "")}" placeholder="2 to 32: a-z 0-9 _ . -"></label>
        <p class="err" id="wiz-err"></p>
        <div class="row end wiz-nav"><button type="button" class="ghost" data-wiz="run">Back</button><button class="primary">Create account</button></div>
      </form>`;
  } else {
    body = `<h2>You're set up. Make your first community</h2>
      <form id="wiz-first" class="stack"><label>Community name<input name="name" maxlength="64" required placeholder="Friday raids" autocomplete="off"></label>
        <p class="muted">You can add an icon and a banner afterwards, in the community's settings.</p>
        <p class="err" id="wiz-err"></p>
        <div class="row end wiz-nav"><button type="button" class="ghost" data-wiz="exit">Skip for now</button><button class="primary">Create community</button></div></form>`;
  }
  $("#chat").innerHTML = `<div class="home-page wizard"><button type="button" class="ghost wiz-exit" data-wiz="exit">${ic("close")} Exit setup</button>${steps}<div class="wiz-body">${body}</div></div>`;
  const start = $("#wiz-start");
  if (start) start.onclick = async () => {
    start.disabled = true;
    try {
      const r = await api("/api/local-server", {});
      w.server = r.server;
      w.code = r.code || "";
      w.step = "connect";
      renderWizard();
    } catch (err) { $("#wiz-err").textContent = err.message; start.disabled = false; }
  };
  const form = $("#wiz-form");
  if (form) {
    const probe = async () => {
      const server = new FormData(form).get("server");
      w.server = server;
      $("#wiz-probe").className = "muted";
      $("#wiz-probe").textContent = "Checking…";
      try { const r = await api("/api/probe", { server }); $("#wiz-probe").className = "ok"; $("#wiz-probe").textContent = `Found a Beacon server at ${r.server.replace(/^https?:\/\//, "")}.`; return true; }
      catch (e) { $("#wiz-probe").className = "err"; $("#wiz-probe").textContent = e.message; return false; }
    };
    $("#wiz-check").onclick = probe;
    form.elements.server.addEventListener("input", () => { $("#wiz-probe").textContent = ""; $("#wiz-probe").className = "muted"; });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      try {
        const r = await api("/api/setup", { server: f.get("server"), code: f.get("code"), username: f.get("username") });
        w.server = r.server;
        w.step = "done";
        await loadState();
        render();
      } catch (err) { $("#wiz-err").textContent = err.message; }
    };
  }
  const first = $("#wiz-first");
  if (first) first.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api("/api/communities", { server: w.server, name: new FormData(first).get("name") });
      state.wizard = null;
      state.home = false;
      state.sel = { server: w.server, community: r.community, channel: "" };
      await loadState();
    } catch (err) { $("#wiz-err").textContent = err.message; }
  };
}
document.addEventListener("click", (e) => {
  const w = state.wizard;
  if (!w) return;
  const copy = e.target.closest("[data-copy]");
  if (copy) { navigator.clipboard?.writeText(copy.dataset.copy).then(() => toast("Copied"), () => toast("Press Ctrl+C to copy")); return; }
  const where = e.target.closest("[data-wiz-where]");
  if (where) { w.where = where.dataset.wizWhere; w.step = w.where === "here" ? "reach" : "run"; return renderWizard(); }
  const reach = e.target.closest("[data-wiz-reach]");
  if (reach) { w.reach = reach.dataset.wizReach; w.step = "run"; return renderWizard(); }
  const go = e.target.closest("[data-wiz]");
  if (go) { if (go.dataset.wiz === "exit") { state.wizard = null; return render(); } w.step = go.dataset.wiz; renderWizard(); }
});

function newServerDialog(server) {
  ask("Create a community", `<label>Name<input name="name" maxlength="64" required placeholder="Friday raids"></label>`, "Create", async (f) => {
    const r = await api("/api/communities", { server, name: f.get("name") });
    state.sel = { server, community: r.community, channel: "" };
    await loadState();
  });
}

function addDialog() {
  const servers = state.servers.map((h) => h.url);
  ask("Communities", `<div class="choices">
      <button type="button" class="primary" data-act="join">Join a community with an invite</button>
      ${servers.map((h) => `<button type="button" class="ghost" data-act="create" data-server="${esc(h)}">Create a community on <b>${esc(h.replace(/^https?:\/\//, ""))}</b></button>`).join("")}
      <button type="button" class="ghost" data-act="pair">Sign in with another device…</button>
      <button type="button" class="ghost" data-act="setup">Set up a new server…</button></div>`, null, null);
}

async function inviteDialog() {
  const { sp } = current();
  let link = "";
  try { link = (await api("/api/invites", { server: sp.server, community: sp.id, max_uses: 5 })).link; } catch (e) { return toast(e.message, true); }
  ask(`Invite people to ${sp.name}`, `<label>Invite link <span class="muted">(5 uses, 7 days)</span>
      <div class="row"><input id="inv-link" readonly value="${esc(link)}"><button type="button" id="inv-copy">Copy</button></div></label>
      <label>Or invite a friend from Lodestone</label><div class="friends" id="friends"><p class="muted">Loading your friends…</p></div>`, null, null);
  $("#inv-copy").onclick = () => { const i = $("#inv-link"); i.select(); navigator.clipboard?.writeText(i.value).then(() => toast("Link copied"), () => toast("Press Ctrl+C to copy")); };
  const box = $("#friends");
  if (!state.bridge) {
    box.innerHTML = `<p class="muted">Install Lodestone and open Beacon from it to invite Steam and Epic friends directly.</p>`;
  } else {
    try {
      const { friends } = await api("/api/friends");
      box.innerHTML = friends.length ? friends.map((f) => `<div class="friend">${f.avatar ? `<img src="${esc(f.avatar)}" alt="">` : ""}<span title="${esc(f.store)}">${esc(f.name)} <small class="muted">${esc(f.store)}</small></span>
      <button type="button" data-friend="${esc(f.id)}" data-store="${esc(f.store)}">Invite</button></div>`).join("") : '<p class="muted">No friends found in Lodestone.</p>';
    } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  // Step 1: make the invite and show the message. Step 2 (a click): copy it, then open their chat.
  // Stores' chats can't be filled in by other apps, so you paste it there yourself.
  box.onclick = async (e) => {
    const go = e.target.closest("[data-send]");
    if (go) {
      const text = go.dataset.send;
      const copied = copyText(text);
      try { await api("/api/open-chat", { store: go.dataset.store, id: go.dataset.id, text }); } catch (err) { toast(err.message, true); }
      go.textContent = copied ? "Copied: paste it with Ctrl+V" : "Copy it from the box above";
      toast(go.dataset.store === "steam"
        ? (copied ? "Steam's chat is opening: click its message box and press Ctrl+V to paste the invite." : "Steam's chat is opening: copy the invite from Beacon and paste it there.")
        : "The invite is copied: paste it to your friend.", !copied);
      return;
    }
    const b = e.target.closest("[data-friend]");
    if (!b) return;
    b.disabled = true;
    try {
      const { text } = await api("/api/invite-friend", { server: sp.server, community: sp.id });
      const row = b.closest(".friend");
      const where = b.dataset.store === "steam" ? "Steam chat" : "chat";
      row.insertAdjacentHTML("afterend", `<div class="friend-send"><input readonly value="${esc(text)}">
        <button type="button" class="primary" data-send="${esc(text)}" data-store="${esc(b.dataset.store)}" data-id="${esc(b.dataset.friend)}">Copy and open ${where}</button>
        <small class="muted">Their chat can't be filled in by other apps: after it opens, paste with Ctrl+V.</small></div>`);
      b.textContent = "Ready";
    } catch (err) { b.disabled = false; toast(err.message, true); }
  };
}

function channelDialog(opts = {}) {
  const { sp } = current();
  const under = opts.parent && sp.channels.find((c) => c.id === opts.parent);
  ask(under ? `New child channel of # ${under.name}` : "New channel", `<label>Name<input name="name" maxlength="64" required placeholder="raids"></label>
    <label>Kind<select name="kind"><option value="text">Text: messages, files, reactions</option><option value="forum">Forum: posts with titles, each with its own replies</option><option value="announcement">Announcement: only admins post, everyone reads</option><option value="media">Media: a gallery of pictures and files</option><option value="voice">Voice: calls (end-to-end encrypted)</option>${rehearsalEnabled() ? '<option value="rehearsal">Rehearsal: low-latency music room (test builds)</option>' : ""}</select></label>
    ${under ? "" : `<label>Category<select name="category">${catOptions(sp, opts.category)}</select></label>`}
    ${readFields(sp, null)}`, "Create", async (f) => {
    const kind = f.get("kind");
    const priv = f.get("read") === "some";
    const r = await api("/api/channels", { server: sp.server, community: sp.id, name: f.get("name"), kind, private: priv, share_history: !isCallKind(kind) && f.get("share_history") === "on", access: priv ? f.getAll("who") : [] });
    const place = under ? { parent: under.id } : f.get("category") ? { category: f.get("category") } : null;
    if (place) await manage("PATCH", `/v1/channels/${r.channel}`, place);
    if (!isCallKind(kind)) state.sel.channel = r.channel;
    await loadState();
  });
  const kindSel = $("#dlg select[name='kind']");
  const syncKindUI = () => {
    const isCall = isCallKind(kindSel?.value);
    const sh = $("#dlg input[name='share_history']")?.closest(".check");
    if (sh) sh.classList.toggle("hidden", isCall);
    const shNote = sh?.nextElementSibling;
    if (shNote?.classList.contains("muted")) shNote.classList.toggle("hidden", isCall);
  };
  if (kindSel) { kindSel.onchange = syncKindUI; syncKindUI(); }
}

document.addEventListener("click", (e) => {
  const s = e.target.closest("[data-community]");
  if (s) { state.wizard = null; state.home = false; state.sel = { server: s.dataset.server, community: s.dataset.community, channel: "" }; return loadState(); }
  if (e.target.closest("#games-btn")) return voice.call ? openHub() : soloGamesDialog();
  if (e.target.closest("[data-join-hub]")) return openHub();
  if (e.target.closest("#home-btn")) { state.home = true; voice.view = false; renderStage(); return render(); }
  const c = e.target.closest("[data-channel]");
  if (c) { state.sel.channel = c.dataset.channel; voice.view = false; clearMentions(state.sel.server, c.dataset.channel); renderStage(); return render(); }
  const v = e.target.closest("[data-voice]");
  if (v) return joinVoice(v.dataset.voice);
  const w = e.target.closest("[data-watch]");
  if (w) return watchShare(Number(w.dataset.watch), !voice.call?.watching.includes(Number(w.dataset.watch)));
  const js = e.target.closest("[data-join-session]");
  if (js) {
    const [k, ...h] = js.dataset.joinSession.split(":");
    return switchGameSession(k, h.join(":"));
  }
  if (e.target.closest("[data-join-app]")) {
    if (!callApp.kind) return;
    callApp.joined = true;
    callApp.hidden = false;
    voice.view = true;
    renderStage();
    renderVoice();
    return;
  }
  if (e.target.closest("[data-leave-app]")) {
    if (callApp.kind in GAME_TITLES) {
      const k = callApp.kind, h = callApp.host;
      leaveGameSession().then(() => { resetCallApp(); afterGameExit(false); noteGameSession(k, h); renderStage(); renderVoice(); });
      return;
    }
    callApp.joined = false;
    if (callApp.kind === "emu") stopEmuInput();
    renderStage();
    renderVoice();
    return;
  }
  const cb = e.target.closest("[data-call]");
  if (cb) return callAction(cb.dataset.call);
  const ls = e.target.closest("[data-listen]");
  if (ls) { api("/api/open-spotify", { track_id: ls.dataset.listen }).catch((err) => toast(err.message, true)); return; }
  if (e.target.closest("#add-community")) return addDialog();
  const a = e.target.closest("[data-act]");
  if (!a) return;
  ({ join: joinDialog, pair: pairDialog, reconnect: reconnectDialog, setup: setupDialog, invite: inviteDialog, channel: channelDialog, settings: () => openSettings("overview"), create: () => newServerDialog(a.dataset.server) })[a.dataset.act]?.();
});

// ---------- live updates ----------
async function listen() {
  for (;;) {
    try {
      const r = await fetch("/api/events", { headers: { "x-beacon-token": TOKEN } });
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          let ev;
          try { ev = JSON.parse(line); } catch { continue; }
          if (ev.type === "state") { clearTimeout(listen.reload); listen.reload = setTimeout(loadState, 150); }
          else if (ev.type === "voice") setTimeout(pollVoice, 300);
          else if (ev.type === "game-started") gameStarted(ev.title, ev.emulated);
          else if (ev.type === "new_message") {
            const win = dmWinFor(ev.server, ev.channel);
            const winOpen = win && !win.el.classList.contains("min") && document.visibilityState === "visible";
            const inChan = winOpen || (ev.server === state.sel.server && ev.channel === state.sel.channel && !voice.view && !state.home && document.visibilityState === "visible");
            const focused = inChan && document.hasFocus();
            if (!inChan && state.prefs.notify_activity !== false) {
              state.unread = state.unread || {};
              state.unread[`${ev.server}|${ev.channel}`] = true;
              render();
            }
            const mode = state.prefs.notify_desktop || "all";
            if (!focused && mode === "all" && !ev.dm && !ev.mention) {
              const who = profileOf(ev.from, ev.server).name || ev.from;
              const ch = ev.channel_name ? `#${ev.channel_name}` : "Beacon";
              notifyOS(`${who} in ${ch}`, "Sent a new message");
            }
          }
          else if (ev.type === "mention") {
            const win = dmWinFor(ev.server, ev.channel);
            const winOpen = win && !win.el.classList.contains("min") && document.visibilityState === "visible";
            const here = winOpen || (ev.server === state.sel.server && ev.channel === state.sel.channel && !voice.view && !state.home && document.visibilityState === "visible");
            if (here) clearMentions(ev.server, ev.channel);
            else {
              state.mentions[`${ev.server}|${ev.channel}`] = (state.mentions[`${ev.server}|${ev.channel}`] || 0) + 1;
              render();
              const who = profileOf(ev.from, ev.server).name || ev.from;
              toast(ev.dm ? `${who} sent you a direct message` : `${who} mentioned you`);
              if ((state.prefs.notify_desktop || "all") !== "off") {
                notifyOS(ev.dm ? who : `${who} mentioned you`, ev.dm ? "Sent you a direct message" : "");
              }
            }
            if (ev.dm && win) refreshDmWin(win);
            updateTitleCount();
          }
          else if (ev.type === "theme") applyTheme(ev.data);
          else if (ev.type === "call-app") handleCallApp(ev.data);
          else if (ev.type === "profiles") { forgetAvatars(ev.server); loadProfiles(ev.server).then(render); }
          else if (ev.type === "typing") noteTyping(ev.server, ev.channel, ev.username);
          else if (ev.type === "messages") {
            if (ev.server === state.sel.server && ev.channels.includes(state.sel.channel)) loadMessages();
          }
        }
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
}

// ---------- calls ----------
// One call at a time. The call's sound runs in the Beacon program, not in this page; the page shows who's
// there and who's speaking, and holds push-to-talk while it has focus.
const HIDE_NOVIDEO_KEY = "beacon.stage.hideNoVideo";
const voice = { layout: "grid", hideNoVideo: uiStore.get(HIDE_NOVIDEO_KEY) === "1", call: null, audio: null, timer: null, busy: false, ptt: false, view: false, pipStream: false, camsOn: false, lastSpeaker: "", askedSync: "" };
async function pollVoice() {
  try {
    const v = await api("/api/voice");
    voice.call = v.call; voice.audio = v.audio;
    if (!v.call) {
      voice.askedSync = "";
    } else if (v.call.connected && voice.askedSync !== v.call.channel && !callApp.kind) {
      const ch = v.call.channel;
      voice.askedSync = ch;
      const ask = () => {
        if (voice.call?.channel !== ch || callApp.kind) return;
        sendCallApp({ app: "jellyfin", action: "ask-sync" });
        sendCallApp({ app: "youtube", action: "ask-sync" });
      };
      ask();
      setTimeout(ask, 1500);
    }
  } catch { voice.call = null; }
  renderVoice();
  renderStage();
  soundMeter();
  clearTimeout(voice.timer);
  // Fast while in a call (speaking rings) or while the sound settings are open; otherwise not at all.
  if (voice.call || voice.audio?.testing || $("#sound-dlg")) voice.timer = setTimeout(pollVoice, voice.call ? 250 : 120);
}
function renderVoice() {
  const { sp } = current();
  const call = voice.call;
  for (const el of document.querySelectorAll("[data-vc]")) {
    const id = el.dataset.vc;
    const ch = sp?.channels.find((c) => c.id === id);
    const mine = call && call.channel === id && call.server === state.sel.server;
    const people = mine ? call.participants : (ch?.in_call || []).map((u) => ({ username: u }));
    setHTML(el, people.map((p) => {
      const live = p.sharing ? (mine && !p.me ? `<button type="button" class="live ${call.watching.includes(p.slot) ? "on" : ""}" data-watch="${p.slot}" title="${call.watching.includes(p.slot) ? "Stop watching" : "Watch their screen"}">LIVE</button>` : '<span class="live" title="Sharing their screen">LIVE</span>') : "";
      return `<div class="vc-person ${p.speaking ? "speaking" : ""}">${avatarHTML(p.username)}<span class="grow">${esc(profileOf(p.username).name || p.username)}</span>${live}${p.deafened ? '<span title="Deafened">' + ic("headphones-off") + '</span>' : p.muted ? '<span title="Muted">' + ic("mic-off") + '</span>' : ""}</div>`;
    }).join(""));
    el.previousElementSibling?.classList.toggle("on", !!mine);
  }
  const bar = $("#callbar");
  if (!bar) return;
  if (!call) { setHTML(bar, ""); return; }
  const ch = communities().find((x) => x.server === call.server)?.channels.find((c) => c.id === call.channel);
  const trouble = voice.audio?.error;
  const joinAppPill = callApp.kind && !callApp.joined
    ? ` · <button type="button" class="live" data-join-app="1" title="Join ${esc(callAppTitle())}">Join ${esc(callAppTitle())}</button>`
    : "";
  setHTML(bar, `<div class="callbar">
    <div class="call-info"><b class="${call.connected ? "ok" : "wait"}">${call.connected ? "Voice connected" : "Connecting…"}</b><small title="${esc(call.server)}">${ic("volume")} ${esc(ch?.name || "call")}${call.sharing ? ` · sharing ${call.sharing.width}×${call.sharing.height}${call.sharing.sound ? " with sound" : ""}` : ""}${trouble ? ` · <span class="bad">${esc(trouble)}</span>` : ""}${joinAppPill}</small></div>
    <div class="call-btns">
      <button type="button" data-call="mute" class="${call.muted ? "active" : ""}" title="${call.muted ? "Unmute" : "Mute"}">${ic(call.muted ? "mic-off" : "mic")}</button>
      <button type="button" data-call="deafen" class="${call.deafened ? "active" : ""}" title="${call.deafened ? "Undeafen" : "Deafen (hear no one, and mute)"}">${ic(call.deafened ? "headphones-off" : "headphones")}</button>
      <button type="button" data-call="camera" title="Camera" class="${call.camera ? "active share-on" : ""}" title="${call.camera ? "Turn your camera off" : "Turn your camera on"}">${ic(call.camera ? "camera" : "camera-off")}</button>
      ${call.rehearsal ? "" : `<button type="button" data-call="share" title="Share your screen" class="${call.sharing ? "active share-on" : ""}" title="${call.sharing ? "Stop sharing your screen" : "Share your screen"}">${ic("screen")}</button>
      <button type="button" data-call="apps" class="${callApp.kind ? "active share-on" : ""}" title="Call apps (YouTube, Jellyfin, Play Together)">${ic("tv")}</button>`}
      <button type="button" data-call="sound" title="Sound and sharing settings">${ic("settings")}</button>
      <button type="button" data-call="leave" class="leave" title="Leave the call">${ic("call-end")}</button>
    </div></div>`);
}
// Redraw only when something changed: replacing a button between press and release loses the click.
function setHTML(el, html) {
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
  applyColors(el);
}
async function joinVoice(id) {
  const { sp } = current();
  const ch = sp?.channels.find((c) => c.id === id);
  if (!ch) return;
  if (!ch.ready) return toast("This device doesn't have this channel's keys yet; it happens when another member is online.", true);
  if (voice.call && voice.call.channel === id && voice.call.server === sp.server) { voice.view = true; return renderStage(); }
  if (voice.busy) return;
  voice.busy = true;
  toast(`Joining ${ch.name}…`);
  try {
    const v = await api("/api/voice/join", { server: sp.server, channel: id });
    voice.call = v.call; voice.audio = v.audio; voice.view = true;
    toast(`In ${ch.name}. Calls are end-to-end encrypted.`);
  } catch (e) { toast(e.message, true); }
  voice.busy = false;
  pollVoice();
}
async function callAction(act) {
  const c = voice.call;
  if (act === "sound") return soundDialog();
  if (act === "apps") return callAppsDialog();
  if (!c) return;
  try {
    if (act === "share") {
      if (c.sharing) await api("/api/voice/share", { on: false });
      else {
        const { sources } = await api("/api/voice/screens");
        const picked = await pickScreen(sources, voice.preferWindow);
        voice.preferWindow = null;
        if (!picked) return;
        await api("/api/voice/share", { on: true, source: picked.source });
        toast("You're live. People in the call can choose to watch.");
      }
    }
    if (act === "camera") {
      if (!c.camera) toast("Starting your camera… (your desktop may ask to allow it)");
      await api("/api/voice/camera", { on: !c.camera });
      if (!c.camera) { voice.view = true; toast("Your camera is on. People see it with the call open."); }
    }
    if (act === "leave") {
      // Gone from the screen at once; notify other participants of any hosted app before closing the call.
      const me = myCallUsername();
      if (callApp.kind && callApp.host === me && !(callApp.kind in GAME_TITLES)) {
        if (callApp.kind === "emu") stopEmuInput();
        try { await sendCallApp({ app: callApp.kind, action: "stop", host: me }); } catch {}
      }
      await leaveGameSession();
      if (hub.model && hub.host === me) { try { await sendCallApp({ app: "hub", action: "close", host: me, session: me }); } catch {} }
      hubReset();
      voice.call = null; voice.view = false; voice.camsOn = false;
      resetCallApp();
      renderVoice(); renderStage();
      await api("/api/voice/leave", {});
    }
    else if (act === "mute") await api("/api/voice/state", { muted: c.deafened ? false : !c.muted, deafened: false });
    else if (act === "deafen") await api("/api/voice/state", { muted: !c.deafened, deafened: !c.deafened });
  } catch (e) { toast(e.message, true); }
  pollVoice();
}

// A game started (Lodestone told Beacon): offer to share it if you're in a call, or share it at once.
function gameStarted(title, emulated) {
  const c = voice.call;
  const mode = voice.audio?.settings?.game_share || "ask";
  if (!c || c.sharing || mode === "off") return;
  voice.preferWindow = title;
  if (mode === "auto") { toast(`Sharing ${title}…`); return callAction("share"); }
  const bar = document.createElement("div");
  bar.className = "game-offer";
  bar.innerHTML = `<span>🎮 You started <b>${esc(title)}</b>. Share it with the call?</span>${emulated ? '<button type="button" class="primary" data-play>Play together</button>' : ""}<button type="button" class="${emulated ? "ghost" : "primary"}" data-go>Share it</button><button type="button" class="ghost" data-no>Not now</button>`;
  document.body.appendChild(bar);
  const done = () => bar.remove();
  const playBtn = bar.querySelector("[data-play]");
  if (playBtn) playBtn.onclick = () => { done(); startPlayTogether(title); };
  bar.querySelector("[data-go]").onclick = () => { done(); callAction("share"); };
  bar.querySelector("[data-no]").onclick = () => { done(); voice.preferWindow = null; };
  setTimeout(done, 30000);
}

// Choose a screen or window to share (Windows).
function pickScreen(sources, prefer) {
  return new Promise((done) => {
    let result = null;
    const s = voice.audio?.settings || {};
    const hasNativeSources = sources.length > 0;
    const matchWin = prefer && sources.find((x) => x.kind === "window" && x.label.toLowerCase().includes(prefer.toLowerCase()));
    let tab = matchWin || prefer ? "window" : "monitor";
    let selectedSource = matchWin ? matchWin.id : (hasNativeSources ? (sources.find((x) => x.kind === tab)?.id || sources[0]?.id || null) : (tab === "window" ? "portal:window" : "portal:monitor"));
    let selectedSound = s.share_sound || "default";
    let selectedQuality = s.share_quality || "1080p";
    let apps = [];

    ask("Share your screen", `
      <div class="share-tabs">
        <button type="button" data-stab="monitor" class="${tab === "monitor" ? "on" : ""}">🖥️ Screens</button>
        <button type="button" data-stab="window" class="${tab === "window" ? "on" : ""}">🪟 Applications</button>
      </div>
      <div id="share-grid" class="share-grid"></div>
      <div class="share-opts">
        <label>Audio source
          <select id="share-audio">
            <option value="off">🔇 No audio</option>
            <option value="default">🔊 System audio (everything except Beacon)</option>
          </select>
        </label>
        <div>
          <label class="m-0">Stream quality</label>
          <div class="share-pills" id="share-qual">
            <button type="button" data-q="720p" class="${selectedQuality === "720p" ? "on" : ""}">720p 30</button>
            <button type="button" data-q="1080p" class="${selectedQuality === "1080p" ? "on" : ""}">1080p 30</button>
            <button type="button" data-q="1080p60" class="${selectedQuality === "1080p60" ? "on" : ""}">1080p 60</button>
          </div>
        </div>
      </div>
    `, "Go Live", async () => {
      if (!selectedSource) throw new Error("Pick a screen or application to share");
      // The settings call replaces everything it is sent, so send all of it: leaving out the mic and speakers put
      // them back to the system defaults.
      if (voice.audio?.settings) {
        const body = { ...voice.audio.settings, share_sound: selectedSound, share_quality: selectedQuality };
        await api("/api/voice/settings", body);
        voice.audio.settings = body;
      }
      result = { source: selectedSource, share_sound: selectedSound, share_quality: selectedQuality };
    });

    const renderCards = () => {
      const grid = $("#share-grid");
      if (!grid) return;
      if (hasNativeSources) {
        const list = sources.filter((x) => x.kind === tab);
        const hint = tab === "window" ? '<p class="muted share-window-tip">Tip: If your mouse cursor disappears in a fullscreen game, share its Screen instead.</p>' : "";
        grid.innerHTML = (list.length ? list.map((x) => `
          <button type="button" class="share-card ${selectedSource === x.id ? "on" : ""}" data-src="${esc(x.id)}">
            <span class="share-card-ic">${tab === "monitor" ? "🖥️" : "🪟"}</span>
            <span class="share-card-b"><b>${esc(x.label)}</b><small>${tab === "monitor" ? "Display" : "Application window"}</small></span>
          </button>`).join("") : `<p class="muted">No ${tab === "monitor" ? "screens" : "windows"} found.</p>`) + hint;
      } else if (tab === "monitor") {
        grid.innerHTML = `
          <button type="button" class="share-card ${selectedSource === "portal:monitor" ? "on" : ""}" data-src="portal:monitor">
            <span class="share-card-ic">🖥️</span>
            <span class="share-card-b"><b>Entire Screen</b><small>Share a full display</small></span>
          </button>`;
      } else {
        const appCards = apps.map((a) => `
          <button type="button" class="share-card ${selectedSource === "portal:window" && selectedSound === `app:${a}` ? "on" : ""}" data-src="portal:window" data-app="${esc(a)}">
            <span class="share-card-ic">🎵</span>
            <span class="share-card-b"><b>${esc(a)}</b><small>Share window + app audio</small></span>
          </button>`).join("");
        grid.innerHTML = `
          <button type="button" class="share-card ${selectedSource === "portal:window" && !selectedSound.startsWith("app:") ? "on" : ""}" data-src="portal:window">
            <span class="share-card-ic">🪟</span>
            <span class="share-card-b"><b>Application Window</b><small>Pick any open window</small></span>
          </button>${appCards}`;
      }
    };

    const renderAudioSelect = (devices = []) => {
      const sel = $("#share-audio");
      if (!sel) return;
      const opts = [
        `<option value="off">🔇 No audio</option>`,
        `<option value="default">🔊 System audio (everything except Beacon)</option>`,
      ];
      for (const a of apps) {
        opts.push(`<option value="app:${esc(a)}">🎵 App: ${esc(a)}</option>`);
      }
      for (const d of devices.filter((x) => x.kind === "speakers")) {
        opts.push(`<option value="${esc(d.name)}">🔈 Output: ${esc(d.label)}</option>`);
      }
      sel.innerHTML = opts.join("");
      sel.value = selectedSound;
      if (sel.value !== selectedSound) sel.value = "default";
      selectedSound = sel.value;
    };

    const dlgBody = $("#dlg-body");
    dlgBody.addEventListener("click", (e) => {
      const tb = e.target.closest("[data-stab]");
      if (tb) {
        tab = tb.dataset.stab;
        dlgBody.querySelectorAll("[data-stab]").forEach((b) => b.classList.toggle("on", b === tb));
        if (hasNativeSources) {
          selectedSource = sources.find((x) => x.kind === tab)?.id || null;
        } else {
          selectedSource = tab === "window" ? "portal:window" : "portal:monitor";
        }
        renderCards();
        return;
      }
      const card = e.target.closest("[data-src]");
      if (card) {
        selectedSource = card.dataset.src;
        if (card.dataset.app) {
          selectedSound = `app:${card.dataset.app}`;
          const sel = $("#share-audio");
          if (sel) sel.value = selectedSound;
        }
        renderCards();
        return;
      }
      const qb = e.target.closest("[data-q]");
      if (qb) {
        selectedQuality = qb.dataset.q;
        $("#share-qual")?.querySelectorAll("[data-q]").forEach((b) => b.classList.toggle("on", b === qb));
      }
    });
    $("#share-audio").onchange = (e) => { selectedSound = e.target.value; renderCards(); };

    renderCards();
    renderAudioSelect([]);
    api("/api/voice/devices").catch(() => ({ devices: [], apps: [] })).then((dRes) => {
      apps = dRes.apps || [];
      renderAudioSelect(dRes.devices || []);
      renderCards();
    });

    $("#dlg").addEventListener("close", () => done(result), { once: true });
  });
}

// Push-to-talk: hold the key while this page has focus. (A key that works everywhere needs the
// desktop's global-shortcuts portal; that comes later.)
const PTT_KEY = "`";
function setPtt(on) {
  if (voice.ptt === on) return;
  voice.ptt = on;
  api("/api/voice/ptt", { on }).catch(() => {});
}
addEventListener("keydown", (e) => {
  if (e.key !== PTT_KEY || !voice.call || voice.audio?.settings?.mode !== "ptt") return;
  if (e.target.closest?.("textarea, input")) return;
  e.preventDefault();
  setPtt(true);
});
addEventListener("keyup", (e) => { if (e.key === PTT_KEY) setPtt(false); });
addEventListener("blur", () => setPtt(false));

const CHIME_PACKS = [
  ["warm", "Warm chime (default)"],
  ["arcade", "Retro arcade"],
  ["bubble", "Pop & bubble"],
  ["sonar", "Beacon sonar"],
  ["scifi", "Starship comm"],
  ["classic", "Classic"],
  ["custom", "Custom sounds"],
  ["off", "Off (silent)"],
];

let chimeAudioCtx = null;
async function previewChime(pack, kind = "join") {
  if (pack === "off") return;
  try {
    const r = await fetch(`/api/voice/chime?pack=${encodeURIComponent(pack)}&kind=${encodeURIComponent(kind)}`, {
      headers: { "x-beacon-token": TOKEN },
    });
    if (!r.ok) return;
    const buf = await r.arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!chimeAudioCtx) chimeAudioCtx = new Ctx();
    if (chimeAudioCtx.state === "suspended") await chimeAudioCtx.resume();
    const decoded = await chimeAudioCtx.decodeAudioData(buf);
    const src = chimeAudioCtx.createBufferSource();
    src.buffer = decoded;
    src.connect(chimeAudioCtx.destination);
    src.start();
  } catch {}
}

function encodeWav48kMono(samples) {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const str = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  str(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 48000, true);
  view.setUint32(28, 48000 * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  str(36, "data");
  view.setUint32(40, dataBytes, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, Math.round(v * 32767), true);
    off += 2;
  }
  return new Uint8Array(buf);
}

async function decodeFileToWav48k(file) {
  const raw = await file.arrayBuffer();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!chimeAudioCtx) chimeAudioCtx = new Ctx();
  const decoded = await chimeAudioCtx.decodeAudioData(raw.slice(0));
  const dur = Math.min(decoded.duration, 3.0);
  const length = Math.max(1, Math.round(dur * 48000));
  const off = new OfflineAudioContext(1, length, 48000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start(0, 0, dur);
  const rendered = await off.startRendering();
  return encodeWav48kMono(rendered.getChannelData(0));
}

// ---------- MicForge voice processing (Sound & call settings tab) ----------

const FX_DEFAULTS = {
  enabled: false, boost: 15, auto_level: true,
  noise: { on: true, amount: 100 },
  gate: { on: true, threshold: -45, close_check: false, closeness: 6 },
  comp: { on: true, threshold: -24, ratio: 3 },
  low_cut: { on: true, freq: 80 },
  deess: { on: false, threshold: -30, max: 8 },
};

// Saved settings over the defaults, so a missing part never shows as blank.
function fxSettings(p) {
  p = p || {};
  const part = (k) => ({ ...FX_DEFAULTS[k], ...(p[k] || {}) });
  return { enabled: !!p.enabled, boost: p.boost ?? FX_DEFAULTS.boost, auto_level: p.auto_level ?? FX_DEFAULTS.auto_level, noise: part("noise"), gate: part("gate"), comp: part("comp"), low_cut: part("low_cut"), deess: part("deess") };
}

function fxLabel(v, unit) {
  const n = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return unit === ":1" ? `${n}:1` : unit === "%" ? `${n}%` : `${n} ${unit}`;
}

function fxSlider(name, label, value, min, max, step, unit) {
  return `<label>${esc(label)}: <b data-fx-val="${name}" data-unit="${esc(unit)}">${esc(fxLabel(Number(value), unit))}</b><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${Number(value)}"></label>`;
}

function fxFromForm(f) {
  const on = (n) => f.get(n) === "on";
  const num = (n) => Number(f.get(n));
  return {
    enabled: on("fx_enabled"), boost: num("fx_boost"), auto_level: on("fx_autolevel"),
    noise: { on: on("fx_noise_on"), amount: num("fx_noise_amount") },
    gate: { on: on("fx_gate_on"), threshold: num("fx_gate_threshold"), close_check: on("fx_gate_close"), closeness: num("fx_gate_closeness") },
    comp: { on: on("fx_comp_on"), threshold: num("fx_comp_threshold"), ratio: num("fx_comp_ratio") },
    low_cut: { on: on("fx_lowcut_on"), freq: num("fx_lowcut_freq") },
    deess: { on: on("fx_deess_on"), threshold: num("fx_deess_threshold"), max: num("fx_deess_max") },
  };
}

async function soundDialog(initialCat = "voice") {
  try { voice.audio = (await api("/api/voice")).audio; } catch {}
  const s = voice.audio?.settings || { mic: "", speakers: "", mode: "voice", threshold: -45, volume: 100, chime_sound: "warm" };
  let custom = voice.audio?.custom_chimes || { join: false, leave: false };
  // The dialog opens at once; the device lists fill in when they arrive (never wait on the sound system).
  const opts = (list, kind, cur) => `<option value="">System default</option>` + list.filter((d) => d.kind === kind).map((d) => `<option value="${esc(d.name)}" ${d.name === cur ? "selected" : ""}>${esc(d.label)}</option>`).join("")
    + (cur && !list.some((d) => d.name === cur) ? `<option value="${esc(cur)}" selected>${list.length ? "Chosen device (not connected?)" : "Chosen device"}</option>` : "");
  const micChOpts = (channels, cur) => {
    const val = cur || "mix";
    const saved = /^\d+$/.test(val) ? Number(val) : 0;
    const count = Math.max(2, channels || 0, saved);
    let html = `<option value="mix" ${val === "mix" ? "selected" : ""}>All channels (mix)</option>`;
    for (let i = 1; i <= count; i++) {
      const label = i === 1 ? "Channel 1 (Left)" : i === 2 ? "Channel 2 (Right)" : `Channel ${i}`;
      html += `<option value="${i}" ${val === String(i) ? "selected" : ""}>${label}</option>`;
    }
    return html;
  };
  let loadedDevices = [];
  const fx = fxSettings(s.processing);
  const chimeOpts = CHIME_PACKS.map(([k, l]) => `<option value="${k}" ${(s.chime_sound || "warm") === k ? "selected" : ""}>${esc(l)}</option>`).join("");
  const dlg = $("#dlg");
  dlg.classList.add("wide");
  ask("Sound & call settings", `<div id="sound-dlg">
    <nav class="tabs" id="sound-tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${initialCat === "voice" ? "true" : "false"}" data-cat="voice" class="${initialCat === "voice" ? "on" : ""}">Voice &amp; audio</button>
      <button type="button" role="tab" aria-selected="${initialCat === "sounds" ? "true" : "false"}" data-cat="sounds" class="${initialCat === "sounds" ? "on" : ""}">Call sounds</button>
      <button type="button" role="tab" aria-selected="${initialCat === "sharing" ? "true" : "false"}" data-cat="sharing" class="${initialCat === "sharing" ? "on" : ""}">Camera &amp; sharing</button>
      <button type="button" role="tab" aria-selected="${initialCat === "processing" ? "true" : "false"}" data-cat="processing" class="${initialCat === "processing" ? "on" : ""}">Voice processing</button>
    </nav>

    <div class="sound-panel ${initialCat === "voice" ? "" : "hidden"}" data-cat="voice">
      <label>Microphone<select name="mic">${opts([], "microphone", s.mic)}</select></label>
      <label>Microphone channel<select name="mic_channel">${micChOpts(2, s.mic_channel)}</select></label>
      <label>Speakers<select name="speakers">${opts([], "speakers", s.speakers)}</select></label>
      <label>Speaker volume: <b id="vol-val">${Math.round(s.volume ?? 100)}%</b><input type="range" name="volume" min="0" max="200" step="5" value="${s.volume ?? 100}"></label>
      <label>Send my voice<select name="mode">
        <option value="voice" ${s.mode === "voice" ? "selected" : ""}>When I talk (voice activity)</option>
        <option value="ptt" ${s.mode === "ptt" ? "selected" : ""}>While I hold \` (push to talk, while Beacon has focus)</option>
        <option value="open" ${s.mode === "open" ? "selected" : ""}>All the time</option></select></label>
      <label>Sensitivity: send when louder than <b id="thr-val">${Math.round(s.threshold)} dB</b><input type="range" name="threshold" min="-80" max="-10" step="1" value="${s.threshold}"></label>
      <div class="meter" title="Your microphone's level after noise suppression"><div class="meter-fill" id="meter-fill"></div><div class="meter-mark" id="meter-mark"></div></div>
      <div class="row"><button type="button" class="ghost" id="mic-test">Test microphone</button><small class="muted">Talk, and set the marker just below your voice.</small></div>
      <p class="muted small">Device changes apply from your next call. Echo cancellation is always on; noise suppression too, unless you use MicForge voice processing (its own tab). Nothing is recorded.</p>
    </div>

    <div class="sound-panel ${initialCat === "sounds" ? "" : "hidden"}" data-cat="sounds">
      <label>Join &amp; leave sound pack<select name="chime_sound" id="chime-select">${chimeOpts}</select></label>
      <div class="chime-preview-row">
        <button type="button" class="ghost" id="chime-prev-join">Preview join</button>
        <button type="button" class="ghost" id="chime-prev-leave">Preview leave</button>
      </div>
      <div class="custom-chime-box">
        <h4>Your own sounds</h4>
        <p class="muted small">Pick any short audio file (WAV, MP3, OGG, FLAC — trimmed to 3 seconds and saved locally on this PC). Uploading a sound switches the pack to Custom sounds.</p>
        <div class="custom-chime-row">
          <div class="grow"><b>Join sound</b><br><small class="muted" id="custom-join-st"></small></div>
          <button type="button" class="ghost" data-chime-pick="join">Choose file…</button>
          <button type="button" class="ghost hidden" data-chime-clear="join">Remove</button>
        </div>
        <div class="custom-chime-row">
          <div class="grow"><b>Leave sound</b><br><small class="muted" id="custom-leave-st"></small></div>
          <button type="button" class="ghost" data-chime-pick="leave">Choose file…</button>
          <button type="button" class="ghost hidden" data-chime-clear="leave">Remove</button>
        </div>
        <input type="file" id="chime-file" accept="audio/*" class="hidden">
      </div>
    </div>

    <div class="sound-panel ${initialCat === "processing" ? "" : "hidden"}" data-cat="processing">
      <label class="check"><input type="checkbox" name="fx_enabled" ${fx.enabled ? "checked" : ""}> <b>Use MicForge voice processing</b></label>
      <p class="muted small">MicForge's noise removal, voice gate and compressor clean up your microphone before it's sent. This turns off Beacon's own noise cleaning (echo cancellation stays on). Switching it on or off applies from your next call or microphone test; the settings below change your sound straight away. Not used in rehearsal rooms. Nothing is recorded or sent anywhere else.</p>
      ${fxSlider("fx_boost", "Mic boost", fx.boost, -12, 36, 0.5, "dB")}
      <p class="muted small">Raises your microphone before everything else. If the voice gate keeps cutting you off, raise this; if you sound distorted, lower it.</p>
      <label class="check"><input type="checkbox" name="fx_autolevel" ${fx.auto_level ? "checked" : ""}> <b>Auto-level</b></label>
      <p class="muted small">Steers quiet or loud speech towards a clear, steady call volume (pauses during silence so room noise isn't raised).</p>
      <div class="fx-group">
        <label class="check"><input type="checkbox" name="fx_noise_on" ${fx.noise.on ? "checked" : ""}> <b>Noise removal</b></label>
        ${fxSlider("fx_noise_amount", "Amount", fx.noise.amount, 0, 100, 1, "%")}
        <p class="muted small">AI noise removal (RNNoise): fans, keyboards and hum are taken out of your voice.</p>
      </div>
      <div class="fx-group">
        <label class="check"><input type="checkbox" name="fx_gate_on" ${fx.gate.on ? "checked" : ""}> <b>Voice gate</b></label>
        ${fxSlider("fx_gate_threshold", "Opens above", fx.gate.threshold, -80, 0, 1, "dB")}
        <label class="check"><input type="checkbox" name="fx_gate_close" ${fx.gate.close_check ? "checked" : ""}> Closeness check: only open for a voice close to the mic</label>
        ${fxSlider("fx_gate_closeness", "Closeness", fx.gate.closeness, -30, 40, 0.5, "dB")}
        <p class="muted small">Silences your mic between words, and keeps quieter sounds and other people in the room out. When it's on and you send your voice "when I talk", it decides when you're heard.</p>
      </div>
      <div class="fx-group">
        <label class="check"><input type="checkbox" name="fx_comp_on" ${fx.comp.on ? "checked" : ""}> <b>Compressor</b></label>
        ${fxSlider("fx_comp_threshold", "Starts at", fx.comp.threshold, -60, 0, 1, "dB")}
        ${fxSlider("fx_comp_ratio", "Ratio", fx.comp.ratio, 1, 20, 0.1, ":1")}
        <p class="muted small">Evens out your level, so shouting isn't too loud and quiet talk isn't lost.</p>
      </div>
      <div class="fx-group">
        <label class="check"><input type="checkbox" name="fx_lowcut_on" ${fx.low_cut.on ? "checked" : ""}> <b>Low cut</b></label>
        ${fxSlider("fx_lowcut_freq", "Below", fx.low_cut.freq, 20, 300, 1, "Hz")}
        <p class="muted small">Removes rumble from desks, traffic and breath pops below this pitch.</p>
      </div>
      <div class="fx-group">
        <label class="check"><input type="checkbox" name="fx_deess_on" ${fx.deess.on ? "checked" : ""}> <b>De-esser</b></label>
        ${fxSlider("fx_deess_threshold", "Starts at", fx.deess.threshold, -60, 0, 1, "dB")}
        ${fxSlider("fx_deess_max", "At most", fx.deess.max, 0, 24, 0.5, "dB")}
        <p class="muted small">Softens sharp "s" and "t" sounds.</p>
      </div>
      <p class="muted small">To check your sound, use Test microphone on the Voice &amp; audio tab. Processing by MicForge.</p>
    </div>

    <div class="sound-panel ${initialCat === "sharing" ? "" : "hidden"}" data-cat="sharing">
      <label>Camera<span class="row"><select name="camera" id="cam-select"><option value="${esc(s.camera || "")}">${s.camera ? "Chosen camera" : "First camera"}</option></select><button type="button" class="ghost" id="cam-find" title="Lists your cameras (your desktop may ask to allow camera access)">Find cameras</button></span></label>
      <label>Camera brightness: <b id="bri-val">${s.camera_brightness ?? 25}</b><input type="range" name="camera_brightness" min="-100" max="100" step="5" value="${s.camera_brightness ?? 25}"></label>
      <label>Sound with your screen share<select name="share_sound">${shareSoundOpts([], s.share_sound ?? "default")}</select></label>
      <p class="muted small">Beacon's own sound (your friends' voices and chimes) isn't sent. On Linux you can also share just one app that's playing, such as a game or a DAW. A whole output is everything on it: on Linux the call is taken out by echo cancelling, which may not be perfect; on Windows the call is included.</p>
      <label>When I start a game during a call<select name="game_share">
        <option value="ask" ${(s.game_share || "ask") === "ask" ? "selected" : ""}>Offer to share it</option>
        <option value="auto" ${s.game_share === "auto" ? "selected" : ""}>Share it right away</option>
        <option value="off" ${s.game_share === "off" ? "selected" : ""}>Do nothing</option></select></label>
      <label>Screen share quality<select name="share_quality">
        <option value="1080p60" ${s.share_quality === "1080p60" ? "selected" : ""}>1080p, 60 frames a second (about 7.5 Mbps per viewer)</option>
        <option value="1080p" ${!s.share_quality || s.share_quality === "1080p" ? "selected" : ""}>1080p, 30 frames a second (about 5 Mbps per viewer)</option>
        <option value="720p" ${s.share_quality === "720p" ? "selected" : ""}>720p, 30 frames a second (about 2.5 Mbps per viewer)</option></select></label>
    </div>
  </div>`, "Done", async () => true);

  const form = $("#dlg-form");
  const updateCustomStatus = () => {
    const jSt = $("#custom-join-st"), lSt = $("#custom-leave-st");
    if (jSt) jSt.textContent = custom.join ? "Custom join sound saved" : "Not set (falls back to Warm chime)";
    if (lSt) lSt.textContent = custom.leave ? "Custom leave sound saved" : "Not set (falls back to Warm chime)";
    form.querySelector('[data-chime-clear="join"]')?.classList.toggle("hidden", !custom.join);
    form.querySelector('[data-chime-clear="leave"]')?.classList.toggle("hidden", !custom.leave);
  };
  updateCustomStatus();

  $("#sound-tabs").onclick = (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    const cat = b.dataset.cat;
    for (const tab of form.querySelectorAll("#sound-tabs [data-cat]")) {
      const on = tab.dataset.cat === cat;
      tab.classList.toggle("on", on);
      tab.setAttribute("aria-selected", on ? "true" : "false");
    }
    for (const panel of form.querySelectorAll(".sound-panel")) panel.classList.toggle("hidden", panel.dataset.cat !== cat);
  };

  const save = async () => {
    const f = new FormData(form);
    const body = {
      mic: f.get("mic"),
      mic_channel: f.get("mic_channel") || "mix",
      speakers: f.get("speakers"),
      mode: f.get("mode"),
      threshold: Number(f.get("threshold")),
      share_quality: f.get("share_quality"),
      camera: f.get("camera") || "",
      camera_brightness: Number(f.get("camera_brightness")),
      volume: Number(f.get("volume")),
      stream_volume: voice.audio?.settings?.stream_volume ?? 100,
      share_sound: f.get("share_sound") || "default",
      game_share: f.get("game_share") || "ask",
      chime_sound: f.get("chime_sound") || "warm",
      user_volumes: voice.audio?.settings?.user_volumes || {},
      processing: fxFromForm(f),
    };
    for (const el of form.querySelectorAll("[data-fx-val]")) el.textContent = fxLabel(Number(f.get(el.dataset.fxVal)), el.dataset.unit);
    $("#vol-val").textContent = `${body.volume}%`;
    $("#thr-val").textContent = `${body.threshold} dB`;
    $("#bri-val").textContent = body.camera_brightness;
    try { await api("/api/voice/settings", body); if (voice.audio) voice.audio.settings = body; } catch (e) { toast(e.message, true); }
    soundMeter();
  };
  const refreshMicChannels = () => {
    const mic = form.querySelector("[name=mic]"), ch = form.querySelector("[name=mic_channel]");
    if (!mic || !ch) return;
    const dev = loadedDevices.find((d) => d.kind === "microphone" && d.name === mic.value);
    ch.innerHTML = micChOpts(dev?.channels, ch.value);
  };
  form.querySelectorAll("#sound-dlg select").forEach((el) => {
    el.onchange = async () => {
      if (el.name === "mic") refreshMicChannels();
      await save();
      if (el.name === "chime_sound") previewChime(el.value, "join");
    };
  });
  form.querySelector("[name=threshold]").oninput = save;
  form.querySelector("[name=volume]").oninput = save;
  form.querySelector("[name=camera_brightness]").oninput = save;
  form.querySelectorAll("[data-cat=processing] input").forEach((el) => { el[el.type === "checkbox" ? "onchange" : "oninput"] = save; });

  $("#chime-prev-join").onclick = () => previewChime($("#chime-select").value, "join");
  $("#chime-prev-leave").onclick = () => previewChime($("#chime-select").value, "leave");

  let pickingKind = "join";
  const fileInput = $("#chime-file");
  form.querySelectorAll("[data-chime-pick]").forEach((btn) => {
    btn.onclick = () => {
      pickingKind = btn.dataset.chimePick;
      fileInput.value = "";
      fileInput.click();
    };
  });
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const wav = await decodeFileToWav48k(file);
      const r = await fetch(`/api/voice/chime/custom?kind=${encodeURIComponent(pickingKind)}`, {
        method: "POST",
        headers: { "x-beacon-token": TOKEN, "content-type": "audio/wav" },
        body: wav,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
      custom = j.custom_chimes || { ...custom, [pickingKind]: true };
      if (voice.audio) voice.audio.custom_chimes = custom;
      updateCustomStatus();
      $("#chime-select").value = "custom";
      await save();
      previewChime("custom", pickingKind);
      toast(`Saved custom ${pickingKind} sound.`);
    } catch (e) {
      toast(e.message || "Couldn't use that audio file.", true);
    }
  };
  form.querySelectorAll("[data-chime-clear]").forEach((btn) => {
    btn.onclick = async () => {
      const kind = btn.dataset.chimeClear;
      try {
        const r = await fetch(`/api/voice/chime/custom?kind=${encodeURIComponent(kind)}`, {
          method: "DELETE",
          headers: { "x-beacon-token": TOKEN },
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
        custom = j.custom_chimes || { ...custom, [kind]: false };
        if (voice.audio) voice.audio.custom_chimes = custom;
        updateCustomStatus();
        toast(`Removed custom ${kind} sound.`);
      } catch (e) {
        toast(e.message, true);
      }
    };
  });
  api("/api/voice/devices").then(({ devices, apps }) => {
    if (!$("#sound-dlg")) return;
    loadedDevices = devices || [];
    const mic = form.querySelector("[name=mic]"), spk = form.querySelector("[name=speakers]");
    mic.innerHTML = opts(devices, "microphone", mic.value);
    spk.innerHTML = opts(devices, "speakers", spk.value);
    refreshMicChannels();
    const ss = form.querySelector("[name=share_sound]");
    ss.innerHTML = shareSoundOpts(devices, ss.value, apps || []);
  }).catch((e) => toast(e.message, true));
  $("#cam-find").onclick = async () => {
    try {
      const list = (await api("/api/voice/cameras")).cameras;
      const cur = $("#cam-select").value;
      $("#cam-select").innerHTML = `<option value="">First camera</option>` + list.map((c) => `<option value="${esc(c.id)}" ${c.id === cur ? "selected" : ""}>${esc(c.label)}</option>`).join("");
      if (!list.length) toast("Your desktop didn't offer any cameras.", true);
    } catch (e) { toast(e.message, true); }
  };
  $("#mic-test").onclick = async () => {
    if (voice.call) return toast("You're in a call: the meter already shows your microphone.");
    try { await api("/api/voice/test", { on: !voice.audio?.testing }); } catch (e) { toast(e.message, true); }
    pollVoice();
  };
  dlg.addEventListener("close", () => {
    dlg.classList.remove("wide");
    if (voice.audio?.testing) api("/api/voice/test", { on: false }).catch(() => {});
    setTimeout(pollVoice, 300);
  }, { once: true });
  pollVoice();
}
// Choices for a screen share's sound: off, every app but Beacon, one app (Linux), or one output
// (Linux: its monitor; Windows: that device's loopback).
function shareSoundOpts(list, cur, apps = []) {
  const outs = list.filter((d) => d.kind === "monitor").length ? list.filter((d) => d.kind === "monitor") : list.filter((d) => d.kind === "speakers");
  const label = (d) => d.label.replace(/^Monitor of /, "");
  const names = [...new Set([...apps, ...(cur.startsWith("app:") ? [cur.slice(4)] : [])])];
  return `<option value="default" ${cur === "default" ? "selected" : ""}>All apps (never Beacon)</option>`
    + `<option value="off" ${cur === "off" ? "selected" : ""}>No sound</option>`
    + names.map((n) => `<option value="${esc("app:" + n)}" ${"app:" + n === cur ? "selected" : ""}>Only ${esc(n)}${apps.includes(n) ? "" : " (not playing now)"}</option>`).join("")
    + outs.map((d) => `<option value="${esc(d.name)}" ${d.name === cur ? "selected" : ""}>Everything on: ${esc(label(d))}</option>`).join("")
    + (cur && cur !== "default" && cur !== "off" && !outs.some((d) => d.name === cur) ? `<option value="${esc(cur)}" selected>Chosen output</option>` : "");
}
function soundMeter() {
  const fill = $("#meter-fill");
  if (!fill) return;
  const pct = (db) => Math.max(0, Math.min(100, ((db + 80) / 80) * 100));
  const live = voice.call || voice.audio?.testing;
  const db = live ? (voice.audio?.mic_db ?? -100) : -100;
  const thr = Number($("#dlg-form [name=threshold]")?.value ?? -45);
  fill.style.width = pct(db) + "%";
  fill.classList.toggle("over", db >= thr);
  $("#meter-mark").style.left = pct(thr) + "%";
  const b = $("#mic-test");
  if (b) b.textContent = voice.audio?.testing ? "Stop test" : "Test microphone";
}

// ---------- screen shares you watch ----------
// Each watched share is a stream of JPEG pictures from the Beacon program (decoded there; this page
// has no video decoder of its own), read with fetch so the per-launch secret stays in a header.
const streams = new Map(); // "s<slot>" (screen) or "c<slot>" (camera) -> { abort, url }
const ending = new Set(); // shares that ended, being unwatched
async function watchShare(slot, on) {
  try { await api("/api/voice/watch", { slot, on }); } catch (e) { return toast(e.message, true); }
  if (!on) stopStream(`s${slot}`);
  pollVoice();
}
function stopStream(key) {
  const s = streams.get(key);
  if (!s) return;
  s.abort.abort();
  if (s.url) URL.revokeObjectURL(s.url);
  streams.delete(key);
}
// Pictures come from the Beacon program as a stream of JPEGs, each preceded by its length; the newest
// one is decoded off-screen and swapped in on animation frame to keep playback smooth.
async function readStream(key) {
  const abort = new AbortController();
  const entry = { abort, url: "" };
  streams.set(key, entry);
  const cam = key[0] === "c", slot = Number(key.slice(1));
  let pending = null, decoding = false;
  const flush = () => {
    if (decoding || !pending || abort.signal.aborted) return;
    const bytes = pending;
    pending = null;
    decoding = true;
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    const tmp = new Image();
    tmp.src = url;
    const done = () => {
      if (abort.signal.aborted) { URL.revokeObjectURL(url); decoding = false; return; }
      requestAnimationFrame(() => {
        const old = entry.url;
        entry.url = url;
        for (const img of document.querySelectorAll(`img[data-stream="${key}"]`)) img.src = url;
        if (old) setTimeout(() => URL.revokeObjectURL(old), 200);
        decoding = false;
        if (pending) flush();
      });
    };
    if (tmp.decode) tmp.decode().then(done, () => { URL.revokeObjectURL(url); decoding = false; if (pending) flush(); });
    else { tmp.onload = done; tmp.onerror = () => { URL.revokeObjectURL(url); decoding = false; if (pending) flush(); }; }
  };
  try {
    const r = await fetch(`/api/voice/picture?slot=${slot}&cam=${cam}`, { headers: { "x-beacon-token": TOKEN }, signal: abort.signal });
    if (!r.ok) throw new Error();
    const reader = r.body.getReader();
    let buf = new Uint8Array(0);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (buf.length === 0) buf = value;
      else {
        const next = new Uint8Array(buf.length + value.length);
        next.set(buf); next.set(value, buf.length); buf = next;
      }
      let newest = null;
      while (buf.length >= 4) {
        const len = new DataView(buf.buffer, buf.byteOffset).getUint32(0);
        if (buf.length < 4 + len) break;
        newest = buf.slice(4, 4 + len);
        buf = buf.slice(4 + len);
      }
      if (newest) { pending = newest; flush(); }
    }
  } catch {}
  if (streams.get(key) === entry) streams.delete(key);
}
// Cameras only flow while the call view is open (they cost the server upload per person seeing them).
async function seeCameras(on) {
  if (voice.camsOn === on || !voice.call) return;
  voice.camsOn = on;
  try { await api("/api/voice/see-cameras", { on }); } catch { voice.camsOn = !on; }
}
// Around a tile while its person is talking: a thin violet and cyan light that travels slowly round the outside of the card.
const SPEAK_RING = '<span class="speak-ring" aria-hidden="true"></span>';
// A thin bar at the top of the call view while someone shares their screen or starts a call app you haven't joined yet.
function updateShareBanner() {
  const el = $("#stage #share-banner");
  if (!el) return;
  const call = voice.call;
  const sharers = call ? call.participants.filter((p) => p.sharing && !p.me && !call.watching.includes(p.slot)) : [];
  const name = (p) => esc(profileOf(p.username).name || p.username);
  const items = sharers.map((p) => `<span class="sb-item">${ic("screen")}<span><b>${name(p)}</b> is sharing their screen</span><button type="button" class="primary" data-watch="${p.slot}">Watch</button></span>`);
  if (call && callApp.kind && !callApp.joined) {
    const hostName = esc(profileOf(callApp.host).name || callApp.host);
    items.push(`<span class="sb-item">${ic("tv")}<span><b>${hostName}</b> started ${esc(callAppTitle())}</span><button type="button" class="primary" data-join-app="1">Join</button></span>`);
  }
  if (call && hub.model && hub.host && hub.host !== myCallUsername() && callApp.kind !== "hub" && !(callApp.kind in GAME_TITLES && callApp.joined)) {
    items.push(`<span class="sb-item">${ic("tv")}<span><b>${esc(profileOf(hub.host).name || hub.host)}</b> opened the Beacon Games lobby</span><button type="button" class="primary" data-join-hub="1">Join</button></span>`);
  }
  for (const g of call && callApp.kind !== "hub" ? otherGameSessions() : []) {
    const gHost = esc(profileOf(g.host).name || g.host);
    items.push(`<span class="sb-item">${ic("tv")}<span><b>${gHost}</b> is playing ${esc(GAME_TITLES[g.kind])}</span><button type="button" class="primary" data-join-session="${esc(g.kind)}:${esc(g.host)}">Join</button></span>`);
  }
  if (!items.length) { el.classList.add("hidden"); setHTML(el, ""); return; }
  el.classList.remove("hidden");
  setHTML(el, items.join(""));
}
// ---------- Call Apps (YouTube, Jellyfin, Play Together) ----------
const callApp = {
  kind: "", // "", "youtube", "jellyfin", "emu"
  host: "",
  id: "",
  title: "",
  playing: false,
  time: 0,
  updatedAt: 0,
  volume: 80,
  joined: false,
  hidden: false,
  hideControls: false,
  // YouTube queue
  ytQueue: [], // [{ id, title, addedBy }]
  // Jellyfin-specific
  jfItem: null,
  jfSubIndex: -1,
  // Emulator Play Together-specific
  emuPlayers: {}, // username -> slot (2..4)
  emuMySlot: 0,
  emuCaptureKeys: false,
};
let ytTimer = null;
let pipPos = null;

// Several Beacon Games can run in one call at the same time. Each one is a "session" owned by
// its host (one per host). Every game message carries `session` (the host's username), and a
// client only plays in one session at a time; the others are listed so anyone can switch.
const GAME_TITLES = { bomber: "Beacon Bombers", brawl: "Beacon Brawl", fighter: "Beacon Fighter", streets: "Beacon Streets", cards: "Beacon Cards" };
const gameSessions = new Map(); // "kind:host" -> { kind, host }
const sessionMembers = new Map(); // "kind:host" -> Set of usernames seen in that session
const migratedHosts = new Map(); // "kind:oldHost" -> new host (late messages from the old host are ignored)
const GAME_MODS = () => ({ bomber: window.BeaconBomber, brawl: window.BeaconBrawl, fighter: window.BeaconFighter, streets: window.BeaconStreets, cards: window.BeaconCards });
const GAME_CTX = { bomber: (h, m) => bomberCtx(h, m), brawl: (h, m) => brawlCtx(h, m), fighter: (h, m) => fighterCtx(h, m), streets: (h, m) => streetsCtx(h, m), cards: (h, m) => cardsCtx(h, m) };

function noteSessionMember(kind, host, user) {
  if (!user || !host) return;
  const key = `${kind}:${host}`;
  if (!sessionMembers.has(key)) sessionMembers.set(key, new Set());
  sessionMembers.get(key).add(user);
}

// The next host is the same on every client: the alphabetically first player still in the call.
function successorFor(kind, host) {
  const call = voice.call;
  const here = new Set((call?.participants || []).map((p) => p.username));
  // At a card table the heir is someone with a seat, which every client reads from the host's table.
  const seated = kind === "cards" && host === myCallUsername() ? window.BeaconCards?.seated() : null;
  const members = seated || [...(sessionMembers.get(`${kind}:${host}`) || [])];
  return members.filter((u) => u !== host && here.has(u)).sort()[0] || "";
}

// The host left: the game carries on with a new host (every client does the same switch).
function migrateHost(kind, oldHost, newHost) {
  const me = myCallUsername();
  const oldKey = `${kind}:${oldHost}`;
  const newKey = `${kind}:${newHost}`;
  migratedHosts.set(oldKey, newHost);
  if (hub.model?.game && hub.model.game.kind === kind && hub.model.game.host === oldHost) {
    hub.model.game.host = newHost;
    if (hub.host === me) sendHubState();
  }
  gameSessions.delete(oldKey);
  gameSessions.set(newKey, { kind, host: newHost });
  const mem = sessionMembers.get(oldKey) || new Set();
  mem.delete(oldHost); mem.add(newHost);
  sessionMembers.delete(oldKey);
  sessionMembers.set(newKey, mem);
  if (callApp.kind !== kind || callApp.host !== oldHost) { updateShareBanner(); return; }
  const mod = GAME_MODS()[kind];
  mod?.removeUser?.(oldHost);
  callApp.host = newHost;
  if (callApp.joined) {
    mod?.unmount?.();
    const box = $("#call-app-stage");
    if (box && mod) mod.mount(box, GAME_CTX[kind](newHost === me, me));
  }
  toast(newHost === me ? "You are now the host of " + GAME_TITLES[kind] : `${profileOf(newHost).name || newHost} is now the host of ${GAME_TITLES[kind]}`, false);
  renderVoice();
}

function gameSend(payload) {
  return sendCallApp({ session: callApp.host, ...payload });
}

function noteGameSession(kind, host) {
  if (!host) return;
  gameSessions.set(`${kind}:${host}`, { kind, host });
}

function pruneGameSessions(call) {
  if (!call) { gameSessions.clear(); sessionMembers.clear(); migratedHosts.clear(); return; }
  if (!call.connected || !call.participants.length) return;
  for (const [key, g] of [...gameSessions]) {
    if (call.participants.some((p) => p.username === g.host)) continue;
    const next = successorFor(g.kind, g.host);
    if (next) migrateHost(g.kind, g.host, next);
    else { gameSessions.delete(key); sessionMembers.delete(key); }
  }
}

function otherGameSessions() {
  return [...gameSessions.values()].filter((g) => !(callApp.kind === g.kind && callApp.host === g.host));
}

// Leaving a game for any reason (Leave, switching game, leaving the call): a player is removed
// for everyone else; the host's game is stopped for all (no host migration).
async function leaveGameSession() {
  exitGameFullscreen();
  const me = myCallUsername();
  const kind = callApp.kind;
  if (!(kind in GAME_TITLES) || !callApp.host || !callApp.joined) return;
  // Walking away from a card table mid-hand gives up the chips already bet.
  if (kind === "cards") window.BeaconCards?.forfeit();
  if (callApp.host === me) {
    const next = successorFor(kind, me);
    if (next) {
      if (kind === "cards") callApp.joined = false; // we're on the way out: don't come back as a player
      await sendCallApp({ app: kind, action: "host-leave", host: me, session: me, next });
      migrateHost(kind, me, next);
    } else {
      gameSessions.delete(`${kind}:${me}`);
      await sendCallApp({ app: kind, action: "stop", host: me, session: me });
    }
  } else {
    await sendCallApp({ app: kind, action: "leave", user: me, session: callApp.host });
  }
}

async function switchGameSession(kind, host) {
  if (!GAME_TITLES[kind] || !host) return;
  await leaveGameSession();
  resetCallApp();
  Object.assign(callApp, { kind, host, id: kind, title: GAME_TITLES[kind], joined: true, hidden: false });
  voice.view = true;
  renderStage();
  renderVoice();
}

// Shared handler for the three built-in games.
function handleGameApp(kind, mod, ctxFn, d, me) {
  const sessionHost = d.session || d.host;
  if (migratedHosts.has(`${kind}:${sessionHost}`)) return; // late message from a host who already left
  if (d.action === "host-leave" && d.next) {
    if (d.next !== sessionHost) migrateHost(kind, sessionHost, d.next);
    return;
  }
  if (d.action === "stop") {
    gameSessions.delete(`${kind}:${sessionHost}`);
    if (hub.model?.game && hub.model.game.kind === kind && hub.model.game.host === sessionHost && hub.host === me && hub.model.endGame()) sendHubState();
    if (callApp.kind === kind && callApp.host === sessionHost) { resetCallApp(); afterGameExit(false); renderStage(); renderVoice(); }
    else { updateShareBanner(); renderVoice(); }
    return;
  }
  if (kind === "cards" && d.action === "state") {
    const table = [...(d.view?.seats || []), ...(d.view?.waiting || [])];
    const lobbyUsers = (d.lobby?.members || []).map((m) => m.user);
    sessionMembers.set(`cards:${sessionHost}`, new Set([...table.filter((s) => s.user && !s.gone).map((s) => s.user), ...lobbyUsers]));
  }
  if (sessionHost && sessionHost !== me) noteGameSession(kind, sessionHost);
  noteSessionMember(kind, sessionHost, sessionHost);
  noteSessionMember(kind, sessionHost, d.user);
  if (!callApp.kind && d.host && d.host !== me) {
    Object.assign(callApp, { kind, host: d.host, id: kind, title: GAME_TITLES[kind] });
  }
  // Not our session (another game running in the same call): never feed it to our game.
  if (d.action === "leave" && d.user) sessionMembers.get(`${kind}:${sessionHost}`)?.delete(d.user);
  if (callApp.kind !== kind || (sessionHost && sessionHost !== callApp.host)) { updateShareBanner(); return; }
  if (!callApp.joined) { updateShareBanner(); renderVoice(); return; }
  mod?.handleMessage(d, ctxFn(callApp.host === me, me));
}

function resetCallApp() {
  clearInterval(ytTimer);
  ytTimer = null;
  window.BeaconBomber?.reset();
  window.BeaconBrawl?.reset();
  window.BeaconFighter?.reset();
  window.BeaconStreets?.reset();
  window.BeaconCards?.reset();
  Object.assign(callApp, { kind: "", host: "", id: "", title: "", playing: false, time: 0, updatedAt: 0, joined: false, hidden: false, hideControls: false, ytQueue: [], jfItem: null, jfSubIndex: -1, jfStreamOffset: 0, emuPlayers: {}, emuMySlot: 0, emuCaptureKeys: false });
}

function callAppTitle() {
  if (callApp.kind === "youtube") return "YouTube";
  if (callApp.kind === "jellyfin") return callApp.title || "Jellyfin";
  if (callApp.kind === "emu") return callApp.title || "Play Together";
  if (callApp.kind === "hub") return "Beacon Games lobby";
  if (callApp.kind === "bomber") return "Beacon Bombers";
  if (callApp.kind === "brawl") return "Beacon Brawl";
  if (callApp.kind === "fighter") return "Beacon Fighter";
  if (callApp.kind === "streets") return "Beacon Streets";
  if (callApp.kind === "cards") return "Beacon Cards";
  return "App";
}

function parseYouTubeId(raw) {
  const s = String(raw || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname.includes("youtu.be")) {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    }
    const v = u.searchParams.get("v");
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = u.pathname.match(/\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
  } catch {}
  return null;
}

// ---------- Beacon Games lobby (shared by everyone in the call) ----------
// One lobby per call, owned by its host. Anyone in the call who isn't busy with something else lands in it
// on their own, the host sees who is there, and when the host starts a game everyone in the lobby goes into
// it together. When the game ends everyone comes back to the lobby. Messages are { app: "hub", session: host }.
const hub = { host: "", model: null, optOut: new Set(), skipNonce: "", lastBeat: 0, heardAt: 0 };

function hubReset() {
  hub.host = ""; hub.model = null; hub.optOut.clear(); hub.skipNonce = ""; hub.lastBeat = 0; hub.heardAt = 0;
}

function sendHubState() {
  if (!hub.model || hub.host !== myCallUsername()) return;
  hub.lastBeat = Date.now();
  return sendCallApp({ app: "hub", action: "state", session: hub.host, ...hub.model.snapshot() });
}

function hubCtx() {
  const me = myCallUsername();
  return { me, host: hub.host, isHost: hub.host === me, profileOf, esc };
}

function mountHubStage(box) {
  if (!box || !hub.model || !window.BeaconHub) return;
  const me = myCallUsername();
  box.innerHTML = '<div id="hub-view"></div>';
  drawHub();
  void me;
}

function drawHub() {
  const view = document.querySelector("#call-app-stage #hub-view");
  if (!view || callApp.kind !== "hub" || !hub.model) return;
  window.BeaconHub.render(view, hub.model, hubCtx(), {
    start: hubStartGame,
    vote: hubVote,
    toggleVoting: hubToggleVoting,
    shop: () => window.BeaconCosmetics?.openShop?.(),
    leave: hubLeave,
    close: hubClose,
  });
  if (!view.querySelector("[data-hub-extra]")) {
    const bar = view.querySelector(".hub-actions");
    if (bar) {
      bar.insertAdjacentHTML("afterbegin", '<button type="button" class="ghost" data-hub-extra="solo" title="Play on your own while staying in the call">Solo</button><button type="button" class="ghost" data-hub-extra="debug" title="Record network debug for lag or game errors">🐞</button>');
      bar.querySelector('[data-hub-extra="solo"]').onclick = soloGamesDialog;
      bar.querySelector('[data-hub-extra="debug"]').onclick = netDebugDialog;
    }
  }
}

function refreshHubView() { if (callApp.kind === "hub") drawHub(); }

async function openHub() {
  if (!voice.call) return soloGamesDialog();
  const me = myCallUsername();
  if (hub.model && hub.host) hub.optOut.delete(hub.host);
  else {
    hubReset();
    hub.host = me;
    hub.model = new window.BeaconHub.Model(me);
  }
  await enterHub();
  if (hub.host === me) sendHubState();
}

// Show the lobby (you stay in whatever game you were in only until you ask for the lobby).
async function enterHub() {
  const me = myCallUsername();
  if (!hub.model) return;
  if (callApp.kind in GAME_TITLES && callApp.joined) await leaveGameSession();
  if (callApp.kind) resetCallApp();
  Object.assign(callApp, { kind: "hub", host: hub.host, id: "hub", title: "Beacon Games", joined: true, hidden: false });
  voice.view = true;
  renderStage();
  renderVoice();
  if (hub.host !== me) {
    hub.model.join(me);
    await sendCallApp({ app: "hub", action: "join", user: me, session: hub.host });
  }
}

// Straight into the game the host started. The lobby membership stays: when the game ends you land back here.
function hubEnterGame(game) {
  if (!game || !(game.kind in GAME_TITLES)) return;
  hub.skipNonce = "";
  if (callApp.kind) resetCallApp();
  Object.assign(callApp, { kind: game.kind, host: game.host, id: game.kind, title: GAME_TITLES[game.kind], joined: true, hidden: false });
  noteGameSession(game.kind, game.host);
  voice.view = true;
  renderStage();
  renderVoice();
}

async function hubStartGame(kind) {
  const me = myCallUsername();
  if (!hub.model || !(kind in GAME_TITLES)) return;
  const running = hub.model.game;
  if (running && running.kind === kind) return hubEnterGame(running); // already going: just join it
  if (hub.host !== me) return;
  const g = hub.model.startGame(kind, me);
  if (callApp.kind) resetCallApp();
  Object.assign(callApp, { kind, host: me, id: kind, title: GAME_TITLES[kind], joined: true, hidden: false });
  noteGameSession(kind, me);
  voice.view = true;
  await sendCallApp({ app: kind, action: "lobby", host: me, session: me });
  await sendHubState();
  renderStage();
  renderVoice();
  void g;
}

// A game I was in has ended (or I left it): go back to the lobby, and don't get pulled straight back in.
function afterGameExit(hosted) {
  if (!hub.model || !hub.host) return;
  const me = myCallUsername();
  if (hosted && hub.host === me && hub.model.endGame()) sendHubState();
  if (hub.model.game) hub.skipNonce = hub.model.game.nonce;
  if (!hub.optOut.has(hub.host) && hub.model.members.has(me)) {
    Object.assign(callApp, { kind: "hub", host: hub.host, id: "hub", title: "Beacon Games", joined: true, hidden: false });
  }
}

function hubVote(kind) {
  const me = myCallUsername();
  if (!hub.model || !hub.model.voting) return;
  if (hub.host === me) {
    if (hub.model.vote(me, kind)) { refreshHubView(); sendHubState(); }
  } else {
    // The host counts it (a second press on the same game takes the vote back) and sends the lobby on.
    sendCallApp({ app: "hub", action: "vote", user: me, kind, session: hub.host });
  }
}

function hubToggleVoting() {
  if (!hub.model || hub.host !== myCallUsername()) return;
  hub.model.setVoting(!hub.model.voting);
  refreshHubView();
  sendHubState();
}

async function hubLeave() {
  const me = myCallUsername();
  if (!hub.model || hub.host === me) return;
  hub.optOut.add(hub.host);
  hub.model.leave(me);
  await sendCallApp({ app: "hub", action: "leave", user: me, session: hub.host });
  if (callApp.kind === "hub") resetCallApp();
  renderStage();
  renderVoice();
}

async function hubClose() {
  const me = myCallUsername();
  if (hub.host !== me) return;
  if (callApp.kind in GAME_TITLES && callApp.joined) await leaveGameSession();
  await sendCallApp({ app: "hub", action: "close", host: me, session: me });
  hubReset();
  if (callApp.kind) resetCallApp();
  renderStage();
  renderVoice();
}

function handleHubApp(d, me) {
  const host = d.session || d.host;
  if (!host) return;
  if (d.action === "state") {
    if (host === me) return;
    if (hub.host === me && hub.model) { if (host > me) return; } // two lobbies: the alphabetically first host wins
    if (hub.host !== host || !hub.model) { hub.host = host; hub.model = new window.BeaconHub.Model(host); hub.optOut.delete(host); }
    hub.model.applySync(d);
    hub.heardAt = Date.now();
    // The host's list is missing me (it dropped me while the call list caught up): say hello again.
    if (callApp.kind === "hub" && !hub.model.members.has(me) && !hub.optOut.has(host)) {
      hub.model.join(me);
      sendCallApp({ app: "hub", action: "join", user: me, session: host });
    }
    hubTick();
    refreshHubView();
    updateShareBanner();
    return;
  }
  if (d.action === "join" && hub.host === me && hub.model) {
    if (d.user && hub.model.join(d.user)) { sendHubState(); refreshHubView(); }
    return;
  }
  if (d.action === "vote" && hub.host === me && hub.model) {
    if (d.user && hub.model.vote(d.user, d.kind)) { sendHubState(); refreshHubView(); }
    return;
  }
  if (d.action === "leave" && hub.host === me && hub.model) {
    if (d.user && hub.model.leave(d.user)) { sendHubState(); refreshHubView(); }
    return;
  }
  if (d.action === "close" && hub.host === host && host !== me) {
    hubReset();
    if (callApp.kind === "hub") { resetCallApp(); renderStage(); renderVoice(); } else { updateShareBanner(); renderVoice(); }
  }
}

// Once a second: the host's heartbeat (so late arrivals find the lobby), the host leaving, people landing
// in the lobby on their own, and everyone following the host into a game.
function hubTick() {
  const call = voice.call;
  if (!hub.model || !hub.host) return;
  if (!call?.connected || !call.participants.length) return;
  const me = myCallUsername();
  const present = new Set(call.participants.map((p) => p.username));
  if (hub.host === me) {
    if (hub.model.prune(present, Date.now(), 8000)) { sendHubState(); refreshHubView(); }
    else if (Date.now() - hub.lastBeat > 3000) sendHubState();
    return;
  }
  if (!present.has(hub.host)) {
    const next = hub.model.successor(present);
    if (!next) { hubReset(); if (callApp.kind === "hub") { resetCallApp(); renderStage(); renderVoice(); } return; }
    const g = hub.model.game;
    hub.model.setHost(next);
    hub.host = next;
    if (g && !present.has(g.host)) {
      const alt = [...gameSessions.values()].find((x) => x.kind === g.kind && present.has(x.host));
      if (alt) g.host = alt.host; else hub.model.game = null;
    }
    if (callApp.kind === "hub") callApp.host = next;
    if (next === me) {
      toast("You are now the host of the Beacon Games lobby", false);
      if (!callApp.kind) { enterHub(); }
      sendHubState();
    }
    refreshHubView();
    renderVoice();
    return;
  }
  if (hub.optOut.has(hub.host)) return;
  if (!callApp.kind && !callApp.joined) { enterHub(); return; }
  const g = hub.model.game;
  if (callApp.kind === "hub" && g && g.nonce !== hub.skipNonce && present.has(g.host)) hubEnterGame(g);
}
setInterval(hubTick, 1000);

// ---------- Network debug log (the player's own, switched on in Beacon Games) ----------
// Records call-app traffic on this PC so a lag or lost-message report can be diagnosed: message type,
// size, how long it waited to go out, gaps between host updates, Cards request -> answer times and the
// call's data counters. No message contents, chat or sign-in data; other people show as short tags.
// Only kept in memory, only while switched on (stops by itself after 30 minutes), and only leaves this
// PC if the player downloads the file and sends it to someone.
const NetLog = {
  on: false,
  lines: [],
  max: 50000,
  startedAt: 0,
  lastState: new Map(),
  timer: null,
  tag(user) {
    if (!user) return "-";
    if (user === myCallUsername()) return "me";
    let h = 2166136261;
    for (const ch of String(user)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
    return "user#" + (h >>> 0).toString(16).padStart(8, "0");
  },
  add(section, text) {
    if (!this.on) return;
    if (this.lines.length >= this.max) this.lines.shift();
    this.lines.push([section, `${Date.now()} ${text}`]);
  },
  set(on) {
    if (on === this.on) return;
    this.on = on;
    clearInterval(this.timer);
    this.timer = null;
    if (on) {
      this.startedAt = Date.now();
      this.lastState.clear();
      this.add("call", "START recording (stops by itself after 30 min)");
      this.timer = setInterval(() => {
        if (Date.now() - this.startedAt > 30 * 60 * 1000) { this.set(false); toast("Network debug recording stopped (30 minute limit)"); return; }
        const c = voice.call;
        if (c) this.add("call", `CALL connected=${c.connected ? 1 : 0} rtt_ms=${c.rtt_ms} jitter_ms=${c.jitter_ms} data_sent=${c.data_sent ?? "?"} data_received=${c.data_received ?? "?"} data_held=${c.data_held ?? "?"} data_queued=${c.data_queued ?? "?"} people=${(c.participants || []).length} outbox=${callAppOutbox.length}`);
      }, 1000);
    } else {
      this.lines.push(["call", `${Date.now()} STOP recording`]);
    }
  },
  text() {
    const order = ["call", "cards", "brawl", "bomber", "fighter", "streets"];
    const sections = new Map();
    for (const [sec, line] of this.lines) {
      if (!sections.has(sec)) sections.set(sec, []);
      sections.get(sec).push(line);
    }
    const names = [...sections.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    let out = "# Lodestone Beacon player network log\n# Times are Unix milliseconds. user# tags are pseudonymous; \"me\" is this PC.\n"
      + "# OUT = sent by this PC (wait_ms = time queued before sending, post_ms = time to hand it to the call).\n"
      + "# IN = received. gap_ms on host updates = time since the previous one (big gaps feel like lag).\n"
      + "# CALL = the call's counters each second (data_held = times the send buffer was full).\n";
    for (const n of names) out += `\n## ${n}\n` + sections.get(n).join("\n") + "\n";
    return out;
  },
  download() {
    const url = URL.createObjectURL(new Blob([this.text()], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "beacon-game-net.log";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
};
window.BeaconNetLog = NetLog;

// Call-app messages go out one at a time, in order. Parallel requests could overtake each other
// (a Cards "join" arriving after the "req" that follows it), and a burst of game snapshots used to
// queue up behind the browser's connection limit, which is felt as lag. A game snapshot ("state")
// still waiting to go out is replaced by a newer one for the same game session: only the latest matters.
const callAppOutbox = [];
let callAppSending = false;

function sendCallApp(payload) {
  return new Promise((resolve) => {
    const at = Date.now();
    if (payload && payload.action === "state") {
      const key = `${payload.app}|${payload.host || payload.session || ""}`;
      const old = callAppOutbox.find((m) => m.key === key);
      if (old) {
        old.payload = payload;
        old.waiters.push(resolve);
        if (NetLog.on) NetLog.add(payload.app || "call", `OUT-REPLACED ${payload.app} state (an older update was still waiting)`);
        return;
      }
      callAppOutbox.push({ key, payload, waiters: [resolve], at });
    } else {
      callAppOutbox.push({ key: null, payload, waiters: [resolve], at });
    }
    pumpCallAppOutbox();
  });
}

async function pumpCallAppOutbox() {
  if (callAppSending) return;
  callAppSending = true;
  try {
    while (callAppOutbox.length) {
      const m = callAppOutbox.shift();
      const t0 = Date.now();
      let failed = "";
      try { await api("/api/voice/app", m.payload); } catch (e) { failed = ` error="${String(e?.message || e).slice(0, 80)}"`; }
      if (NetLog.on) {
        const p = m.payload || {};
        let bytes = 0;
        try { bytes = JSON.stringify(p).length; } catch {}
        NetLog.add(p.app || "call", `OUT ${p.app} ${p.action} bytes=${bytes} wait_ms=${t0 - (m.at || t0)} post_ms=${Date.now() - t0} queued=${callAppOutbox.length}${failed}`);
      }
      for (const w of m.waiters) w();
    }
  } finally {
    callAppSending = false;
  }
}

function myCallUsername() {
  return voice.call?.participants?.find((p) => p.me)?.username || current().sp?.me || "";
}

function callAppsDialog() {
  if (!voice.call) return toast("Join a voice channel first", true);
  ask("Call apps", `
    <p class="muted">Watch or play together in this call, end-to-end encrypted.</p>
    <div class="app-cards">
      <button type="button" class="app-card" id="app-yt"><span class="app-card-ic">📺</span><span class="app-card-body"><b>YouTube Watch Together</b><small>Browse &amp; search YouTube ad-free; anyone in the call can queue videos</small></span></button>
      <button type="button" class="app-card" id="app-jf"><span class="app-card-ic">🎬</span><span class="app-card-body"><b>Jellyfin Watch Together</b><small>Stream from your Jellyfin server with per-user volume and subtitles</small></span></button>
      ${state.bridge ? `<button type="button" class="app-card" id="app-emu"><span class="app-card-ic">🎮</span><span class="app-card-body"><b>Play Together (Emulator)</b><small>Pick an emulator system &amp; game from Lodestone and play with friends (P2–P4)</small></span></button>` : ""}
      <button type="button" class="app-card" id="app-beacon-games"><span class="app-card-ic">🕹️</span><span class="app-card-body"><b>Beacon Games</b><small>Built-in arcade games: Bombers, Brawl, Streets, and Cards</small></span></button>
    </div>
  `, null);
  $("#app-yt").onclick = () => { $("#dlg").close(); youtubePickerDialog(false); };
  $("#app-jf").onclick = () => { $("#dlg").close(); jellyfinDialog(); };
  if ($("#app-emu")) $("#app-emu").onclick = () => { $("#dlg").close(); emuPickerDialog(); };
  $("#app-beacon-games").onclick = () => { $("#dlg").close(); beaconGamesDialog(); };
}

// Solo play: Beacon Games and the shop work anywhere, with no call. The game gets its own full-window
// layer, you are the host, and nothing is sent to anyone (sendApp does nothing).
let soloGame = null; // { kind, mod }
function closeSoloGame() {
  const layer = document.getElementById("solo-games");
  if (soloGame) { try { soloGame.mod?.unmount?.(); } catch {} soloGame = null; }
  if (document.fullscreenElement && layer && document.fullscreenElement === layer) document.exitFullscreen?.().catch(() => {});
  if (layer) layer.remove();
}
function soloLaunch(kind) {
  const me = current().sp?.me || "You";
  closeSoloGame();
  const mod = GAME_MODS()[kind];
  if (!mod) return toast("That game isn't available", true);
  const layer = document.createElement("div");
  layer.id = "solo-games";
  layer.innerHTML = `<div class="solo-bar"><b>${esc(GAME_TITLES[kind])}</b> <span class="muted">Solo, nothing is sent to anyone</span><span class="grow"></span><button type="button" class="ghost" data-solo-shop>${ic("beacon")} Shop</button><button type="button" class="ghost" data-solo-close>${ic("close")} Close</button></div><div id="solo-stage" class="solo-stage"></div>`;
  document.body.appendChild(layer);
  const stage = layer.querySelector("#solo-stage");
  const ctx = {
    me, isHost: true, host: me, server: "local", sendApp: async () => {}, profileOf, ic, esc, toast,
    onHide: closeSoloGame, onHideControls: () => {}, onLeave: closeSoloGame, onStop: closeSoloGame,
  };
  layer.querySelector("[data-solo-close]").onclick = closeSoloGame;
  layer.querySelector("[data-solo-shop]").onclick = () => window.BeaconCosmetics?.openShop?.();
  soloGame = { kind, mod };
  mod.mount(stage, ctx);
}
function soloGamesDialog() {
  ask("Beacon Games", `
    <p class="muted">Play on your own, no call needed. Your Beacons and unlocks carry over to calls.</p>
    <div class="app-cards">
      ${Object.keys(GAME_TITLES).map((k) => `<button type="button" class="app-card" data-solo="${k}"><span class="app-card-ic">🕹️</span><span class="app-card-body"><b>${esc(GAME_TITLES[k])}</b><small>Single player</small></span></button>`).join("")}
      <button type="button" class="app-card" id="solo-shop"><span class="app-card-ic">✦</span><span class="app-card-body"><b>Beacon Shop &amp; Costumes</b><small>Unlock &amp; equip heroes, bomb skins, card tables, backs and music</small></span></button>
    </div>
  `, null);
  document.querySelectorAll("#dlg [data-solo]").forEach((b) => { b.onclick = () => { $("#dlg").close(); soloLaunch(b.dataset.solo); }; });
  $("#solo-shop").onclick = () => { $("#dlg").close(); window.BeaconCosmetics?.openShop?.(); };
}

function beaconGamesDialog() {
  if (!voice.call) return soloGamesDialog();
  openHub();
}

function netDebugDialog() {
  ask("Network debug", `
    <div class="row mt-sm">
      <button type="button" class="ghost" id="app-netlog-toggle">${NetLog.on ? "⏹ Stop network debug" : "🐞 Record network debug"}</button>
      <button type="button" class="ghost" id="app-netlog-dl">Download log${NetLog.lines.length ? ` (${NetLog.lines.length})` : ""}</button>
    </div>
    <p class="muted">For lag or game errors: record while it happens, then download the log and send it to your server admin. It has no chat, cards or sign-in data, and stays on this PC unless you send it.</p>
  `, null);
  $("#app-netlog-toggle").onclick = () => {
    NetLog.set(!NetLog.on);
    toast(NetLog.on ? "Recording network debug (stops after 30 min)" : "Network debug recording stopped");
    netDebugDialog();
  };
  $("#app-netlog-dl").onclick = () => {
    if (!NetLog.lines.length) return toast("Nothing recorded yet", true);
    NetLog.download();
  };
}

function youtubeSignInDialog(cfg, returnToPicker) {
  const hasYtDlp = !!cfg?.has_yt_dlp;
  const hasBridge = !!cfg?.has_bridge;
  const browsers = ["firefox", "chrome", "chromium", "brave", "edge", "vivaldi", "opera"];
  ask("YouTube sign-in (optional)", `
    <p class="muted m-0">Signing in helps when YouTube blocks unauthenticated streams or for age-restricted videos. Credentials stay on your device only.</p>
    ${hasBridge ? `
      <div class="row mb-md">
        <button type="button" class="primary" id="yt-use-window">Sign in with YouTube</button>
        <small class="muted">Opens YouTube's sign-in page</small>
      </div>
    ` : ""}
    ${hasYtDlp ? `
      <label>Or use cookies from your browser
        <select id="yt-browser">${browsers.map((b) => `<option value="${b}">${b[0].toUpperCase() + b.slice(1)}</option>`).join("")}</select>
      </label>
      <div class="row mb-md"><button type="button" class="ghost" id="yt-use-browser">Use browser cookies</button></div>
    ` : (!hasBridge ? '<p class="muted">Install <code>yt-dlp</code> to use browser cookies automatically, or paste a Cookie header below.</p>' : "")}
    <label>Or paste YouTube <code>Cookie</code> header
      <input id="yt-cookie" type="password" placeholder="SAPISID=...; SID=...; ...">
    </label>
    <p id="yt-login-err" class="err"></p>
  `, "Save cookies");
  if (hasBridge) {
    $("#yt-use-window").onclick = async () => {
      const btn = $("#yt-use-window");
      btn.disabled = true;
      btn.textContent = "Waiting for sign-in…";
      $("#yt-login-err").textContent = "";
      try {
        await api("/api/youtube/login", { mode: "window" });
        $("#dlg").close();
        toast("Signed in to YouTube");
        if (returnToPicker) returnToPicker();
      } catch (e) {
        $("#yt-login-err").textContent = e.message;
        btn.disabled = false;
        btn.textContent = "Sign in with YouTube";
      }
    };
  }
  if (hasYtDlp) {
    $("#yt-use-browser").onclick = async () => {
      try {
        await api("/api/youtube/login", { mode: "browser", browser: $("#yt-browser").value });
        $("#dlg").close();
        toast("YouTube browser cookies enabled");
        if (returnToPicker) returnToPicker();
      } catch (e) { $("#yt-login-err").textContent = e.message; }
    };
  }
  return async () => {
    const cookie = $("#yt-cookie").value.trim();
    if (!cookie) { $("#yt-login-err").textContent = "Paste a Cookie header or sign in above"; return false; }
    try {
      await api("/api/youtube/login", { mode: "cookies", cookie });
      toast("YouTube cookies saved");
      if (returnToPicker) setTimeout(returnToPicker, 0);
      return true;
    } catch (e) { $("#yt-login-err").textContent = e.message; return false; }
  };
}

function youtubePickerDialog(queueOnly) {
  const me = myCallUsername();
  const isHost = !callApp.kind || callApp.host === me;
  ask(queueOnly ? "Add YouTube video to queue" : "YouTube Watch Together", `
    <div id="yt-auth-row" class="row row-between mb-sm">
      <small id="yt-auth-status" class="muted">Checking YouTube account…</small>
      <button type="button" class="ghost hidden" id="yt-auth-btn">Sign in</button>
    </div>
    <div class="row mb-sm">
      <input id="yt-q" class="grow" placeholder="Search YouTube or paste a video link…">
      <button type="button" class="primary" id="yt-go">Search</button>
    </div>
    <div id="yt-results" class="yt-grid"><p class="muted">Loading videos…</p></div>
  `, null);
  api("/api/youtube/config").then((cfg) => {
    const st = $("#yt-auth-status"), btn = $("#yt-auth-btn");
    if (!st || !btn) return;
    btn.classList.remove("hidden");
    if (cfg.signed_in) {
      st.textContent = cfg.mode === "browser" ? `Using ${cfg.browser} YouTube cookies` : "Signed in to YouTube";
      btn.textContent = "Sign out";
      btn.onclick = async () => {
        await fetch("/api/youtube/config", { method: "DELETE", headers: { "x-beacon-token": TOKEN } });
        toast("Signed out of YouTube");
        youtubePickerDialog(queueOnly);
      };
    } else {
      st.textContent = "Not signed in to YouTube (optional)";
      btn.textContent = "Sign in";
      btn.onclick = () => youtubeSignInDialog(cfg, () => youtubePickerDialog(queueOnly));
    }
  }).catch(() => {});
  const pickVideo = async (id, title, asQueue) => {
    $("#dlg").close();
    const shouldQueue = callApp.kind === "youtube" && (asQueue || queueOnly || !isHost);
    if (shouldQueue) {
      const item = { id, title: title || id, addedBy: me, qid: `${me}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` };
      callApp.ytQueue.push(item);
      await sendCallApp({ app: "youtube", action: "queue", item });
      const stageBox = $("#call-app-stage");
      if (stageBox && !callApp.hidden) renderYtQueue(stageBox, callApp.host === me);
      toast(`Queued: ${item.title}`);
      return;
    }
    Object.assign(callApp, { kind: "youtube", host: me, id, title: title || "YouTube", playing: true, time: 0, updatedAt: Date.now(), joined: true, hidden: false });
    voice.view = true;
    await sendCallApp({ app: "youtube", action: "start", host: me, id, title: callApp.title, playing: true, time: 0, queue: callApp.ytQueue });
    renderStage();
    renderVoice();
  };
  const runSearch = async (q = "") => {
    const direct = parseYouTubeId(q);
    if (direct) return pickVideo(direct, "YouTube video", !!queueOnly || !isHost);
    const box = $("#yt-results");
    if (!box) return;
    box.innerHTML = '<p class="muted">Searching…</p>';
    try {
      const { videos } = await api(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      if (!videos.length) { box.innerHTML = '<p class="muted">No videos found. Try another search or paste a YouTube link.</p>'; return; }
      box.innerHTML = videos.map((v, i) => `
        <div class="yt-card" data-yt-i="${i}">
          <img src="${esc(v.thumb)}" alt="">
          <b>${esc(v.title)}</b>
          <small>${esc(v.channel)}${v.duration ? " · " + esc(v.duration) : ""}</small>
          <div class="row">
            ${!queueOnly && isHost ? `<button type="button" class="primary" data-yt-play="${i}">Play</button>` : ""}
            <button type="button" class="${queueOnly || !isHost ? "primary" : "ghost"}" data-yt-q="${i}">+ Queue</button>
          </div>
        </div>`).join("");
      box.onclick = (e) => {
        const p = e.target.closest("[data-yt-play]");
        const qb = e.target.closest("[data-yt-q]");
        const idx = p ? Number(p.dataset.ytPlay) : qb ? Number(qb.dataset.ytQ) : -1;
        if (idx < 0 || !videos[idx]) return;
        pickVideo(videos[idx].id, videos[idx].title, !!qb);
      };
    } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  $("#yt-go").onclick = () => runSearch($("#yt-q").value);
  $("#yt-q").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); runSearch($("#yt-q").value); } };
  runSearch("");
}

function ytCmd(func, args = []) {
  const f = $("#yt-frame");
  if (!f?.contentWindow) return;
  f.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}

function renderYtQueue(box, isHost) {
  const qEl = box.querySelector("#yt-queue");
  if (!qEl) return;
  const q = callApp.ytQueue || [];
  qEl.innerHTML = (q.length ? `<small class="muted">Up next (${q.length}):</small>` + q.map((it, i) => `
    <span class="yt-q-item" title="${esc(it.title)} (added by ${esc(it.addedBy)})">
      <span>${esc(it.title)}</span>
      ${isHost ? `<button type="button" class="ghost" data-yt-rm="${i}" title="Remove">×</button>` : ""}
    </span>`).join("") : '<small class="muted">Queue is empty — anyone in the call can add videos.</small>')
    + (isHost && q.length ? `<button type="button" class="ghost" id="yt-next">Next ▶</button>` : "");
  qEl.onclick = (e) => {
    const rm = e.target.closest("[data-yt-rm]");
    if (rm && isHost) {
      const idx = Number(rm.dataset.ytRm);
      callApp.ytQueue.splice(idx, 1);
      sendCallApp({ app: "youtube", action: "set-queue", host: callApp.host, queue: callApp.ytQueue });
      renderYtQueue(box, isHost);
    }
    if (e.target.closest("#yt-next") && isHost) playNextYouTube();
  };
}

function playNextYouTube() {
  const me = myCallUsername();
  if (callApp.host !== me || !callApp.ytQueue.length) return;
  const next = callApp.ytQueue.shift();
  Object.assign(callApp, { id: next.id, title: next.title, playing: true, time: 0, updatedAt: Date.now() });
  sendCallApp({ app: "youtube", action: "start", host: me, id: next.id, title: next.title, playing: true, time: 0, queue: callApp.ytQueue });
  renderStage();
}

const PLAY_IC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 5v14l11-7z"/></svg>';
const PAUSE_IC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>';

function setPlayBtn(btn, playing) {
  if (!btn) return;
  btn.innerHTML = playing ? PAUSE_IC : PLAY_IC;
  btn.title = playing ? "Pause" : "Play";
}

function videoOverlayHTML(prefix, isHost, duration) {
  return `<div class="vid-overlay">
    <div class="vid-ctrl-bar">
      ${isHost ? `<button type="button" class="vid-play-btn" id="${prefix}-play" title="${callApp.playing ? "Pause" : "Play"}">${callApp.playing ? PAUSE_IC : PLAY_IC}</button>` : ""}
      <span id="${prefix}-time" class="vid-time">${fmtSec(callApp.time)}</span>
      <input type="range" class="vid-seek" id="${prefix}-seek" min="0" max="${Math.max(1, Math.floor(duration || 1))}" value="${Math.floor(callApp.time || 0)}" ${isHost ? "" : "disabled"}>
      <span id="${prefix}-dur" class="vid-time">${fmtSec(duration || 0)}</span>
    </div>
  </div>`;
}

function bindSeekBar(vid, seekEl, timeEl, durEl, isHost, onSeekCommit, opts = {}) {
  if (!vid || !seekEl) return;
  let scrubbing = false;
  const getOffset = opts.getOffset || (() => 0);
  const fallbackDur = Number(opts.duration || 0);
  const syncDur = () => {
    const vd = (vid.duration && isFinite(vid.duration)) ? (getOffset() + vid.duration) : 0;
    const dur = Math.max(vd, fallbackDur);
    if (dur > 0) {
      seekEl.max = Math.floor(dur);
      if (durEl) durEl.textContent = fmtSec(dur);
    }
  };
  syncDur();
  vid.addEventListener("loadedmetadata", syncDur);
  vid.addEventListener("durationchange", syncDur);
  vid.addEventListener("timeupdate", () => {
    syncDur();
    if (!scrubbing) {
      const cur = getOffset() + (vid.currentTime || 0);
      seekEl.value = Math.floor(cur);
      if (timeEl) timeEl.textContent = fmtSec(cur);
    }
  });
  if (!isHost) return;
  seekEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); scrubbing = true; });
  seekEl.addEventListener("input", () => {
    scrubbing = true;
    const t = Number(seekEl.value);
    if (timeEl) timeEl.textContent = fmtSec(t);
  });
  const commit = () => {
    if (!scrubbing) return;
    scrubbing = false;
    const t = Number(seekEl.value);
    if (isFinite(t)) {
      callApp.time = t;
      if (opts.onSeek) opts.onSeek(t);
      else vid.currentTime = t;
      if (onSeekCommit) onSeekCommit(t);
    }
  };
  seekEl.addEventListener("change", commit);
  seekEl.addEventListener("pointerup", commit);
  seekEl.addEventListener("pointercancel", () => { scrubbing = false; });
}

function bindVideoPlayback(vid, toggleBtn, onFail) {
  vid.volume = callApp.volume / 100;
  const tryPlay = () => {
    if (!callApp.playing) return;
    vid.play().catch(() => {
      toast("Click the video to start playback", false);
      vid.controls = true;
    });
  };
  vid.onloadedmetadata = () => {
    if (callApp.time > 0) vid.currentTime = callApp.time;
    tryPlay();
  };
  vid.onplay = () => {
    vid.controls = false;
    callApp.playing = true;
    setPlayBtn(toggleBtn, true);
  };
  vid.onpause = () => {
    callApp.playing = false;
    setPlayBtn(toggleBtn, false);
  };
  vid.onerror = () => {
    if (onFail) onFail();
    else toast("Couldn't play this video stream", true);
  };
  if (vid.readyState >= 1) {
    if (callApp.time > 0) vid.currentTime = callApp.time;
    tryPlay();
  }
}

function ytIframeCmd(iframe, func, args) {
  if (!iframe?.contentWindow) return;
  try {
    iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func, args: args || [] }), "*");
  } catch {}
}

function mountCallAppStage() {
  const box = $("#call-app-stage");
  if (!box) return;
  const me = myCallUsername();
  const isHost = callApp.host === me;
  if (callApp.kind === "youtube") {
    const src = `/api/youtube/stream?id=${encodeURIComponent(callApp.id)}&t=${encodeURIComponent(TOKEN)}`;
    box.innerHTML = `
      <div class="app-bar">
        <b>📺 ${esc(callApp.title || "YouTube Watch Together")}</b> <small class="muted">hosted by ${esc(profileOf(callApp.host).name || callApp.host)}</small>
        <span class="grow"></span>
        <label class="app-vol" title="Your volume"><span>${ic("volume")}</span><input type="range" id="app-vol" min="0" max="100" value="${callApp.volume}"></label>
        <button type="button" class="ghost" id="app-hide-ctrls" title="Hide all controls except video and user strip">Hide controls</button>
        <button type="button" class="ghost" id="yt-add-q">+ Queue video</button>
        ${isHost ? `
          <button type="button" class="ghost" id="yt-change">Browse</button>
          <button type="button" class="danger" id="yt-stop">Stop</button>
        ` : `<button type="button" class="ghost" id="app-hide">Hide</button><button type="button" class="ghost" data-leave-app="1">Leave</button>`}
      </div>
      <div class="app-video-wrap"><video id="yt-video" src="${src}" playsinline ${callApp.playing ? "autoplay" : ""}></video>${videoOverlayHTML("yt", isHost, 0)}</div>
      <div id="yt-queue" class="yt-queue"></div>`;
    renderYtQueue(box, isHost);
    const vid = $("#yt-video");
    const playBtn = $("#yt-play");
    callApp.ytIframeState = { playing: callApp.playing, time: callApp.time || 0, ready: false };
    if (vid) {
      vid.onloadedmetadata = () => {
        if ((callApp.time || 0) > 1 && isFinite(vid.duration) && callApp.time < vid.duration) {
          vid.currentTime = callApp.time;
        }
        if (callApp.playing) vid.play().catch(() => {});
        else vid.pause();
      };
    }
    bindVideoPlayback(vid, playBtn, () => {
      const wrap = box.querySelector(".app-video-wrap");
      if (wrap) {
        const start = Math.floor(callApp.time || 0);
        const origin = encodeURIComponent(window.location.origin);
        wrap.innerHTML = `<iframe id="yt-iframe" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(callApp.id)}?autoplay=${callApp.playing ? 1 : 0}&start=${start}&rel=0&enablejsapi=1&origin=${origin}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`;
        const iframe = $("#yt-iframe");
        if (iframe) {
          iframe.onload = () => {
            try {
              iframe.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
            } catch {}
            ytIframeCmd(iframe, "setVolume", [callApp.volume]);
            if (callApp.time > 1) ytIframeCmd(iframe, "seekTo", [callApp.time, true]);
            ytIframeCmd(iframe, callApp.playing ? "playVideo" : "pauseVideo");
          };
          if (!window._ytMsgBound) {
            window._ytMsgBound = true;
            window.addEventListener("message", (ev) => {
              if (!ev.origin.includes("youtube")) return;
              let msg;
              try { msg = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data; } catch { return; }
              if (msg?.event === "infoDelivery" && msg.info && callApp.kind === "youtube") {
                const st = callApp.ytIframeState || (callApp.ytIframeState = {});
                st.ready = true;
                if (typeof msg.info.currentTime === "number") st.time = msg.info.currentTime;
                if (typeof msg.info.playerState === "number") {
                  const wasPlaying = st.playing;
                  if (msg.info.playerState === 1) st.playing = true;
                  else if (msg.info.playerState === 2 || msg.info.playerState === 0) st.playing = false;
                  if (callApp.host === myCallUsername() && wasPlaying !== st.playing) {
                    callApp.playing = st.playing;
                    callApp.time = st.time || 0;
                    sendCallApp({ app: "youtube", action: "sync", host: callApp.host, id: callApp.id, playing: callApp.playing, time: callApp.time });
                  }
                }
              }
            });
          }
        }
      }
    });
    $("#yt-add-q").onclick = () => youtubePickerDialog(true);
    $("#app-vol").oninput = (e) => {
      callApp.volume = Number(e.target.value);
      if (vid.isConnected) vid.volume = callApp.volume / 100;
      const iframe = $("#yt-iframe");
      if (iframe) ytIframeCmd(iframe, "setVolume", [callApp.volume]);
    };
    const hideBtn = $("#app-hide");
    if (hideBtn) hideBtn.onclick = () => { callApp.hidden = true; renderStage(); };
    const hideCtrlsBtn = $("#app-hide-ctrls");
    if (hideCtrlsBtn) hideCtrlsBtn.onclick = () => { callApp.hideControls = true; renderStage(); };
    bindSeekBar(vid, $("#yt-seek"), $("#yt-time"), $("#yt-dur"), isHost, (t) => {
      sendCallApp({ app: "youtube", action: "sync", host: me, id: callApp.id, playing: !vid.paused, time: t });
    });
    if (isHost) {
      vid.onended = () => { if (callApp.ytQueue.length) playNextYouTube(); };
      const sendVidSync = () => {
        if (callApp.kind !== "youtube" || callApp.host !== me || !vid.isConnected) return;
        callApp.playing = !vid.paused;
        callApp.time = vid.currentTime || 0;
        setPlayBtn(playBtn, callApp.playing);
        sendCallApp({ app: "youtube", action: "sync", host: me, id: callApp.id, playing: callApp.playing, time: callApp.time });
      };
      vid.addEventListener("play", sendVidSync);
      vid.addEventListener("pause", sendVidSync);
      vid.addEventListener("seeked", sendVidSync);
      const togglePlay = () => {
        if (vid.paused) vid.play().catch(() => {}); else vid.pause();
      };
      if (playBtn) playBtn.onclick = (e) => { e.stopPropagation(); togglePlay(); };
      vid.onclick = () => togglePlay();
      $("#yt-change").onclick = () => youtubePickerDialog(false);
      $("#yt-stop").onclick = async () => {
        await sendCallApp({ app: "youtube", action: "stop", host: me });
        resetCallApp();
        renderStage();
        renderVoice();
      };
      clearInterval(ytTimer);
      ytTimer = setInterval(() => {
        if (callApp.kind !== "youtube" || callApp.host !== me) return clearInterval(ytTimer);
        const iframe = $("#yt-iframe");
        if (vid.isConnected) {
          callApp.time = vid.currentTime;
          callApp.playing = !vid.paused;
          sendCallApp({ app: "youtube", action: "sync", host: me, id: callApp.id, playing: callApp.playing, time: vid.currentTime });
        } else if (iframe && iframe.isConnected) {
          const st = callApp.ytIframeState || {};
          if (typeof st.time === "number") callApp.time = st.time;
          if (typeof st.playing === "boolean") callApp.playing = st.playing;
          sendCallApp({ app: "youtube", action: "sync", host: me, id: callApp.id, playing: callApp.playing, time: callApp.time });
        } else {
          clearInterval(ytTimer);
        }
      }, 2000);
    } else {
      sendCallApp({ app: "youtube", action: "ask-sync" });
    }
  } else if (callApp.kind === "jellyfin") {
    mountJellyfinStage(box, isHost, me);
  } else if (callApp.kind === "emu") {
    mountEmuStage(box, isHost, me);
  } else if (callApp.kind === "hub") {
    mountHubStage(box);
  } else if (callApp.kind === "bomber") {
    window.BeaconBomber?.mount(box, bomberCtx(isHost, me));
    attachGameFullscreenBtn(box);
  } else if (callApp.kind === "brawl") {
    window.BeaconBrawl?.mount(box, brawlCtx(isHost, me));
    attachGameFullscreenBtn(box);
  } else if (callApp.kind === "fighter") {
    window.BeaconFighter?.mount(box, fighterCtx(isHost, me));
    attachGameFullscreenBtn(box);
  } else if (callApp.kind === "streets") {
    window.BeaconStreets?.mount(box, streetsCtx(isHost, me));
    attachGameFullscreenBtn(box);
  } else if (callApp.kind === "cards") {
    window.BeaconCards?.mount(box, cardsCtx(isHost, me));
    attachGameFullscreenBtn(box);
  }
}

// Game fullscreen has its own shortcuts: F11 on the keyboard and the Select/Back button on a controller.
// Nothing a game uses for play is bound to either.
function toggleGameFullscreen(box) {
  if (!box) return;
  if (document.fullscreenElement === box) {
    document.exitFullscreen?.().catch(() => {});
    box.classList.remove("game-fullscreen");
  } else if (box.classList.contains("game-fullscreen")) {
    box.classList.remove("game-fullscreen");
  } else if (box.requestFullscreen) {
    box.requestFullscreen().catch(() => { box.classList.add("game-fullscreen"); });
  } else {
    box.classList.add("game-fullscreen");
  }
  setTimeout(updateGameFsPeople, 0);
  const btn = box.querySelector("[data-game-fullscreen]");
  if (btn) {
    const isFs = document.fullscreenElement === box || box.classList.contains("game-fullscreen");
    btn.innerHTML = isFs ? `${ic("close")} Exit Full` : `${ic("expand")} Fullscreen`;
  }
}
// Leaving a game also leaves fullscreen.
function exitGameFullscreen() {
  const box = document.querySelector("#call-app-stage");
  if (document.fullscreenElement && (!box || document.fullscreenElement === box || box.contains(document.fullscreenElement))) {
    document.exitFullscreen?.().catch(() => {});
  }
  if (box) box.classList.remove("game-fullscreen");
}
function gameIsOpen() {
  const box = document.querySelector("#call-app-stage");
  return !!(box && !box.classList.contains("hidden") && box.querySelector("[data-game-fullscreen]"));
}
document.addEventListener("keydown", (e) => {
  if (e.key === "F11" && gameIsOpen()) { e.preventDefault(); toggleGameFullscreen(document.querySelector("#call-app-stage")); }
});
(function padFullscreenLoop() {
  if (gameIsOpen() && window.BeaconInput?.padEdge?.("fs-toggle", 8) && !window.BeaconInput.isOpen?.()) {
    toggleGameFullscreen(document.querySelector("#call-app-stage"));
  }
  requestAnimationFrame(padFullscreenLoop);
})();

// While a game is fullscreen in a call, everyone in the call shows in their own bar along the bottom,
// with their camera when it is on, so the game doesn't hide the people you're playing with.
function updateGameFsPeople() {
  const box = document.querySelector("#call-app-stage");
  if (!box) return;
  const call = voice.call;
  const isFs = !!call && (document.fullscreenElement === box || box.classList.contains("game-fullscreen")) && gameIsOpen();
  let bar = box.querySelector(":scope > .game-fs-people");
  if (!isFs) { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "game-fs-people";
    box.appendChild(bar);
  }
  const html = call.participants.map((p) => {
    const cam = p.me ? call.camera : p.camera && call.cameras.includes(p.slot);
    const name = esc(profileOf(p.username).name || p.username) + (p.me ? " (you)" : "");
    return `<div class="fs-tile ${p.speaking ? "speaking" : ""}" data-fs-slot="${p.slot}">${cam ? `<img data-stream="c${p.slot}" alt="${name}'s camera">` : avatarHTML(p.username)}<span class="fs-name">${name}</span></div>`;
  }).join("");
  if (bar._html !== html) {
    bar._html = html;
    bar.innerHTML = html;
    for (const img of bar.querySelectorAll("img[data-stream]")) {
      const u = streams.get(img.dataset.stream)?.url;
      if (u) img.src = u;
    }
  }
}
document.addEventListener("fullscreenchange", () => updateGameFsPeople());

function attachGameFullscreenBtn(box) {
  if (!box || box.querySelector("[data-game-fullscreen]")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ghost game-fs-btn";
  btn.dataset.gameFullscreen = "1";
  btn.title = "Toggle Fullscreen (Esc to exit)";
  const syncLabel = () => {
    const isFs = document.fullscreenElement === box || box.classList.contains("game-fullscreen");
    btn.innerHTML = isFs ? `${ic("close")} Exit Full` : `${ic("expand")} Fullscreen`;
  };
  syncLabel();
  // The button never takes keyboard focus, so game keys (Space, Enter, arrows) or a controller's A can't re-press it.
  btn.tabIndex = -1;
  btn.title = "Toggle Fullscreen (F11, or Select on a controller)";
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  btn.addEventListener("click", () => { toggleGameFullscreen(box); btn.blur(); syncLabel(); });
  const onFsChange = () => {
    if (!btn.isConnected) { document.removeEventListener("fullscreenchange", onFsChange); return; }
    syncLabel();
  };
  document.addEventListener("fullscreenchange", onFsChange);
  const bar = box.querySelector(".bomber-bar, .app-bar");
  if (bar) {
    bar.appendChild(btn);
  } else {
    btn.classList.add("floating");
    box.appendChild(btn);
  }
}

function cardsCtx(isHost, me) {
  return {
    me,
    isHost,
    host: callApp.host,
    sendApp: gameSend,
    profileOf,
    esc,
    toast,
    onHide: () => { callApp.hidden = true; renderStage(); },
    onHideControls: () => { callApp.hideControls = true; renderStage(); },
    onLeave: async () => {
      await leaveGameSession();
      resetCallApp(); afterGameExit(false);
      renderStage();
      renderVoice();
    },
    onStop: async () => {
      await sendCallApp({ app: "cards", action: "stop", host: me, session: me });
      gameSessions.delete("cards:" + me);
      resetCallApp(); afterGameExit(true);
      renderStage();
      renderVoice();
    },
  };
}

function streetsCtx(isHost, me) {
  return {
    me,
    isHost,
    host: callApp.host,
    sendApp: gameSend,
    profileOf,
    esc,
    toast,
    onHide: () => { callApp.hidden = true; renderStage(); },
    onHideControls: () => { callApp.hideControls = true; renderStage(); },
    onStop: async () => {
      await sendCallApp({ app: "streets", action: "stop", host: me, session: me });
      gameSessions.delete("streets:" + me);
      resetCallApp(); afterGameExit(true);
      renderStage();
      renderVoice();
    },
  };
}

function fighterCtx(isHost, me) {
  return {
    me, isHost, host: callApp.host, sendApp: gameSend, profileOf, esc, toast,
    onLeave: async () => { await leaveGameSession(); resetCallApp(); afterGameExit(false); renderStage(); renderVoice(); },
    onStop: async () => {
      await sendCallApp({ app: "fighter", action: "stop", host: me, session: me });
      gameSessions.delete("fighter:" + me);
      resetCallApp(); afterGameExit(true); renderStage(); renderVoice();
    },
  };
}

function brawlCtx(isHost, me) {
  return {
    me,
    isHost,
    host: callApp.host,
    sendApp: gameSend,
    profileOf,
    esc,
    toast,
    onHide: () => { callApp.hidden = true; renderStage(); },
    onHideControls: () => { callApp.hideControls = true; renderStage(); },
    onStop: async () => {
      await sendCallApp({ app: "brawl", action: "stop", host: me, session: me });
      gameSessions.delete("brawl:" + me);
      resetCallApp(); afterGameExit(true);
      renderStage();
      renderVoice();
    },
  };
}

function bomberCtx(isHost, me) {
  return {
    me,
    isHost,
    host: callApp.host,
    server: voice.call?.server || state.sel.server || "local",
    sendApp: gameSend,
    profileOf,
    ic,
    esc,
    toast,
    onHide: () => { callApp.hidden = true; renderStage(); },
    onHideControls: () => { callApp.hideControls = true; renderStage(); },
    onStop: async () => {
      await sendCallApp({ app: "bomber", action: "stop", host: me, session: me });
      gameSessions.delete("bomber:" + me);
      resetCallApp(); afterGameExit(true);
      renderStage();
      renderVoice();
    },
  };
}

function handleCallApp(d) {
  if (!voice.call || !d?.app) return;
  if (NetLog.on) {
    let bytes = 0;
    try { bytes = JSON.stringify(d).length; } catch {}
    let extra = "";
    if (d.action === "state") {
      const k = `${d.app}|${d.host || d.session || ""}`;
      const now = Date.now();
      const prev = NetLog.lastState.get(k);
      NetLog.lastState.set(k, now);
      if (prev) extra = ` gap_ms=${now - prev}`;
    }
    NetLog.add(d.app, `IN ${d.app} ${d.action || "-"} from=${NetLog.tag(d.user || d.host)} bytes=${bytes}${extra}`);
  }
  const me = myCallUsername();
  if (d.app === "youtube") {
    if (d.action === "stop") {
      if (callApp.kind === "youtube") { resetCallApp(); renderStage(); renderVoice(); }
      return;
    }
    if (d.action === "queue" && d.item) {
      if (!d.item.qid || !callApp.ytQueue.some((x) => x.qid === d.item.qid)) {
        callApp.ytQueue.push(d.item);
      }
      const box = $("#call-app-stage");
      if (callApp.kind === "youtube" && !callApp.hidden && box) renderYtQueue(box, callApp.host === me);
      return;
    }
    if (d.action === "set-queue" && Array.isArray(d.queue)) {
      callApp.ytQueue = d.queue;
      const box = $("#call-app-stage");
      if (callApp.kind === "youtube" && !callApp.hidden && box) renderYtQueue(box, callApp.host === me);
      return;
    }
    if (d.action === "ask-sync") {
      const vid = $("#yt-video");
      const iframe = $("#yt-iframe");
      if (callApp.kind === "youtube" && callApp.host === me) {
        const playing = vid ? !vid.paused : (iframe ? !!(callApp.ytIframeState?.playing ?? callApp.playing) : callApp.playing);
        const time = vid ? vid.currentTime : (iframe && typeof callApp.ytIframeState?.time === "number" ? callApp.ytIframeState.time : callApp.time);
        sendCallApp({ app: "youtube", action: "start", host: me, id: callApp.id, title: callApp.title, playing, time, queue: callApp.ytQueue });
      }
      return;
    }
    if (d.host === me) return;
    const isNewApp = callApp.kind !== "youtube" || callApp.host !== d.host;
    const needMount = callApp.joined && (isNewApp || callApp.id !== d.id);
    callApp.kind = "youtube";
    callApp.host = d.host || "";
    callApp.id = d.id || "";
    if (d.title) callApp.title = d.title;
    if (Array.isArray(d.queue)) callApp.ytQueue = d.queue;
    callApp.playing = !!d.playing;
    callApp.time = Number(d.time || 0);
    callApp.updatedAt = Date.now();
    if (!callApp.joined) { updateShareBanner(); renderVoice(); return; }
    if (needMount) { renderStage(); renderVoice(); return; }
    const vid = $("#yt-video");
    const iframe = $("#yt-iframe");
    if (!callApp.hidden && vid) {
      if (vid.readyState >= 1) {
        if (callApp.playing && vid.paused) vid.play().catch(() => {});
        if (!callApp.playing && !vid.paused) vid.pause();
        if (Math.abs(vid.currentTime - callApp.time) > 1.0) vid.currentTime = callApp.time;
      }
    } else if (!callApp.hidden && iframe) {
      const st = callApp.ytIframeState || {};
      if (callApp.playing && st.playing === false) ytIframeCmd(iframe, "playVideo");
      if (!callApp.playing && st.playing === true) ytIframeCmd(iframe, "pauseVideo");
      if (typeof st.time !== "number" || Math.abs(st.time - callApp.time) > 2.2) {
        ytIframeCmd(iframe, "seekTo", [callApp.time, true]);
        st.time = callApp.time;
      }
    }
  } else if (d.app === "jellyfin") {
    handleJellyfinApp(d, me);
  } else if (d.app === "emu") {
    handleEmuApp(d, me);
  } else if (d.app === "hub") {
    handleHubApp(d, me);
  } else if (d.app === "bomber") {
    handleBomberApp(d, me);
  } else if (d.app === "brawl") {
    handleBrawlApp(d, me);
  } else if (d.app === "fighter") {
    handleFighterApp(d, me);
  } else if (d.app === "streets") {
    handleStreetsApp(d, me);
  } else if (d.app === "cards") {
    handleCardsApp(d, me);
  }
}

function handleStreetsApp(d, me) { handleGameApp("streets", window.BeaconStreets, streetsCtx, d, me); }
function handleBrawlApp(d, me) { handleGameApp("brawl", window.BeaconBrawl, brawlCtx, d, me); }
function handleFighterApp(d, me) { handleGameApp("fighter", window.BeaconFighter, fighterCtx, d, me); }
function handleCardsApp(d, me) { handleGameApp("cards", window.BeaconCards, cardsCtx, d, me); }
function handleBomberApp(d, me) { handleGameApp("bomber", window.BeaconBomber, bomberCtx, d, me); }

function fmtSec(s) {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}:` : `${m}:`) + String(sec).padStart(2, "0");
}

async function jellyfinDialog() {
  let cfg;
  try { cfg = await api("/api/jellyfin/config"); } catch (e) { return toast(e.message, true); }
  if (!cfg.connected) {
    ask("Sign in to Jellyfin", `
      <p class="muted">Connect to your Jellyfin server to watch movies and shows together in this call.</p>
      <label>Server URL<input name="url" required placeholder="https://jellyfin.example"></label>
      <label>Username<input name="username" autocomplete="username"></label>
      <label>Password<input name="password" type="password" autocomplete="current-password"></label>
      <label>Or API key <small class="muted">(optional, from Jellyfin Dashboard → API Keys)</small><input name="api_key" autocomplete="off" placeholder="Leave blank if using password"></label>
    `, "Connect", async (f) => {
      await api("/api/jellyfin/login", { url: f.get("url"), username: f.get("username"), password: f.get("password"), api_key: f.get("api_key") });
      setTimeout(jellyfinDialog, 50);
    });
    return;
  }
  ask("Jellyfin Watch Together", `
    <div class="row mb-sm">
      <span class="grow muted">Signed in as <b>${esc(cfg.username)}</b> on ${esc(cfg.url)}</span>
      <button type="button" class="ghost" id="jf-logout">Sign out</button>
    </div>
    <div id="jf-tabs" class="jf-tabs"></div>
    <div class="row mb-sm"><input id="jf-search" placeholder="Search movies, shows & episodes…" class="grow"><button type="button" class="ghost" id="jf-go">Search</button></div>
    <div id="jf-crumbs" class="jf-crumbs hidden"></div>
    <div id="jf-list" class="jf-grid"><p class="muted">Loading library…</p></div>
  `, null);
  $("#jf-logout").onclick = async () => {
    await fetch("/api/jellyfin/config", { method: "DELETE", headers: { "x-beacon-token": TOKEN } });
    $("#dlg").close();
    jellyfinDialog();
  };
  let activeView = "", stack = [];
  const renderCrumbs = () => {
    const cr = $("#jf-crumbs");
    if (!cr) return;
    if (!stack.length) { cr.classList.add("hidden"); cr.innerHTML = ""; return; }
    cr.classList.remove("hidden");
    cr.innerHTML = `<button type="button" class="ghost" id="jf-back">← Back</button><span>${stack.map((s) => esc(s.name)).join(" › ")}</span>`;
    $("#jf-back").onclick = () => {
      stack.pop();
      const parent = stack.length ? stack[stack.length - 1].id : activeView;
      loadItems("", parent);
    };
  };
  const loadItems = async (q = "", parentId = "") => {
    renderCrumbs();
    const list = $("#jf-list");
    if (!list) return;
    list.innerHTML = '<p class="muted">Loading…</p>';
    try {
      const qs = new URLSearchParams();
      if (q) qs.set("q", q);
      else if (parentId) qs.set("parent_id", parentId);
      const r = await api(`/api/jellyfin/items?${qs}`);
      if (!r.items.length) { list.innerHTML = '<p class="muted">No items found.</p>'; return; }
      list.innerHTML = r.items.map((it, i) => {
        const isContainer = it.type === "Series" || it.type === "Season" || it.type === "BoxSet" || it.type === "Folder";
        const isEp = it.type === "Episode";
        const epTag = isEp && it.season != null ? `S${it.season}E${it.episode ?? ""}` : "";
        const sub = isEp ? `${it.series || ""}${epTag ? " · " + epTag : ""}${it.duration ? " · " + fmtSec(it.duration) : ""}`
          : isContainer ? (it.year ? String(it.year) : it.type)
          : `${it.year ? it.year + " · " : ""}${fmtSec(it.duration)}`;
        const badge = isContainer ? it.type : epTag || (it.type === "Movie" ? "Movie" : "");
        const thumb = it.has_image
          ? `<img class="jf-thumb" src="/api/jellyfin/image?item=${encodeURIComponent(it.id)}&t=${encodeURIComponent(TOKEN)}" alt="" loading="lazy">`
          : `<div class="jf-thumb">${isContainer ? "📁" : "🎬"}</div>`;
        return `<button type="button" class="jf-card ${isEp ? "ep" : ""}" data-jf-idx="${i}">
          ${thumb}
          ${badge ? `<span class="jf-badge">${esc(badge)}</span>` : ""}
          <b>${esc(it.name)}</b>
          <small>${esc(sub)}</small>
        </button>`;
      }).join("");
      list.onclick = async (e) => {
        const b = e.target.closest("[data-jf-idx]");
        if (!b) return;
        const it = r.items[Number(b.dataset.jfIdx)];
        if (!it) return;
        if (it.type === "Series" || it.type === "Season" || it.type === "BoxSet" || it.type === "Folder") {
          stack.push({ id: it.id, name: it.name });
          $("#jf-search").value = "";
          return loadItems("", it.id);
        }
        $("#dlg").close();
        const me = myCallUsername();
        const title = it.series ? `${it.series} — ${it.name}` : it.name;
        const tracks = it.audio_tracks || [];
        const isEnglish = (t) => /^(eng|en|english)$/i.test(t.language || "") || /\benglish\b/i.test(t.title || "");
        const isStereoAac = (t) => /\b(aac|stereo|2\.0)\b/i.test(t.title || "") && !/\b(5\.1|7\.1|eac3|e-ac-3|ac3|dts|truehd)\b/i.test(t.title || "");
        const defAudio = tracks.find((t) => isEnglish(t) && isStereoAac(t))?.index
          ?? tracks.find((t) => t.default && isStereoAac(t))?.index
          ?? tracks.find(isStereoAac)?.index
          ?? tracks.find(isEnglish)?.index
          ?? tracks.find((t) => t.default)?.index
          ?? tracks[0]?.index ?? -1;
        const jfItem = { url: r.url, token: r.token, id: it.id, source: it.source, title, duration: it.duration || 0, subtitles: it.subtitles || [], audio_tracks: tracks, audioIndex: defAudio };
        Object.assign(callApp, { kind: "jellyfin", host: me, id: it.id, title, playing: true, time: 0, updatedAt: Date.now(), joined: true, hidden: false, jfItem, jfSubIndex: -1 });
        voice.view = true;
        await sendCallApp({ app: "jellyfin", action: "start", host: me, item: jfItem, playing: true, time: 0 });
        renderStage();
        renderVoice();
      };
    } catch (e) { list.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  api("/api/jellyfin/views").then((v) => {
    const tabs = $("#jf-tabs");
    if (!tabs) return;
    const all = [{ id: "", name: "Recent" }, ...(v.views || [])];
    tabs.innerHTML = all.map((c) => `<button type="button" class="jf-tab ${c.id === activeView ? "on" : ""}" data-jf-view="${esc(c.id)}">${esc(c.name)}</button>`).join("");
    tabs.onclick = (e) => {
      const tb = e.target.closest("[data-jf-view]");
      if (!tb) return;
      activeView = tb.dataset.jfView;
      stack = [];
      $("#jf-search").value = "";
      for (const el of tabs.querySelectorAll(".jf-tab")) el.classList.toggle("on", el === tb);
      loadItems("", activeView);
    };
  }).catch(() => {});
  $("#jf-go").onclick = () => { stack = []; loadItems($("#jf-search").value); };
  $("#jf-search").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); stack = []; loadItems($("#jf-search").value); } };
  loadItems();
}

function parseVttTime(s) {
  const parts = s.trim().split(":");
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
  return 0;
}

function fmtVttTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = (s % 60).toFixed(3).padStart(6, "0");
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${rem}`;
}

function shiftVtt(vtt, offsetSec) {
  if (!offsetSec || offsetSec <= 0) return vtt;
  const lines = vtt.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let skipCue = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^(\d{1,2}:)?\d{2}:\d{2}\.\d{3}\s*-->\s*(\d{1,2}:)?\d{2}:\d{2}\.\d{3}(.*)$/);
    if (m) {
      const [times, rest] = [line.split("-->"), m[3] || ""];
      const start = parseVttTime(times[0]) - offsetSec;
      const end = parseVttTime(times[1].trim().split(/\s+/)[0]) - offsetSec;
      if (end <= 0) {
        skipCue = true;
        continue;
      }
      skipCue = false;
      out.push(`${fmtVttTime(Math.max(0, start))} --> ${fmtVttTime(end)}${rest}`);
      continue;
    }
    if (skipCue) {
      if (line.trim() === "") skipCue = false;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

function mountJellyfinStage(box, isHost, me) {
  const it = callApp.jfItem;
  if (!it) return;
  const audioIdx = it.audioIndex ?? -1;
  const qs = `url=${encodeURIComponent(it.url)}&item=${encodeURIComponent(it.id)}&source=${encodeURIComponent(it.source)}&token=${encodeURIComponent(it.token)}&audio=${encodeURIComponent(audioIdx)}&t=${encodeURIComponent(TOKEN)}`;
  callApp.jfStreamOffset = Math.max(0, Math.floor(callApp.time || 0));
  const newJfSid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const streamUrl = (startSec) => `/api/jellyfin/stream?${qs}&sid=${encodeURIComponent(newJfSid())}${startSec >= 1 ? `&start=${Math.floor(startSec)}` : ""}`;
  const audioOpts = (it.audio_tracks || []).map((a) => `<option value="${a.index}" ${audioIdx === a.index ? "selected" : ""}>Audio: ${esc(a.title)}</option>`).join("");
  const subOpts = `<option value="-1">Subtitles: Off</option>` + (it.subtitles || []).map((s) => `<option value="${s.index}" ${callApp.jfSubIndex === s.index ? "selected" : ""}>${esc(s.title)}</option>`).join("");
  box.innerHTML = `
    <div class="app-bar">
      <b>🎬 ${esc(it.title)}</b> <small class="muted">hosted by ${esc(profileOf(callApp.host).name || callApp.host)}</small>
      <span class="grow"></span>
      <label class="app-vol" title="Your volume"><span>${ic("volume")}</span><input type="range" id="app-vol" min="0" max="100" value="${callApp.volume}"></label>
      <button type="button" class="ghost" id="app-hide-ctrls" title="Show or hide audio and subtitle dropdowns">${callApp.hideControls ? "Show controls" : "Hide controls"}</button>
      ${isHost ? `<button type="button" class="ghost" id="jf-pick">Change</button><button type="button" class="danger" id="jf-stop">Stop</button>` : `<button type="button" class="ghost" id="app-hide">Hide</button><button type="button" data-leave-app="1" class="ghost">Leave</button>`}
    </div>
    <div class="jf-tracks${callApp.hideControls ? " hidden" : ""}" id="jf-tracks">
      ${isHost && audioOpts ? `<select id="jf-audio" title="Audio track (for everyone)">${audioOpts}</select>` : ""}
      <select id="jf-sub" title="Your subtitles">${subOpts}</select>
    </div>
    <div class="app-video-wrap"><video id="jf-video" src="${streamUrl(callApp.jfStreamOffset)}" playsinline ${callApp.playing ? "autoplay" : ""}></video><div class="vid-buffering" id="jf-buf">Buffering stream…</div>${videoOverlayHTML("jf", isHost, it.duration)}</div>`;
  const vid = $("#jf-video");
  const bufEl = $("#jf-buf");
  const setBuf = (on) => { if (bufEl) bufEl.classList.toggle("hidden", !on); };
  vid.addEventListener("loadstart", () => setBuf(true));
  vid.addEventListener("waiting", () => setBuf(true));
  vid.addEventListener("canplay", () => setBuf(false));
  vid.addEventListener("playing", () => setBuf(false));
  vid.addEventListener("pause", () => setBuf(false));
  vid.addEventListener("error", () => {
    setBuf(false);
    if (!isHost || vid._jfAudioFallbackTried) return;
    const tracks = it.audio_tracks || [];
    const alt = tracks.find((t) => t.index !== it.audioIndex && /\b(aac|stereo|2\.0)\b/i.test(t.title || ""))
      || tracks.find((t) => t.index !== it.audioIndex && t.default)
      || tracks.find((t) => t.index !== it.audioIndex);
    if (!alt) return;
    vid._jfAudioFallbackTried = true;
    it.audioIndex = alt.index;
    toast(`Switched audio track to ${alt.title} for playback`, false);
    sendCallApp({ app: "jellyfin", action: "start", host: me, item: it, playing: callApp.playing, time: callApp.time });
    mountJellyfinStage(box, true, me);
  });
  const playBtn = $("#jf-play");
  bindVideoPlayback(vid, playBtn);

  const applySub = async (idx) => {
    callApp.jfSubIndex = idx;
    vid.querySelectorAll("track").forEach((t) => t.remove());
    if (callApp.jfSubBlobUrl) {
      URL.revokeObjectURL(callApp.jfSubBlobUrl);
      callApp.jfSubBlobUrl = "";
    }
    if (idx < 0) return;
    const cacheKey = `${it.id}:${it.source}:${idx}`;
    try {
      let raw = callApp.jfSubCache?.key === cacheKey ? callApp.jfSubCache.vtt : null;
      if (raw == null) {
        const res = await fetch(`/api/jellyfin/subtitles?${qs}&index=${idx}`);
        if (!res.ok) return;
        raw = await res.text();
        callApp.jfSubCache = { key: cacheKey, vtt: raw };
      }
      if (callApp.jfSubIndex !== idx || !vid.isConnected) return;
      const shifted = shiftVtt(raw, callApp.jfStreamOffset || 0);
      const blobUrl = URL.createObjectURL(new Blob([shifted], { type: "text/vtt" }));
      callApp.jfSubBlobUrl = blobUrl;
      const tr = document.createElement("track");
      tr.kind = "subtitles";
      tr.label = "Subtitles";
      tr.default = true;
      tr.src = blobUrl;
      vid.append(tr);
      if (vid.textTracks[0]) vid.textTracks[0].mode = "showing";
    } catch {}
  };

  const applyPendingSeek = () => {
    const target = vid._jfPendingSeek;
    if (target == null || !vid.isConnected || vid.readyState < 1) return;
    const rel = Math.max(0, target - (callApp.jfStreamOffset || 0));
    if (rel < 0.25) {
      vid._jfPendingSeek = null;
      return;
    }
    if (isFinite(vid.duration) && rel >= vid.duration) {
      vid._jfPendingSeek = null;
      return;
    }
    const seekable = vid.seekable && vid.seekable.length > 0
      && rel >= vid.seekable.start(0) && rel <= vid.seekable.end(vid.seekable.length - 1);
    if (!seekable) {
      if (vid.readyState >= 3) vid._jfPendingSeek = null;
      return;
    }
    if (Math.abs((vid.currentTime || 0) - rel) > 0.75) {
      try { vid.currentTime = rel; } catch {}
    }
    if (Math.abs((vid.currentTime || 0) - rel) <= 1.5) vid._jfPendingSeek = null;
  };
  vid.addEventListener("loadeddata", applyPendingSeek);
  vid.addEventListener("canplay", applyPendingSeek);
  vid.addEventListener("progress", applyPendingSeek);
  vid.addEventListener("seeked", () => {
    if (vid._jfPendingSeek == null) return;
    const rel = Math.max(0, vid._jfPendingSeek - (callApp.jfStreamOffset || 0));
    if (Math.abs((vid.currentTime || 0) - rel) <= 1.5) vid._jfPendingSeek = null;
  });

  vid.onloadedmetadata = () => {
    const target = callApp.time || callApp.jfStreamOffset;
    const canFullSeek = callApp.jfStreamOffset > 0 && isFinite(vid.duration) && it.duration > 0
      && vid.duration >= it.duration - 5
      && vid.seekable && vid.seekable.length > 0
      && target <= vid.seekable.end(vid.seekable.length - 1);
    if (canFullSeek) {
      // Server ignored StartTimeTicks and served a seekable full file from 0:00; seek client-side instead.
      callApp.jfStreamOffset = 0;
      vid._jfLoadingUntil = Date.now() + 4500;
      if (target > 0 && target < vid.duration) {
        vid._jfPendingSeek = target;
        applyPendingSeek();
      }
      if (callApp.jfSubIndex >= 0) applySub(callApp.jfSubIndex);
    } else if ((callApp.time || 0) > 1.2 && Math.abs((callApp.time || 0) - (callApp.jfStreamOffset || 0)) > 1.2) {
      vid._jfPendingSeek = callApp.time;
      applyPendingSeek();
    }
    if (callApp.playing) vid.play().catch(() => {});
    else vid.pause();
  };

  const seekJellyfin = (targetSec) => {
    const t = Math.max(0, Number(targetSec) || 0);
    vid._jfSeekTarget = t;
    const rel = t - (callApp.jfStreamOffset || 0);
    const canNative = isFinite(vid.duration) && vid.seekable && vid.seekable.length > 0
      && rel >= vid.seekable.start(0) && rel <= vid.seekable.end(vid.seekable.length - 1);
    if (canNative) {
      vid._jfPendingSeek = null;
      vid.currentTime = rel;
      return;
    }
    const wasPlaying = callApp.playing || !vid.paused;
    callApp.playing = wasPlaying;
    callApp.jfStreamOffset = Math.floor(t);
    callApp.time = callApp.jfStreamOffset;
    vid._jfPendingSeek = t;
    vid._jfSeekingReload = true;
    vid._jfLoadingUntil = Date.now() + 12000;
    vid.src = streamUrl(callApp.jfStreamOffset);
    vid.load();
    if (callApp.jfSubIndex >= 0) applySub(callApp.jfSubIndex);
  };
  vid.addEventListener("canplay", () => {
    vid._jfSeekingReload = false;
    vid._jfLoadingUntil = Math.max(vid._jfLoadingUntil || 0, Date.now() + 4000);
  });
  vid._jfLoadingUntil = Date.now() + 12000;
  vid._jfSeekTo = seekJellyfin;
  vid._jfApplyPendingSeek = applyPendingSeek;
  if (callApp.jfSubIndex >= 0) applySub(callApp.jfSubIndex);
  $("#jf-sub").onchange = (e) => applySub(Number(e.target.value));
  const audioSel = $("#jf-audio");
  if (audioSel) audioSel.onchange = (e) => {
    it.audioIndex = Number(e.target.value);
    callApp.time = (callApp.jfStreamOffset || 0) + (vid.currentTime || 0);
    callApp.playing = !vid.paused;
    sendCallApp({ app: "jellyfin", action: "start", host: me, item: it, playing: callApp.playing, time: callApp.time });
    mountJellyfinStage(box, true, me);
  };
  $("#app-vol").oninput = (e) => { callApp.volume = Number(e.target.value); vid.volume = callApp.volume / 100; };
  const hideBtn = $("#app-hide");
  if (hideBtn) hideBtn.onclick = () => { callApp.hidden = true; renderStage(); };
  const hideCtrlsBtn = $("#app-hide-ctrls");
  if (hideCtrlsBtn) hideCtrlsBtn.onclick = () => {
    callApp.hideControls = !callApp.hideControls;
    const tracks = box.querySelector("#jf-tracks");
    if (tracks) tracks.classList.toggle("hidden", callApp.hideControls);
    hideCtrlsBtn.textContent = callApp.hideControls ? "Show controls" : "Hide controls";
  };

  bindSeekBar(vid, $("#jf-seek"), $("#jf-time"), $("#jf-dur"), isHost, (t) => {
    sendCallApp({ app: "jellyfin", action: "sync", host: me, playing: callApp.playing || !vid.paused, time: t, seek: true });
  }, {
    duration: it.duration || 0,
    getOffset: () => callApp.jfStreamOffset || 0,
    onSeek: seekJellyfin,
  });

  if (isHost) {
    const sendJfSync = () => {
      if (callApp.kind !== "jellyfin" || callApp.host !== me || !vid.isConnected) return;
      if (!vid._jfSeekingReload && vid.readyState >= 3) callApp.playing = !vid.paused;
      const cur = (callApp.jfStreamOffset || 0) + (vid.currentTime || 0);
      callApp.time = cur;
      setPlayBtn(playBtn, callApp.playing);
      sendCallApp({ app: "jellyfin", action: "sync", host: me, playing: callApp.playing, time: cur });
    };
    vid.addEventListener("play", sendJfSync);
    vid.addEventListener("playing", () => { vid._jfSeekingReload = false; sendJfSync(); });
    vid.addEventListener("pause", () => { if (!vid._jfSeekingReload) sendJfSync(); });
    const togglePlay = () => {
      if (vid.paused) vid.play().catch(() => {}); else vid.pause();
    };
    if (playBtn) playBtn.onclick = (e) => { e.stopPropagation(); togglePlay(); };
    vid.onclick = () => togglePlay();
    $("#jf-pick").onclick = jellyfinDialog;
    $("#jf-stop").onclick = async () => {
      await sendCallApp({ app: "jellyfin", action: "stop", host: me });
      resetCallApp();
      renderStage();
      renderVoice();
    };
    clearInterval(ytTimer);
    ytTimer = setInterval(() => {
      if (callApp.kind !== "jellyfin" || callApp.host !== me || !vid.isConnected) return clearInterval(ytTimer);
      const cur = (callApp.jfStreamOffset || 0) + (vid.currentTime || 0);
      callApp.time = cur;
      if (!vid._jfSeekingReload && vid.readyState >= 3) callApp.playing = !vid.paused;
      sendCallApp({ app: "jellyfin", action: "sync", host: me, playing: callApp.playing, time: cur });
    }, 2000);
  } else {
    sendCallApp({ app: "jellyfin", action: "ask-sync" });
  }
}

function handleJellyfinApp(d, me) {
  if (d.action === "stop") {
    if (callApp.kind === "jellyfin") { resetCallApp(); renderStage(); renderVoice(); }
    return;
  }
  if (d.action === "ask-sync") {
    const vid = $("#jf-video");
    if (callApp.kind === "jellyfin" && callApp.host === me) {
      const cur = vid ? (callApp.jfStreamOffset || 0) + (vid.currentTime || 0) : callApp.time;
      sendCallApp({ app: "jellyfin", action: "start", host: me, item: callApp.jfItem, playing: vid ? !vid.paused : callApp.playing, time: cur });
    }
    return;
  }
  if (d.host === me) return;
  if (d.action === "start" && d.item) {
    const changed = callApp.kind !== "jellyfin" || callApp.id !== d.item.id || callApp.host !== d.host || (callApp.jfItem?.audioIndex ?? -1) !== (d.item.audioIndex ?? -1);
    Object.assign(callApp, { kind: "jellyfin", host: d.host || "", id: d.item.id, title: d.item.title || "Jellyfin", jfItem: d.item, playing: !!d.playing, time: Number(d.time || 0) });
    if (!callApp.joined) { updateShareBanner(); renderVoice(); return; }
    if (changed) { renderStage(); renderVoice(); return; }
  }
  if (callApp.kind !== "jellyfin") return;
  callApp.playing = !!d.playing;
  callApp.time = Number(d.time || 0);
  if (!callApp.joined) return;
  const vid = $("#jf-video");
  if (!vid) return;
  if (d.seek && Math.abs(callApp.time - (vid._jfSeekTarget ?? ((callApp.jfStreamOffset || 0) + (vid.currentTime || 0)))) > 2.0) {
    if (vid.playbackRate !== 1) vid.playbackRate = 1;
    if (vid._jfSeekTo) vid._jfSeekTo(callApp.time);
    return;
  }
  if (vid.readyState < 1) return;
  if (callApp.playing && vid.paused) vid.play().catch(() => {});
  if (!callApp.playing && !vid.paused) vid.pause();
  if (vid._jfPendingSeek != null) {
    vid._jfPendingSeek = callApp.time;
    if (!vid.seeking) vid._jfApplyPendingSeek?.();
    return;
  }
  const actual = (callApp.jfStreamOffset || 0) + (vid.currentTime || 0);
  const drift = callApp.time - actual;
  if (Math.abs(drift) <= 1.2) {
    if (vid.playbackRate !== 1) vid.playbackRate = 1;
    return;
  }
  const rel = callApp.time - (callApp.jfStreamOffset || 0);
  const canNative = isFinite(vid.duration) && vid.seekable && vid.seekable.length > 0
    && rel >= vid.seekable.start(0) && rel <= vid.seekable.end(vid.seekable.length - 1);
  if (canNative) {
    if (vid.playbackRate !== 1) vid.playbackRate = 1;
    vid.currentTime = rel;
  } else if ((drift < -6.0 || Math.abs(drift) > 15.0) && vid.readyState >= 3 && Date.now() > (vid._jfLoadingUntil || 0)) {
    if (vid.playbackRate !== 1) vid.playbackRate = 1;
    if (vid._jfSeekTo) vid._jfSeekTo(callApp.time);
    else vid.currentTime = callApp.time;
  } else if (callApp.playing && drift > 1.2 && drift <= 15.0) {
    vid.playbackRate = drift > 3.0 ? 1.5 : 1.15;
  } else if (callApp.playing && drift < -1.2 && drift >= -6.0) {
    vid.playbackRate = 0.85;
  }
}
let emuTimer = null;
const emuKeysDown = new Set();

async function emuPickerDialog() {
  if (!voice.call) return toast("Join a voice channel first", true);
  let data;
  if (!state.bridge) {
    ask("Play Together (Emulator)", `
      <p class="muted">Open Beacon from Lodestone to browse your emulator library directly, or share an already-running emulator window below to enable remote controllers (P2–P4).</p>
    `, "Share game window", async () => {
      await startPlayTogether("Emulator");
    });
    return;
  }
  try {
    data = await api("/api/emu/library");
  } catch (e) {
    // Older Lodestone or standalone Beacon: let them share an already-running emulator window directly.
    ask("Play Together (Emulator)", `
      <p class="muted">Couldn't load Lodestone's emulator list (${esc(e.message)}).</p>
      <p class="muted">If you're running an older Lodestone build, launch your emulator game from Lodestone's Library first, then click below to share that game window and enable remote controllers (P2–P4).</p>
    `, "Share game window", async () => {
      await startPlayTogether("Emulator");
    });
    return;
  }
  const systems = data.systems || [];
  if (!systems.length) {
    return ask("Play Together (Emulator)", `<p class="muted">No emulator games were found in Lodestone. Add ROMs in Lodestone's Emulation settings first, or start a game directly from Lodestone.</p>`, null);
  }
  ask("Play Together — pick a system", `
    <label>System<select id="emu-sys">${systems.map((s, i) => `<option value="${i}">${esc(s.name)} (${s.games.length})</option>`).join("")}</select></label>
    <div id="emu-games" class="app-cards scroll-list"></div>
  `, null);
  const renderGames = (idx) => {
    const sys = systems[idx] || systems[0];
    const box = $("#emu-games");
    box.innerHTML = sys.games.map((g) => `
      <button type="button" class="app-card" data-emu-id="${esc(g.id)}" data-emu-title="${esc(g.title)}">
        <span class="app-card-ic">🎮</span>
        <span class="app-card-body"><b>${esc(g.title)}</b><small>${esc(g.via || sys.name)}</small></span>
      </button>`).join("");
    box.onclick = async (e) => {
      const b = e.target.closest("[data-emu-id]");
      if (!b) return;
      const id = b.dataset.emuId, title = b.dataset.emuTitle;
      b.disabled = true;
      try {
        await api("/api/emu/launch", { id });
        $("#dlg").close();
        toast(`Launching ${title}… Pick only the ${title} window when prompted to share.`);
        voice.preferWindow = title;
        setTimeout(() => startPlayTogether(title), 1800);
      } catch (err) {
        b.disabled = false;
        toast(err.message, true);
      }
    };
  };
  $("#emu-sys").onchange = (e) => renderGames(Number(e.target.value));
  renderGames(0);
}

async function startPlayTogether(title) {
  if (!voice.call) return toast("Join a voice channel first", true);
  const me = myCallUsername();
  const gameTitle = title || voice.preferWindow || "Emulator";
  voice.preferWindow = gameTitle;
  if (!voice.call.sharing) {
    const { sources } = await api("/api/voice/screens");
    if (sources.length) {
      // Windows: auto-pick the game window so only the game is shared (no desktop).
      const match = sources.find((x) => x.kind === "window" && x.label.toLowerCase().includes(gameTitle.toLowerCase()));
      const picked = await pickScreen(sources, gameTitle);
      if (!picked) return;
      await api("/api/voice/share", { on: true, source: picked.source });
    } else {
      toast(`Select ONLY the "${gameTitle}" window in your desktop's share dialog.`);
      await api("/api/voice/share", { on: true, source: null });
    }
  }
  Object.assign(callApp, { kind: "emu", host: me, id: gameTitle, title: gameTitle, emuPlayers: {}, emuMySlot: 0, emuCaptureKeys: false, emuGuide: true, joined: true, hidden: false });
  voice.view = true;
  await sendCallApp({ app: "emu", action: "start", host: me, title: gameTitle, players: {} });
  renderStage();
  renderVoice();
}

function stopEmuInput() {
  clearInterval(emuTimer);
  emuTimer = null;
  if (callApp.emuMySlot) {
    sendCallApp({ app: "emu_input", slot: callApp.emuMySlot, close: true });
  }
  callApp.emuMySlot = 0;
  callApp.emuCaptureKeys = false;
  emuKeysDown.clear();
}

function startEmuInputLoop() {
  clearInterval(emuTimer);
  let lastSig = "";
  let lastSent = 0;
  emuTimer = setInterval(() => {
    if (callApp.kind !== "emu" || !callApp.emuMySlot || !voice.call) return stopEmuInput();
    const gp = window.BeaconInput?.activeGamepad?.() || navigator.getGamepads?.().find((g) => g && g.connected);
    const buttons = Array(17).fill(false);
    const axes = [0, 0, 0, 0];
    let lt = 0, rt = 0;
    if (gp) {
      for (let i = 0; i < 17; i++) buttons[i] = !!gp.buttons[i]?.pressed;
      axes[0] = gp.axes[0] || 0;
      axes[1] = gp.axes[1] || 0;
      axes[2] = gp.axes[2] || 0;
      axes[3] = gp.axes[3] || 0;
      lt = gp.buttons[6]?.value || 0;
      rt = gp.buttons[7]?.value || 0;
    }
    if (callApp.emuCaptureKeys) {
      const k = (code) => emuKeysDown.has(code);
      if (k("ArrowUp") || k("KeyW")) buttons[13] = true;
      if (k("ArrowDown") || k("KeyS")) buttons[14] = true;
      if (k("ArrowLeft") || k("KeyA")) buttons[15] = true;
      if (k("ArrowRight") || k("KeyD")) buttons[16] = true;
      if (k("KeyZ") || k("Space")) buttons[0] = true; // A
      if (k("KeyX")) buttons[1] = true; // B
      if (k("KeyC")) buttons[2] = true; // X
      if (k("KeyV")) buttons[3] = true; // Y
      if (k("KeyQ")) buttons[4] = true; // LB
      if (k("KeyE")) buttons[5] = true; // RB
      if (k("ShiftLeft") || k("ShiftRight")) buttons[8] = true; // Back
      if (k("Enter")) buttons[9] = true; // Start
    }
    const sig = JSON.stringify([buttons, axes.map((a) => Math.round(a * 100)), Math.round(lt * 20), Math.round(rt * 20)]);
    const now = Date.now();
    if (sig !== lastSig || now - lastSent > 500) {
      lastSig = sig;
      lastSent = now;
      sendCallApp({ app: "emu_input", slot: callApp.emuMySlot, buttons, axes, lt, rt });
    }
  }, 16);
}

addEventListener("keydown", (e) => {
  if (callApp.kind === "emu" && callApp.emuMySlot && callApp.emuCaptureKeys && !e.target.closest("input, textarea")) {
    emuKeysDown.add(e.code);
    e.preventDefault();
  }
});
addEventListener("keyup", (e) => { emuKeysDown.delete(e.code); });

function mountEmuStage(box, isHost, me) {
  const players = callApp.emuPlayers || {};
  const taken = new Set(Object.values(players));
  const freeSlot = [2, 3, 4].find((s) => !taken.has(s));
  const hostP = voice.call?.participants?.find((p) => p.username === callApp.host);
  const watchingHost = hostP && voice.call?.watching?.includes(hostP.slot);
  const badges = [
    `<span class="emu-badge on">P1: ${esc(profileOf(callApp.host).name || callApp.host)} (host)</span>`,
    ...[2, 3, 4].map((s) => {
      const u = Object.entries(players).find(([, v]) => v === s)?.[0];
      return `<span class="emu-badge ${u ? "on" : ""}">P${s}: ${u ? esc(profileOf(u).name || u) : "open"}</span>`;
    }),
  ].join("");
  box.innerHTML = `
    <div class="app-bar">
      <b>🎮 Play Together: ${esc(callApp.title || "Emulator")}</b>
      <div class="emu-players">${badges}</div>
      <span class="grow"></span>
      <button type="button" class="ghost" id="emu-guide-btn">${callApp.emuGuide ? "Hide guide" : "Controller setup"}</button>
      ${!isHost && hostP?.sharing && !watchingHost ? `<button type="button" class="primary" data-watch="${hostP.slot}">Watch game</button>` : ""}
      ${!isHost && !callApp.emuMySlot && freeSlot ? `<button type="button" class="primary" id="emu-join">Join as P${freeSlot}</button>` : ""}
      ${!isHost && callApp.emuMySlot ? `<button type="button" class="ghost ${callApp.emuCaptureKeys ? "active" : ""}" id="emu-keys" title="WASD/Arrows = D-Pad, Z/X/C/V = A/B/X/Y, Enter = Start, Shift = Select">${callApp.emuCaptureKeys ? "Keyboard: ON" : "Keyboard → Pad"}</button><button type="button" class="danger" id="emu-leave">Leave P${callApp.emuMySlot}</button>` : ""}
      ${isHost ? `<button type="button" class="danger" id="emu-stop">Stop Play Together</button>` : `<button type="button" class="ghost" data-leave-app="1">Leave</button>`}
    </div>
    ${callApp.emuGuide ? `<div class="emu-guide">
      <b>How to set up remote controllers</b><br>
      • <b>Friends (P2–P4):</b> Plug in a USB/Bluetooth controller (or click <b>Keyboard → Pad</b> to use <code>WASD</code>/Arrows + <code>Z/X/C/V</code> + <code>Enter</code>/<code>Shift</code>), then click <b>Join as P2</b> (or P3/P4).<br>
      • <b>Host (RetroArch / Dolphin / PCSX2 / DuckStation):</b> Once a friend joins a slot, open your emulator's <b>Input / Controller Settings → Port 2</b> and choose <b><code>Lodestone Virtual Pad P2</code></b> (and P3/P4). On Linux, if virtual controllers don't appear, run <code>sudo usermod -aG input $USER</code> once and log back in.
    </div>` : ""}`;

  $("#emu-guide-btn").onclick = () => { callApp.emuGuide = !callApp.emuGuide; mountEmuStage(box, isHost, me); };

  const joinBtn = $("#emu-join");
  if (joinBtn) joinBtn.onclick = async () => {
    callApp.emuMySlot = freeSlot;
    callApp.emuPlayers[me] = freeSlot;
    startEmuInputLoop();
    await sendCallApp({ app: "emu", action: "claim", host: callApp.host, user: me, slot: freeSlot });
    if (hostP?.sharing && !watchingHost) watchShare(hostP.slot, true);
    mountEmuStage(box, isHost, me);
  };
  const keysBtn = $("#emu-keys");
  if (keysBtn) keysBtn.onclick = () => { callApp.emuCaptureKeys = !callApp.emuCaptureKeys; mountEmuStage(box, isHost, me); };
  const leaveBtn = $("#emu-leave");
  if (leaveBtn) leaveBtn.onclick = async () => {
    stopEmuInput();
    delete callApp.emuPlayers[me];
    await sendCallApp({ app: "emu", action: "release", host: callApp.host, user: me });
    mountEmuStage(box, isHost, me);
  };
  const stopBtn = $("#emu-stop");
  if (stopBtn) stopBtn.onclick = async () => {
    for (const s of [2, 3, 4]) sendCallApp({ app: "emu_input", slot: s, close: true });
    await sendCallApp({ app: "emu", action: "stop", host: me });
    resetCallApp();
    renderStage();
    renderVoice();
  };
  if (isHost) {
    // Keep late joiners aware of the session.
    clearInterval(ytTimer);
    ytTimer = setInterval(() => {
      if (callApp.kind !== "emu" || callApp.host !== me) return clearInterval(ytTimer);
      sendCallApp({ app: "emu", action: "sync", host: me, title: callApp.title, players: callApp.emuPlayers });
    }, 3000);
  }
}

function handleEmuApp(d, me) {
  if (d.action === "stop") {
    if (callApp.kind === "emu") { stopEmuInput(); resetCallApp(); renderStage(); renderVoice(); }
    return;
  }
  if (d.action === "claim" && d.user && d.slot) {
    callApp.emuPlayers[d.user] = d.slot;
    if (callApp.kind === "emu" && !callApp.hidden) mountEmuStage($("#call-app-stage"), callApp.host === me, me);
    return;
  }
  if (d.action === "release" && d.user) {
    delete callApp.emuPlayers[d.user];
    if (callApp.kind === "emu" && !callApp.hidden) mountEmuStage($("#call-app-stage"), callApp.host === me, me);
    return;
  }
  if (d.host === me) return;
  const changed = callApp.kind !== "emu" || callApp.host !== d.host;
  Object.assign(callApp, { kind: "emu", host: d.host || "", id: d.title || "Emulator", title: d.title || "Emulator", emuPlayers: d.players || callApp.emuPlayers });
  if (!callApp.joined) { updateShareBanner(); renderVoice(); return; }
  if (changed) { renderStage(); renderVoice(); }
  else if (!callApp.hidden) mountEmuStage($("#call-app-stage"), false, me);
}

function clearPipStyle(stage) {
  stage.style.left = "";
  stage.style.top = "";
  stage.style.right = "";
  stage.style.bottom = "";
}

function applyPipPos(stage) {
  if (!pipPos) {
    clearPipStyle(stage);
    return;
  }
  const w = stage.offsetWidth || 340;
  const h = stage.offsetHeight || 192;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, pipPos.left));
  const top = Math.max(8, Math.min(window.innerHeight - h - 8, pipPos.top));
  pipPos = { left, top };
  stage.style.left = `${left}px`;
  stage.style.top = `${top}px`;
  stage.style.right = "auto";
  stage.style.bottom = "auto";
}

function initStageControls(stage) {
  const restoreBtn = stage.querySelector("#stage-restore-ctrls");
  if (restoreBtn) restoreBtn.onclick = () => { callApp.hideControls = false; renderStage(); };

  const expandBtn = stage.querySelector("#pip-expand");
  if (expandBtn) expandBtn.onclick = (e) => {
    e.stopPropagation();
    voice.view = true;
    voice.pipStream = false;
    callApp.hidden = false;
    stage.classList.remove("pip-active");
    renderStage();
  };

  const overlay = stage.querySelector("#pip-overlay");
  if (overlay) {
    let drag = null;
    overlay.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("#pip-expand")) return;
      const rect = stage.getBoundingClientRect();
      drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, origLeft: rect.left, origTop: rect.top, w: rect.width, h: rect.height, moved: false };
      overlay.setPointerCapture(e.pointerId);
      overlay.classList.add("dragging");
    });
    overlay.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 5) drag.moved = true;
      if (!drag.moved) return;
      const left = Math.max(8, Math.min(window.innerWidth - drag.w - 8, drag.origLeft + dx));
      const top = Math.max(8, Math.min(window.innerHeight - drag.h - 8, drag.origTop + dy));
      pipPos = { left, top };
      stage.style.left = `${left}px`;
      stage.style.top = `${top}px`;
      stage.style.right = "auto";
      stage.style.bottom = "auto";
    });
    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      overlay.classList.remove("dragging");
      try { overlay.releasePointerCapture(e.pointerId); } catch {}
      if (!moved && e.type === "pointerup") stage.classList.toggle("pip-active");
    };
    overlay.addEventListener("pointerup", endDrag);
    overlay.addEventListener("pointercancel", endDrag);
  }
}

window.addEventListener("resize", () => {
  const stage = $("#stage");
  if (stage && stage.classList.contains("pip") && pipPos) applyPipPos(stage);
});

// ---- Voice grid: an invisible 10x10 grid over the stage. Person cards and stream cards snap to it; drag a card to
// move it, drag its corner to resize. Layouts are per person and only kept in this app's own storage (the server never
// sees them). Cards you have not moved are placed automatically, and a stream opens under the person who started it.
const GRID_SIZE_KEY = "beacon.stage.gridSize";
const gridN = () => {
  const n = parseInt(uiStore.get(GRID_SIZE_KEY) || "10", 10);
  return Number.isInteger(n) && n >= 10 && n <= 50 ? n : 10;
};
const GRID_KEY = "beacon.stage.grid.v1";
const gridAuto = new Map(); // auto-placed cards of the current call
let gridZ = 10;
const gridScope = (call) => `${call.server}/${call.channel}`;
function readGridStore() {
  try { const o = JSON.parse(uiStore.get(GRID_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function gridOk(r) {
  return !!r && [r.x, r.y, r.w, r.h].every(Number.isInteger) && r.w >= 1 && r.h >= 1 && r.x >= 0 && r.y >= 0 && r.x + r.w <= gridN() && r.y + r.h <= gridN();
}
function saveGridRect(call, key, r) {
  const all = readGridStore();
  (all[gridScope(call)] ||= {})[key] = { ...r, n: gridN() };
  uiStore.set(GRID_KEY, JSON.stringify(all));
}
// A saved card is scaled to the grid size you use now (cards made on a 10x10 grid keep their place on a 30x30 one).
function scaledRect(r) {
  if (!r || !Number.isInteger(r.n) || r.n < 10 || r.n > 50) r = r && { ...r, n: 10 };
  if (!r) return r;
  const n = gridN();
  if (r.n === n) return { x: r.x, y: r.y, w: r.w, h: r.h };
  const f = n / r.n;
  const w = Math.max(1, Math.round(r.w * f)), h = Math.max(1, Math.round(r.h * f));
  return { x: Math.min(Math.round(r.x * f), n - w), y: Math.min(Math.round(r.y * f), n - h), w, h };
}
let lastDynSignature = "";
function resetGridLayout(call) {
  const all = readGridStore();
  const scope = gridScope(call);
  const hadCustom = !!(all[scope] && Object.keys(all[scope]).length);
  delete all[scope];
  uiStore.set(GRID_KEY, JSON.stringify(all));
  // If a dynamic layout (e.g. Discord-style) is active and cards were manually dragged, snap back to it first.
  if (!hadCustom) setActiveLayoutId(call, "");
  gridAuto.clear();
  lastDynSignature = "";
}
const gridFree = (r, taken) => taken.every((t) => r.x >= t.x + t.w || t.x >= r.x + r.w || r.y >= t.y + t.h || t.y >= r.y + r.h);
function gridSpot(sizes, taken, prefer) {
  for (const [w, h] of sizes) {
    for (const [x, y] of prefer) {
      const r = { x, y, w, h };
      if (gridOk(r) && gridFree(r, taken)) return r;
    }
    for (let y = 0; y + h <= gridN(); y++) for (let x = 0; x + w <= gridN(); x++) {
      const r = { x, y, w, h };
      if (gridFree(r, taken)) return r;
    }
  }
  const [w, h] = sizes[sizes.length - 1]; // no room: stack it over the corner, you can move it
  const n = taken.length % 4;
  return { x: n, y: n, w, h };
}
function layoutGrid(stage, call, cams, screens) {
  const board = stage.querySelector(".stage-people");
  const items = [];
  const shown = new Set();
  const f = gridN() / 10; // default card sizes keep the same share of the stage at every grid size
  const sz = (list) => list.map(([w, h]) => [Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f))]);
  for (const p of call.participants) {
    items.push({ key: "p:" + p.username, el: board.querySelector(`:scope > .tile[data-tile="${p.slot}"]`), sizes: sz([[3, 3], [2, 2]]), hidden: voice.hideNoVideo && !cams.includes(p.slot) });
    for (const slot of screens) if (slot === p.slot) { items.push({ key: "s:" + p.username, owner: "p:" + p.username, el: board.querySelector(`:scope > figure[data-slot="${slot}"]`), sizes: sz([[6, 6], [5, 5], [4, 4], [3, 3], [2, 2]]) }); shown.add(slot); }
  }
  for (const slot of screens) if (!shown.has(slot)) items.push({ key: "s:slot" + slot, el: board.querySelector(`:scope > figure[data-slot="${slot}"]`), sizes: sz([[6, 6], [4, 4], [2, 2]]) });
  const rects = new Map();
  const live = items.filter((i) => i.el && !i.hidden);
  const liveKeys = new Set(live.map((i) => i.key));
  for (const k of [...gridAuto.keys()]) if (!liveKeys.has(k)) gridAuto.delete(k);
  const active = getActiveLayout(call);
  const isDyn = !!(active && Array.isArray(active.areas) && window.BeaconLayouts);
  const dynSig = isDyn ? `${gridScope(call)}|${getActiveLayoutId(call)}|${live.map((i) => i.key).sort().join(",")}` : "";
  if (isDyn && dynSig !== lastDynSignature) {
    // Someone joined/left or a stream changed while a dynamic layout is active: clear stale manual
    // overrides so the dynamic layout cleanly re-centres everyone instead of falling back to top-left.
    const all = readGridStore();
    if (all[gridScope(call)]) {
      delete all[gridScope(call)];
      uiStore.set(GRID_KEY, JSON.stringify(all));
    }
    gridAuto.clear();
    lastDynSignature = dynSig;
  } else if (!isDyn) {
    lastDynSignature = "";
  }
  const activeCustom = readGridStore()[gridScope(call)] || {};
  const dyn = isDyn
    ? window.BeaconLayouts.resolveDynamicLayout(active, {
        people: live.filter((i) => i.key.startsWith("p:")).map((i) => i.key),
        streams: live.filter((i) => i.key.startsWith("s:")).map((i) => i.key),
        speakerKey: voice.lastSpeaker ? "p:" + voice.lastSpeaker : "",
        gridN: gridN(),
      })
    : null;
  // Saved manual cards first, then active dynamic layout areas, then Beacon's previous auto placements.
  for (const i of live) {
    if (!activeCustom[i.key]) continue;
    const r = scaledRect(activeCustom[i.key]);
    if (gridOk(r) && gridFree(r, [...rects.values()])) rects.set(i.key, r);
  }
  if (dyn) {
    for (const i of live) {
      if (rects.has(i.key) || !dyn[i.key]) continue;
      const r = dyn[i.key];
      if (gridOk(r) && gridFree(r, [...rects.values()])) rects.set(i.key, r);
    }
  }
  for (const i of live) {
    if (rects.has(i.key)) continue;
    const r = gridAuto.get(i.key);
    if (gridOk(r) && gridFree(r, [...rects.values()])) rects.set(i.key, r);
  }
  for (const i of live) {
    if (rects.has(i.key)) continue;
    const taken = [...rects.values()];
    const o = i.owner && rects.get(i.owner);
    const prefer = o ? [[o.x, o.y + o.h], [o.x + o.w, o.y], [o.x, o.y - i.sizes[0][1]]] : [];
    const r = gridSpot(i.sizes, taken, prefer);
    gridAuto.set(i.key, r);
    rects.set(i.key, r);
  }
  for (const i of live) {
    const r = rects.get(i.key);
    if (i.el._dragging) continue;
    applyGridRect(i.el, r);
  }
}
function applyGridRect(el, r) {
  // Every refresh calls this; touching a card's style when nothing changed can disturb the speaking light's animation.
  const g = el._grid;
  const n = String(gridN());
  if (el.parentElement && el.parentElement.style.getPropertyValue("--gn") !== n) el.parentElement.style.setProperty("--gn", n);
  if (g && g.x === r.x && g.y === r.y && g.w === r.w && g.h === r.h) return;
  el._grid = r;
  el.style.setProperty("--gx", r.x);
  el.style.setProperty("--gy", r.y);
  el.style.setProperty("--gw", r.w);
  el.style.setProperty("--gh", r.h);
}
document.addEventListener("pointerdown", (e) => {
  const stage = $("#stage");
  if (e.button !== 0 || !stage || !stage.classList.contains("grid-mode") || !voice.call) return;
  const card = e.target.closest(".stage-people > .tile, .stage-people > figure");
  if (!card || !card._grid || e.target.closest("button, input, label, a, select")) return;
  e.preventDefault();
  const board = card.parentElement;
  const box = board.getBoundingClientRect();
  const cw = box.width / gridN(), ch = box.height / gridN();
  const resize = !!e.target.closest(".gz-rz");
  const r0 = { ...card._grid };
  const sx = e.clientX, sy = e.clientY;
  let cur = r0, moved = false;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // Cards can't overlap: the other cards on the board are in the way.
  const others = [...board.querySelectorAll(":scope > .tile, :scope > figure")].filter((o) => o !== card && o._grid && o.offsetParent !== null).map((o) => o._grid);
  const blocked = (r) => !gridFree(r, others);
  const onMove = (ev) => {
    const dx = Math.round((ev.clientX - sx) / cw), dy = Math.round((ev.clientY - sy) / ch);
    if (!moved && (Math.abs(ev.clientX - sx) > 4 || Math.abs(ev.clientY - sy) > 4)) {
      moved = true; card._dragging = true; card.classList.add("gdrag"); card.style.zIndex = ++gridZ; stage.classList.add("gdragging");
    }
    if (!moved) return;
    const want = resize
      ? { x: r0.x, y: r0.y, w: clamp(r0.w + dx, 2, gridN() - r0.x), h: clamp(r0.h + dy, 2, gridN() - r0.y) }
      : { x: clamp(r0.x + dx, 0, gridN() - r0.w), y: clamp(r0.y + dy, 0, gridN() - r0.h), w: r0.w, h: r0.h };
    // If the card would land on another one, slide along one direction only, or stay where it was.
    const tries = [want, { ...cur, x: want.x, w: want.w }, { ...cur, y: want.y, h: want.h }];
    const ok = tries.find((r) => !blocked(r));
    if (ok) { cur = ok; applyGridRect(card, cur); }
  };
  const onUp = () => {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", onUp);
    stage.classList.remove("gdragging");
    card.classList.remove("gdrag");
    card._dragging = false;
    if (moved && voice.call && card.dataset.gkey) saveGridRect(voice.call, card.dataset.gkey, cur);
  };
  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
  document.addEventListener("pointercancel", onUp);
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#hide-novideo")) return;
  voice.hideNoVideo = !voice.hideNoVideo;
  if (voice.hideNoVideo) uiStore.set(HIDE_NOVIDEO_KEY, "1"); else uiStore.del(HIDE_NOVIDEO_KEY);
  renderStage();
});
document.addEventListener("change", (e) => {
  if (e.target.id !== "grid-size") return;
  uiStore.set(GRID_SIZE_KEY, e.target.value);
  gridAuto.clear();
  renderStage();
});
document.addEventListener("click", (e) => {
  if (e.target.closest("#grid-reset") && voice.call) { resetGridLayout(voice.call); renderStage(); }
});

// ---- Saved & dynamic layouts: area-based layouts adapt automatically as people/streams join or leave,
// and legacy snapshot layouts still work alongside them. Persisted in Beacon's prefs.json on disk.
const LAYOUTS_KEY = "beacon.stage.layouts.v1";
const ACTIVE_LAYOUT_KEY = "beacon.stage.activeLayout.v1";
const LAYOUT_EXAMPLES = window.BeaconLayouts ? window.BeaconLayouts.EXAMPLES : [];
function readLayouts() {
  try {
    const l = JSON.parse(uiStore.get(LAYOUTS_KEY) || "[]");
    if (!Array.isArray(l)) return [];
    const norm = window.BeaconLayouts?.normalizeLayout;
    return l.map((x) => (norm ? norm(x) : x)).filter(Boolean);
  } catch { return []; }
}
function writeLayouts(list) { uiStore.set(LAYOUTS_KEY, JSON.stringify(list.slice(0, 50))); }
function readActiveLayouts() {
  try { const o = JSON.parse(uiStore.get(ACTIVE_LAYOUT_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function getActiveLayoutId(call) {
  return call ? readActiveLayouts()[gridScope(call)] || "" : "";
}
function setActiveLayoutId(call, id) {
  if (!call) return;
  const all = readActiveLayouts();
  if (id) all[gridScope(call)] = id;
  else delete all[gridScope(call)];
  uiStore.set(ACTIVE_LAYOUT_KEY, JSON.stringify(all));
}
function getActiveLayout(call) {
  const id = getActiveLayoutId(call);
  if (!id) return null;
  if (id.startsWith("ex:")) return LAYOUT_EXAMPLES.find((l) => l.id === id) || null;
  if (id.startsWith("my:")) {
    const name = id.slice(3);
    return readLayouts().find((l) => l.name === name) || null;
  }
  return null;
}

let layoutPopEl = null;
const layoutPopOpen = () => !!(layoutPopEl && !layoutPopEl.classList.contains("hidden"));
function closeLayoutPop() {
  if (!layoutPopEl) return;
  layoutPopEl.classList.add("hidden");
  const btn = $("#grid-layout-btn");
  if (btn) { btn.classList.remove("on"); btn.setAttribute("aria-expanded", "false"); }
}
function layoutPreviewHTML(layout) {
  const n = Math.max(1, Number(layout?.n) || 30);
  const pct = (v) => Math.max(0, Math.min(100, (Number(v) || 0) * 100 / n)).toFixed(2);
  const box = (r, cls, inner = "") => `<span class="lp-r ${cls}" data-lx="${pct(r.x)}%" data-ly="${pct(r.y)}%" data-lw="${pct(r.w)}%" data-lh="${pct(r.h)}%">${inner}</span>`;
  if (Array.isArray(layout?.areas)) {
    const clsFor = (k) => k === "streams" ? "lp-s" : k === "speaker" ? "lp-k" : k === "any" ? "lp-a" : "lp-p";
    const flowHint = (a) => {
      if (a.flow === "single") return "";
      if (a.flow === "row") return '<span class="lp-lines lp-row"><i></i><i></i><i></i></span>';
      if (a.flow === "col") return '<span class="lp-lines lp-col"><i></i><i></i><i></i></span>';
      return '<span class="lp-lines lp-mat"><i></i><i></i><i></i><i></i></span>';
    };
    return `<div class="lp-prev" aria-hidden="true">${layout.areas.map((a) => box(a, clsFor(a.kind), flowHint(a))).join("")}</div>`;
  }
  const streams = (layout.streams || []).map((r) => box(r, "lp-s")).join("");
  const people = (layout.people || []).map((r) => box(r, "lp-p")).join("");
  return `<div class="lp-prev" aria-hidden="true">${streams}${people}</div>`;
}
function renderLayoutPop() {
  if (!layoutPopEl) return;
  const saved = readLayouts();
  const activeId = getActiveLayoutId(voice.call);
  const card = (l, id, savedIdx) => `<div class="lp-item">
    <button type="button" class="lp-card${activeId === id ? " active" : ""}" data-lp-pick="${esc(id)}" title="Apply ${esc(l.name)}">
      ${layoutPreviewHTML(l)}
      <span class="lp-name">${esc(l.name)}</span>
    </button>${savedIdx !== undefined ? `<div class="lp-acts">${Array.isArray(l.areas) ? `<button type="button" class="lp-act" data-lp-edit="${savedIdx}" title="Edit ${esc(l.name)}" aria-label="Edit ${esc(l.name)}">✎</button>` : ""}<button type="button" class="lp-act lp-del" data-lp-del="${savedIdx}" title="Delete ${esc(l.name)}" aria-label="Delete ${esc(l.name)}">&times;</button></div>` : ""}
  </div>`;
  layoutPopEl.innerHTML = `<div class="lp-head">
      <b>Layouts</b>
      <span class="lp-legend"><span><i class="lp-dot lp-s"></i>Stream</span><span><i class="lp-dot lp-p"></i>Person</span><span><i class="lp-dot lp-k"></i>Speaker</span><span><i class="lp-dot lp-a"></i>Any</span></span>
    </div>
    <div class="lp-body">
      <div class="lp-sec">Ready-made (dynamic)</div>
      <div class="lp-grid">${LAYOUT_EXAMPLES.map((l) => card(l, l.id)).join("")}</div>
      ${saved.length ? `<div class="lp-sec">Yours</div><div class="lp-grid">${saved.map((l, i) => card(l, `my:${l.name}`, i)).join("")}</div>` : ""}
    </div>
    <div class="lp-foot">
      <button type="button" class="primary" data-lp-new>Layout editor…</button>
      <button type="button" class="ghost" data-lp-save title="Save where cards are placed right now">Save snapshot…</button>
    </div>`;
  for (const el of layoutPopEl.querySelectorAll(".lp-r")) {
    el.style.setProperty("--lx", el.dataset.lx);
    el.style.setProperty("--ly", el.dataset.ly);
    el.style.setProperty("--lw", el.dataset.lw);
    el.style.setProperty("--lh", el.dataset.lh);
  }
}
function positionLayoutPop() {
  const btn = $("#grid-layout-btn");
  if (!layoutPopEl || !btn) return;
  const r = btn.getBoundingClientRect();
  const w = layoutPopEl.offsetWidth || 420;
  const h = layoutPopEl.offsetHeight || 400;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
  const top = Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 6));
  layoutPopEl.style.left = `${left}px`;
  layoutPopEl.style.top = `${top}px`;
}
function toggleLayoutPop() {
  if (layoutPopOpen()) { closeLayoutPop(); return; }
  if (!layoutPopEl) {
    layoutPopEl = document.createElement("div");
    layoutPopEl.className = "layout-pop hidden";
    layoutPopEl.setAttribute("role", "dialog");
    layoutPopEl.setAttribute("aria-label", "Stage layouts");
    document.body.appendChild(layoutPopEl);
  }
  renderLayoutPop();
  layoutPopEl.classList.remove("hidden");
  positionLayoutPop();
  const btn = $("#grid-layout-btn");
  if (btn) { btn.classList.add("on"); btn.setAttribute("aria-expanded", "true"); }
}
function scaleLayoutRect(r, from) {
  if (window.BeaconLayouts) return window.BeaconLayouts.scaleRect(r, from, gridN());
  const n = gridN(), f = n / from;
  const w = Math.max(1, Math.round(r.w * f)), h = Math.max(1, Math.round(r.h * f));
  return { x: Math.min(Math.round(r.x * f), n - w), y: Math.min(Math.round(r.y * f), n - h), w, h };
}
// The cards on the board now, people in call order and streams in their order.
function boardCards() {
  const board = $("#stage .stage-people");
  const call = voice.call;
  if (!board || !call) return { people: [], streams: [] };
  const order = call.participants.map((p) => String(p.slot));
  const live = (el) => el._grid && el.offsetParent !== null;
  const people = [...board.querySelectorAll(":scope > .tile")].filter(live).sort((a, b) => order.indexOf(a.dataset.tile) - order.indexOf(b.dataset.tile));
  const streams = [...board.querySelectorAll(":scope > figure")].filter(live);
  return { people, streams };
}
function saveCurrentLayout() {
  const { people, streams } = boardCards();
  if (!people.length && !streams.length) return toast("There is nothing on the grid to save yet", true);
  ask("Save this layout snapshot", `<label>Name<input name="name" maxlength="40" required placeholder="Movie night"></label>
    <p class="muted">Saves where the ${people.length} ${people.length === 1 ? "person" : "people"} and ${streams.length} ${streams.length === 1 ? "stream" : "streams"} are now, at grid size ${gridN()}x${gridN()}. It's only kept on this PC, and works with any calls and other grid sizes.</p>`, "Save", async (f) => {
    const name = String(f.get("name") || "").trim().slice(0, 40);
    if (!name) throw new Error("Give the layout a name");
    const rect = (el) => ({ ...el._grid });
    const list = readLayouts().filter((l) => l.name !== name);
    list.push({ name, n: gridN(), people: people.map(rect), streams: streams.map(rect) });
    writeLayouts(list);
    renderStage();
    toast(`Saved layout "${name}"`);
  });
}
function applyLayout(layout, id) {
  const call = voice.call;
  if (!call || !layout) return;
  const store = readGridStore();
  if (Array.isArray(layout.areas)) {
    delete store[gridScope(call)];
    uiStore.set(GRID_KEY, JSON.stringify(store));
    setActiveLayoutId(call, id || "");
    gridAuto.clear();
    renderStage();
    return;
  }
  setActiveLayoutId(call, "");
  const { people, streams } = boardCards();
  const mine = (store[gridScope(call)] = {});
  const give = (cards, rects) => cards.forEach((el, i) => {
    const r = rects[i] && scaleLayoutRect(rects[i], layout.n || 10);
    if (r && gridOk(r) && el.dataset.gkey) mine[el.dataset.gkey] = { ...r, n: gridN() };
  });
  give(people, layout.people);
  give(streams, layout.streams);
  uiStore.set(GRID_KEY, JSON.stringify(store));
  gridAuto.clear();
  renderStage();
}

// ---- 30x30 visual Layout Editor: draw, move, resize and configure dynamic areas ----
function openLayoutEditor(initial, editIndex = -1) {
  const BL = window.BeaconLayouts;
  if (!BL) return;
  const N = BL.EDITOR_N; // 30x30 snapping grid
  const existing = document.getElementById("layout-editor-dlg");
  if (existing) existing.remove();

  let areas = initial && Array.isArray(initial.areas)
    ? initial.areas.map((a) => ({ ...BL.scaleRect(a, initial.n || N, N), kind: a.kind, flow: a.flow }))
    : [
        { x: 0, y: 0, w: 21, h: 30, kind: "streams", flow: "grid" },
        { x: 21, y: 0, w: 9, h: 30, kind: "people", flow: "col" },
      ];
  let sel = areas.length ? 0 : -1;
  let drawKind = "streams";

  const dlg = document.createElement("dialog");
  dlg.id = "layout-editor-dlg";
  dlg.className = "le-dlg";
  dlg.innerHTML = `<form method="dialog" class="le-form">
    <div class="le-top">
      <h3>${editIndex >= 0 ? "Edit layout" : "Layout editor"}</h3>
      <span class="le-badge" title="Areas snap to a 30×30 grid">30×30 grid</span>
      <span class="grow"></span>
      <select class="le-tpl" id="le-tpl" title="Load a ready-made layout as a starting point">
        <option value="">Start from preset…</option>
        ${LAYOUT_EXAMPLES.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}
      </select>
    </div>
    <div class="le-name-row">
      <label class="le-inline">Name <input id="le-name" maxlength="40" required placeholder="e.g. Co-op night" value="${esc(initial?.name || "")}"></label>
      <div class="le-add-bar" role="group" aria-label="Add area">
        <span class="muted">Add area:</span>
        <button type="button" class="ghost le-add le-k-streams" data-le-add="streams">+ Streams</button>
        <button type="button" class="ghost le-add le-k-people" data-le-add="people">+ People</button>
        <button type="button" class="ghost le-add le-k-speaker" data-le-add="speaker">+ Speaker</button>
        <button type="button" class="ghost le-add le-k-any" data-le-add="any">+ Anything</button>
      </div>
    </div>
    <p class="le-hint muted">Drag on empty cells to draw an area, drag an area to move it, or drag its bottom-right corner to resize.</p>
    <div class="le-board" id="le-board"></div>
    <div class="le-insp" id="le-insp"></div>
    <p class="err" id="le-err"></p>
    <div class="row end">
      <button type="button" class="ghost" id="le-clear">Clear all</button>
      <span class="grow"></span>
      <button type="button" class="ghost" id="le-cancel">Cancel</button>
      <button type="submit" class="primary">Save &amp; apply</button>
    </div>
  </form>`;
  document.body.appendChild(dlg);

  const board = dlg.querySelector("#le-board");
  board.style.setProperty("--en", String(N));
  const insp = dlg.querySelector("#le-insp");
  const errEl = dlg.querySelector("#le-err");
  const nameInput = dlg.querySelector("#le-name");

  const kindClass = (k) => k === "streams" ? "le-k-streams" : k === "speaker" ? "le-k-speaker" : k === "any" ? "le-k-any" : "le-k-people";
  const defaultFlow = (k) => k === "speaker" ? "single" : "grid";

  function findFreeSpot(w, h) {
    for (const [tw, th] of [[w, h], [10, 10], [6, 6], [4, 4], [2, 2], [1, 1]]) {
      for (let y = 0; y + th <= N; y++) {
        for (let x = 0; x + tw <= N; x++) {
          const r = { x, y, w: tw, h: th };
          if (BL.areaFree(r, areas)) return r;
        }
      }
    }
    return null;
  }

  function renderBoard() {
    board.innerHTML = areas.map((a, i) => `
      <div class="le-area ${kindClass(a.kind)}${i === sel ? " sel" : ""}" data-le-i="${i}">
        <span class="le-lbl"><b>${esc(BL.KIND_LABELS[a.kind] || a.kind)}</b><small>${esc(BL.FLOW_LABELS[a.flow] || a.flow)}</small></span>
        <span class="le-dim">${a.w}×${a.h}</span>
        <span class="le-rz" title="Drag to resize"></span>
      </div>`).join("");
    for (const el of board.querySelectorAll(".le-area")) {
      const a = areas[Number(el.dataset.leI)];
      if (!a) continue;
      el.style.setProperty("--ex", String(a.x));
      el.style.setProperty("--ey", String(a.y));
      el.style.setProperty("--ew", String(a.w));
      el.style.setProperty("--eh", String(a.h));
    }
    renderInsp();
  }

  function renderInsp() {
    const a = areas[sel];
    if (!a) {
      insp.innerHTML = `<span class="muted">Click an area to edit its card type and arrangement, or drag on the grid to draw a new one.</span>`;
      return;
    }
    insp.innerHTML = `
      <label class="le-inline">Card type
        <select id="le-kind">${BL.AREA_KINDS.map((k) => `<option value="${k}"${a.kind === k ? " selected" : ""}>${esc(BL.KIND_LABELS[k])}</option>`).join("")}</select>
      </label>
      <label class="le-inline">Arrangement
        <select id="le-flow">${BL.AREA_FLOWS.map((f) => `<option value="${f}"${a.flow === f ? " selected" : ""}>${esc(BL.FLOW_LABELS[f])}</option>`).join("")}</select>
      </label>
      <span class="muted le-coords">Pos (${a.x}, ${a.y}) · Size ${a.w}×${a.h}</span>
      <span class="grow"></span>
      <button type="button" class="ghost danger-text" id="le-remove">Remove area</button>`;
    insp.querySelector("#le-kind").onchange = (e) => {
      a.kind = e.target.value;
      drawKind = a.kind;
      if (a.kind === "speaker") a.flow = "single";
      renderBoard();
    };
    insp.querySelector("#le-flow").onchange = (e) => { a.flow = e.target.value; renderBoard(); };
    insp.querySelector("#le-remove").onclick = () => {
      areas.splice(sel, 1);
      sel = Math.min(sel, areas.length - 1);
      renderBoard();
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const cellAt = (ev) => {
    const box = board.getBoundingClientRect();
    return {
      x: clamp(Math.floor((ev.clientX - box.left) * N / box.width), 0, N - 1),
      y: clamp(Math.floor((ev.clientY - box.top) * N / box.height), 0, N - 1),
      cw: box.width / N,
      ch: box.height / N,
    };
  };

  board.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const areaEl = e.target.closest(".le-area");
    if (areaEl) {
      e.preventDefault();
      const idx = Number(areaEl.dataset.leI);
      sel = idx;
      const a = areas[idx];
      const others = areas.filter((_, j) => j !== idx);
      const resize = !!e.target.closest(".le-rz");
      const r0 = { x: a.x, y: a.y, w: a.w, h: a.h };
      const sx = e.clientX, sy = e.clientY;
      const box = board.getBoundingClientRect();
      const cw = box.width / N, ch = box.height / N;
      renderBoard();
      const liveEl = () => board.querySelector(`.le-area[data-le-i="${idx}"]`);
      const onMove = (ev) => {
        const dx = Math.round((ev.clientX - sx) / cw);
        const dy = Math.round((ev.clientY - sy) / ch);
        const want = resize
          ? { x: r0.x, y: r0.y, w: clamp(r0.w + dx, 1, N - r0.x), h: clamp(r0.h + dy, 1, N - r0.y) }
          : { x: clamp(r0.x + dx, 0, N - r0.w), y: clamp(r0.y + dy, 0, N - r0.h), w: r0.w, h: r0.h };
        const tries = [want, { ...a, x: want.x, w: want.w }, { ...a, y: want.y, h: want.h }];
        const ok = tries.find((r) => BL.areaFree(r, others));
        if (ok) {
          a.x = ok.x; a.y = ok.y; a.w = ok.w; a.h = ok.h;
          const el = liveEl();
          if (el) {
            el.style.setProperty("--ex", a.x); el.style.setProperty("--ey", a.y);
            el.style.setProperty("--ew", a.w); el.style.setProperty("--eh", a.h);
            const dim = el.querySelector(".le-dim");
            if (dim) dim.textContent = `${a.w}×${a.h}`;
          }
          const coords = insp.querySelector(".le-coords");
          if (coords) coords.textContent = `Pos (${a.x}, ${a.y}) · Size ${a.w}×${a.h}`;
        }
      };
      const onUp = () => {
        document.removeEventListener("pointermove", onMove);
        document.removeEventListener("pointerup", onUp);
        document.removeEventListener("pointercancel", onUp);
      };
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
      document.addEventListener("pointercancel", onUp);
      return;
    }

    // Drag on empty grid cells to draw a new area.
    e.preventDefault();
    const start = cellAt(e);
    if (!BL.areaFree({ x: start.x, y: start.y, w: 1, h: 1 }, areas)) return;
    let draft = { x: start.x, y: start.y, w: 1, h: 1 };
    const ghost = document.createElement("div");
    ghost.className = `le-area le-ghost ${kindClass(drawKind)}`;
    board.appendChild(ghost);
    const paintGhost = (r) => {
      ghost.style.setProperty("--ex", r.x); ghost.style.setProperty("--ey", r.y);
      ghost.style.setProperty("--ew", r.w); ghost.style.setProperty("--eh", r.h);
      ghost.textContent = `${r.w}×${r.h}`;
    };
    paintGhost(draft);
    const onMove = (ev) => {
      const cur = cellAt(ev);
      const x0 = Math.min(start.x, cur.x), x1 = Math.max(start.x, cur.x);
      const y0 = Math.min(start.y, cur.y), y1 = Math.max(start.y, cur.y);
      const want = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
      const tries = [want, { ...draft, x: want.x, w: want.w }, { ...draft, y: want.y, h: want.h }];
      const ok = tries.find((r) => BL.areaFree(r, areas));
      if (ok) { draft = ok; paintGhost(draft); }
    };
    const onUp = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      ghost.remove();
      if (BL.areaFree(draft, areas)) {
        areas.push({ ...draft, kind: drawKind, flow: defaultFlow(drawKind) });
        sel = areas.length - 1;
        renderBoard();
      }
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
  });

  dlg.addEventListener("click", (e) => {
    const addBtn = e.target.closest("[data-le-add]");
    if (!addBtn) return;
    const kind = addBtn.dataset.leAdd;
    drawKind = kind;
    const spot = findFreeSpot(10, 10);
    if (!spot) { errEl.textContent = "No empty space left on the 30×30 grid — resize or remove an area first."; return; }
    errEl.textContent = "";
    areas.push({ ...spot, kind, flow: defaultFlow(kind) });
    sel = areas.length - 1;
    renderBoard();
  });

  dlg.querySelector("#le-tpl").onchange = (e) => {
    const ex = LAYOUT_EXAMPLES.find((l) => l.id === e.target.value);
    e.target.value = "";
    if (!ex) return;
    areas = ex.areas.map((a) => ({ ...BL.scaleRect(a, ex.n || N, N), kind: a.kind, flow: a.flow }));
    sel = areas.length ? 0 : -1;
    errEl.textContent = "";
    renderBoard();
  };

  dlg.querySelector("#le-clear").onclick = () => { areas = []; sel = -1; renderBoard(); };
  dlg.querySelector("#le-cancel").onclick = () => dlg.close();
  dlg.addEventListener("keydown", (e) => {
    if ((e.key === "Delete" || e.key === "Backspace") && sel >= 0 && !e.target.closest("input, textarea, select")) {
      e.preventDefault();
      areas.splice(sel, 1);
      sel = Math.min(sel, areas.length - 1);
      renderBoard();
    }
  });
  dlg.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    const name = String(nameInput.value || "").trim().slice(0, 40);
    if (!name) { errEl.textContent = "Give the layout a name."; nameInput.focus(); return; }
    if (!areas.length) { errEl.textContent = "Add at least one area on the grid."; return; }
    const layout = { name, n: N, areas: areas.map((a) => ({ x: a.x, y: a.y, w: a.w, h: a.h, kind: a.kind, flow: a.flow })) };
    const list = readLayouts();
    if (editIndex >= 0 && editIndex < list.length) {
      const oldName = list[editIndex].name;
      const filtered = list.filter((l, j) => j !== editIndex && l.name !== name);
      filtered.splice(Math.min(editIndex, filtered.length), 0, layout);
      writeLayouts(filtered);
      if (voice.call && getActiveLayoutId(voice.call) === `my:${oldName}`) setActiveLayoutId(voice.call, `my:${name}`);
    } else {
      const filtered = list.filter((l) => l.name !== name);
      filtered.push(layout);
      writeLayouts(filtered);
    }
    dlg.close();
    applyLayout(layout, `my:${name}`);
    toast(`Saved dynamic layout "${name}"`);
  };
  dlg.addEventListener("close", () => dlg.remove());
  renderBoard();
  dlg.showModal();
  if (!nameInput.value) nameInput.focus();
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#grid-layout-btn")) { toggleLayoutPop(); return; }
  if (!layoutPopOpen()) return;
  const edit = e.target.closest("[data-lp-edit]");
  if (edit && layoutPopEl.contains(edit)) {
    const i = Number(edit.dataset.lpEdit);
    const saved = readLayouts();
    closeLayoutPop();
    if (saved[i]) openLayoutEditor(saved[i], i);
    return;
  }
  const del = e.target.closest("[data-lp-del]");
  if (del && layoutPopEl.contains(del)) {
    const i = Number(del.dataset.lpDel);
    const saved = readLayouts();
    const removed = saved[i];
    writeLayouts(saved.filter((_, j) => j !== i));
    if (removed && voice.call && getActiveLayoutId(voice.call) === `my:${removed.name}`) setActiveLayoutId(voice.call, "");
    renderLayoutPop();
    positionLayoutPop();
    if (removed) toast(`Deleted layout "${removed.name}"`);
    return;
  }
  const pick = e.target.closest("[data-lp-pick]");
  if (pick && layoutPopEl.contains(pick)) {
    const v = pick.dataset.lpPick;
    closeLayoutPop();
    if (v.startsWith("ex:")) applyLayout(LAYOUT_EXAMPLES.find((l) => l.id === v), v);
    else if (v.startsWith("my:")) applyLayout(readLayouts().find((l) => l.name === v.slice(3)), v);
    return;
  }
  const newBtn = e.target.closest("[data-lp-new]");
  if (newBtn && layoutPopEl.contains(newBtn)) {
    closeLayoutPop();
    openLayoutEditor();
    return;
  }
  const save = e.target.closest("[data-lp-save]");
  if (save && layoutPopEl.contains(save)) {
    closeLayoutPop();
    saveCurrentLayout();
    return;
  }
  if (!layoutPopEl.contains(e.target)) closeLayoutPop();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && layoutPopOpen()) closeLayoutPop();
});
window.addEventListener("resize", () => { if (layoutPopOpen()) positionLayoutPop(); });

function renderStagePeople(stage, call, cams, screens, appActive, who) {
  const people = stage.querySelector(".stage-people");
  if (!people) return;
  const gridMode = stage.classList.contains("grid-mode");
  people.classList.toggle("strip", !gridMode && (screens.length > 0 || appActive));
  const hideNoVideo = voice.hideNoVideo && !stage.classList.contains("pip");
  const want = call.participants.map((p) => String(p.slot));
  for (const t of people.querySelectorAll(":scope > .tile")) if (!want.includes(t.dataset.tile)) t.remove();
  for (const p of call.participants) {
    let t = people.querySelector(`[data-tile="${p.slot}"]`);
    if (!t) {
      t = document.createElement("div");
      t.className = "tile";
      t.dataset.tile = p.slot;
      t.innerHTML = SPEAK_RING + '<div class="tile-media"></div><div class="tile-foot"><b></b><span class="tile-state"></span></div><span class="gz-rz" title="Drag to resize"></span>';
      people.appendChild(t);
    }
    t.dataset.gkey = "p:" + p.username;
    const existingPvol = t.querySelector(".pvol");
    if (p.me) {
      if (existingPvol) existingPvol.remove();
    } else {
      const inp = existingPvol?.querySelector("[data-pvol]");
      if (!existingPvol || inp?.dataset.pvol !== p.username) {
        if (existingPvol) existingPvol.remove();
        // Their volume, just for you: kept stable per participant so refreshes never fight your dragging.
        t.insertAdjacentHTML("beforeend", `<label class="pvol" title="${who(p)}'s volume, just for you"><span>${ic("volume")}</span><input type="range" min="0" max="200" step="5" value="${p.volume ?? 100}" data-pvol="${esc(p.username)}"><output>${Math.round(p.volume ?? 100)}%</output></label>`);
      }
    }
    const camOn = cams.includes(p.slot);
    t.classList.toggle("speaking", !!p.speaking);
    t.classList.toggle("has-cam", camOn);
    t.classList.toggle("nv-hidden", hideNoVideo && !camOn);
    t.classList.toggle("pip-speaker", p.username === voice.lastSpeaker);
    setHTML(t.querySelector(".tile-media"), camOn ? `<img data-stream="c${p.slot}" alt="${who(p)}'s camera">` : avatarHTML(p.username));
    setHTML(t.querySelector("b"), `${who(p)}${p.me ? " (you)" : ""}${profileOf(p.username).playing ? `<small class="playing">${ic("gamepad")} ${esc(profileOf(p.username).playing)}</small>` : ""}${spotifyHTML(profileOf(p.username).spotify)}`);
    const watching = call.watching.includes(p.slot);
    const live = p.sharing && !p.me ? `<button type="button" class="live ${watching ? "on" : ""}" data-watch="${p.slot}">${watching ? "Watching" : "Watch"}</button>` : p.sharing ? '<span class="live">LIVE</span>' : "";
    setHTML(t.querySelector(".tile-state"), `${p.deafened ? '<span title="Deafened">' + ic("headphones-off") + '</span>' : p.muted ? '<span title="Muted">' + ic("mic-off") + '</span>' : ""}${live}`);
  }
}

const rehStats = { rtt: [], jit: [], db: [], peak: -100, clipAt: 0 };
function updateRehearsalStats(stage, call) {
  const box = stage.querySelector("#rehearsal-stats");
  if (!box) return;
  if (!call?.rehearsal) {
    box.classList.add("hidden");
    rehStats.rtt.length = 0; rehStats.jit.length = 0; rehStats.db.length = 0;
    return;
  }
  box.classList.remove("hidden");
  if (box.dataset.init !== "1") {
    box.dataset.init = "1";
    box.innerHTML = `
      <div class="reh-card">
        <div class="reh-head"><b>Input Level &amp; Clipping</b><span id="reh-db" class="muted">-100.0 dBFS</span><span id="reh-clip" class="reh-clip hidden">CLIP!</span></div>
        <canvas id="reh-meter" width="320" height="20"></canvas>
        <canvas id="reh-db-graph" width="320" height="44"></canvas>
      </div>
      <div class="reh-card">
        <div class="reh-head"><b>Latency &amp; Jitter</b><span id="reh-lat-lbl" class="muted">Measuring…</span></div>
        <canvas id="reh-graph" width="320" height="64"></canvas>
        <div class="reh-legend"><span class="reh-dot-rtt">● RTT (ms)</span><span class="reh-dot-jit">● Jitter (ms)</span></div>
      </div>`;
  }
  const db = Math.max(-60, Math.min(0, (voice.audio?.mic_db ?? -1000) / 10));
  const now = Date.now();
  if (db >= -1.5) rehStats.clipAt = now;
  rehStats.peak = Math.max(db, rehStats.peak - 0.6);
  rehStats.db.push(db);
  if (rehStats.db.length > 60) rehStats.db.shift();
  const dbEl = box.querySelector("#reh-db"), clipEl = box.querySelector("#reh-clip");
  if (dbEl) dbEl.textContent = db <= -59.5 ? "-∞ dBFS" : `${db.toFixed(1)} dBFS`;
  if (clipEl) clipEl.classList.toggle("hidden", now - rehStats.clipAt > 1500);

  const mc = box.querySelector("#reh-meter");
  if (mc) {
    const g = mc.getContext("2d"), w = mc.width, h = mc.height;
    g.clearRect(0, 0, w, h);
    const pct = Math.max(0, Math.min(1, (db + 60) / 60));
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#22c55e"); grad.addColorStop(0.75, "#f59e0b"); grad.addColorStop(0.95, "#ef4444");
    g.fillStyle = grad; g.fillRect(0, 2, w * pct, h - 4);
    const peakX = Math.max(0, Math.min(w - 2, w * ((rehStats.peak + 60) / 60)));
    g.fillStyle = rehStats.peak >= -1.5 ? "#ef4444" : "#ffffff"; g.fillRect(peakX, 0, 2, h);
  }
  const dc = box.querySelector("#reh-db-graph");
  if (dc) {
    const g = dc.getContext("2d"), w = dc.width, h = dc.height;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#22c55e"; g.lineWidth = 1.5; g.beginPath();
    rehStats.db.forEach((v, i) => {
      const x = rehStats.db.length > 1 ? (i / (rehStats.db.length - 1)) * w : w;
      const y = h - 2 - ((v + 60) / 60) * (h - 4);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.stroke();
  }

  if (call.rtt_ms >= 0) {
    rehStats.rtt.push(call.rtt_ms);
    rehStats.jit.push(Math.max(0, call.jitter_ms ?? 0));
    if (rehStats.rtt.length > 60) { rehStats.rtt.shift(); rehStats.jit.shift(); }
    const lbl = box.querySelector("#reh-lat-lbl");
    if (lbl) lbl.textContent = `${call.rtt_ms} ms · ±${Math.max(0, call.jitter_ms ?? 0)} ms`;
  }
  const gc = box.querySelector("#reh-graph");
  if (gc && rehStats.rtt.length) {
    const g = gc.getContext("2d"), w = gc.width, h = gc.height;
    g.clearRect(0, 0, w, h);
    const maxV = Math.max(20, ...rehStats.rtt, ...rehStats.jit);
    const drawLine = (arr, color) => {
      g.strokeStyle = color; g.lineWidth = 1.8; g.beginPath();
      arr.forEach((v, i) => {
        const x = arr.length > 1 ? (i / (arr.length - 1)) * w : w;
        const y = h - 4 - (v / maxV) * (h - 8);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      });
      g.stroke();
    };
    drawLine(rehStats.rtt, "#5fd4ff");
    drawLine(rehStats.jit, "#f59e0b");
  }
}

const streamMuteOverride = new Map(); // slot -> boolean (explicit user mute/unmute override)
const streamAppliedMute = new Map();  // slot -> boolean (last mute state sent to backend)
let fullscreenSlot = null;

function focusedStreamSlot(stage, watching) {
  if (fullscreenSlot !== null && watching.includes(fullscreenSlot)) return fullscreenSlot;
  if (voice.layout === "classic" && watching.includes(voice.classicSlot)) return voice.classicSlot;
  if (stage.classList.contains("focus") && watching.length === 1) return watching[0];
  return null;
}

function syncStreamMutes(stage, watching) {
  for (const s of [...streamMuteOverride.keys()]) if (!watching.includes(s)) streamMuteOverride.delete(s);
  for (const s of [...streamAppliedMute.keys()]) if (!watching.includes(s)) streamAppliedMute.delete(s);
  const focused = focusedStreamSlot(stage, watching);
  const sole = watching.length === 1 ? watching[0] : null;
  for (const slot of watching) {
    const wantMuted = streamMuteOverride.has(slot)
      ? streamMuteOverride.get(slot)
      : !(slot === focused || slot === sole);
    if (streamAppliedMute.get(slot) !== wantMuted) {
      streamAppliedMute.set(slot, wantMuted);
      api("/api/voice/stream-mute", { slot, muted: wantMuted }).catch(() => {});
    }
    for (const fig of stage.querySelectorAll(`figure[data-slot="${slot}"]`)) {
      fig.classList.toggle("stream-muted", wantMuted);
      const btn = fig.querySelector(`[data-stream-mute="${slot}"]`);
      if (btn) {
        btn.classList.toggle("muted-on", wantMuted);
        btn.title = wantMuted ? "Stream muted — click to unmute (fades in gently)" : "Mute this stream";
        setHTML(btn, ic(wantMuted ? "volume-off" : "volume"));
      }
      const pill = fig.querySelector(`[data-stream-mute-pill="${slot}"]`);
      if (pill) pill.classList.toggle("hidden", !wantMuted);
    }
  }
}

function renderStage() {
  const stage = $("#stage");
  const call = voice.call;
  if (!call) {
    voice.lastSpeaker = "";
    voice.layout = "grid"; gridAuto.clear(); lastDynSignature = "";
    streamMuteOverride.clear(); streamAppliedMute.clear(); fullscreenSlot = null;
    const peopleBox = stage.querySelector(".stage-people");
    if (peopleBox) peopleBox.innerHTML = "";
    gameSessions.clear(); sessionMembers.clear(); migratedHosts.clear();
    hubReset();
    if (callApp.kind) resetCallApp();
  } else {
    pruneGameSessions(call);
    if (call.connected && call.participants.length > 0 && callApp.joined && callApp.kind in GAME_TITLES && callApp.host === myCallUsername()) {
      const mod = GAME_MODS()[callApp.kind];
      mod?.pruneAbsent?.(new Set(call.participants.map((p) => p.username)));
    }
    if (call.connected && callApp.kind && callApp.kind !== "hub" && callApp.host && callApp.host !== myCallUsername()
      && call.participants.length > 0 && !call.participants.some((p) => p.username === callApp.host)) {
      const hostName = profileOf(callApp.host).name || callApp.host;
      const appTitle = callAppTitle();
      resetCallApp();
      toast(`${hostName} left the call — ended ${appTitle}`, false);
    }
    const talker = call.participants.find((p) => !p.me && p.speaking) || call.participants.find((p) => p.speaking);
    if (talker) voice.lastSpeaker = talker.username;
    else if (!call.participants.some((p) => p.username === voice.lastSpeaker)) {
      const fallback = call.participants.find((p) => !p.me) || call.participants[0];
      voice.lastSpeaker = fallback ? fallback.username : "";
    }
  }
  if (!call || !call.watching.length) voice.pipStream = false;
  if (call && call.watching.length && !voice.pipStream) voice.view = true;
  const show = !!(call && voice.view);
  const appActive = !!(call && callApp.kind && callApp.joined && !callApp.hidden);
  const isPip = !show && !!call;
  if (call) seeCameras(show); else voice.camsOn = false;
  // Screens: shares you watch, and the preview of your own. Cameras: everyone's that is on.
  // Minimized with a stream open: the stream keeps playing in the small floating card.
  const activeSharers = new Set(call ? call.participants.filter((p) => !p.me && p.sharing).map((p) => p.slot) : []);
  const watching = call ? call.watching.filter((slot) => activeSharers.has(slot)) : [];
  const pipShare = isPip && voice.pipStream && !appActive ? watching[0] : undefined;
  const screens = show ? [...(call.sharing ? [call.slot] : []), ...watching] : pipShare !== undefined ? [pipShare] : [];
  const cams = show ? call.participants.filter((p) => p.me ? call.camera : p.camera && call.cameras.includes(p.slot)).map((p) => p.slot) : [];
  const keys = [...screens.map((x) => `s${x}`), ...cams.map((x) => `c${x}`)];
  for (const key of [...streams.keys()]) if (!keys.includes(key)) stopStream(key);
  if (!show) closeLayoutPop();
  if (!show && !isPip) {
    stage.classList.add("hidden");
    stage.classList.remove("focus", "pip", "pip-active", "pip-users", "hide-controls", "grid-mode");
    clearPipStyle(stage);
    const appBox = stage.querySelector("#call-app-stage");
    if (appBox) { appBox.className = "hidden"; appBox.innerHTML = ""; }
    exitGameFullscreen();
    window.BeaconBomber?.unmount();
    window.BeaconBrawl?.unmount();
    window.BeaconFighter?.unmount();
    window.BeaconStreets?.unmount();
    window.BeaconCards?.unmount();
    stage.dataset.appKey = "";
    stage.dataset.screens = "";
    clearInterval(ytTimer);
    ytTimer = null;
    return;
  }
  stage.classList.remove("hidden");
  if (stage.dataset.init !== "1") {
    stage.dataset.init = "1";
    stage.innerHTML = `<header class="stage-head"></header>
      <div class="share-banner hidden" id="share-banner" role="status"></div>
      <div id="call-app-stage" class="hidden"></div>
      <div class="stage-grid-wrap hidden"></div>
      <div class="stage-people"></div>
      <div class="rehearsal-stats hidden" id="rehearsal-stats"></div>
      <button type="button" class="stage-restore-ctrls hidden" id="stage-restore-ctrls" title="Show controls">Show controls</button>
      <div class="pip-overlay" id="pip-overlay">
        <button type="button" class="pip-expand" id="pip-expand" title="Back to call">${ic("expand")}</button>
      </div>`;
    initStageControls(stage);
  }

  // Keep #call-app-stage mounted across chat/stage transitions so Watch Together video never restarts.
  const appBox = stage.querySelector("#call-app-stage");
  const appContentKey = appActive ? `${callApp.kind}:${callApp.id || ""}:${callApp.host || ""}:${callApp.jfItem?.audioIndex ?? -1}` : "";
  if (appActive) {
    appBox.className = "call-app-stage";
    if (stage.dataset.appKey !== appContentKey) {
      stage.dataset.appKey = appContentKey;
      mountCallAppStage();
    } else if (callApp.kind === "youtube") {
      renderYtQueue(appBox, callApp.host === myCallUsername());
    }
  } else {
    appBox.className = "hidden";
    appBox.innerHTML = "";
    exitGameFullscreen();
    window.BeaconBomber?.unmount();
    window.BeaconBrawl?.unmount();
    window.BeaconFighter?.unmount();
    window.BeaconStreets?.unmount();
    window.BeaconCards?.unmount();
    stage.dataset.appKey = "";
    clearInterval(ytTimer);
    ytTimer = null;
  }

  const who = (p) => esc(profileOf(p.username).name || p.username);

  if (isPip) {
    stage.classList.remove("focus", "hide-controls", "app-active", "grid-mode");
    stage.classList.add("pip");
    stage.classList.toggle("pip-users", !appActive && pipShare === undefined);
    stage.classList.toggle("pip-stream", pipShare !== undefined);
    const gridWrap = stage.querySelector(".stage-grid-wrap");
    if (pipShare !== undefined) {
      if (stage.dataset.screens !== screens.join()) {
        stage.dataset.screens = screens.join();
        gridWrap.classList.remove("hidden");
        gridWrap.innerHTML = `<img data-stream="s${pipShare}" alt="Screen share">`;
      }
      for (const k of keys) {
        if (!streams.has(k)) readStream(k);
        else { const u = streams.get(k).url; if (u) for (const img of document.querySelectorAll(`img[data-stream="${k}"]`)) if (!img.src) img.src = u; }
      }
      // The share ended: stop watching it and drop the card.
      if (!call.participants.some((q) => q.slot === pipShare && q.sharing) && !ending.has(pipShare)) {
        ending.add(pipShare);
        watchShare(pipShare, false).finally(() => ending.delete(pipShare));
      }
    } else if (stage.dataset.screens) {
      stage.dataset.screens = "";
      gridWrap.innerHTML = "";
      gridWrap.classList.add("hidden");
    }
    if (!appActive && pipShare === undefined) renderStagePeople(stage, call, cams, screens, appActive, who);
    applyPipPos(stage);
    return;
  }

  if (stage.classList.contains("pip-stream")) stage.dataset.screens = ""; // rebuild the full-size view
  stage.classList.remove("pip", "pip-active", "pip-users", "pip-stream");
  clearPipStyle(stage);
  stage.classList.toggle("app-active", appActive);
  // Voice channels lay people and streams out on an invisible 10x10 grid. Apps keep their own layout, and
  // "classic" (double-click a stream) is the old stream-over-strip view; with no stream open it is always the grid.
  if (voice.layout === "classic" && !screens.includes(voice.classicSlot)) voice.layout = "grid"; // that stream ended
  const gridMode = !appActive && voice.layout !== "classic";
  stage.classList.toggle("grid-mode", gridMode);
  if (!gridMode && layoutPopOpen()) closeLayoutPop();
  const hideCtrls = !!(appActive && callApp.hideControls && callApp.kind !== "jellyfin");
  stage.classList.toggle("hide-controls", hideCtrls);
  stage.querySelector("#stage-restore-ctrls")?.classList.toggle("hidden", !hideCtrls);

  const ch = communities().find((x) => x.server === call.server)?.channels.find((c) => c.id === call.channel);
  const person = (slot) => call.participants.find((x) => x.slot === slot);
  const head = stage.querySelector(".stage-head");
  if (head.dataset.init !== "1") {
    head.dataset.init = "1";
    head.innerHTML = `<span class="stage-head-info"></span><span class="lock hidden" id="call-rtt" title="End-to-end encrypted round-trip latency / jitter"></span><span class="grow"></span>
      <button type="button" class="ghost hidden" id="show-call-app"></button>
      <button type="button" class="ghost toggle" id="hide-novideo" role="switch" aria-checked="false" title="Hide people whose camera is off"></button>
      <span class="stage-grid-ctrls" id="stage-grid-ctrls"><label class="hide-nv" title="How many cells the stage grid has across and down">Grid <select id="grid-size">${[10, 15, 20, 25, 30, 35, 40, 45, 50].map((n) => `<option value="${n}">${n}x${n}</option>`).join("")}</select></label><button type="button" class="ghost toggle" id="grid-layout-btn" aria-haspopup="dialog" aria-expanded="false" title="Choose a layout or save this arrangement">Layouts <span class="caret" aria-hidden="true">▾</span></button><button type="button" class="ghost" id="grid-reset" title="Put every card back where Beacon placed it">Reset layout</button></span>
      <button type="button" class="ghost" data-stage="close" title="Back to the chat (you stay in the call)">Back to chat</button>`;
    head.querySelector("#show-call-app").onclick = () => { callApp.hidden = false; renderStage(); };
  }
  setHTML(head.querySelector(".stage-head-info"), `<b>${call.rehearsal ? ic("drum") : ic("volume")} ${esc(ch?.name || "Call")}</b><span class="lock" title="End-to-end encrypted">${ic("lock")} <span class="lock-txt">end-to-end encrypted</span></span>${call.rehearsal ? `<span class="lock" title="5 ms Opus frames, no voice gate/DSP, minimal jitter buffer">${ic("drum")} ultra-low-latency · audio priority</span>` : ""}`);
  const rttEl = head.querySelector("#call-rtt");
  if (call.rtt_ms >= 0) {
    rttEl.textContent = `⚡ ${call.rtt_ms} ms${call.jitter_ms >= 0 ? ` (±${call.jitter_ms} ms)` : ""}`;
    rttEl.classList.remove("hidden");
  } else {
    rttEl.classList.add("hidden");
  }
  const showBtn = head.querySelector("#show-call-app");
  const showAppBtn = !!(callApp.kind && callApp.joined && callApp.hidden);
  showBtn.classList.toggle("hidden", !showAppBtn);
  if (showAppBtn) showBtn.textContent = `Show ${callAppTitle()}`;
  const hideBtn = head.querySelector("#hide-novideo");
  hideBtn.classList.toggle("on", !!voice.hideNoVideo);
  hideBtn.setAttribute("aria-checked", String(!!voice.hideNoVideo));
  hideBtn.textContent = voice.hideNoVideo ? "Showing video only" : "Hide people without video";
  const gridCtrls = head.querySelector("#stage-grid-ctrls");
  gridCtrls.classList.toggle("hidden", !gridMode);
  if (gridMode) {
    const sel = head.querySelector("#grid-size");
    const wantN = String(gridN());
    if (sel && document.activeElement !== sel && sel.value !== wantN) sel.value = wantN;
    const lpBtn = head.querySelector("#grid-layout-btn");
    lpBtn.classList.toggle("on", layoutPopOpen());
    lpBtn.setAttribute("aria-expanded", String(layoutPopOpen()));
  }

  // Classic view shows only the stream you double-clicked (the others keep playing for when you go back).
  const shown = voice.layout === "classic" ? [voice.classicSlot] : screens;
  const screensKey = (gridMode ? "g" : "c") + shown.join();
  if (stage.dataset.screens !== screensKey) {
    stage.dataset.screens = screensKey;
    const gridWrap = stage.querySelector(".stage-grid-wrap");
    const board = stage.querySelector(".stage-people");
    for (const f of board.querySelectorAll(":scope > figure")) f.remove();
    const figure = (slot) => {
      const mine = slot === call.slot;
      const p = person(slot);
      const focusTitle = gridMode ? "Fill the Beacon window (double-click the picture for the classic stream view)" : "Fill the Beacon window (double-click the picture to go back to the grid)";
      return `<figure data-slot="${slot}"${gridMode ? ` data-gkey="s:${esc(p ? p.username : "slot" + slot)}"` : ""}>
      <img data-stream="s${slot}" alt="${mine ? "Preview of your screen share" : "Screen share"}">
      <div class="stream-ctl">
        ${mine ? "" : `<button type="button" data-stream-mute="${slot}" class="muted-on" title="Stream muted — click to unmute (fades in gently)">${ic("volume-off")}</button>`}
        <button type="button" data-fullscreen title="Full screen (Esc to leave)">${ic("expand")}</button>
        <button type="button" data-stage="focus" title="${focusTitle}">${ic("screen")}</button>
        ${mine ? `<button type="button" class="stream-x" data-call="share" title="Stop sharing">${ic("close")}</button>` : `<button type="button" class="stream-x" data-watch="${slot}" title="Stop watching this stream">${ic("close")}</button>`}
      </div>
      <figcaption><span class="live">LIVE</span> <b>${mine ? "Your screen" : p ? who(p) : "Someone"}</b>${mine ? '<small class="muted">preview: what others see, smaller</small>' : `<button type="button" class="stream-mute-pill" data-stream-mute="${slot}" data-stream-mute-pill="${slot}" title="Click to unmute stream">${ic("volume-off")} Muted</button>`}<span class="grow"></span>
        ${mine ? "" : `<label class="svol" title="Stream volume"><span>${ic("volume")}</span><input type="range" min="0" max="200" step="5" value="${voice.audio?.settings?.stream_volume ?? 100}" data-svol data-svol-slot="${slot}"><span>${voice.audio?.settings?.stream_volume ?? 100}%</span></label>`}
      </figcaption>${gridMode ? '<span class="gz-rz" title="Drag to resize"></span>' : ""}</figure>`;
    };
    if (gridMode) {
      gridWrap.classList.add("hidden");
      gridWrap.innerHTML = "";
      board.insertAdjacentHTML("beforeend", shown.map(figure).join(""));
    } else {
      gridWrap.classList.toggle("hidden", !shown.length);
      gridWrap.innerHTML = shown.length ? `<div class="stage-grid n${Math.min(shown.length, 4)}">${shown.map(figure).join("")}</div>` : "";
    }
  }
  renderStagePeople(stage, call, cams, screens, appActive, who);
  updateGameFsPeople();
  if (gridMode) layoutGrid(stage, call, cams, screens);
  syncStreamMutes(stage, watching);
  updateRehearsalStats(stage, call);
  updateShareBanner();
  for (const k of keys) {
    if (!streams.has(k)) readStream(k);
    else { const u = streams.get(k).url; if (u) for (const img of document.querySelectorAll(`img[data-stream="${k}"]`)) if (!img.src) img.src = u; }
  }
  // A share that ended: stop watching it.
  for (const slot of call.watching) {
    if (call.participants.some((p) => p.slot === slot && p.sharing) || ending.has(slot)) continue;
    ending.add(slot);
    watchShare(slot, false).finally(() => ending.delete(slot));
  }
}
// Back to the chat: a stream you're watching keeps playing in the small card (expand brings it back).
function minimizeStage() {
  voice.view = false;
  voice.pipStream = !!voice.call?.watching?.length;
  renderStage();
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    const fsBox = document.querySelector("#call-app-stage.game-fullscreen");
    if (fsBox) {
      fsBox.classList.remove("game-fullscreen");
      const btn = fsBox.querySelector("[data-game-fullscreen]");
      if (btn) btn.innerHTML = `${ic("expand")} Fullscreen`;
    }
  }
});
document.addEventListener("click", (e) => {
  if (e.target.closest('[data-stage="close"]')) minimizeStage();
});
document.addEventListener("click", (e) => {
  const muteBtn = e.target.closest("[data-stream-mute]");
  if (muteBtn) {
    const slot = Number(muteBtn.dataset.streamMute);
    const cur = streamAppliedMute.get(slot) ?? true;
    streamMuteOverride.set(slot, !cur);
    renderStage();
    return;
  }
  const full = e.target.closest("[data-fullscreen]");
  if (full) {
    const fig = full.closest("figure");
    const img = fig?.querySelector("img");
    if (document.fullscreenElement) document.exitFullscreen?.();
    else img?.requestFullscreen?.().catch(() => $("#stage").classList.add("focus"));
    return;
  }
  if (e.target.closest('[data-stage="focus"]')) { $("#stage").classList.toggle("focus"); renderStage(); }
});
document.addEventListener("fullscreenchange", () => {
  const fig = document.fullscreenElement?.closest?.("figure[data-slot]");
  fullscreenSlot = fig ? Number(fig.dataset.slot) : null;
  if (voice.call) renderStage();
});
document.addEventListener("dblclick", (e) => {
  const dmRow = e.target.closest("[data-dm-user]");
  if (dmRow) { const { sp } = current(); if (sp) openDmPopout(sp, dmRow.dataset.dmUser); return; }
  const img = e.target.closest("#stage img");
  if (!img) return;
  // Full screen has its own button; a double-click leaves full screen, or minimizes the stream to the call card.
  const stage = $("#stage");
  if (document.fullscreenElement) { document.exitFullscreen?.(); return; }
  if (stage.classList.contains("pip")) return;
  const onStream = !!img.closest("figure");
  // Voice grid: double-click a stream for the classic stream view, and again to go back to the grid.
  if (onStream && stage.classList.contains("grid-mode")) { voice.layout = "classic"; voice.classicSlot = Number(img.closest("figure").dataset.slot); renderStage(); return; }
  if (onStream && voice.layout === "classic") { voice.layout = "grid"; renderStage(); return; }
  if (stage.classList.contains("grid-mode")) return; // a camera picture on the grid: nothing to do
  minimizeStage(); // an app is open: the old behaviour
});

loadPrefs().then(loadState);
pollVoice();
listen();
// Other people's changes (names, channels, roles) show up within a few seconds.
setInterval(() => { if (!document.querySelector("dialog[open]")) loadState(); }, 15000);

// Copy text from a click. The old copy command works in more places (embedded pages, Wayland) than
// the clipboard API; the API is the fallback.
function copyText(text) {
  const t = document.createElement("textarea");
  t.value = text;
  t.setAttribute("readonly", "");
  t.style.position = "fixed";
  t.style.opacity = "0";
  document.body.appendChild(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch {}
  t.remove();
  if (!ok) navigator.clipboard?.writeText(text).catch(() => {});
  return ok;
}

// A person's volume slider (in the call view): saved as you drag, applied at once.
let pvolTimer = null;
document.addEventListener("input", (e) => {
  const r = e.target.closest?.("[data-pvol]");
  if (!r) return;
  r.nextElementSibling.textContent = `${r.value}%`;
  clearTimeout(pvolTimer);
  pvolTimer = setTimeout(() => api("/api/voice/user-volume", { server: voice.call?.server, username: r.dataset.pvol, volume: Number(r.value) }).catch((err) => toast(err.message, true)), 150);
});

// ---------- unread alerts ----------
// A desktop notification when Beacon isn't in front (only if the system allows it), and the unread total in
// the window title. Message text is never put in a notification.
function notifyOS(title, body) {
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  try {
    if (!("Notification" in window)) return;
    const send = () => new Notification(title, { body, silent: false });
    if (Notification.permission === "granted") send();
    else if (Notification.permission !== "denied") Notification.requestPermission().then((p) => p === "granted" && send());
  } catch {}
}

const typingByChan = new Map(); // "server|channel" -> Map<username, expiresAt>
let lastTypingSent = { key: "", at: 0 };
let typingPruneTimer = null;

function sendTyping(server, channel) {
  if (!server || !channel) return;
  const key = `${server}|${channel}`;
  const now = Date.now();
  if (lastTypingSent.key === key && now - lastTypingSent.at < 3000) return;
  lastTypingSent = { key, at: now };
  api("/api/typing", { server, channel }).catch(() => {});
}

function noteTyping(server, channel, username) {
  if (!server || !channel || !username) return;
  const me = state.servers.find((s) => s.url === server)?.username || state.identity?.username || "";
  if (username === me) return;
  const key = `${server}|${channel}`;
  let map = typingByChan.get(key);
  if (!map) { map = new Map(); typingByChan.set(key, map); }
  map.set(username, Date.now() + 5000);
  if (server === state.sel.server && channel === state.sel.channel) renderTypingBar();
  if (!typingPruneTimer) typingPruneTimer = setInterval(pruneTyping, 1000);
}

function pruneTyping() {
  const now = Date.now();
  let any = false;
  for (const [key, map] of typingByChan) {
    for (const [u, exp] of map) if (exp <= now) map.delete(u);
    if (!map.size) typingByChan.delete(key);
    else any = true;
  }
  if (!any && typingPruneTimer) { clearInterval(typingPruneTimer); typingPruneTimer = null; }
  renderTypingBar();
}

function renderTypingBar() {
  const el = $("#typing-bar");
  if (!el) return;
  const key = `${state.sel.server}|${state.sel.channel}`;
  const map = typingByChan.get(key);
  const now = Date.now();
  const who = map ? [...map.entries()].filter(([, exp]) => exp > now).map(([u]) => profileOf(u, state.sel.server).name || u) : [];
  if (!who.length) { el.classList.add("hidden"); el.textContent = ""; return; }
  el.classList.remove("hidden");
  const txt = who.length === 1 ? `${who[0]} is typing…`
    : who.length === 2 ? `${who[0]} and ${who[1]} are typing…`
    : `${who.length} people are typing…`;
  setHTML(el, `<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>${esc(txt)}</span>`);
}
function updateTitleCount() {
  const n = Object.values(state.mentions || {}).reduce((a, b) => a + b, 0);
  document.title = (n ? `(${n}) ` : "") + document.title.replace(/^\(\d+\) /, "");
}

// The stream volume slider (on a screen share you watch): applied at once, saved with the sound settings.
let svolTimer = null;
document.addEventListener("input", (e) => {
  const r = e.target.closest?.("[data-svol]");
  if (!r) return;
  const volume = Number(r.value);
  if (r.dataset.svolSlot !== undefined && volume > 0 && streamAppliedMute.get(Number(r.dataset.svolSlot))) {
    streamMuteOverride.set(Number(r.dataset.svolSlot), false);
    renderStage();
  }
  for (const o of document.querySelectorAll("[data-svol]")) { o.value = r.value; o.nextElementSibling.textContent = `${volume}%`; }
  clearTimeout(svolTimer);
  svolTimer = setTimeout(async () => {
    try {
      if (!voice.audio?.settings) return;
      const body = { ...voice.audio.settings, stream_volume: volume };
      await api("/api/voice/settings", body);
      if (voice.audio) voice.audio.settings = body;
    } catch (err) { toast(err.message, true); }
  }, 150);
});

// ---------- mentions ----------
// @name in messages: highlighted, and a mention of you marks the message and the channel (worked out on
// this PC: the server never learns who was mentioned).
function mentionsMe(text, me) {
  const re = new RegExp(`(^|[^\\w.-])@${me.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "i");
  return re.test(text);
}
function withMentions(text, me) {
  const frag = document.createDocumentFragment();
  const { sp } = current();
  const names = new Set((sp?.members || []).map((m) => m.username.toLowerCase()));
  let last = 0;
  for (const m of text.matchAll(/(^|[^\w.-])@([a-z0-9_.-]{2,32})/gi)) {
    const name = m[2].replace(/[.]+$/, "");
    if (!names.has(name.toLowerCase())) continue;
    const at = m.index + m[1].length;
    frag.append(text.slice(last, at));
    const span = document.createElement("span");
    span.className = "mention" + (me && name.toLowerCase() === me.toLowerCase() ? " me" : "");
    span.textContent = "@" + (profileOf(name.toLowerCase()).name || name);
    span.title = "@" + name;
    frag.append(span);
    last = at + 1 + name.length;
  }
  frag.append(text.slice(last));
  return frag;
}
function mentionBadge(server, channel) {
  const k = `${server}|${channel}`;
  const n = (state.mentions || {})[k];
  if (n) return `<span class="mention-badge" title="${n} mention${n > 1 ? "s" : ""} of you">@${n > 1 ? n : ""}</span>`;
  if (state.prefs.notify_activity !== false && state.unread?.[k]) {
    return `<span class="unread-diamond" title="New activity" aria-label="New activity">◆</span>`;
  }
  return "";
}
function clearMentions(server, channel) {
  const k = `${server}|${channel}`;
  if (state.unread?.[k]) delete state.unread[k];
  if (!state.mentions?.[k]) return;
  delete state.mentions[k];
  api("/api/mentions/clear", { server, channel }).catch(() => {});
}
// Typing @ shows the community's members: arrow keys or the mouse to pick, Tab or Enter to insert.
function mentionPicker(t) {
  const box = document.createElement("div");
  box.className = "mention-pick hidden";
  t.closest(".composer").appendChild(box);
  let items = [], pick = 0, justPicked = false;
  const query = () => {
    const before = t.value.slice(0, t.selectionStart);
    const m = before.match(/(^|\s)@([\w.-]{0,32})$/);
    return m ? m[2].toLowerCase() : null;
  };
  const show = () => {
    const q = query();
    const { sp } = current();
    items = q === null ? [] : (sp?.members || []).filter((x) => x.username.includes(q) || (profileOf(x.username).name || "").toLowerCase().includes(q)).slice(0, 8);
    if (!items.length) { box.classList.add("hidden"); return; }
    pick = Math.min(pick, items.length - 1);
    box.innerHTML = items.map((x, i) => `<button type="button" class="${i === pick ? "on" : ""}" data-pick="${esc(x.username)}">${avatarHTML(x.username)}<b>${esc(profileOf(x.username).name || x.username)}</b><small>@${esc(x.username)}</small></button>`).join("");
    applyColors(box);
    box.classList.remove("hidden");
  };
  const insert = (name) => {
    const pos = t.selectionStart;
    const before = t.value.slice(0, pos).replace(/@[\w.-]*$/, `@${name} `);
    t.value = before + t.value.slice(pos);
    t.selectionStart = t.selectionEnd = before.length;
    box.classList.add("hidden");
    t.focus();
  };
  t.addEventListener("input", () => { pick = 0; show(); });
  t.addEventListener("beforeinput", (e) => {
    if (justPicked && e.inputType === "insertLineBreak") { justPicked = false; e.preventDefault(); }
  });
  t.addEventListener("keydown", (e) => {
    if (box.classList.contains("hidden")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); pick = (pick + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length; show(); }
    else if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); justPicked = true; setTimeout(() => { justPicked = false; }, 50); insert(items[pick].username); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); box.classList.add("hidden"); }
  });
  box.addEventListener("mousedown", (e) => { const b = e.target.closest("[data-pick]"); if (b) { e.preventDefault(); insert(b.dataset.pick); } });
  t.addEventListener("blur", () => setTimeout(() => box.classList.add("hidden"), 150));
}

// ---------- markdown ----------
// Safe, zero-dependency Markdown renderer: builds DOM nodes directly (never innerHTML) and restricts
// links to http:/https:. Plain text runs pass through withMentions so @mentions stay highlighted.
function safeHref(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch { return null; }
}
function plainMarkdown(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/^```[^\n]*\n?|```$/g, ""))
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*\*|\*\*|__|~~|\*)/g, "")
    .replace(/^#{1,3}\s+|^>\s?/gm, "");
}
function renderInlineMarkdown(text, me) {
  const frag = document.createDocumentFragment();
  const s = String(text || "");
  let pos = 0;
  // Ordered by precedence: escape, code, markdown link, bare URL, ***bold-italic***, **bold**, ~~strike~~, *italic*, _italic_.
  const re = /\\([\\*_~`[\]])|`([^`\n]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"')]+)|\*\*\*([^*\n]+)\*\*\*|\*\*([^*]+?)\*\*|(?:^|(?<=[^\w]))__([^_]+?)__(?![\w])|~~([^~\n]+)~~|\*([^*\n]+)\*|(?:^|(?<=[^\w]))_([^_\n]+)_(?![\w])/g;
  for (const m of s.matchAll(re)) {
    if (m.index < pos) continue;
    if (m.index > pos) frag.append(withMentions(s.slice(pos, m.index), me));
    if (m[1] !== undefined) {
      frag.append(m[1]);
    } else if (m[2] !== undefined) {
      const code = document.createElement("code");
      code.className = "md-code";
      code.textContent = m[2];
      frag.append(code);
    } else if (m[3] !== undefined) {
      const href = safeHref(m[4]);
      if (href) {
        const a = document.createElement("a");
        a.className = "md-link";
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.append(renderInlineMarkdown(m[3], me));
        frag.append(a);
      } else {
        frag.append(withMentions(m[0], me));
      }
    } else if (m[5] !== undefined) {
      let raw = m[5], trail = "";
      while (/[.,;:!?)]$/.test(raw)) {
        const ch = raw.slice(-1);
        if (ch === ")" && (raw.match(/\(/g) || []).length >= (raw.match(/\)/g) || []).length) break;
        trail = ch + trail;
        raw = raw.slice(0, -1);
      }
      const href = safeHref(raw);
      if (href) {
        const a = document.createElement("a");
        a.className = "md-link";
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = raw;
        frag.append(a);
        if (trail) frag.append(trail);
      } else {
        frag.append(withMentions(m[0], me));
      }
    } else if (m[6] !== undefined) {
      const b = document.createElement("strong");
      const em = document.createElement("em");
      em.append(renderInlineMarkdown(m[6], me));
      b.append(em);
      frag.append(b);
    } else if (m[7] !== undefined || m[8] !== undefined) {
      const b = document.createElement("strong");
      b.append(renderInlineMarkdown(m[7] ?? m[8], me));
      frag.append(b);
    } else if (m[9] !== undefined) {
      const del = document.createElement("del");
      del.append(renderInlineMarkdown(m[9], me));
      frag.append(del);
    } else if (m[10] !== undefined || m[11] !== undefined) {
      const em = document.createElement("em");
      em.append(renderInlineMarkdown(m[10] ?? m[11], me));
      frag.append(em);
    }
    pos = m.index + m[0].length;
  }
  if (pos < s.length) frag.append(withMentions(s.slice(pos), me));
  return frag;
}
function renderMarkdownBlocks(text, me) {
  const frag = document.createDocumentFragment();
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  const isSpecial = (l) => /^\s*(?:(#{1,3})\s+|>\s?|[-*]\s+|\d+\.\s+|(?:---|\*\*\*|___)\s*$)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const hm = line.match(/^\s*(#{1,3})\s+(.+)$/);
    if (hm) {
      const h = document.createElement(`h${hm[1].length}`);
      h.className = `md-h md-h${hm[1].length}`;
      h.append(renderInlineMarkdown(hm[2], me));
      frag.append(h);
      i++;
      continue;
    }
    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      const hr = document.createElement("hr");
      hr.className = "md-hr";
      frag.append(hr);
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const bq = document.createElement("blockquote");
      bq.className = "md-quote";
      bq.append(renderMarkdownBlocks(qLines.join("\n"), me));
      frag.append(bq);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = document.createElement("ul");
      ul.className = "md-list";
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const li = document.createElement("li");
        li.append(renderInlineMarkdown(lines[i].replace(/^\s*[-*]\s+/, ""), me));
        ul.append(li);
        i++;
      }
      frag.append(ul);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement("ol");
      ol.className = "md-list";
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const li = document.createElement("li");
        li.append(renderInlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, ""), me));
        ol.append(li);
        i++;
      }
      frag.append(ol);
      continue;
    }
    const pLines = [];
    while (i < lines.length && lines[i].trim() && !isSpecial(lines[i])) {
      pLines.push(lines[i]);
      i++;
    }
    const p = document.createElement("p");
    p.className = "md-p";
    pLines.forEach((pl, idx) => {
      if (idx > 0) p.append(document.createElement("br"));
      p.append(renderInlineMarkdown(pl, me));
    });
    frag.append(p);
  }
  return frag;
}
function renderMarkdown(text, me) {
  const frag = document.createDocumentFragment();
  const s = String(text || "").replace(/\r\n?/g, "\n");
  const fence = /```[^\n]*\n([\s\S]*?)```/g;
  let pos = 0;
  for (const m of s.matchAll(fence)) {
    if (m.index > pos) frag.append(renderMarkdownBlocks(s.slice(pos, m.index), me));
    const pre = document.createElement("pre");
    pre.className = "md-pre";
    const code = document.createElement("code");
    code.textContent = m[1].replace(/\n$/, "");
    pre.append(code);
    frag.append(pre);
    pos = m.index + m[0].length;
  }
  if (pos < s.length) frag.append(renderMarkdownBlocks(s.slice(pos), me));
  return frag;
}
