(() => {
  "use strict";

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

  function renderAccountDetails() {
    const user = window.DonutAccount?.getUser?.();
    const nameEl = document.getElementById("bill-user-name");
    const emailEl = document.getElementById("bill-user-email");
    if (!nameEl || !emailEl) return;
    if (user) {
      nameEl.textContent = user.name || user.username || "Donut Member";
      emailEl.textContent = user.email || "—";
    } else {
      nameEl.textContent = "Not signed in";
      emailEl.textContent = "Sign in to link billing";
    }
  }

  const plansLink = document.getElementById("bill-plans-link");
  if (plansLink) {
    const dest = new URL("subscription/", document.baseURI);
    dest.searchParams.set("from", location.pathname);
    plansLink.href = dest.href;
  }

  setupBackLink();
  renderAccountDetails();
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
  setTimeout(renderAccountDetails, 400);
  setTimeout(renderAccountDetails, 1200);
})();
