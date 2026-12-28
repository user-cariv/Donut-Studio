#!/usr/bin/env node
/**
 * Syncs Website/aniwatch-catalog.json (from aniwatch.co.at) and
 * Website/cinema-catalog.json (from netmirror.film) with the latest episodes,
 * newly released anime, movies, and web series while preserving curated art
 * and metadata. Automatically bumps catalog query versions in watch.html /
 * watch.js when either catalog changes.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const WEBSITE_DIR = path.join(REPO_ROOT, "Website");
const ANIWATCH_PATH = path.join(WEBSITE_DIR, "aniwatch-catalog.json");
const CINEMA_PATH = path.join(WEBSITE_DIR, "cinema-catalog.json");
const CARTOON_PATH = path.join(WEBSITE_DIR, "cartoon-catalog.json");
const WATCH_HTML_PATH = path.join(WEBSITE_DIR, "watch.html");
const WATCH_JS_PATH = path.join(WEBSITE_DIR, "watch.js");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const ANIME_PALETTES = [
  ["#1e293b", "#94a3b8"],
  ["#2a1829", "#c084fc"],
  ["#2d0d16", "#f43f5e"],
  ["#0e1f33", "#38bdf8"],
  ["#2e1a12", "#f97316"],
  ["#0f2422", "#34d399"],
  ["#1b1429", "#8b5cf6"],
  ["#1c1917", "#f59e0b"]
];

const ANIWATCH_FEEDS = [
  { url: "https://aniwatch.co.at/recently-updated/", tag: "trending" },
  { url: "https://aniwatch.co.at/recently-updated/page/2/", tag: "" },
  { url: "https://aniwatch.co.at/new-anime/", tag: "new" },
  { url: "https://aniwatch.co.at/top-airing/", tag: "trending" },
  { url: "https://aniwatch.co.at/most-popular-anime/", tag: "trending" },
  { url: "https://aniwatch.co.at/latest-completed-anime/", tag: "" }
];

const NETMIRROR_FEEDS = [
  { url: "https://netmirror.film/new-releases/", subHint: "", priority: true },
  { url: "https://netmirror.film/top-10/", subHint: "", priority: true },
  { url: "https://netmirror.film/", subHint: "", priority: true },
  { url: "https://netmirror.film/web-series/", subHint: "Web Series", priority: true },
  { url: "https://netmirror.film/movies/", subHint: "", priority: false },
  { url: "https://netmirror.film/browse/hindi-movies/", subHint: "Bollywood", priority: false },
  { url: "https://netmirror.film/browse/hollywood-movies-in-hindi/", subHint: "Hollywood", priority: false },
  { url: "https://netmirror.film/browse/south-indian-movies-in-hindi/", subHint: "Bollywood", priority: false },
  { url: "https://netmirror.film/browse/korean-dramas-in-hindi/", subHint: "Web Series", priority: false }
];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function decodeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&hellip;/g, "...")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

function normKey(str) {
  return String(str || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

async function fetchText(url, opts = {}) {
  const retries = opts.retries ?? 2;
  const timeoutMs = opts.timeoutMs ?? 18000;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": UA,
          "Accept-Language": "en-US,en;q=0.9",
          ...(opts.headers || {})
        },
        method: opts.method || "GET",
        body: opts.body,
        redirect: "follow",
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (res.status === 429 && attempt < retries) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      if (!res.ok) return { ok: false, status: res.status, text: "" };
      return { ok: true, status: res.status, text: await res.text() };
    } catch (err) {
      clearTimeout(timer);
      if (attempt === retries) return { ok: false, status: 0, text: "", error: err?.message || String(err) };
      await sleep(800 * (attempt + 1));
    }
  }
  return { ok: false, status: 0, text: "" };
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      try {
        results[current] = await fn(items[current], current);
      } catch {
        results[current] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length || 1) }, worker));
  return results;
}

/* ================= ANIWATCH SYNC ================= */

function extractBaseAnimeSlug(href, posterUrl, title) {
  let s = "";
  if (href) {
    try {
      const u = new URL(href);
      s = u.pathname.replace(/^\/+|\/+$/g, "");
    } catch {
      s = String(href).replace(/^https?:\/\/[^/]+\//i, "").replace(/^\/+|\/+$/g, "");
    }
    s = s
      .replace(/^anime\//i, "")
      .replace(/-episodes?-\d+.*$/i, "")
      .replace(/-english-(?:sub(?:bed)?|dub(?:bed)?)$/i, "")
      .replace(/-sub(?:bed)?$/i, "")
      .replace(/-dub(?:bed)?$/i, "");
  }
  if (!s && posterUrl) {
    const m = posterUrl.match(/\/([^/?]+)\.(?:jpg|jpeg|png|webp)/i);
    if (m) s = m[1].replace(/-\d+x\d+$/, "");
  }
  return s || slugify(title);
}

function normalizeAniwatchPoster(raw) {
  if (!raw) return "";
  let u = decodeHtml(raw).trim();
  if (u.startsWith("//")) u = "https:" + u;
  if (u.includes("i0.wp.com/") || u.includes("aniwatch.co.at/wp-content/")) {
    // Strip WP resize parameters & thumbnail dims so posters load crisply at w=500
    u = u.replace(/-\d+x\d+(\.(?:jpe?g|png|webp))/i, "$1");
    u = u.split("?")[0] + "?w=500&ssl=1";
  }
  return u;
}

function parseAniwatchCards(html, feedTag) {
  const parts = html.split('<div class="flw-item');
  const cards = [];
  for (let i = 1; i < parts.length; i++) {
    const block = parts[i].slice(0, 3200);
    const idMatch = block.match(/data-id=["'](\d+)["']/i);
    if (!idMatch) continue;
    const aid = Number(idMatch[1]);
    if (!aid) continue;

    const hrefMatch = block.match(/<a[^>]+href=["'](https?:\/\/aniwatch\.co\.at\/[^"']+)["'][^>]*>/i);
    const href = hrefMatch ? decodeHtml(hrefMatch[1]) : "";

    const titleMatch =
      block.match(/class=["'][^"']*dynamic-name[^"']*["'][^>]*title=["']([^"']+)["']/i) ||
      block.match(/class=["'][^"']*dynamic-name[^"']*["'][^>]*>([\s\S]*?)<\/a>/i) ||
      block.match(/title=["']([^"']+)["'][^>]*data-id=/i);
    const title = decodeHtml(titleMatch ? titleMatch[1] : "");
    if (!title) continue;

    const subMatch = block.match(/tick-sub[^>]*>(?:<i[^>]*><\/i>)?\s*(\d+)/i);
    const dubMatch = block.match(/tick-dub[^>]*>(?:<i[^>]*><\/i>)?\s*(\d+)/i);
    const epsMatch = block.match(/tick-eps[^>]*>\s*(\d+)/i);
    const subEp = subMatch ? Number(subMatch[1]) : 0;
    const dubEp = dubMatch ? Number(dubMatch[1]) : 0;
    const eps = epsMatch ? Number(epsMatch[1]) : 0;

    const imgMatch = block.match(/(?:data-src|src)=["']([^"']+)["']/i);
    const poster = normalizeAniwatchPoster(imgMatch ? imgMatch[1] : "");

    const descMatch = block.match(/<div class=["']description["'][^>]*>([\s\S]*?)<\/div>/i);
    const d = decodeHtml(descMatch ? descMatch[1] : "").slice(0, 420);

    const kindMatch = block.match(/<span class=["']fdi-item["'][^>]*>([\s\S]*?)<\/span>/i);
    const kindText = decodeHtml(kindMatch ? kindMatch[1] : "TV").toLowerCase();
    const isMovie = kindText.includes("movie");

    cards.push({
      aid,
      t: title,
      slug: extractBaseAnimeSlug(href, poster, title),
      isMovie,
      subEp,
      dubEp,
      eps: Math.max(eps, subEp, dubEp, isMovie ? 1 : 0),
      poster,
      d,
      feedTag
    });
  }
  return cards;
}

async function enrichAnimeFromAnilist(title) {
  const cleaned = title.replace(/\s*\((?:Sub|Dub|TV|Uncensored)\)\s*/gi, " ").replace(/\s+/g, " ").trim();
  const query = `query ($search: String) {
    Media(search: $search, type: ANIME) {
      id
      seasonYear
      startDate { year }
      format
      duration
      episodes
      genres
      averageScore
      isAdult
      description(asHtml: false)
      title { native english romaji }
    }
  }`;
  const res = await fetchText("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables: { search: cleaned } }),
    timeoutMs: 12000
  });
  if (!res.ok) return null;
  let data = null;
  try {
    data = JSON.parse(res.text)?.data?.Media || null;
  } catch {
    return null;
  }
  if (!data?.id) return null;

  let tmdb = 0;
  let tt = data.format === "MOVIE" ? "movie" : "tv";
  const az = await fetchText(`https://api.ani.zip/mappings?anilist_id=${data.id}`, { timeoutMs: 10000 });
  if (az.ok) {
    try {
      const m = JSON.parse(az.text)?.mappings;
      if (m?.themoviedb_id) tmdb = Number(m.themoviedb_id) || 0;
      if (m?.type === "MOVIE") tt = "movie";
      else if (m?.type === "TV") tt = "tv";
    } catch { /* ignore */ }
  }

  return {
    al: Number(data.id),
    y: Number(data.seasonYear || data.startDate?.year || new Date().getUTCFullYear()),
    dur: data.duration ? `${data.duration}m` : "24m",
    g: Array.isArray(data.genres) && data.genres.length ? data.genres.slice(0, 5) : ["Action", "Anime"],
    s: data.averageScore ? Number((data.averageScore / 10).toFixed(1)) : 7.8,
    a: data.isAdult ? "18+" : "16+",
    d: decodeHtml(data.description || "").slice(0, 420),
    nativeTitle: data.title?.native || "",
    tmdb,
    tt
  };
}

function makeGlyph(title, nativeTitle) {
  if (nativeTitle) {
    const ch = [...nativeTitle.trim()][0];
    if (ch && ch.charCodeAt(0) > 127) return ch;
  }
  const words = title.replace(/[^a-z0-9\s]/gi, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || "DW").slice(0, 2).toUpperCase();
}

async function syncAniwatch(existingList) {
  const byAid = new Map();
  const bySlug = new Map();
  const byTitle = new Map();
  existingList.forEach((item, idx) => {
    if (item.aid) byAid.set(Number(item.aid), idx);
    if (item.slug) bySlug.set(String(item.slug).toLowerCase(), idx);
    if (item.t) byTitle.set(normKey(item.t), idx);
  });

  const collected = new Map();
  let feedsOk = 0;
  for (const feed of ANIWATCH_FEEDS) {
    const res = await fetchText(feed.url);
    if (!res.ok) {
      console.warn(`[AniWatch] Feed ${feed.url} returned HTTP ${res.status}`);
      continue;
    }
    feedsOk++;
    const cards = parseAniwatchCards(res.text, feed.tag);
    for (const c of cards) {
      if (!collected.has(c.aid)) {
        collected.set(c.aid, c);
      } else {
        const prev = collected.get(c.aid);
        prev.subEp = Math.max(prev.subEp, c.subEp);
        prev.dubEp = Math.max(prev.dubEp, c.dubEp);
        prev.eps = Math.max(prev.eps, c.eps);
        if (!prev.d && c.d) prev.d = c.d;
        if (!prev.poster && c.poster) prev.poster = c.poster;
        if (c.feedTag === "new") prev.feedTag = "new";
      }
    }
    await sleep(250);
  }

  if (feedsOk === 0) {
    console.warn("[AniWatch] All feeds unreachable; keeping existing AniWatch catalog.");
    return { list: existingList, added: 0, updated: 0 };
  }

  const nextList = existingList.map(x => ({ ...x }));
  const newCandidates = [];
  const episodeBumpedIds = new Set();
  let updated = 0;

  for (const card of collected.values()) {
    let idx = byAid.get(card.aid);
    if (idx === undefined) idx = bySlug.get(card.slug.toLowerCase());
    if (idx === undefined) idx = byTitle.get(normKey(card.t));

    if (idx !== undefined) {
      const target = nextList[idx];
      let dirty = false;
      const oldN = Number(target.n || 0);
      const oldSub = Number(target.subEp || 0);
      const oldDub = Number(target.dubEp || 0);
      const newSub = Math.max(oldSub, card.subEp);
      const newDub = Math.max(oldDub, card.dubEp);
      const newN = Math.max(oldN, card.eps, newSub, newDub);

      if (newSub > oldSub) { target.subEp = newSub; dirty = true; }
      if (newDub > oldDub) { target.dubEp = newDub; dirty = true; }
      if (newN > oldN) {
        target.n = newN;
        if (target.k !== "Movie") target.e = `${newN} Episodes`;
        if (!target.art) episodeBumpedIds.add(idx);
        dirty = true;
      }
      if (!target.poster && card.poster) { target.poster = card.poster; dirty = true; }
      if ((!target.d || target.d.endsWith("on Donut Watch.")) && card.d) { target.d = card.d; dirty = true; }
      if (!target.aid && card.aid) { target.aid = card.aid; dirty = true; }
      if (dirty) updated++;
    } else {
      newCandidates.push(card);
    }
  }

  // Enrich new anime cleanly via AniList + api.ani.zip (bounded to respect rate limits)
  const MAX_NEW_ANIME = 36;
  const toAdd = newCandidates.slice(0, MAX_NEW_ANIME);
  const addedItems = [];

  for (const card of toAdd) {
    let meta = null;
    try {
      meta = await enrichAnimeFromAnilist(card.t);
      await sleep(750);
    } catch {
      meta = null;
    }

    const k = card.isMovie ? "Movie" : "Series";
    const n = Math.max(1, card.eps || card.subEp || card.dubEp || 1);
    const entry = {
      aid: card.aid,
      slug: card.slug,
      t: card.t,
      y: meta?.y || new Date().getUTCFullYear(),
      k,
      sub: k === "Movie" ? "Anime Movie" : "Anime Series",
      e: k === "Movie" ? "Movie" : `${n} Episodes`,
      n,
      subEp: card.subEp || n,
      dubEp: card.dubEp || 0,
      dur: meta?.dur || (k === "Movie" ? "1h 45m" : "24m"),
      s: meta?.s || 7.9,
      a: meta?.a || "16+",
      g: meta?.g || ["Action", "Adventure"],
      d: (card.d && card.d.length > 40 ? card.d : meta?.d) || `${card.t} on Donut Watch.`,
      poster: card.poster,
      c: ANIME_PALETTES[hashCode(card.t) % ANIME_PALETTES.length],
      gl: makeGlyph(card.t, meta?.nativeTitle),
      tag: card.feedTag || "new"
    };
    if (meta?.al) entry.al = meta.al;
    if (meta?.tmdb) {
      entry.tmdb = meta.tmdb;
      entry.tt = meta.tt || (k === "Movie" ? "movie" : "tv");
    }
    addedItems.push(entry);
  }

  if (addedItems.length || episodeBumpedIds.size) {
    // Keep art-pinned curated hero items right at the top, then newly released & newly updated episodes
    const heroPinned = [];
    const bumped = [];
    const rest = [];
    nextList.forEach((item, idx) => {
      if (item.art && heroPinned.length < 8) heroPinned.push(item);
      else if (episodeBumpedIds.has(idx)) bumped.push(item);
      else rest.push(item);
    });
    return {
      list: heroPinned.concat(addedItems, bumped, rest),
      added: addedItems.length,
      updated
    };
  }

  return { list: nextList, added: 0, updated };
}

/* ================= NETMIRROR SYNC ================= */

function extractNetmirrorWatchLinks(html, subHint, priority) {
  const results = [];
  const matches = html.matchAll(/href=["'](\/watch\/([^"'?#]+)-(\d{6,})(?:\?([^"']*))?)["']/gi);
  for (const m of matches) {
    const fullHref = decodeHtml(m[1]);
    const slugAndYear = m[2];
    const playId = m[3];
    results.push({
      href: fullHref,
      slugPart: slugAndYear.replace(/-\d{4}$/, ""),
      playId,
      subHint,
      priority
    });
  }
  return results;
}

async function fetchNetmirrorItemDetail(candidate) {
  const watchUrl = `https://netmirror.film${candidate.href}`;
  const wRes = await fetchText(watchUrl, { timeoutMs: 15000 });
  if (!wRes.ok) return null;
  const html = wRes.text;

  const playMatch = html.match(/href=["'](\/play\/[^"']+)["']/i);
  if (!playMatch) return null;
  const playHref = decodeHtml(playMatch[1]);

  const scoreMatch = html.match(/<span class=["']td-score["'][^>]*>[^0-9]*([\d.]+)/i);
  const s = scoreMatch ? Number(scoreMatch[1]) : 7.4;

  const descMatch = html.match(/<p class=["']td-desc["'][^>]*>([\s\S]*?)<\/p>/i);
  const d = decodeHtml(descMatch ? descMatch[1] : "").slice(0, 420);

  const logoMatch = html.match(/<img[^>]+class=["'][^"']*td-logo[^"']*["'][^>]*src=["'](https:\/\/image\.tmdb\.org\/t\/p\/[^"']+)["']/i)
    || html.match(/src=["'](https:\/\/image\.tmdb\.org\/t\/p\/w500\/[^"']+\.png)["']/i);
  const logo = logoMatch ? decodeHtml(logoMatch[1]) : "";

  const metaBlock = html.match(/<div class=["']td-meta["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || "";
  const metaSpans = [...metaBlock.matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)]
    .map(m => decodeHtml(m[1]))
    .filter(txt => txt && !/^(?:\d+\+|TV-|U\/?A|PG|G|R|\d{4}|\d+\s*Seasons?|\d+h|\d+m|\d+h\s*\d+m)/i.test(txt));
  const genresRaw = metaSpans.join(", ").split(",").map(x => x.trim()).filter(Boolean);
  const g = genresRaw.length ? [...new Set(genresRaw)].slice(0, 5) : ["Drama"];

  const pRes = await fetchText(`https://netmirror.film${playHref}`, { timeoutMs: 15000 });
  if (!pRes.ok) return null;
  const pcTag = pRes.text.match(/<div[^>]+id=["']player-config["'][^>]*>/i)?.[0];
  if (!pcTag) return null;

  const attr = (name) => {
    const am = pcTag.match(new RegExp(`${name}=["']([^"']*)["']`, "i"));
    return am ? decodeHtml(am[1]) : "";
  };

  const tmdb = Number(attr("data-tmdbid"));
  const title = attr("data-title");
  if (!tmdb || !title) return null;

  const isTv = attr("data-type") === "tv" || attr("data-istv") === "1";
  const tmdbType = isTv ? "tv" : "movie";
  const y = Number(attr("data-year")) || new Date().getUTCFullYear();
  const lang = attr("data-lang") || "en";
  const p = (attr("data-poster") || "").replace(/\/w\d+\//, "/w500/");
  const backdrop = attr("data-backdrop") || "";

  let seasons = [];
  if (isTv) {
    const rawSeasons = attr("data-seasons") || attr("data-seasons-all");
    if (rawSeasons) {
      try {
        const parsed = JSON.parse(rawSeasons);
        if (Array.isArray(parsed)) {
          seasons = parsed
            .map(se => ({ se: Number(se.se), ep: Number(se.ep) }))
            .filter(se => se.se > 0 && se.ep > 0);
        }
      } catch { /* ignore */ }
    }
    if (!seasons.length) seasons = [{ se: 1, ep: 1 }];
  }

  const epTotal = isTv ? seasons.reduce((sum, se) => sum + se.ep, 0) : 1;
  let sub = "Hollywood";
  if (isTv) {
    sub = "Web Series";
  } else if (lang === "hi" || candidate.subHint === "Bollywood") {
    sub = "Bollywood";
  } else if (candidate.subHint === "Hollywood") {
    sub = "Hollywood";
  }

  const item = {
    id: `${slugify(title)}-${isTv ? "s" : "m"}-${tmdb}`,
    tmdb,
    tmdbType,
    n: title,
    sub,
    type: isTv ? "Web Series" : "Movie",
    y,
    e: epTotal,
    ...(isTv ? { seasons } : {}),
    lang,
    s: Number.isFinite(s) && s > 0 ? s : 7.4,
    g,
    p,
    backdrop: backdrop || p,
    ...(logo ? { logo } : {}),
    d: d || `${title} (${y}) on Donut Watch.`
  };
  return item;
}

async function syncNetmirror(existingList) {
  const byTmdb = new Map();
  const byTitleYear = new Map();
  const knownSlugs = new Set();

  existingList.forEach((item, idx) => {
    byTmdb.set(`${item.tmdbType}:${item.tmdb}`, idx);
    byTitleYear.set(`${normKey(item.n)}:${item.y}`, idx);
    knownSlugs.add(slugify(item.n));
  });

  const seenPlayIds = new Map();
  let feedsOk = 0;

  for (const feed of NETMIRROR_FEEDS) {
    const res = await fetchText(feed.url);
    if (!res.ok) {
      console.warn(`[NetMirror] Feed ${feed.url} returned HTTP ${res.status}`);
      continue;
    }
    feedsOk++;
    const links = extractNetmirrorWatchLinks(res.text, feed.subHint, feed.priority);
    for (const lk of links) {
      if (!seenPlayIds.has(lk.playId)) {
        seenPlayIds.set(lk.playId, lk);
      } else {
        const prev = seenPlayIds.get(lk.playId);
        if (lk.priority) prev.priority = true;
        if (!prev.subHint && lk.subHint) prev.subHint = lk.subHint;
      }
    }
    await sleep(250);
  }

  if (feedsOk === 0) {
    console.warn("[NetMirror] All feeds unreachable; keeping existing cinema catalog.");
    return { list: existingList, added: 0, updated: 0 };
  }

  // Prioritize unknown slugs first + priority feeds (new-releases, top-10, home, web-series) so
  // new episodes/seasons and brand-new drops are both inspected efficiently within ~100 detail fetches.
  const allCandidates = [...seenPlayIds.values()];
  const unknownCandidates = allCandidates.filter(c => !knownSlugs.has(c.slugPart));
  const priorityKnown = allCandidates.filter(c => c.priority && knownSlugs.has(c.slugPart)).slice(0, 65);
  const fetchQueue = unknownCandidates.concat(priorityKnown).slice(0, 140);

  const fetchedItems = (await runPool(fetchQueue, 5, fetchNetmirrorItemDetail)).filter(Boolean);

  const nextList = existingList.map(x => ({ ...x }));
  const addedItems = [];
  const addedKeys = new Set();
  const bumpedIndices = new Set();
  let updated = 0;

  for (const item of fetchedItems) {
    const key = `${item.tmdbType}:${item.tmdb}`;
    let idx = byTmdb.get(key);
    if (idx === undefined) idx = byTitleYear.get(`${normKey(item.n)}:${item.y}`);

    if (idx !== undefined) {
      const target = nextList[idx];
      let dirty = false;
      if (item.tmdbType === "tv" && Array.isArray(item.seasons)) {
        const oldSeasons = Array.isArray(target.seasons) ? target.seasons.length : 0;
        if (Number(item.e) > Number(target.e || 0) || item.seasons.length > oldSeasons) {
          target.seasons = item.seasons;
          target.e = item.e;
          bumpedIndices.add(idx);
          dirty = true;
        }
      }
      if (!target.logo && item.logo) { target.logo = item.logo; dirty = true; }
      if (!target.backdrop && item.backdrop) { target.backdrop = item.backdrop; dirty = true; }
      if (!target.p && item.p) { target.p = item.p; dirty = true; }
      if ((!target.g || (target.g.length === 1 && target.g[0] === "Series")) && item.g?.length) {
        target.g = item.g;
        dirty = true;
      }
      if (dirty) updated++;
    } else if (!addedKeys.has(key)) {
      addedKeys.add(key);
      addedItems.push(item);
    }
  }

  const ottKeys = new Set(fetchedItems.map(i => `${i.tmdbType}:${i.tmdb}`));
  if (addedItems.length || bumpedIndices.size) {
    const bumped = [];
    const rest = [];
    nextList.forEach((item, idx) => {
      if (bumpedIndices.has(idx)) bumped.push(item);
      else rest.push(item);
    });
    return {
      list: addedItems.concat(bumped, rest),
      added: addedItems.length,
      updated,
      ottKeys
    };
  }

  return {
    list: nextList,
    added: 0,
    updated,
    ottKeys
  };
}

async function getJsonSafe(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
      if (!r.ok) {
        if (i === retries) return null;
        await sleep(350 * (i + 1));
        continue;
      }
      return await r.json();
    } catch {
      if (i === retries) return null;
      await sleep(450 * (i + 1));
    }
  }
  return null;
}

function normCartoonTitle(s) {
  return String(s || "").toLowerCase().replace(/[:\-–—]/g, " ").replace(/\b(classic|the movie|season\s*\d+|rookie season)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

function pickBestCinemeta(metas, title, year) {
  if (!Array.isArray(metas) || !metas.length) return null;
  const tNorm = normCartoonTitle(title);
  const tExact = String(title || "").toLowerCase().trim();
  const yNum = Number(year) || 0;
  let best = null;
  let bestScore = -1;
  for (const m of metas.slice(0, 8)) {
    const mn = String(m.name || "").toLowerCase().trim();
    const mNorm = normCartoonTitle(m.name);
    let score = 0;
    if (mn === tExact) score += 100;
    else if (mNorm === tNorm && tNorm) score += 80;
    else if (mNorm && tNorm && (mNorm.includes(tNorm) || tNorm.includes(mNorm))) score += 45;
    else {
      const tw = new Set(tNorm.split(/\s+/).filter(w => w.length > 2));
      const mw = mNorm.split(/\s+/).filter(w => w.length > 2);
      const overlap = mw.filter(w => tw.has(w)).length;
      if (overlap) score += Math.min(35, overlap * 12);
    }
    const ry = Number(String(m.releaseInfo || "").slice(0, 4)) || 0;
    if (yNum && ry) {
      if (ry === yNum) score += 35;
      else if (Math.abs(ry - yNum) <= 1) score += 20;
      else if (Math.abs(ry - yNum) > 3) score -= 12;
    }
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return bestScore >= 30 ? best : metas[0];
}

async function syncCartoons(existingCartoons) {
  const API = "https://animesalt.streamindia.co.in/api";
  const CM = "https://v3-cinemeta.strem.io";
  const nextList = existingCartoons.map(x => ({ ...x }));
  const byTitleKey = new Map();
  const byTmdb = new Map();
  nextList.forEach((item, idx) => {
    byTitleKey.set(normKey(item.n), idx);
    byTmdb.set(`${item.tmdbType}:${item.tmdb}`, idx);
  });

  const s1 = await getJsonSafe(`${API}/cartoon/series?page=1`);
  const m1 = await getJsonSafe(`${API}/cartoon/movies?page=1`);
  if (!s1?.data?.length && !m1?.data?.length) {
    console.warn("ToonPlay API returned no cartoon pages; keeping existing catalog.");
    return { list: nextList, added: 0, updated: 0 };
  }

  const rawAll = [...(s1?.data || [])];
  for (let p = 2; p <= (s1?.pagination?.totalPages || 1); p++) {
    const j = await getJsonSafe(`${API}/cartoon/series?page=${p}`);
    if (j?.data) rawAll.push(...j.data);
  }
  rawAll.push(...(m1?.data || []));
  for (let p = 2; p <= (m1?.pagination?.totalPages || 1); p++) {
    const j = await getJsonSafe(`${API}/cartoon/movies?page=${p}`);
    if (j?.data) rawAll.push(...j.data);
  }

  const seenIds = new Set();
  const addedItems = [];
  let updated = 0;

  for (const item of rawAll) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    const isMovie = item.type === "movie" || String(item.id).startsWith("movies-");
    const tmdbType = isMovie ? "movie" : "tv";
    const existingIdx = byTitleKey.get(normKey(item.title));

    // Only fetch /api/info for new cartoons or series (to catch new episodes/seasons)
    if (existingIdx !== undefined && isMovie) continue;
    const info = (await getJsonSafe(`${API}/info?id=${encodeURIComponent(item.id)}`))?.anime;
    if (!info) continue;

    if (existingIdx !== undefined) {
      const target = nextList[existingIdx];
      if (!isMovie && Array.isArray(info.seasonsList) && info.seasonsList.length) {
        const seasons = info.seasonsList
          .map(s => ({ se: Number(s.season) || 0, ep: Number(s.episodeCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)) || 0 }))
          .filter(s => s.se > 0 && s.ep > 0)
          .sort((a, b) => a.se - b.se);
        const totalEp = seasons.reduce((a, s) => a + s.ep, 0);
        if (totalEp > Number(target.e || 0) || seasons.length > (target.seasons?.length || 0)) {
          target.seasons = seasons;
          target.e = totalEp;
          updated++;
        }
      }
      continue;
    }

    const title = String(info.title || item.title || "").trim();
    const year = Number(String(info.year || "").slice(0, 4)) || 0;
    const cmType = isMovie ? "movie" : "series";
    let search = await getJsonSafe(`${CM}/catalog/${cmType}/top/search=${encodeURIComponent(title)}.json`);
    if (!search?.metas?.length) {
      const cleaned = title.replace(/\s*:\s*(Classic|Rookie Season)\b/i, "").replace(/\s*[-–]\s*.*$/, "").trim();
      if (cleaned && cleaned !== title) search = await getJsonSafe(`${CM}/catalog/${cmType}/top/search=${encodeURIComponent(cleaned)}.json`);
    }
    const match = pickBestCinemeta(search?.metas || [], title, year);
    const meta = match?.id ? (await getJsonSafe(`${CM}/meta/${cmType}/${encodeURIComponent(match.id)}.json`))?.meta : null;
    const tmdb = Number(meta?.moviedb_id || info.tmdb_id || 0);
    if (!tmdb) continue;

    const key = `${tmdbType}:${tmdb}`;
    if (byTmdb.has(key)) continue;

    const genres = [...new Set([...(Array.isArray(info.genres) ? info.genres : []), ...(Array.isArray(meta?.genres) ? meta.genres : [])])]
      .filter(g => g && g !== "Animation")
      .slice(0, 4);
    if (!genres.length) genres.push("Family");
    const langs = Array.isArray(info.languages) ? info.languages.map(l => String(l).toLowerCase()) : [];

    const entry = {
      id: `${slugify(title)}-${isMovie ? "m" : "s"}-${tmdb}`,
      tmdb,
      tmdbType,
      n: title,
      sub: isMovie ? "Cartoon Movies" : "Cartoon Series",
      type: isMovie ? "Movie" : "Cartoon Series",
      y: year || Number(String(meta?.releaseInfo || "").slice(0, 4)) || new Date().getFullYear(),
      e: 1,
      lang: langs.includes("hindi") ? "hi" : "en",
      langs: Array.isArray(info.languages) ? info.languages : [],
      s: Number(meta?.imdbRating || 0) || 7.2,
      g: genres,
      p: String(item.image || info.image || meta?.poster || "").replace(/\/w(?:185|342)\//, "/w500/"),
      backdrop: info.backdrop || meta?.background || "",
      logo: meta?.logo || "",
      d: String(info.overview || meta?.description || `${title} — watch in HD on Donut Watch.`).trim()
    };

    if (!isMovie) {
      let seasons = [];
      if (Array.isArray(info.seasonsList) && info.seasonsList.length) {
        seasons = info.seasonsList
          .map(s => ({ se: Number(s.season) || 0, ep: Number(s.episodeCount || (Array.isArray(s.episodes) ? s.episodes.length : 0)) || 0 }))
          .filter(s => s.se > 0 && s.ep > 0)
          .sort((a, b) => a.se - b.se);
      }
      if (!seasons.length) seasons = [{ se: 1, ep: Math.max(1, Number(info.episodes) || 12) }];
      entry.seasons = seasons;
      entry.e = seasons.reduce((a, s) => a + s.ep, 0);
    }

    byTmdb.set(key, -1);
    byTitleKey.set(normKey(title), -1);
    addedItems.push(entry);
  }

  return {
    list: addedItems.concat(nextList),
    added: addedItems.length,
    updated
  };
}

function bumpCatalogVersions(animeChanged, cinemaChanged, cartoonChanged) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
  for (const filePath of [WATCH_HTML_PATH, WATCH_JS_PATH, path.join(WEBSITE_DIR, "continue-watching.js")]) {
    if (!fs.existsSync(filePath)) continue;
    let src = fs.readFileSync(filePath, "utf8");
    const orig = src;
    if (animeChanged) {
      src = src.replace(/aniwatch-catalog\.json\?v=[^"'\s)]+/g, `aniwatch-catalog.json?v=${stamp}`);
    }
    if (cinemaChanged) {
      src = src.replace(/cinema-catalog\.json\?v=[^"'\s)]+/g, `cinema-catalog.json?v=${stamp}`);
    }
    if (cartoonChanged) {
      src = src.replace(/cartoon-catalog\.json\?v=[^"'\s)]+/g, `cartoon-catalog.json?v=${stamp}`);
    }
    if (src !== orig) fs.writeFileSync(filePath, src, "utf8");
  }
}

/* ================= HDPLAY4U SYNC & CAM AUTO-CLEANUP ================= */
const HDPLAY_CAM_RX = /\b(?:hd\s*cam|hdcamv\d*|cam\s*rip|hdts|hdtc|predvd|dvdscr|telesync|telecine|hq\s*cam|s[- ]?print|cam)\b/i;
const HDPLAY_INDIAN_RX = /hindi|tamil|telugu|malayalam|kannada|punjabi|bengali|marathi|gujarati|bhojpuri|indian/i;
const HDPLAY_LANG_MAP = {
  hindi: "hi", tamil: "ta", telugu: "te", malayalam: "ml", kannada: "kn",
  punjabi: "pa", bengali: "bn", marathi: "mr", english: "en", korean: "ko",
  japanese: "ja", spanish: "es", french: "fr", german: "de", chinese: "zh",
  italian: "it", russian: "ru", thai: "th", indonesian: "id", portuguese: "pt"
};

async function syncHdplay4u(cinemaList, existingCartoons, existingAnime, netmirrorKeys = new Set()) {
  const nextList = cinemaList.map(x => ({ ...x }));
  const cards = new Map();
  let maxPage = 30;
  for (let p = 1; p <= maxPage; p++) {
    const url = p === 1 ? "https://hdplay4u.net/" : `https://hdplay4u.net/?page=${p}`;
    const res = await fetchText(url, { timeoutMs: 15000 });
    if (!res.ok) break;
    const html = res.text;
    if (p === 1) {
      const nums = [...html.matchAll(/page=(\d+)/g)].map(m => Number(m[1]));
      if (nums.length) maxPage = Math.min(60, Math.max(...nums));
    }
    const matches = [...html.matchAll(/<a[^>]+class=["']poster-link["'][^>]+href=["']\/watch\/(tt\d+)["'][^>]*aria-label=["']([^"']*)["'][\s\S]*?<img[^>]+src=["']([^"']+)["']/gi)];
    if (!matches.length) break;
    for (const m of matches) {
      const tt = m[1];
      if (!cards.has(tt)) cards.set(tt, { tt, rawTitle: decodeHtml(m[2]), img: decodeHtml(m[3]) });
    }
    await sleep(120);
  }
  const smRes = await fetchText("https://hdplay4u.net/sitemap.xml", { timeoutMs: 15000 });
  if (smRes.ok) {
    for (const m of smRes.text.matchAll(/\/watch\/(tt\d+)/g)) {
      if (!cards.has(m[1])) cards.set(m[1], { tt: m[1], rawTitle: "", img: "" });
    }
  }
  if (!cards.size) {
    console.warn("[HDPlay4u] unreachable; keeping existing cinema catalog.");
    return { list: nextList, added: 0, updated: 0 };
  }

  let updated = 0;
  // 1. Auto-remove CAM print flag when official OTT/HD release arrives (either hdplay4u drops CAM tag or NetMirror indexes it)
  for (const item of nextList) {
    if (!item.isCam) continue;
    const tt = item.imdb || (String(item.camUrl || "").match(/\/watch\/(tt\d+)/i)?.[1] || "");
    const liveCard = tt ? cards.get(tt) : null;
    const hdplayUpgraded = Boolean(liveCard && liveCard.rawTitle && !HDPLAY_CAM_RX.test(liveCard.rawTitle));
    const nmHasOtt = netmirrorKeys.has(`${item.tmdbType || "movie"}:${item.tmdb}`);
    if (hdplayUpgraded || nmHasOtt) {
      console.log(`[HDPlay4u] Official OTT/HD detected for "${item.n}" — removing CAM print!`);
      delete item.isCam;
      delete item.camUrl;
      delete item.camLabel;
      if (tt && !item.altEmbed) item.altEmbed = `https://hdplay4u.net/watch/${tt}`;
      updated++;
    }
  }

  // 2. Deduplicate against ALL existing catalogs before adding missing movies
  const existingImdb = new Set();
  const existingTmdb = new Set();
  const existingTY = new Set();
  for (const list of [nextList, existingCartoons, existingAnime]) {
    for (const x of list) {
      if (x.imdb) existingImdb.add(String(x.imdb).toLowerCase());
      if (x.tmdb) existingTmdb.add(`${x.tmdbType || "movie"}:${x.tmdb}`);
      const tn = normKey(x.n || x.t || "");
      if (tn && x.y) existingTY.add(`${tn}:${x.y}`);
    }
  }

  const missingCandidates = [...cards.values()].filter(c => !existingImdb.has(c.tt.toLowerCase()));
  const CM = "https://v3-cinemeta.strem.io";
  const fetched = await runPool(missingCandidates, 8, async entry => {
    const info = await getJsonSafe(`${CM}/meta/movie/${entry.tt}.json`, 1);
    const meta = info?.meta;
    if (!meta?.name || meta.type === "series") return null;
    const tmdb = Number(meta.moviedb_id || 0);
    if (!tmdb) return null;
    const title = String(meta.name).trim();
    const year = Number(String(meta.year || meta.releaseInfo || "").slice(0, 4)) || new Date().getUTCFullYear();
    const key = `movie:${tmdb}`;
    if (existingTmdb.has(key) || existingTY.has(`${normKey(title)}:${year}`)) return null;
    const country = String(meta.country || "");
    const langStr = String(meta.language || "").toLowerCase();
    const firstLang = langStr.split(",")[0].trim();
    let lang = HDPLAY_LANG_MAP[firstLang] || "en";
    if (!HDPLAY_LANG_MAP[firstLang] && HDPLAY_INDIAN_RX.test(country + " " + langStr)) lang = "hi";
    const isBolly = lang === "hi" || /india/i.test(country) || HDPLAY_INDIAN_RX.test(langStr);
    const isCam = HDPLAY_CAM_RX.test(entry.rawTitle);
    const poster = String(meta.poster || entry.img || "").replace(/\/w\d+\//, "/w500/");
    const backdrop = String(meta.background || entry.img || poster || "").replace(/\/w\d+\//, "/w1280/");
    const logo = String(meta.logo || "");
    const score = Number(meta.imdbRating || 0);
    return {
      id: `${slugify(title)}-m-${tmdb}`,
      tmdb,
      tmdbType: "movie",
      imdb: entry.tt,
      n: title,
      sub: isBolly ? "Bollywood" : "Hollywood",
      type: "Movie",
      y: year,
      e: 1,
      lang,
      s: Number.isFinite(score) && score > 0 ? Number(score.toFixed(1)) : 6.8,
      g: Array.isArray(meta.genres) && meta.genres.length ? meta.genres.slice(0, 4) : ["Drama"],
      p: poster,
      backdrop,
      ...(logo ? { logo } : {}),
      d: String(meta.description || `${title} (${year}) on Donut Watch.`).trim().slice(0, 420),
      ...(isCam
        ? { isCam: true, camUrl: `https://hdplay4u.net/watch/${entry.tt}`, camLabel: "HDCAM" }
        : { altEmbed: `https://hdplay4u.net/watch/${entry.tt}` })
    };
  });

  const addedItems = [];
  for (const item of fetched.filter(Boolean)) {
    const key = `movie:${item.tmdb}`;
    if (existingTmdb.has(key) || existingTY.has(`${normKey(item.n)}:${item.y}`)) continue;
    existingTmdb.add(key);
    existingTY.add(`${normKey(item.n)}:${item.y}`);
    addedItems.push(item);
  }
  return {
    list: addedItems.length ? [...nextList.slice(0, 12), ...addedItems, ...nextList.slice(12)] : nextList,
    added: addedItems.length,
    updated
  };
}

async function main() {
  const existingAnime = JSON.parse(fs.readFileSync(ANIWATCH_PATH, "utf8"));
  const existingCinema = JSON.parse(fs.readFileSync(CINEMA_PATH, "utf8"));
  const existingCartoons = fs.existsSync(CARTOON_PATH) ? JSON.parse(fs.readFileSync(CARTOON_PATH, "utf8")) : [];

  console.log(`Starting Donut Watch catalog sync (anime=${existingAnime.length}, cinema=${existingCinema.length}, cartoons=${existingCartoons.length})...`);

  const safe = async (label, fn, fallback) => {
    try { return await fn(); }
    catch (err) {
      console.warn(`[${label}] sync failed, keeping existing catalog:`, err?.message || err);
      return { list: fallback, added: 0, updated: 0 };
    }
  };

  const [awResult, nmResult, ctResult] = await Promise.all([
    safe("AniWatch", () => syncAniwatch(existingAnime), existingAnime),
    safe("NetMirror", () => syncNetmirror(existingCinema), existingCinema),
    safe("ToonPlay Cartoons", () => syncCartoons(existingCartoons), existingCartoons)
  ]);

  const hdResult = await safe("HDPlay4u", () => syncHdplay4u(nmResult.list, ctResult.list, awResult.list, nmResult.ottKeys || new Set()), nmResult.list);
  const animeChanged = awResult.added > 0 || awResult.updated > 0;
  const cinemaChanged = nmResult.added > 0 || nmResult.updated > 0 || hdResult.added > 0 || hdResult.updated > 0;
  const cartoonChanged = ctResult.added > 0 || ctResult.updated > 0;

  if (animeChanged) {
    fs.writeFileSync(ANIWATCH_PATH, JSON.stringify(awResult.list), "utf8");
  }
  if (cinemaChanged) {
    fs.writeFileSync(CINEMA_PATH, JSON.stringify(hdResult.list), "utf8");
  }
  if (cartoonChanged) {
    fs.writeFileSync(CARTOON_PATH, JSON.stringify(ctResult.list), "utf8");
  }
  if (animeChanged || cinemaChanged || cartoonChanged) {
    bumpCatalogVersions(animeChanged, cinemaChanged, cartoonChanged);
  }

  console.log(
    `Sync complete -> Anime: +${awResult.added} added, ${awResult.updated} updated (total=${awResult.list.length}) | ` +
    `Cinema: +${nmResult.added + hdResult.added} added (${hdResult.added} hdplay4u), ${nmResult.updated + hdResult.updated} updated (total=${hdResult.list.length}) | ` +
    `Cartoons: +${ctResult.added} added, ${ctResult.updated} updated (total=${ctResult.list.length})`
  );
}

main().catch(err => {
  console.error("Fatal sync error:", err);
  process.exit(1);
});
