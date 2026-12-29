// Donut AdBlocker — Curated Scriptlets & Ad-SDK Defuser Engine (MAIN world, document_start)
// Works in Chrome/Edge/Brave MV3 and Firefox MV2/MV3.
// Zero-delay YouTube ad stripping (prunes ytInitialPlayerResponse, JSON.parse, fetch, AND XHR
// BEFORE the player sees ads — eliminates YouTube's black spinning loader delay!),
// Google GPT/Prebid/APS/Taboola/ExoClick SDK stubs, beacon sink, and anti-scam guards.
(() => {
  const host = location.hostname.toLowerCase();
  const isYouTube = /(^|\.)youtube\.com$/i.test(host);
  const isDonut = /(^|\.)(user-cariv\.github\.io|donutstudio\.)$/i.test(host) || location.pathname.startsWith("/Donut-Studio");

  let enabled = true;
  let adsOn = true;
  let youtubeOn = true;
  let antiAdblockOn = true;
  let pauseUntil = 0;

  window.addEventListener("donut-popup-policy", ({ detail }) => {
    if (!detail) return;
    if (typeof detail.enabled === "boolean") enabled = detail.enabled;
    if (typeof detail.ads === "boolean") adsOn = detail.ads;
    if (typeof detail.youtube === "boolean") youtubeOn = detail.youtube;
    if (typeof detail.antiadblock === "boolean") antiAdblockOn = detail.antiadblock;
    if (typeof detail.pauseUntil === "number") pauseUntil = detail.pauseUntil;
  });

  const isActive = () => enabled && pauseUntil <= Date.now();
  const ytActive = () => isActive() && youtubeOn && isYouTube;
  const adActive = () => isActive() && adsOn && !isDonut;

  // Empty ad-break JSON so YouTube thinks "0 ads returned" in 0ms instead of stalling on a black spinner
  const YT_EMPTY_AD_JSON = '{"adSlots":[],"adPlacements":[],"playerAds":[],"playerAdsEnabled":false}';

  // ---------- 1. YouTube Zero-Delay Ad Pruner (ALL 5 payload paths) ----------
  if (isYouTube) {
    const YT_AD_KEYS = [
      "adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams",
      "adParams", "adBreakParams", "adSafetyReason", "adIntroRenderer"
    ];

    const pruneObj = (obj, depth = 0) => {
      if (!obj || typeof obj !== "object" || depth > 6) return obj;
      for (const k of YT_AD_KEYS) {
        if (k in obj) {
          if (Array.isArray(obj[k])) obj[k] = [];
          else delete obj[k];
        }
      }
      if (obj.playerResponse && typeof obj.playerResponse === "object") {
        pruneObj(obj.playerResponse, depth + 1);
      }
      if (obj.responseContext && typeof obj.responseContext === "object") {
        delete obj.responseContext.adSlots;
      }
      if (Array.isArray(obj.onResponseReceivedActions)) {
        obj.onResponseReceivedActions = obj.onResponseReceivedActions.filter(
          (a) => !a || !a.reloadContinuationItemsCommand?.continuationItems?.some?.((i) => i?.adSlotRenderer)
        );
      }
      return obj;
    };

    const pruneJsonString = (str) => {
      if (typeof str !== "string" || str.length < 30) return str;
      if (!str.includes("adPlacements") && !str.includes("playerAds") && !str.includes("adSlots")) return str;
      try {
        const parsed = origParse(str);
        if (parsed && typeof parsed === "object") {
          pruneObj(parsed);
          return JSON.stringify(parsed);
        }
      } catch {}
      return str;
    };

    // 1a. JSON.parse
    const origParse = JSON.parse;
    JSON.parse = function (...args) {
      const parsed = Reflect.apply(origParse, this, args);
      if (ytActive() && parsed && typeof parsed === "object") {
        try {
          if (
            "adPlacements" in parsed || "playerAds" in parsed ||
            "adSlots" in parsed || "playerResponse" in parsed
          ) {
            pruneObj(parsed);
          }
        } catch {}
      }
      return parsed;
    };

    // 1b. Response.prototype.json & Response.prototype.text (catches SPA /youtubei/v1/player)
    if (typeof Response !== "undefined" && Response.prototype) {
      if (Response.prototype.json) {
        const origRespJson = Response.prototype.json;
        Response.prototype.json = function () {
          return Reflect.apply(origRespJson, this, arguments).then((data) => {
            if (ytActive() && data && typeof data === "object") {
              try { pruneObj(data); } catch {}
            }
            return data;
          });
        };
      }
      if (Response.prototype.text) {
        const origRespText = Response.prototype.text;
        Response.prototype.text = function () {
          return Reflect.apply(origRespText, this, arguments).then((txt) => {
            if (ytActive() && typeof txt === "string") {
              return pruneJsonString(txt);
            }
            return txt;
          });
        };
      }
    }

    // 1c. ytInitialPlayerResponse & ytInitialData setters
    for (const globalKey of ["ytInitialPlayerResponse", "ytInitialData"]) {
      try {
        let val = window[globalKey];
        if (val && typeof val === "object") pruneObj(val);
        Object.defineProperty(window, globalKey, {
          configurable: true,
          get: () => val,
          set: (next) => {
            if (ytActive() && next && typeof next === "object") {
              try { pruneObj(next); } catch {}
            }
            val = next;
          }
        });
      } catch {}
    }

    // 1d. Anti-spinner recovery event from youtube.js (if YouTube still stalls on ad-showing > 1.1s)
    const recoveredVids = new Map();
    window.addEventListener("donut-yt-unstall", () => {
      if (!ytActive()) return;
      try {
        const vid = new URL(location.href).searchParams.get("v");
        if (!vid) return;
        const last = recoveredVids.get(vid) || 0;
        if (Date.now() - last < 8000) return; // never loop
        recoveredVids.set(vid, Date.now());
        const player = document.getElementById("movie_player");
        if (player && typeof player.loadVideoById === "function") {
          const cur = typeof player.getCurrentTime === "function" ? player.getCurrentTime() : 0;
          player.loadVideoById({ videoId: vid, startSeconds: cur > 1 ? cur : 0 });
        }
      } catch {}
    });
  }

  // ---------- 2. Silent Beacon, Ad-Fetch & XHR Probe Defuser (0ms instant replies) ----------
  const BEACON_BLOCK_RE = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|google-analytics\.com|analytics\.google\.com|scorecardresearch\.com|quantserve\.com|hotjar\.(?:com|io)|clarity\.ms|bat\.bing\.com|mc\.yandex\.ru|taboola\.com|outbrain\.com|criteo\.(?:com|net)|popads\.net|popcash\.net|adsterra\.com|propellerads\.com|exoclick\.com|exosrv\.com|magsrv\.com|realsrv\.com|monetag\.com|hilltopads\.(?:net|com)|clickadu\.com|fpjs\.io|fullstory\.com|mouseflow\.com|mixpanel\.com|amplitude\.com|segment\.(?:io|com)|appsflyer\.com|singular\.net|branch\.io|adjust\.com|omtrdc\.net|2o7\.net|eulerian\.net|demdex\.net|adobedc\.net|actonservice\.com|fathomdns\.com|intent\.ai|non\.io|t2o\.co|voodoo-ads\.io)$/i;
  const AD_PATH_RE = /\/(?:pagead\/|gampad\/|api\/stats\/ads|ptracking|youtubei\/v1\/player\/ad_break|get_midroll_info|telemetry\b|collect\?v=2|ads\/vast\.xml|vast\.xml)/i;

  const isYtAdProbe = (raw) => {
    if (!isYouTube) return false;
    try {
      const u = new URL(String(raw), document.baseURI);
      return /\/(?:api\/stats\/ads|ptracking|get_midroll_info|youtubei\/v1\/player\/ad_break|pagead\/)/i.test(u.pathname);
    } catch {
      return false;
    }
  };

  const isYtPlayerApi = (raw) => {
    if (!isYouTube) return false;
    try {
      const u = new URL(String(raw), document.baseURI);
      return /\/youtubei\/v1\/player(?:\?|$)/i.test(u.pathname + u.search) || u.pathname === "/youtubei/v1/player";
    } catch {
      return false;
    }
  };

  const isBlockedAdUrl = (raw) => {
    try {
      const u = new URL(String(raw), document.baseURI);
      if (BEACON_BLOCK_RE.test(u.hostname)) return true;
      if (isYtAdProbe(raw)) return true;
      if (u.hostname !== host && AD_PATH_RE.test(u.pathname + u.search)) return true;
    } catch {}
    return false;
  };

  if (navigator.sendBeacon) {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if ((adActive() || ytActive()) && isBlockedAdUrl(url)) return true;
      return origBeacon(url, data);
    };
  }

  // Instant 0ms empty JSON for fetch ad probes (stops YouTube retrying & spinning black!)
  if (typeof window.fetch === "function" && !isDonut) {
    const origFetch = window.fetch;
    window.fetch = function (input, init) {
      const url = typeof input === "string" ? input : (input && input.url) || "";
      if (url && ytActive() && isYtAdProbe(url)) {
        return Promise.resolve(new Response(YT_EMPTY_AD_JSON, {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }));
      }
      if (url && adActive() && isBlockedAdUrl(url)) {
        return Promise.resolve(new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }));
      }
      return Reflect.apply(origFetch, this, arguments);
    };
  }

  // Instant 0ms stub for XHR ad probes AND live pruning of YouTube /youtubei/v1/player XHR responses
  if (typeof XMLHttpRequest !== "undefined" && !isDonut) {
    const origXhrOpen = XMLHttpRequest.prototype.open;
    const origXhrSend = XMLHttpRequest.prototype.send;
    const origRespTextDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "responseText");
    const origRespDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "response");

    XMLHttpRequest.prototype.open = function (method, url) {
      const u = String(url || "");
      try {
        this.__donutYtAd = ytActive() && isYtAdProbe(u);
        this.__donutYtPlayer = ytActive() && isYtPlayerApi(u);
        this.__donutBlocked = this.__donutYtAd || (adActive() && isBlockedAdUrl(u));
      } catch {
        this.__donutYtAd = false;
        this.__donutYtPlayer = false;
        this.__donutBlocked = false;
      }
      return Reflect.apply(origXhrOpen, this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
      if (this.__donutBlocked) {
        const body = this.__donutYtAd ? YT_EMPTY_AD_JSON : "{}";
        try {
          Object.defineProperty(this, "readyState", { value: 4, configurable: true });
          Object.defineProperty(this, "status", { value: 200, configurable: true });
          Object.defineProperty(this, "responseText", { value: body, configurable: true });
          Object.defineProperty(this, "response", { value: body, configurable: true });
          setTimeout(() => {
            try { this.dispatchEvent(new Event("readystatechange")); this.dispatchEvent(new Event("load")); this.dispatchEvent(new Event("loadend")); } catch {}
          }, 0);
        } catch {}
        return;
      }
      return Reflect.apply(origXhrSend, this, arguments);
    };

    // Prune real YouTube /youtubei/v1/player XHR payloads before the video player parses them
    if (isYouTube && origRespTextDesc?.get) {
      Object.defineProperty(XMLHttpRequest.prototype, "responseText", {
        configurable: true,
        get() {
          const val = origRespTextDesc.get.call(this);
          if (this.__donutYtPlayer && typeof val === "string") {
            return pruneJsonString(val);
          }
          return val;
        }
      });
    }
    if (isYouTube && origRespDesc?.get) {
      Object.defineProperty(XMLHttpRequest.prototype, "response", {
        configurable: true,
        get() {
          const val = origRespDesc.get.call(this);
          if (this.__donutYtPlayer) {
            if (typeof val === "string") return pruneJsonString(val);
            if (val && typeof val === "object") {
              try {
                if ("adPlacements" in val || "playerAds" in val || "adSlots" in val) {
                  val.adPlacements = [];
                  val.playerAds = [];
                  delete val.adSlots;
                }
              } catch {}
            }
          }
          return val;
        }
      });
    }
  }

  // Block fake "Your PC is infected! Click OK!" alert/confirm/prompt spam & pointer-lock hijacks in ad subframes
  if (window !== window.top && !isDonut && !isYouTube) {
    for (const fn of ["alert", "confirm", "prompt"]) {
      const orig = window[fn];
      if (typeof orig === "function") {
        window[fn] = function () {
          if (adActive()) return fn === "confirm" ? false : undefined;
          return Reflect.apply(orig, this, arguments);
        };
      }
    }
    if (Element.prototype.requestPointerLock) {
      const origPL = Element.prototype.requestPointerLock;
      Element.prototype.requestPointerLock = function () {
        if (adActive() && !navigator.userActivation?.isActive) return;
        return Reflect.apply(origPL, this, arguments);
      };
    }
  }

  // ---------- 3. Common Ad-SDK No-Op Stubs (GPT, Prebid, Amazon APS, Taboola, ExoClick, Adsterra) ----------
  if (!isDonut) {
    try {
      const noop = () => {};
      const noopChain = function () { return this; };
      if (!window._taboola) window._taboola = { push: noop };
      if (!window.ExoLoader) window.ExoLoader = { addZone: noop, serve: noop, push: noop };
      if (!window.apstag) window.apstag = { init: noop, fetchBids: (cfg, cb) => { if (typeof cb === "function") cb([]); }, setDisplayBids: noop, targetingKeys: () => [] };
      if (!window.pbjs) window.pbjs = { que: { push: noop }, cmd: { push: noop }, requestBids: (o) => { if (o && typeof o.bidsBackHandler === "function") o.bidsBackHandler({}); }, setConfig: noop, addAdUnits: noop };
      if (!window.googletag) {
        const pubadsObj = {
          enableSingleRequest: noopChain, collapseEmptyDivs: noopChain, setTargeting: noopChain,
          addEventListener: noopChain, refresh: noop, disableInitialLoad: noop, enableServices: noop, getSlots: () => []
        };
        window.googletag = {
          apiReady: true,
          cmd: { push: (fn) => { try { if (typeof fn === "function") setTimeout(fn, 0); } catch {} } },
          pubads: () => pubadsObj,
          defineSlot: () => ({ addService: noopChain, setTargeting: noopChain, setCollapseEmptyDiv: noopChain, defineSizeMapping: noopChain }),
          defineOutOfPageSlot: () => ({ addService: noopChain, setTargeting: noopChain }),
          sizeMapping: () => ({ addSize: noopChain, build: () => [] }),
          enableServices: noop, display: noop, destroySlots: noop
        };
      }
      if (!("atOptions" in window)) {
        Object.defineProperty(window, "atOptions", { configurable: true, get: () => (adActive() ? {} : undefined), set: () => {} });
      }
    } catch {}
  }

  // ---------- 4. Targeted Popunder / Forced-Redirect Timer Defuser ----------
  const POPUNDER_CODE_RE = /(?:popunder|onclickads|effectivegatecpm|profitablecpmrate|profitableratecpm|highrevenuenetwork|revenuecpmgate|highperformanceformat|adsterra|propellerads|alwingulla|monetag|afu\.php|clickadu|hilltopads)/i;
  const origSetTimeout = window.setTimeout;
  window.setTimeout = function (fn, delay) {
    if (adActive() && typeof fn === "string" && POPUNDER_CODE_RE.test(fn)) return 0;
    return Reflect.apply(origSetTimeout, this, arguments);
  };

  // Block abusive "Leave site?" hijacks inside third-party ad subframes
  const inSubframe = window !== window.top;
  let userEditedForm = false;
  document.addEventListener("input", () => { userEditedForm = true; }, { capture: true, passive: true, once: true });
  const origAddEL = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (adActive() && inSubframe && this === window && type === "beforeunload" && !userEditedForm && !isDonut && !isYouTube) return;
    return Reflect.apply(origAddEL, this, arguments);
  };

  // ---------- 5. Anti-Adblock Constant Defusers ----------
  if (antiAdblockOn) {
    const safeConst = (name, val) => {
      try {
        if (name in window) return;
        Object.defineProperty(window, name, {
          configurable: true,
          get: () => (isActive() && antiAdblockOn ? val : undefined),
          set: () => {}
        });
      } catch {}
    };
    safeConst("canRunAds", true);
    safeConst("noAdBlock", true);
    safeConst("isAdBlockActive", false);
    safeConst("adsBlocked", false);
  }
})();
