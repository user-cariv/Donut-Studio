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
        if (Object.prototype.hasOwnProperty.call(DESTINATIONS, route) && route !== "subscription/" && route !== "subscription.html") {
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
    if (plan) openModal(plan);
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
