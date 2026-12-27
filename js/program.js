// =====================================================================
// PROGRAM - aturan privilege & cup gratis (dipakai kasir dan admin)
//   fitri     : 1 cup reguler gratis per pekan (Senin-Minggu)
//   fams      : Dopa Fams, semua varian Reguler/Large harga khusus, sukarela
//   musyrif   : 1 cup reguler gratis tiap 7 cup terjual (dihitung di Dashboard PNDI)
//   marketing : cup gratis untuk influencer dll, dicatat sebagai beban
// Nama & harga diatur di js/master.js (PROGRAM).
// =====================================================================
(function () {
  const M = window.DOPA_MASTER;
  const Store = window.DopaStore;
  const P = M.PROGRAM;

  function weekStart(d) {
    const x = new Date(d || Date.now());
    x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x.getTime();
  }
  function weekEnd(d) { const x = new Date(weekStart(d)); x.setDate(x.getDate() + 7); return x.getTime(); }

  // cup program yang aktif (tidak dibatalkan, sesinya tidak dihapus)
  function list(from, to, tipe) {
    const gone = {};
    Store.allEvents().forEach((e) => { if (e.deleted) gone[e.id] = 1; });
    return Store.allItems().filter((i) => {
      const ty = Store.tipeOf(i), ts = Date.parse(i.created_at);
      return ty !== "jual" && (!tipe || ty === tipe) && !i.voided && !gone[i.event_id] && ts >= from && ts < to;
    }).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }
  const week = (tipe, d) => list(weekStart(d), weekEnd(d), tipe);
  const fitriUsed = (d) => week("fitri", d);
  const fitriLeft = (d) => Math.max(0, P.FITRI_PER_PEKAN - fitriUsed(d).length);
  const famsWeek = (name) => week("fams").filter((i) => i.penerima === name);

  // boleh tidaknya sebuah menu dipakai untuk program. Hasil: "" = boleh, selain itu = alasannya
  function reject(tipe, menuId, size) {
    const rec = M.recipeOf(menuId, size);
    const cat = rec ? rec.cat : "";
    if (tipe === "fitri" || tipe === "musyrif") {
      if (cat !== "cup") return "Privilege ini hanya untuk cup Reguler.";
      if (size === "L") return "Privilege ini hanya untuk ukuran Reguler, bukan Large.";
    }
    if (tipe === "fams" && cat === "liter") return "Harga Dopa Fams berlaku untuk cup, bukan botol 1 Liter.";
    return "";
  }

  window.DopaProg = { weekStart, weekEnd, list, week, fitriUsed, fitriLeft, famsWeek, reject };
})();
