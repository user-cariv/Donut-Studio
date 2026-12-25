(() => {
  "use strict";

  const PLANS = [
    {
      id: "single",
      kicker: "Single Plan",
      name: "Any 1 Category",
      desc: "Same simple price for Anime, Cinema, Cartoons, or Sports.",
      monthly: 10,
      yearly: 75,
      devices: "1 device",
      featured: false,
      cta: "Buy Now",
      options: ["Anime", "Cinema", "Cartoons", "Sports"],
      defaultOption: "Anime",
      features: [
        { label: "Pick any 1: Anime, Cinema, Cartoons or Sports", on: true },
        { label: "Same price for every single plan", on: true },
        { label: "1 device (Desktop, Mobile or TV)", on: true },
        { label: "HD streaming & cloud sync", on: true },
        { label: "Continue Watching & Watchlist", on: true }
      ]
    },
    {
      id: "combo",
      kicker: "Combo Plan",
      name: "Any 2 Categories",
      desc: "Same combo price for any pair you choose.",
      monthly: 20,
      yearly: 100,
      devices: "2 devices",
      featured: false,
      cta: "Buy Now",
      options: [
        "Anime + Cinema",
        "Cinema + Sports",
        "Anime + Sports",
        "Anime + Cartoons",
        "Cinema + Cartoons",
        "Cartoons + Sports"
      ],
      defaultOption: "Anime + Cinema",
      features: [
        { label: "Pick any 2 categories together", on: true },
        { label: "Same price for every combo plan", on: true },
        { label: "2 devices at once", on: true },
        { label: "HD streaming & cloud sync", on: true },
        { label: "Continue Watching & Watchlist", on: true }
      ]
    },
    {
      id: "all-inclusive",
      kicker: "Everything",
      name: "All Inclusive",
      desc: "Unlock Anime, Cinema, Cartoons, and Sports together.",
      monthly: 30,
      yearly: 120,
      devices: "4 devices",
      featured: true,
      badge: "Best Value",
      cta: "Buy Now",
      options: ["Anime + Cinema + Cartoons + Sports"],
      defaultOption: "Anime + Cinema + Cartoons + Sports",
      features: [
        { label: "Anime series & movies (Sub & Dub)", on: true },
        { label: "Cinema (Movies & Web Series)", on: true },
        { label: "Cartoons & Sports included", on: true, soon: true },
        { label: "4 devices at once", on: true },
        { label: "HD streaming & cloud sync", on: true }
      ]
    }
  ];

  const selectedOptions = Object.fromEntries(PLANS.map(p => [p.id, p.defaultOption]));

  const DESTINATIONS = {
    "": "Donut Studio",
    "index.html": "Donut Studio",
    "watch/": "Donut Watch",
    "watch.html": "Donut Watch",
    "games/": "Donut Games",
    "games.html": "Donut Games",
    "billing/": "Billing & Subscription",
    "billing.html": "Billing & Subscription",
    "attendance/": "Donut Attendance",
    "attendance.html": "Donut Attendance",
    "account-settings/": "Account Settings",
    "account-settings.html": "Account Settings",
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

  let cycle = "monthly";

  const grid = document.getElementById("sub-grid");
  const billing = document.querySelector(".sub-billing");
  const cycleBtns = [...document.querySelectorAll(".sub-billing-btn")];
  const modalLayer = document.getElementById("sub-modal");
  const modalTitle = document.getElementById("sub-modal-title");
  const modalCopy = document.getElementById("sub-modal-copy");
  const modalSummary = document.getElementById("sub-modal-summary");
  const modalClose = document.getElementById("sub-modal-close");
  const modalOk = document.getElementById("sub-modal-ok");

  function setupBackLink() {
    const back = document.getElementById("sub-back");
    const label = document.getElementById("sub-back-label");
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
        if (Object.hasOwn(DESTINATIONS, route) && route !== "subscription/" && route !== "subscription.html") {
          back.href = u.href;
          label.textContent = "Back to " + DESTINATIONS[route];
          return;
        }
      } catch {}
    }
  }

  function esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function renderPlans() {
    if (!grid) return;
    if (billing) billing.dataset.cycle = cycle;
    cycleBtns.forEach(btn => {
      const active = btn.dataset.cycle === cycle;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    grid.innerHTML = PLANS.map(plan => {
      const price = cycle === "yearly" ? plan.yearly : plan.monthly;
      const period = cycle === "yearly" ? "/year" : "/month";
      const yearlyFull = plan.monthly * 12;
      const savings = yearlyFull - plan.yearly;
      const savePct = Math.round((savings / yearlyFull) * 100);
      const perMo = Math.round((plan.yearly / 12) * 10) / 10;
      const subText = cycle === "yearly"
        ? `₹${perMo % 1 === 0 ? perMo : perMo.toFixed(1)}/mo · <strong>Save ₹${savings} (${savePct}%)</strong>`
        : `Or ₹${plan.yearly}/year — <strong>Save ₹${savings}</strong>`;

      const feats = plan.features.map(f => {
        const cls = f.on ? "" : ' class="is-off"';
        const ico = f.on ? "✓" : "–";
        const soon = f.soon ? '<span class="sub-soon-tag">Coming soon</span>' : "";
        return `<li${cls}><span class="sub-feat-ico" aria-hidden="true">${ico}</span><span>${esc(f.label)}${soon}</span></li>`;
      }).join("");

      const chosen = selectedOptions[plan.id] || plan.defaultOption;
      const picksHtml = plan.options.length > 1
        ? `<div class="sub-picks" role="group" aria-label="Choose ${esc(plan.kicker)}">${plan.options.map(opt =>
            `<button type="button" class="sub-pick-chip${opt === chosen ? " is-selected" : ""}" data-plan-id="${esc(plan.id)}" data-pick-opt="${esc(opt)}" aria-pressed="${String(opt === chosen)}">${esc(opt)}</button>`
          ).join("")}</div>`
        : `<div class="sub-picks"><span class="sub-pick-chip is-selected">${esc(chosen)}</span></div>`;

      return `<article class="sub-card${plan.featured ? " is-featured" : ""}">
        <div class="sub-card-top">
          <span class="sub-plan-kicker">${esc(plan.kicker)}</span>
          ${plan.badge ? `<span class="sub-best-badge">${esc(plan.badge)}</span>` : ""}
        </div>
        <h2>${esc(plan.name)}</h2>
        <p class="sub-plan-desc">${esc(plan.desc)}</p>
        <div class="sub-price-wrap">
          <div class="sub-price-row">
            <span class="sub-currency">₹</span>
            <span class="sub-amount">${price}</span>
            <span class="sub-period">${period}</span>
          </div>
          <p class="sub-price-sub">${subText}</p>
        </div>
        ${picksHtml}
        <button type="button" class="sub-cta" data-pick-plan="${esc(plan.id)}">${esc(plan.cta)}</button>
        <ul class="sub-features">${feats}</ul>
      </article>`;
    }).join("");
  }

  const PAID_EMAILS = new Set(["arivchoudhary16112007@gmail.com"]);
  const isPaidAccount = () => {
    const email = window.DonutAccount?.getUser?.()?.email || "";
    return PAID_EMAILS.has(String(email).trim().toLowerCase());
  };

  function syncAccountTier() {
    const paid = isPaidAccount();
    const pill = document.querySelector(".sub-hero .sub-early-pill");
    const sub = document.querySelector(".sub-subtitle");
    const modalPill = document.querySelector("#sub-modal .sub-early-pill");
    if (paid) {
      if (pill) { pill.classList.add("is-paid"); pill.innerHTML = "<i></i> Paid plan active for your account"; }
      if (sub) sub.textContent = "Simple, transparent pricing for Anime, Cinema, Cartoons, and Sports. Pick a plan below and pay via UPI.";
      if (modalPill) { modalPill.classList.add("is-paid"); modalPill.innerHTML = "<i></i> Paid Plan · Pay via UPI"; }
      if (modalOk) modalOk.textContent = "Close";
    } else {
      if (pill) { pill.classList.remove("is-paid"); pill.innerHTML = "<i></i> Coming Soon · Free for current users"; }
      if (sub) sub.textContent = "Simple, transparent pricing for Anime, Cinema, Cartoons, and Sports. All current Donut Watch users keep free access while paid plans prepare to launch.";
      if (modalPill) { modalPill.classList.remove("is-paid"); modalPill.innerHTML = "<i></i> Coming Soon · Free"; }
      if (modalOk) modalOk.textContent = "Got it — continue free";
    }
  }

  function openModal(plan) {
    if (!modalLayer || !plan) return;
    const paid = isPaidAccount();
    const price = cycle === "yearly" ? `₹${plan.yearly} / year` : `₹${plan.monthly} / month`;
    const includedList = selectedOptions[plan.id] || plan.defaultOption;
    if (modalTitle) modalTitle.textContent = plan.kicker === "Everything" ? plan.name : `${plan.kicker} · ${includedList}`;
    if (modalCopy) {
      modalCopy.textContent = paid
        ? "Paid billing is enabled for your account. Continue below to pay securely via UPI."
        : "Paid subscriptions are coming soon. Because you are a current Donut Watch user, you already have free access today — no payment is required.";
    }
    const numPrice = cycle === "yearly" ? plan.yearly : plan.monthly;
    const payLink = document.getElementById("sub-modal-pay");
    if (payLink) {
      const dest = new URL("billing/", document.baseURI);
      dest.searchParams.set("plan", plan.id);
      dest.searchParams.set("cycle", cycle);
      dest.searchParams.set("opt", includedList);
      dest.searchParams.set("amount", String(numPrice));
      dest.searchParams.set("step", "mode");
      dest.searchParams.set("from", location.pathname + location.search);
      payLink.href = dest.href;
    }
    if (modalSummary) {
      modalSummary.innerHTML = paid ? `
        <div class="sub-modal-row"><span>Plan price</span><strong>${esc(price)}</strong></div>
        <div class="sub-modal-row"><span>Includes</span><strong>${esc(includedList)}</strong></div>
        <div class="sub-modal-row"><span>Devices</span><strong>${esc(plan.devices)}</strong></div>
        <div class="sub-modal-row"><span>Payment Method</span><strong>UPI</strong></div>
        <div class="sub-modal-row"><span>Amount due</span><strong>${esc(price)}</strong></div>
      ` : `
        <div class="sub-modal-row"><span>Future price</span><strong>${esc(price)}</strong></div>
        <div class="sub-modal-row"><span>Includes</span><strong>${esc(includedList)}</strong></div>
        <div class="sub-modal-row"><span>Devices</span><strong>${esc(plan.devices)}</strong></div>
        <div class="sub-modal-row"><span>Payment Method</span><strong>UPI</strong></div>
        <div class="sub-modal-row"><span>Your price today</span><strong>₹0 · Free (Current User)</strong></div>
      `;
    }
    modalLayer.hidden = false;
    document.body.style.overflow = "hidden";
    modalLayer.querySelector(".sub-modal")?.focus({ preventScroll: true });
  }

  function closeModal() {
    if (!modalLayer) return;
    modalLayer.hidden = true;
    document.body.style.overflow = "";
  }

  cycleBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      cycle = btn.dataset.cycle === "yearly" ? "yearly" : "monthly";
      renderPlans();
    });
  });

  grid?.addEventListener("click", e => {
    const optBtn = e.target.closest("[data-pick-opt]");
    if (optBtn) {
      const pid = optBtn.dataset.planId;
      selectedOptions[pid] = optBtn.dataset.pickOpt;
      renderPlans();
      return;
    }
    const btn = e.target.closest("[data-pick-plan]");
    if (!btn) return;
    const plan = PLANS.find(p => p.id === btn.dataset.pickPlan);
    if (plan && window.DonutWatchCheckout) {
      window.DonutWatchCheckout.open({
        planId: plan.id,
        cycle,
        optionLabel: selectedOptions[plan.id] || plan.defaultOption
      });
    } else if (plan) openModal(plan);
  });

  modalClose?.addEventListener("click", closeModal);
  modalOk?.addEventListener("click", closeModal);
  modalLayer?.addEventListener("click", e => {
    if (e.target === modalLayer) closeModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && modalLayer && !modalLayer.hidden) closeModal();
  });

  setupBackLink();
  renderPlans();
  syncAccountTier();
  window.addEventListener("donut-account-change", syncAccountTier);
  setTimeout(syncAccountTier, 400);
  setTimeout(syncAccountTier, 1200);
  if (/Web0S|webOS|NetCast|Tizen|SMART-TV|SmartTV|Android.*TV|BRAVIA|AFT[A-Z0-9]|MIBOX|SHIELD|GoogleTV|Hisense|VIDAA|Viera|Opera TV|HbbTV|AppleTV|Xbox|PlayStation/i.test(navigator.userAgent || "")) {
    document.documentElement.classList.add("tv-mode");
    document.body.classList.add("tv-mode");
    window.addEventListener("wheel", ev => { if (Math.abs(ev.deltaY) > 0) { window.scrollBy(0, ev.deltaY * 1.15); ev.preventDefault(); } }, { passive: false });
  }
  document.addEventListener("keydown", ev => {
    const kc = ev.keyCode || 0;
    if (kc === 461 || kc === 10009) {
      ev.preventDefault();
      const back = document.getElementById("sub-back");
      if (back?.href) window.location.assign(back.href);
    }
  });
  window.addEventListener("donut-account-menu", e => {
    const act = e?.detail?.action || "";
    if (act === "watch:watchlist" || act === "watch:history") {
      window.location.assign(new URL("watch/", document.baseURI).href);
    }
  });
})();

/* FamPay checkout (inlined: Pages deploy copies explicit files) */
/* Donut Watch — FamPay/UPI checkout drop-in (prepared 2026-12-25).
 *
 * Works with the existing subscription page:
 *   window.DonutWatchCheckout.open({ planId, cycle, optionLabel })
 *     planId:      "single" | "combo" | "all-inclusive"   (PLANS[].id)
 *     cycle:       "monthly" | "yearly"
 *     optionLabel: selectedOptions[planId], e.g. "Anime" or "Anime + Cinema"
 *
 * The amount shown comes from the server-created invoice, never from this
 * file. Prices are validated again in Supabase (create_watch_invoice).
 *
 * BEFORE GOING LIVE: set CONFIG.upiId to Ariv's real FamPay/UPI ID.
 * Until then checkout refuses to create invoices, so nobody can pay into
 * the void.
 */
(() => {
  "use strict";

  const CONFIG = {
    // ⚠️ PLACEHOLDER — replace with Ariv's FamPay/UPI ID exactly as shown
    // in his FamPay app. Do not guess this value.
    upiId: "8928426270@fam",
    payeeName: "Donut Studio",
    pollEveryMs: 5000,
    pollTimeoutMs: 10 * 60 * 1000,
  };

  const PLAN_NAMES = {
    "single": "Single Plan",
    "combo": "Combo Plan",
    "all-inclusive": "All Inclusive",
  };

  let layer = null;
  let pollTimer = null;
  let currentInvoice = null;

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  const rupees = (paise) => `₹${(Number(paise) / 100).toLocaleString("en-IN")}`;

  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement("div");
    layer.className = "dw-checkout-layer";
    layer.hidden = true;
    layer.innerHTML = `
      <section class="dw-checkout" role="dialog" aria-modal="true"
               aria-labelledby="dw-checkout-title" tabindex="-1">
        <button type="button" class="dw-checkout-close" aria-label="Close">×</button>
        <div class="dw-checkout-body"></div>
      </section>`;
    document.body.appendChild(layer);
    layer.querySelector(".dw-checkout-close").addEventListener("click", close);
    layer.addEventListener("click", (event) => {
      if (event.target === layer) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && layer && !layer.hidden) close();
    });
    return layer;
  }

  function show(html) {
    const root = ensureLayer();
    root.querySelector(".dw-checkout-body").innerHTML = html;
    root.hidden = false;
    root.querySelector(".dw-checkout")?.focus({ preventScroll: true });
  }

  function close() {
    stopPolling();
    if (layer) layer.hidden = true;
  }

  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
  }

  function message(title, copy, extra = "") {
    show(`
      <h2 id="dw-checkout-title">${esc(title)}</h2>
      <p class="dw-checkout-copy">${esc(copy)}</p>
      ${extra}`);
  }

  async function open({ planId, cycle, optionLabel } = {}) {
    stopPolling();
    currentInvoice = null;

    if (!PLAN_NAMES[planId] || !["monthly", "yearly"].includes(cycle)) {
      message("Something went wrong", "That plan could not be found. Please refresh and try again.");
      return;
    }
    if (CONFIG.upiId.startsWith("REPLACE_WITH")) {
      message(
        "Payments opening soon",
        "Online payment is not switched on yet, so no invoice was created and nothing is due today.",
      );
      return;
    }

    const account = window.DonutAccount;
    const client = account?.getClient?.();
    const user = account?.getUser?.();
    if (!client || !user || !account.getUserId?.()) {
      message(
        "Sign in first",
        "Your subscription is tied to your Donut Studio account, so sign in before buying. Then tap Buy Now again.",
        `<button type="button" class="dw-checkout-cta" id="dw-checkout-signin">Sign in</button>`,
      );
      document.getElementById("dw-checkout-signin")?.addEventListener("click", () => {
        close();
        account?.open?.("signin");
      });
      return;
    }

    const categories = String(optionLabel ?? "")
      .split("+")
      .map((part) => part.trim())
      .filter(Boolean);

    message("Creating your invoice…", "One moment — locking in your plan and price.");

    const { data, error } = await client.rpc("create_watch_invoice", {
      p_plan_id: planId,
      p_billing_cycle: cycle,
      p_categories: categories,
    });

    if (error || !data || data.status === "rejected" || !data.invoice) {
      message(
        "Could not create invoice",
        "Please check you are signed in and try again. If it keeps failing, contact Donut Studio support.",
      );
      return;
    }

    currentInvoice = data.invoice;
    renderPayment(client);
  }

  function upiLink(invoice) {
    const params = new URLSearchParams({
      pa: CONFIG.upiId,
      pn: CONFIG.payeeName,
      am: (Number(invoice.amount_paise) / 100).toFixed(2),
      cu: "INR",
      tn: `Donut Watch ${invoice.id}`,
    });
    return `upi://pay?${params.toString()}`;
  }

  function renderPayment(client) {
    const invoice = currentInvoice;
    const planName = PLAN_NAMES[invoice.plan_id];
    const period = invoice.billing_cycle === "yearly" ? "year" : "month";
    const expires = new Date(invoice.expires_at).toLocaleString("en-IN", {
      day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    });

    show(`
      <p class="dw-checkout-kicker">${esc(planName)} · ${esc(invoice.categories.join(" + "))}</p>
      <h2 id="dw-checkout-title">Pay ${esc(rupees(invoice.amount_paise))} <span class="dw-checkout-period">/ ${period}</span></h2>
      <div class="dw-checkout-summary">
        <div class="dw-checkout-row"><span>Invoice</span><strong class="dw-checkout-mono">${esc(invoice.id)}</strong></div>
        <div class="dw-checkout-row"><span>Devices</span><strong>${esc(invoice.device_limit)}</strong></div>
        <div class="dw-checkout-row"><span>Pay before</span><strong>${esc(expires)}</strong></div>
      </div>
      <label class="dw-checkout-label" for="dw-checkout-upi">Pay to this FamPay / UPI ID</label>
      <div class="dw-checkout-copyrow">
        <input id="dw-checkout-upi" class="dw-checkout-input" readonly value="${esc(CONFIG.upiId)}">
        <button type="button" class="dw-checkout-ghost" id="dw-checkout-copy">Copy</button>
      </div>
      <a class="dw-checkout-cta dw-checkout-paylink" href="${esc(upiLink(invoice))}">Pay with UPI app</a>
      <p class="dw-checkout-copy">After paying, paste the 12-digit UTR from your payment receipt below. Your subscription activates automatically once the payment is verified — usually within a few minutes.</p>
      <label class="dw-checkout-label" for="dw-checkout-utr">UTR number</label>
      <input id="dw-checkout-utr" class="dw-checkout-input dw-checkout-mono"
             inputmode="numeric" autocomplete="off" maxlength="12"
             placeholder="12-digit UTR">
      <p class="dw-checkout-error" id="dw-checkout-error" hidden></p>
      <button type="button" class="dw-checkout-cta" id="dw-checkout-submit">I have paid — verify</button>
    `);

    document.getElementById("dw-checkout-copy")?.addEventListener("click", async (event) => {
      try {
        await navigator.clipboard.writeText(CONFIG.upiId);
        event.currentTarget.textContent = "Copied";
      } catch {
        document.getElementById("dw-checkout-upi")?.select();
      }
    });

    document.getElementById("dw-checkout-submit")?.addEventListener("click", () => {
      submitUtr(client);
    });
  }

  async function submitUtr(client) {
    const input = document.getElementById("dw-checkout-utr");
    const errorBox = document.getElementById("dw-checkout-error");
    const button = document.getElementById("dw-checkout-submit");
    const utr = String(input?.value ?? "").replace(/\s+/g, "");

    const fail = (text) => {
      if (errorBox) {
        errorBox.textContent = text;
        errorBox.hidden = false;
      }
    };

    if (!/^[0-9]{12}$/.test(utr)) {
      fail("Enter the exact 12-digit UTR from your payment receipt.");
      input?.focus();
      return;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "Submitting…";
    }

    const { data, error } = await client.rpc("submit_watch_utr", {
      p_invoice_id: currentInvoice.id,
      p_utr: utr,
    });

    if (error || !data || data.status !== "submitted") {
      const reasons = {
        invalid_utr: "That UTR does not look right — it should be exactly 12 digits.",
        utr_already_used: "That UTR has already been used for another purchase and cannot be reused.",
        utr_already_submitted: "A different UTR is already submitted for this invoice. Contact support if you paid again.",
        invoice_expired: "This invoice has expired. Close this and tap Buy Now to create a fresh one.",
        already_paid: "This invoice is already paid — your subscription should be active.",
      };
      fail(reasons[data?.reason] ?? "Could not submit the UTR. Please try again.");
      if (button) {
        button.disabled = false;
        button.textContent = "I have paid — verify";
      }
      return;
    }

    renderPending(client);
  }

  function renderPending(client) {
    message(
      "Verifying your payment…",
      "We are matching your UTR with the payment received. Keep this open — this usually takes a few minutes. You will also get a confirmation email.",
      `<div class="dw-checkout-spinner" aria-hidden="true"></div>
       <p class="dw-checkout-copy" id="dw-checkout-poll-note"></p>`,
    );

    const startedAt = Date.now();
    const check = async () => {
      const { data } = await client
        .from("watch_invoices")
        .select("status, reject_reason")
        .eq("id", currentInvoice.id)
        .single();

      if (data?.status === "paid") {
        stopPolling();
        message(
          "Subscription active 🎉",
          "Payment verified. Your plan is active on this account — a bill and plan details have been emailed to you. Thank you for supporting Donut Studio!",
          `<button type="button" class="dw-checkout-cta" id="dw-checkout-done">Start watching</button>`,
        );
        document.getElementById("dw-checkout-done")?.addEventListener("click", close);
        window.dispatchEvent(new CustomEvent("donut-watch-subscription-active"));
        return;
      }
      if (data?.status === "expired" || data?.status === "rejected" ||
          data?.status === "cancelled") {
        stopPolling();
        message(
          "Payment not verified",
          "We could not verify this payment against the invoice. If money left your account, reply to your invoice email or contact Donut Studio support with your UTR — do not pay again.",
        );
        return;
      }
      if (Date.now() - startedAt > CONFIG.pollTimeoutMs) {
        stopPolling();
        const note = document.getElementById("dw-checkout-poll-note");
        if (note) {
          note.textContent =
            "Still verifying. You can close this — activation continues automatically and the confirmation email will tell you when it is done.";
        }
      }
    };

    check();
    pollTimer = window.setInterval(check, CONFIG.pollEveryMs);
  }

  window.DonutWatchCheckout = { open, close, CONFIG };
})();
