// World of Warcraft Addon Manager: per-flavor Installed + Browse (WoWInterface, CurseForge, Wago).
(() => {
  const { invoke, toast, esc, $ } = window.L;
  const ls = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const SRC_LABEL = { wowinterface: "WoWInterface", curseforge: "CurseForge", wago: "Wago" };

  const wow = {
    flavors: null,
    current: ls.get("wow.flavor", null),
    tab: "installed",
    source: ls.get("wow.source", "wowinterface"),
    query: "",
    filter: "",
    items: [],
    itemsKey: null,
    checked: false,
    loading: false,
    results: [],
    offset: 0,
    busy: new Set(),
    autoUpdate: false,
    autoChecked: new Set(),
  };

  const curFlavor = () => (wow.flavors || []).find((f) => f.id === wow.current);
  const fmtNum = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
  const iconHTML = (src, title) =>
    src
      ? `<img class="mc-ico" loading="lazy" src="${esc(src)}" alt="" data-err="mcico" data-letter="${esc((title || "?")[0])}">`
      : `<div class="mc-ico ph">${esc((title || "?")[0])}</div>`;

  function renderHead() {
    const f = curFlavor();
    const sel = $("#wow-flavor");
    if (!f) {
      sel.classList.add("hidden");
      $("#wow-name").textContent = "No World of Warcraft installation found";
      $("#wow-chips").innerHTML = '<span class="muted">Install World of Warcraft via Battle.net, or set your WoW folder in Settings → Library &amp; stores, then Rescan.</span>';
      $("#wow-play").classList.add("hidden");
      $("#wow-folder").disabled = true;
      return;
    }
    $("#wow-folder").disabled = false;
    sel.classList.toggle("hidden", wow.flavors.length < 2);
    sel.innerHTML = wow.flavors.map((x) => `<option value="${esc(x.id)}" ${x.id === f.id ? "selected" : ""}>${esc(x.name)}</option>`).join("");
    $("#wow-name").textContent = f.name;
    $("#wow-chips").innerHTML = [
      esc(f.subdir),
      esc(f.addons_dir),
    ].map((c) => `<span class="chip">${c}</span>`).join("");

    const game = f.game_id && window.L.state.games.find((g) => g.id === f.game_id);
    const icon = game && window.L.imgSrc(game.cover);
    $("#wow .mc-icon").style.backgroundImage = icon ? `url("${icon}")` : "";
    const btn = $("#wow-play");
    if (game) {
      btn.classList.remove("hidden");
      const run = window.L.state.running.get(game.id);
      btn.disabled = !!run;
      btn.classList.toggle("running", !!run);
      btn.textContent = run ? (run.state === "launching" ? "Launching…" : "● Running") : "▶ Play";
    } else {
      btn.classList.add("hidden");
    }
  }

  function renderTabs() {
    for (const b of document.querySelectorAll("#wow-tab button")) b.classList.toggle("on", b.dataset.tab === wow.tab);
    for (const b of document.querySelectorAll("#wow-source button")) b.classList.toggle("on", b.dataset.source === wow.source);
    $("#wow-installed").classList.toggle("hidden", wow.tab !== "installed");
    $("#wow-browse").classList.toggle("hidden", wow.tab !== "browse");
    $("#wow-query").placeholder = `Search ${SRC_LABEL[wow.source] || wow.source} for WoW addons…`;
  }

  // ---------- installed ----------
  async function updateAllAvailable(silent = false) {
    const f = curFlavor();
    if (!f) return;
    const list = wow.items.filter((x) => x.update && x.update_source && x.update_id);
    if (!list.length) return;
    $("#wow-update-all").disabled = true;
    let ok = 0;
    for (const it of list) {
      wow.busy.add(it.id);
      renderInstalled();
      try {
        await invoke("wow_install", { flavor: f.id, source: it.update_source, projectId: it.update_id });
        ok++;
      } catch (e) {
        toast(`${it.title}: ${e}`, true);
      } finally {
        wow.busy.delete(it.id);
      }
    }
    $("#wow-update-all").disabled = false;
    if (ok || !silent) {
      toast(`Updated ${ok} of ${list.length} WoW addon${list.length === 1 ? "" : "s"}`);
    }
    wow.itemsKey = null;
    await loadInstalled(false);
  }

  async function loadInstalled(checkUpdates = false, autoInstall = false) {
    const f = curFlavor();
    if (!f) {
      $("#wow-summary").textContent = "";
      $("#wow-list").innerHTML = '<div class="muted pad">Set your World of Warcraft folder in Settings → Library &amp; stores to manage addons.</div>';
      return;
    }
    const key = f.id;
    if (!checkUpdates && wow.itemsKey === key) return renderInstalled();
    wow.loading = true;
    if (checkUpdates) {
      $("#wow-check").disabled = true;
      $("#wow-check").textContent = "Checking…";
    } else {
      $("#wow-list").innerHTML = '<div class="muted pad">Scanning Interface/AddOns…</div>';
    }
    try {
      wow.items = await invoke("wow_installed", { flavor: f.id, updates: checkUpdates });
      wow.itemsKey = key;
      wow.checked = checkUpdates;
      if (checkUpdates) {
        const n = wow.items.filter((x) => x.update).length;
        if (autoInstall && n > 0) {
          renderInstalled();
          await updateAllAvailable(true);
          return;
        } else if (!autoInstall) {
          toast(n ? `${n} addon update${n === 1 ? "" : "s"} available` : "All tracked addons are up to date");
        }
      }
    } catch (e) {
      toast(String(e), true);
    } finally {
      wow.loading = false;
      $("#wow-check").disabled = false;
      $("#wow-check").textContent = "Check for updates";
    }
    renderInstalled();
  }

  function renderInstalled() {
    const f = curFlavor();
    if (!f) return;
    const q = wow.filter.trim().toLowerCase();
    const list = wow.items.filter((it) => !q || it.title.toLowerCase().includes(q) || it.author.toLowerCase().includes(q) || it.folders.some((x) => x.toLowerCase().includes(q)));
    const updates = wow.items.filter((it) => it.update);
    const enabledN = wow.items.filter((it) => it.enabled).length;
    $("#wow-summary").textContent = `${wow.items.length} addon${wow.items.length === 1 ? "" : "s"} (${enabledN} enabled)` + (updates.length ? ` · ${updates.length} update${updates.length === 1 ? "" : "s"}` : "");
    const updAll = $("#wow-update-all");
    updAll.classList.toggle("hidden", !updates.length);
    updAll.textContent = `Update all (${updates.length})`;

    if (!list.length) {
      $("#wow-list").innerHTML = `<div class="muted pad">${wow.items.length ? "Nothing matches that filter." : "No addons installed in this flavor yet. Switch to Browse to install some."}</div>`;
      return;
    }
    $("#wow-list").innerHTML = list.map((it) => {
      const busy = wow.busy.has(it.id);
      const srcBadge = it.source ? `<span class="chip">${esc(SRC_LABEL[it.source] || it.source)}</span>` : "";
      const folderNote = it.folders.length > 1 ? `${it.folders.length} folders` : it.folders[0] || "";
      const meta = [it.version && `v${esc(it.version)}`, it.author && `by ${esc(it.author)}`, folderNote && esc(folderNote)].filter(Boolean).join(" · ");
      return `<div class="mc-row ${it.enabled ? "" : "off"}" data-id="${esc(it.id)}">
        ${iconHTML(it.icon, it.title)}
        <div class="mc-row-info">
          <div class="mc-row-title">${it.url ? `<a href="#" data-href="${esc(it.url)}">${esc(it.title)}</a>` : esc(it.title)} ${srcBadge}</div>
          <div class="mc-row-sub">${meta || esc(it.notes || "")}</div>
        </div>
        ${it.update ? `<button class="play small" data-act="update" ${busy ? "disabled" : ""}>${busy ? "Updating…" : `Update → ${esc(it.update)}`}</button>` : ""}
        <label class="switch" title="${it.enabled ? "Disable addon" : "Enable addon"}">
          <input type="checkbox" data-act="toggle" ${it.enabled ? "checked" : ""} ${busy ? "disabled" : ""} /><span></span>
        </label>
        <button class="icon sm" data-act="remove" title="Remove addon" ${busy ? "disabled" : ""}>🗑</button>
      </div>`;
    }).join("");
  }

  // ---------- browse ----------
  async function runSearch(append = false) {
    const f = curFlavor();
    if (!f) {
      $("#wow-results").innerHTML = '<div class="muted pad">No WoW installation found yet.</div>';
      return;
    }
    if (!append) {
      wow.offset = 0;
      wow.results = [];
      $("#wow-results").innerHTML = '<div class="muted pad">Searching…</div>';
      $("#wow-more").classList.add("hidden");
    }
    try {
      const hits = await invoke("wow_search", { flavor: f.id, source: wow.source, query: wow.query, offset: wow.offset });
      wow.results = append ? wow.results.concat(hits) : hits;
      wow.offset = wow.results.length;
      renderResults(hits.length === 24);
    } catch (e) {
      $("#wow-results").innerHTML = `<div class="muted pad">${esc(String(e))}</div>`;
      $("#wow-more").classList.add("hidden");
    }
  }

  function isInstalledHit(h) {
    return wow.items.some((it) =>
      (it.source === h.source && it.project_id === h.id)
      || (h.source === "curseforge" && it.curse_id === h.id)
      || (h.source === "wago" && it.wago_id === h.id)
      || (h.source === "wowinterface" && it.wowi_id === h.id)
    );
  }

  function renderResults(hasMore) {
    if (!wow.results.length) {
      $("#wow-results").innerHTML = '<div class="muted pad">No addons found.</div>';
      $("#wow-more").classList.add("hidden");
      return;
    }
    $("#wow-results").innerHTML = wow.results.map((h) => {
      const k = `${h.source}:${h.id}`;
      const busy = wow.busy.has(k);
      const installed = isInstalledHit(h);
      const sub = [h.author && `by ${esc(h.author)}`, h.version && esc(h.version), h.downloads ? `↓ ${fmtNum(h.downloads)}` : ""].filter(Boolean).join(" · ");
      return `<div class="mc-row" data-hit="${esc(k)}" data-src="${esc(h.source)}" data-pid="${esc(h.id)}">
        ${iconHTML(h.icon, h.title)}
        <div class="mc-row-info">
          <div class="mc-row-title">${h.url ? `<a href="#" data-href="${esc(h.url)}">${esc(h.title)}</a>` : esc(h.title)}</div>
          <div class="mc-row-sub">${sub}</div>
          ${h.description ? `<div class="mc-row-desc">${esc(h.description)}</div>` : ""}
        </div>
        <button class="${installed ? "ghost" : "play small"}" data-act="install" ${busy ? "disabled" : ""}>${busy ? "Installing…" : installed ? "Reinstall" : "Install"}</button>
      </div>`;
    }).join("");
    $("#wow-more").classList.toggle("hidden", !hasMore);
  }

  // ---------- events ----------
  $("#wow-flavor").onchange = (e) => {
    wow.current = e.target.value;
    ls.set("wow.flavor", wow.current);
    wow.itemsKey = null;
    renderHead();
    if (wow.tab === "installed") loadInstalled(false);
    else runSearch(false);
  };
  $("#wow-folder").onclick = () => {
    const f = curFlavor();
    if (f) invoke("wow_open_folder", { flavor: f.id }).catch((e) => toast(String(e), true));
  };
  $("#wow-play").onclick = () => {
    const f = curFlavor();
    if (f?.game_id) window.L.play(f.game_id);
  };
  $("#wow-tab").onclick = (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b || b.dataset.tab === wow.tab) return;
    wow.tab = b.dataset.tab;
    renderTabs();
    if (wow.tab === "installed") loadInstalled(false);
    else runSearch(false);
  };
  $("#wow-source").onclick = (e) => {
    const b = e.target.closest("button[data-source]");
    if (!b || b.dataset.source === wow.source) return;
    wow.source = b.dataset.source;
    ls.set("wow.source", wow.source);
    renderTabs();
    runSearch(false);
  };
  $("#wow-filter").oninput = (e) => {
    wow.filter = e.target.value;
    renderInstalled();
  };
  let searchTimer;
  $("#wow-query").oninput = (e) => {
    wow.query = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(false), 260);
  };
  $("#wow-more").onclick = () => runSearch(true);
  $("#wow-check").onclick = () => loadInstalled(true, false);
  $("#wow-update-all").onclick = () => updateAllAvailable(false);
  $("#wow-auto-update").onchange = async (e) => {
    const on = !!e.target.checked;
    try {
      await invoke("set_wow_auto_update", { enabled: on });
      wow.autoUpdate = on;
      toast(on ? "WoW addon auto-updates enabled" : "WoW addon auto-updates turned off");
      const f = curFlavor();
      if (on && f && !wow.autoChecked.has(f.id)) {
        wow.autoChecked.add(f.id);
        loadInstalled(true, true);
      }
    } catch (err) {
      toast(String(err), true);
      e.target.checked = !on;
    }
  };

  $("#wow-list").addEventListener("click", async (e) => {
    const row = e.target.closest(".mc-row");
    const f = curFlavor();
    if (!row || !f) return;
    const id = row.dataset.id;
    const it = wow.items.find((x) => x.id === id);
    if (!it) return;
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "update" && it.update_source && it.update_id) {
      wow.busy.add(id);
      renderInstalled();
      try {
        await invoke("wow_install", { flavor: f.id, source: it.update_source, projectId: it.update_id });
        toast(`Updated ${it.title}`);
        wow.itemsKey = null;
        await loadInstalled(false);
      } catch (err) {
        toast(String(err), true);
      } finally {
        wow.busy.delete(id);
        renderInstalled();
      }
    } else if (act === "remove") {
      if (!confirm(`Remove ${it.title} (${it.folders.join(", ")})?`)) return;
      wow.busy.add(id);
      renderInstalled();
      try {
        await invoke("wow_remove", { flavor: f.id, addonId: id });
        toast(`Removed ${it.title}`);
        wow.itemsKey = null;
        await loadInstalled(false);
      } catch (err) {
        toast(String(err), true);
      } finally {
        wow.busy.delete(id);
        renderInstalled();
      }
    }
  });

  $("#wow-list").addEventListener("change", async (e) => {
    if (e.target.dataset.act !== "toggle") return;
    const row = e.target.closest(".mc-row");
    const f = curFlavor();
    if (!row || !f) return;
    const id = row.dataset.id;
    const enable = e.target.checked;
    wow.busy.add(id);
    try {
      await invoke("wow_toggle", { flavor: f.id, addonId: id, enable });
      const it = wow.items.find((x) => x.id === id);
      if (it) it.enabled = enable;
    } catch (err) {
      toast(String(err), true);
      e.target.checked = !enable;
    } finally {
      wow.busy.delete(id);
      renderInstalled();
    }
  });

  $("#wow-results").addEventListener("click", async (e) => {
    const btn = e.target.closest('[data-act="install"]');
    const row = e.target.closest(".mc-row");
    const f = curFlavor();
    if (!btn || !row || !f) return;
    const source = row.dataset.src;
    const projectId = row.dataset.pid;
    const k = row.dataset.hit;
    wow.busy.add(k);
    renderResults(!$("#wow-more").classList.contains("hidden"));
    try {
      const installed = await invoke("wow_install", { flavor: f.id, source, projectId });
      toast(`Installed ${installed.title}`);
      wow.itemsKey = null;
      await loadInstalled(false);
    } catch (err) {
      toast(String(err), true);
    } finally {
      wow.busy.delete(k);
      renderResults(!$("#wow-more").classList.contains("hidden"));
    }
  });

  window.wowShow = async (onlyHead = false) => {
    if (onlyHead && wow.flavors) return renderHead();
    try {
      const [flavors, s] = await Promise.all([invoke("wow_flavors"), invoke("get_settings")]);
      wow.flavors = flavors;
      wow.autoUpdate = !!s?.wow_auto_update;
      const chk = $("#wow-auto-update");
      if (chk) chk.checked = wow.autoUpdate;
      if (!curFlavor() && wow.flavors.length) {
        wow.current = wow.flavors[0].id;
        ls.set("wow.flavor", wow.current);
      }
    } catch (e) {
      wow.flavors = [];
      toast(String(e), true);
    }
    renderHead();
    renderTabs();
    const f = curFlavor();
    if (wow.tab === "installed") {
      if (wow.autoUpdate && f && !wow.autoChecked.has(f.id)) {
        wow.autoChecked.add(f.id);
        loadInstalled(true, true);
      } else {
        loadInstalled(false);
      }
    } else if (!wow.results.length) {
      runSearch(false);
    }
  };
})();
