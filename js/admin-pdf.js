// =====================================================================
// PDF LAPORAN KEUANGAN BULANAN (admin)
// Isi: ringkasan laba rugi, per jenis lokasi & per lokasi, BEP, investor,
// pool manajer, per varian, belanja bulan itu, dan status stok.
// =====================================================================
(function () {
  const U = window.DopaUtil;
  const M = window.DOPA_MASTER;
  const F = window.DopaFin;
  const Store = window.DopaStore;
  const BLUE = [30, 77, 161], ORANGE = [247, 162, 27], CREAM = [250, 243, 234], GREY = [140, 140, 140], RED = [190, 40, 40];
  const rp = U.rupiah;
  const n0 = (x) => (x == null || !isFinite(x) ? "-" : Math.round(x).toLocaleString("id-ID"));
  const n1 = (x) => (x == null || !isFinite(x) ? "-" : (Math.round(x * 10) / 10).toLocaleString("id-ID"));
  const pct = (x) => (isFinite(x) ? (x * 100).toFixed(1).replace(".", ",") + "%" : "-");

  function build(ym) {
    if (!window.jspdf || !window.jspdf.jsPDF) throw new Error("Library PDF belum termuat.");
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const Mg = 14;
    const R = F.monthReport(ym), S = R.settings, T = R.total, B = R.bep, I = F.investor(), stk = F.stock();
    const brand = (window.DOPA_CONFIG && window.DOPA_CONFIG.BRAND) || "Dopamilk";

    doc.setFillColor(...CREAM); doc.rect(0, 0, W, 34, "F");
    doc.setFillColor(...ORANGE); doc.rect(0, 34, W, 1.6, "F");
    doc.setTextColor(...BLUE); doc.setFont("helvetica", "bold"); doc.setFontSize(22);
    doc.text(brand.toUpperCase(), Mg, 17);
    doc.setFontSize(11); doc.setFont("helvetica", "normal");
    doc.text("Laporan Keuangan Bulanan  ·  " + R.label, Mg, 25);
    doc.setFontSize(8.5); doc.setTextColor(...GREY);
    doc.text("Dibuat " + U.fmtDateLong(new Date()) + ", " + U.fmtTime(new Date()), W - Mg, 25, { align: "right" });

    let y = 44;
    const title = (t) => {
      if (y > H - 40) { doc.addPage(); y = 18; }
      doc.setTextColor(...BLUE); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
      doc.text(t, Mg, y); y += 3;
    };
    const tbl = (opt) => {
      doc.autoTable(Object.assign({
        startY: y, margin: { left: Mg, right: Mg }, theme: "grid",
        styles: { fontSize: 9, cellPadding: 2, lineColor: [220, 214, 204], lineWidth: 0.2 },
        headStyles: { fillColor: BLUE, textColor: 255 },
        footStyles: { fillColor: ORANGE, textColor: [30, 30, 30], fontStyle: "bold" },
      }, opt));
      y = doc.lastAutoTable.finalY + 9;
    };
    const right = (from) => { const o = {}; for (let i = from; i < 8; i++) o[i] = { halign: "right" }; return o; };

    // ----- 1. Laba rugi -----
    title("1. Ringkasan laba rugi");
    tbl({
      head: [["Pos", "Nilai", "Keterangan"]],
      body: [
        ["Cup / botol terjual", n0(T.cups), R.payText(rp)],
        ["Omzet", rp(T.omzet), T.disc ? "sudah dipotong promo " + rp(T.disc) : "harga jual tercatat di kasir"],
        ["HPP", "- " + rp(T.hpp), T.omzet ? pct(T.hpp / T.omzet) + " dari omzet (rata-rata harga beli bulan ini + buffer susut)" : ""],
        ["Margin kotor", rp(T.margin), T.omzet ? pct(T.margin / T.omzet) : ""],
        ["Bagi hasil investor", "- " + rp(R.investor), S.bagi_hasil_pct + "% × omzet cup asli " + rp(R.byCat.cup.omzet)],
        ["Pool manajer", "- " + rp(R.pool), S.pool_pct + "% × total omzet · " + rp(R.poolPerManajer) + " per manajer (" + S.jumlah_manajer + " orang)"],
        ["Beban marketing", "- " + rp(R.bebanMarketing), n0(R.free.marketing.cups) + " cup gratis (HPP " + rp(R.free.marketing.hpp) + ") + biaya " + rp(R.kasMarketing)],
        ["Reward musyrif", "- " + rp(R.free.musyrif.hpp), n0(R.free.musyrif.cups) + " cup gratis, sebesar HPP"],
        ["Privilege tim outlet (Fitri)", "- " + rp(R.free.fitri.hpp), n0(R.free.fitri.cups) + " cup gratis, sebesar HPP"],
        ["Laba operasional", rp(R.labaOp), "margin - investor - pool - beban di atas"],
        ["Biaya tetap", "- " + rp(S.biaya_tetap), "sewa, gaji pokok, utilitas"],
      ],
      foot: [["LABA BERSIH USAHA", rp(R.labaBersih), R.labaBersih < 0 ? "rugi" : "untung"]],
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 48 }, 1: { halign: "right", cellWidth: 36 } },
    });

    // ----- 2. Per jenis & lokasi -----
    title("2. Penjualan per jenis lokasi & lokasi");
    const kinds = ["event", "mitra", "outlet"].filter((k) => R.byKind[k]);
    const locs = Object.values(R.byLoc).sort((a, b) => b.omzet - a.omzet);
    tbl({
      head: [["Jenis / lokasi", "Sesi", "Cup", "Omzet", "HPP", "Margin"]],
      body: kinds.length ? [].concat(...kinds.map((k) => {
        const x = R.byKind[k];
        return [[{ content: M.kindLabel(k), styles: { fontStyle: "bold", fillColor: [243, 233, 218] } }, "", n0(x.cups), rp(x.omzet), rp(x.hpp), rp(x.omzet - x.hpp)]]
          .concat(locs.filter((l) => l.kind === k).map((l) => ["   " + l.name, Object.keys(l.sessions).length, n0(l.cups), rp(l.omzet), rp(l.hpp), rp(l.omzet - l.hpp)]));
      })) : [[{ content: "Belum ada penjualan", colSpan: 6, styles: { halign: "center", textColor: GREY } }]],
      foot: [["TOTAL", "", n0(T.cups), rp(T.omzet), rp(T.hpp), rp(T.margin)]],
      columnStyles: right(1),
    });

    // ----- 3. BEP & investor -----
    title("3. Titik impas (BEP) & pengembalian investor");
    tbl({
      head: [["Indikator", "Nilai", "Indikator", "Nilai"]],
      body: [
        ["Cup asli terjual", n0(B.sold) + " cup", "Status", B.status],
        ["Proyeksi akhir bulan", n0(B.proj) + " cup", "Hari berjalan", R.daysElapsed + " / " + R.daysInMonth],
        ["BEP operasional", n0(B.bepOp) + " cup (" + n0(B.perHari.op) + "/hari)", "Rata-rata harga cup", rp(B.avgPrice)],
        ["BEP all-in", n0(B.bepAll) + " cup (" + n0(B.perHari.all) + "/hari)", "Rata-rata HPP cup", rp(B.avgHpp)],
        ["Target aman (+25%)", n0(B.aman) + " cup", "CM operasional / all-in", rp(B.cmOp) + " / " + rp(B.cmAll)],
        ["Target investor", n0(B.bepInv) + " cup/bln", "Dukungan Salman & 1 Liter", rp(B.dukungan)],
        ["TARGET UTAMA", n0(B.utama) + " cup (" + n0(B.perHari.utama) + "/hari)", "Biaya tetap neto", rp(B.biayaNeto)],
        ["Investor: target kembali", rp(I.target), "Akumulasi bagi hasil", rp(I.akumulasi) + " (" + pct(I.progress) + ")"],
        ["Investor: sisa", rp(I.sisa), "Perkiraan lunas", I.sisa <= 0 ? "Sudah lunas" : I.early ? "dihitung setelah 1 bulan berjalan" : I.estBulanLagi == null ? "-" : "±" + n1(I.estBulanLagi) + " bulan lagi"],
      ],
      styles: { fontSize: 8.8, cellPadding: 1.8, lineColor: [220, 214, 204], lineWidth: 0.2 },
      columnStyles: { 0: { fontStyle: "bold", cellWidth: 40 }, 1: { cellWidth: 46 }, 2: { fontStyle: "bold", cellWidth: 46 } },
    });
    doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.setFont("helvetica", "italic");
    doc.text(doc.splitTextToSize("Dasar hitung: " + B.basis + ". Investor dihitung sejak " + U.fmtDateLong(U.parseYMD(I.mulai)) + ".", W - 2 * Mg), Mg, y - 5);
    y += 2;

    // ----- 4. Per varian -----
    title("4. Penjualan per varian");
    const menus = Object.values(R.byMenu).sort((a, b) => b.omzet - a.omzet);
    tbl({
      head: [["Varian", "Ukuran", "Cup", "Omzet", "HPP/cup", "Margin", "%"]],
      body: menus.length ? menus.map((m) => [m.name, m.size, n0(m.cups), rp(m.omzet), rp(m.unit), rp(m.omzet - m.hpp), m.omzet ? pct((m.omzet - m.hpp) / m.omzet) : "-"])
        : [[{ content: "Belum ada penjualan", colSpan: 7, styles: { halign: "center", textColor: GREY } }]],
      styles: { fontSize: 8.5, cellPadding: 1.6, lineColor: [220, 214, 204], lineWidth: 0.2 },
      columnStyles: right(2),
    });

    // ----- 5. Belanja bulan ini -----
    title("5. Belanja bahan bulan ini");
    const pt = R.prices;
    const bought = M.MATERIALS.filter((m) => pt[m.code].buys > 0);
    const totBuy = bought.reduce((s, m) => s + pt[m.code].totalMonth, 0);
    tbl({
      head: [["Bahan", "Transaksi", "Jumlah", "Total", "Rata-rata / satuan", "vs harga awal"]],
      body: bought.length ? bought.map((m) => {
        const x = pt[m.code];
        return [m.name, x.buys, n1(x.qtyMonth) + " " + m.unit, rp(x.totalMonth), "Rp " + (Math.round(x.avg * 100) / 100).toLocaleString("id-ID"), (x.change > 0 ? "+" : "") + pct(x.change)];
      }) : [[{ content: "Belum ada belanja tercatat", colSpan: 6, styles: { halign: "center", textColor: GREY } }]],
      foot: bought.length ? [["TOTAL", "", "", rp(totBuy), "", ""]] : undefined,
      columnStyles: right(1),
    });

    // ----- 6. Status stok (saat laporan dibuat) -----
    title("6. Status stok gudang (saat laporan dibuat)");
    const rows = stk.rows.filter((r) => r.status !== "-");
    tbl({
      head: [["Bahan", "Stok", "Pakai/hari", "Batas beli", "Sisa hari", "Status", "Nilai"]],
      body: rows.map((r) => [r.name, n1(r.qty) + " " + r.unit, r.daily > 0 ? n1(r.daily) : "-", r.rop != null ? n1(r.rop) : "-", r.daysLeft != null ? n1(r.daysLeft) : "-", r.status, rp(r.nilai)]),
      foot: [["Bisa buat ±" + n0(stk.kapasitas) + " cup (dibatasi " + stk.dibatasi + ")", "", "", "", "", "", rp(stk.nilai)]],
      styles: { fontSize: 8.2, cellPadding: 1.5, lineColor: [220, 214, 204], lineWidth: 0.2 },
      columnStyles: right(1),
      didParseCell: (d) => {
        if (d.section === "body" && d.column.index === 5 && (d.cell.raw === "BELI" || d.cell.raw === "HABIS")) { d.cell.styles.textColor = RED; d.cell.styles.fontStyle = "bold"; }
      },
    });

    const pages = doc.internal.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...GREY);
      doc.text("Laporan Keuangan Dopamilk  |  " + R.label + "  |  RAHASIA: hanya untuk owner & investor", Mg, H - 8);
      doc.text("Halaman " + p + " / " + pages, W - Mg, H - 8, { align: "right" });
    }
    return doc;
  }

  const filename = (ym) => "Laporan_Keuangan_Dopamilk_" + ym + ".pdf";
  function download(ym) {
    build(ym).save(filename(ym));
    return filename(ym);
  }
  window.DopaFinPDF = { build, download, filename };
})();
