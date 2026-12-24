(() => {
  const host = location.hostname;
  const strict = /(^|\.)hdhub4u\.[a-z.]+$/i.test(host);
  const adHost = /(^|\.)(araplhn\.org|bauval\.org|onclickads\.net|popads\.net|popcash\.net|onclickalgo\.com|onclckmn\.com|popunder\.net|(?:effectivegatecpm|profitablecpmrate|profitableratecpm|highrevenuenetwork|revenuecpmgate)\.com)$/i;
  const originalOpen = window.open;
  let enabled = true;
  let pauseUntil = 0;

  window.addEventListener("donut-popup-policy", ({ detail }) => {
    if (!detail || typeof detail.enabled !== "boolean" || typeof detail.pauseUntil !== "number") return;
    enabled = detail.enabled;
    pauseUntil = detail.pauseUntil;
  });

  function active() {
    return enabled && pauseUntil <= Date.now();
  }

  // The player waits for focus to return if either callback reports an ad.
  if (/(^|\.)inxanitylabs\.com$/i.test(host)) {
    for (const key of ["ixPlayAd", "ixPlayAdDue"]) {
      let callback = window[key];
      const skipAd = () => false;
      Object.defineProperty(window, key, {
        configurable: true,
        get: () => active() ? skipAd : callback,
        set: value => { callback = value; }
      });
    }
  }

  function createsNewContext(target) {
    const name = String(target || "_blank");
    if (name.toLowerCase() === "_blank") return true;
    return !["_self", "_parent", "_top"].includes(name.toLowerCase()) && name !== window.name;
  }

  function blockPopup(url, target, synthetic = false) {
    if (!active() || !createsNewContext(target)) return false;
    if (!url || !String(url).trim()) return strict;
    try {
      const destination = new URL(url, document.baseURI);
      if (strict) {
        const site = host.slice(host.indexOf("hdhub4u."));
        return !["http:", "https:"].includes(destination.protocol) ||
          (destination.hostname !== site && !destination.hostname.endsWith("." + site));
      }
      if (!["http:", "https:"].includes(destination.protocol) || destination.hostname === host) return false;
      if (adHost.test(destination.hostname) || /^\/4\/[a-f0-9]{32}$/i.test(destination.pathname)) return true;
      // Preserve user-initiated external links, sign-ins and payment windows.
      return !navigator.userActivation.isActive && (synthetic || !target || target === "_blank");
    } catch {
      return strict;
    }
  }

  window.open = function (url, target) {
    return blockPopup(url, target) ? null : Reflect.apply(originalOpen, this, arguments);
  };

  document.addEventListener("click", (event) => {
    // Real link clicks retain the browser's normal behavior.
    if (event.isTrusted) return;
    const anchor = event.composedPath().find((element) => element instanceof HTMLAnchorElement && element.hasAttribute("href"));
    const target = anchor?.getAttribute("target") || document.querySelector("base[target]")?.target;
    if (anchor && target && blockPopup(anchor.href, target, true)) event.preventDefault();
  }, true);
})();
