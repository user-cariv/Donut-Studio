const checkButton = document.getElementById("check-update");
const downloadButton = document.getElementById("download-update");
const updateStatus = document.getElementById("update-status");
const versionLabel = chrome.runtime.getManifest().version;
document.getElementById("installed-version").textContent = "Extension v" + versionLabel;
let available;

function showUpdate(update) {
  available = update;
  document.getElementById("available-update").hidden = !update;
  if (!update) return;
  document.getElementById("update-title").textContent = "Version " + update.version + " available";
  document.getElementById("update-help").textContent = update.store
    ? "Reload the extension to apply the browser update."
    : "Extract the ZIP into the same extension folder, replace the old files, then click Reload extension.";
  downloadButton.hidden = !!update.store;
}

chrome.storage.local.get("extensionUpdate").then(data => showUpdate(data.extensionUpdate));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.extensionUpdate) showUpdate(changes.extensionUpdate.newValue);
});

checkButton.addEventListener("click", async () => {
  checkButton.disabled = true;
  updateStatus.textContent = "Checking…";
  try {
    const result = await chrome.runtime.sendMessage({ type: "check-extension" });
    if (!result || result.error) throw new Error();
    showUpdate(result.update);
    updateStatus.textContent = result.update ? "" : "You’re up to date.";
  } catch {
    updateStatus.textContent = "Couldn’t check for updates. Try again later.";
  } finally {
    checkButton.disabled = false;
  }
});

downloadButton.addEventListener("click", async () => {
  const update = available;
  if (!update || update.store) return;
  downloadButton.disabled = true;
  updateStatus.textContent = "Verifying download…";
  try {
    const url = "https://user-cariv.github.io/Donut-Studio/Donut%20Boost%20Chrome%20Extension.zip?v=" +
      encodeURIComponent(update.version);
    const response = await fetch(url, {
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error();
    const data = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    if (Array.from(hash, b => b.toString(16).padStart(2, "0")).join("") !== update.sha256)
      throw new Error();
    const link = document.createElement("a");
    link.download = "Donut Boost Chrome Extension " + update.version + ".zip";
    link.href = URL.createObjectURL(new Blob([data], { type: "application/zip" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    updateStatus.textContent = "Verified. Check your downloads for the ZIP.";
  } catch {
    updateStatus.textContent = "Download couldn’t be verified. Check for updates and retry.";
  } finally {
    downloadButton.disabled = false;
  }
});
