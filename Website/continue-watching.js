(() => {
  "use strict";

  const STORE_PREFIX = "donut_watch_u_v3";
  const SECTIONS = ["Anime", "Comics & Manga", "Cinema", "Cartoons", "Sports"];
  const secId = sec => sec === "Comics & Manga" ? "comics" : sec.toLowerCase();
  const PLAY_SVG = '<svg width="15" height="17" viewBox="7 4.5 13 15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const LEFT_SVG = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg>';
  const RIGHT_SVG = '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 5 7 7-7 7"/></svg>';
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let catalogIndex = new Map();
  let rawEntries = [];
  let loadedCatalogs = false;

  function getUid() {
    const uid = window.DonutAccount?.getUserId?.();
    if (uid) return uid;
    const u = window.DonutAccount?.getUser?.();
    return u ? (u.id || u.email || u.username || u.name || null) : null;
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function readLocalStore(uid) {
    if (!uid) return null;
    try { return JSON.parse(localStorage.getItem(`${STORE_PREFIX}_${uid}`) || "null"); } catch { return null; }
  }

  function mergeEntries(a, b, deletedMap) {
    const del = deletedMap || {};
    const map = new Map();
    for (const it of [...(a || []), ...(b || [])]) {
      if (!it) continue;
      const key = it.k || (it.id !== undefined ? `id:${it.id}` : "");
      if (!key) continue;
      const ts = Number(it.at || 0);
      if (del[key] && Number(del[key]) >= ts) continue;
      const prev = map.get(key);
      if (!prev || ts >= Number(prev.at || 0)) map.set(key, it);
    }
    return [...map.values()].sort((x, y) => Number(y.at || 0) - Number(x.at || 0));
  }

  function readDeletedMap(uid) {
    const local = readLocalStore(uid);
    const lDel = (local && typeof local.cwDeleted === "object" && local.cwDeleted) ? local.cwDeleted : {};
    const rDel = (window.DonutAccount?.getPreferences?.()?.watchCwDeleted && typeof window.DonutAccount.getPreferences().watchCwDeleted === "object")
      ? window.DonutAccount.getPreferences().watchCwDeleted
      : {};
    const out = { ...lDel };
    for (const [k, v] of Object.entries(rDel)) {
      if (Number(v || 0) > Number(out[k] || 0)) out[k] = Number(v || 0);
    }
    return out;
  }

  function loadAllEntries() {
    const uid = getUid();
    if (!uid) return [];
    const local = readLocalStore(uid);
    const localList = Array.isArray(local?.continueWatching) ? local.continueWatching : [];
    const remoteList = Array.isArray(window.DonutAccount?.getPreferences?.()?.watchContinueWatching)
      ? window.DonutAccount.getPreferences().watchContinueWatching
      : [];
    return mergeEntries(localList, remoteList, readDeletedMap(uid));
  }

  function removeEntry(key) {
    const uid = getUid();
    if (!uid || !key) return;
    const now = Date.now();
    const local = readLocalStore(uid) || {};
    local.continueWatching = (Array.isArray(local.continueWatching) ? local.continueWatching : [])
      .filter(it => (it.k || `id:${it.id}`) !== key);
    local.cwDeleted = { ...(local.cwDeleted || {}), [key]: now };
    try { localStorage.setItem(`${STORE_PREFIX}_${uid}`, JSON.stringify(local)); } catch {}
    const remotePrefs = window.DonutAccount?.getPreferences?.() || {};
    const nextRemote = (Array.isArray(remotePrefs.watchContinueWatching) ? remotePrefs.watchContinueWatching : [])
      .filter(it => (it.k || `id:${it.id}`) !== key);
    const nextDel = { ...(remotePrefs.watchCwDeleted || {}), [key]: now };
    window.DonutAccount?.savePreferences?.({ watchContinueWatching: nextRemote, watchCwDeleted: nextDel });
    rawEntries = rawEntries.filter(it => (it.k || `id:${it.id}`) !== key);
    render();
  }

  function indexCatalogs(anime, cinema, cartoons, highlights, f1Data, comicsData) {
    const map = new Map();
    for (const x of (comicsData?.items || [])) {
      if (x?.cmId) map.set(`cm:${x.cmId}`, {
        section: "Comics & Manga",
        t: x.t || "Comics & Manga",
        p: x.p || x.art || "",
        badge: x.sub === "Manga" ? "MANGA" : "COMICS",
        isMovie: true,
        isComic: true,
        n: Number(x.n || 0)
      });
    }
    for (const x of (anime || [])) {
      if (x?.aid) map.set(`aid:${x.aid}`, {
        section: "Anime",
        t: x.t || x.n || "Anime",
        p: x.poster || x.p || x.art || "",
        badge: x.k === "Movie" ? "ANIME MOVIE" : "ANIME",
        isMovie: x.k === "Movie"
      });
    }
    for (const x of (cinema || [])) {
      if (x?.tmdb) map.set(`tmdb:${x.tmdbType === "tv" ? "tv" : "movie"}:${x.tmdb}`, {
        section: "Cinema",
        t: x.n || x.t || "Cinema",
        p: x.p || x.poster || x.backdrop || "",
        badge: (x.sub || (x.tmdbType === "tv" ? "WEB SERIES" : "MOVIE")).toUpperCase(),
        isMovie: x.tmdbType !== "tv"
      });
    }
    for (const x of (cartoons || [])) {
      if (x?.tmdb) map.set(`tmdb:${x.tmdbType === "tv" ? "tv" : "movie"}:${x.tmdb}`, {
        section: "Cartoons",
        t: x.n || x.t || "Cartoon",
        p: x.p || x.poster || x.backdrop || "",
        badge: x.tmdbType === "tv" ? "CARTOON" : "CARTOON MOVIE",
        isMovie: x.tmdbType !== "tv"
      });
    }
    for (const x of (highlights || [])) {
      if (x?.id) map.set(`sp:hl-${x.id}`, {
        section: "Sports",
        t: x.t || "Match Highlights",
        p: x.p || `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`,
        badge: "HIGHLIGHTS",
        isMovie: true,
        isSport: true
      });
    }
    for (const x of (f1Data?.replays || [])) {
      if (x?.id) map.set(`sp:hl-${x.id}`, {
        section: "Sports",
        t: x.t || "F1 Replay",
        p: x.p || `https://i.ytimg.com/vi/${x.id}/hqdefault.jpg`,
        badge: "F1 REPLAY",
        isMovie: true,
        isSport: true
      });
    }
    catalogIndex = map;
  }

  function resolveEntry(raw) {
    const k = String(raw.k || "");
    const found = k ? catalogIndex.get(k) : null;
    if (found) {
      return {
        k,
        section: found.section,
        t: found.t,
        p: found.p,
        badge: found.badge,
        n: Number(found.n || 0),
        isMovie: found.isMovie,
        ep: Number(raw.ep || 1),
        season: Number(raw.season || 1),
        tSec: Math.max(0, Number(raw.t || 0)),
        pct: Math.max(1, Math.min(99, Number(raw.pct || 1))),
        left: raw.left || `${Math.max(1, Number(raw.pct || 1))}%`
      };
    }
    if (raw.sec && SECTIONS.includes(raw.sec)) {
      return {
        k,
        section: raw.sec,
        t: raw.title || "Resume Title",
        p: raw.img || "",
        badge: raw.sec.toUpperCase(),
        isMovie: Boolean(raw.isMovie),
        ep: Number(raw.ep || 1),
        season: Number(raw.season || 1),
        tSec: Math.max(0, Number(raw.t || 0)),
        pct: Math.max(1, Math.min(99, Number(raw.pct || 1))),
        left: raw.left || `${Math.max(1, Number(raw.pct || 1))}%`
      };
    }
    return null;
  }

  function watchResumeUrl(it) {
    const base = new URL("watch/", document.baseURI);
    base.searchParams.set("resume", it.k);
    base.searchParams.set("se", String(it.season));
    base.searchParams.set("ep", String(it.ep));
    if (it.tSec > 0) base.searchParams.set("t", String(Math.floor(it.tSec)));
    base.hash = secId(it.section);
    return base.href;
  }

  function updateCounts(counts) {
    SECTIONS.forEach(sec => {
      const el = document.querySelector(`[data-count="${sec}"]`);
      if (el) el.textContent = String(counts[sec] || 0);
    });
  }

  function initRowArrows(root) {
    root.querySelectorAll(".cw-row-wrap").forEach(wrap => {
      const row = wrap.querySelector(".cw-row");
      if (!row) return;
      const sync = () => {
        wrap.classList.toggle("no-overflow", row.scrollWidth <= row.clientWidth + 6);
      };
      wrap.querySelectorAll(".cw-arrow").forEach(btn => {
        btn.addEventListener("click", () => {
          const dir = Number(btn.dataset.dir || 1);
          row.scrollBy({ left: dir * Math.max(300, row.clientWidth * 0.8), behavior: document.body.classList.contains("tv-mode") ? "auto" : "smooth" });
        });
      });
      requestAnimationFrame(sync);
      setTimeout(sync, 250);
    });
  }

  function render() {
    const host = document.getElementById("cw-content");
    if (!host) return;
    const uid = getUid();
    const counts = { Anime: 0, "Comics & Manga": 0, Cinema: 0, Cartoons: 0, Sports: 0 };

    if (!uid) {
      updateCounts(counts);
      host.innerHTML = `<div class="cw-empty"><h2>Sign in to see Continue Watching</h2><p>Your Anime, Comics &amp; Manga, Cinema, Cartoons, and Sports progress syncs automatically across Phone, Desktop, and Smart TV.</p><button type="button" class="cw-btn" id="cw-signin-btn">Sign In →</button></div>`;
      document.getElementById("cw-signin-btn")?.addEventListener("click", () => window.DonutAccount?.open?.("signin"));
      return;
    }

    const hydrated = rawEntries.map(resolveEntry).filter(Boolean);
    const bySection = { Anime: [], "Comics & Manga": [], Cinema: [], Cartoons: [], Sports: [] };
    for (const it of hydrated) {
      if (bySection[it.section]) bySection[it.section].push(it);
    }
    SECTIONS.forEach(s => { counts[s] = bySection[s].length; });
    updateCounts(counts);

    host.innerHTML = SECTIONS.map(sec => {
      const list = bySection[sec];
      const isSport = sec === "Sports";
      const isComic = sec === "Comics & Manga";
      const sid = secId(sec);
      const exploreUrl = new URL("watch/", document.baseURI);
      exploreUrl.hash = sid;
      const head = `<div class="cw-sec-head"><div class="cw-sec-title"><h2>${sec}</h2><span class="cw-sec-sub">${list.length ? `${list.length} title${list.length > 1 ? "s" : ""} · Pick up where you left off` : "Nothing started yet"}</span></div><a class="cw-sec-link" href="${esc(exploreUrl.href)}">Explore ${sec} →</a></div>`;

      if (!list.length) {
        return `<section class="cw-section" id="sec-${sid}">${head}<div class="cw-empty-row"><div><strong>No ${sec} in Continue Watching yet</strong>${loadedCatalogs ? "" : " — loading synced history…"}</div><a class="cw-btn" href="${esc(exploreUrl.href)}">Browse ${sec}</a></div></section>`;
      }

      const cards = list.map(it => {
        const sub = isSport
          ? `Sports · ${it.left}`
          : isComic
            ? `${it.badge || "READ"}`
            : (it.isMovie ? `Movie${it.tSec > 5 ? ` · At ${fmtTime(it.tSec)}` : ""}` : `S${it.season} · E${it.ep}${it.tSec > 5 ? ` · At ${fmtTime(it.tSec)}` : ""}`);
        const img = it.p ? `<img src="${esc(it.p)}" alt="${esc(it.t)}" loading="lazy" decoding="async">` : "";
        const bCls = `is-${sid}`;
        return `<article class="cw-item${isSport ? " is-sport" : ""}">`
          + `<button type="button" class="cw-remove" data-remove="${esc(it.k)}" aria-label="Remove ${esc(it.t)}">×</button>`
          + `<a class="cw-thumb" href="${esc(watchResumeUrl(it))}" aria-label="Resume ${esc(it.t)}">`
          + `${img}<div class="cw-shade"></div>`
          + `<span class="cw-badge ${bCls}">${esc(it.badge || sec.toUpperCase())}</span>`
          + `<div class="cw-play"><span>${PLAY_SVG}</span></div>`
          + `<span class="cw-left">${esc(isComic ? (/\d+[hm]\s*left/i.test(it.left || "") ? (it.n > 0 ? `${Math.max(0, it.n - Math.max(1, it.ep || 1))} ch left` : "Ongoing") : (it.left || "Ongoing")) : it.left)}</span>`
          + `<div class="cw-bar"><i style="width:${it.pct}%"></i></div>`
          + `</a>`
          + `<div class="cw-meta"><strong>${esc(it.t)}</strong><span>${esc(sub)}</span></div>`
          + `</article>`;
      }).join("");

      return `<section class="cw-section" id="sec-${sid}">${head}<div class="cw-row-wrap${isSport ? " is-sport" : ""}"><button type="button" class="cw-arrow left" data-dir="-1" aria-label="Scroll ${sec} left">${LEFT_SVG}</button><div class="cw-row">${cards}</div><button type="button" class="cw-arrow right" data-dir="1" aria-label="Scroll ${sec} right">${RIGHT_SVG}</button></div></section>`;
    }).join("");

    host.querySelectorAll("[data-remove]").forEach(btn => {
      btn.addEventListener("click", ev => {
        ev.preventDefault();
        ev.stopPropagation();
        removeEntry(btn.dataset.remove);
      });
    });
    initRowArrows(host);
  }

  function refreshEntries() {
    rawEntries = loadAllEntries();
    render();
  }

  async function init() {
    const back = document.getElementById("cw-back");
    if (back) back.href = new URL("watch/", document.baseURI).href;

    if (/Web0S|webOS|NetCast|Tizen|SMART-TV|SmartTV|Android.*TV|BRAVIA|AFT[A-Z0-9]|MIBOX|SHIELD|GoogleTV|Hisense|VIDAA|Viera|Opera TV|HbbTV|AppleTV|Xbox|PlayStation/i.test(navigator.userAgent || "") || /[?&]app=tv(?:&|$)/i.test(location.search)) {
      document.documentElement.classList.add("tv-mode");
      document.body.classList.add("tv-mode");
      let cwWheelRaf = 0;
      let cwWheelPending = 0;
      window.addEventListener("wheel", ev => {
        const raw = ev.deltaY || 0;
        if (!raw) return;
        const px = ev.deltaMode === 1 ? raw * 36 : ev.deltaMode === 2 ? raw * window.innerHeight * 0.8 : raw;
        cwWheelPending += Math.abs(px) < 48 ? Math.sign(px) * 140 : px * 1.45;
        if (!cwWheelRaf) {
          cwWheelRaf = requestAnimationFrame(() => {
            const y = cwWheelPending;
            cwWheelPending = 0;
            cwWheelRaf = 0;
            window.scrollBy(0, y);
          });
        }
      }, { passive: true, capture: true });
    }
    document.addEventListener("keydown", ev => {
      const kc = ev.keyCode || 0;
      if (kc === 461 || kc === 10009) {
        ev.preventDefault();
        if (back?.href) window.location.assign(back.href);
      }
    });

    rawEntries = loadAllEntries();
    render();

    const [anime, cinema, cartoons, highlights, f1Data, comicsData] = await Promise.all([
      fetch("aniwatch-catalog.json?v=202612281956").then(r => r.ok ? r.json() : []).catch(() => []),
      fetch("cinema-catalog.json?v=202612281952").then(r => r.ok ? r.json() : []).catch(() => []),
      fetch("cartoon-catalog.json").then(r => r.ok ? r.json() : []).catch(() => []),
      fetch("sports-highlights.json", { cache: "no-store" }).then(r => r.ok ? r.json() : []).catch(() => []),
      fetch("f1-data.json", { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("comics-manga-catalog.json", { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    indexCatalogs(anime, cinema, cartoons, highlights, f1Data, comicsData);
    loadedCatalogs = true;
    rawEntries = loadAllEntries();
    render();
  }

  window.addEventListener("donut-account-change", refreshEntries);
  window.addEventListener("donut-preferences-change", refreshEntries);
  window.addEventListener("storage", ev => {
    if (!ev.key || ev.key.startsWith(STORE_PREFIX)) refreshEntries();
  });
  setTimeout(() => { void window.DonutAccount?.sync?.(); refreshEntries(); }, 400);
  setTimeout(refreshEntries, 1400);
  init();
})();
