// =====================================================================
// STORE - penyimpanan lokal (localStorage). SEMUA aksi tulis ke sini dulu,
// jadi tap menu selalu instan walau sinyal jelek. Cloud (cloud.js) yang
// mengirim data ke Supabase di belakang layar.
//
// _dirty = true  -> belum terkirim ke cloud
// voided = true  -> pesanan dibatalkan (tidak dihitung, tapi jejaknya tetap ada)
// =====================================================================
(function () {
  const U = window.DopaUtil;
  const K = { events: "dopa.events.v1", items: "dopa.items.v1", active: "dopa.active.v1" };
  // Data admin (belanja, hitung stok, pengaturan) - disimpan & disinkron dengan cara yang sama
  const EXTRA = { purchase: "dopa.purchases.v1", adjust: "dopa.adjust.v1", setting: "dopa.settings.v1", expense: "dopa.expenses.v1", po: "dopa.po.v1" };

  function load(key) {
    try {
      const v = JSON.parse(localStorage.getItem(key));
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }

  let events = load(K.events);
  let items = load(K.items);
  const extra = {};
  Object.keys(EXTRA).forEach((k) => { extra[k] = load(EXTRA[k]); });
  const t = (x) => Date.parse(x) || 0;
  const arrOf = (kind) => (kind === "event" ? events : kind === "item" ? items : extra[kind]);
  const listeners = new Set();
  let saveFailed = false;

  // ---------- beberapa tab di perangkat yang sama (mis. kasir + admin) ----------
  // Semua tab berbagi localStorage. Sebelum menyimpan, gabungkan dulu isi disk supaya
  // data yang baru ditulis tab lain tidak tertimpa; dan dengarkan perubahan dari tab lain.
  const KEY_OF = Object.assign({ event: K.events, item: K.items }, EXTRA);
  function mergeDisk(kind) {
    const arr = arrOf(kind);
    const disk = load(KEY_OF[kind]);
    if (!disk.length) return false;
    const idx = {};
    arr.forEach((r, i) => { idx[r.id] = i; });
    let changed = false;
    disk.forEach((d) => {
      if (!d || !d.id) return;
      const i = idx[d.id];
      if (i == null) { arr.push(d); idx[d.id] = arr.length - 1; changed = true; }
      else if (t(d.updated_at) > t(arr[i].updated_at)) { arr[i] = d; changed = true; }
    });
    return changed;
  }
  window.addEventListener("storage", (e) => {
    const kind = Object.keys(KEY_OF).find((k) => KEY_OF[k] === e.key);
    if (kind && mergeDisk(kind)) emit(kind);
  });

  function persist() {
    try {
      Object.keys(KEY_OF).forEach(mergeDisk);
      localStorage.setItem(K.events, JSON.stringify(events));
      localStorage.setItem(K.items, JSON.stringify(items));
      Object.keys(EXTRA).forEach((k) => localStorage.setItem(EXTRA[k], JSON.stringify(extra[k])));
      saveFailed = false;
    } catch (e) {
      saveFailed = true; // penyimpanan penuh / diblokir; data tetap ada di memori
    }
  }

  function emit(kind) {
    listeners.forEach((fn) => {
      try { fn(kind); } catch (e) { console.error(e); }
    });
  }

  function commit(kind) {
    persist();
    emit(kind);
  }


  // ---------- Event ----------
  function listEvents() {
    return events
      .filter((e) => !e.deleted)
      .sort((a, b) => t(b.created_at) - t(a.created_at));
  }

  function getEvent(id) {
    return events.find((e) => e.id === id) || null;
  }

  // kind: event | mitra | outlet ; location: nama lokasi ; tier: daftar harga (lihat master.js)
  function createEvent({ name, event_date, kind, location, tier }) {
    const now = U.nowISO();
    const ev = {
      id: U.uid(),
      name: String(name || "").trim() || "Sesi tanpa nama",
      event_date: event_date || U.todayYMD(),
      kind: kind || "event",
      location: location || null,
      tier: tier || "event",
      status: "active",
      deleted: false,
      created_at: now,
      updated_at: now,
      _dirty: true,
    };
    events.push(ev);
    commit("event");
    return ev;
  }

  function updateEvent(id, patch) {
    const ev = getEvent(id);
    if (!ev) return null;
    Object.assign(ev, patch, { updated_at: U.nowISO(), _dirty: true });
    commit("event");
    return ev;
  }

  const deleteEvent = (id) => updateEvent(id, { deleted: true });

  // ---------- Pesanan ----------
  function itemsOf(eventId) {
    return items
      .filter((i) => i.event_id === eventId)
      .sort((a, b) => t(a.created_at) - t(b.created_at) || (a.id < b.id ? -1 : 1));
  }

  // metode pembayaran: lihat PAYMENTS di master.js (data lama tanpa kolom ini dianggap cash)
  const PAYS = window.DOPA_MASTER.PAYMENTS.map((p) => p.id);
  const payOk = (p) => (PAYS.includes(p) ? p : "cash");
  const payOf = (it) => payOk(it && it.payment);
  // jenis pencatatan: jual | fitri | fams | musyrif | marketing
  const tipeOf = (it) => (it && it.tipe) || "jual";
  // cup gratis: memotong stok, tapi bukan cup terjual dan bukan omset
  const isFree = (it) => ["fitri", "musyrif", "marketing"].includes(tipeOf(it));

  // potongan/promo per cup. price = harga yang DIBAYAR (sudah dipotong);
  // harga normal = price + discount_amount.
  const discOf = (it) => ({
    pct: (it && Number(it.discount_pct)) || 0,
    amount: (it && Number(it.discount_amount)) || 0,
    label: (it && it.discount_label) || "",
  });
  const clampPct = (p) => Math.min(100, Math.max(0, Math.round(Number(p) || 0)));
  function applyDiscount(gross, promo) {
    const pct = promo ? clampPct(promo.percent) : 0;
    const amount = pct ? Math.round((gross * pct) / 100) : 0;
    return { pct, amount, price: gross - amount, label: pct ? (promo.label || "Diskon " + pct + "%") : null };
  }

  // menu: item dari DOPA_MASTER.menuFor(tier) (sudah berisi price & large) ;
  // size: "R" | "L" ; promo: { label, percent } atau kosong ;
  // prog: { tipe, penerima, catatan, ref, harga } untuk privilege/marketing (menggantikan promo)
  function addItem(eventId, menu, size, payment, promo, prog) {
    const gross = size === "L" && menu.large != null ? menu.large : menu.price;
    const d = prog
      ? { pct: 0, amount: Math.max(0, gross - prog.harga), price: Math.min(gross, prog.harga), label: window.DOPA_MASTER.PROGRAM.LABEL[prog.tipe] }
      : applyDiscount(gross, promo);
    const now = U.nowISO();
    const it = {
      id: U.uid(),
      event_id: eventId,
      menu_id: menu.id,
      menu_name: menu.name,
      size: size === "L" ? "L" : "R",
      price: d.price,
      payment: prog && !d.price ? "gratis" : payOk(payment),
      tipe: prog ? prog.tipe : "jual",
      penerima: (prog && prog.penerima) || null,
      catatan: (prog && prog.catatan) || null,
      ref: (prog && prog.ref) || null,
      discount_pct: d.pct,
      discount_amount: d.amount,
      discount_label: d.label,
      created_at: now,
      voided: false,
      voided_at: null,
      updated_at: now,
      _dirty: true,
    };
    items.push(it);
    commit("item");
    return it;
  }

  function setVoided(id, voided) {
    const it = items.find((i) => i.id === id);
    if (!it || it.voided === voided) return it || null;
    const now = U.nowISO();
    it.voided = voided;
    it.voided_at = voided ? now : null;
    it.updated_at = now;
    it._dirty = true;
    commit("item");
    return it;
  }

  function setPayment(id, payment) {
    const it = items.find((i) => i.id === id);
    const pay = payOk(payment);
    if (!it || isFree(it) || payOf(it) === pay) return it || null;
    it.payment = pay;
    it.updated_at = U.nowISO();
    it._dirty = true;
    commit("item");
    return it;
  }

  // ganti/hapus potongan sebuah baris (dari Riwayat). promo kosong = tanpa potongan
  function setDiscount(id, promo) {
    const it = items.find((i) => i.id === id);
    if (!it || tipeOf(it) !== "jual") return it || null;
    const cur = discOf(it);
    const gross = it.price + cur.amount;
    const d = applyDiscount(gross, promo);
    if (d.pct === cur.pct && d.amount === cur.amount && (d.label || "") === cur.label) return it;
    it.price = d.price;
    it.discount_pct = d.pct;
    it.discount_amount = d.amount;
    it.discount_label = d.label;
    it.updated_at = U.nowISO();
    it._dirty = true;
    commit("item");
    return it;
  }

  // ketuk chip bayar di Riwayat: putar ke metode berikutnya yang berlaku di sesi itu
  const togglePayment = (id) => {
    const it = items.find((i) => i.id === id);
    if (!it) return null;
    const M = window.DOPA_MASTER;
    const ids = M.paysFor(M.kindOf(getEvent(it.event_id))).map((p) => p.id);
    return setPayment(id, ids[(ids.indexOf(payOf(it)) + 1) % ids.length]);
  };

  const voidItem = (id) => setVoided(id, true);
  const restoreItem = (id) => setVoided(id, false);

  // ---------- dipakai pndi-sync.js: simpan banyak baris sekaligus, hanya yang berubah ----------
  function putSession(ev) {
    const cur = getEvent(ev.id), now = U.nowISO();
    if (cur) Object.assign(cur, ev, { updated_at: now, _dirty: true });
    else events.push(Object.assign({ created_at: now }, ev, { updated_at: now, _dirty: true }));
    commit("event");
  }
  function putItems(rows) {
    const idx = {}, now = U.nowISO();
    items.forEach((i) => { idx[i.id] = i; });
    let n = 0;
    rows.forEach((r) => {
      const cur = idx[r.id];
      if (!cur) { items.push(Object.assign({}, r, { updated_at: now, _dirty: true })); n++; return; }
      if (cur.voided && r.voided) return;
      const beda = Object.keys(r).some((k) => k === "created_at" ? t(cur[k]) !== t(r[k]) : k !== "voided_at" && (cur[k] == null ? null : cur[k]) !== (r[k] == null ? null : r[k]));
      if (beda) { Object.assign(cur, r, { updated_at: now, _dirty: true }); n++; }
    });
    if (n) commit("item");
    return n;
  }

  // tombol "−" di tile: batalkan pesanan TERAKHIR dari menu itu
  function lastOf(eventId, menuId) {
    const list = itemsOf(eventId).filter((i) => i.menu_id === menuId && !i.voided);
    return list.length ? list[list.length - 1] : null;
  }

  // ---------- Statistik ----------
  function stats(eventId) {
    const all = itemsOf(eventId);
    const byMenu = {};
    const byPay = {};
    PAYS.forEach((p) => { byPay[p] = { cups: 0, revenue: 0 }; });
    const tiles = {};            // semua cup per menu, termasuk gratis (angka di kartu menu)
    const prog = {};             // per program: { cups, paid, nilai }
    let free = 0;
    const disc = { cups: 0, amount: 0 };
    const byDisc = {};
    let cups = 0, revenue = 0, regular = 0, large = 0, voidedCount = 0;
    let first = null, last = null;
    all.forEach((i) => {
      if (i.voided) { voidedCount++; return; }
      if (!first) first = i.created_at;
      last = i.created_at;
      const tl = tiles[i.menu_id] || (tiles[i.menu_id] = { cups: 0, r: 0, l: 0 });
      tl.cups++;
      if (i.size === "L") tl.l++; else tl.r++;
      const ty = tipeOf(i);
      const dd = discOf(i);
      if (ty !== "jual") {
        const g = prog[ty] || (prog[ty] = { tipe: ty, cups: 0, paid: 0, nilai: 0 });
        g.cups++; g.paid += i.price; g.nilai += i.price + dd.amount;
      }
      if (isFree(i)) { free++; return; }
      cups++;
      revenue += i.price;
      if (ty === "jual" && dd.amount > 0) {
        disc.cups++;
        disc.amount += dd.amount;
        const lb = dd.label || "Diskon " + dd.pct + "%";
        const g = byDisc[lb] || (byDisc[lb] = { label: lb, cups: 0, amount: 0 });
        g.cups++;
        g.amount += dd.amount;
      }
      const pk = payOf(i);
      byPay[pk].cups++;
      byPay[pk].revenue += i.price;
      if (i.size === "L") large++; else regular++;
      const m = byMenu[i.menu_id] || (byMenu[i.menu_id] = { id: i.menu_id, name: i.menu_name, r: 0, l: 0, cups: 0, revenue: 0 });
      if (i.size === "L") m.l++; else m.r++;
      m.cups++;
      m.revenue += i.price;
    });
    return { cups, revenue, gross: revenue + disc.amount, disc, byDisc, regular, large, voidedCount, first, last, byMenu, byPay, tiles, prog, free, total: all.length };
  }

  // ---------- Dipakai cloud.js ----------
  const KINDS_ALL = ["event", "item"].concat(Object.keys(EXTRA));
  function unsynced() {
    const out = { events: events.filter((e) => e._dirty), items: items.filter((i) => i._dirty) };
    Object.keys(EXTRA).forEach((k) => { out[k] = extra[k].filter((r) => r._dirty); });
    return out;
  }

  const pendingCount = () => KINDS_ALL.reduce((n, k) => n + arrOf(k).filter((r) => r._dirty).length, 0);

  function normalizeRow(row) {
    const r = Object.assign({}, row);
    ["created_at", "updated_at", "voided_at"].forEach((k) => {
      if (r[k]) r[k] = new Date(r[k]).toISOString();
    });
    if (r.event_date) r.event_date = String(r.event_date).slice(0, 10);
    if (r.buy_date) r.buy_date = String(r.buy_date).slice(0, 10);
    if (r.name !== undefined && r.event_date !== undefined) { // baris sesi lama
      if (!r.kind) r.kind = "event";
      if (!r.tier) r.tier = "event";
    }
    ["order_date", "eta"].forEach((k) => { if (r[k]) r[k] = String(r[k]).slice(0, 10); });
    if (r.exp_date) r.exp_date = String(r.exp_date).slice(0, 10);
    ["qty", "total", "amount"].forEach((k) => { if (r[k] != null) r[k] = Number(r[k]); });
    if (r.menu_id !== undefined) { // baris pesanan: isi nilai bawaan untuk data lama
      if (r.discount_pct == null) r.discount_pct = 0;
      if (r.discount_amount == null) r.discount_amount = 0;
      if (r.discount_label === undefined) r.discount_label = null;
      if (!r.tipe) r.tipe = "jual";
    }
    r._dirty = false;
    return r;
  }

  // Gabungkan baris dari cloud. Aturan: perubahan lokal yang belum terkirim SELALU menang;
  // selain itu, ambil yang updated_at-nya lebih baru.
  function mergeRemote(kind, row, silent) {
    const arr = arrOf(kind);
    if (!arr) return false;
    const r = normalizeRow(row);
    const i = arr.findIndex((x) => x.id === r.id);
    if (i < 0) {
      arr.push(r);
    } else {
      const l = arr[i];
      if (l._dirty) return false;
      if (t(r.updated_at) <= t(l.updated_at)) return false; // lokal sama/lebih baru
      arr[i] = r;
    }
    if (!silent) commit(kind);
    return true;
  }

  function mergeRemoteMany(kind, rows) {
    let changed = false;
    rows.forEach((r) => { if (mergeRemote(kind, r, true)) changed = true; });
    if (changed) commit(kind);
    return changed;
  }

  // Setelah push sukses: ganti baris lokal dengan versi server, KECUALI user sudah
  // mengubahnya lagi selama pengiriman berlangsung (updated_at lokal berbeda).
  function applyPushResult(kind, pushedSnapshot, serverRows) {
    const arr = arrOf(kind);
    const byId = {};
    serverRows.forEach((r) => { byId[r.id] = r; });
    pushedSnapshot.forEach((snap) => {
      const i = arr.findIndex((x) => x.id === snap.id);
      if (i < 0) return;
      if (arr[i].updated_at !== snap.updated_at) return; // diubah lagi -> tetap dirty
      arr[i] = byId[snap.id] ? normalizeRow(byId[snap.id]) : Object.assign(arr[i], { _dirty: false });
    });
    commit(kind);
  }

  // ---------- Data admin: belanja, hitung stok, pengaturan ----------
  const listOf = (kind) => arrOf(kind).filter((r) => !r.deleted);
  function putRow(kind, row) {
    const arr = arrOf(kind);
    const now = U.nowISO();
    const i = row.id ? arr.findIndex((x) => x.id === row.id) : -1;
    let r;
    if (i >= 0) { r = Object.assign(arr[i], row, { updated_at: now, _dirty: true }); }
    else { r = Object.assign({ id: U.uid(), created_at: now, deleted: false }, row, { updated_at: now, _dirty: true }); arr.push(r); }
    commit(kind);
    return r;
  }
  const removeRow = (kind, id) => putRow(kind, { id, deleted: true });
  // pengaturan disimpan per kunci (id teks), mis. "finance"
  const getSetting = (id) => { const r = extra.setting.find((x) => x.id === id); return r ? r.value : null; };
  const setSetting = (id, value) => putRow("setting", { id, value });
  const allItems = () => items;
  const allEvents = () => events;

  // ---------- Event aktif (yang terakhir dibuka) ----------
  const getActiveId = () => { try { return localStorage.getItem(K.active) || null; } catch (e) { return null; } };
  const setActiveId = (id) => {
    try { id ? localStorage.setItem(K.active, id) : localStorage.removeItem(K.active); } catch (e) {}
  };

  window.DopaStore = {
    onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    listEvents, getEvent, createEvent, updateEvent, deleteEvent,
    putSession, putItems, itemsOf, addItem, voidItem, restoreItem, lastOf, stats, payOf, tipeOf, isFree, discOf, setPayment, togglePayment, setDiscount,
    unsynced, pendingCount, mergeRemote, mergeRemoteMany, applyPushResult,
    getActiveId, setActiveId,
    listOf, putRow, removeRow, getSetting, setSetting, allItems, allEvents,
    saveFailed: () => saveFailed,
  };
})();
