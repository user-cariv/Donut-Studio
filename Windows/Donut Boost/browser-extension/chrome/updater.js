const updateAlarm = "boost-extension-update";
const releaseSite = "https://user-cariv.github.io/Donut-Studio/";
const installedVersion = chrome.runtime.getManifest().version;
let checking;

function newerVersion(version) {
  if (typeof version !== "string" || !/^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){1,3}$/.test(version))
    throw new Error("Invalid version");
  const next = version.split(".").map(Number);
  const current = installedVersion.split(".").map(Number);
  if (next.some(n => n > 65535)) throw new Error("Invalid version");
  for (let i = 0; i < 4; i++) {
    const difference = (next[i] || 0) - (current[i] || 0);
    if (difference) return difference > 0;
  }
  return false;
}

async function findUpdate() {
  const self = await chrome.management.getSelf();
  let update = null;
  if (self.installType === "development") {
    const response = await fetch(releaseSite + "boost-version.json", {
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error("Update feed unavailable");
    const { extensionVersion: version, extensionSha256: sha256 } = await response.json();
    if (!/^[a-f0-9]{64}$/i.test(sha256)) throw new Error("Invalid checksum");
    if (newerVersion(version)) update = { version, sha256: sha256.toLowerCase() };
  } else {
    const result = await chrome.runtime.requestUpdateCheck();
    if (result.status === "throttled") throw new Error("Try again later");
    if (result.status === "update_available" && newerVersion(result.version))
      update = { version: result.version, store: true };
  }
  await chrome.storage.local.set({ extensionUpdate: update });
  await chrome.action.setBadgeText({ text: update ? "NEW" : "" });
  return update;
}

function checkExtension() {
  checking ??= findUpdate().finally(() => { checking = undefined; });
  return checking;
}

function startUpdateChecks() {
  chrome.alarms.create(updateAlarm, { periodInMinutes: 360 });
  checkExtension().catch(() => {}); // Keep the last successful result while offline.
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.remove("extensionUpdate");
  await chrome.action.setBadgeText({ text: "" });
  startUpdateChecks();
});
chrome.runtime.onStartup.addListener(startUpdateChecks);
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === updateAlarm) checkExtension().catch(() => {});
});
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || message?.type !== "check-extension") return;
  checkExtension().then(update => reply({ update }), () => reply({ error: true }));
  return true;
});
