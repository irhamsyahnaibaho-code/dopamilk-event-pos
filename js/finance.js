// =====================================================================
// FINANCE - semua hitungan admin (tanpa tampilan):
//   harga bahan (rata-rata belanja + buffer susut) -> HPP per varian
//   stok gudang pusat (hitung fisik + belanja - pemakaian resep) -> ROP & kapasitas
//   laporan bulanan: omzet, HPP, margin, bagi hasil investor, pool manajer, BEP
// Logikanya mengikuti file Excel "Master HPP, BEP & Skema Investor".
// =====================================================================
(function () {
  const M = window.DOPA_MASTER;
  const Store = window.DopaStore;
  const DAY = 86400000;
  const t = (x) => Date.parse(x) || 0;
  const pad2 = (n) => String(n).padStart(2, "0");

  // ---------- tanggal ----------
  const ymOf = (d) => { d = d instanceof Date ? d : new Date(d); return d.getFullYear() + "-" + pad2(d.getMonth() + 1); };
  const ymdOf = (d) => { d = d instanceof Date ? d : new Date(d); return ymOf(d) + "-" + pad2(d.getDate()); };
  function monthBounds(ym) {
    const [y, m] = ym.split("-").map(Number);
    return { start: new Date(y, m - 1, 1).getTime(), end: new Date(y, m, 1).getTime(), days: new Date(y, m, 0).getDate() };
  }
  const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const monthLabel = (ym) => { const [y, m] = ym.split("-").map(Number); return MONTHS[m - 1] + " " + y; };
  function addMonths(ym, n) { const [y, m] = ym.split("-").map(Number); return ymOf(new Date(y, m - 1 + n, 1)); }

  // ---------- pengaturan ----------
  function settings() {
    // "finance" = khusus admin; "stock" = parameter stok yang juga dibaca tim
    return Object.assign({}, M.FINANCE_DEFAULTS, Store.getSetting("finance") || {}, Store.getSetting("stock") || {});
  }

  // ---------- penjualan yang dihitung ----------
  // pesanan aktif (tidak dibatalkan) dari sesi yang tidak dihapus
  function sales() {
    const evs = {};
    Store.allEvents().forEach((e) => { evs[e.id] = e; });
    const out = [];
    Store.allItems().forEach((it) => {
      if (it.voided) return;
      const ev = evs[it.event_id];
      if (!ev || ev.deleted) return;
      out.push({ it, ev, ts: t(it.created_at), rec: M.recipeOf(it.menu_id, it.size), rid: M.recipeId(it.menu_id, it.size) });
    });
    return out;
  }

  // ---------- harga bahan ----------
  // used = rata-rata harga beli bulan itu; kalau belum ada belanja bulan itu -> pembelian terakhir;
  // kalau belum pernah belanja -> harga awal dari Excel. hpp = used x buffer susut.
  function priceTable(ym) {
    const { start, end } = monthBounds(ym || ymOf(new Date()));
    const buys = Store.listOf("purchase");
    const out = {};
    M.MATERIALS.forEach((m) => {
      const mine = buys.filter((p) => p.material === m.code && Number(p.qty) > 0);
      const inMonth = mine.filter((p) => { const d = M_ymdTime(p.buy_date); return d >= start && d < end; });
      const before = mine.filter((p) => M_ymdTime(p.buy_date) < end).sort((a, b) => M_ymdTime(a.buy_date) - M_ymdTime(b.buy_date) || t(a.created_at) - t(b.created_at));
      const last = before.length ? before[before.length - 1] : null;
      const sumQ = inMonth.reduce((s, p) => s + Number(p.qty), 0);
      const sumT = inMonth.reduce((s, p) => s + Number(p.total), 0);
      const avg = sumQ > 0 ? sumT / sumQ : null;
      const lastP = last ? Number(last.total) / Number(last.qty) : null;
      const used = avg != null ? avg : lastP != null ? lastP : m.unitPrice;
      out[m.code] = {
        def: m.unitPrice, avg, last: lastP, used,
        source: avg != null ? "Rata-rata bulan ini" : lastP != null ? "Pembelian terakhir" : "Harga awal (Excel)",
        hpp: used * (m.buffer || 1),
        change: m.unitPrice ? (used - m.unitPrice) / m.unitPrice : 0,
        buys: inMonth.length, qtyMonth: sumQ, totalMonth: sumT,
      };
    });
    return out;
  }
  function M_ymdTime(ymd) { const [y, m, d] = String(ymd).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1).getTime(); }

  function recipeCost(rec, pt) {
    if (!rec) return 0;
    let c = 0;
    Object.keys(rec.qty).forEach((code) => { c += rec.qty[code] * ((pt[code] && pt[code].hpp) || 0); });
    return Math.round(c); // dibulatkan per cup, sama seperti kolom TOTAL HPP di Excel
  }

  // ---------- laporan bulanan ----------
  function monthReport(ym) {
    const S = settings();
    const pt = priceTable(ym);
    const { start, end, days } = monthBounds(ym);
    const costCache = {};
    const cost = (rid, rec) => (costCache[rid] != null ? costCache[rid] : (costCache[rid] = recipeCost(rec, pt)));
    const blank = () => ({ cups: 0, omzet: 0, hpp: 0, disc: 0 });
    const add = (o, x) => { o.cups++; o.omzet += x.omzet; o.hpp += x.hpp; o.disc += x.disc; };
    const R = {
      ym, label: monthLabel(ym), settings: S, prices: pt,
      total: blank(), byKind: {}, byLoc: {}, byCat: { cup: blank(), salman: blank(), liter: blank(), lain: blank() },
      byMenu: {}, byPay: Object.fromEntries(M.PAYMENTS.map((p) => [p.id, blank()])), byDay: {}, unknown: 0,
      // cup gratis: bukan penjualan, HPP-nya jadi beban. fams: tetap penjualan (harga khusus)
      free: { fitri: { cups: 0, hpp: 0 }, musyrif: { cups: 0, hpp: 0 }, marketing: { cups: 0, hpp: 0 } }, fams: blank(),
    };
    sales().forEach((s) => {
      if (s.ts < start || s.ts >= end) return;
      const it = s.it;
      const hpp = s.rec ? cost(s.rid, s.rec) : 0;
      if (!s.rec) R.unknown++;
      const ty = Store.tipeOf(it);
      if (Store.isFree(it)) { R.free[ty].cups++; R.free[ty].hpp += hpp; return; }
      const x = { omzet: Number(it.price) || 0, hpp, disc: ty === "jual" ? Number(it.discount_amount) || 0 : 0 };
      if (ty === "fams") add(R.fams, x);
      add(R.total, x);
      const kind = M.kindOf(s.ev);
      add(R.byKind[kind] || (R.byKind[kind] = blank()), x);
      const lkey = kind + "|" + (s.ev.location || s.ev.name);
      add(R.byLoc[lkey] || (R.byLoc[lkey] = Object.assign(blank(), { kind, name: s.ev.location || s.ev.name, sessions: {} })), x);
      R.byLoc[lkey].sessions[s.ev.id] = 1;
      add(R.byCat[s.rec ? s.rec.cat : "lain"], x);
      const mk = s.rid;
      add(R.byMenu[mk] || (R.byMenu[mk] = Object.assign(blank(), { name: it.menu_name, size: M.sizeLabel(it), cat: s.rec ? s.rec.cat : "lain", unit: hpp })), x);
      add(R.byPay[Store.payOf(it)], x);
      const dk = ymdOf(s.ts);
      add(R.byDay[dk] || (R.byDay[dk] = blank()), x);
    });
    const T = R.total;
    T.margin = T.omzet - T.hpp;
    R.investor = (S.bagi_hasil_pct / 100) * R.byCat.cup.omzet;
    R.pool = (S.pool_pct / 100) * T.omzet;
    R.poolPerManajer = S.jumlah_manajer > 0 ? R.pool / S.jumlah_manajer : 0;
    R.kasMarketing = Store.listOf("expense").filter((e) => { const d = M_ymdTime(e.exp_date); return d >= start && d < end; }).reduce((s, e) => s + (Number(e.amount) || 0), 0);
    R.bebanMarketing = R.free.marketing.hpp + R.kasMarketing;
    R.beban = R.bebanMarketing + R.free.fitri.hpp + R.free.musyrif.hpp;
    R.payText = (rp) => M.PAYMENTS.filter((p) => p.id !== "gratis" && (!p.kinds || R.byPay[p.id].cups)).map((p) => p.label + " " + rp(R.byPay[p.id].omzet)).join(" · ");
    R.labaOp = T.margin - R.investor - R.pool - R.beban;
    R.labaBersih = R.labaOp - S.biaya_tetap;
    // hari berjalan (bulan ini = sampai hari ini)
    const now = Date.now();
    R.daysInMonth = days;
    R.daysElapsed = now >= end ? days : now < start ? 0 : Math.floor((now - start) / DAY) + 1;
    R.bep = bep(R, S, pt);
    return R;
  }

  // ---------- BEP (rumus sama dengan sheet 1_Simulasi_BEP_Investor) ----------
  function bep(R, S, pt) {
    const cup = R.byCat.cup;
    let p, h, basis;
    if (cup.cups > 0) { p = cup.omzet / cup.cups; h = cup.hpp / cup.cups; basis = "rata-rata penjualan cup asli bulan ini"; }
    else {
      // belum ada penjualan: rata-rata 29 varian cup asli harga outlet (seperti Excel)
      const list = [];
      Object.keys(M.PRICES.outlet).forEach((pid) => ["R", "L"].forEach((sz) => {
        const price = M.PRICES.outlet[pid][sz];
        const rec = M.recipeOf(pid, sz);
        if (price != null && rec && rec.cat === "cup") list.push({ price, hpp: recipeCost(rec, pt) });
      }));
      p = list.reduce((s, x) => s + x.price, 0) / list.length;
      h = list.reduce((s, x) => s + x.hpp, 0) / list.length;
      basis = "rata-rata " + list.length + " varian cup asli (harga outlet), belum ada penjualan bulan ini";
    }
    const inv = S.bagi_hasil_pct / 100, pool = S.pool_pct / 100;
    const cmOp = p - h;
    const potongan = (inv + pool) * p;
    const cmAll = cmOp - potongan;
    // dukungan margin produk non-cup (Salman 14oz & 1 Liter) setelah pool, seperti "Dukungan Margin Salman"
    const non = ["salman", "liter", "lain"].reduce((o, k) => { o.omzet += R.byCat[k].omzet; o.hpp += R.byCat[k].hpp; return o; }, { omzet: 0, hpp: 0 });
    const dukungan = non.omzet - non.hpp - pool * non.omzet;
    const neto = S.biaya_tetap - dukungan;
    const ceil = (x) => (isFinite(x) ? Math.max(0, Math.ceil(x)) : null);
    const bepOp = cmOp > 0 ? ceil(neto / cmOp) : null;
    const bepAll = cmAll > 0 ? ceil((neto + (S.target_laba || 0)) / cmAll) : null;
    const target = S.modal_investor * (1 + S.target_roi_pct / 100);
    const perBulan = S.target_bulan > 0 ? target / S.target_bulan : 0;
    const bepInv = inv * p > 0 ? ceil(perBulan / (inv * p)) : null;
    const utama = Math.max(bepInv || 0, bepAll || 0);
    const hari = Math.max(1, S.hari_operasional || 30);
    const sold = cup.cups;
    const proj = R.daysElapsed > 0 ? Math.round((sold / R.daysElapsed) * R.daysInMonth) : 0;
    let status;
    if (bepAll != null && sold >= utama) status = "Tercapai BEP target (investor & operasional)";
    else if (bepAll != null && sold >= bepAll) status = "Lolos BEP all-in, belum target investor";
    else if (bepOp != null && sold >= bepOp) status = "Lolos BEP operasional, belum BEP all-in";
    else status = "Belum BEP operasional";
    return {
      basis, avgPrice: p, avgHpp: h, cmOp, potongan, cmAll, dukungan, biayaNeto: neto,
      bepOp, bepAll, aman: bepAll != null ? Math.ceil(bepAll * 1.25) : null, bepInv, utama,
      perHari: { op: bepOp != null ? Math.ceil(bepOp / hari) : null, all: bepAll != null ? Math.ceil(bepAll / hari) : null, utama: Math.ceil(utama / hari) },
      sold, proj, status, investorTargetBulan: perBulan,
    };
  }

  // ---------- pengembalian investor (sejak tanggal mulai) ----------
  function investor() {
    const S = settings();
    const startT = M_ymdTime(S.investor_mulai || "2000-01-01");
    let omzetCup = 0;
    sales().forEach((s) => { if (s.ts >= startT && s.rec && s.rec.cat === "cup") omzetCup += Number(s.it.price) || 0; });
    const akumulasi = (S.bagi_hasil_pct / 100) * omzetCup;
    const target = S.modal_investor * (1 + S.target_roi_pct / 100);
    const sisa = Math.max(0, target - akumulasi);
    const rawMonths = (Date.now() - startT) / (DAY * 30.44);
    const monthsRun = Math.max(1, rawMonths);
    const perBulan = akumulasi / monthsRun;
    return {
      mulai: S.investor_mulai, modal: S.modal_investor, target, akumulasi, sisa,
      progress: target > 0 ? Math.min(1, akumulasi / target) : 0,
      early: rawMonths < 1, perBulan, estBulanLagi: sisa <= 0 ? 0 : perBulan > 0 ? sisa / perBulan : null,
      bulanBerjalan: monthsRun, targetBulan: S.target_bulan,
    };
  }

  // ---------- stok gudang pusat ----------
  // stok = hitung fisik terakhir + belanja sesudahnya + koreksi - pemakaian resep sesudahnya
  function stock(opts) {
    const S = settings();
    const now = (opts && opts.now) || Date.now();
    const pt = priceTable(ymOf(now));
    const counts = {}, inflow = {}, out = {}, recent = {};
    M.MATERIALS.forEach((m) => { inflow[m.code] = 0; out[m.code] = 0; recent[m.code] = 0; });
    Store.listOf("adjust").filter((a) => a.kind === "hitung").forEach((a) => {
      const c = counts[a.material];
      if (!c || t(a.created_at) > t(c.created_at)) counts[a.material] = a;
    });
    const since = (code) => (counts[code] ? t(counts[code].created_at) : -Infinity);
    Store.listOf("purchase").forEach((p) => { if (inflow[p.material] != null && t(p.created_at) > since(p.material)) inflow[p.material] += Number(p.qty) || 0; });
    Store.listOf("adjust").filter((a) => a.kind === "koreksi").forEach((a) => { if (inflow[a.material] != null && t(a.created_at) > since(a.material)) inflow[a.material] += Number(a.qty) || 0; });
    const win = Math.max(1, S.rop_window_hari || 7);
    const winStart = now - win * DAY;
    let unknown = 0;
    sales().forEach((s) => {
      if (!s.rec) { unknown++; return; }
      Object.keys(s.rec.qty).forEach((code) => {
        if (out[code] == null) return;
        const q = s.rec.qty[code];
        if (s.ts > since(code)) out[code] += q;
        if (s.ts >= winStart && s.ts <= now) recent[code] += q;
      });
    });
    // takaran acuan per cup (seperti Excel: acuan Large, batas konservatif)
    const larges = Object.values(M.RECIPES).filter((r) => r.cat === "cup" && /Large$/.test(r.name) && !r.assumed);
    const acuan = {};
    M.MATERIALS.forEach((m) => {
      const using = larges.filter((r) => r.qty[m.code]);
      if (!using.length) return;
      const powder = /^Powder|Kopi/.test(m.name);
      const base = powder ? using : larges;
      acuan[m.code] = base.reduce((s, r) => s + (r.qty[m.code] || 0), 0) / base.length;
    });
    const usedInRecipe = {};
    Object.values(M.RECIPES).forEach((r) => Object.keys(r.qty).forEach((c) => { usedInRecipe[c] = true; }));
    const custom = Store.getSetting("rop") || {}; // ubahan admin: { kode: { rop, order } }
    const openPo = {};
    Store.listOf("po").filter((p) => p.status === "dipesan").forEach((p) => { (openPo[p.material] = openPo[p.material] || []).push(p); });
    const rows = M.MATERIALS.map((m) => {
      const base = counts[m.code] ? Number(counts[m.code].qty) : 0;
      const qty = base + inflow[m.code] - out[m.code];
      const daily = recent[m.code] / win;
      const base0 = M.ROP[m.code];
      const conf = base0 ? Object.assign({}, base0, custom[m.code] || {}) : null;
      const jalur = conf ? M.JALUR.find((j) => j.id === conf.jalur) : null;
      // ROP tim = minimum. Pemakaian di atas dasar November -> batas naik sebesar tambahan pemakaian selama masa kirim.
      const d0 = conf && conf.minggu ? conf.minggu / 7 : null;
      const naik = d0 && daily > d0;
      const rop = conf ? conf.rop + (naik ? Math.ceil((daily - d0) * Math.max(1, jalur.hari)) : 0) : null;
      const dipesan = (openPo[m.code] || []).reduce((s, p) => s + (Number(p.qty) || 0), 0);
      let status;
      if (M.NO_ROP[m.code]) status = M.NO_ROP[m.code].status;
      else if (!usedInRecipe[m.code]) status = qty <= 0 && !counts[m.code] ? "-" : "BHP";
      else if (!counts[m.code] && inflow[m.code] === 0) status = "BELUM DIHITUNG";
      else if (qty <= 0) status = "HABIS";
      else if (rop != null && qty < rop) status = "BELI";
      else status = "AMAN";
      // yang sudah dipesan ikut dihitung, supaya tidak dibeli dua kali
      const perlu = (status === "BELI" || status === "HABIS") && conf && Math.max(0, qty) + dipesan < rop;
      let saran = 0;
      if (perlu) {
        saran = Math.ceil((conf.order * (naik ? Math.min(3, daily / d0) : 1)) / conf.kel) * conf.kel;
        while (Math.max(0, qty) + dipesan + saran < rop) saran += conf.kel;
      }
      const takaran = acuan[m.code] || 0;
      return {
        code: m.code, name: m.name, cat: m.cat, unit: m.unit,
        counted: counts[m.code] ? { qty: base, at: counts[m.code].created_at } : null,
        masuk: inflow[m.code], keluar: out[m.code], qty, daily, rop, ropTim: conf ? conf.rop : null, order: conf ? conf.order : null, jalur: jalur ? jalur.id : null, naik: !!naik, dipesan, perlu: !!perlu, saran,
        telat: !!(perlu && daily > 0 && jalur.hari > 0 && Math.max(0, qty) / daily < jalur.hari),
        daysLeft: daily > 0 ? qty / daily : null, status,
        takaran, bisaBuat: takaran > 0 ? Math.max(0, Math.floor(qty / takaran)) : null,
        unitPrice: pt[m.code].used, nilai: Math.max(0, qty) * pt[m.code].used,
        packQty: m.packQty, packPrice: m.packPrice,
      };
    });
    // kapasitas umum dibatasi bahan dasar yang dipakai SEMUA varian Large (cup, susu, sealer, es, dll),
    // sama seperti angka "Bisa Buat" di Excel. Bahan khusus (powder, creamer) lihat per varian.
    const basic = {};
    M.MATERIALS.forEach((m) => { if (!M.NO_ROP[m.code] && larges.length && larges.every((r) => r.qty[m.code])) basic[m.code] = true; });
    // bahan yang belum pernah dihitung/dibeli tidak dianggap 0 (belum diketahui), jadi tidak menahan kapasitas
    const withCap = rows.filter((r) => r.bisaBuat != null && basic[r.code] && r.status !== "BELUM DIHITUNG");
    const limit = withCap.reduce((a, r) => (!a || r.bisaBuat < a.bisaBuat ? r : a), null);
    const byCode = Object.fromEntries(rows.map((r) => [r.code, r]));
    // kapasitas per varian (dibatasi bahan resep yang paling sedikit)
    const capacity = Object.keys(M.RECIPES).map((rid) => {
      const r = M.RECIPES[rid];
      let n = Infinity, by = null;
      Object.keys(r.qty).forEach((c) => {
        const k = Math.max(0, Math.floor((byCode[c] ? byCode[c].qty : 0) / r.qty[c]));
        if (k < n) { n = k; by = c; }
      });
      return { rid, name: r.name, cat: r.cat, cups: n === Infinity ? 0 : n, limitBy: by && M.MAT[by] ? M.MAT[by].name : "" };
    });
    return {
      rows, capacity, unknown,
      kapasitas: limit ? limit.bisaBuat : 0, dibatasi: limit ? limit.name : "",
      limit: limit ? { name: limit.name, qty: limit.qty, unit: limit.unit, takaran: limit.takaran } : null,
      basicUncounted: rows.filter((r) => basic[r.code] && r.status === "BELUM DIHITUNG").map((r) => r.name),
      nilai: rows.reduce((s, r) => s + r.nilai, 0),
      nilaiBahan: rows.filter((r) => r.cat !== "Kemasan" && r.cat !== "BHP").reduce((s, r) => s + r.nilai, 0),
      nilaiKemasan: rows.filter((r) => r.cat === "Kemasan" || r.cat === "BHP").reduce((s, r) => s + r.nilai, 0),
      perluBeli: rows.filter((r) => r.perlu),
      belumDihitung: rows.filter((r) => r.status === "BELUM DIHITUNG").length,
      settings: S,
    };
  }

  // simulasi target produksi (Command Prompt #2 di Excel)
  function target(stk, cups) {
    const lines = stk.rows.filter((r) => r.takaran > 0).map((r) => {
      const need = r.takaran * cups;
      const short = Math.max(0, need - Math.max(0, r.qty));
      return { name: r.name, unit: r.unit, need, have: r.qty, short, cost: short * r.unitPrice };
    });
    const kurang = lines.filter((l) => l.short > 0);
    return { cups, lines, kurang, biaya: kurang.reduce((s, l) => s + l.cost, 0), cukup: kurang.length === 0 };
  }

  // HPP semua varian + harga jual per daftar harga
  function hppTable(ym) {
    const pt = priceTable(ym);
    return Object.keys(M.RECIPES).map((rid) => {
      const r = M.RECIPES[rid];
      const [pid, sz] = rid.split(":");
      const prices = {};
      M.TIERS.forEach((tr) => { const v = M.priceOf(tr.id, pid, sz); if (v != null) prices[tr.id] = v; });
      return { rid, name: r.name, cat: r.cat, assumed: !!r.assumed, hpp: recipeCost(r, pt), prices };
    });
  }

  window.DopaFin = { settings, priceTable, recipeCost, monthReport, investor, stock, target, hppTable, ymOf, ymdOf, monthLabel, addMonths, monthBounds };
})();
