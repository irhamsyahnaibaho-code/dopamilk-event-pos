// =====================================================================
// PNDI SYNC - pesanan harian di Dashboard PNDI otomatis menjadi penjualan di Kasir
// (omset + potong stok). Berjalan di kasir dan admin selama halamannya terbuka.
//
// Aman dijalankan banyak perangkat sekaligus: id tiap cup dibentuk dari id pesanan PNDI,
// jadi pesanan yang sama tidak pernah tercatat dua kali.
// Sumber tetap Dashboard PNDI: diubah/dihapus di sana -> ikut berubah di sini.
// Hanya tanggal pesanan >= PNDI_MULAI (js/config.js). Sebelum itu sudah dipindahkan manual.
// =====================================================================
(function () {
  const M = window.DOPA_MASTER, Store = window.DopaStore, Cloud = window.DopaCloud, Pndi = window.DopaPndi;
  const START = (window.DOPA_CONFIG || {}).PNDI_MULAI;
  const LOC = "Mitra PNDI";
  const S = { code: "wait", msg: "Menunggu data kasir selesai dimuat…", at: 0, cups: 0, unmapped: [] };
  const subs = new Set();
  let busy = false;

  // nama menu di Dashboard PNDI -> produk & ukuran di kasir. null = tidak dikenali
  const WORDS = [
    [/matcha.*soft|soft.*matcha/, "matcha-soft"], [/matcha.*mild|mild.*matcha/, "matcha-mild"], [/red\s*velvet/, "red-velvet"], [/taro/, "taro-frost"],
    [/palm|aren/, "palm-sugar"], [/mang+o/, "mango-mood"], [/grape|anggur/, "grape-joy"], [/straw?berr?y|stroberi/, "strawberry-crush"],
    [/green\s*glee|melon/, "green-glee"], [/l[yi]ch?e+|leci/, "lychee-lush"], [/coco|kelapa/, "coco-delight"], [/milky\s*orange/, "milky-orange"],
    [/orange|jeruk/, "orange-splash"], [/guava|jambu/, "guava-bliss"], [/original|fresh\s*milk/, "original"],
  ];
  function mapMenu(nama) {
    const n = String(nama || "").toLowerCase();
    if (/liter/.test(n)) return { id: /signature|sig\b/.test(n) ? "liter-sig" : "liter-ori", size: "R" };
    const w = WORDS.find(([re]) => re.test(n));
    if (!w) return null;
    if (/14\s*oz|salman/.test(n) && M.PROD["s14-" + w[1]]) return { id: "s14-" + w[1], size: "R" };
    return { id: w[1], size: /large|\blg\b|18\s*oz|\(l\)|\sl$/.test(n) ? "L" : "R" };
  }

  const hex = (n, len) => Number(n).toString(16).padStart(len, "0");
  const cupId = (orderId, i) => "d0bad0ba-" + hex(i, 4) + "-4000-8000-" + hex(orderId, 12);
  const sessId = (ymd) => "d0bad0ba-0000-4000-9000-" + ymd.replace(/-/g, "").padStart(12, "0");
  const isPndi = (ev) => !!ev && /^d0bad0ba-0000-4000-9000-/.test(ev.id);
  // jam cup: waktu input kalau diinput di hari yang sama (WIB), selain itu jam 12.00 WIB tanggal pesanan
  function timeOf(o) {
    const ts = Date.parse(o.created_at || "");
    const ymd = ts ? new Date(ts + 7 * 3600000).toISOString().slice(0, 10) : "";
    return ymd === o.tanggal ? new Date(ts).toISOString() : new Date(o.tanggal + "T12:00:00+07:00").toISOString();
  }

  async function sync() {
    if (busy || !START) return S;
    if (!Cloud.enabled || !Cloud.hasSession() || !Cloud.ready()) return S; // data kasir harus lengkap dulu
    if (!navigator.onLine) return S;
    busy = true;
    try {
      // cup yang sudah ada SEBELUM mengambil data; hanya ini yang boleh dibatalkan
      const before = Store.allItems().filter((i) => String(i.ref || "").startsWith("pesanan:")).map((i) => i.id);
      const d = await Pndi.orders(START);
      const menus = {}, who = {};
      d.menus.forEach((m) => { menus[m.id] = m; });
      d.info.forEach((r) => { who[r.penugasan_id] = r; });
      const have = {};
      Store.allItems().forEach((i) => { have[i.id] = i; });
      const want = {}, sessions = {}, unmapped = {};
      d.orders.forEach((o) => {
        const tanggal = String(o.tanggal).slice(0, 10);
        if (!Number.isSafeInteger(Number(o.id)) || !/^\d{4}-\d\d-\d\d$/.test(tanggal) || tanggal < START) return;
        const m = menus[o.menu_id] || {};
        const nama = m.nama || "Menu PNDI " + o.menu_id;
        const map = mapMenu(nama);
        if (!map || !M.recipeOf(map.id, map.size)) unmapped[nama] = 1;
        const ok = map && M.recipeOf(map.id, map.size);
        const w = who[o.penugasan_id];
        const sid = sessId(tanggal);
        sessions[sid] = tanggal;
        const n = Math.min(500, Math.max(0, Math.round(Number(o.jumlah) || 0)));
        for (let i = 0; i < n; i++) {
          const id = cupId(o.id, i);
          want[id] = {
            id, event_id: sid,
            menu_id: ok ? map.id : "pndi-" + o.menu_id, menu_name: ok ? M.PROD[map.id].name : nama, size: ok ? map.size : "R",
            // harga dikunci saat pertama masuk; harga menu yang berubah nanti tidak mengubah penjualan lama
            price: have[id] && have[id].menu_id === (ok ? map.id : "pndi-" + o.menu_id) && have[id].size === (ok ? map.size : "R") ? have[id].price : Math.max(0, Math.round(Number(m.harga) || 0)),
            payment: o.bayar === "Lunas QRIS" ? "qris" : "belum",
            discount_pct: 0, discount_amount: 0, discount_label: null,
            tipe: "jual", penerima: o.pemesan || null,
            catatan: w ? "Gel " + w.gelombang + ", halaqoh " + w.halaqoh + ", " + w.musyrif : "Pesanan PNDI",
            ref: "pesanan:" + o.id, created_at: timeOf(Object.assign({}, o, { tanggal })), voided: false, voided_at: null,
          };
        }
      });
      Object.keys(sessions).forEach((sid) => {
        const ev = Store.getEvent(sid);
        if (ev && !ev.deleted) return;
        Store.putSession({ id: sid, name: "Pesanan PNDI", event_date: sessions[sid], kind: "mitra", location: LOC, tier: "outlet", status: "closed", deleted: false });
      });
      before.forEach((id) => { if (!want[id] && have[id] && !have[id].voided) want[id] = { id, voided: true, voided_at: new Date().toISOString() }; });
      Store.putItems(Object.values(want));
      Object.assign(S, { code: "ok", msg: "", at: Date.now(), cups: Object.values(want).filter((x) => !x.voided).length, unmapped: Object.keys(unmapped) });
    } catch (e) {
      Object.assign(S, { code: e.code === "login" ? "login" : "err", msg: e.message || String(e) });
    } finally {
      busy = false;
      subs.forEach((fn) => { try { fn(S); } catch (e) { console.error(e); } });
    }
    return S;
  }

  // pertama kali setelah data kasir siap, lalu tiap menit selama layar terlihat
  let started = false;
  Cloud.onState(() => { if (!started && Cloud.hasSession() && Cloud.ready()) { started = true; sync(); } });
  setInterval(() => { if (document.visibilityState === "visible") sync(); }, 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sync(); });

  window.DopaPndiSync = { sync, state: () => S, isPndi, mapMenu, START, onDone: (fn) => subs.add(fn) };
})();
