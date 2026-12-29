(() => {
  const host = location.hostname;
  const isDonut = /(^|\.)(user-cariv\.github\.io|donutstudio\.|supabase\.co)$/i.test(host);
  const strict = /(^|\.)(hdhub4u|movies4u|vegamovies|filmyzilla|filmywap|katmoviehd|bollyflix|pagalworld|mp4moviez|123movies|fmovies|solarmovie|putlocker|gogoanime|aniwatch|hianime|zoro|9anime|kissasian|dramacool|streameast|crackstreams|buffstreams|vipbox|cricfree|sportsurge)\.[a-z.]+$/i.test(host);

  const trustedPopupHost = /(^|\.)(google\.com|accounts\.google\.com|apple\.com|appleid\.apple\.com|microsoft\.com|login\.microsoftonline\.com|github\.com|gitlab\.com|discord\.com|twitter\.com|x\.com|facebook\.com|stripe\.com|paypal\.com|razorpay\.com|cashfree\.com|supabase\.co|user-cariv\.github\.io|youtube\.com|youtu\.be|netflix\.com|primevideo\.com|hotstar\.com)$/i;

  const adHost = /(^|\.)(araplhn\.org|bauval\.org|onclickads\.net|popads\.net|popcash\.net|onclickalgo\.com|onclckmn\.com|popunder\.net|popmyads\.com|propellerads\.com|adsterra\.com|adcash\.com|admaven\.com|ad-maven\.com|monetag\.com|hilltopads\.(?:net|com)|clickadu\.com|clickaine\.com|exoclick\.com|exosrv\.com|magsrv\.com|realsrv\.com|tsyndicate\.com|juicyads\.com|trafficjunky\.(?:net|com)|trafficstars\.com|plugrush\.com|ero-advertising\.com|adxpansion\.com|richads\.com|richpush\.co|evadav\.com|galaksion\.com|kadam\.net|yllix\.com|bidvertiser\.com|zeropark\.com|push\.house|mgid\.com|revcontent\.com|taboola\.com|outbrain\.com|adskeeper\.(?:com|co\.uk)|acscdn\.com|alwingulla\.com|a-ads\.com|bitmedia\.io|coinzilla\.com|cpmstar\.com|adcolony\.com|applovin\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adnxs\.com|adsrvr\.org|pubmatic\.com|rubiconproject\.com|openx\.net|criteo\.(?:com|net)|smartadserver\.com|infolinks\.com|brightfuturedev\.surf|desconintl\.com|nutaku\.net|chaturbate\.com|stripchat\.com|bongacams\.com|livejasmin\.com|bet365\.com|1xbet\.com|melbet\.com|parimatch\.com|stake\.com|bc\.game|mostbet\.com|(?:effectivegatecpm|profitablecpmrate|profitableratecpm|highrevenuenetwork|revenuecpmgate|highperformanceformat|topcreativeformat|effectivecpmgate|profitabledisplaynetwork|highcpmgate|highcpmrevenuegate|topcpmgate|effectiveperformanceformat)\.com)$/i;

  const adPathRe = /\/(?:4\/[a-f0-9]{32}|(?:14|21|22)\/[a-f0-9]{32}|afu\.php|popunder(?:\.php|\.js)?|pop(?:\.php|_under)|onclick|clicktrack|directlink|interstitial|adserver\/|pagead\/|gampad\/|clck\/|trackclick|go\.php|out\.php|redir(?:ect)?\.php)/i;
  const adQueryRe = /[?&](?:zoneid|z_id|clickid|click_id|subid|popunder|ad_id|adid|campaign_id|btag|aff_id|offer_id|lzcod)=/i;

  const originalOpen = window.open;
  let enabled = true;
  let pauseUntil = 0;
  let lastPopupAt = 0;

  window.addEventListener("donut-popup-policy", ({ detail }) => {
    if (!detail || typeof detail.enabled !== "boolean" || typeof detail.pauseUntil !== "number") return;
    enabled = detail.enabled && (typeof detail.ads === "boolean" ? detail.ads : true);
    pauseUntil = detail.pauseUntil;
  });

  function active() {
    return enabled && pauseUntil <= Date.now();
  }

  function siteDomain(hostname) {
    const parts = String(hostname || "").toLowerCase().split(".").filter(Boolean);
    return parts.length >= 2 ? parts.slice(-2).join(".") : hostname.toLowerCase();
  }

  function isSameSite(a, b) {
    const sa = siteDomain(a);
    const sb = siteDomain(b);
    return !!sa && sa === sb;
  }

  function looksLikePopunderFeatures(features) {
    const f = String(features || "").toLowerCase();
    if (!f) return false;
    const offscreen = /(?:left|top)\s*=\s*(?:-\d{2,}|[2-9]\d{3,})/.test(f);
    const tiny = /(?:width|height)\s*=\s*(?:[0-9]|[1-9]\d|1\d\d)(?:[,;\s]|$)/.test(f);
    return offscreen || tiny;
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

  function blockPopup(url, target, synthetic = false, features = "") {
    if (!active() || !createsNewContext(target)) return false;

    const rawUrl = String(url || "").trim();
    const isBlank = !rawUrl || /^about:blank$/i.test(rawUrl) || /^javascript:/i.test(rawUrl);

    if (isBlank) {
      if (strict || looksLikePopunderFeatures(features)) return true;
      return !isDonut && !navigator.userActivation?.isActive;
    }

    try {
      const destination = new URL(rawUrl, document.baseURI);
      if (!["http:", "https:"].includes(destination.protocol)) {
        return strict || /^data:/i.test(destination.protocol);
      }

      if (adHost.test(destination.hostname)) return true;
      if (adPathRe.test(destination.pathname) && !trustedPopupHost.test(destination.hostname)) return true;
      if (adQueryRe.test(destination.search) && !isSameSite(destination.hostname, host) && !trustedPopupHost.test(destination.hostname)) return true;

      if (trustedPopupHost.test(destination.hostname) || isSameSite(destination.hostname, host)) {
        return false;
      }

      if (strict) return true;
      if (looksLikePopunderFeatures(features)) return true;

      // Throttle rapid-fire multi-tab ad bursts from any non-trusted third party.
      const now = Date.now();
      if (now - lastPopupAt < 1500) return true;

      // Preserve genuine user-initiated external links, sign-ins, and payment windows.
      if (!navigator.userActivation?.isActive && (synthetic || !target || target === "_blank")) {
        return true;
      }
      lastPopupAt = now;
      return false;
    } catch {
      return strict;
    }
  }

  window.open = function (url, target, features) {
    return blockPopup(url, target, false, features) ? null : Reflect.apply(originalOpen, this, arguments);
  };

  // Block script-synthesized clicks AND transparent click-hijack anchor overlays.
  document.addEventListener("click", (event) => {
    if (!active()) return;
    const path = event.composedPath ? event.composedPath() : [event.target];
    const anchor = path.find((el) => el instanceof HTMLAnchorElement && el.hasAttribute("href"));
    const target = anchor?.getAttribute("target") || document.querySelector("base[target]")?.target;

    if (!event.isTrusted) {
      if (anchor && target && blockPopup(anchor.href, target, true)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }

    if (anchor && anchor.href) {
      try {
        const dest = new URL(anchor.href, document.baseURI);
        if (adHost.test(dest.hostname) || (adPathRe.test(dest.pathname) && !trustedPopupHost.test(dest.hostname) && !isSameSite(dest.hostname, host))) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        // Block invisible full-screen click-trap anchors layered over video players / content.
        if (!isDonut && target && createsNewContext(target) && !isSameSite(dest.hostname, host) && !trustedPopupHost.test(dest.hostname)) {
          const style = getComputedStyle(anchor);
          const rect = anchor.getBoundingClientRect();
          const coversScreen = rect.width >= window.innerWidth * 0.5 && rect.height >= window.innerHeight * 0.45;
          const invisible = parseFloat(style.opacity) <= 0.08 || (style.position === "fixed" && Number(style.zIndex) >= 999);
          if (coversScreen && invisible && !anchor.textContent.trim()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            anchor.remove();
          }
        }
      } catch {}
    }
  }, true);
})();
