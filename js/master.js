// =====================================================================
// DATA MASTER DOPAMILK - bahan, resep (takaran), produk, daftar harga per lokasi,
// dan parameter keuangan bawaan. Diambil dari "DOPAMILK - Master HPP, BEP & Skema Investor".
//
// Yang paling sering diubah:
//   - PRICES  : harga jual per jenis lokasi (event / outlet / salman)
//   - LOCATIONS: daftar mitra & outlet yang muncul saat membuat sesi baru
//   - PROMOS  : tombol potongan di layar kasir
// Harga beli bahan TIDAK diubah di sini: catat lewat menu Admin > Belanja,
// HPP otomatis mengikuti rata-rata harga beli bulan berjalan.
// =====================================================================
(function () {
  // ---------- Bahan baku & kemasan ----------
  // packQty/packPrice = kemasan beli standar (harga awal dari Excel).
  // buffer = pengali susut/cadangan untuk HPP (1.1 = +10%), sama seperti kolom "Harga HPP" di Excel.
  const MATERIALS = [
    {"code": "B01", "name": "Cup 18oz (Large)", "cat": "Kemasan", "unit": "pcs", "packQty": 1000.0, "packPrice": 416000, "buffer": 1.101},
    {"code": "B02", "name": "Cup 16oz (Reguler)", "cat": "Kemasan", "unit": "pcs", "packQty": 1000.0, "packPrice": 442000, "buffer": 1.0995},
    {"code": "B03", "name": "Cup 14oz (Salman)", "cat": "Kemasan", "unit": "pcs", "packQty": 50.0, "packPrice": 13000, "buffer": 1.1},
    {"code": "B04", "name": "Botol 1 Liter", "cat": "Kemasan", "unit": "pcs", "packQty": 20.0, "packPrice": 114500, "buffer": 1.0},
    {"code": "B05", "name": "Sealer", "cat": "Kemasan", "unit": "pcs", "packQty": 1200.0, "packPrice": 32000, "buffer": 1.125},
    {"code": "B06", "name": "Sedotan", "cat": "Kemasan", "unit": "pcs", "packQty": 250.0, "packPrice": 11000, "buffer": 1.0909},
    {"code": "B07", "name": "Susu Murni", "cat": "Bahan Cair", "unit": "ml", "packQty": 1000.0, "packPrice": 10000, "buffer": 1.2},
    {"code": "B08", "name": "SKM", "cat": "Bahan Cair", "unit": "ml", "packQty": 490.0, "packPrice": 12300, "buffer": 1.1154},
    {"code": "B09", "name": "Powder Matcha", "cat": "Bahan Kering", "unit": "gr", "packQty": 1000.0, "packPrice": 69000, "buffer": 1.1014},
    {"code": "B10", "name": "Powder Taro", "cat": "Bahan Kering", "unit": "gr", "packQty": 1000.0, "packPrice": 69000, "buffer": 1.1014},
    {"code": "B11", "name": "Powder Red Velvet", "cat": "Bahan Kering", "unit": "gr", "packQty": 1000.0, "packPrice": 69000, "buffer": 1.1014},
    {"code": "B12", "name": "Creamer", "cat": "Bahan Kering", "unit": "gr", "packQty": 1000.0, "packPrice": 33000, "buffer": 1.0909},
    {"code": "B13", "name": "Creamchees", "cat": "Bahan Kering", "unit": "gr", "packQty": 1000.0, "packPrice": 120000, "buffer": 1.1},
    {"code": "B14", "name": "Kopi Ekstrak", "cat": "Bahan Kering", "unit": "gr", "packQty": 180.0, "packPrice": 74800, "buffer": 1.1021},
    {"code": "B15", "name": "Aren Sirup", "cat": "Bahan Cair", "unit": "ml", "packQty": 600.0, "packPrice": 28000, "buffer": 1.1143},
    {"code": "B16", "name": "Powder Mango Mood", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B17", "name": "Powder Grape Joy", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B18", "name": "Powder Strawberry", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B19", "name": "Powder Lychee lush", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B20", "name": "Powder Guava Bliss", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B21", "name": "Powder Coco Delight", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B22", "name": "Powder Orange Splash", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B23", "name": "Powder Milky Orange", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B24", "name": "Powder Green Glee", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B25", "name": "Powder Signature", "cat": "Bahan Kering", "unit": "gr", "packQty": 110.0, "packPrice": 13500, "buffer": 1.1},
    {"code": "B26", "name": "Es Batu", "cat": "Kemasan", "unit": "cup", "packQty": 25.0, "packPrice": 10000, "buffer": 1.0},
    {"code": "B27", "name": "Stiker Botol", "cat": "Kemasan", "unit": "pcs", "packQty": 20.0, "packPrice": 12000, "buffer": 1.0},
    {"code": "B28", "name": "Plastik Kecil (Kresek)", "cat": "Kemasan", "unit": "pcs", "packQty": 50.0, "packPrice": 6000, "buffer": 1.0},
    {"code": "B29", "name": "Air Galon", "cat": "Bahan Cair", "unit": "ml", "packQty": 19000.0, "packPrice": 5000, "buffer": 1.102},
    {"code": "BHP-02", "name": "Stevia", "cat": "BHP", "unit": "btl", "packQty": 1.0, "packPrice": 98200, "buffer": 1},
    {"code": "BHP-03", "name": "Jelly", "cat": "BHP", "unit": "Bks", "packQty": 1.0, "packPrice": 1750, "buffer": 1},
    {"code": "BHP-04", "name": "Karet", "cat": "BHP", "unit": "Bks", "packQty": 1.0, "packPrice": 35000, "buffer": 1}
  ];

  // ---------- Resep per varian (takaran per 1 cup/botol, satuan sesuai bahan) ----------
  // id = <produk>:<ukuran>. cat: cup (Reguler/Large, "cup asli"), salman (14oz), liter (1 Liter)
  const RECIPES = {
    "mango-mood:R": {"name": "Signature Mango Mood Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B16": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "mango-mood:L": {"name": "Signature Mango Mood Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B16": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "grape-joy:R": {"name": "Signature Grape Joy Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B17": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "grape-joy:L": {"name": "Signature Grape Joy Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B17": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "strawberry-crush:R": {"name": "Signature Strawberry Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B18": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "strawberry-crush:L": {"name": "Signature Strawberry Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B18": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "lychee-lush:R": {"name": "Signature Lychee Lush Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B19": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "lychee-lush:L": {"name": "Signature Lychee Lush Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B19": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "guava-bliss:R": {"name": "Signature Guava Bliss Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B20": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "guava-bliss:L": {"name": "Signature Guava Bliss Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B20": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "coco-delight:R": {"name": "Signature Coco Delight Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B21": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "coco-delight:L": {"name": "Signature Coco Delight Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B21": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "orange-splash:R": {"name": "Signature Orange Splash Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B22": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "orange-splash:L": {"name": "Signature Orange Splash Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B22": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "milky-orange:R": {"name": "Signature Milky Orange Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B23": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "milky-orange:L": {"name": "Signature Milky Orange Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B23": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "green-glee:R": {"name": "Signature Green Glee Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 14, "B29": 20, "B24": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "green-glee:L": {"name": "Signature Green Glee Large", "cat": "cup", "qty": {"B07": 145, "B08": 16, "B29": 20, "B24": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "matcha-mild:R": {"name": "Matcha Mild Reguler", "cat": "cup", "qty": {"B07": 115, "B08": 27, "B09": 27, "B12": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "matcha-mild:L": {"name": "Matcha Mild Large", "cat": "cup", "qty": {"B07": 125, "B08": 30, "B09": 30, "B12": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "matcha-soft:R": {"name": "Matcha Soft Reguler", "cat": "cup", "qty": {"B07": 115, "B08": 27, "B09": 17, "B12": 6, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "matcha-soft:L": {"name": "Matcha Soft Large", "cat": "cup", "qty": {"B07": 125, "B08": 27, "B09": 27, "B12": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "taro-frost:R": {"name": "Taro Reguler", "cat": "cup", "qty": {"B07": 115, "B08": 27, "B10": 27, "B12": 8, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "taro-frost:L": {"name": "Taro Large", "cat": "cup", "qty": {"B07": 125, "B08": 30, "B10": 30, "B12": 10, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "original:R": {"name": "Original Reguler", "cat": "cup", "qty": {"B07": 140, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "original:L": {"name": "Original Large", "cat": "cup", "qty": {"B07": 160, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "red-velvet:R": {"name": "Red Velvet Reguler", "cat": "cup", "qty": {"B07": 125, "B08": 27, "B11": 30, "B13": 10, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "red-velvet:L": {"name": "Red Velvet Large", "cat": "cup", "qty": {"B07": 125, "B08": 30, "B11": 35, "B13": 15, "B01": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "s14-mango-mood:R": {"name": "Salman Manggo Mood 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B16": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-grape-joy:R": {"name": "Salman Grape Joy 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B17": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-strawberry-crush:R": {"name": "Salman Strawberry 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B18": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-lychee-lush:R": {"name": "Salman Lychee Lush 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B19": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-guava-bliss:R": {"name": "Salman Guava Bliss 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B20": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-coco-delight:R": {"name": "Salman Coco Delight 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B21": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-orange-splash:R": {"name": "Salman Orange Splash 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B22": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-milky-orange:R": {"name": "Salman Milky Orange 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B23": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "s14-green-glee:R": {"name": "Salman Green Glee 14oz", "cat": "salman", "qty": {"B07": 100, "B08": 11, "B29": 20, "B24": 6, "B03": 1, "B05": 1, "B06": 1, "B26": 1}},
    "liter-ori:R": {"name": "Dopamilk 1 Liter", "cat": "liter", "qty": {"B07": 1000, "B04": 1, "B27": 1}},
    "liter-sig:R": {"name": "Dopamilk 1 Liter Signature", "cat": "liter", "qty": {"B07": 744, "B08": 95, "B29": 103, "B25": 51, "B04": 1, "B27": 1}},
    "palm-sugar:R": {"name": "Kopi Aren Latte", "cat": "cup", "qty": {"B07": 100, "B08": 25, "B14": 6, "B12": 5, "B15": 15, "B02": 1, "B05": 1, "B06": 1, "B26": 1, "B28": 1}},
    "palm-sugar:L": {"name": "Kopi Aren Latte Large", "cat": "cup", "qty": {"B07": 100, "B08": 25, "B14": 6, "B12": 5, "B15": 15, "B05": 1, "B06": 1, "B26": 1, "B28": 1, "B01": 1}, "assumed": true}
  };

  // ---------- Produk (kartu menu di layar kasir) ----------
  // single: produk satu ukuran (tanpa tombol Large); unit = label ukurannya
  const GROUPS = [
    { id: "creamy", title: "Creamy" },
    { id: "coffee", title: "Coffee" },
    { id: "signature", title: "Signature" },
    { id: "classic", title: "Classic" },
    { id: "salman", title: "Salman 14oz" },
    { id: "liter", title: "1 Liter" },
  ];
  const SIG = [
    ["mango-mood", "Mango Mood", true], ["grape-joy", "Grape Joy", true], ["strawberry-crush", "Strawberry Crush", true],
    ["green-glee", "Green Glee"], ["lychee-lush", "Lychee Lush"], ["coco-delight", "Coco Delight"],
    ["orange-splash", "Orange Splash"], ["guava-bliss", "Guava Bliss"], ["milky-orange", "Milky Orange"],
  ];
  const PRODUCTS = [
    { id: "matcha-soft", name: "Matcha Fusion Soft", group: "creamy", img: "img/matcha-soft.jpg" },
    { id: "matcha-mild", name: "Matcha Fusion Mild", group: "creamy", img: "img/matcha-mild.jpg" },
    { id: "red-velvet", name: "Red Velvet", group: "creamy", img: "img/red-velvet.jpg" },
    { id: "taro-frost", name: "Taro Frost", group: "creamy", img: "img/taro-frost.jpg" },
    { id: "palm-sugar", name: "Palm Sugar Latte", group: "coffee", img: "img/palm-sugar.jpg" },
  ]
    .concat(SIG.map(([id, name, best]) => ({ id, name, group: "signature", img: "img/" + id + ".jpg", best: !!best })))
    .concat([{ id: "original", name: "Original Fresh Milk", group: "classic", img: "img/original.jpg" }])
    .concat(SIG.map(([id, name]) => ({ id: "s14-" + id, name: name + " 14oz", group: "salman", img: "img/" + id + ".jpg", single: true, unit: "14oz" })))
    .concat([
      { id: "liter-ori", name: "Dopamilk 1 Liter", group: "liter", img: "img/literori.jpg", single: true, unit: "1 Liter" },
      { id: "liter-sig", name: "Dopamilk 1 Liter Signature", group: "liter", img: "img/litersig.jpg", single: true, unit: "1 Liter" },
    ]);

  // ---------- Daftar harga per jenis lokasi ----------
  // { produk: { R: harga, L: harga } }. Produk yang tidak ada di daftar = tidak muncul di menu lokasi itu.
  const sig = (r, l) => Object.fromEntries(SIG.map(([id]) => [id, { R: r, L: l }]));
  const PRICES = {
    // Event tenant (harga event terbaru)
    event: Object.assign({
      "matcha-soft": { R: 15000, L: 17000 }, "matcha-mild": { R: 18000, L: 20000 },
      "red-velvet": { R: 18000, L: 20000 }, "taro-frost": { R: 18000, L: 20000 },
      "palm-sugar": { R: 18000, L: 20000 },
    }, sig(12000, 13000)),
    // Outlet (harga dari Excel Master HPP)
    outlet: Object.assign({
      "matcha-soft": { R: 15000, L: 17000 }, "matcha-mild": { R: 18000, L: 20000 },
      "red-velvet": { R: 18000, L: 20000 }, "taro-frost": { R: 18000, L: 20000 },
      "palm-sugar": { R: 18000 },
    }, sig(10000, 12000), {
      original: { R: 9000, L: 10000 },
      "liter-ori": { R: 25000 }, "liter-sig": { R: 49000 },
    }),
    // Mitra SMPIT Salman Al-Farisi (Signature 14oz)
    salman: Object.fromEntries(SIG.map(([id]) => ["s14-" + id, { R: 7000 }])),
  };
  const TIERS = [
    { id: "event", label: "Harga event tenant" },
    { id: "outlet", label: "Harga outlet" },
    { id: "salman", label: "Menu Salman 14oz" },
  ];

  // ---------- Jenis sesi & lokasi tetap ----------
  const KINDS = [
    { id: "event", label: "Event tenant", tier: "event" },
    { id: "mitra", label: "Mitra", tier: "salman" },
    { id: "outlet", label: "Outlet", tier: "outlet" },
  ];
  const LOCATIONS = [
    { id: "smpit-salman", name: "SMPIT Salman Al-Farisi", kind: "mitra", tier: "salman" },
    { id: "outlet-pertama", name: "Outlet Pertama", kind: "outlet", tier: "outlet" },
  ];

  // ---------- Potongan di layar kasir ----------
  const PROMOS = [{ id: "v10", label: "Voucher 10%", percent: 10 }];

  // ---------- Metode pembayaran ----------
  // kinds: hanya muncul di jenis sesi itu. "gratis" otomatis untuk cup privilege/marketing.
  const PAYMENTS = [
    { id: "cash", label: "Cash" },
    { id: "qris", label: "QRIS" },
    { id: "shopee", label: "ShopeeFood", short: "Shopee", kinds: ["outlet"] },
    { id: "gofood", label: "GoFood", kinds: ["outlet"] },
    { id: "belum", label: "Belum bayar", kinds: [] }, // pesanan PNDI yang belum lunas
    { id: "gratis", label: "Gratis", kinds: [] },
  ];

  // ---------- Program privilege & cup gratis ----------
  const PROGRAM = {
    FITRI_PER_PEKAN: 1,
    FAMS: ["Irham", "Hanif", "Apis", "Anye", "Fitri", "Tania"],
    FAMS_HARGA: 6000,
    LABEL: { fitri: "Privilege tim outlet (Fitri)", fams: "Privilege Dopa Fams", musyrif: "Reward musyrif", marketing: "Marketing" },
  };

  // ---------- SOP purchasing: ROP per bahan (dokumen tim inventory & purchasing, Des 2026) ----------
  // rop    = batas beli minimum. order = jumlah sekali beli. kel = kelipatan pembelian.
  // minggu = pemakaian per minggu saat ROP dibuat (Nov 2026, 897 cup). Kalau pemakaian sekarang
  //          lebih tinggi, ROP dan jumlah order naik otomatis (lihat finance.js).
  // Admin bisa mengubah rop & order di Admin > Beli tanpa menyentuh file ini.
  const JALUR = [
    { id: "sales", label: "Sales / agen", hari: 1, info: "Kirim rekap ke sales maksimal pukul 20.00 WIB, barang datang besok." },
    { id: "online", label: "Online (Shopee)", hari: 5, info: "Barang tiba dalam 3 sampai 5 hari. Langsung checkout hari ini." },
    { id: "po", label: "PO cup ke vendor", hari: 4, info: "Sablon 4 hari. Simpan 1 sampai 2 slop cup polos sebagai cadangan." },
    { id: "lokal", label: "Belanja lokal", hari: 0, info: "Beli hari ini, langsung catat belanjanya." },
  ];
  const ROP = {
    B16: { jalur: "sales", rop: 250, order: 1000, kel: 50, minggu: 469 }, B18: { jalur: "sales", rop: 150, order: 500, kel: 50, minggu: 241 },
    B17: { jalur: "sales", rop: 120, order: 500, kel: 50, minggu: 169 }, B23: { jalur: "sales", rop: 100, order: 300, kel: 50, minggu: 118 },
    B19: { jalur: "sales", rop: 100, order: 300, kel: 50, minggu: 112 }, B21: { jalur: "sales", rop: 100, order: 250, kel: 50, minggu: 101 },
    B22: { jalur: "sales", rop: 100, order: 250, kel: 50, minggu: 92 }, B24: { jalur: "sales", rop: 100, order: 250, kel: 50, minggu: 89 },
    B20: { jalur: "sales", rop: 100, order: 200, kel: 50, minggu: 81 }, B14: { jalur: "sales", rop: 150, order: 250, kel: 50, minggu: 27 },
    B09: { jalur: "online", rop: 600, order: 1000, kel: 250, minggu: 310 }, B10: { jalur: "online", rop: 450, order: 500, kel: 250, minggu: 146 },
    B11: { jalur: "online", rop: 450, order: 500, kel: 250, minggu: 106 }, B12: { jalur: "online", rop: 300, order: 500, kel: 250, minggu: 172 },
    B13: { jalur: "online", rop: 250, order: 500, kel: 250, minggu: 41 },
    B02: { jalur: "po", rop: 150, order: 350, kel: 50, minggu: 134 }, B01: { jalur: "po", rop: 100, order: 200, kel: 50, minggu: 50 }, B03: { jalur: "po", rop: 60, order: 100, kel: 50, minggu: 25 },
    B07: { jalur: "lokal", rop: 5500, order: 10000, kel: 1000, minggu: 26139 }, B08: { jalur: "lokal", rop: 1470, order: 3430, kel: 490, minggu: 3280 },
    B15: { jalur: "lokal", rop: 200, order: 600, kel: 600, minggu: 67 }, B29: { jalur: "lokal", rop: 19000, order: 19000, kel: 19000 },
    B05: { jalur: "lokal", rop: 200, order: 1200, kel: 1200, minggu: 209 }, B06: { jalur: "lokal", rop: 100, order: 500, kel: 250, minggu: 209 },
    B28: { jalur: "lokal", rop: 100, order: 450, kel: 50, minggu: 209 },
    B04: { jalur: "lokal", rop: 3, order: 10, kel: 1 }, B27: { jalur: "lokal", rop: 3, order: 10, kel: 1 },
  };
  // tidak dipantau ROP: dibeli sesuai kebutuhan
  const NO_ROP = {
    B26: { status: "HARIAN", info: "Sekitar 1 pack (25 cup) per hari. Tim outlet pesan langsung saat butuh, datang dalam hitungan menit." },
    B25: { status: "SESUAI PESANAN", info: "Khusus 1 Liter Signature, dibeli kalau ada pesanan." },
  };

  // ---------- Parameter keuangan bawaan (bisa diubah di Admin > Pengaturan) ----------
  const FINANCE_DEFAULTS = {
    modal_investor: 5000000,   // modal investor (Rp)
    bagi_hasil_pct: 8,         // % dari omzet cup asli (Reguler & Large)
    target_roi_pct: 7,         // imbal hasil yang dijanjikan
    target_bulan: 6,           // target balik modal (bulan)
    investor_mulai: "2026-12-01",
    pool_pct: 15,              // % dari total omzet untuk pool manajer
    jumlah_manajer: 4,
    biaya_tetap: 2023000,      // sewa, gaji pokok, utilitas per bulan
    hari_operasional: 30,
    target_laba: 0,            // target laba bersih usaha per bulan
    rop_window_hari: 7,        // rata-rata pemakaian dihitung dari N hari terakhir
  };

  // parameter yang disimpan terpisah (baris "stock") supaya bisa dibaca akun tim
  const STOCK_KEYS = ["rop_window_hari"];

  // =================================================================
  const MAT = Object.fromEntries(MATERIALS.map((m) => [m.code, m]));
  MATERIALS.forEach((m) => { m.unitPrice = m.packPrice / m.packQty; });
  const PROD = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

  function priceOf(tier, productId, size) {
    const t = PRICES[tier] || {};
    const p = t[productId];
    return p ? p[size === "L" ? "L" : "R"] : undefined;
  }

  // menu untuk satu daftar harga: [{ group, title, items:[{...produk, price, large}] }]
  function menuFor(tier) {
    const t = PRICES[tier] || PRICES.event;
    return GROUPS.map((g) => ({
      id: g.id,
      title: g.title,
      items: PRODUCTS.filter((p) => p.group === g.id && t[p.id]).map((p) => Object.assign({}, p, { price: t[p.id].R, large: t[p.id].L })),
    })).filter((g) => g.items.length);
  }

  const recipeId = (menuId, size) => menuId + ":" + (size === "L" ? "L" : "R");
  const recipeOf = (menuId, size) => RECIPES[recipeId(menuId, size)] || null;

  // label ukuran untuk satu baris pesanan
  function sizeLabel(it) {
    const p = PROD[it.menu_id];
    if (p && p.single) return p.unit;
    return it.size === "L" ? "Large" : "Regular";
  }

  function tierOf(ev) {
    if (ev && ev.tier && PRICES[ev.tier]) return ev.tier;
    return "event";
  }
  function kindOf(ev) { return (ev && ev.kind) || "event"; }
  const payLabel = (id) => (PAYMENTS.find((p) => p.id === id) || PAYMENTS[0]).label;
  const paysFor = (kind) => PAYMENTS.filter((p) => !p.kinds || p.kinds.includes(kind));
  const kindLabel = (k) => (KINDS.find((x) => x.id === k) || KINDS[0]).label;
  const tierLabel = (t) => (TIERS.find((x) => x.id === t) || { label: t }).label;

  window.DOPA_MASTER = {
    MATERIALS, MAT, RECIPES, GROUPS, PRODUCTS, PROD, PRICES, TIERS, KINDS, LOCATIONS, PROMOS, PAYMENTS, PROGRAM, JALUR, ROP, NO_ROP, payLabel, paysFor, FINANCE_DEFAULTS, STOCK_KEYS,
    priceOf, menuFor, recipeId, recipeOf, sizeLabel, tierOf, kindOf, kindLabel, tierLabel,
  };
})();
