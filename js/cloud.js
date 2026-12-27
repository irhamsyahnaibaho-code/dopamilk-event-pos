// =====================================================================
// CLOUD - sinkron ke Supabase di belakang layar.
// Prinsip: aplikasi TIDAK PERNAH menunggu cloud. Semua data ditulis ke HP dulu
// (store.js), lalu dikirim saat ada sinyal. Kalau offline, antre dan terkirim otomatis.
// =====================================================================
(function () {
  const cfg = window.DOPA_CONFIG || {};
  const Store = window.DopaStore;
  const LS_LASTPULL = "dopa.lastpull.v1";
  const LS_EVERLOGIN = "dopa.everlogin.v1";
  const LS_ADMIN = "dopa.admin.v1";
  // kind di store -> nama tabel di Supabase. admin: hanya untuk akun admin (RLS di server)
  const TABLES = [
    { kind: "event", table: "events" },
    { kind: "item", table: "order_items" },
    // belanja & hitung stok: semua akun tim. settings: server hanya memberi baris yang boleh dibaca,
    // dan hanya admin yang boleh mengirim perubahan (pushAdmin).
    { kind: "purchase", table: "purchases", team: true },
    { kind: "adjust", table: "stock_adjustments", team: true },
    { kind: "setting", table: "settings", team: true, pushAdmin: true },
    { kind: "expense", table: "expenses", team: true }, // beban marketing
    { kind: "po", table: "purchase_orders", team: true }, // bahan yang sedang dipesan
  ];
  const UNSYNCED_KEY = { event: "events", item: "items", purchase: "purchase", adjust: "adjust", setting: "setting", expense: "expense", po: "po" };
  let isAdmin = false;
  try { isAdmin = localStorage.getItem(LS_ADMIN) === "1"; } catch (e) {}
  const PAGE = 1000;
  const CHUNK = 200;

  const enabled = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase && window.supabase.createClient);
  let sb = null;
  let session = null;
  let pushing = false;
  let pulling = false;
  let lastError = null;
  let pushTimer = null;
  let channel = null;
  let rtStatus = "off";
  let rtRetry = null;
  const subs = new Set();
  let lastOkAt = 0; // jam terakhir berhasil cek data ke cloud

  // Permintaan yang menggantung (sinyal putus-sambung, layar terkunci) tidak boleh
  // menahan sinkron selamanya: batasi tiap permintaan maksimal 20 detik.
  function withTimeout(promise, ms) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("Koneksi lambat, dicoba lagi otomatis")), ms || 20000); }),
    ]).finally(() => clearTimeout(timer));
  }
  const pad = (n) => String(n).padStart(2, "0");
  const clock = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); };

  // ---------- status untuk indikator di layar ----------
  function getState() {
    const pending = Store.pendingCount();
    if (!enabled) return { code: "local", label: "Mode lokal", pending, detail: "Supabase belum diisi di js/config.js — data hanya tersimpan di HP ini." };
    if (!session) return { code: "signedout", label: "Login cloud", pending, detail: "Ketuk untuk login agar data masuk ke Supabase." };
    if (pending === 0 && !lastError) return { code: "synced", label: "Tersimpan di cloud", pending, detail: (session.user && session.user.email) + " · " + (rtStatus === "live" ? "live" : "cek otomatis tiap 6 detik") + (lastOkAt ? " · terakhir cek " + clock(lastOkAt) : "") };
    if (lastError || !navigator.onLine) {
      return { code: "offline", label: pending ? "Offline · " + pending + " belum terkirim" : "Offline", pending, detail: lastError ? String(lastError.message || lastError) : "Tidak ada sinyal. Data aman di HP dan terkirim otomatis nanti." };
    }
    return { code: "syncing", label: "Mengirim… (" + pending + ")", pending, detail: "" };
  }

  function notify() {
    const s = getState();
    subs.forEach((fn) => { try { fn(s); } catch (e) { console.error(e); } });
  }

  // ---------- login ----------
  async function init() {
    if (!enabled) { notify(); return; }
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    sb.auth.onAuthStateChange((event, s) => {
      const had = !!session;
      session = s || null;
      // token login diperpanjang otomatis tiap ±1 jam -> sambungan live ikut diperbarui
      if (event === "TOKEN_REFRESHED" && session && sb.realtime && sb.realtime.setAuth) {
        try { sb.realtime.setAuth(session.access_token); } catch (e) {}
      }
      if (session) localStorageSet(LS_EVERLOGIN, "1");
      if (session && !had) afterLogin();
      if (!session && had) { stopRealtime(); }
      notify();
    });
    try {
      const { data } = await sb.auth.getSession();
      session = data && data.session ? data.session : null;
    } catch (e) {
      session = null;
    }
    if (session) { localStorageSet(LS_EVERLOGIN, "1"); afterLogin(); }
    notify();
  }

  function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function localStorageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  async function signIn(email, password) {
    if (!sb) throw new Error("Supabase belum dikonfigurasi.");
    const { data, error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password });
    if (error) throw error;
    session = data.session;
    localStorageSet(LS_EVERLOGIN, "1");
    notify();
    return session;
  }

  async function signOut() {
    if (!sb) return;
    stopRealtime();
    await sb.auth.signOut();
    session = null;
    isAdmin = false;
    localStorageSet(LS_ADMIN, "0");
    notify();
  }

  async function checkAdmin() {
    if (!sb || !session) return false;
    try {
      const { data, error } = await withTimeout(sb.rpc("dopa_is_admin"), 15000);
      if (error) throw error;
      isAdmin = data === true;
    } catch (e) {
      isAdmin = false; // fungsi belum dibuat (migrasi belum dijalankan) atau offline
      if (!navigator.onLine) { try { isAdmin = localStorage.getItem(LS_ADMIN) === "1"; } catch (er) {} }
    }
    localStorageSet(LS_ADMIN, isAdmin ? "1" : "0");
    notify();
    return isAdmin;
  }

  async function afterLogin() {
    await checkAdmin();
    startRealtime();
    syncNow();
  }

  // ---------- kirim (push) ----------
  // Baris pesanan lama (dibuat sebelum ada kolom pembayaran/potongan) dilengkapi nilai bawaan,
  // supaya satu paket kiriman tidak gagal karena ada kolom yang kosong.
  const strip = (row) => {
    const r = Object.assign({}, row);
    delete r._dirty;
    if (r.menu_id !== undefined) {
      if (!r.payment) r.payment = "cash";
      if (r.discount_pct == null) r.discount_pct = 0;
      if (r.discount_amount == null) r.discount_amount = 0;
      if (r.discount_label === undefined) r.discount_label = null;
      if (!r.tipe) r.tipe = "jual";
      ["penerima", "catatan", "ref"].forEach((k) => { if (r[k] === undefined) r[k] = null; });
    }
    return r;
  };

  async function pushKind(kind, table, rows) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = rows.slice(i, i + CHUNK);
      const snapshot = part.map((r) => ({ id: r.id, updated_at: r.updated_at }));
      const { data, error } = await withTimeout(sb.from(table).upsert(part.map(strip), { onConflict: "id" }).select());
      if (error) throw error;
      Store.applyPushResult(kind, snapshot, data || []);
    }
  }

  async function push() {
    if (!sb || !session || pushing) return;
    pushing = true;
    try {
      const un = Store.unsynced();
      for (const t of TABLES) {
        if (t.pushAdmin && !isAdmin) continue;
        const rows = un[UNSYNCED_KEY[t.kind]] || [];
        if (rows.length) await pushKind(t.kind, t.table, rows);
      }
      lastError = null;
    } catch (e) {
      lastError = e;
    } finally {
      pushing = false;
      notify();
    }
    // ada perubahan baru selama pengiriman? kirim lagi
    if (!lastError && Store.pendingCount() > 0) schedulePush(400);
  }

  function schedulePush(delay) {
    if (!enabled) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, delay == null ? 300 : delay);
  }

  // ---------- ambil (pull) - hanya yang berubah sejak terakhir ----------
  async function pullTable(kind, table, since) {
    let from = 0;
    let maxSeen = null;
    for (;;) {
      const { data, error } = await withTimeout(sb.from(table).select("*").gt("updated_at", since).order("updated_at", { ascending: true }).range(from, from + PAGE - 1));
      if (error) throw error;
      if (!data || !data.length) break;
      Store.mergeRemoteMany(kind, data);
      maxSeen = data[data.length - 1].updated_at;
      if (data.length < PAGE) break;
      from += PAGE;
    }
    return maxSeen;
  }

  async function pull() {
    if (!sb || !session || pulling) return;
    pulling = true;
    try {
      // tiap tabel punya penanda "terakhir diambil" sendiri
      const legacy = localStorageGet(LS_LASTPULL);
      for (const t of TABLES) {
        const key = LS_LASTPULL + "." + t.table;
        const since = localStorageGet(key) || (!t.team && legacy) || "1970-01-01T00:00:00Z";
        const seen = await pullTable(t.kind, t.table, since);
        // mundur 5 detik sebagai pengaman
        if (seen) localStorageSet(key, new Date(Date.parse(seen) - 5000).toISOString());
      }
      lastError = null;
      lastOkAt = Date.now();
    } catch (e) {
      lastError = e;
    } finally {
      pulling = false;
      notify();
    }
  }

  async function syncNow() {
    if (!enabled) return;
    if (!sb || !session) { notify(); return; }
    await push();
    await pull();
    await push();
  }

  // ---------- realtime (HP kasir lain langsung kelihatan) ----------
  async function startRealtime() {
    if (!sb || channel || !session) return;
    try { await sb.realtime.setAuth(session.access_token); } catch (e) {}
    if (channel || !session) return;
    channel = sb
      .channel("dopa-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_items" }, (p) => p.new && p.new.id && Store.mergeRemote("item", p.new))
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, (p) => p.new && p.new.id && Store.mergeRemote("event", p.new));
    {
      TABLES.filter((t) => t.team).forEach((t) => {
        channel.on("postgres_changes", { event: "*", schema: "public", table: t.table }, (p) => p.new && p.new.id && Store.mergeRemote(t.kind, p.new));
      });
    }
    const mine = channel;
    channel.subscribe((status) => {
        if (channel !== mine) return; // sambungan ini sudah diganti atau ditutup sengaja
        if (status === "SUBSCRIBED") { rtStatus = "live"; notify(); pull(); return; } // kejar yang terlewat saat koneksi putus
        rtStatus = "off";
        notify();
        // gagal/terputus -> pasang ulang. Sambil menunggu, pengecekan berkala (polling) tetap jalan.
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          stopRealtime();
          clearTimeout(rtRetry);
          rtRetry = setTimeout(() => { if (session) startRealtime(); }, 5000);
        }
      });
  }

  function stopRealtime() {
    clearTimeout(rtRetry);
    const old = channel;
    channel = null; // dikosongkan dulu supaya penutupan tidak memanggil dirinya sendiri terus-menerus
    if (sb && old) { try { sb.removeChannel(old); } catch (e) {} }
    rtStatus = "off";
  }

  // ---------- pemicu otomatis ----------
  if (enabled) {
    // sambungan live sering putus diam-diam saat HP tidur / pindah jaringan -> pasang ulang
    const reviveRealtime = () => { if (session && rtStatus !== "live") { stopRealtime(); startRealtime(); } };
    window.addEventListener("online", () => { notify(); reviveRealtime(); syncNow(); });
    window.addEventListener("offline", notify);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { reviveRealtime(); syncNow(); } });
    setInterval(() => { if (session && navigator.onLine && (Store.pendingCount() > 0 || lastError)) syncNow(); }, 20000);
    // Jaring pengaman "live": kalau realtime telat/putus, ambil perubahan terbaru tiap 6 detik
    // (hanya saat layar terlihat; query-nya ringan karena hanya yang berubah).
    setInterval(() => {
      if (session && navigator.onLine && document.visibilityState === "visible" && !pushing) pull();
      // pengaman: kalau lama tidak ada cek yang berhasil, pasang ulang sambungan live
      if (session && navigator.onLine && lastOkAt && Date.now() - lastOkAt > 45000) reviveRealtime();
    }, 6000);
    Store.onChange(() => { schedulePush(); notify(); });
  } else {
    Store.onChange(notify);
  }

  window.DopaCloud = {
    enabled,
    init,
    signIn,
    signOut,
    syncNow,
    getState,
    hasSession: () => !!session,
    ready: () => lastOkAt > 0, // data dari cloud sudah pernah terambil lengkap di sesi ini
    // admin = boleh lihat keuangan, stok, belanja. Mode lokal (tanpa Supabase) dianggap admin.
    isAdmin: () => (!enabled ? true : !!session && isAdmin),
    // tim: semua akun login boleh buka Stok & Belanja
    canStock: () => (!enabled ? true : !!session),
    checkAdmin,
    everLoggedIn: () => localStorageGet(LS_EVERLOGIN) === "1",
    email: () => (session && session.user && session.user.email) || "",
    onState: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  };
})();
