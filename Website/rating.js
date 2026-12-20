(() => {
  const {url, publishableKey} = window.DONUT_SUPABASE_CONFIG;
  const host = document.createElement("div");
  const footer = document.querySelector(".donut-footer");
  if (footer) footer.before(host);
  else document.querySelector("main").after(host);
  const root = host.attachShadow({mode:"open"});
  root.innerHTML = `
    <link rel="stylesheet" href="rating.css?v=1">
    <strong>Rate Donut</strong>
    <div role="group" aria-label="Your Donut rating"></div>
    <output>Loading ratings…</output>`;
  const group = root.querySelector("div");
  const status = root.querySelector("output");
  let voter, pending = false, queued = null;
  for (let i = 1; i <= 5; i++) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "☆";
    button.setAttribute("aria-label", "Rate Donut " + i + " out of 5");
    button.onclick = () => update(i);
    group.append(button);
  }
  async function update(stars = null) {
    if (pending) { if (stars) queued = stars; return; }
    pending = true;
    if (stars) group.setAttribute("aria-busy", "true");
    try {
      if (!voter) {
        voter = localStorage.getItem("donut-rating-id") || crypto.randomUUID();
        localStorage.setItem("donut-rating-id", voter);
      }
      const res = await fetch(url + "/rest/v1/rpc/donut_rating", {
        method:"POST", headers:{apikey:publishableKey, "Content-Type":"application/json"},
        body:JSON.stringify({p_voter:voter, p_stars:stars}), signal:AbortSignal.timeout(10000)
      });
      if (!res.ok) throw Error();
      const {votes, average, mine} = await res.json();
      status.textContent = votes ? `${average.toFixed(1)}/5 · ${votes.toLocaleString()} ${votes === 1 ? "rating" : "ratings"}` : "Be the first to rate Donut";
      Array.from(group.children).forEach((button,i) => {
        button.textContent = i < mine ? "★" : "☆";
        button.setAttribute("aria-pressed", String(i + 1 === mine));
      });
    } catch {
      status.textContent = stars ? "Could not save your rating. Try again." : "Ratings unavailable";
    } finally {
      pending = false;
      group.removeAttribute("aria-busy");
      if (queued) { const next = queued; queued = null; update(next); }
    }
  }
  const refresh = () => { if (!document.hidden) update(); };
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 30000);
  refresh();
})();