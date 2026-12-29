// Donut Blocker - page cleanup: hides leftover ads, cookie banners, anti-adblock walls,
// social widgets, click-hijack overlays, filter-list selectors, and elements the user picked.
(async () => {
  const s = await chrome.storage.local.get({
    enabled: true, ads: true, trackers: true, cosmetic: true, cookies: true, antiadblock: true, social: false,
    whitelist: [], lockedSites: [], pauseUntil: 0, hidden: {}, lists: {}, listCosmetic: null
  });

  const host = location.hostname.replace(/^www\./, "");
  const isDonut = /(^|\.)(user-cariv\.github\.io|donutstudio\.)$/i.test(host) || location.pathname.startsWith("/Donut-Studio");
  const suffixes = [];
  const parts = host.split(".");
  for (let i = 0; i < Math.max(1, parts.length - 1); i++) suffixes.push(parts.slice(i).join("."));

  // Elements the user hid with the picker always apply on their site.
  const picked = [];
  for (const h of suffixes) if (s.hidden && s.hidden[h]) picked.push(...s.hidden[h]);

  const off =
    !s.enabled ||
    s.pauseUntil > Date.now() ||
    (s.whitelist || []).some((d) => host === d || host.endsWith("." + d));

  const BASE = [
    "ins.adsbygoogle", ".adsbygoogle", '[id^="google_ads_iframe"]', '[id^="div-gpt-ad"]',
    '[id*="google_ads"]', "[data-ad-slot]", "[data-google-query-id]", "[data-ad-unit]",
    "[data-ad-format]", "[data-ad-layout]", "[data-ad-client]", "[data-ad-region]",
    'iframe[src*="doubleclick.net"]', 'iframe[src*="googlesyndication.com"]', 'iframe[src*="adnxs.com"]',
    'iframe[src*="highperformanceformat.com"]', 'iframe[src*="effectivegatecpm.com"]',
    'iframe[src*="profitablecpmrate.com"]', 'iframe[src*="profitableratecpm.com"]',
    'iframe[src*="adsterra.com"]', 'iframe[src*="exosrv.com"]', 'iframe[src*="magsrv.com"]',
    'iframe[src*="tsyndicate.com"]', 'iframe[src*="juicyads.com"]', 'iframe[src*="popads.net"]',
    'iframe[src*="popcash.net"]', 'iframe[src*="propellerads.com"]', 'iframe[src*="hilltopads."]',
    'iframe[src*="clickadu.com"]', 'iframe[src*="adcash.com"]', 'iframe[src*="monetag.com"]',
    'iframe[src*="a-ads.com"]', 'iframe[src*="bitmedia.io"]', 'iframe[src*="coinzilla.com"]',
    'a[href*="doubleclick.net/"]', 'a[href*="googleadservices.com/pagead"]',
    'a[href*="effectivegatecpm.com"]', 'a[href*="profitablecpmrate.com"]',
    'a[href*="profitableratecpm.com"]', 'a[href*="highrevenuenetwork.com"]',
    'a[href*="revenuecpmgate.com"]', 'a[href*="popads.net"]', 'a[href*="popcash.net"]',
    'a[href*="adsterra.com"]', 'a[href*="hilltopads."]', 'a[href*="clickadu.com"]',
    'a[href*="monetag.com"]', 'a[href*="juicyads.com"]', 'a[href*="exoclick.com"]',
    '[data-ad-client][data-ad-format]', '[id^="adserver-banner-"]', '.ad-container iframe[src*="/ads/"]',
    '.ad-placement', '.ad-unit', '.advertisement-container', '.adsterra-banner', '.ad-wrapper[data-ad-id]',
    ".ad-slot", ".ad-banner", ".advert", ".sponsored-ad", ".ad-leaderboard", ".ad-sidebar",
    ".ad-sticky", ".sticky-ad", ".anchor-ad", ".floating-ad", ".interstitial-ad", ".ad-interstitial",
    ".ad-overlay", ".video-ad-overlay", ".preroll-ad", ".banner-ad", ".bottom-ad", ".top-ad",
    ".native-ad", ".native-ads", ".sponsored-content", ".promoted-content", ".sponsored-post",
    ".ad-break", ".ad-placeholder", ".ad-box", ".adbox", ".adsbox", ".ads-container", ".ad-frame",
    '[id^="ad-slot-"]', '[id^="ad_slot_"]', '[id^="ad-banner"]', '[id^="ad_banner"]',
    '[id^="sticky-ad"]', '[id^="floating-ad"]', '[id^="popunder"]', '[class*="popunder"]',
    '[id*="atContainer-"]', '[id^="container-"][data-banner]',
    "#taboola-below-article", '[id^="taboola-"]', ".taboola", ".trc_rbox_container",
    ".OUTBRAIN", ".outbrain-widget", ".ob-widget", ".mgbox", '[id^="ScriptRoot"]',
    '[id^="M"][id*="ScriptRoot"]', ".revcontent", '[id^="rcjsload_"]', ".zergnet-widget",
    ".adskeeper-widget", ".exoclick-banner", ".push-notification-prompt",
    '[id*="ad-slot"]', '[class*="ad-slot"]', '[id*="ad_banner"]', '[class*="ad_banner"]',
    '[id*="ad-wrapper"]', '[class*="ad-wrapper"]', '[id*="ad_iframe"]', '[class*="ad_iframe"]',
    '[data-testid*="ad-"]', '[aria-label="Advertisement"]', '[aria-label="Sponsored"]',
    'iframe[src*="/ads?"]', 'iframe[src*="/banner?"]', 'iframe[src*="/popunder"]',
    'a[target="_blank"][rel*="sponsored"]'
  ];

  const COOKIE = [
    "#onetrust-banner-sdk", "#onetrust-consent-sdk", ".onetrust-pc-dark-filter",
    "#CybotCookiebotDialog", "#CybotCookiebotDialogBodyUnderlay",
    ".cc-window", ".cc-banner", ".cc-revoke", "#cookie-banner", "#cookieBanner", ".cookie-banner",
    ".cookie-notice", "#cookie-notice", ".cookie-consent", "#cookie-consent", "#cookieConsent",
    "#cookie-law-info-bar", "#cmpbox", "#cmpwrapper", ".fc-consent-root", ".qc-cmp2-container",
    "#truste-consent-track", ".evidon-banner", ".osano-cm-window", "#didomi-host", "#usercentrics-root",
    ".termsfeed-com---nb", "#gdpr-cookie-notice", ".gdpr-banner", "#CookieBanner", ".cookie-popup",
    "#cookie-modal", ".cookie-modal", "#ez-cookie-dialog-wrapper", "#sp-cc", ".cky-consent-container",
    ".cmplz-cookiebanner", ".cli-bar-container", "#wt-cli-cookie-info-bar", ".borlabs-cookie",
    ".newsletter-popup", ".newsletter-modal", ".modal-newsletter", ".popup-newsletter",
    '[class*="newsletter-popup"]', '[id*="newsletter-popup"]'
  ];

  const AAB = [
    ".fc-ab-root", ".fc-dialog-overlay", '[id^="sp_message_container"]', ".adblock-wall",
    ".adblock-notice", "#adblock-notice", ".adblock-modal", "#adblockerPopup", ".ab-detected",
    ".adblock-overlay", "#adblock-overlay", ".adblock-popup", "#adblock-popup", ".adb-overlay",
    ".anti-adblock", "#anti-adblock", ".detect-adblock", '[id^="admiral-"]', '[class*="admiral-"]'
  ];

  const SOCIAL = [
    ".fb-like", ".fb-share-button", ".fb-page", ".twitter-share-button", ".twitter-follow-button",
    ".addthis_toolbox", ".a2a_kit", ".sharethis-inline-share-buttons",
    'iframe[src*="facebook.com/plugins"]', 'iframe[src*="platform.twitter.com"]'
  ];

  const sel = [];
  const excluded = new Set();
  if (!off) {
    if (s.cosmetic) {
      if (s.ads) sel.push(...BASE);
      if (s.ads && suffixes.includes("inxanitylabs.com")) {
        sel.push(".ix-banner-top", ".ix-banner-game");
      }
      const addCosmetic = lc => {
        if (!lc) return;
        if (Array.isArray(lc.generic)) sel.push(...lc.generic);
        for (const h of suffixes) {
          if (Array.isArray(lc.hosts?.[h])) sel.push(...lc.hosts[h]);
          if (Array.isArray(lc.exceptions?.[h])) {
            for (const ex of lc.exceptions[h]) excluded.add(ex);
          }
        }
      };
      if (s.ads && s.lists.easylist) addCosmetic(s.listCosmetic?.easylist);
      if (s.ads && s.lists.ublock) addCosmetic(s.listCosmetic?.ublock);
      if (s.trackers && s.lists.easyprivacy) addCosmetic(s.listCosmetic?.easyprivacy);
      if (s.cookies && s.lists.fanboy) addCosmetic(s.listCosmetic?.fanboy);
    }
    if (s.cookies) sel.push(...COOKIE);
    if (s.antiadblock) sel.push(...AAB);
    if (s.social) sel.push(...SOCIAL);
  }
  const filteredSel = sel.filter((x) => !excluded.has(x));
  filteredSel.push(...picked);

  if (filteredSel.length) {
    const style = document.createElement("style");
    style.id = "donut-blocker-cosmetic";
    // Selectors can come from downloaded lists or synced settings, so refuse anything that could break
    // out of the rule (braces, comments, line breaks) and inject other CSS.
    const safe = (x) => typeof x === "string" && x.length > 0 && x.length < 400 && !/[{}\r\n]|\/\*|\*\//.test(x);
    style.textContent = [...new Set(filteredSel.filter(safe))].map((x) => x + "{display:none!important}").join("\n");
    (document.head || document.documentElement).appendChild(style);
  }

  if (off) return;

  const isLocked = (s.lockedSites || []).some((d) => host === d || host.endsWith("." + d)) ||
    /(^|\.)(hdhub4u|movies4u|vegamovies|filmyzilla|filmywap|katmoviehd|bollyflix|pagalworld|mp4moviez|123movies|fmovies|solarmovie|putlocker|gogoanime|aniwatch|hianime|zoro|9anime|kissasian|dramacool|streameast|crackstreams|buffstreams|vipbox|cricfree|sportsurge)\.[a-z.]+$/i.test(host);

  const META_AD_RE = /(^|\.)(popads\.net|popcash\.net|propellerads\.com|adsterra\.com|adcash\.com|monetag\.com|hilltopads\.(?:net|com)|clickadu\.com|exoclick\.com|juicyads\.com|onclickads\.net|bauval\.org|araplhn\.org|effectivegatecpm\.com|profitablecpmrate\.com|profitableratecpm\.com|highrevenuenetwork\.com|revenuecpmgate\.com)$/i;

  function blockMetaRefresh() {
    if (isDonut || !s.ads) return;
    try {
      document.querySelectorAll('meta[http-equiv="refresh" i]').forEach((meta) => {
        const content = meta.getAttribute("content") || "";
        const m = content.match(/url\s*=\s*['"]?([^'">\s]+)/i);
        if (!m) return;
        const dest = new URL(m[1], document.baseURI);
        const same = dest.hostname.replace(/^www\./, "") === host;
        if (META_AD_RE.test(dest.hostname) || (isLocked && !same)) {
          meta.remove();
        }
      });
    } catch {}
  }

  // Kill invisible click-hijack overlays layered over video players / entire viewport.
  function sweepOverlays() {
    blockMetaRefresh();
    if (isDonut || !s.ads) return;
    try {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 300 || vh < 300) return;
      const scanRoot = (root) => {
        const nodes = root.querySelectorAll("div, a, section");
        for (const el of nodes) {
          if (el.shadowRoot) scanRoot(el.shadowRoot);
          if (el.dataset && el.dataset.donutChecked) continue;
          const st = getComputedStyle(el);
          if (st.position !== "fixed" && st.position !== "absolute") continue;
          const z = parseInt(st.zIndex, 10);
          if (!Number.isFinite(z) || z < 999) continue;
          const r = el.getBoundingClientRect();
          if (r.width < vw * 0.65 || r.height < vh * 0.55) continue;
          const bg = st.backgroundColor;
          const transparentBg = !bg || bg === "transparent" || /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)/.test(bg);
          const invisible = parseFloat(st.opacity) <= 0.05 || transparentBg;
          if (!invisible) continue;
          const hasRealUi = el.querySelector("input, textarea, select, button, video, form, [role='dialog']");
          if (hasRealUi) continue;
          const isEmptyTrap = !el.textContent.trim() && (el.tagName === "A" || !el.children.length);
          if (isEmptyTrap && st.pointerEvents !== "none") {
            if (el.dataset) el.dataset.donutChecked = "1";
            el.style.setProperty("display", "none", "important");
            el.style.setProperty("pointer-events", "none", "important");
          }
        }
      };
      scanRoot(document);
      // Safe procedural hiding for explicitly labeled ad/sponsored widgets & social promoted posts
      if (s.cosmetic) {
        const adCards = document.querySelectorAll('aside, [data-ad], [data-sponsored], div[class*="sponsored-"], div[class*="ad-card"]');
        for (const card of adCards) {
          if (card.dataset.donutAdChecked || card.children.length > 8) continue;
          const r = card.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || r.height > 480) continue;
          const txt = (card.textContent || "").trim();
          if (txt.length < 400 && /^(?:sponsored|advertisement|promoted)\b/i.test(txt)) {
            card.dataset.donutAdChecked = "1";
            card.style.setProperty("display", "none", "important");
          }
        }
        // Reddit, X/Twitter, LinkedIn & streaming feed promoted-post cleanup
        if (/(^|\.)reddit\.com$/i.test(host)) {
          document.querySelectorAll("shreddit-ad-post, .promotedlink, [data-testid='ad-post']").forEach((el) => {
            el.style.setProperty("display", "none", "important");
          });
        } else if (/(^|\.)(x\.com|twitter\.com)$/i.test(host)) {
          document.querySelectorAll("article[data-testid='tweet']").forEach((tweet) => {
            if (tweet.dataset.donutAdChecked) return;
            const spans = tweet.querySelectorAll("span");
            for (const sp of spans) {
              if (sp.textContent === "Ad" || sp.textContent === "Promoted") {
                tweet.dataset.donutAdChecked = "1";
                const cell = tweet.closest("[data-testid='cellInnerDiv']") || tweet;
                cell.style.setProperty("display", "none", "important");
                break;
              }
            }
          });
        } else if (/(^|\.)linkedin\.com$/i.test(host)) {
          document.querySelectorAll(".feed-shared-update-v2, .occludable-update").forEach((card) => {
            if (card.dataset.donutAdChecked) return;
            const sub = card.querySelector(".update-components-actor__sub-description, .feed-shared-actor__sub-description");
            if (sub && /\bPromoted\b/.test(sub.textContent || "")) {
              card.dataset.donutAdChecked = "1";
              card.style.setProperty("display", "none", "important");
            }
          });
        }
      }
    } catch {}
  }

  // Cookie walls and adblock walls often lock page scrolling; give it back.
  const REJECT = [
    "#onetrust-reject-all-handler",
    "#CybotCookiebotDialogBodyButtonDecline",
    "#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll",
    ".cky-btn-reject",
    ".cmplz-deny",
    'button[aria-label="Reject all"]',
    'button[aria-label="Decline all"]'
  ];
  const WALLS = [...(s.cookies ? COOKIE : []), ...(s.antiadblock ? AAB : [])].join(",");

  function unlockWalls() {
    try {
      if (s.cookies) {
        for (const r of REJECT) {
          const b = document.querySelector(r);
          if (b && b.offsetParent !== null) { b.click(); break; }
        }
      }
      if (WALLS && document.querySelector(WALLS) && !document.getElementById("donut-blocker-scroll")) {
        const st = document.createElement("style");
        st.id = "donut-blocker-scroll";
        st.textContent = "html,body{overflow:auto!important;position:static!important}";
        (document.head || document.documentElement).appendChild(st);
      }
    } catch {}
  }

  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    if (s.cookies || s.antiadblock) unlockWalls();
    sweepOverlays();
    if (tries >= 14) clearInterval(timer);
  }, 600);

  let rafPending = false;
  const obs = new MutationObserver(() => {
    if (rafPending) return;
    rafPending = true;
    setTimeout(() => {
      rafPending = false;
      sweepOverlays();
      if (s.antiadblock && WALLS && document.querySelector(WALLS)) unlockWalls();
    }, 350);
  });
  const startObs = () => {
    if (document.documentElement) obs.observe(document.documentElement, { childList: true, subtree: true });
  };
  startObs();
})();
