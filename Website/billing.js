(() => {
  "use strict";

  const MERCHANT_UPI = "8928426270@fam";
  const MERCHANT_NAME = "Donut Watch";
  const SAVED_UPI_PREFIX = "donut_saved_upi_v1_";
  const PAID_EMAILS = new Set(["arivchoudhary16112007@gmail.com"]);
  const isPaidAccount = (user) => Boolean(user?.email && PAID_EMAILS.has(String(user.email).trim().toLowerCase()));

  const DESTINATIONS = {
    "": "Donut Studio",
    "index.html": "Donut Studio",
    "watch/": "Donut Watch",
    "watch.html": "Donut Watch",
    "games/": "Donut Games",
    "games.html": "Donut Games",
    "subscription/": "Subscription",
    "subscription.html": "Subscription",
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
    const qrNote = document.querySelector(".bill-note");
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
      if (earlyPill) { earlyPill.classList.add("is-paid"); earlyPill.innerHTML = "<i></i> Paid billing active for your account"; }
      if (subtitle) subtitle.textContent = "Paid billing is enabled for your Donut Watch account. Pay via UPI QR code (8928426270@fam) or save your UPI ID below.";
      if (planTitle) planTitle.textContent = "Paid Plan · Payment Required";
      if (planPrice) planPrice.innerHTML = `<strong>₹${currentAmount}</strong><small>${currentNote.includes("Yearly") ? "/year" : "/month"}</small>`;
      if (planCopy) planCopy.textContent = "Your account is set to paid billing. Choose your plan below and complete payment using the live UPI QR code for 8928426270@fam.";
      if (statusRow) { statusRow.textContent = "Paid Plan"; statusRow.className = "is-paid"; }
      if (qrNote) qrNote.textContent = "Scan the QR code with GPay, PhonePe, Paytm, FamPay, or BHIM to complete payment for your selected plan.";
    } else {
      if (earlyPill) { earlyPill.classList.remove("is-paid"); earlyPill.innerHTML = "<i></i> Free for current users · Billing coming soon"; }
      if (subtitle) subtitle.textContent = "Manage your Donut Watch plan, payment methods, and invoices in one place. No payment is required today.";
      if (planTitle) planTitle.textContent = "Early Member · Free";
      if (planPrice) planPrice.innerHTML = `<strong>₹0</strong><small>/month</small>`;
      if (planCopy) planCopy.textContent = "You currently have full access across Desktop, Mobile, and Smart TV at zero cost. When paid plans launch, all current users remain free while new subscriptions unlock Single, Combo, and All Inclusive tiers.";
      if (statusRow) { statusRow.textContent = "Active · Free"; statusRow.className = "is-mint"; }
      if (qrNote) qrNote.textContent = "Current Donut Watch users keep free access — payment is only needed if you choose to support or pre-pay your plan.";
    }
    renderSavedUpi();
  }

  /* ================= LIVE UPI QR CODE ================= */
  let currentAmount = 120;
  let currentNote = "All Inclusive · Yearly";

  const qrBox = document.getElementById("bill-qr-box");
  const qrCaption = document.getElementById("bill-qr-caption");
  const upiLink = document.getElementById("bill-upi-link");
  const customInput = document.getElementById("bill-custom-input");
  const chipsWrap = document.getElementById("bill-amount-chips");
  const copyBtn = document.getElementById("bill-copy-upi");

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
    if (isPaidAccount(window.DonutAccount?.getUser?.())) {
      const planPrice = document.querySelector(".bill-price");
      if (planPrice) planPrice.innerHTML = `<strong>₹${amt}</strong><small>${currentNote.includes("Yearly") ? "/year" : "/month"}</small>`;
    }
    if (!qrBox) return;
    if (typeof window.qrcode === "function") {
      try {
        const qr = window.qrcode(0, "M");
        qr.addData(uri);
        qr.make();
        qrBox.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
        return;
      } catch {}
    }
    qrBox.textContent = MERCHANT_UPI;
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
      if (customInput) customInput.value = String(currentAmount);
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
    if (customInput) customInput.value = String(amt);
    chipsWrap.querySelectorAll(".bill-chip").forEach(b => b.classList.toggle("is-active", b === btn));
    renderQr();
  });

  customInput?.addEventListener("input", () => {
    const raw = Number(customInput.value);
    if (raw >= 1 && raw <= 100000) {
      currentAmount = Math.round(raw);
      currentNote = "Donut Watch Plan";
      chipsWrap?.querySelectorAll(".bill-chip").forEach(b => {
        b.classList.toggle("is-active", Number(b.dataset.amt) === currentAmount);
      });
      renderQr();
    }
  });

  copyBtn?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(MERCHANT_UPI);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = MERCHANT_UPI;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
    }
    copyBtn.textContent = "Copied ✓";
    setTimeout(() => { copyBtn.textContent = "Copy UPI ID"; }, 1800);
  });

  /* ================= USER'S SAVED UPI ID ================= */
  const upiForm = document.getElementById("bill-user-upi-form");
  const upiInput = document.getElementById("bill-user-upi-input");
  const savedBadge = document.getElementById("bill-saved-upi-badge");
  const removeBtn = document.getElementById("bill-remove-upi");
  const msgEl = document.getElementById("bill-upi-msg");
  const UPI_RX = /^[\w.-]{2,}@[a-zA-Z0-9.-]{2,}$/;

  function renderSavedUpi() {
    let saved = "";
    try { saved = localStorage.getItem(upiStorageKey()) || ""; } catch {}
    if (savedBadge) {
      savedBadge.hidden = !saved;
      savedBadge.textContent = saved ? `Saved: ${saved}` : "";
    }
    if (removeBtn) removeBtn.hidden = !saved;
    if (upiInput && !upiInput.value && saved) upiInput.value = saved;
  }

  upiForm?.addEventListener("submit", e => {
    e.preventDefault();
    const val = (upiInput?.value || "").trim();
    if (!UPI_RX.test(val)) {
      if (msgEl) {
        msgEl.classList.add("is-err");
        msgEl.textContent = "Please enter a valid UPI ID (e.g. name@okaxis or 9876543210@ybl).";
      }
      return;
    }
    try { localStorage.setItem(upiStorageKey(), val); } catch {}
    if (msgEl) {
      msgEl.classList.remove("is-err");
      msgEl.textContent = `Saved ${val} as your UPI payment method.`;
    }
    renderSavedUpi();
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

  setupBackLink();
  applyQuerySelection();
  renderAccountDetails();
  renderQr();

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
