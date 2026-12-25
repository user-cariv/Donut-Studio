(() => {
  "use strict";

  // Merchant UPI ID stays strictly inside the generated QR/payment URI — never shown as UI text
  const MERCHANT_UPI = "8928426270@fam";
  const MERCHANT_NAME = "Donut Watch";
  const SAVED_UPI_PREFIX = "donut_saved_upi_v1_";
  const PENDING_PAY_PREFIX = "donut_pending_pay_v1_";
  const PAID_EMAILS = new Set(["arivchoudhary16112007@gmail.com"]);
  const isPaidAccount = (user) => Boolean(user?.email && PAID_EMAILS.has(String(user.email).trim().toLowerCase()));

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
        if (Object.hasOwn(DESTINATIONS, route) && route !== "billing/" && route !== "billing.html") {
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
  const chipsWrap = document.getElementById("bill-amount-chips");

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

  function renderHistory() {
    const host = document.getElementById("bill-history-list");
    if (!host) return;
    let items = [];
    try { items = JSON.parse(localStorage.getItem(pendingStorageKey()) || "[]"); } catch {}
    if (!Array.isArray(items) || !items.length) return;
    host.innerHTML = items.map(it => {
      const safe = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      return `<div class="bill-history-row"><div><strong>${safe(it.note)} · ₹${safe(it.amount)}</strong><small>Method: ${safe(it.method || "UPI")} · UTR: ${safe(it.utr)} · ${safe(it.at)}</small></div><span class="bill-tag is-soon-accent">Pending Verification</span></div>`;
    }).join("");
  }

  function renderSavedUpi() {
    let saved = "";
    try { saved = localStorage.getItem(upiStorageKey()) || ""; } catch {}
    const sub = document.getElementById("bill-user-method-sub");
    const removeBtn = document.getElementById("bill-remove-upi");
    const upiInput = document.getElementById("bill-user-upi-input");
    if (sub) sub.textContent = saved ? `Saved: ${saved}` : "Pay via QR code (instant launch)";
    if (removeBtn) removeBtn.hidden = !saved;
    if (upiInput && !upiInput.value && saved) upiInput.value = saved;
    const methodUsedEl = document.getElementById("bill-method-used");
    if (methodUsedEl) {
      let latest = null;
      try { const list = JSON.parse(localStorage.getItem(pendingStorageKey()) || "[]"); latest = Array.isArray(list) ? list[0] : null; } catch {}
      if (latest) methodUsedEl.textContent = latest.method || (saved ? `UPI (${saved})` : "UPI");
      else if (saved) methodUsedEl.textContent = `UPI (${saved})`;
      else methodUsedEl.textContent = "None yet";
    }
    renderHistory();
  }

  function renderAccountDetails() {
    const user = window.DonutAccount?.getUser?.();
    const paid = isPaidAccount(user);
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
    if (paid) {
      if (earlyPill) { earlyPill.classList.add("is-paid"); earlyPill.innerHTML = "<i></i> No active plan · Payment required"; }
      if (subtitle) subtitle.textContent = "Complete your Donut Watch payment securely using UPI.";
      if (planTitle) planTitle.textContent = "No Active Plan";
      if (planPrice) planPrice.innerHTML = `<strong>—</strong>`;
      if (planCopy) planCopy.textContent = "You don’t have an active subscription plan yet. Select a plan below and pay using UPI to activate playback.";
      if (statusRow) { statusRow.textContent = "No Active Plan"; statusRow.className = "is-paid"; }
    } else {
      if (earlyPill) { earlyPill.classList.remove("is-paid"); earlyPill.innerHTML = "<i></i> Free for current users · Billing coming soon"; }
      if (subtitle) subtitle.textContent = "Manage your Donut Watch plan, payment methods, and invoices in one place.";
      if (planTitle) planTitle.textContent = "Early Member · Free";
      if (planPrice) planPrice.innerHTML = `<strong>₹0</strong><small>/month</small>`;
      if (planCopy) planCopy.textContent = "You currently have full access across Desktop, Mobile, and Smart TV at zero cost.";
      if (statusRow) { statusRow.textContent = "Active · Free"; statusRow.className = "is-mint"; }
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
      if (chipsWrap) {
        chipsWrap.querySelectorAll(".bill-chip").forEach(btn => {
          btn.classList.toggle("is-active", Number(btn.dataset.amt) === currentAmount);
        });
      }
    }
  }

  chipsWrap?.addEventListener("click", e => {
    const btn = e.target.closest(".bill-chip");
    if (!btn) return;
    const amt = Number(btn.dataset.amt || 0);
    if (!amt) return;
    currentAmount = amt;
    currentNote = btn.dataset.label || "Donut Watch";
    chipsWrap.querySelectorAll(".bill-chip").forEach(b => b.classList.toggle("is-active", b === btn));
    renderQr();
  });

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
    setTimeout(() => { window.location.href = uri; }, 250);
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

  /* ================= 2-STEP MODE -> UPI QR FLOW ================= */
  const modeStep = document.getElementById("bill-mode-step");
  const upiStep = document.getElementById("bill-upi-step");
  const selectUpiBtn = document.getElementById("bill-select-upi");
  const backModesBtn = document.getElementById("bill-back-to-modes");
  const stepKicker = document.getElementById("bill-step-kicker");
  const stepTitle = document.getElementById("pay-mode-title");

  function showStep(step) {
    const isUpi = step === "upi";
    if (modeStep) modeStep.hidden = isUpi;
    if (upiStep) upiStep.hidden = !isUpi;
    if (stepKicker) stepKicker.textContent = isUpi ? "Step 2 · Pay via UPI" : "Step 1 · Payment Mode";
    if (stepTitle) stepTitle.textContent = isUpi ? "Scan QR Code to Pay" : "Choose a payment mode";
    if (isUpi) renderQr();
  }

  selectUpiBtn?.addEventListener("click", () => showStep("upi"));
  backModesBtn?.addEventListener("click", () => showStep("mode"));

  // Honest UTR submission -> logs Pending Verification in Billing History
  const utrForm = document.getElementById("bill-utr-form");
  const utrInput = document.getElementById("bill-utr-input");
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
    let items = [];
    try { items = JSON.parse(localStorage.getItem(pendingStorageKey()) || "[]"); } catch {}
    if (!Array.isArray(items)) items = [];
    let savedUpi = "";
    try { savedUpi = localStorage.getItem(upiStorageKey()) || ""; } catch {}
    const methodLabel = savedUpi ? `UPI (${savedUpi})` : "UPI";
    items.unshift({ note: currentNote, amount: currentAmount, method: methodLabel, utr, at: new Date().toLocaleString("en-IN") });
    try { localStorage.setItem(pendingStorageKey(), JSON.stringify(items.slice(0, 20))); } catch {}
    if (utrInput) utrInput.value = "";
    if (utrMsg) {
      utrMsg.classList.remove("is-err");
      utrMsg.textContent = `Submitted UTR ${utr} — marked as Pending Verification.`;
    }
    renderHistory();
  });

  setupBackLink();
  applyQuerySelection();
  renderAccountDetails();
  showStep("mode");

  if (/Web0S|webOS|NetCast|Tizen|SMART-TV|SmartTV|Android.*TV|BRAVIA|AFT[A-Z0-9]|MIBOX|SHIELD|GoogleTV|Hisense|VIDAA|Viera|Opera TV|HbbTV|AppleTV|Xbox|PlayStation/i.test(navigator.userAgent || "")) {
    document.documentElement.classList.add("tv-mode");
    document.body.classList.add("tv-mode");
    window.addEventListener("wheel", ev => { if (Math.abs(ev.deltaY) > 0) { window.scrollBy(0, ev.deltaY * 1.15); ev.preventDefault(); } }, { passive: false });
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
  window.addEventListener("load", renderQr);
  setTimeout(renderAccountDetails, 400);
  setTimeout(renderAccountDetails, 1200);
})();
