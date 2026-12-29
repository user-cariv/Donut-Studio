// Donut Blocker - YouTube instant zero-spinner ad handler.
// Hides ad slots, dismisses enforcement modals, clicks Skip instantly, fast-forwards unskippable ads,
// and triggers clean instant video recovery if YouTube tries to stall on a black loading spinner.
(async () => {
  const s = await chrome.storage.local.get({ enabled: true, youtube: true, whitelist: [] });
  if (!s.enabled || !s.youtube) return;

  const host = location.hostname.replace(/^www\./, "");
  if ((s.whitelist || []).some((d) => host === d || host.endsWith("." + d))) return;

  const hide = [
    "#player-ads",
    "#masthead-ad",
    "ytd-ad-slot-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-banner-promo-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-promoted-sparkles-text-search-renderer",
    "ytd-display-ad-renderer",
    "ytd-companion-slot-renderer",
    "ytd-statement-banner-renderer",
    "ytd-action-companion-ad-renderer",
    "ytd-video-masthead-ad-v3-renderer",
    "ytd-primetime-promo-renderer",
    "ytd-search-pyv-renderer",
    "ytd-merch-shelf-renderer",
    "ytd-engagement-panel-section-list-renderer[target-id='engagement-panel-ads']",
    "ytd-reel-video-renderer:has(ytd-ad-slot-renderer)",
    "ytd-rich-item-renderer:has(ytd-ad-slot-renderer)",
    "ytd-rich-section-renderer:has(ytd-brand-video-shelf-renderer)",
    "ytd-brand-video-singleton-renderer",
    "ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer)",
    "ytd-player-legacy-desktop-watch-ads-renderer",
    "ytm-promoted-sparkles-web-renderer",
    "ytm-companion-slot-renderer",
    "ytm-ad-slot-renderer",
    "ad-slot-renderer",
    ".ytp-ad-overlay-container",
    ".ytp-ad-overlay-slot",
    ".ytp-ad-image-overlay",
    ".ytp-ad-text-overlay",
    ".ytp-ad-action-interstitial",
    ".ytp-suggested-action",
    "ytd-enforcement-message-view-model"
  ];
  const style = document.createElement("style");
  style.id = "donut-blocker-youtube";
  style.textContent = hide.join(",\n") + " { display: none !important; }";
  (document.head || document.documentElement).appendChild(style);

  const SKIP = [
    ".ytp-skip-ad-button",
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-ad-skip-button-container button",
    ".ytp-skip-ad-button__text",
    "button.ytp-ad-skip-button-modern",
    "[id^='skip-button'] button",
    ".ytp-ad-skip-button-slot button",
    ".videoAdUiSkipButton"
  ].join(", ");
  const CLOSE = ".ytp-ad-overlay-close-button, .ytp-ad-overlay-close-container, .ytp-ad-survey-answer-button";

  let saved = null;
  let adStallStarted = 0;

  function dismissEnforcementModal() {
    try {
      const enforcement = document.querySelector("ytd-enforcement-message-view-model");
      if (!enforcement) return;
      const dialog = enforcement.closest("tp-yt-paper-dialog");
      if (dialog) {
        const closeBtn = dialog.querySelector("#dismiss-button button, button[aria-label='Close']");
        if (closeBtn) closeBtn.click();
        dialog.remove();
      }
      document.querySelectorAll("tp-yt-iron-overlay-backdrop.opened").forEach((b) => b.remove());
      const video = document.querySelector(".html5-video-player video");
      if (video && video.paused) video.play().catch(() => {});
    } catch {}
  }

  function sweep() {
    const player = document.querySelector(".html5-video-player");
    const video = player && player.querySelector("video");
    if (player && video) {
      const adShowing =
        player.classList.contains("ad-showing") ||
        player.classList.contains("ad-interrupting") ||
        !!player.querySelector(".ytp-ad-player-overlay, .ytp-ad-player-overlay-layout, .ytp-ad-preview-container");

      if (adShowing) {
        if (!saved) saved = { muted: video.muted, rate: video.playbackRate > 4 ? 1 : video.playbackRate };
        video.muted = true;
        video.playbackRate = 16;

        // Immediately click any Skip button available
        document.querySelectorAll(SKIP).forEach((b) => { try { b.click(); } catch {} });

        if (video.readyState >= 1 && isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.05) {
          try { video.currentTime = video.duration; } catch {}
          if (video.paused) video.play().catch(() => {});
          adStallStarted = 0;
        } else {
          // Anti-spinner fix: if YouTube stalls black waiting on a blocked ad segment for >1.1s,
          // ask scriptlets.js (MAIN world) to cleanly reload the real pruned video stream.
          if (!adStallStarted) adStallStarted = Date.now();
          else if (Date.now() - adStallStarted > 1100) {
            adStallStarted = 0;
            window.dispatchEvent(new CustomEvent("donut-yt-unstall"));
          }
        }
      } else {
        adStallStarted = 0;
        if (saved) {
          video.muted = saved.muted;
          video.playbackRate = saved.rate > 4 ? 1 : saved.rate;
          saved = null;
          if (video.paused && !player.classList.contains("paused-mode")) {
            video.play().catch(() => {});
          }
        } else if (video.playbackRate >= 16) {
          video.playbackRate = 1;
        }
      }
    }

    document.querySelectorAll(CLOSE).forEach((b) => { try { b.click(); } catch {} });
    dismissEnforcementModal();
  }

  let queued = false;
  const obs = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sweep(); });
  });
  if (document.documentElement) {
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  setInterval(sweep, 60);
})();
