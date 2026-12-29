// Donut Blocker - anti-adblock bypass (runs in the page's own context).
// Best effort: makes common "are ads blocked?" checks come back clean.
(() => {
  try {
    const safeDef = (obj, prop, value) => {
      try {
        Object.defineProperty(obj, prop, {
          configurable: true,
          enumerable: true,
          get: () => value,
          set: () => {}
        });
      } catch {
        try { obj[prop] = value; } catch {}
      }
    };

    safeDef(window, "canRunAds", true);
    safeDef(window, "isAdBlockActive", false);
    safeDef(window, "hasAdblock", false);
    safeDef(window, "adblockEnabled", false);
    safeDef(window, "adsBlocked", false);
    safeDef(window, "noAdBlock", true);
    safeDef(window, "adblock", false);
    safeDef(window, "killAdBlock", true);

    const adsby = Array.isArray(window.adsbygoogle) ? window.adsbygoogle : [];
    adsby.loaded = true;
    adsby.push = function () { return 0; };
    window.adsbygoogle = adsby;

    const noop = function () { return this; };
    const stubInstance = {
      onDetected: noop,
      onNotDetected(cb) { try { if (typeof cb === "function") setTimeout(cb, 0); } catch {} return this; },
      check() { return false; },
      setOption: noop,
      on(detected, cb) { try { if (!detected && typeof cb === "function") setTimeout(cb, 0); } catch {} return this; },
      emitEvent: noop,
      clearEvent: noop,
      _options: {}
    };
    const Stub = function () { return stubInstance; };

    for (const key of ["BlockAdBlock", "FuckAdBlock", "SniffAdBlock", "AdBlockDetector"]) {
      window[key] = window[key] || Stub;
    }
    for (const key of ["blockAdBlock", "fuckAdBlock", "sniffAdBlock", "adblockDetector"]) {
      window[key] = window[key] || stubInstance;
    }

    // Funding Choices / Google FC stub
    window.googlefc = window.googlefc || { callbackQueue: [], controlledMessagingFunction: () => {} };
    window.googlefc.getAdBlockerStatus = () => 0;

    // Bait elements: report a normal size so "ad was hidden" checks don't trip.
    const BAIT = /(^|\s|_|-)(adsbox|ad-box|ad-placement|pub_300x250m?|pub_728x90|text-ads?|textAd|text_ads?|ad-banner|ads-banner|adBanner|banner_ad|ad_banner|ad-unit|ad_unit|adsbygoogle|doubleclick|ad-slot|advert|AdSense|google_ads|sponsored-ad|banner-ad|ab-bait|adblock-bait)(\s|$|_|-)/i;
    const isBait = (el) => {
      if (!el) return false;
      const cls = typeof el.className === "string" ? el.className : "";
      const id = typeof el.id === "string" ? el.id : "";
      return (cls && BAIT.test(cls)) || (id && BAIT.test(id));
    };

    for (const prop of ["offsetHeight", "offsetWidth", "clientHeight", "clientWidth"]) {
      for (const proto of [HTMLElement.prototype, Element.prototype]) {
        const d = Object.getOwnPropertyDescriptor(proto, prop);
        if (!d || !d.get) continue;
        Object.defineProperty(proto, prop, {
          configurable: true,
          enumerable: d.enumerable,
          get() {
            const v = d.get.call(this);
            if (v === 0 && isBait(this)) return prop.includes("Width") ? 300 : 250;
            return v;
          }
        });
        break;
      }
    }
  } catch {}
})();
