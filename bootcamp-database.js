const BootcampDatabase = (() => {
  const url = document.querySelector('meta[name="pnu-supabase-url"]')?.content.trim();
  const key = document.querySelector('meta[name="pnu-supabase-publishable-key"]')?.content.trim();
  if (!url || !key || location.protocol === "file:") return null;

  let client;
  let activationClient;
  function database() {
    client ||= window.supabase.createClient(url, key, {
      auth: { storageKey: "pnu-bootcamp-auth-v1", detectSessionInUrl: false }
    });
    return client;
  }

  async function result(request) {
    const { data, error } = await request;
    if (error) throw error;
    return data;
  }

  async function session() {
    return (await result(database().auth.getSession())).session;
  }

  function signIn(email, password) {
    return result(database().auth.signInWithPassword({ email, password }));
  }

  function readActivationToken() {
    const token = new URLSearchParams(location.hash.slice(1)).get("faculty-invite");
    if (token) history.replaceState(null, "", location.pathname + location.search);
    return token;
  }

  async function activate(token, password) {
    activationClient ||= window.supabase.createClient(url, key, {
      auth: { storageKey: "pnu-bootcamp-activation", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    let { session } = await result(activationClient.auth.getSession());
    if (!session) {
      ({ session } = await result(activationClient.auth.verifyOtp({ token_hash: token, type: "invite" })));
    }
    if (!session?.user.email || !await result(activationClient.rpc("pnu_bootcamp_can_access"))) {
      throw new Error("Faculty access is required");
    }
    await result(activationClient.auth.updateUser({ password }));
    await signIn(session.user.email, password);
    await activationClient.auth.signOut({ scope: "local" });
    activationClient = null;
  }

  function signOut() {
    return result(database().auth.signOut({ scope: "local" }));
  }

  function onSignOut(callback) {
    database().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") callback();
    });
  }

  function canAccess() {
    return result(database().rpc("pnu_bootcamp_can_access"));
  }

  async function loadStudents(workspace) {
    const table = workspace === "demo" ? "pnu_bootcamp_demo_students" : "pnu_bootcamp_students";
    const pageSize = 200;
    const rows = [];
    let lastId = "";
    while (true) {
      const page = await result(database().from(table)
        .select("id,record,revision,created_at").gt("id", lastId).order("id").limit(pageSize));
      rows.push(...page);
      if (page.length < pageSize) break;
      lastId = page.at(-1).id;
    }
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  }

  function saveStudents(workspace, changes) {
    const rpc = workspace === "demo" ? "pnu_bootcamp_save_demo_students" : "pnu_bootcamp_save_students";
    return result(database().rpc(rpc, { changes }));
  }

  function deleteDemoStudents() {
    return result(database().from("pnu_bootcamp_demo_students").delete().neq("id", ""));
  }

  return { session, signIn, readActivationToken, activate, signOut, onSignOut, canAccess, loadStudents, saveStudents, deleteDemoStudents };
})();
