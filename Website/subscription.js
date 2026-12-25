(() => {
  "use strict";

  const PLANS = [
    {
      id: "anime",
      kicker: "Starter",
      name: "Anime",
      desc: "Every anime series and movie in Sub & Dub.",
      monthly: 10,
      yearly: 75,
      devices: "1 device",
      featured: false,
      cta: "Buy Now",
      includes: { anime: true, cinema: false, cartoons: false, sports: false },
      features: [
        { label: "Anime series & movies (Sub & Dub)", on: true },
        { label: "Cinema (Movies & Web Series)", on: false },
        { label: "Cartoons", on: false, soon: true },
        { label: "Sports", on: false, soon: true },
        { label: "1 device (Desktop, Mobile or TV)", on: true },
        { label: "HD streaming & cloud sync", on: true }
      ]
    },
    {
      id: "anime-cinema",
      kicker: "Popular",
      name: "Anime + Cinema",
      desc: "Full anime catalog plus Hollywood, Bollywood & web series.",
      monthly: 15,
      yearly: 90,
      devices: "2 devices",
      featured: false,
      cta: "Buy Now",
      includes: { anime: true, cinema: true, cartoons: false, sports: false },
      features: [
        { label: "Anime series & movies (Sub & Dub)", on: true },
        { label: "Cinema (Movies & Web Series)", on: true },
        { label: "Cartoons", on: false, soon: true },
        { label: "Sports", on: false, soon: true },
        { label: "2 devices at once", on: true },
        { label: "HD streaming & cloud sync", on: true }
      ]
    },
    {
      id: "cinema-sports",
      kicker: "Live & Film",
      name: "Cinema + Sports",
      desc: "Movies, web series, and upcoming live sports coverage.",
      monthly: 20,
      yearly: 100,
      devices: "2 devices",
      featured: false,
      cta: "Buy Now",
      includes: { anime: false, cinema: true, cartoons: false, sports: true },
      features: [
        { label: "Anime series & movies (Sub & Dub)", on: false },
        { label: "Cinema (Movies & Web Series)", on: true },
        { label: "Cartoons", on: false, soon: true },
        { label: "Sports", on: true, soon: true },
        { label: "2 devices at once", on: true },
        { label: "HD streaming & cloud sync", on: true }
      ]
    },
    {
      id: "all-inclusive",
      kicker: "Everything",
      name: "All Inclusive",
      desc: "Unlock Anime, Cinema, Cartoons, and Sports in one plan.",
      monthly: 30,
      yearly: 120,
      devices: "4 devices",
      featured: true,
      badge: "Best Value",
      cta: "Buy Now",
      includes: { anime: true, cinema: true, cartoons: true, sports: true },
      features: [
        { label: "Anime series & movies (Sub & Dub)", on: true },
        { label: "Cinema (Movies & Web Series)", on: true },
        { label: "Cartoons", on: true, soon: true },
        { label: "Sports", on: true, soon: true },
        { label: "4 devices at once", on: true },
        { label: "HD streaming & cloud sync", on: true }
      ]
    }
  ];

  const DESTINATIONS = {
    "": "Donut Studio",
    "index.html": "Donut Studio",
    "watch/": "Donut Watch",
    "watch.html": "Donut Watch",
    "games/": "Donut Games",
    "games.html": "Donut Games",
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
        <button type="button" class="sub-cta" data-pick-plan="${esc(plan.id)}">${esc(plan.cta)}</button>
        <ul class="sub-features">${feats}</ul>
      </article>`;
    }).join("");
  }

  function openModal(plan) {
    if (!modalLayer || !plan) return;
    const price = cycle === "yearly" ? `₹${plan.yearly} / year` : `₹${plan.monthly} / month`;
    const includedList = Object.entries(plan.includes)
      .filter(([, on]) => on)
      .map(([k]) => k[0].toUpperCase() + k.slice(1))
      .join(", ");
    if (modalTitle) modalTitle.textContent = plan.name;
    if (modalCopy) {
      modalCopy.textContent = "Paid subscriptions are coming soon. Because you are a current Donut Studio user, you already have free access today — no payment is required.";
    }
    if (modalSummary) {
      modalSummary.innerHTML = `
        <div class="sub-modal-row"><span>Future price</span><strong>${esc(price)}</strong></div>
        <div class="sub-modal-row"><span>Includes</span><strong>${esc(includedList)}</strong></div>
        <div class="sub-modal-row"><span>Devices</span><strong>${esc(plan.devices)}</strong></div>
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
  window.addEventListener("donut-account-menu", e => {
    const act = e?.detail?.action || "";
    if (act === "watch:watchlist" || act === "watch:history") {
      window.location.assign(new URL("watch/", document.baseURI).href);
    }
  });
})();
