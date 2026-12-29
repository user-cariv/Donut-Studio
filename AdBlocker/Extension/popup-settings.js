(() => {
  const defaults = {
    enabled: true,
    ads: true,
    youtube: true,
    antiadblock: true,
    whitelist: [],
    pauseUntil: 0
  };
  let settings;

  function sendPolicy() {
    const host = location.hostname;
    const allowed = Array.isArray(settings.whitelist) &&
      settings.whitelist.some((domain) => host === domain || host.endsWith("." + domain));
    window.dispatchEvent(new CustomEvent("donut-popup-policy", {
      detail: {
        enabled: settings.enabled && !allowed,
        ads: settings.ads,
        youtube: settings.youtube,
        antiadblock: settings.antiadblock,
        pauseUntil: settings.pauseUntil
      }
    }));
  }

  chrome.storage.local.get(defaults).then((initial) => {
    settings = initial;
    sendPolicy();
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      for (const key of Object.keys(defaults)) {
        if (key in changes) settings[key] = changes[key].newValue ?? defaults[key];
      }
      sendPolicy();
    });
  });
})();
