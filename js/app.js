// =====================================================================
// APP - semua logika layar
// =====================================================================
(function () {
  const U = window.DopaUtil;
  const Store = window.DopaStore;
  const Cloud = window.DopaCloud;
  const M = window.DOPA_MASTER;
  const CFG = window.DOPA_CONFIG || {};
  let MENU_BY_ID = {}; // menu sesi yang sedang dibuka (harga mengikuti daftar harga sesi)

  const $ = (id) => document.getElementById(id);
  const el = {
    header: $("header"), btnBack: $("btnBack"), tbTitle: $("tbTitle"), tbSub: $("tbSub"), syncPill: $("syncPill"),
    clockTime: $("clockTime"), clockDate: $("clockDate"),
    totals: $("totals"), totCups: $("totCups"), totRev: $("totRev"), paySum: $("paySum"), rkPay: $("rkPay"), rkDisc: $("rkDisc"),
    viewEvents: $("viewEvents"), viewOrder: $("viewOrder"),
    inpName: $("inpEventName"), inpDate: $("inpEventDate"), btnCreate: $("btnCreate"),
    kindSeg: $("kindSeg"), fldLocation: $("fldLocation"), selLocation: $("selLocation"), fldName: $("fldName"), lblName: $("lblName"),
    selTier: $("selTier"), kindFilter: $("kindFilter"), btnAdmin: $("btnAdmin"),
    eventList: $("eventList"), eventEmpty: $("eventEmpty"), accountBox: $("accountBox"),
    closedBanner: $("closedBanner"), btnReopen: $("btnReopen"), menuGrid: $("menuGrid"),
    bottomBar: $("bottomBar"), btnHistory: $("btnHistory"), histBadge: $("histBadge"), btnRekap: $("btnRekap"),
    toast: $("toast"),
    sideList: $("sideList"), sideSummary: $("sideSummary"), chkSideVoided: $("chkSideVoided"), btnSideAll: $("btnSideAll"), btnSideRekap: $("btnSideRekap"),
    modalHistory: $("modalHistory"), histList: $("histList"), histSummary: $("histSummary"), chkVoided: $("chkVoided"),
    modalRekap: $("modalRekap"), rekapEvent: $("rekapEvent"), rkCups: $("rkCups"), rkRev: $("rkRev"), rkMeta: $("rkMeta"),
    rkBody: $("rkBody"), rkFoot: $("rkFoot"), btnPdf: $("btnPdf"), btnClose: $("btnClose"),
    modalLogin: $("modalLogin"), loginForm: $("loginForm"), inpEmail: $("inpEmail"), inpPass: $("inpPass"), loginErr: $("loginErr"), btnLogin: $("btnLogin"),
  };

  const PSync = window.DopaPndiSync; // sesi "Pesanan PNDI" dikelola otomatis, hanya bisa dilihat di sini
  let currentId = null; // id event yang sedang dibuka (null = layar daftar event)
  let lastCups = null;
  let lastRev = null;

  // ---------------------------------------------------------------
  // Tinggi header -> variabel CSS (dipakai panel samping & kolom sticky)
  // ---------------------------------------------------------------
  function syncTopHeight() {
    const root = document.documentElement.style;
    root.setProperty("--top-h", el.header.offsetHeight + "px");
    root.setProperty("--bottom-h", el.bottomBar.offsetHeight + "px");
  }
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(syncTopHeight);
    ro.observe(el.header);
    ro.observe(el.bottomBar);
  }
  window.addEventListener("resize", syncTopHeight);
  syncTopHeight();

  // ---------------------------------------------------------------
  // Metode pembayaran aktif (diingat per perangkat). Tiap tap menu dicatat dengan
  // metode yang sedang aktif; bisa diganti per baris di Riwayat.
  // ---------------------------------------------------------------
  const PAY_LABEL = Object.fromEntries(M.PAYMENTS.map((p) => [p.id, p.label]));
  const paysNow = () => M.paysFor(currentId ? M.kindOf(Store.getEvent(currentId)) : "event");
  const LS_PAY = "dopa.pay.v1";
  let payMode = "cash";
  try { payMode = localStorage.getItem(LS_PAY) === "qris" ? "qris" : "cash"; } catch (e) {}

  function renderPayToggle() {
    const list = paysNow();
    if (!list.some((p) => p.id === payMode)) payMode = "cash"; // mis. pindah dari outlet ke event
    document.querySelectorAll(".pay-toggle").forEach((r) => {
      r.classList.toggle("pay-4", list.length > 2);
      r.innerHTML = list.map((p) => '<button type="button" class="pay-btn" data-pay="' + p.id + '">' + U.esc(p.short || p.label) + "</button>").join("");
    });
    document.body.dataset.paymode = payMode;
    document.querySelectorAll(".pay-btn").forEach((b) => {
      const on = b.dataset.pay === payMode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".pay-btn");
    if (!b) return;
    payMode = b.dataset.pay;
    try { localStorage.setItem(LS_PAY, payMode); } catch (err) {}
    renderPayToggle();
    vibrate(12);
  });
  renderPayToggle();

  // ---------------------------------------------------------------
  // Potongan / voucher untuk tap BERIKUTNYA. Bawaan: sekali pakai (otomatis kembali ke
  // "Normal" setelah satu tap) supaya tidak lupa dimatikan. Tombol "Sekali/Terus" mengubahnya
  // untuk acara yang semua pembelinya dapat potongan. Tidak disimpan: buka ulang = Normal.
  // ---------------------------------------------------------------
  const PROMOS = (M.PROMOS || []).filter((p) => p && p.percent > 0);
  let promo = null;          // { id, label, percent } | null
  let promoSticky = false;

  function renderPromo() {
    const chips = [];
    chips.push('<button type="button" class="promo-chip' + (!promo ? " active" : "") + '" data-promo="none">Normal</button>');
    PROMOS.forEach((p) => {
      chips.push('<button type="button" class="promo-chip' + (promo && promo.id === p.id ? " active" : "") + '" data-promo="' + U.esc(p.id) + '">' + U.esc(p.label) + "</button>");
    });
    const custom = promo && promo.id === "custom";
    chips.push('<button type="button" class="promo-chip' + (custom ? " active" : "") + '" data-promo="custom">' + (custom ? U.esc(promo.label) : "Lainnya") + "</button>");
    chips.push('<button type="button" class="promo-chip promo-sticky' + (promoSticky ? " active" : "") + '" data-promo="sticky" aria-pressed="' + promoSticky + '" title="Sekali: potongan hangus setelah 1 tap. Terus: tetap aktif sampai diganti.">' + (promoSticky ? '<span class="lbl-s">Terus</span><span class="lbl-l">Mode: terus aktif (ketuk untuk sekali pakai)</span>' : '<span class="lbl-s">Sekali</span><span class="lbl-l">Mode: sekali pakai (ketuk untuk terus aktif)</span>') + "</button>");
    document.querySelectorAll("[data-promo-root]").forEach((r) => { r.innerHTML = chips.join(""); });
    const pb = document.getElementById("btnPromo");
    if (pb) {
      pb.textContent = promo ? "✓ " + promo.label + (promoSticky ? " · terus" : "") : "Promo";
      pb.classList.toggle("active", !!promo);
    }
  }
  document.getElementById("btnPromo").addEventListener("click", () => openModal(document.getElementById("modalPromo")));
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-promo]");
    if (!b) return;
    const k = b.dataset.promo;
    const inSheet = !!b.closest("#modalPromo"); // dicek sebelum tombol digambar ulang
    if (k !== "sticky" && prog) setProg(null);
    if (k === "sticky") promoSticky = !promoSticky;
    else if (k === "none") promo = null;
    else if (k === "custom") {
      const v = window.prompt("Potongan berapa persen? (1-100)", "10");
      const n = Math.round(Number(String(v || "").replace(",", ".").replace("%", "")));
      if (v === null) return;
      if (!(n >= 1 && n <= 100)) { showToast({ msg: "Isi angka 1 sampai 100.", isErr: true, ms: 3000 }); return; }
      promo = { id: "custom", label: "Diskon " + n + "%", percent: n };
    } else {
      const p = PROMOS.find((x) => x.id === k);
      promo = p && !(promo && promo.id === p.id) ? { id: p.id, label: p.label, percent: p.percent } : null; // ketuk lagi = matikan
    }
    renderPromo();
    vibrate(12);
    // di HP: setelah memilih potongan, lembar pilihan langsung tertutup
    const mp = document.getElementById("modalPromo");
    if (k !== "sticky" && inSheet) closeModal(mp);
  });
  renderPromo();

  // ---------------------------------------------------------------
  // Privilege & cup gratis. prog = mode untuk tap berikutnya:
  // { tipe, penerima, catatan, harga, left, take } ; left = sisa cup, take() = urusan ke PNDI
  // ---------------------------------------------------------------
  const PG = window.DopaProg;
  const Pndi = window.DopaPndi;
  const PLABEL = M.PROGRAM.LABEL;
  const DAY = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const dayOf = (iso) => { const d = new Date(iso); return DAY[d.getDay()] + " " + d.getDate() + "/" + (d.getMonth() + 1); };
  let prog = null;
  let progTab = "fitri";
  let pndiData = null;   // hasil terakhir dari Dashboard PNDI
  let pndiErr = null;
  let pndiBusy = false;
  let tapBusy = false;   // mencegah tap dobel saat menunggu PNDI

  function setProg(p) {
    prog = p;
    if (p) { promo = null; renderPromo(); }
    const bar = $("modeBar");
    bar.classList.toggle("hidden", !p);
    document.body.classList.toggle("mode-reg", !!p && (p.tipe === "fitri" || p.tipe === "musyrif"));
    if (!p) return;
    $("modeTitle").textContent = PLABEL[p.tipe] + (p.tipe === "fitri" ? "" : ": " + p.penerima);
    $("modeSub").textContent = (p.harga ? U.rupiah(p.harga) + " per cup" : "Gratis") +
      (p.tipe === "fitri" || p.tipe === "musyrif" ? ", ukuran Reguler" : "") + " · tap menunya, sisa " + p.left + " cup";
  }
  $("btnModeOff").addEventListener("click", () => setProg(null));

  function startProg(p) {
    if (isClosed()) { showToast({ msg: "Sesi ini sudah ditutup. Buka kembali dulu.", isErr: true }); return; }
    setProg(p);
    closeModal($("modalProg"));
    vibrate(12);
  }

  function qtyField(id) {
    return '<label class="field prog-qty"><span>Jumlah cup</span><input id="' + id + '" type="number" min="1" max="50" step="1" value="1" inputmode="numeric"></label>';
  }
  const qtyOf = (id) => Math.min(50, Math.max(1, Math.round(Number($(id).value) || 1)));

  function renderProg() {
    document.querySelectorAll("#progTabs [data-pt]").forEach((b) => {
      const on = b.dataset.pt === progTab;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const box = $("progBody");
    if (progTab === "fitri") {
      const used = PG.fitriUsed();
      const left = PG.fitriLeft();
      box.innerHTML = "<p>Untuk Fitri sebagai tim outlet: 1 cup gratis per pekan, semua varian ukuran Reguler. Pekan dihitung Senin sampai Minggu.</p>" +
        '<div class="prog-status ' + (left ? "ok" : "no") + '">' + (left ? "Pekan ini belum diambil" : "Pekan ini sudah diambil: " + used.map((i) => U.esc(i.menu_name) + ", " + dayOf(i.created_at)).join("; ")) + "</div>" +
        '<button type="button" class="btn btn-primary btn-big" data-pg="fitri"' + (left ? "" : " disabled") + ">Pakai privilege tim outlet</button>";
    } else if (progTab === "fams") {
      box.innerHTML = "<p>Harga khusus <b>" + U.rupiah(M.PROGRAM.FAMS_HARGA) + "</b> untuk semua varian, Reguler maupun Large. Isi jumlah cup, lalu pilih namanya.</p>" + qtyField("famsQty") +
        '<div class="fams-grid">' + M.PROGRAM.FAMS.map((n) => {
          const c = PG.famsWeek(n).length;
          return '<button type="button" class="fams-btn" data-pg="fams" data-name="' + U.esc(n) + '"><b>' + U.esc(n) + "</b><small>" + (c ? c + " cup pekan ini" : "belum ambil pekan ini") + "</small></button>";
        }).join("") + "</div>";
    } else if (progTab === "marketing") {
      const keepN = $("mkName") ? $("mkName").value : "", keepW = $("mkWhy") ? $("mkWhy").value : "";
      box.innerHTML = "<p>Cup gratis untuk influencer, sampel, atau kerja sama. Tidak dihitung sebagai penjualan, dan biayanya masuk beban marketing.</p>" +
        '<label class="field"><span>Nama penerima</span><input id="mkName" type="text" maxlength="60" placeholder="mis. @kulinerjogja" value="' + U.esc(keepN) + '"></label>' +
        '<label class="field"><span>Keperluan (opsional)</span><input id="mkWhy" type="text" maxlength="100" placeholder="mis. review Reels" value="' + U.esc(keepW) + '"></label>' + qtyField("mkQty") +
        '<button type="button" class="btn btn-primary btn-big" data-pg="marketing">Lanjut pilih menu</button>' +
        '<p class="muted">Biaya berupa uang, seperti iklan atau endorse, dicatat di Admin &gt; Program.</p>';
    } else renderMusyrif(box);
  }

  function renderMusyrif(box) {
    const q = $("msQ") ? $("msQ").value : "";
    let html = "<p>1 cup Reguler gratis tiap 7 cup terjual. Reward-nya dihitung otomatis dari pesanan di Dashboard PNDI.</p>";
    if (pndiBusy) html += '<div class="prog-status">Mengambil data dari Dashboard PNDI…</div>';
    else if (pndiErr) {
      html += '<div class="prog-status no">' + U.esc(pndiErr.message) + "</div>" +
        (pndiErr.code === "login" ? '<a class="btn btn-ghost btn-block" href="../dopamilk-dashboard/mitra.html">Buka Dashboard PNDI</a>' : "") +
        '<button type="button" class="btn btn-primary btn-big" data-pg="reload">Coba lagi</button>';
    } else if (pndiData) {
      html += '<label class="field"><span>Cari nama, halaqoh, atau kode voucher</span><input id="msQ" type="text" autocomplete="off" value="' + U.esc(q) + '"></label><div id="msList"></div>' +
        '<button type="button" class="btn btn-ghost btn-block" data-pg="reload">Perbarui daftar</button>';
    }
    box.innerHTML = html;
    if ($("msList")) {
      drawMusyrifList();
      $("msQ").addEventListener("input", drawMusyrifList);
    }
  }
  function drawMusyrifList() {
    const q = $("msQ").value.trim().toLowerCase();
    const hit = (...a) => !q || a.join(" ").toLowerCase().includes(q);
    const who = (r) => "Gel " + U.esc(r.gelombang) + " · Halaqoh " + U.esc(r.halaqoh);
    const rw = pndiData.reward.map((r, i) => ({ r, i })).filter(({ r }) => hit(r.musyrif, r.halaqoh, "gel " + r.gelombang));
    const vc = pndiData.voucher.map((v, i) => ({ v, i })).filter(({ v }) => hit(v.kode_voucher, v.info.musyrif, v.info.halaqoh));
    $("msList").innerHTML = "<h3>Reward yang bisa diambil</h3>" +
      (rw.length ? rw.map(({ r, i }) => '<div class="ms-row"><div><b>' + U.esc(r.musyrif) + "</b><small>" + who(r) + " · " + r.total_cup + " cup terjual</small></div>" +
        '<span class="ms-n">' + r.reward_sisa + ' cup</span><div class="ms-act"><button type="button" class="btn btn-primary" data-pg="klaim" data-i="' + i + '">Ambil 1 cup</button>' +
        '<button type="button" class="btn btn-ghost" data-pg="voucher" data-i="' + i + '">Jadikan voucher</button></div></div>').join("") : '<p class="muted">Tidak ada reward yang cocok.</p>') +
      "<h3>Voucher yang masih berlaku</h3>" +
      (vc.length ? vc.map(({ v, i }) => '<div class="ms-row"><div><b>' + U.esc(v.kode_voucher) + "</b><small>" + U.esc(v.info.musyrif || "Musyrif") + (v.berlaku_sampai ? " · sampai " + U.esc(U.fmtDateShort(U.parseYMD(String(v.berlaku_sampai).slice(0, 10)))) : "") + "</small></div>" +
        '<span class="ms-n">' + v.jumlah_cup + ' cup</span><div class="ms-act"><button type="button" class="btn btn-primary" data-pg="tukar" data-i="' + i + '">Tukar 1 cup</button></div></div>').join("") : '<p class="muted">Tidak ada voucher yang cocok.</p>');
  }
  async function loadPndi() {
    if (pndiBusy) return;
    pndiBusy = true; pndiErr = null;
    if (progTab === "musyrif") renderProg();
    try { pndiData = await Pndi.load(); } catch (e) { pndiErr = e; }
    pndiBusy = false;
    if (progTab === "musyrif") renderProg();
  }

  function openProg() {
    renderProg();
    openModal($("modalProg"));
    if (progTab === "musyrif") loadPndi();
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-open-prog]")) openProg(); });
  $("progTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pt]");
    if (!b) return;
    progTab = b.dataset.pt;
    renderProg();
    if (progTab === "musyrif") loadPndi();
  });
  $("progBody").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-pg]");
    if (!b || b.disabled) return;
    const act = b.dataset.pg;
    if (act === "reload") loadPndi();
    else if (act === "fitri") startProg({ tipe: "fitri", penerima: "Fitri", harga: 0, left: 1 });
    else if (act === "fams") startProg({ tipe: "fams", penerima: b.dataset.name, harga: M.PROGRAM.FAMS_HARGA, left: qtyOf("famsQty") });
    else if (act === "marketing") {
      const n = $("mkName").value.trim();
      if (!n) { $("mkName").focus(); showToast({ msg: "Isi dulu nama penerimanya.", isErr: true, ms: 2500 }); return; }
      startProg({ tipe: "marketing", penerima: n, catatan: $("mkWhy").value.trim() || null, harga: 0, left: qtyOf("mkQty") });
      $("mkName").value = ""; $("mkWhy").value = "";
    } else if (act === "klaim") {
      const r = pndiData.reward[b.dataset.i];
      startProg({ tipe: "musyrif", penerima: r.musyrif, catatan: "Gel " + r.gelombang + ", halaqoh " + r.halaqoh, harga: 0, left: 1, take: () => Pndi.klaim(r) });
    } else if (act === "tukar") {
      const v = pndiData.voucher[b.dataset.i];
      startProg({ tipe: "musyrif", penerima: v.info.musyrif || "Musyrif", catatan: "Voucher " + v.kode_voucher, harga: 0, left: 1, take: () => Pndi.tukar(v) });
    } else if (act === "voucher") {
      const r = pndiData.reward[b.dataset.i];
      if (!confirm("Simpan " + r.reward_sisa + " cup reward " + r.musyrif + " jadi voucher yang berlaku 1 bulan?")) return;
      b.disabled = true;
      try {
        const v = await Pndi.jadikanVoucher(r);
        await loadPndi();
        alert("Voucher untuk " + r.musyrif + ":\n\n" + v.kode.join("\n") + "\n\nBerlaku sampai " + U.fmtDateLong(U.parseYMD(v.until)) + ".\nSampaikan kodenya ke musyrif/ah.");
      } catch (err) { b.disabled = false; showToast({ msg: err.message, isErr: true, ms: 6000 }); }
    }
  });

  // membatalkan pesanan; reward musyrif dikembalikan dulu ke Dashboard PNDI
  async function voidIt(it) {
    if (Store.tipeOf(it) === "musyrif" && it.ref) {
      if (tapBusy) return false;
      tapBusy = true;
      try { await Pndi.batal(it.ref); } catch (err) {
        showToast({ msg: "Belum dibatalkan. " + err.message, isErr: true, ms: 6000 });
        return false;
      } finally { tapBusy = false; }
    }
    Store.voidItem(it.id);
    return true;
  }
  function restoreIt(it) {
    if (Store.tipeOf(it) === "musyrif") { showToast({ msg: "Reward-nya sudah dikembalikan. Catat ulang lewat tombol Privilege.", isErr: true }); return; }
    if (Store.tipeOf(it) === "fitri" && PG.fitriUsed(it.created_at).length >= M.PROGRAM.FITRI_PER_PEKAN) {
      showToast({ msg: "Privilege tim outlet (Fitri) di pekan itu sudah dipakai.", isErr: true });
      return;
    }
    Store.restoreItem(it.id);
  }

  // ---------------------------------------------------------------
  // Jam real-time
  // ---------------------------------------------------------------
  function tickClock() {
    const now = new Date();
    el.clockTime.textContent = U.fmtTime(now);
    const d = U.fmtDateShort(now);
    if (el.clockDate.textContent !== d) el.clockDate.textContent = d;
  }
  tickClock();
  setInterval(tickClock, 250);

  // ---------------------------------------------------------------
  // Toast (dengan tombol Batal)
  // ---------------------------------------------------------------
  let toastTimer = null;
  function showToast({ msg, sub, undo, isErr, ms }) {
    clearTimeout(toastTimer);
    el.toast.className = "toast" + (isErr ? " err" : "") + (el.bottomBar.classList.contains("hidden") ? " view-only" : "");
    el.toast.innerHTML = '<div class="t-msg">' + U.esc(msg) + (sub ? "<small>" + U.esc(sub) + "</small>" : "") + "</div>";
    if (undo) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = undo.label || "Batal";
      b.addEventListener("click", () => { hideToast(); undo.fn(); });
      el.toast.appendChild(b);
    }
    toastTimer = setTimeout(hideToast, ms || 4500);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    el.toast.classList.add("hidden");
  }

  function vibrate(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  // ---------------------------------------------------------------
  // Modal
  // ---------------------------------------------------------------
  function openModal(m) { m.classList.remove("hidden"); document.body.style.overflow = "hidden"; }
  function closeModal(m) {
    m.classList.add("hidden");
    if (document.querySelectorAll(".modal:not(.hidden)").length === 0) document.body.style.overflow = "";
  }
  document.querySelectorAll(".modal").forEach((m) => {
    m.addEventListener("click", (e) => {
      if (e.target === m || e.target.closest("[data-close]")) closeModal(m);
    });
  });

  // ---------------------------------------------------------------
  // Indikator sinkron cloud
  // ---------------------------------------------------------------
  function renderSync(s) {
    el.syncPill.className = "pill pill-" + s.code;
    el.syncPill.textContent = s.label;
    el.syncPill.title = s.detail || "";
    renderAccount();
  }
  el.syncPill.addEventListener("click", () => {
    const s = Cloud.getState();
    if (s.code === "signedout") { openLogin(); return; }
    if (s.code === "offline" || s.code === "syncing") {
      Cloud.syncNow();
      showToast({ msg: s.detail || "Mencoba mengirim…", isErr: s.code === "offline", ms: 3500 });
      return;
    }
    showToast({ msg: s.label, sub: s.detail, ms: 3500 });
  });
  Cloud.onState(renderSync);

  function renderAccount() {
    if (!Cloud.enabled) {
      el.accountBox.innerHTML = "Mode lokal: data tersimpan di HP ini. Isi <b>js/config.js</b> untuk menyalakan Supabase.";
    } else if (Cloud.hasSession()) {
      el.accountBox.innerHTML = "Cloud: " + U.esc(Cloud.email()) + ' · <button type="button" id="btnSignOut">Keluar</button>';
      const b = $("btnSignOut");
      if (b) b.addEventListener("click", async () => {
        const pend = Store.pendingCount();
        if (pend && !confirm(pend + " data belum terkirim ke cloud. Tetap keluar?")) return;
        await Cloud.signOut();
      });
    } else {
      el.accountBox.innerHTML = 'Cloud: belum login · <button type="button" id="btnShowLogin">Login</button>';
      const b = $("btnShowLogin");
      if (b) b.addEventListener("click", openLogin);
    }
    el.accountBox.classList.remove("hidden");
    renderAccount_admin();
  }

  // tombol Admin hanya untuk akun admin (atau mode lokal)
  let buyAt = 0, buyN = 0;
  function renderAccount_admin() {
    el.btnAdmin.classList.toggle("hidden", !Cloud.canStock());
    el.btnAdmin.innerHTML = Cloud.isAdmin() ? "Admin: stok &amp; keuangan &rarr;" : "Stok &amp; belanja &rarr;";
    // peringatan harian: berapa bahan yang harus dibeli (dihitung paling sering tiap 10 detik)
    if (!Cloud.canStock() || currentId) return;
    if (Date.now() - buyAt > 10000) { buyAt = Date.now(); try { buyN = window.DopaFin.stock().perluBeli.length; } catch (e) { buyN = 0; } }
    if (buyN) el.btnAdmin.insertAdjacentHTML("beforeend", ' <span class="buy-badge">' + buyN + " bahan perlu dibeli</span>");
  }

  function openLogin() {
    el.loginErr.classList.add("hidden");
    openModal(el.modalLogin);
    setTimeout(() => el.inpEmail.focus(), 50);
  }
  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.btnLogin.disabled = true;
    el.btnLogin.textContent = "Masuk…";
    el.loginErr.classList.add("hidden");
    try {
      await Cloud.signIn(el.inpEmail.value, el.inpPass.value);
      el.inpPass.value = "";
      closeModal(el.modalLogin);
      showToast({ msg: "Login berhasil. Data disinkronkan.", ms: 2500 });
    } catch (err) {
      el.loginErr.textContent = /invalid login/i.test(err.message || "") ? "Email atau password salah." : "Gagal login: " + (err.message || err);
      el.loginErr.classList.remove("hidden");
    } finally {
      el.btnLogin.disabled = false;
      el.btnLogin.textContent = "Masuk";
    }
  });

  // ---------------------------------------------------------------
  // Layar daftar event
  // ---------------------------------------------------------------
  function showEvents() {
    currentId = null;
    setProg(null);
    Store.setActiveId(null);
    releaseWake();
    hideToast();
    el.viewEvents.classList.remove("hidden");
    el.viewOrder.classList.add("hidden");
    document.body.classList.remove("in-order");
    el.totals.classList.add("hidden");
    el.bottomBar.classList.add("hidden");
    el.btnBack.classList.add("hidden");
    el.tbTitle.textContent = "Automasi Pencatatan Dopa";
    el.tbTitle.classList.add("wrap");
    el.tbSub.textContent = "Event tenant · Mitra · Outlet";
    closeModal(el.modalHistory);
    closeModal(el.modalRekap);
    if (!el.inpDate.value) el.inpDate.value = U.todayYMD();
    renderEventList();
    renderAccount();
    window.scrollTo(0, 0);
  }

  let listFilter = "all";
  function renderEventList() {
    const all = Store.listEvents();
    const list = listFilter === "all" ? all : all.filter((ev) => M.kindOf(ev) === listFilter);
    el.eventEmpty.classList.toggle("hidden", list.length > 0);
    el.eventList.innerHTML = list
      .map((ev) => {
        const s = Store.stats(ev.id);
        const closed = ev.status === "closed";
        return (
          '<li class="ev" data-id="' + ev.id + '">' +
          '<div class="ev-top"><div><div class="ev-name">' + U.esc(ev.name) + '</div>' +
          '<div class="ev-date"><span class="kind-badge k-' + M.kindOf(ev) + '">' + U.esc(M.kindLabel(M.kindOf(ev))) + "</span> " + U.esc(U.fmtDateShort(U.parseYMD(ev.event_date))) + "</div></div>" +
          '<span class="chip' + (closed ? " chip-closed" : "") + '">' + (closed ? "Selesai" : "Berjalan") + "</span></div>" +
          '<div class="ev-nums"><div><b>' + s.cups + "</b><span>cup</span></div><div><b>" + U.rupiah(s.revenue) + "</b><span>omset</span></div></div>" +
          '<div class="ev-actions">' +
          '<button class="btn btn-primary" data-ev="open" type="button">' + (closed ? "Lihat" : "Lanjut catat") + "</button>" +
          '<button class="btn btn-ghost" data-ev="pdf" type="button">PDF</button>' +
          (PSync.isPndi(ev) ? "" : '<button class="btn btn-danger" data-ev="del" type="button" aria-label="Hapus event">Hapus</button>') +
          "</div></li>"
        );
      })
      .join("");
  }

  el.eventList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ev]");
    const li = e.target.closest(".ev");
    if (!li) return;
    const id = li.dataset.id;
    const ev = Store.getEvent(id);
    if (!ev) return;
    const act = btn ? btn.dataset.ev : "open";
    if (act === "open") openEvent(id);
    else if (act === "pdf") downloadPdf(id);
    else if (act === "del") {
      const s = Store.stats(id);
      if (confirm('Hapus sesi "' + ev.name + '"?\n\nBerisi ' + s.cups + " cup / " + U.rupiah(s.revenue) + ". Sesi ini akan hilang dari daftar dan tidak dihitung di laporan keuangan.")) {
        Store.deleteEvent(id);
      }
    }
  });

  el.kindFilter.addEventListener("click", (e) => {
    const b = e.target.closest("[data-filter]");
    if (!b) return;
    listFilter = b.dataset.filter;
    el.kindFilter.querySelectorAll(".fchip").forEach((x) => x.classList.toggle("active", x === b));
    renderEventList();
  });

  // ----- form sesi baru: jenis -> lokasi -> daftar harga -----
  const LS_KIND = "dopa.newkind.v1";
  let newKind = "event";
  try { newKind = localStorage.getItem(LS_KIND) || "event"; } catch (e) {}
  const TIER_SHORT = { event: "Event", outlet: "Outlet", salman: "Salman 14oz" };
  el.selTier.innerHTML = M.TIERS.map((t) => '<option value="' + t.id + '">' + U.esc(TIER_SHORT[t.id] || t.label) + "</option>").join("");

  function renderNewForm() {
    el.kindSeg.querySelectorAll(".seg-btn").forEach((b) => {
      const on = b.dataset.kind === newKind;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const isEvent = newKind === "event";
    el.fldLocation.classList.toggle("hidden", isEvent);
    if (!isEvent) {
      const locs = M.LOCATIONS.filter((l) => l.kind === newKind);
      el.selLocation.innerHTML = locs.map((l) => '<option value="' + l.id + '">' + U.esc(l.name) + "</option>").join("") +
        '<option value="__lain">Lokasi lain…</option>';
    }
    syncLocation();
  }
  function syncLocation() {
    const isEvent = newKind === "event";
    const lain = !isEvent && el.selLocation.value === "__lain";
    el.fldName.classList.toggle("hidden", !isEvent && !lain);
    el.lblName.textContent = isEvent ? "Nama event / tenant" : newKind === "mitra" ? "Nama mitra" : "Nama outlet";
    el.inpName.placeholder = isEvent ? "mis. UII Fest 2026 - Tenant Dopamilk" : newKind === "mitra" ? "mis. SD Al-Azhar" : "mis. Outlet Kedua";
    const loc = M.LOCATIONS.find((l) => l.id === el.selLocation.value);
    el.selTier.value = isEvent ? "event" : loc ? loc.tier : (M.KINDS.find((k) => k.id === newKind) || {}).tier || "outlet";
  }
  el.kindSeg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]");
    if (!b) return;
    newKind = b.dataset.kind;
    try { localStorage.setItem(LS_KIND, newKind); } catch (err) {}
    renderNewForm();
  });
  el.selLocation.addEventListener("change", syncLocation);
  renderNewForm();

  el.btnCreate.addEventListener("click", () => {
    const isEvent = newKind === "event";
    const loc = !isEvent ? M.LOCATIONS.find((l) => l.id === el.selLocation.value) : null;
    const name = loc ? loc.name : el.inpName.value.trim();
    if (!name) {
      el.inpName.focus();
      showToast({ msg: isEvent ? "Isi dulu nama event / tenant-nya." : "Isi dulu nama lokasinya.", isErr: true, ms: 2500 });
      return;
    }
    const ev = Store.createEvent({
      name,
      event_date: el.inpDate.value || U.todayYMD(),
      kind: newKind,
      location: isEvent ? null : name,
      tier: el.selTier.value || "event",
    });
    el.inpName.value = "";
    openEvent(ev.id);
  });
  el.inpName.addEventListener("keydown", (e) => { if (e.key === "Enter") el.btnCreate.click(); });

  // ---------------------------------------------------------------
  // Layar order
  // ---------------------------------------------------------------
  function buildMenu(tier) {
    let html = "";
    MENU_BY_ID = {};
    M.menuFor(tier).forEach((g) => {
      html += '<div class="group-title">' + U.esc(g.title) + '</div><div class="grid">';
      g.items.forEach((i) => {
        MENU_BY_ID[i.id] = i;
        const hasL = i.large != null;
        const pic = i.img
          ? '<img src="' + U.esc(i.img) + '" alt="" draggable="false">'
          : '<span class="tile-ph" aria-hidden="true">' + U.esc(i.single ? i.unit : "Milk") + "</span>";
        html +=
          '<div class="tile' + (hasL ? "" : " tile-single") + '" data-id="' + i.id + '">' +
          '<button type="button" class="tile-main" data-act="add" data-size="R" aria-label="Tambah ' + U.esc(i.name) + (hasL ? " Regular" : "") + '">' +
          (i.best ? '<span class="best">Best seller</span>' : "") +
          '<span class="tile-count zero" data-count>0</span>' + pic +
          '<span class="tile-name">' + U.esc(i.name) + "</span>" +
          '<span class="tile-price">' + U.rupiah(i.price) + "</span>" +
          '<span class="tile-split" data-split></span>' +
          "</button>" +
          '<div class="tile-actions">' +
          '<button type="button" class="btn-minus" data-act="minus" aria-label="Kurangi ' + U.esc(i.name) + '">&minus;</button>' +
          (hasL
            ? '<button type="button" class="btn-large" data-act="add" data-size="L" aria-label="Tambah ' + U.esc(i.name) + ' Large">+ Large <small>' + U.rupiah(i.large) + "</small></button>"
            : '<button type="button" class="btn-large btn-one" data-act="add" data-size="R" aria-label="Tambah ' + U.esc(i.name) + '">+1 <small>' + U.esc(i.unit || "Regular") + "</small></button>") +
          "</div></div>";
      });
      html += "</div>";
    });
    el.menuGrid.innerHTML = html;
  }

  function openEvent(id) {
    const ev = Store.getEvent(id);
    if (!ev) return;
    if (currentId !== id) setProg(null);
    currentId = id;
    renderPayToggle();
    Store.setActiveId(id);
    lastCups = lastRev = null;
    el.viewEvents.classList.add("hidden");
    el.viewOrder.classList.remove("hidden");
    document.body.classList.add("in-order");
    el.totals.classList.remove("hidden");
    el.bottomBar.classList.remove("hidden");
    el.btnBack.classList.remove("hidden");
    el.tbTitle.textContent = ev.name;
    el.tbTitle.classList.remove("wrap");
    el.tbSub.textContent = M.kindLabel(M.kindOf(ev)) + " · " + U.fmtDateShort(U.parseYMD(ev.event_date));
    buildMenu(M.tierOf(ev));
    updateOrderView();
    requestWake();
    window.scrollTo(0, 0);
  }

  el.btnBack.addEventListener("click", showEvents);

  function isClosed() {
    const ev = currentId && Store.getEvent(currentId);
    return !ev || ev.status === "closed";
  }

  function updateOrderView() {
    if (!currentId) return;
    const ev = Store.getEvent(currentId);
    if (!ev || ev.deleted) { showEvents(); return; }
    const s = Store.stats(currentId);

    el.tbTitle.textContent = ev.name;
    // total (animasi kecil kalau berubah)
    el.totCups.textContent = s.cups;
    el.totRev.textContent = U.rupiah(s.revenue);
    if (lastCups !== null && lastCups !== s.cups) bump(el.totCups.parentNode);
    if (lastRev !== null && lastRev !== s.revenue) bump(el.totRev.parentNode);
    lastCups = s.cups;
    lastRev = s.revenue;
    el.paySum.innerHTML =
      M.PAYMENTS.filter((p) => p.id !== "gratis" && (!p.kinds || s.byPay[p.id].cups)).map((p) => '<span class="ps">' + U.esc(p.short || p.label) + " " + U.rupiah(s.byPay[p.id].revenue) + "</span>").join("") +
      (s.free ? '<span class="ps">Gratis ' + s.free + " cup</span>" : "") +
      (s.disc.cups ? '<span class="ps ps-disc">Potongan -' + U.rupiah(s.disc.amount) + " (" + s.disc.cups + " cup)</span>" : "");

    // angka di tiap tile
    el.menuGrid.querySelectorAll(".tile").forEach((tile) => {
      const m = s.tiles[tile.dataset.id];
      const cnt = tile.querySelector("[data-count]");
      cnt.textContent = m ? m.cups : 0;
      cnt.classList.toggle("zero", !m);
      tile.querySelector("[data-split]").textContent = m && m.l ? "R " + m.r + " · L " + m.l : "";
    });

    el.histBadge.textContent = s.cups;
    const closed = ev.status === "closed";
    el.closedBanner.classList.toggle("hidden", !closed);
    const auto = PSync.isPndi(ev);
    el.closedBanner.querySelector("span").textContent = auto ? "Otomatis dari Dashboard PNDI. Ubah atau hapus pesanannya di sana." : "Sesi ini sudah ditutup (hanya bisa dilihat).";
    el.btnReopen.classList.toggle("hidden", auto);
    el.viewOrder.classList.toggle("readonly", closed);

    if (!el.modalHistory.classList.contains("hidden")) renderHistory();
    renderSide();
    if (!el.modalRekap.classList.contains("hidden")) renderRekap();
  }

  function bump(node) {
    node.classList.remove("bump");
    void node.offsetWidth;
    node.classList.add("bump");
  }

  function flashTile(tile) {
    tile.classList.remove("flash");
    void tile.offsetWidth;
    tile.classList.add("flash");
  }

  el.menuGrid.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn || !currentId || isClosed()) return;
    const tile = btn.closest(".tile");
    const menu = MENU_BY_ID[tile.dataset.id];
    if (!menu) return;
    const unitTxt = (sz) => (!menu.single && sz === "L" ? " (Large)" : "");

    if (btn.dataset.act === "add") {
      const size = btn.dataset.size === "L" ? "L" : "R";
      if (prog) { await tapProg(tile, menu, size, unitTxt(size)); return; }
      const used = promo;
      const it = Store.addItem(currentId, menu, size, payMode, used);
      flashTile(tile);
      vibrate(18);
      if (used && !promoSticky) { promo = null; renderPromo(); }
      showToast({
        msg: "+1 " + menu.name + unitTxt(size) + " · " + PAY_LABEL[payMode] + (used ? " · " + used.label : ""),
        sub: U.fmtTime(it.created_at) + " · " + U.rupiah(it.price) + (used ? " (potong " + U.rupiah(Store.discOf(it).amount) + ")" : ""),
        undo: { label: "Batal", fn: () => { Store.voidItem(it.id); vibrate(30); } },
      });
      if (Store.saveFailed()) showToast({ msg: "Penyimpanan HP penuh! Segera unduh PDF / sambungkan cloud.", isErr: true, ms: 8000 });
    } else if (btn.dataset.act === "minus") {
      const it = Store.lastOf(currentId, menu.id);
      if (it) {
        if (!(await voidIt(it))) return;
        vibrate(30);
        showToast({
          msg: "−1 " + menu.name + unitTxt(it.size),
          sub: "Pesanan jam " + U.fmtTime(it.created_at) + " dibatalkan",
          undo: it.ref ? null : { label: "Kembalikan", fn: () => restoreIt(it) },
        });
      } else {
        showToast({ msg: menu.name + " belum ada pesanan.", ms: 2000 });
      }
    }
  });

  // tap menu saat mode privilege/marketing aktif
  async function tapProg(tile, menu, size, unit) {
    if (tapBusy) return;
    const p = prog, sess = currentId;
    const no = PG.reject(p.tipe, menu.id, size) || (p.tipe === "fitri" && !PG.fitriLeft() ? "Privilege tim outlet (Fitri) pekan ini sudah dipakai." : "");
    if (no) { showToast({ msg: no, isErr: true }); return; }
    let ref = null;
    if (p.take) {
      tapBusy = true;
      showToast({ msg: "Mencatat ke Dashboard PNDI…", ms: 20000 });
      try { ref = await p.take(); } catch (err) {
        showToast({ msg: "Belum dicatat. " + err.message, isErr: true, ms: 6000 });
        return;
      } finally { tapBusy = false; }
    }
    const it = Store.addItem(sess, menu, size, payMode, null, Object.assign({}, p, { ref }));
    flashTile(tile);
    vibrate(18);
    if (prog === p) { p.left -= 1; setProg(p.left > 0 ? p : null); }
    showToast({
      msg: "+1 " + menu.name + unit + " · " + PLABEL[p.tipe],
      sub: p.penerima + " · " + (it.price ? U.rupiah(it.price) + " " + PAY_LABEL[Store.payOf(it)] : "gratis"),
      undo: { label: "Batal", fn: () => { voidIt(it); vibrate(30); } },
    });
    if (Store.saveFailed()) showToast({ msg: "Penyimpanan HP penuh! Segera unduh PDF / sambungkan cloud.", isErr: true, ms: 8000 });
  }

  el.btnReopen.addEventListener("click", () => {
    if (currentId) Store.updateEvent(currentId, { status: "active" });
  });

  // ---------------------------------------------------------------
  // Riwayat
  // ---------------------------------------------------------------
  // Dipakai dua tempat: popup "Riwayat" (HP/tablet) dan panel samping (laptop)
  function renderHistoryInto(listEl, summaryEl, showVoided, limit) {
    const all = Store.itemsOf(currentId);
    const warn = CFG.DOUBLE_TAP_WARN_SECONDS || 3;
    const closed = isClosed();

    let prev = null;
    const rows = all.map((it, idx) => {
      let dup = false;
      if (!it.voided) {
        if (prev && prev.menu_id === it.menu_id && prev.size === it.size &&
            (Date.parse(it.created_at) - Date.parse(prev.created_at)) / 1000 <= warn) dup = true;
        prev = it;
      }
      return { it, no: idx + 1, dup };
    });

    const s = Store.stats(currentId);
    summaryEl.textContent = s.cups + " cup terjual" + (s.free ? " · " + s.free + " gratis" : "") + (s.voidedCount ? " · " + s.voidedCount + " dibatalkan" : "");

    let view = rows.filter((r) => showVoided || !r.it.voided).reverse();
    const total = view.length;
    if (limit && view.length > limit) view = view.slice(0, limit);
    if (!view.length) {
      listEl.innerHTML = '<li class="muted center" style="padding:18px">Belum ada pencatatan.</li>';
      return;
    }
    listEl.innerHTML = view
      .map(({ it, no, dup }) => {
        const act = closed ? "" : it.voided
          ? '<button type="button" class="h-btn restore" data-h="restore" data-id="' + it.id + '">Pulihkan</button>'
          : '<button type="button" class="h-btn" data-h="void" data-id="' + it.id + '">Hapus</button>';
        const pk = Store.payOf(it);
        const ty = Store.tipeOf(it);
        const chip = closed || it.voided || Store.isFree(it)
          ? '<span class="pay-chip ' + pk + '">' + PAY_LABEL[pk] + "</span>"
          : '<button type="button" class="pay-chip ' + pk + '" data-h="pay" data-id="' + it.id + '" aria-label="Ganti metode pembayaran">' + PAY_LABEL[pk] + "</button>";
        const dd = Store.discOf(it);
        const hasD = dd.pct > 0 || dd.amount > 0;
        const dlabel = ty !== "jual" ? PLABEL[ty] + (it.penerima && ty !== "fitri" ? ": " + it.penerima : "") : hasD ? (dd.label || "Diskon " + dd.pct + "%") : "+ Promo";
        const buyer = String(it.ref || "").startsWith("pesanan:") && it.penerima ? '<span class="disc-chip">' + U.esc(it.penerima) + "</span>" : "";
        const dchip = closed || it.voided || ty !== "jual"
          ? (hasD ? '<span class="disc-chip on">' + U.esc(dlabel) + "</span>" : "")
          : '<button type="button" class="disc-chip' + (hasD ? " on" : "") + '" data-h="disc" data-id="' + it.id + '" aria-label="Ganti potongan">' + U.esc(dlabel) + "</button>";
        return (
          '<li class="h-row' + (it.voided ? " voided" : "") + (dup ? " dup" : "") + '">' +
          '<div><span class="h-no">#' + no + '</span><span class="h-time">' + U.fmtTime(it.created_at) + "</span></div>" +
          '<div class="h-info"><b>' + U.esc(it.menu_name) + "</b><small>" + U.esc(M.sizeLabel(it)) + ' · <span class="nw">' + (hasD ? "<s>" + U.rupiah(it.price + dd.amount) + "</s>" : "") + U.rupiah(it.price) + "</span>" +
          (it.voided ? " · batal " + (it.voided_at ? U.fmtTime(it.voided_at) : "") : "") + "</small>" +
          '<div class="h-tags">' + chip + dchip + buyer + (dup ? '<span class="h-warn">⚠ mirip dobel</span>' : "") + "</div></div>" +
          act + "</li>"
        );
      })
      .join("") +
      (limit && total > limit ? '<li class="muted center" style="padding:10px">Menampilkan ' + limit + " terbaru dari " + total + ". Klik “Semua riwayat” untuk lengkapnya.</li>" : "");
  }

  function renderHistory() {
    renderHistoryInto(el.histList, el.histSummary, el.chkVoided.checked);
  }

  // Panel samping hanya digambar saat layar cukup lebar (hemat tenaga HP)
  const wideMQ = window.matchMedia("(min-width: 1024px)");
  function renderSide() {
    if (!currentId || !wideMQ.matches) return;
    renderHistoryInto(el.sideList, el.sideSummary, el.chkSideVoided.checked, 60);
  }
  if (wideMQ.addEventListener) wideMQ.addEventListener("change", renderSide);
  else if (wideMQ.addListener) wideMQ.addListener(renderSide);

  function histClick(e) {
    const b = e.target.closest("[data-h]");
    if (!b) return;
    const row = Store.itemsOf(currentId).find((x) => x.id === b.dataset.id);
    if (!row) return;
    if (b.dataset.h === "void") voidIt(row);
    else if (b.dataset.h === "pay") Store.togglePayment(b.dataset.id);
    else if (b.dataset.h === "disc") {
      // putar: Tanpa promo -> promo 1 -> promo 2 ... -> Tanpa promo (potongan kustom -> Tanpa promo)
      const it = Store.itemsOf(currentId).find((x) => x.id === b.dataset.id);
      const d = Store.discOf(it);
      const label = d.label || (d.pct ? "Diskon " + d.pct + "%" : "");
      const idx = PROMOS.findIndex((p) => p.label === label && p.percent === d.pct);
      let next = null;
      if (!d.pct) next = PROMOS[0] || null;
      else if (idx >= 0 && idx + 1 < PROMOS.length) next = PROMOS[idx + 1];
      Store.setDiscount(b.dataset.id, next);
    }
    else restoreIt(row);
  }

  el.btnHistory.addEventListener("click", () => { renderHistory(); openModal(el.modalHistory); });
  el.btnSideAll.addEventListener("click", () => { renderHistory(); openModal(el.modalHistory); });
  el.btnSideRekap.addEventListener("click", () => { renderRekap(); openModal(el.modalRekap); });
  el.chkVoided.addEventListener("change", renderHistory);
  el.chkSideVoided.addEventListener("change", renderSide);
  el.histList.addEventListener("click", histClick);
  el.sideList.addEventListener("click", histClick);

  // ---------------------------------------------------------------
  // Rekap & PDF
  // ---------------------------------------------------------------
  function renderRekap() {
    const ev = Store.getEvent(currentId);
    if (!ev) return;
    const s = Store.stats(currentId);
    el.rekapEvent.textContent = M.kindLabel(M.kindOf(ev)) + " · " + ev.name + " · " + U.fmtDateLong(U.parseYMD(ev.event_date));
    el.rkCups.textContent = s.cups;
    el.rkRev.textContent = U.rupiah(s.revenue);
    el.rkPay.innerHTML = M.PAYMENTS.filter((p) => p.id !== "gratis" && (!p.kinds || s.byPay[p.id].cups)).map((p) => p.id).map((k) =>
      '<div class="rk-pay ' + k + '"><span>' + PAY_LABEL[k].toUpperCase() + "</span><b>" + U.rupiah(s.byPay[k].revenue) + "</b><small>" + s.byPay[k].cups + " cup</small></div>"
    ).join("");
    if (s.disc.cups) {
      el.rkDisc.classList.remove("hidden");
      el.rkDisc.innerHTML = "Potongan: <b>-" + U.rupiah(s.disc.amount) + "</b> (" + s.disc.cups + " cup)" +
        "<small>" + Object.values(s.byDisc).map((g) => U.esc(g.label) + ": " + g.cups + " cup, -" + U.rupiah(g.amount)).join(" · ") + "</small>" +
        "<small>Omset sebelum potongan " + U.rupiah(s.gross) + " &rarr; setelah potongan " + U.rupiah(s.revenue) + "</small>";
    } else {
      el.rkDisc.classList.add("hidden");
      el.rkDisc.innerHTML = "";
    }
    const pr = Object.values(s.prog);
    $("rkProg").classList.toggle("hidden", !pr.length);
    $("rkProg").innerHTML = pr.length ? "<b>Privilege &amp; cup gratis</b>" + pr.map((g) => "<small>" + PLABEL[g.tipe] + ": " + g.cups + " cup" +
      (g.tipe === "fams" ? ", dibayar " + U.rupiah(g.paid) + " (sudah masuk omset)" : ", senilai " + U.rupiah(g.nilai)) + "</small>").join("") : "";
    el.rkMeta.textContent = s.first
      ? "Order pertama " + U.fmtTime(s.first) + " · terakhir " + U.fmtTime(s.last) + " · Regular " + s.regular + " / Large " + s.large
      : "Belum ada pesanan.";
    const rows = Object.values(s.byMenu).sort((a, b) => b.cups - a.cups || a.name.localeCompare(b.name));
    el.rkBody.innerHTML = rows.length
      ? rows.map((m) => "<tr><td>" + U.esc(m.name) + "</td><td>" + m.r + "</td><td>" + m.l + "</td><td><b>" + m.cups + "</b></td><td>" + U.rupiah(m.revenue) + "</td></tr>").join("")
      : '<tr><td colspan="5" class="muted" style="text-align:center;padding:14px">Belum ada penjualan</td></tr>';
    el.rkFoot.innerHTML = rows.length
      ? "<tr><td>TOTAL</td><td>" + s.regular + "</td><td>" + s.large + "</td><td>" + s.cups + "</td><td>" + U.rupiah(s.revenue) + "</td></tr>"
      : "";
    el.btnClose.classList.toggle("hidden", ev.status === "closed");
  }

  el.btnRekap.addEventListener("click", () => { renderRekap(); openModal(el.modalRekap); });
  el.btnPdf.addEventListener("click", () => downloadPdf(currentId));
  el.btnClose.addEventListener("click", () => {
    const s = Store.stats(currentId);
    if (!confirm("Akhiri sesi ini?\n\n" + s.cups + " cup · " + U.rupiah(s.revenue) + "\n\nSesi bisa dibuka lagi kapan saja.")) return;
    Store.updateEvent(currentId, { status: "closed" });
    closeModal(el.modalRekap);
    showEvents();
    showToast({ msg: "Sesi ditutup. Total " + s.cups + " cup · " + U.rupiah(s.revenue), ms: 5000 });
  });

  function downloadPdf(id) {
    const ev = Store.getEvent(id);
    if (!ev) return;
    try {
      const name = window.DopaPDF.download(ev, Store.itemsOf(id), Store.stats(id));
      showToast({ msg: "PDF diunduh", sub: name, ms: 4000 });
    } catch (err) {
      console.error(err);
      showToast({ msg: "Gagal membuat PDF: " + (err.message || err), isErr: true, ms: 7000 });
    }
  }

  // ---------------------------------------------------------------
  // Layar tetap menyala saat mencatat (kalau browser mendukung)
  // ---------------------------------------------------------------
  let wake = null;
  async function requestWake() {
    try {
      if ("wakeLock" in navigator && currentId && document.visibilityState === "visible" && !wake) {
        wake = await navigator.wakeLock.request("screen");
        wake.addEventListener("release", () => { wake = null; });
      }
    } catch (e) { wake = null; }
  }
  function releaseWake() {
    try { if (wake) wake.release(); } catch (e) {}
    wake = null;
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") requestWake(); });

  // ---------------------------------------------------------------
  // Reaksi terhadap perubahan data (termasuk dari HP kasir lain)
  // ---------------------------------------------------------------
  Store.onChange(() => {
    if (currentId) updateOrderView();
    else renderEventList();
  });

  // ---------------------------------------------------------------
  // Mulai
  // ---------------------------------------------------------------
  el.inpDate.value = U.todayYMD();
  renderSync(Cloud.getState());

  const resume = Store.getActiveId();
  if (resume && Store.getEvent(resume) && !Store.getEvent(resume).deleted) openEvent(resume);
  else showEvents();

  if (window.self === window.top) $("btnAll").classList.remove("hidden"); // sudah di dalam halaman satu layar? tidak perlu
  Cloud.onState(renderAccount_admin);
  Cloud.init().then(() => {
    if (Cloud.enabled && !Cloud.hasSession() && navigator.onLine) openLogin();
  });

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
