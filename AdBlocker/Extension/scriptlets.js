// Donut AdBlocker — Curated MV3 Scriptlets Engine (MAIN world, document_start)
// Defuses YouTube ad JSON payloads before the player reads them, sinks ad beacons,
// neutralizes common popunder/redirect timers, and hardens anti-adblock bypasses.
// Controlled by donut-popup-policy from popup-settings.js so pausing/whitelisting works live.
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

  // ---------- 1. YouTube JSON Pruner (uBOL / AdGuard-style ad payload stripping) ----------
  if (isYouTube) {
    const YT_AD_KEYS = ["adPlacements", "playerAds", "adSlots", "adBreakHeartbeatParams", "adParams"];
    const pruneObj = (obj, depth = 0) => {
      if (!obj || typeof obj !== "object" || depth > 5) return obj;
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
      return obj;
    };

    const origParse = JSON.parse;
    JSON.parse = function (...args) {
      const parsed = Reflect.apply(origParse, this, args);
      if (ytActive() && parsed && typeof parsed === "object") {
        try {
          if ("adPlacements" in parsed || "playerAds" in parsed || "adSlots" in parsed || "playerResponse" in parsed) {
            pruneObj(parsed);
          }
        } catch {}
      }
      return parsed;
    };

    if (typeof Response !== "undefined" && Response.prototype && Response.prototype.json) {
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

    // Intercept initial ytInitialPlayerResponse assignment so pre-roll never starts
    try {
      let _ytpr = window.ytInitialPlayerResponse;
      if (_ytpr && typeof _ytpr === "object") pruneObj(_ytpr);
      Object.defineProperty(window, "ytInitialPlayerResponse", {
        configurable: true,
        get: () => _ytpr,
        set: (val) => {
          if (ytActive() && val && typeof val === "object") {
            try { pruneObj(val); } catch {}
          }
          _ytpr = val;
        }
      });
    } catch {}
  }

  // ---------- 2. Silent Beacon & Telemetry Sink ----------
  const BEACON_BLOCK_RE = /(^|\.)(doubleclick\.net|googlesyndication\.com|google-analytics\.com|analytics\.google\.com|scorecardresearch\.com|quantserve\.com|hotjar\.(?:com|io)|clarity\.ms|bat\.bing\.com|mc\.yandex\.ru|taboola\.com|outbrain\.com|criteo\.(?:com|net)|popads\.net|popcash\.net|adsterra\.com|propellerads\.com|exoclick\.com|exosrv\.com|magsrv\.com|realsrv\.com|monetag\.com|hilltopads\.(?:net|com)|clickadu\.com|fpjs\.io|fullstory\.com|mouseflow\.com|mixpanel\.com|amplitude\.com|segment\.(?:io|com)|appsflyer\.com|singular\.net|branch\.io|adjust\.com)$/i;

  if (navigator.sendBeacon) {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url, data) {
      if (adActive()) {
        try {
          const u = new URL(String(url), document.baseURI);
          if (BEACON_BLOCK_RE.test(u.hostname) || /\/(?:pagead|api\/stats\/ads|ptracking|telemetry|collect\?v=2)\b/i.test(u.pathname + u.search)) {
            return true; // pretend sent so pages never retry or stall
          }
        } catch {}
      }
      return origBeacon(url, data);
    };
  }

  // ---------- 3. Targeted Popunder / Forced-Redirect Timer Defuser ----------
  const POPUNDER_CODE_RE = /(?:popunder|onclickads|effectivegatecpm|profitablecpmrate|profitableratecpm|highrevenuenetwork|revenuecpmgate|highperformanceformat|adsterra|propellerads|alwingulla|monetag|afu\.php|clickadu|hilltopads)/i;
  const origSetTimeout = window.setTimeout;
  window.setTimeout = function (fn, delay) {
    if (adActive() && typeof fn === "string" && POPUNDER_CODE_RE.test(fn)) {
      return 0;
    }
    return Reflect.apply(origSetTimeout, this, arguments);
  };

  // Block abusive "Leave site?" hijacks injected inside third-party ad frames (never suppresses real app edits)
  const inSubframe = window !== window.top;
  let userEditedForm = false;
  document.addEventListener("input", () => { userEditedForm = true; }, { capture: true, passive: true, once: true });
  const origAddEL = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (adActive() && inSubframe && this === window && type === "beforeunload" && !userEditedForm && !isDonut && !isYouTube) {
      return;
    }
    return Reflect.apply(origAddEL, this, arguments);
  };

  // ---------- 4. Anti-Adblock Constant Defusers (always lightweight) ----------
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
