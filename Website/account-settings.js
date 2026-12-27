(() => {
  const api = window.DonutAccount;
  const status = document.getElementById("account-settings-status");
  const guest = document.getElementById("account-settings-guest");
  const tabs = document.getElementById("account-settings-tabs");
  const profile = document.getElementById("account-settings-profile");
  const forms = [...profile.querySelectorAll("[data-profile-field]")];
  const signOut = document.getElementById("profile-sign-out");
  const signOutMessage = document.getElementById("profile-sign-out-message");
  const avatarPreview = document.getElementById("profile-avatar-preview");
  const avatarName = document.getElementById("profile-avatar-name");
  const avatarPresets = document.getElementById("profile-avatar-presets");
  const avatarFile = document.getElementById("profile-avatar-file");
  const avatarUpload = document.getElementById("profile-avatar-upload");
  const avatarReset = document.getElementById("profile-avatar-reset");
  const avatarForm = document.getElementById("profile-avatar-form");
  const avatarInput = document.getElementById("profile-avatar-input");
  const avatarMessage = document.getElementById("profile-avatar-message");
  const updates = { name: api.updateName, username: api.updateUsername, email: api.updateEmail };
  const values = {};

  const destinations = {
    "": "Donut Studio",
    "index.html": "Donut Studio",
    "games/": "Donut Games",
    "games.html": "Donut Games",
    "watch/": "Donut Watch",
    "watch.html": "Donut Watch",
    "convert/": "Donut Converts",
    "convert.html": "Donut Converts",
    "island/": "Donut Island",
    "island.html": "Donut Island",
    "boost/": "Donut Boosts",
    "boost.html": "Donut Boosts",
    "ad-blocker/": "Donut AdBlocker",
    "ad-blocker.html": "Donut AdBlocker",
    "attendance/": "Donut Attendance",
    "attendance.html": "Donut Attendance",
    "launcher/": "Donut Launcher",
    "launcher.html": "Donut Launcher",
    "admin/": "Donut Analytics",
    "analytics/": "Donut Analytics",
    "analytics.html": "Donut Analytics",
  };
  const fromParam = new URLSearchParams(location.search).get("from");
  const back = document.getElementById("account-settings-back");
  const homeHref = back.href;
  let returnHref = homeHref;
  let returnLabel = "Donut Studio";
  const home = new URL("./", document.baseURI);
  const candidates = [fromParam, document.referrer].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const returnUrl = new URL(candidate, home);
      if (returnUrl.origin !== home.origin || !returnUrl.pathname.startsWith(home.pathname)) continue;
      let route = returnUrl.pathname.slice(home.pathname.length);
      if (route.endsWith("/index.html")) route = route.slice(0, -10);
      else if (route === "index.html") route = "";
      if (route && !route.endsWith("/") && !route.endsWith(".html")) route += "/";
      if (Object.hasOwn(destinations, route) && route !== "account-settings/" && route !== "account-settings.html") {
        if (route !== "games/" && route !== "games.html") returnUrl.search = "";
        if (!/^#[\w-]+$/.test(returnUrl.hash) || returnUrl.hash === "#account") returnUrl.hash = "";
        returnHref = returnUrl.href;
        returnLabel = destinations[route];
        break;
      }
    } catch {
      // Try next candidate or fall back to homepage.
    }
  }
  back.href = returnHref;
  back.lastElementChild.textContent = "Back to " + returnLabel;
  for (const link of tabs.querySelectorAll("a")) {
    link.href = location.pathname + location.search + link.hash;
  }

  function renderSection() {
    if (location.hash === "#payments") {
      const dest = new URL("billing/", document.baseURI);
      if (fromParam) dest.searchParams.set("from", fromParam);
      window.location.replace(dest.href);
      return;
    }
    const user = api.getUser();
    tabs.hidden = !user;
    profile.hidden = !user;
    for (const link of tabs.querySelectorAll("a")) {
      link.setAttribute("aria-current", "page");
    }
  }

  function renderAvatarSection(user) {
    if (!avatarPreview || !user) return;
    const info = user.avatar || api.getAvatarInfo?.();
    if (!info) return;
    api.renderAvatarInto?.(avatarPreview, info);
    if (avatarName) avatarName.textContent = user.username || user.name || "Account";
    if (avatarInput && document.activeElement !== avatarInput) {
      avatarInput.value = info.kind === "emoji" ? info.emoji : ((info.isDefault || info.presetId) ? "" : info.raw);
    }
    if (avatarPresets) {
      const defSrc = new URL("default-avatar.png?v=1", document.baseURI).href;
      const presets = Array.isArray(api.AVATAR_PRESETS) ? api.AVATAR_PRESETS : [];
      const imagePresets = Array.isArray(api.AVATAR_IMAGE_PRESETS) ? api.AVATAR_IMAGE_PRESETS : [];
      const btns = [`<button type="button" class="account-logo-preset${info.isDefault ? " is-active" : ""}" data-logo-preset="default" title="Default Apple Memoji" aria-label="Default Apple Memoji"><img src="${defSrc}" alt=""></button>`];
      for (const preset of imagePresets) {
        const active = info.presetId === preset.id;
        const src = new URL(preset.src, document.baseURI).href;
        btns.push(`<button type="button" class="account-logo-preset${active ? " is-active" : ""}" data-logo-preset="preset:${preset.id}" title="${preset.label}" aria-label="${preset.label}"><img src="${src}" alt=""></button>`);
      }
      for (const em of presets) {
        const active = info.kind === "emoji" && info.emoji === em;
        btns.push(`<button type="button" class="account-logo-preset${active ? " is-active" : ""}" data-logo-preset="emoji:${em}" title="Use ${em}">${em}</button>`);
      }
      avatarPresets.innerHTML = btns.join("");
    }
  }

  function render() {
    const user = api.getUser();
    status.hidden = api.isReady();
    guest.hidden = !api.isReady() || Boolean(user);
    back.href = returnHref;
    back.lastElementChild.textContent = "Back to " + returnLabel;
    document.body.classList.toggle("account-guest-view", !guest.hidden);
    renderSection();
    renderAvatarSection(user);
    for (const form of forms) {
      const field = form.dataset.profileField;
      const input = form.elements[field];
      const value = user?.[field] || "";
      if (!user || input.value === (values[field] ?? "") || document.activeElement !== input) input.value = value;
      values[field] = value;
      const msg = form.querySelector(".account-message");
      if (!user) {
        msg.textContent = "";
        delete msg.dataset.pending;
      } else if (field === "email") {
        if (user.pendingEmail && (!msg.textContent || msg.dataset.pending === "1")) {
          msg.textContent = "Pending email change confirmation: " + user.pendingEmail;
          msg.dataset.kind = "";
          msg.dataset.pending = "1";
        } else if (!user.pendingEmail && msg.dataset.pending === "1") {
          msg.textContent = "";
          delete msg.dataset.pending;
        }
      }
    }
  }

  async function submit(button, message, action) {
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await action();
      message.textContent = result.message || "";
      message.dataset.kind = result.ok ? "" : "error";
    } catch {
      message.textContent = "Couldn’t connect. Try again.";
      message.dataset.kind = "error";
    } finally {
      button.disabled = false;
    }
  }

  for (const form of forms) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const field = form.dataset.profileField;
      submit(event.submitter || form.querySelector("button"), form.querySelector(".account-message"),
        () => updates[field](form.elements[field].value));
    });
  }
  avatarPresets?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-logo-preset]");
    if (!btn) return;
    submit(btn, avatarMessage, () => api.updateAvatar(btn.dataset.logoPreset || "default"));
  });
  avatarReset?.addEventListener("click", () => submit(avatarReset, avatarMessage, () => api.updateAvatar("default")));
  avatarUpload?.addEventListener("click", () => avatarFile?.click());
  avatarFile?.addEventListener("change", () => {
    const file = avatarFile.files?.[0];
    avatarFile.value = "";
    if (!file) return;
    submit(avatarUpload, avatarMessage, async () => {
      const dataUrl = await api.compressAvatarFile(file);
      return api.updateAvatar(dataUrl);
    });
  });
  avatarForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    submit(avatarForm.querySelector('button[type="submit"]'), avatarMessage, () => api.updateAvatar(avatarInput?.value || "default"));
  });
  signOut.addEventListener("click", () => submit(signOut, signOutMessage, api.signOut));
  window.addEventListener("donut-account-change", render);
  window.addEventListener("hashchange", renderSection);
  render();
})();
