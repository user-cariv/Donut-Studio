(() => {
  "use strict";

  // Merchant UPI ID stays strictly inside the generated QR/payment URI — never shown as UI text
  const MERCHANT_UPI = "8928426270@fam";
  const MERCHANT_NAME = "Donut Watch";
  const SAVED_UPI_PREFIX = "donut_saved_upi_v1_";
  const PENDING_PAY_PREFIX = "donut_pending_pay_v1_";
  const STUDIO_PLAN_NAME = "All Inclusive · Monthly";
  const STUDIO_PLAN_DETAILS = "Anime, Cinema, Cartoons & Sports · 4 devices";
  const STUDIO_PLAN_AMOUNT = 30;
  const STUDIO_METHOD_LABEL = "Paid By Donut Studio";
  // Baseline billing cycle start: 26 Dec 2026 (month is 0-indexed: 11 = December)
  const BILLING_START_UTC = { y: 2026, m: 11, d: 26 };

  function fmtMoney(inr) {
    return window.DonutCurrency?.format ? window.DonutCurrency.format(inr) : `₹${inr}`;
  }
  function fmtMoneyParts(inr) {
    return window.DonutCurrency?.formatParts
      ? window.DonutCurrency.formatParts(inr)
      : { symbol: "₹", amount: String(inr), formatted: `₹${inr}` };
  }
  function curLabel() {
    return window.DonutCurrency?.label ? window.DonutCurrency.label() : "INR (₹)";
  }
  function isInrMode() {
    return !window.DonutCurrency?.get || window.DonutCurrency.get().isINR;
  }

  function addMonthsClamped(y, m, d, offset) {
    const total = y * 12 + m + offset;
    const ty = Math.floor(total / 12);
    const tm = ((total % 12) + 12) % 12;
    const maxDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
    return new Date(Date.UTC(ty, tm, Math.min(d, maxDay)));
  }

  function fmtInvoiceDate(dt) {
    try {
      return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    } catch {
      return dt.toISOString().slice(0, 10);
    }
  }

  function getBillingStartParts(user) {
    const baseMs = Date.UTC(BILLING_START_UTC.y, BILLING_START_UTC.m, BILLING_START_UTC.d);
    const raw = user?.createdAt || user?.created_at || "";
    const createdMs = raw ? Date.parse(raw) : 0;
    if (createdMs && createdMs > baseMs) {
      const cd = new Date(createdMs);
      return { y: cd.getUTCFullYear(), m: cd.getUTCMonth(), d: cd.getUTCDate() };
    }
    return BILLING_START_UTC;
  }

  function generateMonthlyInvoices(user) {
    if (!user) return [];
    const { y, m, d } = getBillingStartParts(user);
    const now = new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const invoices = [];
    for (let i = 0; i < 1200; i++) {
      const start = addMonthsClamped(y, m, d, i);
      if (start.getTime() > todayUtcMs) break;
      const nextStart = addMonthsClamped(y, m, d, i + 1);
      const end = new Date(nextStart.getTime() - 86400000);
      const ym = `${start.getUTCFullYear()}${String(start.getUTCMonth() + 1).padStart(2, "0")}`;
      invoices.push({
        invoiceId: `DW-${ym}-${String(i + 1).padStart(3, "0")}`,
        start,
        end,
        issued: fmtInvoiceDate(start),
        duration: `${fmtInvoiceDate(start)} – ${fmtInvoiceDate(end)} (1 Month)`,
        plan: STUDIO_PLAN_NAME,
        details: STUDIO_PLAN_DETAILS,
        amount: STUDIO_PLAN_AMOUNT,
        method: STUDIO_METHOD_LABEL
      });
    }
    return invoices.reverse();
  }

  const DESTINATIONS = {
    "": "Donut Studio",
    "index.html": "Donut Studio",
    "watch/": "Donut Watch",
    "watch.html": "Donut Watch",
    "games/": "Donut Games",
    "games.html": "Donut Games",
    "subscription/": "Pricing",
    "subscription.html": "Pricing",
    "account-settings/": "Account Settings",
    "account-settings.html": "Account Settings",
    "attendance/": "Donut Attendance",
    "attendance.html": "Donut Attendance",
    "convert/": "Donut Converts",
    "convert.html": "Donut Converts",
    "island/": "Donut Island",
    "island.html": "Donut Island",
    "boost/": "Donut Boosts",
    "boost.html": "Donut Boosts",
    "ad-blocker/": "Donut AdBlocker",
    "ad-blocker.html": "Donut AdBlocker",
    "launcher/": "Donut Launcher",
    "launcher.html": "Donut Launcher"
  };

  function setupBackLink() {
    const back = document.getElementById("bill-back");
    const label = document.getElementById("bill-back-label");
    if (!back || !label) return;
    const base = new URL("./", document.baseURI);
    const fromParam = new URLSearchParams(location.search).get("from");
    const candidates = [fromParam, document.referrer].filter(Boolean);
    for (const candidate of candidates) {
      try {
        const u = new URL(candidate, base);
        if (u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) continue;
        let route = u.pathname.slice(base.pathname.length);
        if (route.endsWith("/index.html")) route = route.slice(0, -10);
        else if (route === "index.html") route = "";
        if (route && !route.endsWith("/") && !route.endsWith(".html")) route += "/";
        if (Object.prototype.hasOwnProperty.call(DESTINATIONS, route) && route !== "billing/" && route !== "billing.html") {
          back.href = u.href;
          label.textContent = "Back to " + DESTINATIONS[route];
          return;
        }
      } catch {}
    }
  }

  function upiStorageKey() {
    const uid = window.DonutAccount?.getUserId?.() || "guest";
    return SAVED_UPI_PREFIX + uid;
  }

  let currentAmount = 120;
  let currentNote = "All Inclusive · Yearly";

  const qrBox = document.getElementById("bill-qr-box");
  const qrCaption = document.getElementById("bill-qr-caption");
  const upiLink = document.getElementById("bill-upi-link");
  const selectedPlanEl = document.getElementById("bill-selected-plan");

  function updateSelectedPlanBadge() {
    if (!selectedPlanEl) return;
    selectedPlanEl.textContent = `${currentNote} · ${fmtMoney(currentAmount)}`;
  }

  function buildUpiUri(amount, note) {
    const params = new URLSearchParams({
      pa: MERCHANT_UPI,
      pn: MERCHANT_NAME,
      am: String(amount),
      cu: "INR",
      tn: note || MERCHANT_NAME
    });
    return "upi://pay?" + params.toString();
  }

  function renderQr() {
    const amt = Math.max(1, Math.min(100000, Math.round(Number(currentAmount) || 0)));
    const uri = buildUpiUri(amt, currentNote);
    if (upiLink) upiLink.href = uri;
    if (qrCaption) qrCaption.textContent = `${currentNote} · ₹${amt}`;
    if (!qrBox) return;
    if (typeof window.qrcode === "function") {
      try {
        const qr = window.qrcode(0, "M");
        qr.addData(uri);
        qr.make();
        qrBox.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
      } catch {}
    }
  }

  function pendingStorageKey() {
    const uid = window.DonutAccount?.getUserId?.() || "guest";
    return PENDING_PAY_PREFIX + uid;
  }

  const safeHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function getHistoryItems() {
    let items = [];
    try { items = JSON.parse(localStorage.getItem(pendingStorageKey()) || "[]"); } catch {}
    return Array.isArray(items) ? items : [];
  }

  function methodIcon(method) {
    const m = String(method || "UPI").toLowerCase();
    if (m.includes("bank")) return "⌂";
    if (m.includes("card")) return "▣";
    if (m.includes("wallet")) return "◈";
    return "₹";
  }

  function renderHistory() {
    const host = document.getElementById("bill-history-list");
    if (!host) return;
    const user = window.DonutAccount?.getUser?.();
    const items = getHistoryItems();
    const rows = [];

    if (user) {
      const uName = user.name || user.username || "Donut Member";
      const uEmail = user.email || "—";
      const invoices = generateMonthlyInvoices(user);
      for (const inv of invoices) {
        rows.push(`<article class="bill-invoice-card bill-invoice-row">`
          + `<div class="bill-invoice-meta"><span class="bill-invoice-id">${safeHtml(inv.invoiceId)}</span><strong>${safeHtml(inv.issued)}</strong></div>`
          + `<div class="bill-invoice-right"><button type="button" class="bill-btn bill-btn-ghost bill-view-invoice" data-invoice-id="${safeHtml(inv.invoiceId)}">View bill</button></div>`
          + `</article>`);
      }
      host.innerHTML = rows.join("");
      host.querySelectorAll(".bill-view-invoice").forEach(button => button.addEventListener("click", () => {
        const invoice = invoices.find(item => item.invoiceId === button.dataset.invoiceId);
        if (invoice) openInvoice(invoice, { name: uName, email: uEmail });
      }));
      for (const it of items) {
        const mText = it.upi ? `${it.method || "UPI"} (${it.upi})` : (it.method || "UPI");
        const meta = [`Method: ${mText}`];
        if (it.name) meta.push(`Name: ${it.name}`);
        if (it.phone) meta.push(`Phone: ${it.phone}`);
        if (it.utr) meta.push(`UTR: ${it.utr}`);
        if (it.at) meta.push(it.at);
        host.insertAdjacentHTML("beforeend", `<div class="bill-history-row"><div><strong>${safeHtml(it.note)} · ₹${safeHtml(it.amount)}</strong><small>${safeHtml(meta.join(" · "))}</small></div><span class="bill-tag is-soon-accent">Pending Verification</span></div>`);
      }
      return;
    }

    for (const it of items) {
      const mText = it.upi ? `${it.method || "UPI"} (${it.upi})` : (it.method || "UPI");
      const meta = [`Method: ${mText}`];
      if (it.name) meta.push(`Name: ${it.name}`);
      if (it.phone) meta.push(`Phone: ${it.phone}`);
      if (it.utr) meta.push(`UTR: ${it.utr}`);
      if (it.at) meta.push(it.at);
      rows.push(`<div class="bill-history-row"><div><strong>${safeHtml(it.note)} · ₹${safeHtml(it.amount)}</strong><small>${safeHtml(meta.join(" · "))}</small></div><span class="bill-tag is-soon-accent">Pending Verification</span></div>`);
    }

    if (!rows.length) {
      host.innerHTML = `<div class="bill-empty"><strong>Sign in to view billing history</strong><p>Every Donut Studio account includes the ${safeHtml(fmtMoney(STUDIO_PLAN_AMOUNT))}/month All Inclusive plan, Paid By Donut Studio.</p></div>`;
      return;
    }
    host.innerHTML = rows.join("");
  }

  function openInvoice(inv, user) {
    const dialog = document.getElementById("bill-invoice-dialog");
    const content = document.getElementById("bill-invoice-document");
    if (!dialog || !content) return;
    const cInfo = window.DonutCurrency?.get?.();
    const invAmt = fmtMoney(inv.amount);
    const invBaseNote = (!isInrMode() && cInfo?.live) ? ` (₹${inv.amount}.00 INR · ${cInfo.date})` : " INR";
    content.innerHTML = `<div class="bill-paper-brand">Donut Studio <span>INVOICE</span></div>`
      + `<div class="bill-paper-meta"><div><span>Invoice number</span><strong>${safeHtml(inv.invoiceId)}</strong></div><div><span>Issue date</span><strong>${safeHtml(inv.issued)}</strong></div></div>`
      + `<h2>Monthly subscription</h2><p class="bill-paper-muted">${safeHtml(inv.plan)}</p>`
      + `<div class="bill-paper-rule"></div><div class="bill-paper-grid"><div><span>Billed to</span><strong>${safeHtml(user.name)}</strong><small>${safeHtml(user.email)}</small></div><div><span>Billing period</span><strong>${safeHtml(inv.duration)}</strong></div></div>`
      + `<table class="bill-paper-table"><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody><tr><td>${safeHtml(inv.details)}<small>${safeHtml(inv.method)}</small></td><td>${safeHtml(invAmt)}</td></tr></tbody><tfoot><tr><th>Total paid</th><th>${safeHtml(invAmt + invBaseNote)}</th></tr></tfoot></table>`
      + `<p class="bill-paper-thanks">Thank you for being a Donut Studio member.</p>`;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  document.getElementById("bill-invoice-close")?.addEventListener("click", () => {
    const d = document.getElementById("bill-invoice-dialog");
    if (!d) return;
    if (typeof d.close === "function") d.close();
    else d.removeAttribute("open");
  });
  document.getElementById("bill-invoice-print")?.addEventListener("click", () => window.print());

  function renderActiveMethodSummary() {
    const host = document.getElementById("bill-active-method-view");
    if (!host) return;
    const items = getHistoryItems();
    const latest = items[0] || null;
    let savedUpi = "";
    try { savedUpi = localStorage.getItem(upiStorageKey()) || ""; } catch {}
    const user = window.DonutAccount?.getUser?.();
    const fallbackName = user?.name || user?.username || "";

    if (!user && !latest && !savedUpi) {
      host.innerHTML = `<div class="bill-empty"><strong>Sign in to view your plan</strong><p>All current and new Donut Studio accounts receive the ${safeHtml(fmtMoney(STUDIO_PLAN_AMOUNT))}/month All Inclusive plan — ${safeHtml(STUDIO_METHOD_LABEL)}.</p></div>`;
      return;
    }

    if (user && !latest) {
      const acct = user.email || fallbackName || "Donut Studio Member";
      const pText = fmtMoney(STUDIO_PLAN_AMOUNT);
      host.innerHTML = `<div class="bill-used-card"><div class="bill-used-head"><div><strong>${safeHtml(STUDIO_METHOD_LABEL)}</strong><span>${safeHtml(`${STUDIO_PLAN_NAME} · ${pText}/month`)}</span></div><span class="bill-tag is-active">Active</span></div><div class="bill-used-grid"><div class="bill-used-item"><span>Plan</span><strong>${safeHtml(`${pText}/month (All Inclusive)`)}</strong></div><div class="bill-used-item"><span>Payment Method</span><strong>${safeHtml(STUDIO_METHOD_LABEL)}</strong></div><div class="bill-used-item"><span>Account</span><strong>${safeHtml(acct)}</strong></div></div></div>`;
      return;
    }

    const methodName = latest?.method || "UPI";
    const isUpi = methodName.toLowerCase().includes("upi");
    const addr = latest?.upi || savedUpi || "Not provided";
    const payerName = latest?.name || fallbackName || "Not provided";
    const payerPhone = latest?.phone || "Not provided";
    const subText = latest
      ? `${latest.note} · ₹${latest.amount}${latest.utr ? ` · UTR ${latest.utr}` : ""}`
      : "Saved for future payments";
    const badgeText = latest ? "Pending Verification" : "Saved";
    const badgeClass = latest ? "is-soon-accent" : "is-active";

    host.innerHTML = `<div class="bill-used-card"><div class="bill-used-head"><span class="bill-method-ico" aria-hidden="true">${methodIcon(methodName)}</span><div><strong>${safeHtml(methodName)}</strong><span>${safeHtml(subText)}</span></div><span class="bill-tag ${badgeClass}">${badgeText}</span></div><div class="bill-used-grid"><div class="bill-used-item"><span>${isUpi ? "UPI Address" : "Account Details"}</span><strong>${safeHtml(addr)}</strong></div><div class="bill-used-item"><span>Name</span><strong>${safeHtml(payerName)}</strong></div><div class="bill-used-item"><span>Phone Number</span><strong>${safeHtml(payerPhone)}</strong></div></div><div class="bill-used-actions"><button type="button" class="bill-btn bill-btn-primary" id="bill-open-modes">Make a Payment →</button></div></div>`;
    document.getElementById("bill-open-modes")?.addEventListener("click", () => showStep("mode"));
  }

  function renderSavedUpi() {
    let saved = "";
    try { saved = localStorage.getItem(upiStorageKey()) || ""; } catch {}
    const sub = document.getElementById("bill-user-method-sub");
    const removeBtn = document.getElementById("bill-remove-upi");
    const upiInput = document.getElementById("bill-user-upi-input");
    const payerUpiInput = document.getElementById("bill-payer-upi");
    const payerNameInput = document.getElementById("bill-payer-name");
    const user = window.DonutAccount?.getUser?.();
    if (sub) sub.textContent = saved ? `Saved: ${saved}` : "Pay via QR code (instant launch)";
    if (removeBtn) removeBtn.hidden = !saved;
    if (upiInput && !upiInput.value && saved) upiInput.value = saved;
    if (payerUpiInput && !payerUpiInput.value && saved) payerUpiInput.value = saved;
    if (payerNameInput && !payerNameInput.value && (user?.name || user?.username)) payerNameInput.value = user.name || user.username;
    const methodUsedEl = document.getElementById("bill-method-used");
    if (methodUsedEl) {
      const latest = getHistoryItems()[0] || null;
      if (user) {
        methodUsedEl.textContent = STUDIO_METHOD_LABEL;
      } else if (latest) {
        const m = latest.method || "UPI";
        const addr = latest.upi || saved;
        methodUsedEl.textContent = addr ? `${m} · ${addr}` : m;
      } else if (saved) {
        methodUsedEl.textContent = `UPI · ${saved}`;
      } else {
        methodUsedEl.textContent = "Sign in to view";
      }
    }
    renderActiveMethodSummary();
    renderHistory();
  }

  function renderAccountDetails() {
    const user = window.DonutAccount?.getUser?.();
    const nameEl = document.getElementById("bill-user-name");
    const emailEl = document.getElementById("bill-user-email");
    const statusRow = document.querySelector("#bill-account-rows .bill-row:last-child strong");
    const earlyPill = document.querySelector(".bill-early-pill");
    const subtitle = document.querySelector(".bill-subtitle");
    const planTitle = document.getElementById("plan-title");
    const planPrice = document.querySelector(".bill-price");
    const planCopy = document.querySelector(".bill-card-featured .bill-copy");
    if (nameEl && emailEl) {
      if (user) {
        nameEl.textContent = user.name || user.username || "Donut Member";
        emailEl.textContent = user.email || "—";
      } else {
        nameEl.textContent = "Not signed in";
        emailEl.textContent = "Sign in to link billing";
      }
    }
    const currencyEl = document.getElementById("bill-currency-label");
    const cInfo = window.DonutCurrency?.get?.();
    if (currencyEl) {
      currencyEl.textContent = (!isInrMode() && cInfo?.countryName)
        ? `${curLabel()} · ${cInfo.countryName}`
        : curLabel();
    }
    const p30 = fmtMoney(STUDIO_PLAN_AMOUNT);
    const p30Parts = fmtMoneyParts(STUDIO_PLAN_AMOUNT);
    const fxNote = (!isInrMode() && cInfo?.live) ? ` (live rate for ${cInfo.date}, base ₹${STUDIO_PLAN_AMOUNT} INR)` : "";
    if (user) {
      if (earlyPill) { earlyPill.classList.remove("is-paid"); earlyPill.innerHTML = `<i></i> ${safeHtml(STUDIO_METHOD_LABEL)} · ${safeHtml(p30)}/month`; }
      if (subtitle) subtitle.textContent = `Your Donut Watch ${STUDIO_PLAN_NAME} plan (${p30}/month) is active and ${STUDIO_METHOD_LABEL}.${fxNote}`;
      if (planTitle) planTitle.textContent = STUDIO_PLAN_NAME;
      if (planPrice) planPrice.innerHTML = `<strong>${safeHtml(p30Parts.formatted)}</strong><small>/month</small>`;
      if (planCopy) planCopy.textContent = `Your ${p30}/month All Inclusive plan (Anime, Cinema, Cartoons & Sports) is active and ${STUDIO_METHOD_LABEL} across Desktop, Mobile, and Smart TV.`;
      if (statusRow) { statusRow.textContent = `Active · ${STUDIO_METHOD_LABEL}`; statusRow.className = "is-mint"; }
    } else {
      if (earlyPill) { earlyPill.classList.remove("is-paid"); earlyPill.innerHTML = `<i></i> ${safeHtml(p30)}/month · ${safeHtml(STUDIO_METHOD_LABEL)}`; }
      if (subtitle) subtitle.textContent = `All current and new Donut Studio accounts include the ${p30}/month All Inclusive plan — ${STUDIO_METHOD_LABEL}.${fxNote}`;
      if (planTitle) planTitle.textContent = STUDIO_PLAN_NAME;
      if (planPrice) planPrice.innerHTML = `<strong>${safeHtml(p30Parts.formatted)}</strong><small>/month</small>`;
      if (planCopy) planCopy.textContent = `Sign in or create a Donut Studio account to activate your ${p30}/month All Inclusive plan, ${STUDIO_METHOD_LABEL}.`;
      if (statusRow) { statusRow.textContent = "Included with Account"; statusRow.className = "is-mint"; }
    }
    renderSavedUpi();
  }

  function applyQuerySelection() {
    const qs = new URLSearchParams(location.search);
    const qAmt = Number(qs.get("amount") || 0);
    const qPlan = qs.get("plan") || "";
    const qCycle = qs.get("cycle") || "";
    const qOpt = qs.get("opt") || "";
    if (qAmt >= 1 && qAmt <= 100000) {
      currentAmount = Math.round(qAmt);
      const niceCycle = qCycle === "yearly" ? "Yearly" : (qCycle === "monthly" ? "Monthly" : "");
      const nicePlan = qOpt || (qPlan === "all-inclusive" ? "All Inclusive" : qPlan === "combo" ? "Combo Plan" : qPlan === "single" ? "Single Plan" : "Donut Watch");
      currentNote = niceCycle ? `${nicePlan} · ${niceCycle}` : nicePlan;
    }
    updateSelectedPlanBadge();
  }

  // Mobile-only: save user's UPI ID and launch pre-filled UPI payment link
  const upiForm = document.getElementById("bill-user-upi-form");
  const upiInput = document.getElementById("bill-user-upi-input");
  const removeBtn = document.getElementById("bill-remove-upi");
  const msgEl = document.getElementById("bill-upi-msg");
  const UPI_RX = /^[\w.-]{2,}@[a-zA-Z0-9.-]{2,}$/;

  upiForm?.addEventListener("submit", e => {
    e.preventDefault();
    const val = (upiInput?.value || "").trim();
    if (!UPI_RX.test(val)) {
      if (msgEl) {
        msgEl.classList.add("is-err");
        msgEl.textContent = "Please enter a valid UPI ID (e.g. yourname@okaxis or 9876543210@ybl).";
      }
      return;
    }
    try { localStorage.setItem(upiStorageKey(), val); } catch {}
    renderSavedUpi();
    const uri = buildUpiUri(currentAmount, currentNote);
    if (msgEl) {
      msgEl.classList.remove("is-err");
      msgEl.textContent = `Saved ${val}. Opening payment link for ₹${currentAmount}…`;
    }
    setTimeout(() => { if (/^upi:\/\/pay\?/i.test(uri)) window.location.href = uri; }, 250);
  });

  removeBtn?.addEventListener("click", () => {
    try { localStorage.removeItem(upiStorageKey()); } catch {}
    if (upiInput) upiInput.value = "";
    if (msgEl) {
      msgEl.classList.remove("is-err");
      msgEl.textContent = "Saved UPI ID removed.";
    }
    renderSavedUpi();
  });

  const plansLink = document.getElementById("bill-plans-link");
  if (plansLink) {
    const dest = new URL("subscription/", document.baseURI);
    dest.searchParams.set("from", location.pathname);
    plansLink.href = dest.href;
  }

  /* ================= 3-STEP SUMMARY -> MODE -> UPI QR FLOW ================= */
  const summaryStep = document.getElementById("bill-summary-step");
  const modeWrap = document.getElementById("bill-mode-wrap");
  const upiStep = document.getElementById("bill-upi-step");
  const modeBadge = document.getElementById("bill-mode-badge");
  const selectUpiBtn = document.getElementById("bill-select-upi");
  const backModesBtn = document.getElementById("bill-back-to-modes");
  const backSummaryBtn = document.getElementById("bill-back-to-summary");
  const stepKicker = document.getElementById("bill-step-kicker");
  const stepTitle = document.getElementById("pay-mode-title");

  function showStep(step) {
    const isSummary = step === "summary";
    const isMode = step === "mode";
    const isUpi = step === "upi";
    if (summaryStep) summaryStep.hidden = !isSummary;
    if (selectedPlanEl) selectedPlanEl.hidden = isSummary;
    if (modeWrap) modeWrap.hidden = !isMode;
    if (upiStep) upiStep.hidden = !isUpi;
    if (modeBadge) modeBadge.hidden = isSummary;
    if (stepKicker) {
      stepKicker.textContent = isSummary ? "Payment Method" : isMode ? "Step 1 · Payment Mode" : "Step 2 · Pay via UPI";
    }
    if (stepTitle) {
      if (isSummary) {
        let saved = "";
        try { saved = localStorage.getItem(upiStorageKey()) || ""; } catch {}
        const user = window.DonutAccount?.getUser?.();
        stepTitle.textContent = (user || getHistoryItems().length || saved) ? "Payment Method Used" : "Payment Method";
      } else {
        stepTitle.textContent = isUpi ? "Scan QR Code to Pay" : "Choose a payment mode";
      }
    }
    if (isSummary) renderActiveMethodSummary();
    if (isUpi) renderQr();
  }

  selectUpiBtn?.addEventListener("click", () => showStep("upi"));
  backModesBtn?.addEventListener("click", () => showStep("mode"));
  backSummaryBtn?.addEventListener("click", () => showStep("summary"));

  // Honest UTR submission -> logs Pending Verification & saves payment method details
  const utrForm = document.getElementById("bill-utr-form");
  const utrInput = document.getElementById("bill-utr-input");
  const payerNameInput = document.getElementById("bill-payer-name");
  const payerPhoneInput = document.getElementById("bill-payer-phone");
  const payerUpiInput = document.getElementById("bill-payer-upi");
  const utrMsg = document.getElementById("bill-utr-msg");
  utrForm?.addEventListener("submit", e => {
    e.preventDefault();
    const utr = (utrInput?.value || "").replace(/\s+/g, "");
    if (!/^\d{12}$/.test(utr)) {
      if (utrMsg) {
        utrMsg.classList.add("is-err");
        utrMsg.textContent = "Please enter a valid 12-digit UPI UTR / Reference number.";
      }
      return;
    }
    let savedUpi = "";
    try { savedUpi = localStorage.getItem(upiStorageKey()) || ""; } catch {}
    const upi = (payerUpiInput?.value || savedUpi || "").trim();
    if (upi && UPI_RX.test(upi)) {
      try { localStorage.setItem(upiStorageKey(), upi); } catch {}
    }
    const name = (payerNameInput?.value || window.DonutAccount?.getUser?.()?.name || "").trim();
    const phone = (payerPhoneInput?.value || "").trim();
    const items = getHistoryItems();
    items.unshift({
      note: currentNote,
      amount: currentAmount,
      method: "UPI",
      upi: upi || "",
      name,
      phone,
      utr,
      at: new Date().toLocaleString("en-IN")
    });
    try { localStorage.setItem(pendingStorageKey(), JSON.stringify(items.slice(0, 20))); } catch {}
    if (utrInput) utrInput.value = "";
    if (utrMsg) {
      utrMsg.classList.remove("is-err");
      utrMsg.textContent = `Submitted UTR ${utr} — marked as Pending Verification.`;
    }
    renderSavedUpi();
    showStep("summary");
  });

  setupBackLink();
  applyQuerySelection();
  renderAccountDetails();
  const startQs = new URLSearchParams(location.search);
  const startPaying = startQs.has("plan") || startQs.has("amount");
  showStep(startPaying ? "mode" : "summary");

  if (/Web0S|webOS|NetCast|Tizen|SMART-TV|SmartTV|Android.*TV|BRAVIA|AFT[A-Z0-9]|MIBOX|SHIELD|GoogleTV|Hisense|VIDAA|Viera|Opera TV|HbbTV|AppleTV|Xbox|PlayStation/i.test(navigator.userAgent || "") || /[?&]app=tv(?:&|$)/i.test(location.search)) {
    document.documentElement.classList.add("tv-mode");
    document.body.classList.add("tv-mode");
    window.addEventListener("wheel", ev => {
      const raw = ev.deltaY || 0;
      if (!raw) return;
      const px = ev.deltaMode === 1 ? raw * 36 : ev.deltaMode === 2 ? raw * window.innerHeight * 0.8 : raw;
      const dy = Math.abs(px) < 48 ? Math.sign(px) * 140 : px * 1.4;
      window.scrollBy(0, dy);
    }, { passive: true, capture: true });
  }
  document.addEventListener("keydown", ev => {
    const kc = ev.keyCode || 0;
    if (kc === 461 || kc === 10009) {
      ev.preventDefault();
      const back = document.getElementById("bill-back");
      if (back?.href) window.location.assign(back.href);
    }
  });
  window.addEventListener("donut-account-change", renderAccountDetails);
  window.addEventListener("donut-currency-change", () => { updateSelectedPlanBadge(); renderAccountDetails(); });
  window.addEventListener("load", renderQr);
  setTimeout(renderAccountDetails, 400);
  setTimeout(renderAccountDetails, 1200);
})();
