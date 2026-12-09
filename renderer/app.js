// Tasky – renderer
"use strict";

/* ================= Constants ================= */
const COLORS = ["#c9d4e6", "#9fb4d4", "#a8c4b8", "#d4c3a3", "#c9a9b4", "#b3a9cf"];
const AV_COLORS = ["#c9d4e6", "#a8c4b8", "#d4c3a3", "#c9a9b4", "#b3a9cf", "#9fb4d4"];
const HIGHLIGHTS = ["rgba(255,220,110,.32)", "rgba(120,200,170,.3)", "rgba(140,175,235,.3)"];
const TEXTCOLORS = ["#7f9cc7", "#c29a5b", "#c27d93", "#6fa58f"];
const THEMES = [
  { id: "graphite", name: "Graphite", prev: "linear-gradient(135deg,#2b303b,#15171c)" },
  { id: "midnight", name: "Midnight", prev: "linear-gradient(135deg,#1c2742,#0c111d)" },
  { id: "mocha", name: "Mocha", prev: "linear-gradient(135deg,#352b25,#191513)" },
  { id: "sage", name: "Sage", prev: "linear-gradient(135deg,#24302a,#111714)" },
  { id: "frost", name: "Frost", prev: "linear-gradient(135deg,#f7f8fb,#cfd7e3)" }
];
const DATA_KEY = "tasky-data";
const UI_KEY = "tasky-ui";
const SYNC_KEY = "tasky-sync";
const desktop = window.tasky && window.tasky.isDesktop ? window.tasky : null;
const ARCHIVE_DAYS = 30;
const GREEN = "#9fe0b4";

/* ================= Helpers ================= */
const $ = id => document.getElementById(id);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const load = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fb; } catch { return fb; } };
let storeWarned = 0;
const store = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); }
  catch (e) {
    console.warn("save failed", e);
    if (Date.now() - storeWarned > 10000) { storeWarned = Date.now(); toast("Could not save – storage is full. Remove some images from your notes."); }
  }
};
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const task = (text, done = false, notes = "") => ({ id: uid(), text, done, notes });
const plain = html => (html || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
const avColor = name => AV_COLORS[[...String(name)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length];
const PIN = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>`;
const TRASH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>`;
const avatarHtml = (p, extra = "", title = "") => {
  const name = typeof p === "string" ? p : (p.name || "?");
  const pic = typeof p === "object" && /^https:\/\//.test(p.avatar || "") ? p.avatar : "";
  return `<div class="av ${extra}" title="${esc(title || name)}" style="background:${avColor(name)}">${pic
    ? `<img src="${esc(pic)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<span>${esc((name[0] || "?").toUpperCase())}</span></div>`;
};
const avatars = (people, cls = "") => `<div class="avatars ${cls}">${people.slice(0, 4).map(p => avatarHtml(p)).join("")}</div>`;
const timeAgo = ts => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  return Math.floor(s / 86400) + " d ago";
};

function toast(msg, action) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  if (action) {
    const b = document.createElement("button");
    b.className = "toast-btn"; b.textContent = action.label;
    b.onclick = () => { t.remove(); action.fn(); };
    t.appendChild(b);
  }
  document.body.appendChild(t);
  setTimeout(() => t.remove(), action ? 6000 : 3200);
}
function modal(html) {
  const o = document.createElement("div");
  o.className = "overlay";
  o.innerHTML = `<div class="modal glass">${html}</div>`;
  o.addEventListener("mousedown", e => { if (e.target === o) o.remove(); });
  document.body.appendChild(o);
  return o;
}
function confirmBox(title, text, okLabel = "Delete") {
  return new Promise(res => {
    const o = modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="modal-actions"><button class="btn" data-a="no">Cancel</button><button class="btn danger" data-a="yes">${esc(okLabel)}</button></div>`);
    o.querySelector('[data-a="no"]').onclick = () => { o.remove(); res(false); };
    o.querySelector('[data-a="yes"]').onclick = () => { o.remove(); res(true); };
    o.querySelector('[data-a="yes"]').focus();
  });
}
function promptBox(title, text, placeholder, okLabel) {
  return new Promise(res => {
    const o = modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><input class="input" placeholder="${esc(placeholder)}">
      <div class="modal-actions"><button class="btn" data-a="no">Cancel</button><button class="btn primary" data-a="yes">${esc(okLabel)}</button></div>`);
    const inp = o.querySelector("input");
    const done = v => { o.remove(); res(v); };
    o.querySelector('[data-a="no"]').onclick = () => done(null);
    o.querySelector('[data-a="yes"]').onclick = () => done(inp.value.trim() || null);
    inp.onkeydown = e => { if (e.key === "Enter") done(inp.value.trim() || null); };
    inp.focus();
  });
}

/* ================= State ================= */
let data = load(DATA_KEY, null) || {
  cats: [
    { id: uid(), name: "Work", color: "#9fb4d4", showDone: false, selected: null, todos: [
      task("Finish presentation", false, "<h2>Slides</h2><ul><li>Intro</li><li>Numbers Q4</li></ul>"),
      task("Answer emails"), task("Prepare team meeting", true) ] },
    { id: uid(), name: "Groceries", color: "#a8c4b8", showDone: false, selected: null, todos: [task("Milk"), task("Bread")] }
  ],
  goals: {}
};
data.goals = data.goals || {};
data.archive = (data.archive || []).filter(a => Date.now() - a.deletedAt < ARCHIVE_DAYS * 864e5);   // purge after 30 days
let appInfo = { version: "1.0.0", oauthRedirect: "" };
let ui = load(UI_KEY, null) || {};
ui = { theme: "graphite", name: "", teamUI: {}, carryDismissed: {}, ...ui, view: "today", activeId: null };
let teams = [];                 // team categories, loaded from Supabase
let archivedTeams = [];         // team categories you own that are in the archive
const saveData = () => store(DATA_KEY, data);
const saveUI = () => store(UI_KEY, { theme: ui.theme, name: ui.name, teamUI: ui.teamUI, carryDismissed: ui.carryDismissed, sideW: ui.sideW, leftW: ui.leftW, teamOrder: ui.teamOrder, lastGoalCat: ui.lastGoalCat });

const allCats = () => [...data.cats, ...teams];
const activeCat = () => allCats().find(c => c.id === ui.activeId);
const uiOf = c => c.team ? (ui.teamUI[c.id] ||= { showDone: false, selected: null }) : c;
// your nickname is what everyone sees – never your email
const myName = () => ui.name.trim() || Sync.user()?.user_metadata?.full_name || "Member";
const myAvatar = () => Sync.user()?.user_metadata?.avatar_url || Sync.user()?.user_metadata?.picture || "";
let profiles = {};          // user id -> { nickname, avatar }
const personOf = (id, fallback = "Member") => ({
  id, name: profiles[id]?.nickname || fallback, avatar: profiles[id]?.avatar || ""
});
const daysLeft = deletedAt => Math.max(0, Math.ceil(ARCHIVE_DAYS - (Date.now() - deletedAt) / 864e5));
const isOwner = c => c.team && c.ownerId === Sync.user()?.id;
const ROLE_LABEL = { leader: "Leader", contributor: "Contributor", viewer: "View only" };
const normRole = r => r === "owner" ? "leader" : r === "member" ? "contributor" : (r || "contributor");
const myRole = c => !c.team ? "leader"
  : (c.members.find(m => m.id === Sync.user()?.id)?.role || (isOwner(c) ? "leader" : "viewer"));
const canEdit = c => myRole(c) !== "viewer";
const CROWN = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:-2px"><path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z"/></svg>`;

function applyTheme() { document.documentElement.dataset.theme = ui.theme; if (desktop && desktop.setTheme) desktop.setTheme(ui.theme); }

/* ================= Data operations (local or team) ================= */
const pending = {};      // debounced team updates, keyed by "task:id" / "cat:id"
function queue(key, fn, patch, delay = 600) {
  const p = pending[key] ||= { patch: {}, timer: null };
  Object.assign(p.patch, patch);
  clearTimeout(p.timer);
  p.timer = setTimeout(async () => {
    const send = p.patch; delete pending[key];
    try { await fn(send); } catch (e) { toast("Sync failed: " + e.message); refreshTeams(); }
  }, delay);
}

// ----- subtask helpers -----
const childrenOf = (c, id) => c.todos.filter(x => x.parentId === id);
function descendantsOf(c, id) {
  const out = [];
  const walk = pid => childrenOf(c, pid).forEach(ch => { out.push(ch); walk(ch.id); });
  walk(id); return out;
}
const depthOf = (c, t) => { let d = 0, p = t; while (p && p.parentId && d < 10) { p = c.todos.find(x => x.id === p.parentId); d++; } return d; };
function insertIndexFor(c, parentId) {          // a new subtask goes after the parent's last descendant
  const ids = [parentId, ...descendantsOf(c, parentId).map(x => x.id)];
  return Math.max(...ids.map(id => c.todos.findIndex(x => x.id === id))) + 1;
}

// broadcast my edits to teammates right away (merged, max ~5 per second per task)
const bcast = {};
function broadcastEdit(c, t, patch) {
  const b = bcast[t.id] ||= { patch: {}, timer: null };
  Object.assign(b.patch, patch);
  if (b.timer) return;
  b.timer = setTimeout(() => {
    Sync.broadcastTask({ cat: c.id, id: t.id, patch: b.patch, by: Sync.user()?.id });
    delete bcast[t.id];
  }, 200);
}
const lastLocalEdit = {};      // task id -> time I last changed it (don't overwrite my own fresh typing)

const ops = {
  async addTask(c, text, parentId = null) {
    if (!c.team) {
      const t = task(text); t.parentId = parentId;
      if (parentId) c.todos.splice(insertIndexFor(c, parentId), 0, t); else c.todos.unshift(t);
      saveData(); return t;
    }
    let pos;
    if (parentId) {
      const sibs = childrenOf(c, parentId);
      const parent = c.todos.find(x => x.id === parentId);
      pos = sibs.length ? Math.max(...sibs.map(x => x.position ?? 0)) + 1 : (parent?.position ?? 0) + 0.5;
    } else pos = c.todos.length ? Math.min(...c.todos.map(x => x.position ?? 0)) - 1 : 0;   // new tasks go on top
    const row = await Sync.addTask(c.id, text, pos, parentId);
    const t = { id: row.id, text: row.text, done: row.done, notes: row.notes || "", position: row.position, parentId: row.parent_id || null };
    if (!c.todos.some(x => x.id === t.id)) {
      if (parentId) c.todos.splice(insertIndexFor(c, parentId), 0, t); else c.todos.unshift(t);
    }
    return t;
  },
  patchTask(c, t, patch, debounce = false) {
    Object.assign(t, patch);
    lastLocalEdit[t.id] = Date.now();
    if (c.team) { t.updatedBy = Sync.user()?.id; t.updatedAt = Date.now(); broadcastEdit(c, t, patch); }
    if (!c.team) return saveData();
    const run = p => Sync.updateTask(t.id, p);
    if (debounce) queue("task:" + t.id, run, patch);
    else run(patch).catch(e => { toast("Sync failed: " + e.message); refreshTeams(); });
  },
  // deletes the task and all its subtasks; returns what is needed for Undo
  async deleteTask(c, t) {
    const ids = new Set([t.id, ...descendantsOf(c, t.id).map(x => x.id)]);
    const removed = c.todos.map((x, i) => ({ x, i })).filter(({ x }) => ids.has(x.id));
    if (!removed.length) return null;                          // already gone (double click etc.)
    c.todos = c.todos.filter(x => !ids.has(x.id));
    if (ids.has(uiOf(c).selected)) uiOf(c).selected = null;
    if (!c.team) { saveData(); return removed; }
    try { await Sync.deleteTask(t.id); } catch (e) { toast("Sync failed: " + e.message); refreshTeams(); }
    return removed;
  },
  async undoDelete(c, removed) {
    if (!c.team) {
      removed.sort((a, b) => a.i - b.i).forEach(({ x, i }) => c.todos.splice(Math.min(i, c.todos.length), 0, x));
      saveData(); return;
    }
    await Sync.restoreTasks(c.id, removed.map(r => r.x));          // parents come first in the list
    await refreshTeams();
  },
  patchCat(c, patch, debounce = false) {
    Object.assign(c, patch);
    if (!c.team) return saveData();
    const run = p => Sync.updateTeam(c.id, p);
    if (debounce) queue("cat:" + c.id, run, patch);
    else run(patch).catch(e => { toast("Sync failed: " + e.message); refreshTeams(); });
  },
  // own + owned team categories go to the archive, members just leave
  async deleteCat(c) {
    if (!c.team) {
      data.cats = data.cats.filter(x => x !== c);
      data.archive.unshift({ cat: c, deletedAt: Date.now() });
      saveData(); return;
    }
    try {
      if (isOwner(c)) {
        await Sync.archiveTeam(c.id);
        archivedTeams.unshift({ ...c, deletedAt: Date.now() });
      } else {
        await Sync.leaveTeam(c.id);
        delete ui.teamUI[c.id]; saveUI();
      }
      teams = teams.filter(x => x !== c);
    } catch (e) { toast("Could not remove: " + e.message); }
  },
  async restore(entry) {
    if (!entry.team) {
      data.archive = data.archive.filter(a => a !== entry.src);
      data.cats.push(entry.src.cat); saveData(); return;
    }
    await Sync.restoreTeam(entry.id);
    await refreshTeams();
  },
  async deleteForever(entry) {
    if (!entry.team) { data.archive = data.archive.filter(a => a !== entry.src); saveData(); return; }
    await Sync.deleteTeam(entry.id);
    archivedTeams = archivedTeams.filter(x => x.id !== entry.id);
    delete ui.teamUI[entry.id]; saveUI();
  }
};

/* ================= Sync wiring ================= */
// built-in project (shipped with the installer) – users never have to enter anything
const BUILTIN = window.TASKY_CONFIG && TASKY_CONFIG.supabaseUrl && TASKY_CONFIG.supabaseKey
  ? { url: TASKY_CONFIG.supabaseUrl, key: TASKY_CONFIG.supabaseKey } : null;
let syncCfg = BUILTIN || load(SYNC_KEY, { url: "", key: "" });

async function refreshTeams() {
  if (!Sync.user()) { teams = []; archivedTeams = []; softRender(); return; }
  try {
    const rows = await Sync.loadTeams();
    const all = rows.map(r => ({
      id: r.id, team: true, name: r.name, color: r.color, code: r.invite_code, ownerId: r.owner_id,
      deletedAt: r.deleted_at ? new Date(r.deleted_at).getTime() : null,
      viewCode: r.view_code,
      members: (r.team_members || []).map(m => ({ id: m.user_id, rawName: m.display_name, role: normRole(m.role) })),
      invites: (r.team_invites || []).map(i => ({ email: i.email, role: i.role || "contributor" })),
      todos: (r.team_tasks || [])
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || new Date(b.created_at) - new Date(a.created_at))
        .map(t => ({ id: t.id, text: t.text, done: t.done, notes: t.notes || "", position: t.position ?? 0,
                     parentId: t.parent_id || null, color: t.color || null, pinned: !!t.pinned,
                     updatedBy: t.updated_by, updatedAt: t.updated_at ? new Date(t.updated_at).getTime() : 0 }))
    }));
    // nicknames + profile pictures of everyone involved
    const ids = [...new Set(all.flatMap(c => [...c.members.map(m => m.id), ...c.todos.map(t => t.updatedBy).filter(Boolean)]))];
    try { (await Sync.loadProfiles(ids)).forEach(p => { profiles[p.id] = { nickname: p.nickname, avatar: p.avatar_url }; }); } catch (e) { console.warn(e); }
    all.forEach(c => c.members.forEach(m => Object.assign(m, personOf(m.id, m.rawName || "Member"))));
    const order = ui.teamOrder || [];
    const rank = id => { const i = order.indexOf(id); return i < 0 ? 1e9 : i; };
    teams = all.filter(c => !c.deletedAt).sort((a, b) => rank(a.id) - rank(b.id));
    archivedTeams = all.filter(c => c.deletedAt && isOwner(c) && daysLeft(c.deletedAt) > 0);
    // keep unsent local edits visible
    for (const [key, p] of Object.entries(pending)) {
      const [kind, id] = key.split(":");
      for (const c of teams) {
        if (kind === "cat" && c.id === id) Object.assign(c, p.patch);
        if (kind === "task") { const t = c.todos.find(x => x.id === id); if (t) Object.assign(t, p.patch); }
      }
    }
  } catch (e) { toast("Could not load team categories: " + e.message); }
  if (ui.view === "cat" && !activeCat()) { ui.view = "today"; render(); return; }
  softRender();
}

// accept email invitations and clean up the archive, then load
async function syncProfile() {
  try {
    const p = await Sync.myProfile();
    if (p?.nickname && !ui.name.trim()) { ui.name = p.nickname; saveUI(); }
    await Sync.saveProfile({ nickname: ui.name.trim() || null, avatar_url: myAvatar() || p?.avatar_url || null });
    profiles[Sync.user().id] = { nickname: ui.name.trim() || null, avatar: myAvatar() || p?.avatar_url || "" };
  } catch (e) { console.warn("profile", e); }
}

async function syncFull() {
  if (Sync.user()) {
    await syncProfile();
    try { await Sync.acceptInvites(myName()); } catch (e) { console.warn(e); }
    try { await Sync.purgeArchive(); } catch (e) { console.warn(e); }
  }
  await refreshTeams();
}

Sync.on("auth", () => { syncFull(); if (ui.view === "settings") renderSettings(); renderSidebar(); });
Sync.on("change", refreshTeams);
window.addEventListener("focus", () => { if (Sync.user()) syncFull(); });

/* ================= Window controls ================= */
if (desktop) {
  $("wcMin").onclick = () => desktop.minimize();
  $("wcMax").onclick = () => desktop.toggleMaximize();
  $("wcClose").onclick = () => desktop.close();
  const setMaxIcon = max => {
    $("wcMax").title = max ? "Restore" : "Maximize";
    $("wcMax").innerHTML = max
      ? `<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor"><rect x=".5" y="2.5" width="7" height="7"/><path d="M2.5 2.5V.5h7v7h-2"/></svg>`
      : `<svg width="10" height="10" viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9" fill="none" stroke="currentColor"/></svg>`;
  };
  desktop.onMaximized(setMaxIcon);
  // window animations triggered by the main process
  desktop.onAnim(kind => {
    const html = document.documentElement;
    html.classList.remove("anim-pop", "anim-restore", "anim-minimize", "anim-close");
    void html.offsetWidth;                        // restart the animation
    html.classList.add("anim-" + kind);
    if (kind === "pop" || kind === "restore") setTimeout(() => html.classList.remove("anim-" + kind), 450);
  });
  desktop.isMaximized().then(setMaxIcon);
  document.querySelector(".drag").addEventListener("dblclick", () => desktop.toggleMaximize());
} else {
  document.body.classList.add("web");
  document.documentElement.classList.add("anim-pop");
  setTimeout(() => document.documentElement.classList.remove("anim-pop"), 450);
}

/* ================= Sidebar ================= */
function catRow(c) {
  const open = c.todos.filter(t => !t.done).length;
  const leave = c.team && !isOwner(c);
  const d = document.createElement("div");
  d.className = "cat tinted" + (ui.view === "cat" && c.id === ui.activeId ? " active" : "");
  d.style.setProperty("--cat", c.color);
  d.innerHTML = `<span class="dot" style="background:${esc(c.color)}"></span>
    <span class="cat-name">${esc(c.name)}</span>
    ${c.team ? avatars(c.members, "small") : ""}
    <span class="badge">${open || ""}</span>
    <button class="row-del" title="${leave ? "Leave this team category" : "Delete (moves to the archive)"}">${TRASH}</button>`;
  d.onclick = () => openCat(c.id);
  sortable(d, c.id, c.team ? "team-cats" : "own-cats", moveCategory);
  d.querySelector(".row-del").onclick = async e => {
    e.stopPropagation();
    // leaving cannot be undone, so only that asks first – deleting goes to the archive
    if (leave && !(await confirmBox(`Leave "${c.name}"?`, "You will lose access. Other members keep the category.", "Leave"))) return;
    await ops.deleteCat(c);
    if (ui.activeId === c.id) ui.view = "today";
    toast(leave ? `You left "${c.name}"` : `"${c.name}" moved to the archive`, leave ? null : { label: "Open archive", fn: () => { ui.view = "archive"; render(); } });
    render();
  };
  return d;
}

/* ================= Drag and drop ================= */
let dragging = null;   // { key, group }
function clearDropMarks() { document.querySelectorAll(".drop-before, .drop-after").forEach(x => x.classList.remove("drop-before", "drop-after")); }
function sortable(el, key, group, onDrop) {
  el.draggable = true;
  el.addEventListener("dragstart", e => {
    dragging = { key, group };
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", key);
    requestAnimationFrame(() => el.classList.add("dragging"));
  });
  el.addEventListener("dragend", () => { dragging = null; el.classList.remove("dragging"); clearDropMarks(); });
  el.addEventListener("dragover", e => {
    if (!dragging || dragging.group !== group || dragging.key === key) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const r = el.getBoundingClientRect();
    const before = e.clientY < r.top + r.height / 2;
    if (!el.classList.contains(before ? "drop-before" : "drop-after")) {
      clearDropMarks(); el.classList.add(before ? "drop-before" : "drop-after");
    }
  });
  el.addEventListener("drop", e => {
    if (!dragging || dragging.group !== group || dragging.key === key) return;
    e.preventDefault();
    const before = el.classList.contains("drop-before");
    const from = dragging.key;
    dragging = null; clearDropMarks();
    onDrop(from, key, before);
  });
}
function reorder(list, idOf, fromKey, toKey, before) {
  const arr = [...list];
  const from = arr.findIndex(x => idOf(x) === fromKey);
  if (from < 0) return arr;
  const [item] = arr.splice(from, 1);
  let to = arr.findIndex(x => idOf(x) === toKey);
  if (to < 0) return list;
  arr.splice(before ? to : to + 1, 0, item);
  return arr;
}
// category order is personal (only you see it)
function moveCategory(fromId, toId, before) {
  if (data.cats.some(c => c.id === fromId)) {
    data.cats = reorder(data.cats, c => c.id, fromId, toId, before); saveData();
  } else {
    teams = reorder(teams, c => c.id, fromId, toId, before);
    ui.teamOrder = teams.map(c => c.id); saveUI();
  }
  renderSidebar(); if (ui.view === "today") renderOverview();
}
// task order is shared with everyone in a team project
function moveTask(c, fromId, toId, before) {
  const from = c.todos.find(t => t.id === fromId); if (!from) return;
  const sib = x => (x.parentId || null) === (from.parentId || null) && x.done === from.done;
  const newSibs = reorder(c.todos.filter(sib), t => t.id, fromId, toId, before);
  let k = 0;
  c.todos = c.todos.map(x => sib(x) ? newSibs[k++] : x);
  c.todos.forEach((t, i) => { t.position = i + 1; });
  if (c.team) Sync.reorderTasks(c.id, c.todos.map(t => t.id)).catch(e => { toast("Could not save order: " + e.message); refreshTeams(); });
  else saveData();
  renderTodos();
}

/* ================= Context menu ================= */
function closeMenu() { document.querySelectorAll(".ctx-menu").forEach(m => m.remove()); }
function showMenu(x, y, items) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "ctx-menu";
  items.forEach(it => {
    if (it === "-") { m.insertAdjacentHTML("beforeend", `<div class="ctx-sep"></div>`); return; }
    if (it.colors) {          // a row of color dots (first = no color)
      const row = document.createElement("div"); row.className = "ctx-colors";
      [null, ...it.colors].forEach(col => {
        const sw = document.createElement("div");
        sw.className = "sw" + (col === (it.value || null) ? " sel" : "") + (col ? "" : " none");
        sw.title = col ? "Color" : "No color";
        if (col) sw.style.background = col;
        sw.onclick = () => { closeMenu(); it.fn(col); };
        row.appendChild(sw);
      });
      m.appendChild(row); return;
    }
    const b = document.createElement("button");
    b.className = "ctx-item" + (it.danger ? " danger" : "");
    b.innerHTML = `<span class="ctx-ico">${it.icon || ""}</span><span>${esc(it.label)}</span>`;
    b.onclick = () => { closeMenu(); it.fn(); };
    m.appendChild(b);
  });
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + "px";
  m.style.top = Math.min(y, innerHeight - r.height - 8) + "px";
}
document.addEventListener("mousedown", e => { if (!e.target.closest(".ctx-menu")) closeMenu(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
window.addEventListener("blur", closeMenu);
document.addEventListener("contextmenu", e => { if (!e.target.closest("input, textarea, [contenteditable='true']")) e.preventDefault(); });

function renderSidebar() {
  $("ownCats").innerHTML = ""; $("teamCats").innerHTML = "";
  data.cats.forEach(c => $("ownCats").appendChild(catRow(c)));
  teams.forEach(c => $("teamCats").appendChild(catRow(c)));

  const ta = $("teamActions");
  if (Sync.user()) {
    ta.innerHTML = `<button class="new-btn" id="newTeam">+ New team category</button>
                    <button class="new-btn" id="joinTeam">⇢ Join with code</button>`;
    $("newTeam").onclick = newTeamCategory;
    $("joinTeam").onclick = joinTeam;
  } else {
    ta.innerHTML = `<div class="side-hint">Share categories with others. <a id="toAccount">Sign in</a> to get started.</div>`;
    $("toAccount").onclick = () => openSettings("account");
  }

  const goals = data.goals[dayKey()] || [];
  const openGoals = goals.filter(g => !goalDone(g)).length;
  $("todayBadge").textContent = openGoals || "";
  $("navToday").classList.toggle("active", ui.view === "today");
  $("navSettings").classList.toggle("active", ui.view === "settings");
  $("navArchive").classList.toggle("active", ui.view === "archive");
  $("archiveBadge").textContent = (data.archive.length + archivedTeams.length) || "";
  $("syncDot").classList.toggle("on", !!Sync.user());
  $("syncDot").title = Sync.user() ? "Sync connected" : "Sync off";
}

$("navToday").onclick = () => { ui.view = "today"; render(); };
$("navSettings").onclick = () => openSettings();
$("navArchive").onclick = () => { ui.view = "archive"; render(); };
$("newOwn").onclick = () => {
  const c = { id: uid(), name: "New category", color: COLORS[data.cats.length % COLORS.length], showDone: false, selected: null, todos: [] };
  data.cats.push(c); saveData();
  openCat(c.id, true);
};

async function newTeamCategory() {
  const name = await promptBox("New team category", "Everyone you invite can view and edit it.", "Category name", "Create");
  if (!name) return;
  try {
    const id = await Sync.createTeam(name, COLORS[(data.cats.length + teams.length) % COLORS.length], myName());
    await refreshTeams();
    openCat(id);
  } catch (e) { toast("Could not create: " + e.message); }
}
async function joinTeam() {
  const code = await promptBox("Join a team category", "Enter the invite code you received.", "e.g. 4F7K2Q", "Join");
  if (!code) return;
  try {
    const id = await Sync.joinTeam(code, myName());
    await refreshTeams();
    openCat(id);
    toast("Joined ✓");
  } catch (e) { toast(e.message.includes("Invalid") ? "Invalid invite code" : "Could not join: " + e.message); }
}

/* ================= Router ================= */
function openCat(id, focusTitle = false) {
  ui.view = "cat"; ui.activeId = id; render();
  if (focusTitle) { const t = $("title"); if (t) { t.focus(); t.select(); } }
}
function openSettings(scrollTo) {
  ui.view = "settings"; render();
  if (scrollTo) $("set-" + scrollTo)?.scrollIntoView({ behavior: "smooth" });
}
function render() {
  ensurePresence();
  renderSidebar();
  if (ui.view === "settings") renderSettings();
  else if (ui.view === "archive") renderArchive();
  else if (ui.view === "cat" && activeCat()) renderCat();
  else { ui.view = "today"; renderSidebar(); renderToday(); }
}
// re-render after remote changes without destroying what the user is typing
function softRender() {
  ensurePresence();
  renderSidebar();
  const main = $("main");
  const typing = main.contains(document.activeElement) && document.activeElement.matches("input, [contenteditable]");
  if (ui.view === "cat") {
    const c = activeCat();
    if (!c) return render();
    // rebuild only if the project or my role changed – otherwise update in place
    if (main.dataset.cat !== c.id || main.dataset.role !== myRole(c)) { if (!typing) return renderCat(); }
    const title = $("title");
    if (title && document.activeElement !== title && title.value !== c.name) title.value = c.name;
    renderTodos(); renderPresence();
    const t = c.todos.find(x => x.id === uiOf(c).selected);
    if (!t && $("editor")) renderNotes();          // the open task was deleted by someone
    else if (t && !$("editor")) renderNotes();
    else syncOpenNotes();
  } else if (ui.view === "today") {
    renderOverview();
    const typingGoal = document.activeElement && document.activeElement.matches(".goal-text, #goalInput");
    if (!typingGoal && $("goals")) renderGoals();      // linked goals follow their to-dos live
  } else if (ui.view === "archive") {
    renderArchive();
  }
}

/* ================= Live presence (who is where in a project) ================= */
let presence = {};          // other user id -> { name, avatar, task, editing }
let presenceCat = null;
let myPres = {};
let presTimer = null;
function ensurePresence() {
  const c = ui.view === "cat" ? activeCat() : null;
  const want = c && c.team && Sync.user() ? c.id : null;
  if (want === presenceCat) return;
  presenceCat = want; presence = {};
  if (!want) { Sync.leavePresence(); return; }
  myPres = { name: myName(), avatar: myAvatar(), task: uiOf(c).selected || null, editing: false };
  Sync.joinPresence(want, myPres, state => {
    const me = Sync.user()?.id;
    presence = {};
    for (const [key, metas] of Object.entries(state)) if (key !== me && metas.length) presence[key] = metas[metas.length - 1];
    renderPresence();
  }, onTaskBroadcast);
}
function setMyPresence(patch) {
  if (!presenceCat) return;
  const changed = Object.keys(patch).some(k => myPres[k] !== patch[k]);
  Object.assign(myPres, patch, { name: myName(), avatar: myAvatar() });
  if (!changed) return;
  clearTimeout(presTimer);
  presTimer = setTimeout(() => Sync.updatePresence({ ...myPres }), 150);
}
const othersOn = taskId => Object.entries(presence).filter(([, p]) => p.task === taskId).map(([id, p]) => ({ id, ...p }));
function renderPresence() {
  if (ui.view !== "cat") return;
  const c = activeCat(); if (!c || !c.team) return;
  const online = $("online");
  if (online) {
    const people = Object.entries(presence).map(([id, p]) => ({ id, ...p }));
    online.innerHTML = people.length
      ? `<span class="live-dot"></span>${people.slice(0, 4).map(p => avatarHtml(p, "", p.name + " is here")).join("")}` : "";
    online.title = people.length ? people.map(p => p.name).join(", ") + " online" : "";
  }
  renderTodos();
  renderPresenceLine();
}
// line under the task title: who is editing / viewing, who edited last
function renderPresenceLine() {
  const el = $("presenceLine"); if (!el) return;
  const c = activeCat(); const t = c && c.todos.find(x => x.id === uiOf(c).selected);
  if (!c || !c.team || !t) { el.innerHTML = ""; return; }
  const here = othersOn(t.id);
  const editing = here.filter(p => p.editing), viewing = here.filter(p => !p.editing);
  const parts = [];
  if (editing.length) parts.push(`<span class="pl-item editing">${editing.map(p => avatarHtml(p, "ring")).join("")}
      <span>${esc(editing.map(p => p.name).join(", "))} ${editing.length > 1 ? "are" : "is"} editing<span class="dots"></span></span></span>`);
  if (viewing.length) parts.push(`<span class="pl-item">${viewing.map(p => avatarHtml(p)).join("")}
      <span>${esc(viewing.map(p => p.name).join(", "))} viewing</span></span>`);
  if (t.updatedBy && t.updatedAt) {
    const who = t.updatedBy === Sync.user()?.id ? { ...personOf(t.updatedBy, myName()), name: "you" } : personOf(t.updatedBy);
    parts.push(`<span class="pl-item faint">${avatarHtml(who)}<span>Last edited by ${esc(who.name)} · ${timeAgo(t.updatedAt)}</span></span>`);
  }
  el.innerHTML = parts.join("");
}

/* ================= Archive ================= */
function renderArchive() {
  const entries = [
    ...data.archive.map(a => ({ src: a, team: false, id: a.cat.id, name: a.cat.name, color: a.cat.color, todos: a.cat.todos, deletedAt: a.deletedAt })),
    ...archivedTeams.map(c => ({ ...c, team: true }))
  ].filter(e => daysLeft(e.deletedAt) > 0).sort((a, b) => b.deletedAt - a.deletedAt);

  const main = $("main");
  main.innerHTML = `
    <div class="head"><div class="title" style="cursor:default">Archive</div></div>
    <p class="page-sub">Deleted categories are kept here for ${ARCHIVE_DAYS} days. After that they are removed for good.</p>
    <div class="settings scroll"><div class="set-card" id="archiveList"></div></div>`;

  const list = $("archiveList");
  if (!entries.length) {
    list.innerHTML = `<div class="none" style="padding:22px 4px;text-align:center">The archive is empty.</div>`;
    return;
  }
  entries.forEach(e => {
    const days = daysLeft(e.deletedAt);
    const ago = Math.floor((Date.now() - e.deletedAt) / 864e5);
    const row = document.createElement("div");
    row.className = "set-row";
    row.innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;min-width:0">
        <span class="dot" style="background:${esc(e.color)};width:10px;height:10px"></span>
        <div style="min-width:0">
          <div class="t">${esc(e.name)} ${e.team ? `<span class="team-tag" style="margin-left:6px">TEAM</span>` : ""}</div>
          <div class="d">${e.todos.length} task${e.todos.length === 1 ? "" : "s"} · deleted ${ago === 0 ? "today" : ago === 1 ? "yesterday" : ago + " days ago"} ·
            <span class="${days <= 3 ? "warn" : ""}">${days} day${days === 1 ? "" : "s"} left</span></div>
        </div>
      </div>
      <div class="row-actions">
        <button class="btn" data-a="del">Delete now</button>
        <button class="btn primary" data-a="restore">Restore</button>
      </div>`;
    row.querySelector('[data-a="restore"]').onclick = async ev => {
      ev.currentTarget.disabled = true;
      try { await ops.restore(e); toast(`"${e.name}" restored ✓`); render(); }
      catch (err) { toast("Could not restore: " + err.message); ev.currentTarget.disabled = false; }
    };
    row.querySelector('[data-a="del"]').onclick = async () => {
      if (!(await confirmBox(`Delete "${e.name}" permanently?`, "This cannot be undone.", "Delete permanently"))) return;
      try { await ops.deleteForever(e); render(); } catch (err) { toast("Could not delete: " + err.message); }
    };
    list.appendChild(row);
  });
}

/* ================= Today (landing page) ================= */
function greeting() {
  const h = new Date().getHours();
  const part = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return ui.name.trim() ? `${part}, ${ui.name.trim()}` : part;
}

function renderToday() {
  const key = dayKey();
  const goals = data.goals[key] ||= [];
  const main = $("main");
  const dateStr = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  main.innerHTML = `
    <div class="today-head">
      <div class="greeting">${esc(greeting())}</div>
      <div class="date">${esc(dateStr)}</div>
    </div>
    <div class="columns">
      <section class="panel">
        <div class="panel-head"><span class="panel-title">DAILY GOALS</span><span class="count" id="goalCount"></span></div>
        <div class="ring-wrap" id="ring"></div>
        <div id="carry"></div>
        <div class="add-row">
          <input class="input" id="goalInput" placeholder="What do you want to achieve today?">
          <button class="add-btn" id="goalAdd" title="Add goal">+</button>
          <button class="add-btn from-proj" id="goalFromProject" title="Add to-dos from a project">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 13l2 2 4-4"/></svg>
          </button>
        </div>
        <div class="list scroll" id="goals"></div>
      </section>
      <section class="panel">
        <div class="panel-head"><span class="panel-title">OPEN TASKS</span></div>
        <div class="list scroll" id="overview"></div>
      </section>
    </div>`;

  const inp = $("goalInput");
  const add = () => {
    const text = inp.value.trim(); if (!text) return;
    goals.push({ id: uid(), text, done: false });
    inp.value = ""; saveData(); renderGoals(); renderSidebar();
  };
  inp.onkeydown = e => { if (e.key === "Enter") add(); };
  $("goalAdd").onclick = add;
  $("goalFromProject").onclick = pickProjectGoals;
  renderGoals(); renderOverview(); addColumnGutter();
  if (!goals.length) inp.focus();
}

function renderGoals() {
  const key = dayKey();
  const goals = data.goals[key] ||= [];
  const done = goals.filter(goalDone).length;
  $("goalCount").textContent = goals.length ? `${done} / ${goals.length} done` : "";

  // progress ring
  const pct = goals.length ? done / goals.length : 0;
  const r = 26, circ = 2 * Math.PI * r;
  $("ring").innerHTML = `
    <svg width="64" height="64" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="rgba(var(--fg),.1)" stroke-width="5"/>
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--solid)" stroke-width="5" stroke-linecap="round"
        stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct)}" transform="rotate(-90 32 32)" style="transition:stroke-dashoffset .4s"/>
    </svg>
    <div class="ring-num"><b>${Math.round(pct * 100)}%</b>${goals.length ? (done === goals.length ? "All goals reached ✓" : `${goals.length - done} left for today`) : "Set your goals for today"}</div>`;

  // carry over unfinished goals from the last day that had some
  const prevKey = Object.keys(data.goals).filter(k => k < key && data.goals[k].some(g => !goalDone(g))).sort().pop();
  const carry = $("carry");
  carry.innerHTML = "";
  if (prevKey && !ui.carryDismissed[key]) {
    const open = data.goals[prevKey].filter(g => !goalDone(g));
    carry.innerHTML = `<div class="carry"><span>${open.length} open goal${open.length > 1 ? "s" : ""} from ${prevKey === dayKey(new Date(Date.now() - 864e5)) ? "yesterday" : prevKey}</span>
      <span class="row-actions"><button class="btn" id="carryNo">Dismiss</button><button class="btn primary" id="carryYes">Carry over</button></span></div>`;
    $("carryYes").onclick = () => {
      open.forEach(g => { if (!g.ref || !goals.some(x => x.ref && x.ref.todoId === g.ref.todoId)) goals.push({ id: uid(), text: g.text, done: false, ref: g.ref }); });
      ui.carryDismissed[key] = true; saveData(); saveUI(); renderGoals(); renderSidebar();
    };
    $("carryNo").onclick = () => { ui.carryDismissed[key] = true; saveUI(); renderGoals(); };
  }

  const list = $("goals");
  list.innerHTML = goals.length ? "" : `<div class="none">No goals yet. Add your first one above.</div>`;
  [...goals.filter(g => !goalDone(g)), ...goals.filter(goalDone)].forEach(g => {
    const link = goalLink(g);            // { c, t } when the goal is a project to-do
    const isDone = goalDone(g);
    const d = document.createElement("div");
    d.className = "goal" + (isDone ? " done" : "") + (g.ref ? " linked" : "");
    d.innerHTML = `<div class="check" title="${isDone ? "Mark as open" : "Mark as done"}"></div>
      <button class="row-del goal-del" title="Delete goal">${TRASH}</button>
      <div class="goal-body">
        <div class="goal-text" ${g.ref ? "" : `contenteditable="true"`} spellcheck="false"></div>
        ${g.ref ? `<button class="goal-proj" title="Open in project">
          <span class="dot" style="background:${esc(link ? link.c.color : "#888")}"></span>
          ${esc(link ? link.c.name : (g.ref.catName || "Project"))}${link ? "" : " · removed"}</button>` : ""}
      </div>`;
    const txt = d.querySelector(".goal-text");
    txt.textContent = link ? link.t.text : g.text;
    if (!g.ref) {
      txt.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); txt.blur(); } };
      txt.onblur = () => { g.text = txt.textContent.trim() || g.text; txt.textContent = g.text; saveData(); };
    }
    if (g.ref && link) d.querySelector(".goal-proj").onclick = () => {
      uiOf(link.c).selected = link.t.id; link.c.team ? saveUI() : saveData();
      openCat(link.c.id);
    };
    // a linked goal checks off the to-do in its project (and the other way round)
    d.querySelector(".check").onclick = () => {
      if (link && canEdit(link.c)) ops.patchTask(link.c, link.t, { done: !link.t.done });
      else if (link) return toast("View only – you can't check off this to-do");
      else g.done = !g.done;
      saveData(); renderGoals(); renderSidebar(); renderOverview();
    };
    d.querySelector(".goal-del").onclick = e => {
      e.stopPropagation();
      const i = goals.findIndex(x => x.id === g.id);      // by id: a second click can never remove another goal
      if (i < 0) return;
      const [gone] = goals.splice(i, 1);
      saveData(); renderGoals(); renderSidebar();
      toast("Goal deleted", { label: "Undo", fn: () => { goals.splice(Math.min(i, goals.length), 0, gone); saveData(); renderGoals(); renderSidebar(); } });
    };
    list.appendChild(d);
  });
}

/* ----- daily goals linked to project to-dos ----- */
function goalLink(g) {
  if (!g.ref) return null;
  const c = allCats().find(x => x.id === g.ref.catId);
  const t = c && c.todos.find(x => x.id === g.ref.todoId);
  return t ? { c, t } : null;
}
function goalDone(g) { const l = goalLink(g); return l ? l.t.done : !!g.done; }

function pickProjectGoals() {
  const key = dayKey();
  const goals = data.goals[key] ||= [];
  const cats = allCats().filter(c => c.todos.some(t => !t.done));
  if (!cats.length) return toast("No open to-dos in your projects");
  let cat = cats.find(c => c.id === ui.lastGoalCat) || cats[0];
  const chosen = new Set();
  const o = modal(`
    <h3>Add to-dos as daily goals</h3>
    <p>Pick a project and the to-dos you want to get done today.</p>
    <div class="small-label">PROJECT</div>
    <select class="select" id="pgCat" style="width:100%;margin:6px 0 14px">${cats.map(c =>
      `<option value="${c.id}" ${c === cat ? "selected" : ""}>${esc(c.name)}${c.team ? " · Team" : ""}</option>`).join("")}</select>
    <div class="small-label">OPEN TO-DOS</div>
    <div class="pg-list scroll" id="pgList"></div>
    <div class="modal-actions" style="margin-top:16px">
      <button class="btn" id="pgCancel">Cancel</button>
      <button class="btn primary" id="pgAdd" disabled>Add goals</button>
    </div>`);
  o.querySelector(".modal").style.width = "min(460px, 94vw)";
  const already = id => goals.some(g => g.ref && g.ref.todoId === id);
  const draw = () => {
    o.querySelector("#pgList").innerHTML = cat.todos.filter(t => !t.done).map(t => {
      const parent = t.parentId && cat.todos.find(x => x.id === t.parentId);
      return `
      <label class="pg-item ${already(t.id) ? "added" : ""}" style="padding-left:${10 + depthOf(cat, t) * 18}px">
        <input type="checkbox" data-id="${t.id}" ${already(t.id) ? "checked disabled" : chosen.has(t.id) ? "checked" : ""}>
        <span class="pg-box"></span><span class="pg-text">${parent ? `<span class="count">${esc(parent.text)} › </span>` : ""}${esc(t.text)}</span>
        ${already(t.id) ? `<span class="count">already a goal</span>` : ""}
      </label>`; }).join("");
    o.querySelectorAll("#pgList input:not(:disabled)").forEach(cb => cb.onchange = () => {
      cb.checked ? chosen.add(cb.dataset.id) : chosen.delete(cb.dataset.id);
      const b = o.querySelector("#pgAdd");
      b.disabled = !chosen.size; b.textContent = chosen.size ? `Add ${chosen.size} goal${chosen.size > 1 ? "s" : ""}` : "Add goals";
    });
  };
  draw();
  o.querySelector("#pgCat").onchange = e => { cat = cats.find(c => c.id === e.target.value); chosen.clear(); draw(); o.querySelector("#pgAdd").disabled = true; o.querySelector("#pgAdd").textContent = "Add goals"; };
  o.querySelector("#pgCancel").onclick = () => o.remove();
  o.querySelector("#pgAdd").onclick = () => {
    cat.todos.filter(t => chosen.has(t.id)).forEach(t =>
      goals.push({ id: uid(), text: t.text, done: false, ref: { catId: cat.id, todoId: t.id, catName: cat.name } }));
    ui.lastGoalCat = cat.id;
    saveData(); o.remove(); renderGoals(); renderSidebar();
    toast(`${chosen.size} goal${chosen.size > 1 ? "s" : ""} added ✓`);
  };
}

function renderOverview() {
  const el = $("overview"); if (!el) return;
  const cats = allCats();
  el.innerHTML = cats.length ? "" : `<div class="none">No categories yet.</div>`;
  cats.forEach(c => {
    const open = c.todos.filter(t => !t.done);
    const d = document.createElement("div");
    d.className = "ov-row";
    d.innerHTML = `<span class="dot" style="background:${esc(c.color)}"></span>
      <span class="cat-name">${esc(c.name)}</span>
      ${c.team ? `<span class="team-tag">TEAM</span>` : ""}
      <span class="count">${open.length ? open.length + " open" : "✓"}</span>
      <span class="ov-pct">${c.todos.length ? Math.round((c.todos.length - open.length) / c.todos.length * 100) + "%" : ""}</span>`;
    d.title = open.slice(0, 5).map(t => "• " + t.text).join("\n");
    d.onclick = () => openCat(c.id);
    el.appendChild(d);
  });
}

/* ================= Category view ================= */
function renderCat() {
  const c = activeCat();
  $("main").dataset.cat = c.id; $("main").dataset.role = myRole(c);
  const edit = canEdit(c);
  const leader = c.team ? c.members.find(m => m.role === "leader") : null;
  const main = $("main");
  main.innerHTML = `
    <div class="head">
      <span class="dot" style="background:${esc(c.color)}"></span>
      <input class="title" id="title" ${edit ? "" : "readonly"}>
      ${c.team ? `
        ${leader ? `<span class="leader-chip" title="Project leader">${CROWN} ${esc(leader.name)}</span>` : ""}
        <span class="team-tag">${esc(ROLE_LABEL[myRole(c)].toUpperCase())}</span>
        <span class="online" id="online"></span>
        <button class="share-btn" id="shareBtn">${avatars(c.members)} ${edit ? "Share" : "Members"}</button>` : ""}
      ${edit ? `<div class="swatches">${COLORS.map(col => `<div class="sw ${col === c.color ? "sel" : ""}" data-c="${col}" style="background:${col}"></div>`).join("")}</div>` : ""}
    </div>
    <div class="cat-progress">
      <div class="cp-top">
        <div class="cp-stats" id="cpStats"></div>
        <div class="cp-pct" id="cpPct"></div>
      </div>
      <div class="cp-bar"><div id="cpBar"></div></div>
    </div>
    <div class="columns">
      <section class="panel">
        <div class="panel-head"><span class="panel-title">TASKS</span><span class="count" id="count"></span></div>
        ${edit ? `<div class="add-row">
          <input class="input" id="addInput" placeholder="New task …">
          <button class="add-btn" id="addBtn">+</button>
        </div>` : `<div class="view-note">View only – you can see everything but not make changes.</div>`}
        <div class="list scroll" id="todos"></div>
      </section>
      <section class="panel" id="notes"></section>
    </div>`;

  const title = $("title");
  title.value = c.name;
  if (edit) {
    title.oninput = () => { ops.patchCat(c, { name: title.value || "Untitled" }, true); renderSidebar(); };
    main.querySelectorAll(".sw").forEach(s => s.onclick = () => { ops.patchCat(c, { color: s.dataset.c }); render(); });
    const input = $("addInput");
    const add = async () => {
      const text = input.value.trim(); if (!text) return;
      input.value = "";
      try {
        const t = await ops.addTask(c, text);
        uiOf(c).selected = t.id; if (c.team) saveUI();
        renderTodos(); renderNotes(); renderSidebar();
      } catch (e) { toast("Could not add task: " + e.message); input.value = text; }
    };
    input.onkeydown = e => { if (e.key === "Enter") add(); };
    $("addBtn").onclick = add;
  }
  if (c.team) $("shareBtn").onclick = () => openShare(c);
  addColumnGutter();
  renderTodos(); renderNotes();
}

function renderTodos() {
  const c = activeCat(); if (!c) return;
  const u = uiOf(c);
  const list = $("todos"); if (!list) return;
  if (list.querySelector(".rename-input")) return;          // don't interrupt renaming
  const open = c.todos.filter(t => !t.done), done = c.todos.filter(t => t.done), total = c.todos.length;
  const pct = total ? Math.round(done.length / total * 100) : 0;
  $("count").textContent = total ? `${open.length} open` : "";
  $("cpStats").innerHTML = `<span><b>${total}</b>task${total === 1 ? "" : "s"}</span><span><b>${done.length}</b>done</span><span><b>${open.length}</b>open</span>`;
  $("cpPct").textContent = total ? pct + "%" : "–";
  $("cpBar").style.width = pct + "%";

  // tasks without a (known) parent are the top level; subtasks hang below their parent
  const isRoot = t => !t.parentId || !c.todos.some(x => x.id === t.parentId);
  const pinFirst = arr => [...arr.filter(t => t.pinned), ...arr.filter(t => !t.pinned)];
  const roots = pinFirst(c.todos.filter(isRoot));
  const openRoots = roots.filter(t => !t.done), doneRoots = roots.filter(t => t.done);
  const collapsed = u.collapsed ||= {};
  const branch = (t, depth) => {
    list.appendChild(todoEl(c, t, depth));
    if (collapsed[t.id]) return;
    const kids = pinFirst(childrenOf(c, t.id));
    [...kids.filter(k => !k.done), ...kids.filter(k => k.done)].forEach(k => branch(k, depth + 1));
  };

  list.innerHTML = "";
  if (!openRoots.length) list.insertAdjacentHTML("beforeend", `<div class="none">${total ? "All done ✓" : "No tasks yet. Right-click a task to add subtasks."}</div>`);
  openRoots.forEach(t => branch(t, 0));
  if (doneRoots.length) {
    const tog = document.createElement("button");
    tog.className = "done-toggle";
    tog.textContent = `${u.showDone ? "▾" : "▸"} Completed (${doneRoots.length})`;
    tog.onclick = () => { u.showDone = !u.showDone; c.team ? saveUI() : saveData(); renderTodos(); };
    list.appendChild(tog);
    if (u.showDone) doneRoots.forEach(t => branch(t, 0));
  }
}

// avatars on a task row: people on it right now (ring = typing), else who edited it last
function todoPeople(c, t) {
  const here = othersOn(t.id);
  if (here.length) return `<span class="row-people">${here.slice(0, 3).map(p =>
    avatarHtml(p, p.editing ? "ring" : "", p.name + (p.editing ? " is editing" : " is viewing"))).join("")}</span>`;
  if (t.updatedBy && t.updatedBy !== Sync.user()?.id && profiles[t.updatedBy])
    return `<span class="row-people last">${avatarHtml(personOf(t.updatedBy), "", "Last edited by " + personOf(t.updatedBy).name + " · " + timeAgo(t.updatedAt))}</span>`;
  return "";
}

function todoEl(c, t, depth = 0) {
  const u = uiOf(c);
  const edit = canEdit(c);
  const kids = childrenOf(c, t.id);
  const collapsed = (u.collapsed ||= {})[t.id];
  const d = document.createElement("div");
  d.className = "todo" + (t.done ? " done" : "") + (u.selected === t.id ? " sel" : "") + (edit ? "" : " readonly") + (depth ? " sub" : "");
  d.style.setProperty("--depth", depth);
  if (COLORS.includes(t.color)) { d.classList.add("colored"); d.style.setProperty("--tc", t.color); }
  d.dataset.id = t.id;
  d.innerHTML = `
    ${kids.length ? `<button class="twisty ${collapsed ? "" : "open"}" title="${collapsed ? "Show" : "Hide"} subtasks">
      <svg width="10" height="10" viewBox="0 0 10 10"><path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`
      : `<span class="twisty-space"></span>`}
    <div class="check" title="${edit ? (t.done ? "Mark as open" : "Mark as done") : "View only"}"></div>
    <span class="todo-text">${esc(t.text)}${t.pinned ? `<span class="pin-ico" title="Pinned">${PIN}</span>` : ""}</span>
    ${kids.length ? `<span class="sub-count" title="Subtasks done">${kids.filter(k => k.done).length}/${kids.length}</span>` : ""}
    ${c.team ? todoPeople(c, t) : ""}${plain(t.notes) ? `<span class="note-ico" title="Has notes">≡</span>` : ""}
    ${edit ? `<button class="row-del" title="Delete task${kids.length ? " and its subtasks" : ""}">${TRASH}</button>` : ""}`;
  d.onclick = () => { u.selected = t.id; c.team ? saveUI() : saveData(); setMyPresence({ task: t.id, editing: false }); renderTodos(); renderNotes(); };
  const tw = d.querySelector(".twisty");
  if (tw) tw.onclick = e => { e.stopPropagation(); u.collapsed[t.id] = !u.collapsed[t.id]; c.team ? saveUI() : saveData(); renderTodos(); };
  if (!edit) { d.querySelector(".check").onclick = e => e.stopPropagation(); return d; }

  sortable(d, t.id, (t.done ? "done:" : "open:") + c.id + ":" + (t.parentId || "root"), (from, to, before) => moveTask(c, from, to, before));
  d.querySelector(".check").onclick = e => {
    e.stopPropagation();
    ops.patchTask(c, t, { done: !t.done });
    renderTodos(); renderNotes(); renderSidebar();
  };
  d.querySelector(".row-del").onclick = e => { e.stopPropagation(); deleteTaskWithUndo(c, t); };
  // right-click: subtasks, rename, delete
  d.addEventListener("contextmenu", e => {
    e.preventDefault(); e.stopPropagation();
    const items = [];
    if (depth < 3) items.push({ label: "Add subtask", icon: "＋", fn: () => addSubtask(c, t) });
    items.push({ label: t.pinned ? "Unpin" : "Pin to top", icon: PIN, fn: () => { ops.patchTask(c, t, { pinned: !t.pinned }); renderTodos(); } });
    items.push({ label: "Rename", icon: "✎", fn: () => startRename(c, t) });
    items.push({ label: "Open notes", icon: "≡", fn: () => d.click() });
    items.push({ colors: COLORS, value: t.color, fn: col => { ops.patchTask(c, t, { color: col }); renderTodos(); } });
    if (kids.length) items.push({ label: collapsed ? "Show subtasks" : "Hide subtasks", icon: collapsed ? "▸" : "▾", fn: () => tw.click() });
    items.push("-");
    items.push({ label: kids.length ? "Delete with subtasks" : "Delete", icon: "✕", danger: true, fn: () => deleteTaskWithUndo(c, t) });
    showMenu(e.clientX, e.clientY, items);
  });
  return d;
}

function refreshRow(t) {
  const row = t && document.querySelector(`.todo[data-id="${t.id}"]`); if (!row) return;
  const txt = row.querySelector(".todo-text");
  if (txt) { if (txt.firstChild?.nodeType === 3) txt.firstChild.nodeValue = t.text; else txt.prepend(t.text); }
  const has = !!plain(t.notes), ico = row.querySelector(".note-ico");
  if (has && !ico) row.querySelector(".todo-text").insertAdjacentHTML("afterend", `<span class="note-ico" title="Has notes">≡</span>`);
  if (!has && ico) ico.remove();
}

async function deleteTaskWithUndo(c, t) {
  const removed = await ops.deleteTask(c, t);
  if (!removed) return;
  renderTodos(); renderNotes(); renderSidebar();
  toast(removed.length > 1 ? `Task and ${removed.length - 1} subtask${removed.length > 2 ? "s" : ""} deleted` : "Task deleted", {
    label: "Undo",
    fn: async () => {
      try { await ops.undoDelete(c, removed); renderTodos(); renderNotes(); renderSidebar(); }
      catch (e) { toast("Could not undo: " + e.message); }
    }
  });
}

async function addSubtask(c, parent) {
  try {
    const t = await ops.addTask(c, "New subtask", parent.id);
    const u = uiOf(c);
    (u.collapsed ||= {})[parent.id] = false;
    u.selected = t.id; c.team ? saveUI() : saveData();
    renderTodos(); renderNotes(); renderSidebar();
    startRename(c, t);
  } catch (e) { toast("Could not add subtask: " + e.message); }
}

// rename a task right in its row (Enter = save, Esc = cancel)
function startRename(c, t) {
  const row = document.querySelector(`.todo[data-id="${t.id}"]`); if (!row) return;
  const span = row.querySelector(".todo-text");
  const inp = document.createElement("input");
  inp.className = "rename-input"; inp.value = t.text; inp.spellcheck = false;
  span.replaceWith(inp);
  row.draggable = false;
  inp.focus(); inp.select();
  let done = false;
  const finish = save => {
    if (done) return; done = true;
    const v = inp.value.trim();
    inp.remove();
    if (save && v && v !== t.text) ops.patchTask(c, t, { text: v });
    renderTodos(); renderNotes();
  };
  inp.onclick = e => e.stopPropagation();
  inp.onkeydown = e => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
  inp.onblur = () => finish(true);
}

function renderNotes() {
  const c = activeCat(); const u = uiOf(c);
  const edit = canEdit(c);
  const panel = $("notes"); if (!panel) return;
  const t = c.todos.find(x => x.id === u.selected);
  // after a sync the objects are replaced – always edit the current ones
  const curC = () => { const a = activeCat(); return a && a.id === c.id ? a : c; };
  const curT = () => (t && curC().todos.find(x => x.id === t.id)) || t;
  if (!t) { panel.innerHTML = `<div class="empty">Click a task to open its notes.</div>`; return; }

  panel.innerHTML = `
    <div class="panel-head"><span class="panel-title">TASK NOTES</span><span class="count">${t.done ? "Completed" : "Open"}${edit ? "" : " · View only"}</span></div>
    <input class="task-title" id="taskTitle" ${edit ? "" : "readonly"}>
    ${c.team ? `<div class="presence-line" id="presenceLine"></div>` : ""}
    ${edit ? `<div class="toolbar">
      <button class="tb" data-cmd="bold"><b>B</b></button>
      <button class="tb" data-cmd="italic"><i>I</i></button>
      <button class="tb" data-cmd="underline"><u>U</u></button>
      <button class="tb" data-cmd="strikeThrough"><s>S</s></button>
      <div class="sep"></div>
      <button class="tb" data-block="h2">Heading</button>
      <button class="tb" data-cmd="insertUnorderedList">• List</button>
      <div class="sep"></div>
      ${HIGHLIGHTS.map(h => `<div class="mini" title="Highlight" data-hl="${h}" style="background:${h}"></div>`).join("")}
      <div class="sep"></div>
      ${TEXTCOLORS.map(x => `<div class="mini" title="Text color" data-fc="${x}" style="background:${x}"></div>`).join("")}
      <div class="sep"></div>
      <button class="tb" data-cmd="removeFormat" title="Clear formatting">Clear</button>
      <div class="sep"></div>
      <button class="tb" id="tagBtn" title="Mark this line as Important, Idea, Feature …">Tag ▾</button>
    </div>` : `<div class="toolbar" style="min-height:1px;padding:0"></div>`}
    <div class="tag-bubble" id="tagBubble">${TAGS.map(tg => `<button class="tag tag-${tg.id}" data-tag="${tg.id}">${tg.label}</button>`).join("")}
      <button class="tag-none" data-tag="" title="Remove tag">✕</button></div>
    <div class="editor scroll" id="editor" spellcheck="false" contenteditable="${edit}" data-placeholder="${edit ? "Write notes for this task …" : "No notes yet."}"></div>
    <div class="img-tools" id="imgTools">
      <button data-img="smaller" title="Smaller">−</button><button data-img="bigger" title="Bigger">+</button>
      <button data-img="delete" class="danger" title="Delete image">${TRASH}</button>
    </div>
    <button class="link-copy" id="linkCopy" title="Copy link" tabindex="-1">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>
    </button>`;

  const tt = $("taskTitle");
  tt.value = t.text;
  const ed = $("editor");
  ed.innerHTML = sanitizeHtml(t.notes || "");
  linkify(ed);
  wireLinks(ed, panel);
  renderPresenceLine();
  if (!edit) return;
  if (c.team) {
    [tt, ed].forEach(x => {
      x.addEventListener("focus", () => setMyPresence({ task: t.id, editing: true }));
      x.addEventListener("blur", () => setMyPresence({ task: t.id, editing: false }));
    });
  }

  tt.oninput = () => { ops.patchTask(curC(), curT(), { text: tt.value || "Untitled task" }, true); renderTodos(); };
  ed.oninput = () => { ops.patchTask(curC(), curT(), { notes: ed.innerHTML }, true); lastTyping = Date.now(); };
  // leaving the notes only updates this task's row – rebuilding the list here would swallow the click that caused the blur
  ed.onblur = () => { if (linkify(ed)) ops.patchTask(curC(), curT(), { notes: ed.innerHTML }, true); refreshRow(curT()); };
  // turn a URL into a link as soon as it is finished (space, Enter, paste)
  ed.addEventListener("keyup", e => {
    if ((e.key === " " || e.key === "Enter") && linkifyKeepCaret(ed)) ops.patchTask(curC(), curT(), { notes: ed.innerHTML }, true);
  });
  ed.addEventListener("paste", () => setTimeout(() => { if (linkifyKeepCaret(ed)) ops.patchTask(curC(), curT(), { notes: ed.innerHTML }, true); }, 0));
  const saveNotes = () => ops.patchTask(curC(), curT(), { notes: ed.innerHTML }, true);
  wireTags(ed, panel, saveNotes);
  wireAutoNumbering(ed, saveNotes);
  wireImages(ed, panel, saveNotes);
  panel.querySelectorAll("[data-cmd], [data-block], [data-hl], [data-fc]").forEach(b => {
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => {
      document.execCommand("styleWithCSS", false, true);
      if (b.dataset.cmd) document.execCommand(b.dataset.cmd);
      if (b.dataset.cmd === "removeFormat") {          // also clear colors/backgrounds on whole lines (e.g. pasted from a web page)
        const sel = getSelection();
        ed.querySelectorAll("[style]").forEach(el => { if (el.tagName !== "IMG" && sel.containsNode(el, true)) el.removeAttribute("style"); });
        ed.querySelectorAll("font").forEach(el => { if (sel.containsNode(el, true)) el.replaceWith(...el.childNodes); });
      }
      if (b.dataset.block) document.execCommand("formatBlock", false, b.dataset.block);
      if (b.dataset.hl) document.execCommand("hiliteColor", false, b.dataset.hl);
      if (b.dataset.fc) document.execCommand("foreColor", false, b.dataset.fc);
      ops.patchTask(curC(), curT(), { notes: ed.innerHTML }, true);
    };
  });
}

/* ================= Live notes: show teammates' edits immediately ================= */
let lastTyping = 0;
function syncOpenNotes() {
  if (ui.view !== "cat") return;
  const c = activeCat(); if (!c || !c.team) return;
  const t = c.todos.find(x => x.id === uiOf(c).selected); if (!t) return;
  const tt = $("taskTitle"), ed = $("editor");
  if (tt && document.activeElement !== tt && tt.value !== t.text) tt.value = t.text;
  if (!ed) return;
  if (Date.now() - (lastLocalEdit[t.id] || 0) < 2500) return;          // my own fresh changes win
  const fresh = sanitizeHtml(t.notes || "");
  const probe = document.createElement("div"); probe.innerHTML = fresh; linkify(probe);
  if (probe.innerHTML === ed.innerHTML) return;
  const focused = document.activeElement === ed;
  if (focused && Date.now() - lastTyping < 1500) return;                 // don't jump while I type
  let offset = null;
  if (focused) {                                                         // keep my cursor position
    const sel = getSelection();
    if (sel.rangeCount && ed.contains(sel.anchorNode)) {
      const r = sel.getRangeAt(0).cloneRange(); r.selectNodeContents(ed); r.setEnd(sel.anchorNode, sel.anchorOffset);
      offset = r.toString().length;
    }
  }
  const scroll = ed.scrollTop;
  ed.innerHTML = probe.innerHTML;
  ed.scrollTop = scroll;
  if (offset !== null) {
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n, left = offset;
    while ((n = w.nextNode())) {
      if (left <= n.nodeValue.length) { const r = document.createRange(); r.setStart(n, left); r.collapse(true); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); break; }
      left -= n.nodeValue.length;
    }
  }
}
// an edit broadcast by a teammate (arrives within a fraction of a second)
function onTaskBroadcast(p) {
  if (!p || !p.id || !p.patch) return;
  const c = teams.find(x => x.id === p.cat); if (!c) return;
  const t = c.todos.find(x => x.id === p.id); if (!t) return;
  const allowed = {};
  ["text", "notes", "done"].forEach(k => { if (k in p.patch) allowed[k] = p.patch[k]; });
  if ("pinned" in p.patch) allowed.pinned = p.patch.pinned === true;
  if ("color" in p.patch) allowed.color = COLORS.includes(p.patch.color) ? p.patch.color : null;
  Object.assign(t, allowed, { updatedBy: p.by, updatedAt: Date.now() });
  if (ui.view === "cat" && activeCat() === c) {
    if (!document.activeElement || !document.activeElement.matches(".rename-input")) renderTodos();
    syncOpenNotes(); renderPresenceLine(); renderSidebar();
  } else if (ui.view === "today") { softRender(); }
}
// safety net if realtime is slow or blocked: refresh the open team project now and then
setInterval(() => {
  if (Sync.user() && ui.view === "cat" && activeCat()?.team && !document.hidden) refreshTeams();
}, 15000);

/* ================= Notes: safe HTML + clickable links ================= */
const TAGS = [
  { id: "important", label: "Important" },
  { id: "idea", label: "Idea" },
  { id: "feature", label: "Feature" },
  { id: "question", label: "Question" },
  { id: "bug", label: "Bug" }
];
const TAG_IDS = new Set(TAGS.map(t => t.id));
const ALLOWED_TAGS = new Set(["IMG", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "H2", "H3", "UL", "OL", "LI", "BR", "DIV", "P", "SPAN", "FONT", "A", "MARK"]);
const ALLOWED_CSS = ["color", "background-color", "font-weight", "font-style", "text-decoration", "text-decoration-line"];
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";
// images in notes: embedded (data:) pictures, or https links pasted from a web page
const safeImg = u => /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(u || "") || /^https:\/\//i.test(u || "") ? u : "";
// notes can come from other people: keep formatting, drop everything that could run code
function sanitizeHtml(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const walk = node => {
    [...node.children].forEach(el => {
      if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "SVG", "MATH", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT"].includes(el.tagName)) { el.remove(); return; }
      walk(el);
      if (!ALLOWED_TAGS.has(el.tagName)) { el.replaceWith(...el.childNodes); return; }
      const href = el.tagName === "A" ? safeUrl(el.getAttribute("href")) : "";
      const color = el.tagName === "FONT" ? el.getAttribute("color") : null;
      const tagId = el.tagName === "SPAN" && (el.className.match(/^note-tag tag-([a-z]+)$/) || [])[1];
      const imgSrc = el.tagName === "IMG" ? safeImg(el.getAttribute("src")) : "";
      const imgW = el.tagName === "IMG" ? (el.style.width.match(/^(\d{1,3})%$/) || [])[1] : null;
      const blockId = el.tagName === "DIV" && (el.className.match(/^tag-block tb-([a-z]+)$/) || [])[1];
      const css = ALLOWED_CSS.map(p => [p, el.style.getPropertyValue(p)]).filter(([, v]) => v && !/url\(|expression/i.test(v));
      [...el.attributes].forEach(a => el.removeAttribute(a.name));
      css.forEach(([p, v]) => el.style.setProperty(p, v));
      if (color && /^[#\w(),.\s%]+$/.test(color)) el.setAttribute("color", color);
      if (el.tagName === "A") { if (href) { el.setAttribute("href", href); el.className = "note-link"; } else el.replaceWith(...el.childNodes); }
      if (tagId && TAG_IDS.has(tagId)) {              // keep note tags (Important, Idea …)
        el.className = "note-tag tag-" + tagId; el.setAttribute("contenteditable", "false");
        el.textContent = TAGS.find(x => x.id === tagId).label;
      }
      if (el.tagName === "IMG") {
        if (!imgSrc) { el.remove(); return; }
        el.setAttribute("src", imgSrc); el.setAttribute("alt", ""); el.className = "note-img";
        el.removeAttribute("style"); if (imgW) el.style.width = Math.min(100, +imgW) + "%";
      }
      if (blockId && TAG_IDS.has(blockId)) el.className = "tag-block tb-" + blockId;   // several lines under one tag
    });
  };
  walk(tpl.content);
  const root = document.createElement("div");
  root.append(tpl.content);
  upgradeTags(root);
  return root.innerHTML;
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]]/gi;
// wrap plain-text URLs in <a>; returns true if something changed
function linkify(root) {
  let changed = false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.parentElement.closest("a") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    const text = node.nodeValue;
    URL_RE.lastIndex = 0;
    if (!URL_RE.test(text)) return;
    URL_RE.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0, m;
    while ((m = URL_RE.exec(text))) {
      // only link URLs that are finished (followed by whitespace or end of a finished node)
      frag.append(text.slice(last, m.index));
      const a = document.createElement("a");
      a.className = "note-link";
      a.href = m[0].startsWith("www.") ? "https://" + m[0] : m[0];
      a.textContent = m[0];
      frag.append(a);
      last = m.index + m[0].length;
    }
    frag.append(text.slice(last));
    node.replaceWith(frag);
    changed = true;
  });
  return changed;
}
// same, but keeps the text cursor where it was
function linkifyKeepCaret(root) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !root.contains(sel.anchorNode)) return linkify(root);
  const r = sel.getRangeAt(0).cloneRange();
  r.selectNodeContents(root); r.setEnd(sel.anchorNode, sel.anchorOffset);
  const offset = r.toString().length;
  if (!linkify(root)) return false;
  // restore the cursor by character offset (place it outside the new link)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let left = offset, n;
  while ((n = walker.nextNode())) {
    if (left <= n.nodeValue.length) {
      const range = document.createRange();
      if (n.parentElement.closest("a") && left === n.nodeValue.length) range.setStartAfter(n.parentElement.closest("a"));
      else range.setStart(n, left);
      range.collapse(true); sel.removeAllRanges(); sel.addRange(range);
      break;
    }
    left -= n.nodeValue.length;
  }
  return true;
}
// left-click opens the link in the browser, hovering shows a copy button next to it
function wireLinks(ed, panel) {
  const btn = panel.querySelector("#linkCopy");
  let current = null, hideTimer = null;
  const hide = () => { hideTimer = setTimeout(() => { btn.classList.remove("show"); current = null; }, 350); };
  ed.addEventListener("click", e => {
    const a = e.target.closest("a.note-link");
    if (!a) return;
    e.preventDefault();
    const url = safeUrl(a.getAttribute("href"));
    if (url) window.open(url, "_blank");
  });
  ed.addEventListener("mouseover", e => {
    const a = e.target.closest("a.note-link");
    if (!a) return;
    clearTimeout(hideTimer);
    current = a;
    const pr = panel.getBoundingClientRect(), rects = a.getClientRects(), r = rects[rects.length - 1];
    btn.style.left = (r.right - pr.left + 6) + "px";
    btn.style.top = (r.top - pr.top + r.height / 2) + "px";
    btn.classList.add("show");
  });
  ed.addEventListener("mouseout", e => { if (e.target.closest("a.note-link")) hide(); });
  ed.addEventListener("scroll", () => { btn.classList.remove("show"); current = null; });
  btn.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  btn.addEventListener("mouseleave", hide);
  btn.addEventListener("mousedown", e => e.preventDefault());
  btn.addEventListener("click", async () => {
    if (!current) return;
    try { await navigator.clipboard.writeText(current.getAttribute("href")); toast("Link copied ✓"); }
    catch { toast("Copy failed"); }
  });
}

/* ================= Images in notes: paste, drag & drop, resize, delete ================= */
const IMG_MAX = 1600;                    // longest side after shrinking
// shortcut: images are stored inside the notes (base64), fine for screenshots; a real file storage would be needed for many big pictures
function imageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the image"));
    reader.onload = () => {
      if (file.type === "image/gif" && file.size < 1.5e6) return resolve(reader.result);   // keep small GIFs animated
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image"));
      img.onload = () => {
        const k = Math.min(1, IMG_MAX / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL("image/webp", 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
const imageFiles = dt => [...(dt?.files || [])].filter(f => /^image\/(png|jpeg|gif|webp|bmp)$/.test(f.type));
async function insertImages(ed, files) {
  for (const f of files) {
    try {
      const url = await imageToDataUrl(f);
      if (!safeImg(url)) throw new Error("Unsupported image");
      ed.focus();
      document.execCommand("insertHTML", false, `<img class="note-img" src="${url}" alt="">`);
    } catch (e) { toast(e.message); }
  }
}
function wireImages(ed, panel, save) {
  const tools = panel.querySelector("#imgTools");
  let current = null;
  const hide = () => { tools.classList.remove("show"); if (current) current.classList.remove("img-sel"); current = null; };
  const place = () => {
    if (!current || !ed.contains(current)) return hide();
    const pr = panel.getBoundingClientRect(), r = current.getBoundingClientRect();
    tools.style.left = (r.right - pr.left - tools.offsetWidth - 6) + "px";
    tools.style.top = (r.top - pr.top + 6) + "px";
  };
  ed.addEventListener("paste", e => {
    const files = imageFiles(e.clipboardData);
    if (files.length) { e.preventDefault(); insertImages(ed, files); return; }
    // pasted web content: keep bold, lists, links …, but not the page's colors, fonts and backgrounds
    const html = e.clipboardData?.getData("text/html");
    if (!html) return;                                   // plain text: the browser pastes it as it is
    e.preventDefault();
    const tpl = document.createElement("template");
    tpl.innerHTML = sanitizeHtml(html);
    tpl.content.querySelectorAll("[style]").forEach(el => { if (el.tagName !== "IMG") el.removeAttribute("style"); });
    tpl.content.querySelectorAll("font, mark").forEach(el => el.replaceWith(...el.childNodes));
    document.execCommand("insertHTML", false, tpl.innerHTML);
  });
  ed.addEventListener("dragover", e => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); });
  ed.addEventListener("drop", e => {
    const files = imageFiles(e.dataTransfer);
    if (!files.length) return;
    e.preventDefault();
    const r = document.caretRangeFromPoint(e.clientX, e.clientY);
    if (r && ed.contains(r.startContainer)) { const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
    insertImages(ed, files);
  });
  ed.addEventListener("click", e => {
    const img = e.target.closest("img.note-img");
    if (!img) return hide();
    if (current) current.classList.remove("img-sel");
    current = img; img.classList.add("img-sel");
    tools.classList.add("show"); place();
  });
  ed.addEventListener("scroll", place);
  ed.addEventListener("blur", () => setTimeout(() => { if (!tools.matches(":hover")) hide(); }, 150));
  tools.querySelectorAll("button").forEach(b => {
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => {
      if (!current) return;
      if (b.dataset.img === "delete") { current.remove(); hide(); save(); return; }
      const now = Math.round(current.getBoundingClientRect().width / ed.clientWidth * 100);
      const steps = [15, 25, 35, 50, 65, 80, 100];
      const next = b.dataset.img === "bigger" ? steps.find(x => x > now + 2) || 100 : [...steps].reverse().find(x => x < now - 2) || 15;
      current.style.width = next + "%";
      save(); requestAnimationFrame(place);
    };
  });
}
// a file dropped anywhere else must not open in the window
document.addEventListener("dragover", e => { if (e.dataTransfer?.types.includes("Files") && !e.target.closest?.("#editor")) e.preventDefault(); });
document.addEventListener("drop", e => { if (e.dataTransfer?.types.includes("Files") && !e.target.closest?.("#editor")) e.preventDefault(); });

/* ================= Note tags: a colored label in front of a line ================= */
// the line (block) the cursor or selection is in
function lineStart(ed, node) {
  let n = node.nodeType === 3 ? node.parentNode : node;
  const block = n.closest && n.closest("li, div, p, h2, h3");
  const parent = block && block !== ed && ed.contains(block) ? block : ed;
  if (node === parent) return { parent, before: parent.firstChild };
  // walk back to the previous <br> / block: a block can hold several lines separated by <br>
  let top = node; while (top.parentNode !== parent) top = top.parentNode;
  let first = top;
  while (first.previousSibling && !/^(DIV|P|LI|H2|H3|UL|OL|BR)$/.test(first.previousSibling.nodeName || "")) first = first.previousSibling;
  return { parent, before: first };
}
const isBlockEl = n => n && /^(DIV|P|H2|H3|UL|OL)$/.test(n.nodeName);
const chipFor = tagId => {
  const chip = document.createElement("span");
  chip.className = "note-tag tag-" + tagId;
  chip.contentEditable = "false";
  chip.textContent = TAGS.find(x => x.id === tagId).label;
  return chip;
};
// the editor's top-level nodes (whole lines) covered by the selection, or null for a single line
function selectedLines(ed, range) {
  let root = ed, a, b;
  for (;;) {
    const topOf = n => { while (n && n.parentNode !== root) n = n.parentNode; return n; };
    // the selection may start/end outside this block (e.g. everything selected): then it covers the block's first/last line
    a = !root.contains(range.startContainer) ? root.firstChild
      : range.startContainer === root ? root.childNodes[range.startOffset] : topOf(range.startContainer);
    b = !root.contains(range.endContainer) ? root.lastChild
      : range.endContainer === root ? root.childNodes[Math.max(0, range.endOffset - 1)] : topOf(range.endContainer);
    // a selection that ends right at the start of a line does not include that line
    if (a && b && a !== b && range.endOffset === 0 && range.endContainer !== root && b.previousSibling) b = b.previousSibling;
    // all lines inside one block (e.g. pasted text with <br>): look at the lines inside it
    if (a && a === b && /^(DIV|P)$/.test(a.nodeName) && !a.classList.contains("tag-block")) { root = a; continue; }
    break;
  }
  if (!a || !b) return null;
  if (a === b) {          // one list with several selected items counts as several lines
    const li = n => n.nodeType === 1 ? n.closest("li") : n.parentElement?.closest("li");
    return /^(UL|OL)$/.test(a.nodeName) && li(range.startContainer) !== li(range.endContainer) ? [a] : null;
  }
  const nodes = []; for (let n = a; n; n = n.nextSibling) { nodes.push(n); if (n === b) break; }
  if (!nodes.some((n, i) => isBlockEl(n) || (n.nodeName === "BR" && i < nodes.length - 1))) return null;
  // grow to whole lines
  if (!isBlockEl(nodes[0])) while (nodes[0].previousSibling && !isBlockEl(nodes[0].previousSibling) && nodes[0].previousSibling.nodeName !== "BR") nodes.unshift(nodes[0].previousSibling);
  let last = nodes[nodes.length - 1];
  if (!isBlockEl(last)) while (last.nodeName !== "BR" && last.nextSibling && !isBlockEl(last.nextSibling)) nodes.push(last = last.nextSibling);
  return nodes;
}
// put the chip in front of the block's first line (replacing a chip that is already there)
function chipBlock(block, tagId) {
  let line = block;
  while (isBlockEl(line.firstElementChild) && line.firstElementChild === line.firstChild) line = line.firstChild.nodeName.match(/^(UL|OL)$/) ? line.firstChild.firstChild || line.firstChild : line.firstChild;
  let first = line.firstChild;
  while (first && first.nodeType === 3 && !first.nodeValue.trim()) first = first.nextSibling;
  if (first && first.classList && first.classList.contains("note-tag")) {
    const next = first.nextSibling;
    if (next && next.nodeType === 3) next.nodeValue = next.nodeValue.replace(/^[  ]/, "");
    first.remove(); first = line.firstChild;
  }
  if (!tagId) return;
  const chip = chipFor(tagId);
  line.insertBefore(chip, first);
  chip.after(document.createTextNode(" "));
}
function wrapLines(lines, tagId) {
  const block = document.createElement("div");
  block.className = "tag-block tb-" + tagId;
  lines[0].before(block);
  block.append(...lines);
  if (block.lastChild && block.lastChild.nodeName === "BR") block.lastChild.remove();   // the block ends the line itself
  chipBlock(block, tagId);
  return block;
}
// the nodes that make up the line `node` is in (null inside lists or for an empty line)
function lineNodes(root, node) {
  const { parent, before } = lineStart(root, node);
  if (parent.closest("li, .tag-block")) return null;
  const kids = [...parent.childNodes];
  if (parent !== root && !kids.some(n => isBlockEl(n) || (n.nodeName === "BR" && n !== parent.lastChild))) return [parent];   // a one-line <div>
  const nodes = [];
  for (let n = before && before.parentNode === parent ? before : parent.firstChild; n && !isBlockEl(n); n = n.nextSibling) {
    nodes.push(n); if (n.nodeName === "BR") break;
  }
  return nodes.some(n => n.nodeType === 1 ? n.nodeName !== "BR" : n.nodeValue.trim()) ? nodes : null;
}
// older notes: a tag in front of a single line also gets the block background
function upgradeTags(root) {
  root.querySelectorAll(".note-tag").forEach(chip => {
    if (chip.closest(".tag-block, li") || !root.contains(chip)) return;
    const id = (chip.className.match(/tag-([a-z]+)/) || [])[1];
    const lines = id && TAG_IDS.has(id) && lineNodes(root, chip);
    if (lines) wrapLines(lines, id);
  });
}
function applyTag(ed, tagId) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !ed.contains(sel.anchorNode)) return false;
  const anchorNode = sel.anchorNode;
  // inside a tagged block: change or remove the block's tag
  const inBlock = (anchorNode.nodeType === 1 ? anchorNode : anchorNode.parentElement).closest(".tag-block");
  if (inBlock && ed.contains(inBlock)) {
    const same = inBlock.classList.contains("tb-" + tagId);
    if (same || !tagId) { chipBlock(inBlock, null); inBlock.replaceWith(...inBlock.childNodes); return true; }
    inBlock.className = "tag-block tb-" + tagId; chipBlock(inBlock, tagId); return true;
  }
  // the tagged lines (several selected, or the line of the cursor) get a block with the tag on its first line
  const lines = tagId && ((!sel.isCollapsed && selectedLines(ed, sel.getRangeAt(0))) || lineNodes(ed, anchorNode));
  if (lines) { wrapLines(lines, tagId); sel.removeAllRanges(); return true; }
  const firstOfLine = () => {
    const { parent, before } = lineStart(ed, anchorNode);
    let n = before && before.parentNode === parent ? before : parent.firstChild;
    while (n && n.nodeType === 3 && !n.nodeValue.trim()) n = n.nextSibling;    // skip empty text
    return { parent, first: n };
  };
  // an existing tag at the start of the line is replaced (or removed if it is the same one)
  let { parent, first } = firstOfLine();
  if (first && first.classList && first.classList.contains("note-tag")) {
    const same = first.classList.contains("tag-" + tagId);
    const next = first.nextSibling;
    if (next && next.nodeType === 3) next.nodeValue = next.nodeValue.replace(/^[\u00a0 ]/, "");
    first.remove();
    if (same || !tagId) return true;
    ({ parent, first } = firstOfLine());
  } else if (!tagId) return false;
  const chip = chipFor(tagId);
  parent.insertBefore(chip, first && first.parentNode === parent ? first : parent.firstChild);
  chip.after(document.createTextNode("\u00a0"));
  return true;
}
function wireTags(ed, panel, save) {
  const bubble = panel.querySelector("#tagBubble");
  const btn = panel.querySelector("#tagBtn");
  if (!bubble || ed.contentEditable !== "true") return;
  let pinned = false;     // opened from the toolbar button
  const show = rect => {
    const pr = panel.getBoundingClientRect();
    bubble.classList.add("show");
    const w = bubble.offsetWidth;
    bubble.style.left = Math.max(8, Math.min(pr.width - w - 8, rect.left - pr.left + rect.width / 2 - w / 2)) + "px";
    bubble.style.top = (rect.top - pr.top - bubble.offsetHeight - 8) + "px";
  };
  const hide = () => { bubble.classList.remove("show"); pinned = false; };
  // selecting text shows the tag bubble above the selection
  const onSel = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.contains(sel.anchorNode)) { if (!pinned) hide(); return; }
    if (sel.isCollapsed) { if (!pinned) hide(); return; }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (r.width || r.height) show(r);
  };
  document.addEventListener("selectionchange", onSel);
  // stop listening once this editor is gone
  const obs = new MutationObserver(() => { if (!document.body.contains(ed)) { document.removeEventListener("selectionchange", onSel); obs.disconnect(); } });
  obs.observe(document.body, { childList: true, subtree: true });

  btn.onmousedown = e => e.preventDefault();
  btn.onclick = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.contains(sel.anchorNode)) { toast("Click into a line of your notes first"); return; }
    pinned = true;
    const r = sel.getRangeAt(0).getBoundingClientRect();
    show(r.width || r.height ? r : btn.getBoundingClientRect());
  };
  bubble.querySelectorAll("button").forEach(b => {
    b.onmousedown = e => e.preventDefault();          // keep the selection
    b.onclick = () => { if (applyTag(ed, b.dataset.tag)) save(); hide(); };
  });
  ed.addEventListener("blur", () => setTimeout(() => { if (!pinned) hide(); }, 150));
}

/* ================= Auto numbering: "1. text" + Enter → "2. " ================= */
function wireAutoNumbering(ed, save) {
  let auto = null;        // the prefix we just inserted, so Backspace can take it back
  const textBeforeCaret = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return null;
    const { parent, before } = lineStart(ed, sel.anchorNode);
    const r = document.createRange();
    if (before && before.parentNode === parent) r.setStartBefore(before); else r.setStart(parent, 0);
    r.setEnd(sel.anchorNode, sel.anchorOffset);
    return r.toString().replace(/\u00a0/g, " ").replace(/^(Important|Idea|Feature|Question|Bug) ?/, "");
  };
  ed.addEventListener("keydown", e => {
    if (e.key === "Backspace" && auto) {
      const txt = textBeforeCaret();
      if (txt !== null && txt === auto) {              // undo the automatic "2. "
        e.preventDefault();
        for (let i = 0; i < auto.length; i++) document.execCommand("delete");
        auto = null; save(); return;
      }
    }
    if (e.key !== "Enter" || e.shiftKey || e.ctrlKey) { if (e.key.length === 1 || e.key === "Backspace") auto = null; return; }
    const txt = textBeforeCaret();
    if (txt === null) return;
    let m = txt.match(/^(\s*)(\d+)([.)])\s(.*)$/);
    const bullet = !m && txt.match(/^(\s*)([-•*])\s(.*)$/);
    if (!m && !bullet) { auto = null; return; }
    const rest = m ? m[4] : bullet[3];
    e.preventDefault();
    if (!rest.trim()) {                                 // empty item + Enter ends the list
      const prefix = txt;
      for (let i = 0; i < prefix.length; i++) document.execCommand("delete");
      auto = null; save(); return;
    }
    const next = m ? `${m[1]}${Number(m[2]) + 1}${m[3]} ` : `${bullet[1]}${bullet[2]} `;
    document.execCommand("insertParagraph");
    document.execCommand("insertText", false, next);
    auto = next; save();
  });
}

/* ================= Share / members ================= */
function openShare(c) {
  const me = Sync.user()?.id;
  const edit = canEdit(c);
  const leaderView = isOwner(c);          // only the leader sees emails
  let emails = {};
  let inviteRole = "contributor";

  const o = modal(`
    <h3>${edit ? "Share" : "Members of"} "${esc(c.name)}"</h3>
    ${edit ? `
      <div class="small-label">INVITE AS</div>
      <div class="seg" id="roleSeg">
        <button data-r="contributor" class="on"><b>Contributor</b><span>Can edit, check off, delete tasks and invite people</span></button>
        <button data-r="viewer"><b>View only</b><span>Can see everything, but not change anything</span></button>
      </div>
      <div class="small-label">INVITE BY EMAIL</div>
      <div class="add-row" style="margin:6px 0 4px">
        <input class="input" id="invEmail" type="email" placeholder="friend@gmail.com" style="margin:0">
        <button class="btn primary" id="invSend">Invite</button>
      </div>
      <div style="font-size:12px;color:var(--faint);margin-bottom:14px">They get access as soon as they sign in to Tasky with this email.</div>
      <div class="small-label">OR SHARE THE <span id="codeLabel">CONTRIBUTOR</span> CODE</div>
      <div class="code-box"><span id="codeText"></span><button class="btn" id="copyCode">Copy</button></div>` : ""}
    <div class="small-label">MEMBERS (<span id="memCount"></span>)</div>
    <div id="memberList" class="member-list scroll"></div>
    <div class="modal-actions" style="margin-top:16px"><button class="btn primary" id="closeShare">Done</button></div>`);
  o.querySelector(".modal").style.width = "min(500px, 94vw)";

  const drawCode = () => {
    if (!edit) return;
    o.querySelector("#codeText").textContent = inviteRole === "viewer" ? c.viewCode : c.code;
    o.querySelector("#codeLabel").textContent = inviteRole === "viewer" ? "VIEW-ONLY" : "CONTRIBUTOR";
    o.querySelector("#copyCode").textContent = "Copy";
  };

  const roleSelect = (cur, attr) =>
    `<select class="select mini-select" ${attr}>
      <option value="contributor" ${cur === "contributor" ? "selected" : ""}>Contributor</option>
      <option value="viewer" ${cur === "viewer" ? "selected" : ""}>View only</option></select>`;

  const drawMembers = () => {
    const sorted = [...c.members].sort((a, b) => (b.role === "leader") - (a.role === "leader"));
    o.querySelector("#memCount").textContent = c.members.length;
    o.querySelector("#memberList").innerHTML =
      sorted.map(m => {
        const manage = edit && m.role !== "leader" && m.id !== me;
        return `<div class="member">${avatars([m])}
          <span class="m-name">${esc(m.name)}${m.id === me ? " <span class='count'>(you)</span>" : ""}
            ${leaderView && emails[m.id] ? `<span class="m-email">${esc(emails[m.id])}</span>` : ""}</span>
          <span class="role">${m.role === "leader" ? `<span class="leader-chip">${CROWN} Leader</span>`
            : manage ? roleSelect(m.role, `data-role="${m.id}"`) : ROLE_LABEL[m.role]}</span>
          ${manage ? `<button class="x show" data-kick="${m.id}" title="Remove from project">✕</button>` : `<span style="width:20px"></span>`}
        </div>`;
      }).join("") +
      (leaderView ? c.invites || [] : []).map(i => `<div class="member">${avatars([i.email])}
          <span class="m-name">${esc(i.email)} <span class="count">· invited</span></span>
          <span class="role">${ROLE_LABEL[i.role] || "Contributor"}</span>
          ${edit ? `<button class="x show" data-un="${esc(i.email)}" title="Cancel invitation">✕</button>` : `<span style="width:20px"></span>`}
        </div>`).join("");

    o.querySelectorAll("[data-role]").forEach(sel => sel.onchange = async () => {
      const m = c.members.find(x => x.id === sel.dataset.role);
      try { await Sync.setMemberRole(c.id, m.id, sel.value); m.role = sel.value; toast(`${m.name} is now ${ROLE_LABEL[sel.value]}`); }
      catch (e) { toast("Could not change role: " + e.message); sel.value = m.role; }
    });
    o.querySelectorAll("[data-kick]").forEach(b => b.onclick = async () => {
      const m = c.members.find(x => x.id === b.dataset.kick);
      if (!(await confirmBox(`Remove ${m.name}?`, `${m.name} will lose access to "${c.name}".`, "Remove"))) return;
      try { await Sync.removeMember(c.id, m.id); c.members = c.members.filter(x => x !== m); drawMembers(); renderSidebar(); }
      catch (e) { toast("Could not remove: " + e.message); }
    });
    o.querySelectorAll("[data-un]").forEach(b => b.onclick = async () => {
      try { await Sync.uninvite(c.id, b.dataset.un); c.invites = c.invites.filter(x => x.email !== b.dataset.un); drawMembers(); }
      catch (e) { toast("Could not cancel invite: " + e.message); }
    });
  };
  drawMembers(); drawCode();
  if (leaderView) Sync.memberEmails(c.id)
    .then(rows => { rows.forEach(r => { emails[r.user_id] = r.email; }); drawMembers(); })
    .catch(e => console.warn(e));

  if (edit) {
    o.querySelectorAll("#roleSeg button").forEach(b => b.onclick = () => {
      inviteRole = b.dataset.r;
      o.querySelectorAll("#roleSeg button").forEach(x => x.classList.toggle("on", x === b));
      drawCode();
    });
    const send = async () => {
      const email = o.querySelector("#invEmail").value.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast("Please enter a valid email address.");
      try {
        await Sync.invite(c.id, email, inviteRole);
        if (leaderView) c.invites = [...(c.invites || []).filter(i => i.email !== email), { email, role: inviteRole }];
        o.querySelector("#invEmail").value = "";
        drawMembers(); toast(`${email} invited as ${ROLE_LABEL[inviteRole]} ✓`);
      } catch (e) { toast("Could not invite: " + e.message); }
    };
    o.querySelector("#invSend").onclick = send;
    o.querySelector("#invEmail").onkeydown = e => { if (e.key === "Enter") send(); };
    o.querySelector("#copyCode").onclick = async e => {
      try { await navigator.clipboard.writeText(o.querySelector("#codeText").textContent); e.target.textContent = "Copied"; } catch { toast("Copy failed"); }
    };
  }
  o.querySelector("#closeShare").onclick = () => o.remove();
}

/* ================= Resizable boxes ================= */
const SIDE_DEFAULT = 270, LEFT_DEFAULT = 380;
function applyWidths() {
  document.documentElement.style.setProperty("--side-w", (ui.sideW || SIDE_DEFAULT) + "px");
  document.documentElement.style.setProperty("--left-w", (ui.leftW || LEFT_DEFAULT) + "px");
}
function dragGutter(gutter, onMove, onEnd) {
  gutter.addEventListener("mousedown", e => {
    e.preventDefault();
    gutter.classList.add("drag"); document.body.classList.add("resizing");
    const move = ev => onMove(ev.clientX);
    const up = () => {
      gutter.classList.remove("drag"); document.body.classList.remove("resizing");
      window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up);
      onEnd(); saveUI();
    };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  });
}
// gutter between sidebar and main box
(() => {
  const g = $("sideGutter");
  dragGutter(g, x => {
    const appLeft = document.querySelector(".app").getBoundingClientRect().left + 14;
    ui.sideW = Math.round(Math.min(440, Math.max(200, x - appLeft - 7)));
    applyWidths();
  }, () => {});
  g.ondblclick = () => { ui.sideW = SIDE_DEFAULT; applyWidths(); saveUI(); };
})();
// gutter between the two boxes inside the main area (tasks | notes, goals | open tasks)
function addColumnGutter() {
  const cols = document.querySelector(".main .columns"); if (!cols) return;
  const g = document.createElement("div");
  g.className = "gutter col-gutter"; g.title = "Drag to resize · double-click to reset";
  cols.appendChild(g);
  dragGutter(g, x => {
    const r = cols.getBoundingClientRect();
    ui.leftW = Math.round(Math.min(r.width - 300, Math.max(240, x - r.left - 8)));
    applyWidths();
  }, () => {});
  g.ondblclick = () => { ui.leftW = LEFT_DEFAULT; applyWidths(); saveUI(); };
}

/* ================= Settings ================= */
async function renderSettings() {
  const main = $("main");
  const ws = desktop ? await desktop.getSettings() : null;
  if (ui.view !== "settings") return;
  const user = Sync.user();

  const sizeOpts = [["small", "Small (1000 × 680)"], ["medium", "Medium (1280 × 800)"], ["large", "Large (1500 × 940)"], ["maximized", "Maximized"], ["custom", "Custom"]];
  const posOpts = [["center", "Center"], ["top-left", "Top left"], ["top-right", "Top right"], ["bottom-left", "Bottom left"], ["bottom-right", "Bottom right"], ["last", "Remember last position"]];
  const opt = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("");
  const dis = desktop ? "" : "disabled";
  const webNote = desktop ? "" : `<div class="d">Only available in the desktop app.</div>`;

  let account;
  if (!Sync.configured()) {
    account = `
      <div class="set-row"><div><div class="t">Supabase project URL</div><div class="d">Supabase → Project Settings → API</div></div>
        <input class="input" id="sbUrl" placeholder="https://xxxx.supabase.co" value="${esc(syncCfg.url)}"></div>
      <div class="set-row"><div><div class="t">Anon public key</div><div class="d">The "anon" / "publishable" key, not the secret one</div></div>
        <input class="input" id="sbKey" placeholder="eyJhbGciOi…" value="${esc(syncCfg.key)}"></div>
      <div class="set-row"><div class="d">Connect a project to share team categories.</div><button class="btn primary" id="sbConnect">Connect</button></div>`;
  } else if (!user) {
    account = `
      ${desktop ? `<div class="set-row"><div><div class="t">Google</div><div class="d">Fastest way to sign in. Opens your browser.</div></div>
        <button class="btn primary google-btn" id="googleIn">
          <svg width="16" height="16" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          Continue with Google</button></div>` : ""}
      <div class="set-row"><div class="t">Email</div><input class="input" id="authEmail" type="email" placeholder="you@example.com"></div>
      <div class="set-row"><div class="t">Password</div><input class="input" id="authPw" type="password" placeholder="At least 6 characters"></div>
      <div class="set-row"><div class="d">New here? Create an account first.</div>
        <div class="row-actions"><button class="btn" id="signUp">Create account</button><button class="btn primary" id="signIn">Sign in</button></div></div>
      ${BUILTIN ? "" : `<div class="set-row"><div class="d">Connected to ${esc(syncCfg.url.replace(/^https?:\/\//, ""))}</div><button class="btn" id="sbDisconnect">Disconnect project</button></div>`}`;
  } else {
    account = `
      <div class="set-row"><div><div class="t">Signed in as ${esc(user.email)}</div><div class="d">Team categories sync in real time.</div></div>
        <button class="btn" id="signOut">Sign out</button></div>`;
  }

  main.innerHTML = `
    <div class="head"><div class="title" style="cursor:default">Settings</div></div>
    <div class="settings scroll">
      <div class="set-section">
        <span class="panel-title">PROFILE</span>
        <div class="set-card">
          <div class="set-row"><div><div class="t">Nickname</div><div class="d">Everyone in your projects sees this name. Your email stays private – only project leaders can see it.</div></div>
            <input class="input" id="setName" placeholder="e.g. Thomas" maxlength="32" value="${esc(ui.name)}"></div>
        </div>
      </div>

      <div class="set-section">
        <span class="panel-title">APPEARANCE</span>
        <div class="set-card">
          <div class="themes">${THEMES.map(t => `
            <button class="theme-card ${t.id === ui.theme ? "sel" : ""}" data-theme="${t.id}">
              <div class="theme-prev" style="background:${t.prev}"><i></i><i></i></div>
              <span class="theme-name">${t.name}</span>
            </button>`).join("")}</div>
        </div>
      </div>

      <div class="set-section">
        <span class="panel-title">STARTUP</span>
        <div class="set-card">
          <div class="set-row"><div><div class="t">Start Tasky with Windows</div><div class="d">Opens automatically when you sign in to Windows</div>${webNote}</div>
            <button class="toggle ${ws?.autostart ? "on" : ""}" id="autostart" ${dis}></button></div>
        </div>
      </div>

      <div class="set-section">
        <span class="panel-title">WINDOW</span>
        <div class="set-card">
          <div class="set-row"><div><div class="t">Window size on start</div>${webNote}</div>
            <select class="select" id="winSize" ${dis}>${opt(sizeOpts, ws?.size)}</select></div>
          <div class="set-row" id="customRow" style="${ws?.size === "custom" ? "" : "display:none"}"><div class="t">Custom size</div>
            <div class="row-actions"><input class="num" id="winW" type="number" min="860" value="${ws?.width || 1280}"> <span class="count" style="align-self:center">×</span>
            <input class="num" id="winH" type="number" min="560" value="${ws?.height || 800}"></div></div>
          <div class="set-row"><div><div class="t">Position on screen</div>${webNote}</div>
            <select class="select" id="winPos" ${dis}>${opt(posOpts, ws?.position)}</select></div>
          <div class="set-row"><div class="d">Changes are used the next time Tasky starts.</div>
            <button class="btn" id="applyLayout" ${dis}>Apply now</button></div>
        </div>
      </div>

      <div class="set-section" id="set-account">
        <span class="panel-title">ACCOUNT & SYNC</span>
        <div class="set-card">${account}</div>
      </div>

      <div class="set-section">
        <span class="panel-title">ABOUT</span>
        <div class="set-card">
          <div class="set-row">
            <div style="display:flex;align-items:center;gap:14px">
              <img src="../build/icon.png" alt="" width="44" height="44" style="border-radius:10px">
              <div><div class="t">Tasky <span class="count">v${esc(appInfo.version)}</span></div>
              <div class="d">Tasks, notes and daily goals</div></div>
            </div>
          </div>
          <div class="set-row"><div class="t">Credits</div><div class="credit">Made by <b>phenta23</b></div></div>
        </div>
      </div>
    </div>`;

  // profile
  $("setName").oninput = e => { ui.name = e.target.value; saveUI(); };
  $("setName").onchange = async () => {
    if (!Sync.user()) return;
    try {
      await Sync.saveProfile({ nickname: ui.name.trim() || null });
      teams.forEach(c => Sync.setMyName(c.id, myName()).catch(() => {}));
      toast("Nickname saved ✓");
    } catch (e) { toast("Could not save nickname: " + e.message); }
  };

  // theme
  main.querySelectorAll(".theme-card").forEach(b => b.onclick = () => {
    ui.theme = b.dataset.theme; saveUI(); applyTheme();
    main.querySelectorAll(".theme-card").forEach(x => x.classList.toggle("sel", x === b));
  });

  // desktop settings
  if (desktop) {
    $("autostart").onclick = async e => {
      const s = await desktop.setSettings({ autostart: !e.currentTarget.classList.contains("on") });
      $("autostart").classList.toggle("on", s.autostart);
      toast(s.autostart ? "Tasky will start with Windows" : "Autostart turned off");
    };
    $("winSize").onchange = e => {
      desktop.setSettings({ size: e.target.value });
      $("customRow").style.display = e.target.value === "custom" ? "" : "none";
    };
    $("winW").onchange = e => desktop.setSettings({ width: Number(e.target.value) });
    $("winH").onchange = e => desktop.setSettings({ height: Number(e.target.value) });
    $("winPos").onchange = e => desktop.setSettings({ position: e.target.value });
    $("applyLayout").onclick = () => desktop.applyLayout();
  }

  // account
  const busy = async (btn, fn) => {
    btn.disabled = true;
    try { await fn(); } catch (e) { toast(e.message); } finally { btn.disabled = false; }
  };
  if ($("sbConnect")) $("sbConnect").onclick = e => busy(e.currentTarget, async () => {
    const url = $("sbUrl").value.trim(), key = $("sbKey").value.trim();
    if (!/^https:\/\/.+/.test(url) || !key) throw new Error("Please enter the project URL and the anon key.");
    if (!window.supabase) throw new Error("Supabase library missing. Run npm install in the Tasky folder.");
    syncCfg = { url, key }; store(SYNC_KEY, syncCfg);
    Sync.init(url, key); renderSettings();
  });
  if ($("sbDisconnect")) $("sbDisconnect").onclick = () => {
    Sync.stop(); syncCfg = { url: "", key: "" }; store(SYNC_KEY, syncCfg); teams = []; render();
  };
  const creds = () => {
    const email = $("authEmail").value.trim(), pw = $("authPw").value;
    if (!email || pw.length < 6) throw new Error("Enter your email and a password with at least 6 characters.");
    return [email, pw];
  };
  if ($("signIn")) {
    $("signIn").onclick = e => busy(e.currentTarget, async () => { await Sync.signIn(...creds()); toast("Signed in ✓"); });
    $("authPw").onkeydown = e => { if (e.key === "Enter") $("signIn").click(); };
  }
  if ($("signUp")) $("signUp").onclick = e => busy(e.currentTarget, async () => {
    const res = await Sync.signUp(...creds());
    toast(res.session ? "Account created ✓" : "Check your email to confirm your account, then sign in.");
  });
  if ($("googleIn")) $("googleIn").onclick = e => busy(e.currentTarget, async () => {
    toast("Continue in your browser …");
    await Sync.signInWithGoogle(desktop.oauth, appInfo.oauthRedirect);
    toast("Signed in ✓");
  });
  if ($("signOut")) $("signOut").onclick = e => busy(e.currentTarget, async () => { await Sync.signOut(); toast("Signed out"); });
}

/* ================= Start ================= */
applyTheme();
applyWidths();
if (desktop) desktop.info().then(i => { appInfo = i; if (ui.view === "settings") renderSettings(); }).catch(() => {});
if (syncCfg.url && syncCfg.key) Sync.init(syncCfg.url, syncCfg.key);
saveData();   // persist the archive clean-up
render();
