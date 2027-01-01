// حاسبة سعر الوحدة المباشرة (أ مقابل ب) — تعمل بالكامل داخل المتصفح، دون خادم أو واجهة برمجية
(function () {
  "use strict";

  var root = document.getElementById("calc");
  if (!root) return;

  // تعريف الوحدات: factor يحوّل إلى الوحدة الأساسية الداخلية (مل · جم · م · قطعة)
  var UNITS = {
    count: { family: "count", suffix: "قطعة", factor: 1, placeholder: "100", minShow: 0.01,
      basis: [{ mult: 1, label: "لكل قطعة" }, { mult: 100, label: "لكل 100 قطعة" }] },
    g: { family: "mass", suffix: "جم", factor: 1, placeholder: "500", minShow: 0.01,
      basis: [{ mult: 100, label: "لكل 100 جم" }, { mult: 1000, label: "لكل 1 كجم" }] },
    kg: { family: "mass", suffix: "كجم", factor: 1000, placeholder: "1", minShow: 0.01,
      basis: [{ mult: 100, label: "لكل 100 جم" }, { mult: 1000, label: "لكل 1 كجم" }] },
    ml: { family: "volume", suffix: "مل", factor: 1, placeholder: "100", minShow: 0.01,
      basis: [{ mult: 100, label: "لكل 100 مل" }, { mult: 1000, label: "لكل 1 لتر" }] },
    L: { family: "volume", suffix: "لتر", factor: 1000, placeholder: "1.5", minShow: 0.01,
      basis: [{ mult: 100, label: "لكل 100 مل" }, { mult: 1000, label: "لكل 1 لتر" }] },
    m: { family: "length", suffix: "م", factor: 1, placeholder: "50", minShow: 0.01,
      basis: [{ mult: 1, label: "لكل 1 م" }, { mult: 10, label: "لكل 10 م" }, { mult: 100, label: "لكل 100 م" }] }
  };

  var DEFAULT_A = "iHerb";
  var DEFAULT_B = "AliExpress";

  var state = { unit: "count" };

  function $(id) { return document.getElementById(id); }
  function el(side, field) { return $("calc-" + side + "-" + field); }

  // عزل اتجاهي (LRI…PDI) حتى تظهر العلامة $ والأرقام اللاتينية صحيحة داخل النص العربي
  function ltr(s) { return "\u2066" + s + "\u2069"; }

  // قراءة رقم بأمان من إدخال مثل "1,234.5" أو "$12.03" مع دعم الأرقام العربية-الهندية
  function parseNum(v) {
    var s = String(v == null ? "" : v)
      .replace(/[\u0660-\u0669]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x0660 + 48); })
      .replace(/[\u06F0-\u06F9]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x06F0 + 48); })
      .replace(/[\u066B\u060C\u066C]/g, function (c) { return c === "\u066B" ? "." : ","; })
      .replace(/[\s,\u00a0$]/g, "");
    if (s === "") return null;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function fmtNum(n, maxDigits) {
    if (!isFinite(n)) return "-";
    var d = maxDigits == null ? 2 : maxDigits;
    return Number(n).toLocaleString("en-US", { maximumFractionDigits: d });
  }

  function fmtUsd(n) {
    if (!isFinite(n)) return "-";
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // عرض سعر الوحدة: منزلتان عند 1$ فأكثر، وثلاث منازل دون 1$ ($0.032/قطعة، $1.45/100 جم)
  function fmtUnitValue(v) {
    if (!isFinite(v)) return "-";
    var d = v >= 1 ? 2 : 3;
    return Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  // الكمية نفسها التي تُقارن بها الأسعار
  function formatQtyBase(base, family) {
    if (family === "volume") {
      return base >= 1000 ? fmtNum(base / 1000, 2) + " لتر" : fmtNum(base, 2) + " مل";
    }
    if (family === "mass") {
      return base >= 1000 ? fmtNum(base / 1000, 2) + " كجم" : fmtNum(base, 2) + " جم";
    }
    if (family === "length") {
      return base >= 1000 ? fmtNum(base / 1000, 2) + " كم" : fmtNum(base, 2) + " م";
    }
    return fmtNum(base, 2) + " قطعة";
  }

  // إبقاء سعر الوحدة مقروءاً؛ وعند صغر القيمة ننتقل إلى أساس أكبر
  function pickBasis(def, perBase) {
    var b = def.basis;
    var i = 0;
    while (i < b.length - 1 && perBase * b[i].mult < def.minShow) i += 1;
    return b[i];
  }

  function readSide(side, def) {
    var price = parseNum(el(side, "price").value);
    var qty = parseNum(el(side, "qty").value);
    var countRaw = parseNum(el(side, "count").value);
    var shipRaw = parseNum(el(side, "ship").value);

    var res = { ok: false, state: "ok", msg: "", price: price, qty: qty, count: 1, ship: 0 };

    if (price === null && qty === null) {
      res.state = "empty";
      res.msg = "أدخل السعر والكمية.";
      return res;
    }
    if (price === null || qty === null) {
      res.state = "partial";
      res.msg = "أدخل " + (price === null ? "السعر" : "الكمية") + ".";
      return res;
    }
    if (isNaN(price) || isNaN(qty)) {
      res.state = "invalid";
      res.msg = "استخدم أرقاماً فقط للسعر والكمية.";
      return res;
    }
    if (price <= 0 || qty <= 0) {
      res.state = "invalid";
      res.msg = "يجب أن يكون السعر والكمية أكبر من 0.";
      return res;
    }

    var count = countRaw === null ? 1 : countRaw;
    if (isNaN(count)) {
      res.state = "invalid";
      res.msg = "استخدم أرقاماً فقط للعبوات.";
      return res;
    }
    if (count <= 0) {
      res.state = "invalid";
      res.msg = "يجب أن يكون عدد العبوات أكبر من 0.";
      return res;
    }

    var ship = shipRaw === null ? 0 : shipRaw;
    if (isNaN(ship)) {
      res.state = "invalid";
      res.msg = "استخدم أرقاماً فقط للشحن.";
      return res;
    }
    if (ship < 0) {
      res.state = "invalid";
      res.msg = "يجب أن يكون الشحن 0 أو أكثر.";
      return res;
    }

    res.count = count;
    res.ship = ship;
    res.totalQty = qty * count;                 // الإجمالي بوحدة الإدخال
    res.totalBase = res.totalQty * def.factor;  // الإجمالي بالوحدة الأساسية الداخلية
    res.eff = price + ship;                     // السعر الفعلي شاملاً الشحن
    res.perBase = res.eff / res.totalBase;      // السعر لكل وحدة أساسية
    res.ok = true;
    return res;
  }

  function setLine(side, r, def) {
    var line = $("calc-line-" + side);
    var unitEl = $("calc-" + side + "-unit");
    var totalEl = $("calc-" + side + "-total");
    line.classList.remove("win");
    if (!r.ok) {
      unitEl.textContent = "—";
      totalEl.textContent = "";
      return;
    }
    var basis = pickBasis(def, r.perBase);
    unitEl.textContent = ltr("$" + fmtUnitValue(r.perBase * basis.mult)) + " " + basis.label;
    var totalText = "الإجمالي " + ltr(fmtUsd(r.eff));
    if (r.ship > 0) {
      totalText += " (" + "المنتج " + ltr(fmtUsd(r.price)) + " + الشحن " + ltr(fmtUsd(r.ship)) + ")";
    }
    totalText += " · " + fmtNum(r.totalQty, 2) + " " + def.suffix;
    totalEl.textContent = totalText;
  }

  function update() {
    var def = UNITS[state.unit];
    var a = readSide("a", def);
    var b = readSide("b", def);
    var nameA = String(el("a", "name").value || "").trim() || "المنتج أ";
    var nameB = String(el("b", "name").value || "").trim() || "المنتج ب";

    $("calc-a-label").textContent = nameA;
    $("calc-b-label").textContent = nameB;
    setLine("a", a, def);
    setLine("b", b, def);

    var result = $("calc-result");
    var badge = $("calc-badge");
    var saveEl = $("calc-save");
    var msgEl = $("calc-msg");
    var lineA = $("calc-line-a");
    var lineB = $("calc-line-b");

    if (a.ok && b.ok) {
      // مقارنة تكلفة الكمية نفسها (أكبر كمية بين الاثنين)
      var q = Math.max(a.totalBase, b.totalBase);
      var costA = a.perBase * q;
      var costB = b.perBase * q;
      var diff = costA - costB;

      if (Math.abs(diff) < 0.005) {
        result.setAttribute("data-state", "tie");
        badge.textContent = "نفس السعر";
        saveEl.textContent = "لنفس " + formatQtyBase(q, def.family) + ": لا فرق";
        msgEl.textContent = "سعر الوحدة متساوٍ للمنتجين.";
      } else {
        var aWins = diff < 0;
        var winName = aWins ? nameA : nameB;
        var save = Math.abs(diff);
        var pct = (save / Math.max(costA, costB)) * 100;
        result.setAttribute("data-state", aWins ? "a" : "b");
        badge.textContent = ltr(winName) + " أرخص";
        saveEl.textContent = "لنفس " + formatQtyBase(q, def.family) + ": توفير " + ltr(fmtUsd(save)) + " " + ltr("(" + pct.toFixed(1) + "%)");
        (aWins ? lineA : lineB).classList.add("win");
        msgEl.textContent = ltr(winName) + " أرخص بمقدار " + ltr(fmtUsd(save)) + " لنفس الكمية.";
      }
      return;
    }

    var aEmpty = !a.ok && a.state === "empty";
    var bEmpty = !b.ok && b.state === "empty";
    result.setAttribute("data-state", "idle");
    saveEl.textContent = "";
    if (aEmpty && bEmpty) {
      badge.textContent = "مقارنة سعر الوحدة";
      msgEl.textContent = "أدخل السعر والكمية لتظهر المقارنة فوراً دون زر. (أرقام أكبر من 0)";
      return;
    }
    badge.textContent = "بانتظار الإدخال";
    var msgs = [];
    if (!a.ok) msgs.push("أ · " + nameA + ": " + a.msg);
    if (!b.ok) msgs.push("ب · " + nameB + ": " + b.msg);
    msgEl.textContent = msgs.join(" · ");
  }

  function setUnit(unit) {
    if (!UNITS[unit]) return;
    state.unit = unit;
    Array.prototype.forEach.call(root.querySelectorAll(".calc-unit"), function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-unit") === unit ? "true" : "false");
    });
    el("a", "qty").setAttribute("placeholder", UNITS[unit].placeholder);
    el("b", "qty").setAttribute("placeholder", UNITS[unit].placeholder);
    update();
  }

  // ربط الأحداث
  Array.prototype.forEach.call(root.querySelectorAll(".calc-unit"), function (btn) {
    btn.addEventListener("click", function () {
      setUnit(btn.getAttribute("data-unit"));
    });
  });

  ["a", "b"].forEach(function (side) {
    ["name", "price", "qty", "count", "ship"].forEach(function (field) {
      var input = el(side, field);
      if (!input) return;
      input.addEventListener("input", update);
    });
  });

  var toggle = $("calc-toggle");
  var body = $("calc-body");
  if (toggle && body) {
    toggle.addEventListener("click", function () {
      var hidden = body.hasAttribute("hidden");
      if (hidden) {
        body.removeAttribute("hidden");
        toggle.setAttribute("aria-expanded", "true");
        toggle.textContent = "إخفاء ▴";
      } else {
        body.setAttribute("hidden", "");
        toggle.setAttribute("aria-expanded", "false");
        toggle.textContent = "إظهار ▾";
      }
    });
  }

  var exampleBtn = $("calc-example");
  if (exampleBtn) {
    exampleBtn.addEventListener("click", function () {
      // فيتامين C 1000 ملغ: iHerb 100 قرص بـ 12.03$ / AliExpress 120 كبسولة بـ 6.51$
      setUnit("count");
      el("a", "name").value = "iHerb";
      el("a", "price").value = "12.03";
      el("a", "qty").value = "100";
      el("a", "count").value = "1";
      el("a", "ship").value = "0";
      el("b", "name").value = "AliExpress";
      el("b", "price").value = "6.51";
      el("b", "qty").value = "120";
      el("b", "count").value = "1";
      el("b", "ship").value = "0";
      update();
    });
  }

  var resetBtn = $("calc-reset");
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      setUnit("count");
      ["a", "b"].forEach(function (side) {
        el(side, "name").value = side === "a" ? DEFAULT_A : DEFAULT_B;
        ["price", "qty", "count", "ship"].forEach(function (field) {
          el(side, field).value = "";
        });
      });
      update();
    });
  }

  update();
})();
