// Tasky – Supabase sync for team categories
const Sync = (() => {
  let sb = null;
  let user = null;
  let channel = null;
  let changeTimer = null;
  let presenceCh = null;
  let presenceMeta = null;
  const listeners = { auth: [], change: [] };
  const emit = ev => listeners[ev].forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  const check = ({ data, error }) => { if (error) throw error; return data; };
  const ARCHIVE_DAYS = 30;

  function init(url, key) {
    stop();
    if (!url || !key || !window.supabase) return false;
    try {
      sb = window.supabase.createClient(url.trim(), key.trim(), {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: "tasky-auth", flowType: "pkce", detectSessionInUrl: false }
      });
    } catch (e) {
      console.error(e); sb = null; return false;
    }
    sb.auth.onAuthStateChange((_event, session) => {
      const next = session?.user || null;
      const changed = (next?.id || null) !== (user?.id || null);
      user = next;
      if (changed) {
        user ? subscribe() : unsubscribe();
        setTimeout(() => emit("auth"), 0);   // run outside the auth callback
      }
    });
    return true;
  }

  function stop() {
    if (presenceCh && sb) sb.removeChannel(presenceCh);
    presenceCh = null;
    unsubscribe();
    sb = null;
    if (user) { user = null; emit("auth"); }
  }

  function subscribe() {
    unsubscribe();
    if (!sb) return;
    const onChange = () => {
      clearTimeout(changeTimer);
      changeTimer = setTimeout(() => emit("change"), 250);
    };
    channel = sb.channel("tasky-team")
      .on("postgres_changes", { event: "*", schema: "public", table: "team_tasks" }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "team_categories" }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "team_members" }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, onChange)
      .subscribe();
  }
  function unsubscribe() {
    if (channel && sb) sb.removeChannel(channel);
    channel = null;
  }

  return {
    init, stop, ARCHIVE_DAYS,
    on: (ev, fn) => listeners[ev].push(fn),
    configured: () => !!sb,
    user: () => user,

    // ---------- auth ----------
    async signIn(email, password) { check(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password) { return check(await sb.auth.signUp({ email, password })); },
    async signOut() { if (sb) await sb.auth.signOut(); },
    async signInWithGoogle(openAndWaitForCode, redirectTo) {
      const data = check(await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } }
      }));
      const code = await openAndWaitForCode(data.url);
      check(await sb.auth.exchangeCodeForSession(code));
    },

    // ---------- categories ----------
    async loadTeams() {
      return check(await sb.from("team_categories")
        .select("id,name,color,invite_code,view_code,owner_id,created_at,deleted_at,team_members(user_id,display_name,role),team_tasks(id,text,done,notes,created_at,position,updated_by,updated_at,parent_id,color,pinned),team_invites(email,role)")
        .order("created_at"));
    },
    async acceptInvites(name) { return check(await sb.rpc("accept_invites", { p_name: name || "" })); },
    async purgeArchive() {
      const cutoff = new Date(Date.now() - ARCHIVE_DAYS * 864e5).toISOString();
      check(await sb.from("team_categories").delete().eq("owner_id", user.id).lt("deleted_at", cutoff));
    },
    async createTeam(name, color, displayName) {
      const row = check(await sb.from("team_categories").insert({ name, color }).select("id").single());
      if (displayName) await this.setMyName(row.id, displayName);
      return row.id;
    },
    async joinTeam(code, displayName) {
      return check(await sb.rpc("join_team", { p_code: code, p_name: displayName || "" }));
    },
    async setMyName(categoryId, name) {
      check(await sb.rpc("set_my_name", { p_category: categoryId, p_name: name }));
    },
    async setMemberRole(categoryId, userId, role) {
      check(await sb.rpc("set_member_role", { p_category: categoryId, p_user: userId, p_role: role }));
    },
    async removeMember(categoryId, userId) {
      check(await sb.rpc("remove_member", { p_category: categoryId, p_user: userId }));
    },
    async updateTeam(id, patch) { check(await sb.from("team_categories").update(patch).eq("id", id)); },
    async archiveTeam(id) { await this.updateTeam(id, { deleted_at: new Date().toISOString() }); },
    async restoreTeam(id) { await this.updateTeam(id, { deleted_at: null }); },
    async deleteTeam(id) { check(await sb.from("team_categories").delete().eq("id", id)); },
    async leaveTeam(id) { await this.removeMember(id, user.id); },

    // ---------- invites ----------
    async invite(categoryId, email, role = "contributor") {
      check(await sb.from("team_invites").upsert({ category_id: categoryId, email: email.trim().toLowerCase(), role }));
    },
    async uninvite(categoryId, email) {
      check(await sb.from("team_invites").delete().eq("category_id", categoryId).eq("email", email));
    },

    // ---------- profiles (nickname + picture, never the email) ----------
    async loadProfiles(ids) {
      if (!ids.length) return [];
      return check(await sb.from("profiles").select("id,nickname,avatar_url").in("id", ids));
    },
    async myProfile() {
      return check(await sb.from("profiles").select("id,nickname,avatar_url").eq("id", user.id).maybeSingle());
    },
    async saveProfile(patch) {
      check(await sb.from("profiles").upsert({ id: user.id, ...patch, updated_at: new Date().toISOString() }));
    },
    async memberEmails(categoryId) {      // leader only (checked by the database)
      return check(await sb.rpc("get_member_emails", { p_category: categoryId }));
    },

    // ---------- live presence: who is where in a project ----------
    joinPresence(categoryId, meta, onSync, onBroadcast) {
      this.leavePresence();
      if (!sb || !user) return;
      presenceMeta = meta;
      presenceCh = sb.channel("presence:" + categoryId, { config: { presence: { key: user.id }, broadcast: { self: false } } });
      presenceCh.on("presence", { event: "sync" }, () => onSync(presenceCh ? presenceCh.presenceState() : {}));
      // instant edits from teammates (text, notes, done) – faster than waiting for the database
      presenceCh.on("broadcast", { event: "task" }, ({ payload }) => onBroadcast && onBroadcast(payload));
      presenceCh.subscribe(st => { if (st === "SUBSCRIBED" && presenceCh) presenceCh.track(presenceMeta); });
    },
    broadcastTask(payload) {
      if (presenceCh) presenceCh.send({ type: "broadcast", event: "task", payload }).catch(() => {});
    },
    updatePresence(meta) {
      presenceMeta = meta;
      if (presenceCh) presenceCh.track(meta).catch(() => {});
    },
    leavePresence() {
      if (presenceCh && sb) { try { presenceCh.untrack(); } catch {} sb.removeChannel(presenceCh); }
      presenceCh = null;
    },

    // ---------- tasks ----------
    async addTask(categoryId, text, position = 0, parentId = null) {
      return check(await sb.from("team_tasks").insert({ category_id: categoryId, text, position, parent_id: parentId })
        .select("id,text,done,notes,created_at,position,parent_id").single());
    },
    async restoreTasks(categoryId, tasks) {        // undo a delete (same ids, notes and order)
      check(await sb.from("team_tasks").insert(tasks.map(t => ({
        id: t.id, category_id: categoryId, text: t.text, done: t.done, notes: t.notes || "",
        position: t.position ?? 0, parent_id: t.parentId || null, color: t.color || null, pinned: !!t.pinned }))));
    },
    async updateTask(id, patch) {
      check(await sb.from("team_tasks").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
    },
    async reorderTasks(categoryId, ids) {
      check(await sb.rpc("reorder_tasks", { p_category: categoryId, p_ids: ids }));
    },
    async deleteTask(id) { check(await sb.from("team_tasks").delete().eq("id", id)); }
  };
})();
