// =====================================================================
// PNDI - jembatan ke Dashboard PNDI (database terpisah).
// Hitungan "tiap 7 cup = 1 gratis" dan voucher tetap satu sumber: di sana.
// Memakai login Dashboard PNDI / Kerja Tim yang sudah ada di browser yang sama;
// hak akses diperiksa di server (hanya akun admin PNDI). Butuh internet.
// =====================================================================
(function () {
  const cfg = window.DOPA_CONFIG || {};
  let sb = null;
  function client() {
    if (!sb) {
      if (!cfg.PNDI_URL || !window.supabase) throw new Error("Alamat Dashboard PNDI belum diisi di js/config.js.");
      sb = window.supabase.createClient(cfg.PNDI_URL, cfg.PNDI_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    }
    return sb;
  }
  const NET = "Tidak bisa menghubungi Dashboard PNDI. Cek internet, lalu coba lagi.";
  async function run(q) {
    let timer;
    const res = await Promise.race([
      Promise.resolve(q).catch(() => { throw new Error(NET); }),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(NET)), 15000); }),
    ]).finally(() => clearTimeout(timer));
    if (res.error) throw new Error(/fetch|network/i.test(res.error.message || "") ? NET : res.error.message);
    return res.data;
  }
  function todayYMD() { return window.DopaUtil.todayYMD(); }

  async function loggedIn() {
    const { data } = await client().auth.getSession();
    return !!(data && data.session);
  }

  // { reward: [musyrif yang punya sisa reward], voucher: [voucher belum dipakai & belum kedaluwarsa] }
  async function load() {
    if (!(await loggedIn())) { const e = new Error("Login dulu di Dashboard PNDI."); e.code = "login"; throw e; }
    if ((await run(client().rpc("is_admin_dopa"))) !== true) throw new Error("Akun ini belum punya akses Dashboard PNDI. Hubungi Tim IT.");
    const all = [];
    for (let from = 0; ; from += 1000) {
      const part = await run(client().from("pndi_rekap_reward").select("*").order("penugasan_id").range(from, from + 999));
      all.push(...part);
      if (part.length < 1000) break;
    }
    const info = {};
    all.forEach((r) => { info[r.penugasan_id] = r; });
    const today = todayYMD();
    const v = await run(client().from("pndi_reward").select("*").eq("jenis", "Voucher").eq("dipakai", false).order("berlaku_sampai"));
    return {
      reward: all.filter((r) => r.reward_sisa > 0).sort((a, b) => String(a.musyrif).localeCompare(String(b.musyrif))),
      voucher: v.filter((x) => !x.berlaku_sampai || String(x.berlaku_sampai).slice(0, 10) >= today).map((x) => Object.assign({}, x, { info: info[x.penugasan_id] || {} })),
    };
  }

  const kode = (r) => "DOPA-G" + (r.gelombang || "") + String(r.halaqoh || "").replace(/\s+/g, "") + "-" + (100000 + Math.floor(Math.random() * 900000));

  async function sisa(penugasanId) {
    const d = await run(client().from("pndi_rekap_reward").select("reward_sisa").eq("penugasan_id", penugasanId));
    return d.length ? Number(d[0].reward_sisa) || 0 : 0;
  }

  // satu cup diambil langsung. Hasil: ref untuk disimpan di pesanan kasir
  async function klaim(r) {
    if ((await sisa(r.penugasan_id)) < 1) throw new Error("Reward musyrif ini sudah habis. Buka ulang daftarnya.");
    const d = await run(client().from("pndi_reward").insert({ penugasan_id: r.penugasan_id, jumlah_cup: 1, jenis: "Klaim langsung" }).select("id"));
    if (!d.length) throw new Error("Klaim tidak tersimpan di Dashboard PNDI.");
    return "klaim:" + d[0].id;
  }

  // sisa reward disimpan jadi voucher, satu kode per cup (masa berlaku 1 bulan)
  async function jadikanVoucher(r) {
    const n = await sisa(r.penugasan_id);
    if (n < 1) throw new Error("Reward musyrif ini sudah habis. Buka ulang daftarnya.");
    const exp = new Date(); const day = exp.getDate();
    exp.setMonth(exp.getMonth() + 1);
    if (exp.getDate() !== day) exp.setDate(0); // 31 Jan -> akhir Feb
    const p = (x) => String(x).padStart(2, "0");
    const until = exp.getFullYear() + "-" + p(exp.getMonth() + 1) + "-" + p(exp.getDate());
    const rows = Array.from({ length: n }, () => ({ penugasan_id: r.penugasan_id, jumlah_cup: 1, jenis: "Voucher", kode_voucher: kode(r), berlaku_sampai: until }));
    await run(client().from("pndi_reward").insert(rows));
    return { kode: rows.map((x) => x.kode_voucher), until };
  }

  // tukar 1 cup dari voucher. Voucher lama berisi >1 cup dipecah: 1 dipakai, sisanya tetap berlaku.
  async function tukar(v) {
    const n = Number(v.jumlah_cup) || 1;
    const T = () => client().from("pndi_reward");
    if (n <= 1) {
      const d = await run(T().update({ dipakai: true }).eq("id", v.id).eq("dipakai", false).select("id"));
      if (!d.length) throw new Error("Voucher ini sudah dipakai.");
      return "voucher:" + v.id;
    }
    const d = await run(T().update({ jumlah_cup: n - 1 }).eq("id", v.id).eq("dipakai", false).eq("jumlah_cup", n).select("id"));
    if (!d.length) throw new Error("Voucher ini baru saja berubah. Buka ulang daftarnya.");
    try {
      const row = { penugasan_id: v.penugasan_id, jumlah_cup: 1, jenis: "Voucher", kode_voucher: v.kode_voucher + "-" + n, dipakai: true };
      if (v.berlaku_sampai) row.berlaku_sampai = v.berlaku_sampai;
      const ins = await run(T().insert(row).select("id"));
      return "voucher:" + ins[0].id;
    } catch (e) {
      await run(T().update({ jumlah_cup: n }).eq("id", v.id));
      throw e;
    }
  }

  // pesanan dibatalkan di kasir -> reward / voucher dikembalikan
  async function batal(ref) {
    const [jenis, id] = String(ref || "").split(/:(.*)/);
    if (!id) return;
    const T = client().from("pndi_reward");
    const d = await run(jenis === "klaim" ? T.delete().eq("id", id).select("id") : T.update({ dipakai: false }).eq("id", id).select("id"));
    // klaim yang sudah dihapus dari Dashboard PNDI berarti reward-nya memang sudah kembali
    if (!d.length && !(await loggedIn())) throw new Error("Login dulu di Dashboard PNDI untuk membatalkan reward musyrif.");
  }

  // pesanan harian sejak tanggal tertentu, beserta menu dan nama musyrif
  async function orders(since) {
    if (!(await loggedIn())) { const e = new Error("Login dulu di Dashboard PNDI."); e.code = "login"; throw e; }
    // wajib dicek: tanpa akses, server mengirim daftar KOSONG dan semua pesanan akan terlihat seperti dihapus
    if ((await run(client().rpc("is_admin_dopa"))) !== true) throw new Error("Akun ini belum punya akses Dashboard PNDI. Hubungi Tim IT.");
    const all = async (q) => {
      const out = [];
      for (let from = 0; ; from += 1000) {
        const part = await run(q().range(from, from + 999));
        out.push(...part);
        if (part.length < 1000) return out;
      }
    };
    const info = await all(() => client().from("pndi_rekap_reward").select("penugasan_id,gelombang,halaqoh,musyrif").order("penugasan_id"));
    const menus = await all(() => client().from("dopa_menu").select("id,nama,harga").order("id"));
    if (!menus.length) throw new Error("Daftar menu PNDI kosong. Coba lagi nanti.");
    const list = await all(() => client().from("pndi_pesanan").select("*").gte("tanggal", since).order("id"));
    return { info, menus, orders: list };
  }

  window.DopaPndi = { orders, load, klaim, jadikanVoucher, tukar, batal };
})();
