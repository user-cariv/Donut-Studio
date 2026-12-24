(() => {
  const api = window.DonutAccount;
  const status = document.getElementById("account-settings-status");
  const guest = document.getElementById("account-settings-guest");
  const tabs = document.getElementById("account-settings-tabs");
  const profile = document.getElementById("account-settings-profile");
  const payments = document.getElementById("account-settings-payments");
  const forms = [...profile.querySelectorAll("[data-profile-field]")];
  const signOut = document.getElementById("profile-sign-out");
  const signOutMessage = document.getElementById("profile-sign-out-message");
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
    const user = api.getUser();
    const section = location.hash === "#payments" ? "#payments" : "#profile";
    tabs.hidden = !user;
    profile.hidden = !user || section !== "#profile";
    payments.hidden = !user || section !== "#payments";
    for (const link of tabs.querySelectorAll("a")) {
      if (link.hash === section) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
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
  signOut.addEventListener("click", () => submit(signOut, signOutMessage, api.signOut));
  window.addEventListener("donut-account-change", render);
  window.addEventListener("hashchange", renderSection);
  render();
})();
