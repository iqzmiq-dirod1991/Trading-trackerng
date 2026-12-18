(() => {
  "use strict";
  const KEY = "trading-tracker-v1";
  const $ = (id) => document.getElementById(id);
  const nowLocal = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  };
  const blankState = () => ({ cash: 0, assets: {}, trades: [], orders: [], cashMoves: [] });
  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blankState();
      const parsed = JSON.parse(raw);
      return {
        cash: Number(parsed.cash) || 0,
        assets: parsed.assets && typeof parsed.assets === "object" ? parsed.assets : {},
        trades: Array.isArray(parsed.trades) ? parsed.trades : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        cashMoves: Array.isArray(parsed.cashMoves) ? parsed.cashMoves : []
      };
    } catch (e) {
      console.error("تعذر قراءة البيانات المحفوظة", e);
      return blankState();
    }
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
    render();
  }
  const num = (v) => Number(v);
  const money = (v) => num(v).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:4});
  const qtyFmt = (v) => num(v).toLocaleString("en-US", {minimumFractionDigits:0, maximumFractionDigits:8});
  const escapeHtml = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const stamp = () => new Date().toISOString();
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  const fmtDate = (s) => {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-GB", {dateStyle:"short", timeStyle:"short"});
  };
  const feeRate = () => num($("tradeFee").value) / 100;
  const sideName = (side) => side === "buy" ? "شراء" : "بيع";

  function notify(message, type = "success") {
    const el = $("formMessage");
    el.textContent = message;
    el.className = "message " + type;
  }

  function calculatePreview() {
    const price = num($("tradePrice").value);
    const qty = num($("tradeQty").value);
    const fee = num($("tradeFee").value) / 100;
    if (!(price > 0 && qty > 0 && fee >= 0 && fee <= .1)) {
      $("tradePreview").textContent = "أدخل السعر والكمية لعرض ملخص العملية.";
      return;
    }
    const gross = price * qty;
    const commission = gross * fee;
    $("tradePreview").textContent = $("tradeSide").value === "buy"
      ? "قيمة الشراء مع العمولة: " + money(gross + commission) + " USDT"
      : "صافي البيع بعد العمولة: " + money(gross - commission) + " USDT";
  }

  function executeTrade(input) {
    const side = input.side;
    const symbol = String(input.symbol || "").trim().toUpperCase().replace(/[^A-Z0-9._-]/g, "");
    const price = num(input.price), quantity = num(input.quantity), feePct = num(input.feePct);
    const date = input.date || stamp();
    if (!symbol || !(price > 0) || !(quantity > 0) || !(feePct >= 0 && feePct <= 10)) {
      throw new Error("تحقق من الرمز والسعر والكمية ونسبة العمولة.");
    }
    const gross = price * quantity;
    const fee = gross * feePct / 100;
    const asset = state.assets[symbol] || { quantity:0, cost:0, average:0, currentPrice:null };
    let realized = 0;
    if (side === "buy") {
      const totalCost = gross + fee;
      if (state.cash + 1e-8 < totalCost) throw new Error("الرصيد النقدي غير كافٍ. سجّل إيداعاً أو راجع الرصيد.");
      state.cash -= totalCost;
      asset.quantity += quantity;
      asset.cost += totalCost;
      asset.average = asset.quantity > 0 ? asset.cost / asset.quantity : 0;
    } else {
      if (asset.quantity + 1e-10 < quantity) throw new Error("الكمية المتاحة من " + symbol + " غير كافية للبيع.");
      const costOfSold = asset.average * quantity;
      const netProceeds = gross - fee;
      realized = netProceeds - costOfSold;
      state.cash += netProceeds;
      asset.quantity -= quantity;
      asset.cost = Math.max(0, asset.average * asset.quantity);
      if (asset.quantity < 1e-10) {
        asset.quantity = 0;
        asset.cost = 0;
        asset.average = 0;
      }
    }
    if (asset.quantity > 0) state.assets[symbol] = asset;
    else delete state.assets[symbol];
    const trade = {
      id:id(), side, symbol, price, quantity, feePct, fee, gross,
      cashEffect: side === "buy" ? -(gross + fee) : gross - fee,
      realized, date, note:String(input.note || "").slice(0,160)
    };
    state.trades.unshift(trade);
    save();
    return trade;
  }

  function render() {
    $("cashBalance").textContent = money(state.cash) + " USDT";
    const assets = Object.entries(state.assets).filter(([,a]) => a.quantity > 0);
    const totalCost = assets.reduce((s,[,a]) => s + a.cost, 0);
    const realized = state.trades.reduce((s,t) => s + (t.side === "sell" ? t.realized : 0), 0);
    const hasPrices = assets.some(([,a]) => num(a.currentPrice) > 0);
    const marketValue = assets.reduce((s,[,a]) => s + (num(a.currentPrice) > 0 ? num(a.currentPrice) * a.quantity : 0), 0);
    $("openCost").textContent = money(totalCost) + " USDT";
    $("realizedPnl").textContent = (realized >= 0 ? "+" : "") + money(realized) + " USDT";
    $("realizedPnl").className = realized >= 0 ? "positive" : "negative";
    $("marketValue").textContent = hasPrices ? money(marketValue) + " USDT" : "—";
    $("assetsBody").innerHTML = assets.length ? assets.map(([symbol,a]) => {
      const value = num(a.currentPrice) > 0 ? num(a.currentPrice) * a.quantity : null;
      const pnl = value === null ? null : value - a.cost;
      return '<tr><td><span class="symbol">' + escapeHtml(symbol) + '</span></td><td>' + qtyFmt(a.quantity) + '</td><td>' + money(a.average) + '</td><td>' + money(a.cost) + '</td><td><input class="price-edit" data-price="' + escapeHtml(symbol) + '" type="number" min="0" step="any" placeholder="أدخل السعر" value="' + (num(a.currentPrice) > 0 ? escapeHtml(a.currentPrice) : "") + '"></td><td>' + (value === null ? "—" : money(value)) + '</td><td class="' + (pnl === null ? "" : pnl >= 0 ? "positive" : "negative") + '">' + (pnl === null ? "—" : (pnl >= 0 ? "+" : "") + money(pnl)) + '</td><td><button class="mini-btn delete" data-remove-asset="' + escapeHtml(symbol) + '" title="حذف الأصل من العرض إذا كانت كميته صفراً">×</button></td></tr>';
    }).join("") : '<tr><td colspan="8" class="empty">لا توجد مراكز مفتوحة حالياً.</td></tr>';

    $("historyBody").innerHTML = state.trades.length ? state.trades.map(t =>
      '<tr><td>' + fmtDate(t.date) + '</td><td class="' + (t.side === "buy" ? "positive" : "negative") + '">' + sideName(t.side) + '</td><td><span class="symbol">' + escapeHtml(t.symbol) + '</span></td><td>' + money(t.price) + '</td><td>' + qtyFmt(t.quantity) + '</td><td>' + money(t.fee) + '</td><td>' + money(t.side === "buy" ? t.gross + t.fee : t.gross - t.fee) + '</td><td class="' + (t.realized >= 0 ? "positive" : "negative") + '">' + (t.side === "sell" ? (t.realized >= 0 ? "+" : "") + money(t.realized) : "—") + '</td></tr>'
    ).join("") : '<tr><td colspan="8" class="empty">لا توجد عمليات مسجلة.</td></tr>';

    $("ordersList").innerHTML = state.orders.length ? state.orders.map(o =>
      '<div class="order-row"><span><b>' + sideName(o.side) + ' ' + escapeHtml(o.symbol) + '</b> · سعر ' + money(o.price) + ' · كمية ' + qtyFmt(o.quantity) + '</span><span class="order-actions"><button class="mini-btn" data-execute-order="' + o.id + '">تسجيل كمنفذ</button><button class="mini-btn delete" data-delete-order="' + o.id + '">حذف</button></span></div>'
    ).join("") : '<p class="empty">لا توجد أوامر معلقة.</p>';
  }

  $("tradeDate").value = nowLocal();
  ["tradePrice","tradeQty","tradeFee","tradeSide"].forEach(k => $(k).addEventListener("input", calculatePreview));
  $("tradeForm").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      const trade = executeTrade({
        side:$("tradeSide").value, symbol:$("tradeSymbol").value,
        price:$("tradePrice").value, quantity:$("tradeQty").value,
        feePct:$("tradeFee").value, date:new Date($("tradeDate").value).toISOString(),
        note:$("tradeNote").value
      });
      notify("تم تسجيل " + sideName(trade.side) + " " + trade.symbol + " بنجاح.");
      $("tradeForm").reset();
      $("tradeFee").value = "0.1";
      $("tradeDate").value = nowLocal();
      calculatePreview();
    } catch (err) { notify(err.message, "error"); }
  });

  $("assetsBody").addEventListener("change", (e) => {
    const symbol = e.target.dataset.price;
    if (!symbol) return;
    const price = num(e.target.value);
    if (!(price > 0)) {
      state.assets[symbol].currentPrice = null;
    } else state.assets[symbol].currentPrice = price;
    save();
  });

  $("orderForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const symbol = $("orderSymbol").value.trim().toUpperCase().replace(/[^A-Z0-9._-]/g, "");
    const price = num($("orderPrice").value), quantity = num($("orderQty").value);
    if (!symbol || !(price > 0) || !(quantity > 0)) return;
    state.orders.unshift({id:id(), side:$("orderSide").value, symbol, price, quantity, date:stamp()});
    save(); $("orderForm").reset();
  });

  $("ordersList").addEventListener("click", (e) => {
    const executeId = e.target.dataset.executeOrder;
    const deleteId = e.target.dataset.deleteOrder;
    if (executeId) {
      const order = state.orders.find(o => o.id === executeId);
      if (!order) return;
      try {
        executeTrade({side:order.side, symbol:order.symbol, price:order.price, quantity:order.quantity, feePct:0.1, date:stamp(), note:"تنفيذ أمر معلق"});
        state.orders = state.orders.filter(o => o.id !== executeId);
        save(); notify("تم تسجيل الأمر كعملية منفذة بعمولة افتراضية 0.1%. راجع العمولة إذا كانت مختلفة.");
      } catch (err) { notify(err.message, "error"); }
    } else if (deleteId) {
      state.orders = state.orders.filter(o => o.id !== deleteId);
      save();
    }
  });

  $("cashForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const amount = num($("cashAmount").value);
    const type = $("cashType").value;
    if (!(amount > 0)) return;
    if (type === "withdraw" && state.cash + 1e-8 < amount) {
      notify("الرصيد النقدي لا يكفي لهذا السحب.", "error"); return;
    }
    state.cash += type === "deposit" ? amount : -amount;
    state.cashMoves.unshift({id:id(), type, amount, note:$("cashNote").value, date:stamp()});
    save(); $("cashForm").reset(); notify(type === "deposit" ? "تم تسجيل الإيداع." : "تم تسجيل السحب.");
  });

  $("backupBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({format:"trading-tracker-backup-v1", exportedAt:stamp(), state}, null, 2)], {type:"application/json"});
    downloadBlob(blob, "trading-tracker-backup.json");
  });
  $("restoreInput").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const restored = data.state || data;
      if (!restored || !Array.isArray(restored.trades) || !restored.assets || !Array.isArray(restored.orders)) throw new Error("صيغة النسخة الاحتياطية غير صحيحة.");
      if (!confirm("استعادة النسخة ستستبدل البيانات الحالية. هل تريد المتابعة؟")) return;
      state = {cash:num(restored.cash), assets:restored.assets, trades:restored.trades, orders:restored.orders, cashMoves:Array.isArray(restored.cashMoves) ? restored.cashMoves : []};
      save(); notify("تمت استعادة النسخة الاحتياطية.");
    } catch (err) { notify(err.message || "تعذرت قراءة الملف.", "error"); }
    finally { e.target.value = ""; }
  });
  $("backupBtn").addEventListener("contextmenu", (e) => { e.preventDefault(); $("restoreInput").click(); });
  $("backupBtn").title = "اضغط مطولاً أو بزر الفأرة الأيمن لاستعادة نسخة JSON";

  $("exportCsvBtn").addEventListener("click", () => {
    const rows = [["Date","Side","Symbol","Price","Quantity","Fee USDT","Gross USDT","Net/Cost USDT","Realized PnL USDT","Note"]];
    state.trades.slice().reverse().forEach(t => rows.push([t.date,t.side,t.symbol,t.price,t.quantity,t.fee,t.gross,t.side === "buy" ? t.gross+t.fee : t.gross-t.fee,t.side === "sell" ? t.realized : "",t.note || ""]));
    const csv = "\uFEFF" + rows.map(row => row.map(v => '"' + String(v ?? "").replace(/"/g,'""') + '"').join(",")).join("\r\n");
    downloadBlob(new Blob([csv], {type:"text/csv;charset=utf-8"}), "trading-tracker-trades.csv");
  });
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $("resetBtn").addEventListener("click", () => {
    if (!confirm("سيتم حذف جميع الصفقات والأرصدة والأوامر من هذا الجهاز. خذ نسخة احتياطية أولاً. هل أنت متأكد؟")) return;
    state = blankState(); save(); notify("تم مسح بيانات التطبيق.");
  });
  $("addTradeShortcut").addEventListener("click", () => {
    $("tradeSymbol").focus();
    $("tradeForm").scrollIntoView({behavior:"smooth", block:"center"});
  });

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(err => console.warn("Service worker:", err)));
  }
  render();
})();