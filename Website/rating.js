(() => {
  const {url, publishableKey} = window.DONUT_SUPABASE_CONFIG;
  function mount(host, label = "Rate Donut") {
    if (!host || host.dataset.ratingMounted) return;
    host.dataset.ratingMounted = "true";
    if (label === "Rate Donut Watch" || label === "Rate Donut Games") host.dataset.ratingTheme = "watch";
    const root = host.attachShadow({mode:"open"});
    root.innerHTML = `<link rel="stylesheet" href="rating.css?v=8"><strong></strong><div role="group"></div><output>Loading ratings…</output>`;
    const title = root.querySelector("strong");
    const group = root.querySelector("div");
    const status = root.querySelector("output");
    title.textContent = label;
    group.setAttribute("aria-label", `Your ${label.replace(/^Rate /, "")} rating`);
    let pending = false, queued = null, currentMine = 0, refreshAfterPending = false;
    for (let i = 1; i <= 5; i++) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "☆";
      button.setAttribute("aria-label", `Rate ${label.replace(/^Rate /, "")} ${i} out of 5`);
      button.onclick = () => update(i);
      group.append(button);
    }
    async function update(stars = null) {
      if (pending) {
        if (stars) queued = stars;
        else refreshAfterPending = true;
        return;
      }
      pending = true;
      if (stars) group.setAttribute("aria-busy", "true");
      try {
        // Signed-in ratings follow the Donut account across devices and products.
        const accountId = window.DonutAccount?.getUserId?.();
        const voter = accountId || localStorage.getItem("donut-rating-id") || crypto.randomUUID();
        if (!accountId) localStorage.setItem("donut-rating-id", voter);
        const res = await fetch(url + "/rest/v1/rpc/donut_rating", {
          method:"POST", headers:{apikey:publishableKey, "Content-Type":"application/json"},
          body:JSON.stringify({p_voter:voter, p_stars:stars}), signal:AbortSignal.timeout(10000)
        });
        if (!res.ok) throw Error();
        const {votes, average, mine} = await res.json();
        currentMine = mine;
        status.textContent = votes ? `${average.toFixed(1)}/5 · ${votes.toLocaleString()} ${votes === 1 ? "rating" : "ratings"}` : `Be the first to rate ${label.replace(/^Rate /, "")}`;
        Array.from(group.children).forEach((button,i) => {
          button.textContent = i < mine ? "★" : "☆";
          button.setAttribute("aria-pressed", String(i + 1 === mine));
        });
      } catch {
        status.textContent = stars ? "Could not save your rating. Try again." : "Ratings unavailable";
      } finally {
        pending = false;
        group.removeAttribute("aria-busy");
        if (refreshAfterPending) {
          refreshAfterPending = false;
          const next = queued || currentMine || null;
          queued = null;
          update(next);
        } else if (queued) { const next = queued; queued = null; update(next); }
      }
    }
    const refresh = () => {
      if (!host.isConnected) {
        document.removeEventListener("visibilitychange", refresh);
        window.removeEventListener("donut-account-change", accountChanged);
        return;
      }
      if (!document.hidden) update();
    };
    const accountChanged = () => { if (host.isConnected) update(currentMine || null); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("donut-account-change", accountChanged);
    const timer = setInterval(() => {
      if (!host.isConnected) {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refresh);
        window.removeEventListener("donut-account-change", accountChanged);
      }
      else refresh();
    }, 30000);
    refresh();
  }
  window.mountDonutRating = mount;
  if (document.body.dataset.analyticsProduct !== "watch") {
    const host = document.createElement("div");
    const footer = document.querySelector(".donut-footer, .site-foot");
    if (footer) footer.before(host);
    else document.querySelector("main")?.after(host);
    mount(host, document.body.dataset.analyticsProduct === "games" ? "Rate Donut Games" : "Rate Donut");
  }
})();
