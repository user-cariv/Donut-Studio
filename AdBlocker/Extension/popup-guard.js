(() => {
  const host = location.hostname;
  const isDonut = /(^|\.)(user-cariv\.github\.io|donutstudio\.|supabase\.co)$/i.test(host);
  const autoStrict = /(^|\.)(hdhub4u|movies4u|vegamovies|filmyzilla|filmywap|katmoviehd|bollyflix|pagalworld|mp4moviez|123movies|fmovies|solarmovie|putlocker|gogoanime|aniwatch|hianime|zoro|9anime|kissasian|dramacool|streameast|crackstreams|buffstreams|vipbox|cricfree|sportsurge)\.[a-z.]+$/i.test(host);

  const trustedPopupHost = /(^|\.)(google\.com|accounts\.google\.com|apple\.com|appleid\.apple\.com|microsoft\.com|login\.microsoftonline\.com|github\.com|gitlab\.com|discord\.com|twitter\.com|x\.com|facebook\.com|stripe\.com|paypal\.com|razorpay\.com|cashfree\.com|supabase\.co|user-cariv\.github\.io|youtube\.com|youtu\.be|netflix\.com|primevideo\.com|hotstar\.com)$/i;

  const adHost = /(^|\.)(araplhn\.org|bauval\.org|onclickads\.net|popads\.net|popcash\.net|onclickalgo\.com|onclckmn\.com|popunder\.net|popmyads\.com|propellerads\.com|adsterra\.com|adcash\.com|admaven\.com|ad-maven\.com|monetag\.com|hilltopads\.(?:net|com)|clickadu\.com|clickaine\.com|exoclick\.com|exosrv\.com|magsrv\.com|realsrv\.com|tsyndicate\.com|juicyads\.com|trafficjunky\.(?:net|com)|trafficstars\.com|plugrush\.com|ero-advertising\.com|adxpansion\.com|richads\.com|richpush\.co|evadav\.com|galaksion\.com|kadam\.net|yllix\.com|bidvertiser\.com|zeropark\.com|push\.house|mgid\.com|revcontent\.com|taboola\.com|outbrain\.com|adskeeper\.(?:com|co\.uk)|acscdn\.com|alwingulla\.com|a-ads\.com|bitmedia\.io|coinzilla\.com|cpmstar\.com|adcolony\.com|applovin\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adnxs\.com|adsrvr\.org|pubmatic\.com|rubiconproject\.com|openx\.net|criteo\.(?:com|net)|smartadserver\.com|infolinks\.com|brightfuturedev\.surf|desconintl\.com|nutaku\.net|chaturbate\.com|stripchat\.com|bongacams\.com|livejasmin\.com|bet365\.com|1xbet\.com|melbet\.com|parimatch\.com|stake\.com|bc\.game|mostbet\.com|onmarshtompor\.com|upgulpinon\.com|gloaphoo\.net|deloton\.com|xlivrdr\.com|twinrdsrv\.com|twinrdsyte\.com|myavlive\.com|betgorebysson\.club|daopush\.com|megapush\.com|notix\.io|propellerclick\.com|(?:effectivegatecpm|profitablecpmrate|profitableratecpm|highrevenuenetwork|revenuecpmgate|highperformanceformat|topcreativeformat|effectivecpmgate|profitabledisplaynetwork|highcpmgate|highcpmrevenuegate|topcpmgate|effectiveperformanceformat)\.com)$/i;

  const adPathRe = /\/(?:4\/[a-f0-9]{32}|(?:14|21|22)\/[a-f0-9]{32}|afu\.php|popunder(?:\.php|\.js)?|pop(?:\.php|_under)|onclick|clicktrack|directlink|interstitial|adserver\/|pagead\/|gampad\/|clck\/|trackclick|go\.php|out\.php|redir(?:ect)?\.php)/i;
  const adQueryRe = /[?&](?:zoneid|z_id|clickid|click_id|subid|popunder|ad_id|adid|campaign_id|btag|aff_id|offer_id|lzcod)=/i;

  const originalOpen = window.open;
  const origAnchorClick = HTMLAnchorElement.prototype.click;
  const origFormSubmit = HTMLFormElement.prototype.submit;

  let enabled = true;
  let userLocked = false;
  let pauseUntil = 0;
  let lastPopupAt = 0;

  window.addEventListener("donut-popup-policy", ({ detail }) => {
    if (!detail || typeof detail.enabled !== "boolean" || typeof detail.pauseUntil !== "number") return;
    enabled = detail.enabled && (typeof detail.ads === "boolean" ? detail.ads : true);
    if (typeof detail.lockTabs === "boolean") userLocked = detail.lockTabs;
    pauseUntil = detail.pauseUntil;
  });

  const active = () => enabled && pauseUntil <= Date.now();
  const isStrict = () => userLocked || autoStrict;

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

  // Player ad callbacks that freeze playback waiting for focus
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

  function isBlockedDestination(url, allowSameSite = true) {
    try {
      const dest = new URL(url, document.baseURI);
      if (!["http:", "https:"].includes(dest.protocol)) {
        return isStrict() || /^data:|^javascript:/i.test(dest.protocol);
      }
      if (adHost.test(dest.hostname)) return true;
      if (trustedPopupHost.test(dest.hostname)) return false;
      if (allowSameSite && isSameSite(dest.hostname, host)) return false;
      if (adPathRe.test(dest.pathname)) return true;
      if (adQueryRe.test(dest.search)) return true;
      return isStrict();
    } catch {
      return isStrict();
    }
  }

  function blockPopup(url, target, synthetic = false, features = "") {
    if (!active() || !createsNewContext(target)) return false;

    const rawUrl = String(url || "").trim();
    const isBlank = !rawUrl || /^about:blank$/i.test(rawUrl) || /^javascript:/i.test(rawUrl);
    if (isBlank) {
      if (isStrict() || looksLikePopunderFeatures(features)) return true;
      return !isDonut && !navigator.userActivation?.isActive;
    }

    if (isBlockedDestination(rawUrl, true)) return true;
    if (looksLikePopunderFeatures(features)) return true;

    const now = Date.now();
    if (now - lastPopupAt < 1500) {
      try {
        const dest = new URL(rawUrl, document.baseURI);
        if (!trustedPopupHost.test(dest.hostname) && !isSameSite(dest.hostname, host)) return true;
      } catch {}
    }

    if (!navigator.userActivation?.isActive && (synthetic || !target || target === "_blank")) {
      try {
        const dest = new URL(rawUrl, document.baseURI);
        if (!trustedPopupHost.test(dest.hostname) && !isSameSite(dest.hostname, host)) return true;
      } catch {}
    }
    lastPopupAt = now;
    return false;
  }

  // 1. window.open guard
  window.open = function (url, target, features) {
    return blockPopup(url, target, false, features) ? null : Reflect.apply(originalOpen, this, arguments);
  };

  // 2. Detached / programmatic <a>.click() guard (catches off-DOM popunder anchors!)
  HTMLAnchorElement.prototype.click = function () {
    if (active() && !isDonut) {
      const target = this.getAttribute("target") || document.querySelector("base[target]")?.target || "";
      const href = this.getAttribute("href") || this.href;
      if (href && (blockPopup(href, target || "_self", true) || (createsNewContext(target) && isBlockedDestination(href, true)))) {
        return;
      }
    }
    return Reflect.apply(origAnchorClick, this, arguments);
  };

  // 3. Hidden <form target="_blank"> auto-submit popunder guard
  HTMLFormElement.prototype.submit = function () {
    if (active() && !isDonut) {
      const target = this.getAttribute("target") || document.querySelector("base[target]")?.target || "";
      const action = this.getAttribute("action") || this.action || "";
      if (createsNewContext(target) && isBlockedDestination(action, true)) {
        return;
      }
    }
    return Reflect.apply(origFormSubmit, this, arguments);
  };

  document.addEventListener("submit", (event) => {
    if (!active() || isDonut) return;
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const target = event.submitter?.getAttribute?.("formtarget") || form.getAttribute("target") || document.querySelector("base[target]")?.target || "";
    const action = event.submitter?.getAttribute?.("formaction") || form.getAttribute("action") || form.action || "";
    if (createsNewContext(target) && isBlockedDestination(action, true)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  // 4. click / auxclick / mousedown / pointerdown ad-trap anchor guards
  function guardAnchorEvent(event, isPreClick = false) {
    if (!active()) return;
    const path = event.composedPath ? event.composedPath() : [event.target];
    const anchor = path.find((el) => el instanceof HTMLAnchorElement && el.hasAttribute("href"));
    if (!anchor) return;
    // Strip hidden hyperlink tracking pings (<a ping="...">) on real clicks
    if (anchor.hasAttribute("ping")) anchor.removeAttribute("ping");
    const target = anchor.getAttribute("target") || document.querySelector("base[target]")?.target || "";
    const href = anchor.href;

    if (!event.isTrusted) {
      if (target && blockPopup(href, target, true)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }

    if (href) {
      try {
        const dest = new URL(href, document.baseURI);
        const adHit = adHost.test(dest.hostname) || (adPathRe.test(dest.pathname) && !trustedPopupHost.test(dest.hostname) && !isSameSite(dest.hostname, host));
        const lockedCrossTab = userLocked && !isDonut && createsNewContext(target) && !trustedPopupHost.test(dest.hostname) && !isSameSite(dest.hostname, host);

        if (adHit || lockedCrossTab) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }

        // Neutralize invisible full-screen click-trap anchors over video players
        if (!isDonut && !isPreClick && target && createsNewContext(target) && !isSameSite(dest.hostname, host) && !trustedPopupHost.test(dest.hostname)) {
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
  }

  document.addEventListener("click", (e) => guardAnchorEvent(e, false), true);
  document.addEventListener("auxclick", (e) => guardAnchorEvent(e, true), true);
  document.addEventListener("mousedown", (e) => guardAnchorEvent(e, true), true);
  document.addEventListener("pointerdown", (e) => guardAnchorEvent(e, true), true);
})();
