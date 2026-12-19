/* Pour Lys — a tracker for PhDs, masters, academic-ish jobs and cozy jobs in Berlin.
   No server, no accounts; data lives in this browser's localStorage.
   Backup / restore as a .json file. */
(function () {
  "use strict";
  const CFG = window.PL_CONFIG;
  const CATEGORIES = CFG.categories.map((c) => c.id);
  const PLURAL = Object.fromEntries(CFG.categories.map((c) => [c.id, c.plural || c.id])); // the filter chips speak in plural
  const FAVORITES = "Favorites";
  const ARCHIVE = "Archive"; // set aside: hidden everywhere except its own chip
  const STATUSES = ["Not yet sent", "Awaiting response", "Rejected", "No response", "Invited", "Offer"];
  const SHORT = { "Awaiting response": "Awaiting" };
  const STATUS_COLOR = {
    "Not yet sent": "#ffc340", "Awaiting response": "#f3a9c9", "Rejected": "#d93a1f",
    "No response": "#e89a6b", "Invited": "#8f84ff", "Offer": "#3fd49a",
  };
  const STATUS_COUNTS = [
    ["Not yet sent", "Not yet sent"], ["Awaiting response", "Awaiting response"],
    ["No response after 10 days", "No response"], ["Rejected", "Rejected"],
    ["Invited to next stage", "Invited"], ["Offer made", "Offer"],
  ];
  const STATUS_DATE_LABEL = { "Awaiting response": "Sent", "No response": "Sent", "Rejected": "Rejected", "Invited": "Invited", "Offer": "Offer" };
  const STATUS_ORDER = ["Offer", "Invited", "Not yet sent", "Awaiting response", "No response", "Rejected"];
  const JOB_CATEGORIES = new Set(["Culture Job", "Cozy Job"]); // interview prep only makes sense for jobs
  const SENT = new Set(["Awaiting response", "No response"]);
  const ICON_PATHS = {
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    letter: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    pencil: '<path d="M20 3.5C13 4 7.500 8.500 6.500 16.500c7.500-1 12.500-5.500 13.500-13z"/><path d="M3.500 20.500L15 9"/><path d="M9.500 13.500l3.200.600M12.500 10.500l3 .400"/>',
    close: '<path d="M4 7h16M9.500 7V4.500h5V7M6 7l1 13h10l1-13M10 11v5.500M14 11v5.500"/>',
    archive: '<rect x="3.500" y="4.500" width="17" height="4.500" rx="1"/><path d="M5 9v10.500h14V9M9.500 13h5"/>',
    unarchive: '<rect x="3.500" y="4.500" width="17" height="4.500" rx="1"/><path d="M5 9v10.500h14V9M12 17v-5M9.500 14.500L12 12l2.500 2.500"/>',
  };
  const icon = (name) => h("span", { class: "ico", html: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>` });
  const heartIcon = () => h("span", { class: "heart-ico", html: '<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20C5 15.500 3 12.500 3 9.300 3 6.600 5 4.800 7.600 4.800c1.800 0 3.400 1 4.400 2.600 1-1.600 2.600-2.600 4.400-2.600C19 4.800 21 6.600 21 9.300c0 3.200-2 6.200-9 10.700z"/></svg>' });
  const KEY = "pourlys.v1", SEEN_KEY = "pourlys.gsearchSeen";

  /* ---------- storage ---------- */
  let db = load();
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.jobs)) {
        const rename = { "Academic Jobs": "Culture Job", "Academic Job": "Culture Job", "Cozy Jobs": "Cozy Job" };
        let renamed = false;
        d.jobs.forEach((j) => { if (rename[j.category]) { j.category = rename[j.category]; renamed = true; } });
        if (renamed) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} } // keep the new names on disk
        return seed(d);
      }
    } catch (e) {}
    return seed({ seq: 1, jobs: [] });
  }
  // Starter entries from config.js. Each list version is applied once per browser:
  // new entries are added, untouched entries that were dropped from the list are removed.
  // d.offered remembers every starter URL this list has been given, so a deleted entry stays deleted.
  function seed(d) {
    const cfg = window.PL_CONFIG, version = cfg.defaultsVersion || 1;
    const urls = (cfg.defaults || []).map((x) => x.url);
    if ((d.seeded || 0) >= version) {
      // lists saved before d.offered existed: whatever is current has already been offered
      if (!d.offered) { d.offered = urls; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} }
      return d;
    }
    const offered = new Set(d.offered || []);
    const removed = new Set(cfg.removedDefaults || []);
    d.jobs = d.jobs.filter((j) => !(removed.has(j.url) && j.status === "Not yet sent" && !j.prep && !j.letter));
    const untouched = (j) => j.status === "Not yet sent" && !j.prep && !j.letter;
    const fresh = new Map((cfg.defaults || []).map((x) => [x.url, x]));
    d.jobs.forEach((j) => { const x = fresh.get(j.url); if (x && untouched(j)) { Object.assign(j, x); j.favorite = !!x.favorite; } });
    const have = new Set(d.jobs.map((j) => j.url));
    const t = new Date().toISOString();
    (cfg.defaults || []).forEach((x) => {
      if (have.has(x.url) || offered.has(x.url)) return;
      d.jobs.push({ id: d.seq++, status: "Not yet sent", prep: "", favorite: false, ...x, createdAt: t, statusChangedAt: t });
    });
    d.seeded = version;
    d.offered = [...new Set([...offered, ...urls])];
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {}
    return d;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast("Could not save: browser storage is blocked"); } }
  const now = () => new Date().toISOString();
  const byId = (id) => db.jobs.find((j) => j.id === id);

  function expireStale(days = 10) {
    const cutoff = Date.now() - days * 864e5; let changed = false;
    db.jobs.forEach((j) => {
      if (j.status === "Awaiting response") {
        const t = Date.parse(j.sentAt || j.statusChangedAt || j.createdAt);
        if (t && t < cutoff) { j.status = "No response"; j.statusChangedAt = now(); changed = true; }
      }
    });
    if (changed) save();
  }
  function setStatus(job, status) {
    job.status = status; job.statusChangedAt = now();
    if (SENT.has(status) && !job.sentAt) job.sentAt = now();
    save();
  }

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "title") el.setAttribute("data-title", v); // no browser tooltip; the text is only a hook and an accessible name
      else el.setAttribute(k, v === true ? "" : v);
    }
    kids.flat().forEach((c) => c != null && el.append(c.nodeType ? c : document.createTextNode(c)));
    if (el.dataset.title && !el.hasAttribute("aria-label") && !el.textContent.trim()) el.setAttribute("aria-label", el.dataset.title);
    return el;
  }
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function shortDate(iso) { const d = iso && new Date(iso); return d && !isNaN(d) ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : ""; }
  function parseDeadline(text) {
    text = (text || "").trim(); let m;
    if ((m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return new Date(+m[1], +m[2] - 1, +m[3]);
    if ((m = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/))) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
    return null;
  }
  function deadlineInfo(job) {
    const raw = (job.deadline || "").trim(); if (!raw) return null;
    const d = parseDeadline(raw);
    if (!d) return { text: raw, past: false };
    const t = new Date(); t.setHours(0, 0, 0, 0);
    return { text: `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`, past: d < t, days: Math.round((d - t) / 864e5) };
  }
  function toISODate(text) { const d = parseDeadline(text); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : ""; }
  function scoreTier(s) { return s == null ? "" : s > 85 ? "top" : s >= 70 ? "good" : s >= 60 ? "mid" : s >= 50 ? "low" : "bad"; }
  function prettyLink(url) { try { const u = new URL(url); return u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? "/…" : ""); } catch (e) { return url; } }
  function validUrl(u) { try { const x = new URL(u); return /^https?:$/.test(x.protocol); } catch (e) { return false; } }
  function toast(msg) {
    const t = h("div", { class: "toast" }, msg);
    Object.assign(t.style, { position: "fixed", left: "50%", bottom: "26px", transform: "translateX(-50%)", zIndex: 200, background: "#e6d7a8", color: "#14181f", padding: "9px 18px", fontWeight: 700, fontSize: "12px", boxShadow: "-10px 0 18px -6px #ff5a36, 0 0 30px rgba(255,90,54,.5)" });
    document.body.append(t); setTimeout(() => t.remove(), 2200);
  }
  async function copy(text, btn, label) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const t = h("textarea"); t.value = text; document.body.append(t); t.select();
      try { ok = document.execCommand("copy"); } catch (e2) {} t.remove();
    }
    if (btn) { const old = label || btn.textContent; btn.textContent = ok ? "COPIED ✓" : "COPY FAILED"; setTimeout(() => (btn.textContent = old), 1800); }
    return ok;
  }
  function inline(text) {
    let s = esc(text);
    s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:!?]|$)/g, "$1<i>$2</i>");
    return s.replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1 ↗</a>');
  }

  /* ---------- popover ---------- */
  let openPop = null;
  function popover(anchor, items, current, onPick) {
    closePop();
    const pop = h("div", { class: "pop" }, items.map((it) => h("button", { class: it === current ? "cur" : "", onclick: () => { closePop(); onPick(it); } }, it)));
    document.body.append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.min(window.scrollX + r.left, window.scrollX + innerWidth - 210) + "px";
    pop.style.top = window.scrollY + r.bottom + 6 + "px";
    openPop = pop;
  }
  function closePop() { if (openPop) { openPop.remove(); openPop = null; } }
  document.addEventListener("click", (e) => { if (openPop && !openPop.contains(e.target) && !e.target.closest("[data-pop]")) closePop(); });

  /* ---------- modal ---------- */
  const modalEl = $("#modal");
  function modal(title, build, wide, glow) {
    modalEl.className = wide ? "wide" : "";
    if (glow) modalEl.style.setProperty("--dlg", glow); else modalEl.style.removeProperty("--dlg");
    modalEl.innerHTML = "";
    const body = h("div", { class: "dlg-body" });
    modalEl.append(h("div", { class: "dlg-head" }, h("h2", {}, title), h("button", { class: "x", "aria-label": "Close", onclick: closeModal }, "✕")), body);
    build(body);
    if (!modalEl.open) modalEl.showModal();
  }
  function closeModal() { if (modalEl.open) modalEl.close(); }
  modalEl.addEventListener("click", (e) => { if (e.target === modalEl) closeModal(); });

  /* ---------- UI state ---------- */
  const ui = { tab: "list", section: "All", q: "", sort: null, statsSection: "All" };
  const view = $("#view");

  document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  // The FINDS / PROGRESS switch lives inside the panel, in place of its title. It is built once and
  // moved into each new panel, so the light that runs over a pressed button is not wiped by the re-render.
  let switchEl = null;
  const titleSwitch = () => {
    if (!switchEl) switchEl = h("div", { class: "swatches", role: "tablist" },
      [["list", "FINDS"], ["stats", "PROGRESS"]].map(([tab, label]) =>
        h("button", { class: "tab", role: "tab", "data-tab": tab, onclick: () => { if (ui.tab !== tab) setTab(tab); } }, label)));
    switchEl.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === ui.tab)));
    return switchEl;
  };
  function setTab(tab) {
    ui.tab = tab;
    document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    render();
  }
  function render() { expireStale(); closePop(); ui.tab === "list" ? renderList() : renderStats(); }

  /* ---------- LIST ---------- */
  function filtered() {
    let jobs = db.jobs.slice();
    jobs = jobs.filter((j) => !!j.archived === (ui.section === ARCHIVE));
    if (ui.section === FAVORITES) jobs = jobs.filter((j) => j.favorite);
    else if (ui.section !== "All" && ui.section !== ARCHIVE) jobs = jobs.filter((j) => j.category === ui.section);
    const q = ui.q.trim().toLowerCase();
    if (q) jobs = jobs.filter((j) => [j.title, j.org, j.location, j.funding, j.notes].join(" ").toLowerCase().includes(q));
    const created = (j) => Date.parse(j.createdAt) || 0;
    if (ui.sort === "score") jobs.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    else if (ui.sort === "added") jobs.sort((a, b) => created(b) - created(a));
    else if (ui.sort === "sent") jobs.sort((a, b) => (Date.parse(b.sentAt) || 0) - (Date.parse(a.sentAt) || 0));
    else jobs.sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || created(b) - created(a));
    return jobs;
  }

  let cardsEl;
  function renderList() {
    view.innerHTML = "";
    const chips = h("div", { class: "chips" });
    const chipEls = [];
    const paintChips = () => chipEls.forEach(([name, el]) => el.setAttribute("aria-pressed", String(ui.section === name)));
    ["All", ...CATEGORIES, FAVORITES, ARCHIVE].forEach((name) => {
      const el = h("button", { class: "chip", "aria-pressed": "false", onclick: () => { ui.section = name; paintChips(); renderCards(); } }, name === FAVORITES ? [heartIcon(), " Favorites"] : name === ARCHIVE ? [icon("archive"), " Archive"] : (PLURAL[name] || name));
      chipEls.push([name, el]); chips.append(el);
    });
    paintChips();
    cardsEl = h("div", { class: "cards" });
    view.append(h("section", { class: "panel" },
      h("div", { class: "panel-head" },
        titleSwitch(),
        h("div", { class: "actions" },
          h("button", { class: "icon-btn", title: "Find new listings on Google", "aria-label": "Find new listings", onclick: searchDialog, html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-3.6 3.8-3.6 14.2 0 18M12 3c3.6 3.8 3.6 14.2 0 18"/></svg>' }),
          h("button", { class: "icon-btn", title: "Add", "aria-label": "Add", onclick: () => addDialog(), html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>' }),
          h("button", { class: "icon-btn music-btn", title: "Our playlist", "aria-label": "Music", onclick: () => window.open(PLAYLIST_URL, "_blank", "noopener"), html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.250 13.500V12a6.750 6.750 0 0 1 13.500 0v1.500"/><rect x="3.500" y="13.500" width="3.500" height="6.500" rx="1.750"/><rect x="17" y="13.500" width="3.500" height="6.500" rx="1.750"/></svg>' }),
          h("button", { class: "icon-btn film-btn", title: "Films", "aria-label": "Films", onclick: () => window.open("https://good-night.web.app/", "_blank", "noopener"), html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/></svg>' }),
          h("button", { class: "icon-btn notes-btn", title: "Notes", "aria-label": "Notes", onclick: () => window.open("https://nouts.web.app/", "_blank", "noopener"), html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h11a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6zM6 3.5v17M9.5 8h6M9.5 11.5h6"/></svg>' }),
          h("button", { class: "icon-btn", title: "Save a copy of the list / restore from a copy", "aria-label": "Save or restore a copy", "data-pop": "1", onclick: (e) => popover(e.currentTarget, ["Download backup", "Restore from backup"], null, (v) => v === "Download backup" ? exportData() : importData()), html: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11.500L20 7.500V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/><path d="M8 4v4.500h7V4M7.500 20v-6.500h9V20"/></svg>' }))),
      h("div", { class: "divider" }),
      h("div", { class: "filter-row" }, chips,
        h("input", { class: "search-in", type: "search", placeholder: "Search your list…", value: ui.q, oninput: (e) => { ui.q = e.target.value; renderCards(); } })),
      h("div", { class: "divider" }),
      cardsEl));
    renderCards();
  }

  function toggleSort(k) { ui.sort = ui.sort === k ? null : k; renderCards(); }

  function renderCards() {
    cardsEl.innerHTML = "";
    const jobs = filtered();
    if (!jobs.length) {
      cardsEl.append(h("div", { class: "empty-note" }, ui.section === ARCHIVE && !ui.q ? "The archive is empty." : db.jobs.length ? "Nothing matches." : "Nothing on the desk yet.",
        h("small", {}, ...(db.jobs.length ? ["Try another section or clear the search."] : [ "Press ", h("span", { class: "inl-ico", html: '<svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-3.6 3.8-3.6 14.2 0 18M12 3c3.6 3.8 3.6 14.2 0 18"/></svg>' }), " to find listings in Berlin, ", h("span", { class: "inl-ico", html: '<svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>' }), " to add what you found." ]))));
      return;
    }
    jobs.forEach((job, i) => cardsEl.append(card(job, i + 1)));
  }

  function card(job, n) {
    const meta = [];
    const row = (label, html) => meta.push(h("div", { html: `<b>${label}:</b> ${html}` }));
    row("Where", esc(job.org || "—"));
    if (job.funding) row("Funding / pay", esc(job.funding));
    row("Location", esc(job.location || "Berlin"));
    if (job.url) row("Link", `<a href="${esc(job.url)}" target="_blank" rel="noopener noreferrer">${esc(prettyLink(job.url))} ↗</a>`);
    const dl = deadlineInfo(job);
    if (dl) row("Deadline", `<span class="${dl.past ? "past" : dl.days != null && dl.days <= 14 ? "soon" : dl.days != null && dl.days <= 30 ? "near" : ""}">${esc(dl.text)}</span>`);

    const dates = h("div", { class: "dates" });
    if (job.createdAt) dates.append(h("button", { class: "date-btn" + (ui.sort === "added" ? " on" : ""), title: "Sort by date added", onclick: () => toggleSort("added") }, "Added " + shortDate(job.createdAt)));
    if (job.sentAt) dates.append(h("button", { class: "date-btn" + (ui.sort === "sent" ? " on" : ""), title: "Sort by date sent", onclick: () => toggleSort("sent") }, "Sent " + shortDate(job.sentAt)));
    const lab = STATUS_DATE_LABEL[job.status];
    if (lab && lab !== "Sent" && job.statusChangedAt) dates.append(h("span", { class: "date-txt" }, `${lab} ${shortDate(job.statusChangedAt)}`));

    const el = h("article", { class: "card", id: "job-" + job.id, style: `--bar:${STATUS_COLOR[job.status] || STATUS_COLOR["Not yet sent"]}` },
      h("div", { class: "card-head" }, h("span", { class: "card-num" }, String(n).padStart(2, "0")), h("h3", { class: "card-title" }, job.title)),
      h("div", { class: "meta" }, meta), dates,
      h("div", { class: "tools" },
        h("button", { class: "tool fav" + (job.favorite ? " on" : ""), title: job.favorite ? "Remove from favorites" : "Add to favorites", onclick: () => { job.favorite = !job.favorite; save(); renderCards(); } }, heartIcon()),
        (JOB_CATEGORIES.has(job.category) || job.prep) ? h("button", { class: "tool" + (job.prep ? " done" : ""), title: "Interview prep", "aria-label": "Interview prep", onclick: () => prepDialog(job.id) }, icon("mic")) : null,
        h("button", { class: "tool" + (job.letter ? " done" : ""), title: "Cover / motivation letter", "aria-label": "Letter", onclick: () => letterDialog(job.id) }, icon("letter")),
        h("span", { class: "sp" }),
        h("button", { class: "tool status", "data-pop": "1", title: "Change status", onclick: (e) => popover(e.currentTarget, STATUSES, job.status, (s) => { setStatus(job, s); renderCards(); }) }, SHORT[job.status] || job.status),
        h("button", { class: "tool", "data-pop": "1", title: "Change category", onclick: (e) => popover(e.currentTarget, CATEGORIES, job.category, (c) => { job.category = c; save(); renderCards(); }) }, job.category),
        h("button", { class: "tool", title: "Edit", "aria-label": "Edit", onclick: () => addDialog(job.id) }, icon("pencil")),
        h("button", { class: "tool", title: job.archived ? "Return from archive" : "Move to archive", "aria-label": job.archived ? "Return from archive" : "Move to archive", onclick: () => { job.archived = !job.archived; save(); renderCards(); toast(job.archived ? "Moved to Archive" : "Back on the list"); } }, icon(job.archived ? "unarchive" : "archive")),
        h("button", { class: "tool del", title: "Delete", onclick: () => { if (confirm(`Remove “${job.title}”?`)) { db.jobs = db.jobs.filter((j) => j.id !== job.id); save(); renderCards(); } }, "aria-label": "Remove" }, icon("close"))));
    return el;
  }

  /* ---------- music: our Spotify playlist (private, so it opens in Spotify instead of an embedded player) ---------- */
  const PLAYLIST_URL = "https://open.spotify.com/playlist/1lVq4bdrm1FERFqT3tJnCm";

  /* ---------- add / edit ---------- */
  const PREP_TEMPLATE = `🎯 The point:
- <one sentence: what this is and why it suits me>

📮 Address and contact:
- <address in Berlin> — https://www.google.com/maps/search/?api=1&query=<address+with+plus+signs>
- Contact: <name, e-mail or phone from the listing>

🏛️ About the organization:
- <what they do, size, what they are known for; no name at the start: it is already on the card>

📚 Programme / role:
- <key tasks or structure of the programme>
- <what they require: portfolio, language, degree, project>

🕰️ Terms and deadlines:
- <application deadline, selection stages, duration, format>

💸 Funding / pay:
- <scholarship, salary, hourly rate; if unknown, write "no data">
- <how to ask about it politely>

🧑🏻‍🎨 Why me:
- > <strength>: <short argument, based on my experience>
- > <strength>: <short argument>
- > <strength>: <short argument>

🤔 Likely questions:
- > <question topic>: <short answer, based on my experience>
- > <question topic>: <short answer>
- > <question topic>: <short answer>

🙈 Weak spots:
- > <weak spot>: <how to answer honestly and confidently>
- > <weak spot>: <how to answer honestly and confidently>

🙋🏻 My questions:
- > <topic>: <question for the organization>
- > <topic>: <question for the organization>

🩼 Crutch phrases:
- > Repeat: <line>
- > Didn't understand: <line>
- > Slower: <line>
- > Think: <line>
- > In writing: <line>

📝 Notes:
- <what is important not to forget>`;

  function promptRules() {
    return "Rules:\n" +
      "- Everything happens in Berlin. Keep the section lines with the emoji and the colon; write items with \"- \".\n" +
      "- Options to choose from (if the other person may answer in different ways) go as \"- > Label: phrase\", at least two in a row. Ordinary steps and facts are just \"- \".\n" +
      "- Write explanations in English, and the lines I will say aloud in the language of the programme or job (German or English, as in the listing), politely. The button label before the colon is in English; the phrase in the button is complete, 2–4 connected sentences.\n" +
      "- You may use **bold** and *italic*. No other markup.\n" +
      "- Do not add items about news or reviews of the organization.\n" +
      "- Do not invent anything. If there is no data, write \"no data\" or \"to check\". If you can open the link, take the facts from it.\n" +
      "- If the site is protected from bots and you cannot open the page, do not guess and do not fill in the template from the title. Instead of the template, briefly ask me to paste the page content here by hand, and wait for it.\n";
  }
  function prepPrompt(job) {
    const facts = [["Title", job.title], ["Organization", job.org], ["Place", job.location], ["Funding", job.funding], ["Category", job.category], ["Link", job.url], ["Notes", job.notes]]
      .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
    return "Help me prepare for the application, the call and the interview for the option below. Fill in the template for THIS option and return it in exactly the same format, as one block, with no introduction and no commentary.\n\n" +
      promptRules() + `\nOption:\n${facts}\n\nTemplate:\n${PREP_TEMPLATE}`;
  }
  function addPrompt(source) {
    const cats = CATEGORIES.map((c) => `"${c}"`).join(", ");
    return "Help me add a new entry to my tracker (PhDs, masters, jobs and scholarships in Berlin in art, film, writing and photography) and prepare for the application. The link or text is at the end of the message. " +
      "Reply with one block: first the fields, then a line of three equals signs (===), then the filled-in prep template.\n\n" +
      "Fields (each on one line, as in the sample):\n" +
      "Title: <as in the listing>\nOrganization: <university, studio, café, foundation>\nLink: <link>\nPlace: <district or address in Berlin, or Remote>\n" +
      `Category: <one of: ${cats}; choose what it is: PhD; practice-oriented master; a job you can apply for with an unfinished PhD; a simple, pleasant job; an artist/writer residency>\n` +
      "Funding: <scholarship, salary or rate; if none, leave empty>\nDeadline: <application deadline as DD.MM.YYYY; if none, leave empty>\nScore: <number 0–100, how well this fits me; if you don't know, leave empty>\n\n" +
      promptRules() + "\nSample answer:\n<fields>\n===\n" + PREP_TEMPLATE + "\n\nLink or text:\n" + (source || "");
  }
  function pickChoice(value, options) {
    const v = (value || "").toLowerCase().replace(/[«»"']/g, "").trim();
    return options.find((o) => o.toLowerCase() === v) || options.find((o) => v && (v.includes(o.toLowerCase()) || o.toLowerCase().includes(v))) || null;
  }
  function parseAnswer(text) {
    const parts = text.split(/^\s*={3,}\s*$/m);
    const fields = {}, head = parts.length > 1 ? parts[0] : "";
    head.split("\n").forEach((line) => { const m = line.match(/^\s*([^:]{2,24}):\s*(.*)$/); if (m) fields[m[1].trim().toLowerCase()] = m[2].trim(); });
    const prep = (parts.length > 1 ? parts.slice(1).join("\n===\n") : text).trim();
    const f = (...k) => k.map((x) => fields[x]).find(Boolean) || "";
    const score = parseInt(f("score"), 10);
    return {
      title: f("title"), org: f("organization", "org"), url: f("link", "url"),
      location: f("place", "location"), funding: f("funding", "salary"),
      category: pickChoice(f("category"), CATEGORIES), deadline: toISODate(f("deadline")),
      score: isNaN(score) ? null : Math.max(0, Math.min(100, score)), prep: /(^|\n)\s*-\s/.test(prep) ? prep : "",
    };
  }

  function addDialog(editId) {
    const editing = editId ? byId(editId) : null;
    const draft = editing ? { ...editing } : { title: "", org: "", url: "", location: "Berlin", funding: "", category: ui.section !== "All" && CATEGORIES.includes(ui.section) ? ui.section : CATEGORIES[0], deadline: "", score: null, status: "Not yet sent", prep: "", notes: "" };
    modal(editing ? "Edit" : "Add", (body) => {
      // Adding has two ways in: CONJURE (a chatbot fills it in) and QUILL (write it by hand).
      const pane = editing ? body : h("div");
      let tabs = null;
      if (!editing) {
        tabs = h("div", { class: "swatches dlg-tabs", role: "tablist" },
          [["magic", "CONJURE"], ["hand", "QUILL"]].map(([k, label]) => h("button", { class: "tab", role: "tab", "data-mode": k, onclick: () => (k === "magic" ? showMagic() : showForm()) }, label)));
        body.append(tabs, pane);
      }
      const mark = (mode) => tabs && tabs.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === mode)));
      const showMagic = () => {
        mark("magic");
        pane.innerHTML = "";
        const src = h("textarea", { class: "in", placeholder: "Paste the link or the full text of the listing…" });
        const ans = h("textarea", { class: "in", placeholder: "Paste the chatbot's answer here…" });
        const msg = h("div", { class: "msg" });
        const copyBtn = h("button", { class: "btn primary", onclick: () => copy(addPrompt(src.value.trim()), copyBtn, "COPY INSTRUCTIONS") }, "COPY INSTRUCTIONS");
        pane.append(
          h("p", { class: "hint" }, "1 · Paste the listing. 2 · Copy the instructions into any chatbot. 3 · Paste its answer back — the fields and the prep notes fill themselves."),
          h("label", { class: "f" }, "Link or text"), src,
          h("div", { class: "btn-row" }, copyBtn),
          h("label", { class: "f" }, "Chatbot answer"), ans,
          h("div", { class: "btn-row" },
            h("button", { class: "btn primary", onclick: () => {
              if (!ans.value.trim()) { msg.textContent = "Paste the answer first."; return; }
              const p = parseAnswer(ans.value);
              Object.entries(p).forEach(([k, v]) => { if (v != null && v !== "") draft[k] = v; });
              if (!draft.url && validUrl(src.value.trim())) draft.url = src.value.trim();
              showForm();
            } }, "APPLY")), msg);
      };
      const showForm = () => {
        mark("hand");
        pane.innerHTML = "";
        const f = {};
        const field = (key, label, el) => { f[key] = el; return h("div", {}, h("label", { class: "f" }, label), el); };
        const txt = (key, ph) => h("input", { class: "in", value: draft[key] ?? "", placeholder: ph || "" });
        const sel = (items, cur) => { const s = h("select", { class: "in" }, items.map((x) => h("option", { value: x, selected: x === cur }, x))); return s; };
        const msg = h("div", { class: "msg" });
        pane.append(
          field("title", "Title", txt("title", "e.g. Doctoral position, Film Studies")),
          field("org", "Where (university, studio, café…)", txt("org")),
          h("div", { class: "grid2" }, field("category", "Category", sel(CATEGORIES, draft.category)), field("status", "Status", sel(STATUSES, draft.status))),
          field("url", "Link", txt("url", "https://…")),
          h("div", { class: "grid2" }, field("location", "Location", txt("location")), field("funding", "Funding / pay", txt("funding", "e.g. 1,400 €/month"))),
          field("deadline", "Deadline", h("input", { class: "in", type: "date", value: draft.deadline || "" })),
          field("notes", "Notes", h("textarea", { class: "in", style: "min-height:80px" }, draft.notes || "")),
          h("div", { class: "btn-row" },
            h("button", { class: "btn primary", onclick: () => {
              const v = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value.trim()]));
              if (!v.title) { msg.textContent = "A title is needed."; return; }
              if (v.url && !validUrl(v.url)) { msg.textContent = "The link should start with https://"; return; }
              if (v.url && db.jobs.some((j) => j.url === v.url && j.id !== editId)) { msg.textContent = "This link is already on the list."; return; }
              const rec = editing || { id: db.seq++, createdAt: now(), favorite: false, letter: "" };
              Object.assign(rec, { title: v.title, org: v.org, category: v.category, url: v.url, location: v.location, funding: v.funding, deadline: v.deadline, notes: v.notes, prep: draft.prep || rec.prep || "" });
              if (!editing) { db.jobs.push(rec); rec.status = "Not yet sent"; }
              if (rec.status !== v.status) setStatus(rec, v.status);
              save(); closeModal(); renderCards();
              toast(editing ? "Saved" : "Added");
            } }, "SAVE")), msg);
      };
      editing ? showForm() : showMagic();
    });
  }

  /* ---------- prep notes ---------- */
  function renderPrep(text) {
    const root = h("div", { class: "prep" });
    let ul = null, opts = null, phraseBox = null;
    const flush = () => { ul = null; opts = null; phraseBox = null; };
    text.split("\n").forEach((raw) => {
      const line = raw.trimEnd(); if (!line.trim()) { flush(); return; }
      let m;
      if ((m = line.match(/^\s*-\s*>\s*([^:]+):\s*(.+)$/))) {
        if (!opts) { opts = h("div", { class: "opts" }); phraseBox = h("div"); root.append(opts, phraseBox); ul = null; }
        const box = phraseBox, row = opts, label = m[1].trim(), phrase = m[2].trim();
        const btn = h("button", { class: "opt", onclick: () => {
          const same = btn.classList.contains("on");
          row.querySelectorAll(".opt").forEach((o) => o.classList.remove("on")); box.innerHTML = "";
          if (!same) { btn.classList.add("on"); box.append(h("div", { class: "phrase", html: inline(phrase) })); }
        } }, label);
        opts.append(btn);
      } else if ((m = line.match(/^\s*-\s+(.*)$/))) {
        if (!ul) { ul = h("ul"); root.append(ul); } opts = null; ul.append(h("li", { html: inline(m[1]) }));
      } else if (/:\s*$/.test(line) || /^\p{Extended_Pictographic}/u.test(line)) {
        flush(); root.append(h("h4", {}, line.replace(/:\s*$/, "")));
      } else { flush(); root.append(h("p", { html: inline(line) })); }
    });
    return root;
  }

  function prepDialog(id) {
    const job = byId(id);
    modal("Prep · " + job.title, (body) => {
      let mode = job.prep ? "view" : "edit";
      const draw = () => {
        body.innerHTML = "";
        if (mode === "view") {
          body.append(renderPrep(job.prep), h("div", { class: "btn-row" },
            h("button", { class: "btn", onclick: () => { mode = "edit"; draw(); } }, "EDIT"),
            h("button", { class: "btn ghost", onclick: () => { mode = "magic"; draw(); } }, "✦ REGENERATE WITH A CHATBOT")));
        } else if (mode === "edit") {
          const ta = h("textarea", { class: "in big" }); ta.value = job.prep || PREP_TEMPLATE;
          body.append(ta, h("div", { class: "btn-row" },
            h("button", { class: "btn primary", onclick: () => { job.prep = ta.value.trim() === PREP_TEMPLATE.trim() ? "" : ta.value.trim(); save(); renderCards(); mode = job.prep ? "view" : "edit"; if (job.prep) draw(); else toast("Saved"); } }, "SAVE"),
            h("button", { class: "btn ghost", onclick: () => { mode = "magic"; draw(); } }, "✦ FILL WITH A CHATBOT"),
            job.prep ? h("button", { class: "btn ghost", onclick: () => { mode = "view"; draw(); } }, "CANCEL") : null));
        } else {
          const ans = h("textarea", { class: "in big", placeholder: "Paste the chatbot's answer here…" });
          const cb = h("button", { class: "btn primary", onclick: () => copy(prepPrompt(job), cb, "COPY INSTRUCTIONS") }, "COPY INSTRUCTIONS");
          body.append(h("p", { class: "hint" }, "Copy the instructions into any chatbot, then paste the filled template back."), h("div", { class: "btn-row" }, cb), h("label", { class: "f" }, "Answer"), ans,
            h("div", { class: "btn-row" },
              h("button", { class: "btn primary", onclick: () => { if (!ans.value.trim()) return; job.prep = ans.value.split(/^\s*={3,}\s*$/m).pop().trim(); save(); renderCards(); mode = "view"; draw(); } }, "SAVE"),
              h("button", { class: "btn ghost", onclick: () => { mode = job.prep ? "view" : "edit"; draw(); } }, "CANCEL")));
        }
      };
      draw();
    }, true);
  }

  function letterDialog(id) {
    const job = byId(id);
    modal("Letter · " + job.title, (body) => {
      const ta = h("textarea", { class: "in big", placeholder: "Paste or write the cover / motivation letter here…" }); ta.value = job.letter || "";
      body.append(ta, h("div", { class: "btn-row" },
        h("button", { class: "btn primary", onclick: () => { job.letter = ta.value.trim(); save(); renderCards(); closeModal(); toast("Saved"); } }, "SAVE"),
        h("button", { class: "btn ghost", onclick: () => {
          const w = window.open("", "_blank"); if (!w) return;
          w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(job.title)}</title><body style="font:15px/1.6 Georgia,serif;max-width:680px;margin:50px auto;white-space:pre-wrap">${esc(ta.value)}</body>`);
          w.document.close(); w.focus(); w.print();
        } }, "PRINT / PDF")));
    }, true);
  }

  /* ---------- backup ---------- */
  function exportData() {
    const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: "application/json" })), download: `pour-lys-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
  }
  function importData() {
    const inp = h("input", { type: "file", accept: "application/json,.json", onchange: async () => {
      try {
        const d = JSON.parse(await inp.files[0].text());
        if (!d || !Array.isArray(d.jobs)) throw 0;
        if (!confirm(`Replace the current list with ${d.jobs.length} saved item(s)?`)) return;
        db = seed({ seq: d.seq || d.jobs.reduce((m, j) => Math.max(m, j.id), 0) + 1, jobs: d.jobs, seeded: d.seeded, offered: d.offered }); save(); render(); toast("Restored");
      } catch (e) { toast("That file is not a Pour Lys backup"); }
    } });
    inp.click();
  }

  /* ---------- STATS ---------- */
  // archived entries that were never sent are just set aside; ones already in play still count
  function statsJobs() { return db.jobs.filter((j) => !(j.archived && j.status === "Not yet sent") && (ui.statsSection === "All" || j.category === ui.statsSection)); }
  function renderStats() {
    view.innerHTML = "";
    const jobs = statsJobs();
    const counts = STATUS_COUNTS.map(([label, status]) => [label, status, jobs.filter((j) => j.status === status).length]);
    const total = counts.reduce((s, c) => s + c[2], 0);
    let acc = 0;
    const segs = total ? counts.filter((c) => c[2]).map(([, st, n]) => { const a = (acc / total) * 100; acc += n; return `${STATUS_COLOR[st]} ${a}% ${(acc / total) * 100}%`; }).join(", ") : "rgba(230,215,168,.18) 0 100%";
    const chips = h("div", { class: "chips" }, ["All", ...CATEGORIES].map((s) => h("button", { class: "chip", "aria-pressed": String(ui.statsSection === s), onclick: () => { ui.statsSection = s; renderStats(); } }, PLURAL[s] || s)));
    const legend = h("div", { class: "legend" }, counts.map(([label, status, n]) =>
      h("button", { style: `--c:${STATUS_COLOR[status]}`, onclick: () => statusDialog(label, status) }, h("span", {}, label), h("span", {}, String(n)))));
    view.append(h("section", { class: "panel" },
      titleSwitch(), h("div", { class: "divider" }), chips, h("div", { class: "divider" }),
      h("div", { class: "stats-grid" },
        h("div", { class: "donut", style: `background: conic-gradient(${segs})` }, h("div", { class: "donut-c" }, h("div", {}, String(total)))),
        legend)));
  }
  function statusDialog(label, status) {
    const jobs = statsJobs().filter((j) => j.status === status);
    modal(label, (body) => {
      if (!jobs.length) { body.append(h("div", { class: "empty-note" }, "Nothing here.")); return; }
      jobs.forEach((j) => body.append(h("button", { class: "job-pick", style: `--c:${STATUS_COLOR[status]}`, onclick: () => jumpTo(j.id) },
        h("div", { style: "font-weight:700" }, j.title), h("div", { style: "font-size:12px;opacity:.75" }, [j.org, j.category].filter(Boolean).join(" · ")))));
    }, false, STATUS_COLOR[status]);
  }
  function jumpTo(id) {
    closeModal(); ui.section = byId(id)?.archived ? ARCHIVE : "All"; ui.q = ""; setTab("list");
    setTimeout(() => { const el = $("#job-" + id); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2600); } }, 80);
  }

  /* ---------- web search (Google links, no scraping) ---------- */
  const PERIODS = { "Day": "qdr:d", "Week": "qdr:w", "Month": "qdr:m", "Year": "qdr:y", "Any": "" };
  const sState = { employment: CFG.employment[0].label, period: "Month", area: CFG.areas[0].label, sites: [], open: new Set([CFG.groups[0].title]) };
  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); } catch (e) { return {}; } };

  function googleUrl(query, period, clauses, exclude, budget) {
    let full = query.trim(), words = full.split(/\s+/).length;
    clauses.forEach((c) => { c = (c || "").trim(); const n = c ? c.split(/\s+/).length : 0; if (c && words + n <= budget) { full += " " + c; words += n; } });
    exclude.forEach((w) => { if (!full.toLowerCase().includes("-" + w.toLowerCase()) && words + 1 <= budget) { full += " -" + w; words += 1; } });
    const p = PERIODS[period];
    return "https://www.google.com/search?q=" + encodeURIComponent(full) + (p ? "&tbs=" + p : "");
  }

  function searchDialog() {
    modal("Search in Google", (body) => {
      const select = (label, items, cur, key) => h("div", {}, h("label", { class: "f" }, label),
        h("select", { class: "in", onchange: (e) => { sState[key] = e.target.value; drawGroups(); } }, items.map((x) => h("option", { selected: x === cur }, x))));
      const sitesSummary = () => (sState.sites.length ? sState.sites.join(", ") : "All sites");
      const sum = h("summary", {}, sitesSummary());
      const siteBox = h("div", { class: "box" }, CFG.sites.map((s) => h("label", {}, h("input", { type: "checkbox", checked: sState.sites.includes(s.label), onchange: (e) => {
        sState.sites = e.target.checked ? [...sState.sites, s.label] : sState.sites.filter((x) => x !== s.label); sum.textContent = sitesSummary(); drawGroups();
      } }), s.label, s.key ? h("small", { class: "key-note" }, " · key source") : null)));
      const groupsEl = h("div");
      body.append(h("div", { class: "sf" },
        select("Format", CFG.employment.map((e) => e.label), sState.employment, "employment"),
        select("Period", Object.keys(PERIODS), sState.period, "period"),
        select("District", CFG.areas.map((a) => a.label), sState.area, "area"),
        h("div", {}, h("label", { class: "f" }, "Site"), h("details", { class: "multi" }, sum, siteBox))),
        h("div", { class: "divider" }), groupsEl,
        h("p", { class: "hint" }, "Chips open a Google search in a new tab. Chips you opened today turn green."));

      function drawGroups() {
        groupsEl.innerHTML = "";
        const emp = CFG.employment.find((e) => e.label === sState.employment) || {};
        const area = (CFG.areas.find((a) => a.label === sState.area) || {}).clause || "";
        const picked = CFG.sites.filter((s) => sState.sites.includes(s.label)).map((s) => s.clause);
        const siteClause = picked.length === 1 ? picked[0] : picked.length ? "(" + picked.join(" OR ") + ")" : "";
        const today = new Date().toDateString(), sn = seen();
        let groups = CFG.groups;
        if (emp.onlyGroups) groups = groups.filter((g) => emp.onlyGroups.includes(g.title));
        groups.forEach((g) => {
          const chips = g.items.map((it) => {
            const clauses = it.plain ? [] : g.jobs ? [emp.clause || "", siteClause, area] : [siteClause];
            const href = it.url || googleUrl(it.query, sState.period, clauses, g.jobs && !it.plain ? CFG.exclude : [], CFG.wordBudget);
            const t = sn[href], fresh = t && new Date(t).toDateString() === today;
            return h("a", { class: "gchip" + (it.key ? " key" : "") + (fresh ? " seen" : ""), href, target: "_blank", rel: "noopener noreferrer",
              title: fresh ? "Opened today at " + new Date(t).toTimeString().slice(0, 5) : null,
              onclick: (e) => { const m = seen(); m[e.currentTarget.href] = Date.now(); try { localStorage.setItem(SEEN_KEY, JSON.stringify(m)); } catch (x) {} e.currentTarget.classList.add("seen"); } }, it.label);
          });
          const d = h("details", { class: "grp" }, h("summary", {}, h("span", { class: "emo" }, g.emoji), ` ${g.title}`), h("div", { class: "gchips" }, chips));
          if (sState.open.has(g.title)) d.open = true;
          d.addEventListener("toggle", () => (d.open ? sState.open.add(g.title) : sState.open.delete(g.title)));
          groupsEl.append(d);
        });
      }
      drawGroups();
    }, true);
  }

  /* ---------- ambient embers ---------- */
  (function sparkles() {
    const box = $("#sparkles"); if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const N = 18;
    for (let i = 0; i < N; i++) {
      const s = h("i", {}, "✦");
      s.style.left = ((i + Math.random()) / N) * 100 + "%"; // spread evenly, so the sides get stars too
      s.style.fontSize = 8 + Math.random() * 12 + "px";
      s.style.animationDuration = 34 + Math.random() * 36 + "s"; s.style.animationDelay = -Math.random() * 70 + "s";
      box.append(s);
    }

    // A comet crosses the sky once in every ten minutes, at a random moment of that window.
    const WINDOW = 10 * 60 * 1000;
    const sky = h("div", { class: "comets", "aria-hidden": "true" }); // behind the page, like the stars
    document.body.append(sky);
    // A hidden tab freezes animations but not timers, so comets used to pile up there and all fly at once on return:
    // none is made while the page is hidden, never two at a time, and leftovers are cleared when you leave.
    document.addEventListener("visibilitychange", () => { if (document.hidden) sky.replaceChildren(); });
    function comet() {
      if (document.hidden || sky.children.length) return;
      const c = h("div", { class: "comet" }, h("b"));
      const fromLeft = Math.random() < 0.5, vw = innerWidth, vh = innerHeight;
      const dist = Math.hypot(vw, vh) * (0.7 + Math.random() * 0.3);
      const angle = 18 + Math.random() * 22; // degrees below the horizontal
      c.style.setProperty("--x", (fromLeft ? -0.1 * vw : 1.1 * vw) + "px");
      c.style.setProperty("--y", Math.random() * vh * 0.45 + "px");
      c.style.setProperty("--a", (fromLeft ? angle : 180 - angle) + "deg");
      c.style.setProperty("--d", dist + "px");
      c.style.setProperty("--t", 2.2 + Math.random() * 1.4 + "s");
      c.addEventListener("animationend", () => c.remove());
      sky.append(c);
    }
    document.addEventListener("pourlys:comet", comet); // lets us summon one on demand
    (function schedule() {
      const wait = Math.random() * WINDOW;
      setTimeout(() => { comet(); setTimeout(schedule, WINDOW - wait); }, wait);
    })();
  })();

  /* a slow, ever-different wash of light across whatever you press */
  (function clickGlow() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const COLORS = ["#8f84ff", "#b7adff", "#ff9ec4", "#f6c9e2", "#efe3c2", "#9db4ff"];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = () => COLORS[Math.floor(Math.random() * COLORS.length)];
    document.addEventListener("click", (e) => {
      const b = e.target.closest("button, a.gchip, .opt");
      if (!b || b.disabled || b.classList.contains("sweeping")) return;
      const dir = Math.random() < 0.5 ? 1 : -1, dur = rnd(6, 8.5);
      const sw = document.createElement("span"); sw.className = "sweep";
      const st = sw.style;
      st.setProperty("--c1", pick()); st.setProperty("--c2", pick()); st.setProperty("--y1", rnd(25, 75) + "%"); st.setProperty("--y2", rnd(20, 80) + "%");
      st.setProperty("--from", dir > 0 ? "-45%" : "145%"); st.setProperty("--to", dir > 0 ? "145%" : "-45%");
      st.setProperty("--w", rnd(60, 90) + "%"); st.setProperty("--from2", dir > 0 ? "-85%" : "185%"); st.setProperty("--to2", dir > 0 ? "105%" : "-5%"); st.setProperty("--dur", dur + "s");
      b.style.setProperty("--halo", pick());
      if (getComputedStyle(b).position === "static") b.style.position = "relative";
      b.classList.add("sweeping"); b.append(sw);
      setTimeout(() => { sw.remove(); b.classList.remove("sweeping"); }, dur * 1000 + 250);
    }, true);
  })();

  // the veil that slides away when the page arrives (after the entrance light, if there is one)
  function lift() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.querySelector(".veil-box") || document.documentElement.classList.contains("seen")) return;
    try { sessionStorage.setItem("pourlys.seen", "1"); } catch (e) {} // this tab has had its arrival
    // the veil slides inside a box that is exactly as big as the page and clips it, so it can never make the page longer or shorter
    const veil = h("div", { class: "veil", "aria-hidden": "true" }), box = h("div", { class: "veil-box", "aria-hidden": "true" }, veil);
    veil.addEventListener("animationend", () => box.remove());
    ($(".wrap") || document.body).append(box); // inside the page layer, so the title can stay above it
  }
  if (document.documentElement.classList.contains("locked")) document.addEventListener("pourlys:unlocked", lift, { once: true });
  else lift();

  render();
})();
