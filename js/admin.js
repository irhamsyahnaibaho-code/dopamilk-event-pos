// =====================================================================
// ADMIN - layar Ringkasan keuangan, Stok, Belanja, HPP, Pengaturan.
// Hanya untuk akun admin (dicek di server lewat fungsi dopa_is_admin + RLS).
// =====================================================================
(function () {
  const U = window.DopaUtil;
  const M = window.DOPA_MASTER;
  const Store = window.DopaStore;
  const Cloud = window.DopaCloud;
  const F = window.DopaFin;
  const $ = (id) => document.getElementById(id);
  const rp = U.rupiah;
  const pct = (x) => (isFinite(x) ? (x * 100).toFixed(1).replace(".", ",") + "%" : "-");
  const num = (x, d) => {
    if (x == null || !isFinite(x)) return "-";
    const v = Math.round(x * Math.pow(10, d || 0)) / Math.pow(10, d || 0);
    return v.toLocaleString("id-ID", { maximumFractionDigits: d || 0 });
  };
  const KIND_ORDER = ["event", "mitra", "outlet"];
  const CAT_LABEL = { cup: "Cup asli (Reguler/Large)", salman: "Salman 14oz", liter: "1 Liter", lain: "Tanpa resep" };

  let tab = "beli"; // hal pertama yang dilihat tiap hari: apa yang harus dibeli
  let ym = F.ymOf(new Date());
  let stokFilter = "all";

  // ---------------------------------------------------------------
  // umum: toast, modal, tab, bulan, sinkron
  // ---------------------------------------------------------------
  let toastTimer = null;
  function toast(msg, isErr, ms) {
    const el = $("toast");
    clearTimeout(toastTimer);
    el.className = "toast view-only" + (isErr ? " err" : "");
    el.innerHTML = '<div class="t-msg">' + U.esc(msg) + "</div>";
    toastTimer = setTimeout(() => el.classList.add("hidden"), ms || 3500);
  }
  function openModal(m) { m.classList.remove("hidden"); document.body.style.overflow = "hidden"; }
  function closeModal(m) { m.classList.add("hidden"); if (!document.querySelector(".modal:not(.hidden)")) document.body.style.overflow = ""; }
  document.querySelectorAll(".modal").forEach((m) => m.addEventListener("click", (e) => {
    if (e.target === m || e.target.closest("[data-close]")) closeModal(m);
  }));

  $("tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    tab = b.dataset.tab;
    receiving = null;
    try { sessionStorage.setItem("dopa.admintab", tab); } catch (err) {}
    render();
    window.scrollTo(0, 0);
  });
  try { tab = sessionStorage.getItem("dopa.admintab") || tab; } catch (e) {}

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mnav]");
    if (!b) return;
    ym = F.addMonths(ym, Number(b.dataset.mnav));
    render();
  });

  function renderSync(s) {
    const p = $("syncPill");
    p.className = "pill pill-" + s.code;
    p.textContent = s.label;
    p.title = s.detail || "";
  }
  $("syncPill").addEventListener("click", () => {
    const s = Cloud.getState();
    if (s.code === "signedout") { openModal($("modalLogin")); return; }
    Cloud.syncNow();
    toast(s.label + (s.detail ? " · " + s.detail : ""), s.code === "offline");
  });
  Cloud.onState((s) => { renderSync(s); render(); });

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("btnLogin");
    btn.disabled = true; btn.textContent = "Masuk…";
    $("loginErr").classList.add("hidden");
    try {
      await Cloud.signIn($("inpEmail").value, $("inpPass").value);
      $("inpPass").value = "";
      closeModal($("modalLogin"));
      await Cloud.checkAdmin();
      render();
    } catch (err) {
      $("loginErr").textContent = /invalid login/i.test(err.message || "") ? "Email atau password salah." : "Gagal login: " + (err.message || err);
      $("loginErr").classList.remove("hidden");
    } finally {
      btn.disabled = false; btn.textContent = "Masuk";
    }
  });

  // gerbang: login & peran. Tim: Stok & Belanja. Admin/owner: semua tab.
  const TEAM_TABS = ["beli", "stok", "belanja", "program"];
  const allowed = (t) => Cloud.isAdmin() || TEAM_TABS.includes(t);
  function gate() {
    const g = $("gate");
    let msg = "";
    if (Cloud.enabled && !Cloud.hasSession()) {
      msg = "<h2>Login dulu</h2><p>Login dengan akun Dopamilk untuk membuka stok dan belanja.</p>" +
        '<button type="button" class="btn btn-primary" id="gateLogin">Login</button>';
    }
    if (!msg && !allowed(tab)) tab = "beli";
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("hidden", !allowed(b.dataset.tab)));
    document.querySelector(".tb-title").textContent = Cloud.isAdmin() ? "Admin Dopamilk" : "Stok & Belanja Dopamilk";
    document.querySelector(".tb-sub span").textContent = Cloud.isAdmin() ? "Stok · Belanja · Keuangan" : (Cloud.email() || "") + " · akun tim";
    g.innerHTML = msg;
    g.classList.toggle("hidden", !msg);
    document.querySelectorAll(".tabpane").forEach((p) => p.classList.toggle("hidden", !!msg || p.id !== "tab-" + tab));
    $("tabs").classList.toggle("hidden", !!msg);
    const gl = $("gateLogin");
    if (gl) gl.addEventListener("click", () => openModal($("modalLogin")));
    return !msg;
  }

  // ---------------------------------------------------------------
  // render utama
  // ---------------------------------------------------------------
  let rTimer = null;
  function render() {
    clearTimeout(rTimer);
    rTimer = setTimeout(renderNow, 30);
  }
  function renderNow() {
    const ok = gate();
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll("[data-month-label]").forEach((x) => { x.textContent = F.monthLabel(ym); });
    if (!ok) return;
    const nBeli = F.stock().perluBeli.length;
    $("beliN").textContent = nBeli ? " (" + nBeli + ")" : "";
    if (tab === "ringkasan") renderRingkasan();
    else if (tab === "beli") renderBeli();
    else if (tab === "stok") renderStok();
    else if (tab === "belanja") renderBelanja();
    else if (tab === "program") renderProgram();
    else if (tab === "hpp") renderHpp();
    else if (tab === "pengaturan") renderSettings();
  }

  const table = (head, rows, foot, cls) =>
    '<div class="table-wrap"><table class="adm-table ' + (cls || "") + '"><thead><tr>' + head.map((h) => "<th>" + h + "</th>").join("") + "</tr></thead><tbody>" +
    (rows.length ? rows.map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") : '<tr><td colspan="' + head.length + '" class="muted center">Belum ada data</td></tr>') +
    "</tbody>" + (foot ? "<tfoot><tr>" + foot.map((c) => "<td>" + c + "</td>").join("") + "</tr></tfoot>" : "") + "</table></div>";
  const kpi = (label, value, sub, cls) =>
    '<div class="kpi ' + (cls || "") + '"><span>' + label + "</span><b>" + value + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>";
  const bar = (val, max, label, cls) => {
    const w = max > 0 ? Math.min(100, (val / max) * 100) : 0;
    return '<div class="bar-row"><div class="bar-label">' + label + '</div><div class="bar ' + (cls || "") + '"><i style="width:' + w.toFixed(1) + '%"></i></div></div>';
  };

  // ---------------------------------------------------------------
  // RINGKASAN
  // ---------------------------------------------------------------
  function renderRingkasan() {
    const R = F.monthReport(ym);
    const S = R.settings;
    const T = R.total;
    const stk = F.stock();
    const warn = [];
    if (R.unknown) warn.push(R.unknown + " cup tidak punya resep di master.js, jadi HPP-nya dianggap Rp 0.");
    if (stk.perluBeli.length) warn.push(stk.perluBeli.length + ' bahan perlu dibeli: ' + stk.perluBeli.slice(0, 5).map((r) => U.esc(r.name)).join(", ") + (stk.perluBeli.length > 5 ? ", …" : "") + ' <button type="button" class="linkbtn" data-goto="beli">Lihat daftar beli</button>');
    if (stk.belumDihitung) warn.push("Ada " + stk.belumDihitung + ' bahan yang belum pernah dihitung stok fisiknya. <button type="button" class="linkbtn" data-goto="stok">Hitung stok awal</button>');
    const ps = window.DopaPndiSync.state();
    if (ps.code === "login" || ps.code === "err") warn.push("Pesanan PNDI belum diperbarui di perangkat ini. " + U.esc(ps.msg) + ' <button type="button" class="linkbtn" data-goto="program">Lihat</button>');
    if (ps.unmapped.length) warn.push("Menu PNDI belum punya resep di kasir, stoknya belum terpotong: " + ps.unmapped.map(U.esc).join(", ") + ".");
    if (R.byPay.belum.cups) warn.push("Pesanan PNDI belum lunas: " + num(R.byPay.belum.cups) + " cup, " + rp(R.byPay.belum.omzet) + ". Sudah dihitung sebagai omzet.");
    $("finWarn").innerHTML = warn.map((w) => '<div class="notice">' + w + "</div>").join("");

    $("kpis").innerHTML =
      kpi("Cup terjual", num(T.cups), R.payText(rp)) +
      kpi("Omzet", rp(T.omzet), T.disc ? "sudah dipotong promo " + rp(T.disc) : "", "k-orange") +
      kpi("HPP", rp(T.hpp), T.omzet ? pct(T.hpp / T.omzet) + " dari omzet" : "") +
      kpi("Margin kotor", rp(T.margin), T.omzet ? pct(T.margin / T.omzet) : "") +
      kpi("Bagi hasil investor", rp(R.investor), S.bagi_hasil_pct + "% × omzet cup asli " + rp(R.byCat.cup.omzet)) +
      kpi("Pool manajer", rp(R.pool), S.pool_pct + "% omzet · " + rp(R.poolPerManajer) + " / orang (" + S.jumlah_manajer + ")") +
      kpi("Beban marketing", rp(R.bebanMarketing), num(R.free.marketing.cups) + " cup gratis + biaya " + rp(R.kasMarketing)) +
      kpi("Privilege tim outlet & reward musyrif", rp(R.free.fitri.hpp + R.free.musyrif.hpp), num(R.free.fitri.cups + R.free.musyrif.cups) + " cup gratis, sebesar HPP") +
      kpi("Laba operasional", rp(R.labaOp), "margin − investor − pool − beban", R.labaOp < 0 ? "k-neg" : "") +
      kpi("Laba bersih usaha", rp(R.labaBersih), "setelah biaya tetap " + rp(S.biaya_tetap), R.labaBersih < 0 ? "k-neg" : "k-pos");

    const kindRows = KIND_ORDER.filter((k) => R.byKind[k]).map((k) => {
      const x = R.byKind[k];
      return [U.esc(M.kindLabel(k)), num(x.cups), rp(x.omzet), rp(x.hpp), rp(x.omzet - x.hpp)];
    });
    $("byKind").innerHTML = table(["Jenis", "Cup", "Omzet", "HPP", "Margin"], kindRows, kindRows.length ? ["Total", num(T.cups), rp(T.omzet), rp(T.hpp), rp(T.margin)] : null);

    const locs = Object.values(R.byLoc).sort((a, b) => b.omzet - a.omzet);
    $("byLoc").innerHTML = table(["Lokasi", "Sesi", "Cup", "Omzet", "Margin"], locs.map((l) => [
      '<span class="kind-badge k-' + l.kind + '">' + U.esc(M.kindLabel(l.kind)) + "</span> " + U.esc(l.name), Object.keys(l.sessions).length, num(l.cups), rp(l.omzet), rp(l.omzet - l.hpp),
    ]));

    const B = R.bep;
    const maxBar = Math.max(B.utama || 0, B.sold, B.proj, 1);
    $("bepBox").innerHTML =
      '<div class="bep-status">' + U.esc(B.status) + "</div>" +
      bar(B.sold, maxBar, "Terjual bulan ini: <b>" + num(B.sold) + " cup</b>", "b-blue") +
      bar(B.proj, maxBar, "Proyeksi akhir bulan: <b>" + num(B.proj) + " cup</b>", "b-ghost") +
      bar(B.bepOp || 0, maxBar, "BEP operasional: <b>" + num(B.bepOp) + "</b> (" + num(B.perHari.op) + "/hari)", "b-green") +
      bar(B.bepAll || 0, maxBar, "BEP all-in (investor + pool): <b>" + num(B.bepAll) + "</b> (" + num(B.perHari.all) + "/hari)", "b-orange") +
      bar(B.bepInv || 0, maxBar, "Target investor balik modal: <b>" + num(B.bepInv) + "</b> cup/bln", "b-purple") +
      '<dl class="facts">' +
      "<dt>Target utama</dt><dd><b>" + num(B.utama) + " cup/bln · " + num(B.perHari.utama) + " cup/hari</b></dd>" +
      "<dt>Target aman (+25%)</dt><dd>" + num(B.aman) + " cup/bln</dd>" +
      "<dt>Rata-rata harga / HPP</dt><dd>" + rp(B.avgPrice) + " / " + rp(B.avgHpp) + "</dd>" +
      "<dt>CM operasional / all-in</dt><dd>" + rp(B.cmOp) + " / " + rp(B.cmAll) + " per cup</dd>" +
      "<dt>Dukungan Salman & 1 Liter</dt><dd>" + rp(B.dukungan) + "</dd>" +
      "<dt>Biaya tetap neto</dt><dd>" + rp(B.biayaNeto) + "</dd>" +
      "</dl><p class=\"muted small\">Dasar hitung: " + U.esc(B.basis) + ". Hari berjalan " + R.daysElapsed + "/" + R.daysInMonth + ".</p>";

    const I = F.investor();
    $("invBox").innerHTML =
      '<div class="inv-top"><b>' + rp(I.akumulasi) + "</b><span>dari target " + rp(I.target) + "</span></div>" +
      '<div class="bar b-purple big"><i style="width:' + (I.progress * 100).toFixed(1) + '%"></i></div>' +
      '<dl class="facts">' +
      "<dt>Modal investor</dt><dd>" + rp(I.modal) + " (+" + S.target_roi_pct + "% dalam " + I.targetBulan + " bulan)</dd>" +
      "<dt>Mulai dihitung</dt><dd>" + U.esc(U.fmtDateLong(U.parseYMD(I.mulai))) + "</dd>" +
      "<dt>Sisa pengembalian</dt><dd><b>" + rp(I.sisa) + "</b></dd>" +
      "<dt>Rata-rata per bulan</dt><dd>" + rp(I.perBulan) + "</dd>" +
      "<dt>Perkiraan lunas</dt><dd>" + (I.sisa <= 0 ? "Sudah lunas" : I.early ? "Dihitung setelah 1 bulan berjalan" : I.estBulanLagi == null ? "Belum ada penjualan" : "±" + num(I.estBulanLagi, 1) + " bulan lagi") + "</dd>" +
      "<dt>Bagi hasil bulan ini</dt><dd>" + rp(R.investor) + "</dd></dl>";

    const menus = Object.values(R.byMenu).sort((a, b) => b.omzet - a.omzet);
    $("byMenu").innerHTML = table(["Varian", "Ukuran", "Cup", "Omzet", "HPP/cup", "Margin"], menus.map((m) => [
      U.esc(m.name), U.esc(m.size), num(m.cups), rp(m.omzet), rp(m.unit), rp(m.omzet - m.hpp) + ' <small class="muted">' + (m.omzet ? pct((m.omzet - m.hpp) / m.omzet) : "") + "</small>",
    ]), null, "t-menu");
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-goto]");
    if (b) { tab = b.dataset.goto; render(); window.scrollTo(0, 0); }
  });
  $("btnFinPdf").addEventListener("click", () => {
    try {
      const name = window.DopaFinPDF.download(ym);
      toast("PDF diunduh: " + name);
    } catch (err) {
      console.error(err);
      toast("Gagal membuat PDF: " + (err.message || err), true, 6000);
    }
  });

  // ---------------------------------------------------------------
  // BELI: keputusan purchasing harian (ROP per bahan dari tim inventory & purchasing)
  // ---------------------------------------------------------------
  let receiving = null; // id pesanan yang sedang dicatat kedatangannya di form belanja
  let poMat = null;
  let ropDirty = false; // jangan gambar ulang tabel ROP saat admin sedang mengubahnya
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return F.ymdOf(d); };
  const kemasan = (r, qty) => { const k = M.ROP[r.code].kel, n = qty / k; return k === r.packQty && k > 1 && Number.isInteger(n) ? " (" + num(n) + " kemasan)" : ""; };

  function renderBeli() {
    const stk = F.stock();
    const need = stk.perluBeli.slice().sort((a, b) => (b.status === "HABIS") - (a.status === "HABIS") || b.telat - a.telat || a.qty / a.rop - b.qty / b.rop);
    const warn = [];
    const belum = stk.rows.filter((r) => r.status === "BELUM DIHITUNG" && r.rop != null);
    if (belum.length) warn.push(belum.length + " bahan belum pernah dihitung stoknya, jadi belum bisa dipantau: " + belum.slice(0, 6).map((r) => U.esc(r.name)).join(", ") + (belum.length > 6 ? ", …" : "") + '. <button type="button" class="linkbtn" data-goto="stok">Hitung stok</button>');
    const lastCount = Math.max(0, ...Store.listOf("adjust").filter((a) => a.kind === "hitung").map((a) => Date.parse(a.created_at) || 0));
    if (lastCount && Date.now() - lastCount > 7 * 86400000) warn.push("Opname terakhir " + U.esc(U.fmtDateShort(lastCount)) + '. Sudah waktunya hitung stok fisik lagi. <button type="button" class="linkbtn" data-goto="stok">Hitung stok</button>');
    $("beliWarn").innerHTML = warn.map((w) => '<div class="notice">' + w + "</div>").join("");
    $("beliSum").textContent = need.length ? need.length + " bahan · perkiraan " + rp(need.reduce((s, r) => s + r.saran * r.unitPrice, 0)) : "";
    $("beliList").innerHTML = !need.length
      ? '<div class="notice ok">' + (belum.length ? "Bahan yang sudah dihitung masih di atas batas." : "Semua bahan masih di atas batas. Tidak ada yang perlu dibeli hari ini.") + "</div>"
      : M.JALUR.map((j) => {
        const rows = need.filter((r) => r.jalur === j.id);
        if (!rows.length) return "";
        return '<div class="panel beli-grp"><div class="beli-gh"><div><h3>' + j.label + '</h3><div class="muted small">' + j.info + "</div></div>" +
          '<button type="button" class="btn btn-ghost btn-small" data-copy="' + j.id + '">Salin daftar</button></div>' +
          rows.map((r) => '<div class="beli-row"><div class="beli-n"><b>' + U.esc(r.name) + "</b>" +
            (r.status === "HABIS" ? '<span class="st s-bad">HABIS</span>' : r.telat ? '<span class="st s-bad">BISA HABIS SEBELUM DATANG</span>' : "") +
            "<small>Sisa " + num(Math.max(0, r.qty)) + " " + U.esc(r.unit) + " · batas " + num(r.rop) + (r.naik ? " (naik, pemakaian meningkat)" : "") + (r.daily > 0 && r.qty > 0 ? " · cukup ±" + num(r.daysLeft, 1) + " hari" : "") + (r.dipesan ? " · sedang dipesan " + num(r.dipesan) : "") + "</small></div>" +
            '<div class="beli-q"><b>' + num(r.saran) + " " + U.esc(r.unit) + "</b><small>" + kemasan(r, r.saran).trim() + "</small><small>±" + rp(r.saran * r.unitPrice) + "</small></div>" +
            (j.hari ? '<button type="button" class="btn btn-primary btn-small" data-po="' + r.code + '" data-qty="' + r.saran + '">Sudah dipesan</button>'
              : '<button type="button" class="btn btn-primary btn-small" data-belanja="' + r.code + '" data-qty="' + r.saran + '">Catat belanja</button>') + "</div>").join("") + "</div>";
      }).join("");

    const today = U.todayYMD();
    const pos = Store.listOf("po").filter((p) => p.status === "dipesan").sort((a, b) => (a.eta < b.eta ? -1 : 1));
    $("poList").innerHTML = pos.length ? pos.map((p) => {
      const m = M.MAT[p.material] || { name: p.material, unit: "" };
      return '<li class="buy-row"><div><b>' + U.esc(m.name) + " · " + num(p.qty) + " " + U.esc(m.unit) + "</b><small>Dipesan " + U.esc(U.fmtDateShort(U.parseYMD(p.order_date))) + " · perkiraan datang " + U.esc(U.fmtDateShort(U.parseYMD(p.eta))) + "</small>" +
        (p.eta < today ? '<span class="st s-bad">TELAT, HUBUNGI PENJUAL</span>' : "") + "</div>" +
        '<div class="buy-amt"><button type="button" class="btn btn-primary btn-small" data-terima="' + p.id + '">Barang datang</button><button type="button" class="h-btn" data-batalpo="' + p.id + '">Batal</button></div></li>';
    }).join("") : '<li class="muted center" style="padding:10px">Tidak ada pesanan yang ditunggu.</li>';
    if (!ropDirty) renderRop(stk);
  }

  function renderRop(stk) {
    const own = Cloud.isAdmin();
    const inp = (r, k, v) => (own ? '<input type="number" min="0" step="any" class="rop-in" data-rop="' + r.code + '" data-k="' + k + '" value="' + v + '" aria-label="' + (k === "rop" ? "ROP " : "Jumlah order ") + U.esc(r.name) + '">' : num(v));
    $("ropTable").innerHTML = '<p class="muted">Batas hari ini bisa lebih tinggi dari ROP tim kalau pemakaian sedang naik.</p>' +
      table(["Bahan", "Jalur", "ROP tim", "Batas hari ini", "Sekali order", "Sisa stok"], stk.rows.filter((r) => r.rop != null).map((r) => [
        U.esc(r.name) + ' <small class="muted">' + U.esc(r.unit) + "</small>", U.esc(M.JALUR.find((j) => j.id === r.jalur).label), inp(r, "rop", r.ropTim), num(r.rop), inp(r, "order", r.order), r.status === "BELUM DIHITUNG" ? "belum dihitung" : num(r.qty),
      ]), null, "t-rop") + (own ? '<button type="button" class="btn btn-primary btn-small" id="btnRop">Simpan perubahan ROP</button>' : "");
  }
  $("ropTable").addEventListener("input", () => { ropDirty = true; });
  $("ropTable").addEventListener("click", (e) => {
    if (e.target.id !== "btnRop") return;
    const v = {};
    let bad = false;
    $("ropTable").querySelectorAll("[data-rop]").forEach((i) => {
      const n = Number(i.value), k = i.dataset.k, c = i.dataset.rop;
      if (i.value === "" || !(n >= 0) || (k === "order" && !(n > 0))) { bad = true; return; }
      if (n !== M.ROP[c][k]) (v[c] = v[c] || {})[k] = n; // hanya yang berbeda dari dokumen tim
    });
    if (bad) { toast("Ada angka yang kosong atau tidak valid.", true); return; }
    ropDirty = false;
    Store.setSetting("rop", v);
    toast("Batas ROP disimpan.");
  });

  function openBelanja(code, qty) {
    const m = M.MAT[code];
    tab = "belanja";
    $("buyMat").value = code;
    prefillBuy();
    $("buyQty").value = qty;
    $("buyTotal").value = Math.round(F.priceTable(F.ymOf(new Date()))[code].used * qty);
    $("buyDate").value = U.todayYMD();
    hintBuy();
    render();
    window.scrollTo(0, 0);
    toast("Cek jumlah dan harga " + m.name + ", lalu klik Simpan belanja.", false, 5000);
  }
  $("tab-beli").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.po) {
      poMat = d.po;
      const m = M.MAT[poMat], j = M.JALUR.find((x) => x.id === M.ROP[poMat].jalur);
      $("poName").textContent = m.name + " · " + j.label;
      $("poUnit").textContent = m.unit;
      $("poQty").value = d.qty;
      $("poEta").value = addDays(j.hari);
      openModal($("modalPo"));
    } else if (d.belanja) { receiving = null; openBelanja(d.belanja, Number(d.qty)); }
    else if (d.terima) {
      const p = Store.listOf("po").find((x) => x.id === d.terima);
      if (p) { openBelanja(p.material, Number(p.qty)); receiving = p.id; }
    } else if (d.batalpo) {
      if (confirm("Batalkan pesanan ini? Bahannya akan muncul lagi di daftar beli kalau masih di bawah batas.")) Store.putRow("po", { id: d.batalpo, status: "batal" });
    } else if (d.copy) {
      const rows = F.stock().perluBeli.filter((r) => r.jalur === d.copy);
      const text = "Order Dopamilk, " + U.fmtDateLong(new Date()) + ":\n" + rows.map((r) => "- " + r.name + ": " + num(r.saran) + " " + r.unit).join("\n");
      try { await navigator.clipboard.writeText(text); toast("Daftar disalin. Tinggal tempel di WhatsApp."); }
      catch (err) { window.prompt("Salin daftar ini:", text.replace(/\n/g, "; ")); }
    }
  });
  $("poForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const qty = Number($("poQty").value);
    if (!(qty > 0)) { toast("Isi jumlah yang dipesan.", true); return; }
    Store.putRow("po", { material: poMat, qty, jalur: M.ROP[poMat].jalur, order_date: U.todayYMD(), eta: $("poEta").value || U.todayYMD(), status: "dipesan", note: null });
    closeModal($("modalPo"));
    toast("Pesanan " + M.MAT[poMat].name + " dicatat.");
  });

  // ---------------------------------------------------------------
  // STOK
  // ---------------------------------------------------------------
  const STATUS_CLS = { AMAN: "s-ok", BELI: "s-warn", HABIS: "s-bad", BHP: "s-mute", HARIAN: "s-mute", "SESUAI PESANAN": "s-mute", "-": "s-mute", "BELUM DIHITUNG": "s-mute" };
  function renderStok() {
    const stk = F.stock();
    $("stokKpis").innerHTML =
      kpi("Bisa buat (perkiraan)", num(stk.kapasitas) + " cup",
        stk.limit
          ? "dibatasi " + U.esc(stk.limit.name) + ": sisa " + num(stk.limit.qty, 1) + " " + U.esc(stk.limit.unit) +
            (stk.limit.qty <= 0 ? " · catat belanja atau hitung ulang" : "") +
            (stk.basicUncounted.length ? " · belum dihitung: " + U.esc(stk.basicUncounted.join(", ")) : "")
          : "isi Hitung stok fisik dulu", "k-orange") +
      kpi("Nilai persediaan", rp(stk.nilai), "bahan " + rp(stk.nilaiBahan) + " · kemasan " + rp(stk.nilaiKemasan)) +
      kpi("Perlu dibeli", stk.perluBeli.length + " bahan", stk.perluBeli.length ? stk.perluBeli.slice(0, 3).map((r) => U.esc(r.name)).join(", ") : "semua aman", stk.perluBeli.length ? "k-neg" : "k-pos") +
      kpi("Belum dihitung", stk.belumDihitung + " bahan", "lakukan hitung stok awal sekali");
    let rows = stk.rows.filter((r) => r.status !== "-" || r.counted);
    if (stokFilter === "beli") rows = rows.filter((r) => r.perlu);
    else if (stokFilter !== "all") rows = rows.filter((r) => r.cat === stokFilter);
    const S = stk.settings;
    $("stokList").innerHTML = rows.length ? rows.map((r) =>
      '<div class="stok-row">' +
      '<div class="sr-top"><b>' + U.esc(r.name) + '</b><span class="st ' + (STATUS_CLS[r.status] || "") + '">' + r.status + "</span></div>" +
      '<div class="sr-qty"><b class="' + (r.qty < 0 ? "neg" : "") + '">' + num(r.qty, 1) + "</b> " + U.esc(r.unit) +
      (r.bisaBuat != null ? ' <span class="muted">· cukup ±' + num(r.bisaBuat) + " cup</span>" : "") + "</div>" +
      '<div class="sr-meta">' +
      (r.counted ? "Hitung " + num(r.counted.qty, 1) + " (" + U.esc(U.fmtDateShort(r.counted.at)) + ")" : "Belum dihitung") +
      " · masuk +" + num(r.masuk, 1) + " · terpakai −" + num(r.keluar, 1) +
      (r.rop != null ? " · batas beli " + num(r.rop) : "") + (r.dipesan ? " · sedang dipesan " + num(r.dipesan) : "") +
      (r.daily > 0 ? " · ±" + num(r.daily, 1) + "/hari · sisa ±" + num(r.daysLeft, 1) + " hari" : "") +
      (M.NO_ROP[r.code] ? " · " + U.esc(M.NO_ROP[r.code].info) : "") +
      " · " + rp(r.nilai) + "</div></div>"
    ).join("") : '<p class="muted center">Tidak ada bahan di filter ini.</p>';
    $("stokList").insertAdjacentHTML("afterbegin", '<p class="muted small">Status BELI = stok di bawah batas ROP dari tim purchasing. Batasnya naik otomatis kalau pemakaian ' + S.rop_window_hari + ' hari terakhir lebih tinggi dari dasar November 2026.</p>');
    renderTarget(stk);
    const caps = stk.capacity.slice().sort((a, b) => a.cups - b.cups);
    $("capList").innerHTML = table(["Varian", "Bisa buat", "Dibatasi oleh"], caps.map((c) => [U.esc(c.name), num(c.cups) + " " + (c.cat === "liter" ? "botol" : "cup"), U.esc(c.limitBy)]));
  }
  function renderTarget(stk) {
    const n = Math.max(0, Math.floor(Number($("inpTarget").value) || 0));
    if (!n) { $("targetOut").innerHTML = '<p class="muted">Isi target untuk cek apakah stok cukup dan berapa biaya belanja kekurangannya.</p>'; return; }
    const r = F.target(stk || F.stock(), n);
    $("targetOut").innerHTML =
      '<div class="notice ' + (r.cukup ? "ok" : "") + '">' + (r.cukup ? "Stok cukup untuk " + n + " cup." : r.kurang.length + " bahan kurang. Perkiraan belanja: <b>" + rp(r.biaya) + "</b>") + "</div>" +
      (r.kurang.length ? table(["Bahan", "Butuh", "Ada", "Kurang", "Biaya"], r.kurang.map((l) => [U.esc(l.name), num(l.need, 1) + " " + U.esc(l.unit), num(l.have, 1), num(l.short, 1), rp(l.cost)])) : "");
  }
  $("inpTarget").addEventListener("input", () => renderTarget());
  $("stokFilter").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sf]");
    if (!b) return;
    stokFilter = b.dataset.sf;
    $("stokFilter").querySelectorAll(".fchip").forEach((x) => x.classList.toggle("active", x === b));
    renderStok();
  });

  // hitung stok fisik
  $("btnCount").addEventListener("click", () => {
    const stk = F.stock();
    let cat = "";
    $("countList").innerHTML = stk.rows.map((r) => {
      const head = r.cat !== cat ? '<div class="count-cat">' + U.esc((cat = r.cat)) + "</div>" : "";
      const v = Math.max(0, Math.round(r.qty * 10) / 10);
      const pack = Number(r.packQty) || 1;
      return head + '<div class="count-row"><div class="cr-name"><b>' + U.esc(r.name) + "</b><small>" +
        (r.counted ? "sistem: " + num(r.qty, 1) + " " + U.esc(r.unit) : "belum pernah dihitung") +
        (pack > 1 ? " · 1 kemasan = " + num(pack) + " " + U.esc(r.unit) : "") + "</small></div>" +
        (pack > 1
          ? '<label class="cr-pack"><input type="number" min="0" step="any" inputmode="decimal" data-pack="' + pack + '" placeholder="0"><em>kemasan</em></label><span class="cr-eq">=</span>'
          : '<span class="cr-pack"></span><span class="cr-eq"></span>') +
        '<label class="cr-total"><input type="number" min="0" step="any" inputmode="decimal" data-code="' + r.code + '" data-unit="' + U.esc(r.unit) + '" data-name="' + U.esc(r.name) + '" data-packsize="' + pack + '" data-sys="' + v + '" data-new="' + (r.counted ? 0 : 1) + '" value="' + (r.counted ? v : "") + '" placeholder="' + (r.counted ? "" : "isi") + '"><em>' + U.esc(r.unit) + "</em></label></div>";
    }).join("");
    openModal($("modalCount"));
  });
  // isi jumlah kemasan -> total satuan terisi otomatis (mis. 2 kemasan sealer = 2.400 pcs)
  $("countList").addEventListener("input", (e) => {
    const pk = e.target.closest("input[data-pack]");
    if (!pk) return;
    const total = pk.closest(".count-row").querySelector("input[data-code]");
    if (pk.value === "") return;
    total.value = Math.round(Number(pk.value) * Number(pk.dataset.pack) * 10) / 10;
  });
  $("btnCountSave").addEventListener("click", () => {
    const changed = [];
    $("countList").querySelectorAll("input[data-code]").forEach((inp) => {
      if (inp.value === "") return;
      const v = Number(inp.value);
      if (!isFinite(v) || v < 0) return;
      if (inp.dataset.new === "1" || Math.abs(v - Number(inp.dataset.sys)) > 1e-9) changed.push({ inp, v });
    });
    // cek salah satuan: angka sangat kecil dibanding 1 kemasan (mis. sealer diisi 2 padahal satuannya pcs)
    const odd = changed.filter((c) => c.v > 0 && Number(c.inp.dataset.packsize) >= 50 && c.v < Number(c.inp.dataset.packsize) / 50);
    if (odd.length && !confirm("Cek satuannya dulu:\n\n" + odd.map((c) => "• " + c.inp.dataset.name + ": " + c.v + " " + c.inp.dataset.unit + " (1 kemasan = " + num(Number(c.inp.dataset.packsize)) + " " + c.inp.dataset.unit + ")").join("\n") +
      "\n\nAngka ini sangat kecil. Kalau maksudnya jumlah kemasan, isi di kolom \"kemasan\".\n\nTetap simpan?")) return;
    let n = 0;
    changed.forEach(({ inp, v }) => {
      Store.putRow("adjust", { material: inp.dataset.code, kind: "hitung", qty: v, note: null });
      n++;
    });
    closeModal($("modalCount"));
    toast(n ? n + " hitungan stok disimpan." : "Tidak ada perubahan.");
  });

  // ---------------------------------------------------------------
  // BELANJA
  // ---------------------------------------------------------------
  const matOptions = () => {
    let html = "", cat = "";
    M.MATERIALS.forEach((m) => {
      if (m.cat !== cat) { if (cat) html += "</optgroup>"; cat = m.cat; html += '<optgroup label="' + U.esc(cat) + '">'; }
      html += '<option value="' + m.code + '">' + U.esc(m.name) + " (" + U.esc(m.unit) + ")</option>";
    });
    return html + "</optgroup>";
  };
  $("buyMat").innerHTML = matOptions();
  $("buyDate").value = U.todayYMD();
  function prefillBuy() {
    const m = M.MAT[$("buyMat").value];
    if (!m) return;
    const pt = F.priceTable(F.ymOf(new Date()))[m.code];
    $("buyUnit").textContent = m.unit;
    $("buyQty").value = m.packQty;
    $("buyTotal").value = Math.round(pt.used * m.packQty);
    hintBuy();
  }
  function hintBuy() {
    const m = M.MAT[$("buyMat").value];
    const q = Number($("buyQty").value), tot = Number($("buyTotal").value);
    const pt = F.priceTable(F.ymOf(new Date()))[m.code];
    const unit = q > 0 ? tot / q : 0;
    const diff = pt.used ? (unit - pt.used) / pt.used : 0;
    $("buyHint").innerHTML = "1 kemasan standar = " + num(m.packQty) + " " + U.esc(m.unit) + " (" + rp(m.packPrice) + "). " +
      (q > 0 ? "Harga per " + U.esc(m.unit) + ": <b>" + rp(unit) + "</b>" + (Math.abs(diff) >= 0.005 ? ' <span class="' + (diff > 0 ? "neg" : "pos") + '">(' + (diff > 0 ? "+" : "") + pct(diff) + " dari harga aktif)</span>" : "") : "");
  }
  $("buyMat").addEventListener("change", () => { receiving = null; prefillBuy(); });
  $("buyQty").addEventListener("input", hintBuy);
  $("buyTotal").addEventListener("input", hintBuy);
  prefillBuy();
  $("buyForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const qty = Number($("buyQty").value), total = Number($("buyTotal").value);
    if (!(qty > 0) || !(total >= 0)) { toast("Isi jumlah dan total harga dengan benar.", true); return; }
    const m = M.MAT[$("buyMat").value];
    Store.putRow("purchase", { buy_date: $("buyDate").value || U.todayYMD(), material: m.code, qty, total, note: $("buyNote").value.trim() || null });
    if (receiving) { Store.putRow("po", { id: receiving, status: "diterima" }); receiving = null; }
    $("buyNote").value = "";
    toast("Belanja " + m.name + " " + num(qty) + " " + m.unit + " · " + rp(total) + " disimpan. Stok bertambah.");
    ym = F.ymOf(U.parseYMD($("buyDate").value || U.todayYMD()));
    prefillBuy();
  });

  // ---------------------------------------------------------------
  // PROGRAM: privilege Fitri, Dopa Fams, reward musyrif, marketing
  // ---------------------------------------------------------------
  function renderProgram() {
    renderPndi();
    const { start, end } = F.monthBounds(ym);
    const all = window.DopaProg.list(start, end);
    const of = (t) => all.filter((i) => Store.tipeOf(i) === t);
    const exp = Store.listOf("expense").filter((x) => { const d = U.parseYMD(x.exp_date).getTime(); return d >= start && d < end; })
      .sort((a, b) => (b.exp_date > a.exp_date ? 1 : b.exp_date < a.exp_date ? -1 : Date.parse(b.created_at) - Date.parse(a.created_at)));
    const own = Cloud.isAdmin();
    const R = own ? F.monthReport(ym) : null; // HPP hanya untuk admin
    const cost = (t) => (own ? "HPP " + rp(R.free[t].hpp) : "cup gratis");
    const fams = of("fams"), mk = of("marketing");
    const kas = exp.reduce((s, x) => s + Number(x.amount), 0);
    $("progKpis").innerHTML =
      kpi("Privilege tim outlet (Fitri)", of("fitri").length + " cup", cost("fitri")) +
      kpi("Privilege Dopa Fams", fams.length + " cup", "dibayar " + rp(fams.reduce((s, i) => s + i.price, 0))) +
      kpi("Reward musyrif", of("musyrif").length + " cup", cost("musyrif")) +
      kpi("Marketing", mk.length + " cup", (own ? "HPP " + rp(R.free.marketing.hpp) + " · " : "") + "biaya " + rp(kas), "k-orange");
    $("expList").innerHTML = exp.length ? exp.map((x) => '<li class="buy-row"><div><b>' + U.esc(x.name) + "</b><small>" + U.esc(U.fmtDateShort(U.parseYMD(x.exp_date))) + (x.note ? " · " + U.esc(x.note) : "") +
      '</small></div><div class="buy-amt">' + rp(x.amount) + '<button type="button" class="h-btn" data-delexp="' + x.id + '">Hapus</button></div></li>').join("") : '<li class="muted center" style="padding:14px">Belum ada biaya marketing di bulan ini.</li>';
    const names = M.PROGRAM.FAMS.concat(fams.map((i) => i.penerima)).filter((n, i, a) => n && a.indexOf(n) === i);
    $("famsTable").innerHTML = table(["Nama", "Cup", "Dibayar", "Terakhir"], names.map((n) => {
      const mine = fams.filter((i) => i.penerima === n);
      return [U.esc(n), mine.length || "-", mine.length ? rp(mine.reduce((s, i) => s + i.price, 0)) : "-", mine.length ? U.esc(U.fmtDateShort(mine[0].created_at)) : "-"];
    }), fams.length ? ["Total", fams.length, rp(fams.reduce((s, i) => s + i.price, 0)), ""] : null);
    $("fitriTable").innerHTML = table(["Tanggal", "Menu"], of("fitri").map((i) => [U.esc(U.fmtDateShort(i.created_at)), U.esc(i.menu_name)]));
    $("freeTable").innerHTML = table(["Tanggal", "Program", "Penerima", "Menu", "Keterangan"], all.filter((i) => ["musyrif", "marketing"].includes(i.tipe)).map((i) => [
      U.esc(U.fmtDateShort(i.created_at)), U.esc(M.PROGRAM.LABEL[i.tipe]), U.esc(i.penerima || "-"), U.esc(i.menu_name) + ' <small class="muted">' + U.esc(M.sizeLabel(i)) + "</small>", U.esc(i.catatan || "-"),
    ]));
  }
  function renderPndi() {
    const s = window.DopaPndiSync.state();
    $("pndiBox").innerHTML = "<p class=\"muted\">Pesanan harian di Dashboard PNDI mulai " + U.esc(U.fmtDateLong(U.parseYMD(window.DopaPndiSync.START))) + " otomatis masuk omzet dan stok.</p>" +
      (s.code === "ok" ? "<p><b>Tersambung.</b> " + num(s.cups) + " cup, terakhir dicek " + U.fmtTime(s.at) + ".</p>"
        : "<p><b>" + U.esc(s.msg) + "</b></p>" + (s.code === "login" ? '<p><a href="../dopamilk-dashboard/mitra.html">Buka Dashboard PNDI untuk login</a></p>' : "")) +
      (s.unmapped.length ? "<p class=\"neg\">Menu yang belum dikenali (omzet masuk, stok belum terpotong): " + s.unmapped.map(U.esc).join(", ") + "</p>" : "");
  }
  window.DopaPndiSync.onDone(() => render());
  $("btnPndi").addEventListener("click", async () => {
    $("btnPndi").disabled = true;
    const s = await window.DopaPndiSync.sync();
    $("btnPndi").disabled = false;
    toast(s.code === "ok" ? "Pesanan PNDI sudah diperbarui." : s.msg, s.code !== "ok");
  });
  $("expDate").value = U.todayYMD();
  $("expForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("expName").value.trim(), amount = Math.round(Number($("expAmt").value));
    if (!name || !(amount > 0)) { toast("Isi keperluan dan jumlah biayanya.", true); return; }
    const d = $("expDate").value || U.todayYMD();
    Store.putRow("expense", { exp_date: d, kind: "marketing", name, amount, note: $("expNote").value.trim() || null });
    ["expName", "expAmt", "expNote"].forEach((id) => { $(id).value = ""; });
    ym = d.slice(0, 7);
    render();
    toast("Biaya marketing tersimpan: " + rp(amount));
  });
  $("expList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-delexp]");
    if (b && confirm("Hapus biaya marketing ini?")) Store.removeRow("expense", b.dataset.delexp);
  });

  function renderBelanja() {
    const { start, end } = F.monthBounds(ym);
    const inMonth = Store.listOf("purchase").filter((p) => { const d = U.parseYMD(p.buy_date).getTime(); return d >= start && d < end; })
      .sort((a, b) => (b.buy_date > a.buy_date ? 1 : b.buy_date < a.buy_date ? -1 : Date.parse(b.created_at) - Date.parse(a.created_at)));
    const total = inMonth.reduce((s, p) => s + Number(p.total), 0);
    $("buySum").innerHTML = inMonth.length + " transaksi · total belanja <b>" + rp(total) + "</b>";
    $("buyList").innerHTML = inMonth.length ? inMonth.map((p) => {
      const m = M.MAT[p.material] || { name: p.material, unit: "" };
      return '<li class="buy-row"><div><b>' + U.esc(m.name) + "</b><small>" + U.esc(U.fmtDateShort(U.parseYMD(p.buy_date))) + " · " + num(p.qty, 1) + " " + U.esc(m.unit) +
        " · " + rp(Number(p.total) / Number(p.qty)) + "/" + U.esc(m.unit) + (p.note ? " · " + U.esc(p.note) : "") + "</small></div>" +
        '<div class="buy-amt">' + rp(p.total) + '<button type="button" class="h-btn" data-delbuy="' + p.id + '">Hapus</button></div></li>';
    }).join("") : '<li class="muted center" style="padding:14px">Belum ada belanja di bulan ini.</li>';
    const pt = F.priceTable(ym);
    const own = Cloud.isAdmin();
    $("priceTable").innerHTML = table(["Bahan", "Harga awal", "Harga dipakai", "Sumber"].concat(own ? ["Buffer", "HPP / satuan"] : []).concat(["Perubahan"]), M.MATERIALS.map((m) => {
      const x = pt[m.code];
      const ch = x.change;
      return [U.esc(m.name) + ' <small class="muted">/' + U.esc(m.unit) + "</small>", rp2(x.def), "<b>" + rp2(x.used) + "</b>", U.esc(x.source)]
        .concat(own ? ["+" + Math.round(((m.buffer || 1) - 1) * 100) + "%", rp2(x.hpp)] : [])
        .concat([Math.abs(ch) < 0.0005 ? "-" : '<span class="' + (ch > 0 ? "neg" : "pos") + '">' + (ch > 0 ? "+" : "") + pct(ch) + "</span>"]);
    }), null, "t-price");
  }
  const rp2 = (v) => (v >= 100 ? rp(v) : "Rp " + num(v, 2));
  $("buyList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-delbuy]");
    if (!b) return;
    const p = Store.listOf("purchase").find((x) => x.id === b.dataset.delbuy);
    const m = p && (M.MAT[p.material] || { name: p.material });
    if (p && confirm("Hapus belanja " + m.name + " " + rp(p.total) + "?\nStok dan HPP akan dihitung ulang.")) Store.removeRow("purchase", p.id);
  });

  // ---------------------------------------------------------------
  // HPP
  // ---------------------------------------------------------------
  function renderHpp() {
    const rows = F.hppTable(ym);
    const order = { cup: 0, salman: 1, liter: 2 };
    rows.sort((a, b) => order[a.cat] - order[b.cat] || a.name.localeCompare(b.name));
    const cell = (r, tier) => {
      const p = r.prices[tier];
      if (p == null) return '<span class="muted">-</span>';
      const m = (p - r.hpp) / p;
      return rp(p) + ' <small class="' + (m < 0.4 ? "neg" : "muted") + '">' + pct(m) + "</small>";
    };
    $("hppTable").innerHTML = table(["Varian", "Kategori", "HPP", "Event", "Outlet", "Salman"], rows.map((r) => [
      U.esc(r.name) + (r.assumed ? ' <small class="neg" title="Takaran belum ada di Excel">*asumsi</small>' : ""), U.esc(CAT_LABEL[r.cat] || r.cat), "<b>" + rp(r.hpp) + "</b>", cell(r, "event"), cell(r, "outlet"), cell(r, "salman"),
    ]), null, "t-hpp") + '<p class="muted small">*Kopi Aren Latte Large belum ada takarannya di Excel; sementara memakai takaran Reguler dengan cup 18oz. Ubah di <code>js/master.js</code> kalau sudah ada takaran resmi.</p>';
  }

  // ---------------------------------------------------------------
  // PENGATURAN
  // ---------------------------------------------------------------
  const FIELDS = [
    ["modal_investor", "Modal investor (Rp)", 1],
    ["bagi_hasil_pct", "Bagi hasil investor (% omzet cup asli)", 0.1],
    ["target_roi_pct", "Target imbal hasil (%)", 0.1],
    ["target_bulan", "Target balik modal (bulan)", 1],
    ["investor_mulai", "Mulai hitung bagi hasil", "date"],
    ["pool_pct", "Pool manajer (% total omzet)", 0.1],
    ["jumlah_manajer", "Jumlah manajer", 1],
    ["biaya_tetap", "Biaya tetap per bulan (Rp)", 1],
    ["target_laba", "Target laba bersih per bulan (Rp)", 1],
    ["hari_operasional", "Hari operasional per bulan", 1],
    ["rop_window_hari", "Rata-rata pemakaian dari N hari terakhir", 1],
  ];
  let setDirty = false;
  function renderSettings() {
    const S = F.settings();
    if (!setDirty) {
      $("setForm").innerHTML = FIELDS.map(([k, label, step]) =>
        '<label class="field"><span>' + label + "</span>" +
        (step === "date" ? '<input type="date" name="' + k + '" value="' + U.esc(S[k]) + '">' : '<input type="number" name="' + k + '" step="' + step + '" min="0" value="' + U.esc(S[k]) + '">') + "</label>"
      ).join("") + '<button type="submit" class="btn btn-primary btn-big">Simpan pengaturan</button>' +
        '<button type="button" class="btn btn-ghost" id="btnSetReset">Kembalikan ke angka Excel</button>';
      const rb = $("btnSetReset");
      rb.addEventListener("click", () => {
        if (!confirm("Kembalikan semua parameter ke angka awal dari Excel?")) return;
        saveSettings(Object.assign({}, M.FINANCE_DEFAULTS));
        setDirty = false;
        toast("Parameter dikembalikan ke angka Excel.");
      });
    }
    $("setInfo").innerHTML =
      "<p>" + (Cloud.enabled ? "Login sebagai <b>" + U.esc(Cloud.email()) + "</b> (admin). Akun tim lain hanya bisa membuka Stok dan Belanja." : "Mode lokal: semua data hanya di perangkat ini.") + "</p>" +
      "<p>Lokasi tetap: " + M.LOCATIONS.map((l) => U.esc(l.name) + " (" + U.esc(M.kindLabel(l.kind)) + ", " + U.esc(M.tierLabel(l.tier)) + ")").join("; ") + ".</p>" +
      "<p>Harga jual per lokasi, resep, daftar bahan, dan lokasi tetap diatur di <code>js/master.js</code>. Harga beli bahan diatur lewat menu Belanja.</p>" +
      "<p>" + M.MATERIALS.length + " bahan · " + Object.keys(M.RECIPES).length + " resep · " + M.PRODUCTS.length + " produk.</p>";
  }
  // parameter stok disimpan di baris "stock" (bisa dibaca tim), sisanya "finance" (khusus admin)
  function saveSettings(v) {
    const fin = {}, stk = {};
    Object.keys(v).forEach((k) => { (M.STOCK_KEYS.includes(k) ? stk : fin)[k] = v[k]; });
    Store.setSetting("finance", fin);
    Store.setSetting("stock", stk);
  }
  $("setForm").addEventListener("input", () => { setDirty = true; });
  $("setForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = {};
    FIELDS.forEach(([k, , step]) => {
      const inp = $("setForm").elements[k];
      v[k] = step === "date" ? inp.value || M.FINANCE_DEFAULTS[k] : Number(inp.value) || 0;
    });
    saveSettings(v);
    setDirty = false;
    toast("Pengaturan disimpan. Semua angka dihitung ulang.");
  });

  // ---------------------------------------------------------------
  // BACKUP: semua data yang ada di perangkat ini (sudah tersinkron dari cloud)
  // ---------------------------------------------------------------
  function saveFile(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const stamp = () => { const d = new Date(); return F.ymdOf(d) + "_" + String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0"); };
  const clean = (rows) => rows.map((r) => { const o = Object.assign({}, r); delete o._dirty; return o; });
  $("btnBackupJson").addEventListener("click", () => {
    const data = {
      app: "Automasi Pencatatan Dopa", dibuat: new Date().toISOString(), oleh: Cloud.email ? Cloud.email() : "",
      events: clean(Store.allEvents()), order_items: clean(Store.allItems()),
      purchases: clean(Store.listOf("purchase")), stock_adjustments: clean(Store.listOf("adjust")), expenses: clean(Store.listOf("expense")), purchase_orders: clean(Store.listOf("po")), rop: Store.getSetting("rop") || {},
      settings: { finance: F.settings() },
    };
    const name = "Backup_Dopamilk_" + stamp() + ".json";
    saveFile(name, JSON.stringify(data, null, 1), "application/json");
    $("backupInfo").textContent = "Terunduh: " + name + " · " + data.events.length + " sesi, " + data.order_items.length + " pesanan, " + data.purchases.length + " belanja.";
  });
  $("btnBackupCsv").addEventListener("click", () => {
    const evs = {};
    Store.allEvents().forEach((e) => { evs[e.id] = e; });
    const q = (v) => { const t = v == null ? "" : String(v); return /[",;\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const head = ["Tanggal", "Jam", "Jenis", "Lokasi / event", "Menu", "Ukuran", "Harga dibayar", "Potongan", "Promo", "Bayar", "Status", "Sesi dihapus", "Program", "Penerima", "Keterangan"];
    const rows = Store.allItems().slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).map((it) => {
      const ev = evs[it.event_id] || {};
      const d = new Date(it.created_at);
      return [F.ymdOf(d), U.fmtTime(d), M.kindLabel(M.kindOf(ev)), ev.location || ev.name || "", it.menu_name, M.sizeLabel(it), it.price,
        Number(it.discount_amount) || 0, it.discount_label || "", M.payLabel(it.payment), it.voided ? "BATAL" : "OK", ev.deleted ? "ya" : "",
        M.PROGRAM.LABEL[it.tipe] || "", it.penerima || "", it.catatan || ""];
    });
    // pemisah titik koma + BOM supaya langsung rapi dibuka Excel versi Indonesia
    const csv = "\ufeff" + [head].concat(rows).map((r) => r.map(q).join(";")).join("\r\n");
    const name = "Penjualan_Dopamilk_" + stamp() + ".csv";
    saveFile(name, csv, "text/csv;charset=utf-8");
    $("backupInfo").textContent = "Terunduh: " + name + " · " + rows.length + " baris.";
  });

  // ---------------------------------------------------------------
  Store.onChange(render);
  renderSync(Cloud.getState());
  render();
  Cloud.init().then(async () => {
    if (Cloud.enabled && Cloud.hasSession()) await Cloud.checkAdmin();
    if (Cloud.enabled && !Cloud.hasSession()) openModal($("modalLogin"));
    render();
  });
})();
