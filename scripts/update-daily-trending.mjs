#!/usr/bin/env node
/**
 * Builds Website/daily-trending.json using live trending signals:
 *  - Google Trends Daily RSS (geo=IN and geo=US)
 *  - Wikimedia Top Daily Pageviews (en.wikipedia, yesterday UTC)
 *  - AniList GraphQL TRENDING_DESC (Anime & Manga, incl. widescreen bannerImage!)
 *  - Daily IST-seeded rotation across recent / trending / top-rated catalog titles
 *
 * Every emitted entry exists inside Donut Watch's playable catalogs with valid
 * landscape artwork (or AniList's official widescreen bannerImage for Anime).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const WEBSITE_DIR = path.join(REPO_ROOT, "Website");
const OUT_PATH = path.join(WEBSITE_DIR, "daily-trending.json");
const WATCH_HTML_PATH = path.join(WEBSITE_DIR, "watch.html");
const WATCH_JS_PATH = path.join(WEBSITE_DIR, "watch.js");

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_INDEX = Math.floor((Date.now() + IST_OFFSET_MS) / 86400000);
const DAY_KEY = new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);

function readJson(name) {
  const fp = path.join(WEBSITE_DIR, name);
  if (!fs.existsSync(fp)) return null;
  return JSON.parse(fs.readFileSync(fp, "utf8"));
}

function norm(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/&amp;/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function seededShuffle(arr, seed) {
  const out = arr.slice();
  let s = (seed >>> 0) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function rotateByDay(arr, offset = 0) {
  if (!arr.length) return arr;
  const k = Math.abs(DAY_INDEX + offset) % arr.length;
  return arr.slice(k).concat(arr.slice(0, k));
}

function decodeXml(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#0*39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

async function fetchGoogleTrends(geo) {
  const url = `https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DonutWatchBot/1.0)" },
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) {
      console.warn(`[GoogleTrends ${geo}] HTTP ${res.status}`);
      return [];
    }
    const xml = await res.text();
    const terms = [];
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const b = m[1];
      const title = decodeXml((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1]);
      if (title) terms.push(title);
      for (const news of b.matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)) {
        const nt = decodeXml(news[1]);
        if (nt) terms.push(nt);
      }
    }
    return terms;
  } catch (e) {
    console.warn(`[GoogleTrends ${geo}] ${e?.message || e}`);
    return [];
  }
}

async function fetchWikiTopArticles() {
  for (const daysAgo of [1, 2]) {
    const d = new Date(Date.now() - daysAgo * 86400000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${yyyy}/${mm}/${dd}`;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "DonutWatchTrending/1.0 (https://github.com/user-cariv/Donut-Studio)" },
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) continue;
      const json = await res.json();
      const articles = json?.items?.[0]?.articles;
      if (Array.isArray(articles) && articles.length) {
        return articles
          .slice(0, 250)
          .map(a => String(a.article || "").replace(/_/g, " ").replace(/\s*\([^)]*\)\s*$/, "").trim())
          .filter(t => t.length >= 4 && !/^(Main Page|Special:|Wikipedia:|Portal:)/i.test(t));
      }
    } catch (e) {
      console.warn(`[WikiTop ${yyyy}-${mm}-${dd}] ${e?.message || e}`);
    }
  }
  return [];
}

async function fetchAniListTrending(type) {
  const query = `
    query ($type: MediaType) {
      Page(page: 1, perPage: 40) {
        media(type: $type, sort: [TRENDING_DESC, POPULARITY_DESC]) {
          id
          title { romaji english }
          bannerImage
          averageScore
        }
      }
    }
  `;
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query, variables: { type } }),
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) {
      console.warn(`[AniList ${type}] HTTP ${res.status}`);
      return [];
    }
    const data = await res.json();
    const media = data?.data?.Page?.media;
    return Array.isArray(media) ? media : [];
  } catch (e) {
    console.warn(`[AniList ${type}] ${e?.message || e}`);
    return [];
  }
}

function matchTermsToCatalog(items, getTitle, getArt, terms, minYear = 0) {
  const matched = [];
  const seen = new Set();
  const normTerms = terms.map(norm).filter(t => t.length >= 4);
  if (!normTerms.length) return matched;

  for (const it of items) {
    if (minYear && Number(it.y || 0) < minYear) continue;
    const title = getTitle(it);
    const art = getArt(it);
    if (!title || !art) continue;
    const nt = norm(title);
    if (nt.length < 4 || seen.has(nt)) continue;
    // Skip super generic single-word common words unless exact match on a recent release
    const isSingleWord = !nt.includes(" ");
    const hit = normTerms.some(term => {
      if (term === nt) return true;
      if (isSingleWord) return false;
      if (nt.length >= 7 && (term.includes(` ${nt} `) || term.startsWith(`${nt} `) || term.endsWith(` ${nt}`))) return true;
      return false;
    });
    if (hit) {
      seen.add(nt);
      matched.push(it);
    }
  }
  return matched;
}

function pickDailyPool({ matched, fallback, getKey, getTitle, getArt, limit = 15, offset = 0 }) {
  const out = [];
  const seen = new Set();
  const push = (it, src) => {
    const key = getKey(it);
    const title = getTitle(it);
    if (!key || !title || seen.has(key)) return;
    seen.add(key);
    const entry = { key, t: title, src };
    const art = getArt ? getArt(it) : "";
    if (art) entry.art = art;
    out.push(entry);
  };
  for (const it of rotateByDay(matched, offset)) {
    push(it, "live-trend");
    if (out.length >= limit) return out;
  }
  for (const it of seededShuffle(fallback, DAY_INDEX * 31 + offset)) {
    push(it, "daily-rotation");
    if (out.length >= limit) return out;
  }
  return out;
}

function bumpVersion(fileKey) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const rx = new RegExp(fileKey.replace(/\./g, "\\.") + "\\?v=[^\"'\\s)]+", "g");
  for (const fp of [WATCH_HTML_PATH, WATCH_JS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    const src = fs.readFileSync(fp, "utf8");
    const next = src.replace(rx, `${fileKey}?v=${stamp}`);
    if (next !== src) fs.writeFileSync(fp, next, "utf8");
  }
}

async function main() {
  const animeRaw = readJson("aniwatch-catalog.json");
  const cinemaRaw = readJson("cinema-catalog.json");
  const cartoonRaw = readJson("cartoon-catalog.json");
  const comicsRaw = readJson("comics-manga-catalog.json");

  const anime = Array.isArray(animeRaw) ? animeRaw : (animeRaw?.items || []);
  const cinema = Array.isArray(cinemaRaw) ? cinemaRaw : (cinemaRaw?.items || []);
  const cartoons = Array.isArray(cartoonRaw) ? cartoonRaw : (cartoonRaw?.items || []);
  const comics = Array.isArray(comicsRaw?.items) ? comicsRaw.items : (Array.isArray(comicsRaw) ? comicsRaw : []);

  const [inTrends, usTrends, wikiTop, aniAnime, aniManga] = await Promise.all([
    fetchGoogleTrends("IN"),
    fetchGoogleTrends("US"),
    fetchWikiTopArticles(),
    fetchAniListTrending("ANIME"),
    fetchAniListTrending("MANGA")
  ]);

  const trendTerms = [...new Set([...inTrends, ...usTrends, ...wikiTop])];
  const aniAnimeTitles = aniAnime.flatMap(m => [m?.title?.english, m?.title?.romaji]).filter(Boolean);
  const aniMangaTitles = aniManga.flatMap(m => [m?.title?.english, m?.title?.romaji]).filter(Boolean);
  const aniAnimeMap = new Map(aniAnime.filter(m => m?.id).map(m => [Number(m.id), m]));
  const aniMangaIds = new Set(aniManga.map(m => Number(m?.id)).filter(Boolean));

  // Cinema: match Google Trends + Wikipedia top articles against recent (2023+) titles with backdrops
  const cinemaMatches = matchTermsToCatalog(cinema, x => x.n, x => x.backdrop, trendTerms, 2023)
    .sort((a, b) => (Number(b.y || 0) - Number(a.y || 0)) || (Number(b.s || 0) - Number(a.s || 0)));
  const cinemaFallback = cinema
    .filter(x => x.backdrop && Number(x.s || 0) >= 7.2 && Number(x.y || 0) >= 2024)
    .sort((a, b) => (Number(b.y || 0) - Number(a.y || 0)) || (Number(b.s || 0) - Number(a.s || 0)))
    .slice(0, 80);
  const cinemaPool = pickDailyPool({
    matched: cinemaMatches,
    fallback: cinemaFallback.length >= 20 ? cinemaFallback : cinema.filter(x => x.backdrop && Number(x.s || 0) >= 7.8).slice(0, 80),
    getKey: x => String(x.id || ""),
    getTitle: x => String(x.n || "").trim(),
    limit: 15,
    offset: 1
  });

  // Anime: match AniList live trending (keep official 16:9 bannerImage as `art`!)
  const animeById = [];
  for (const x of anime) {
    const m = aniAnimeMap.get(Number(x.al));
    if (!m) continue;
    const banner = x.art || m.bannerImage || "";
    if (!banner) continue;
    animeById.push({ ...x, _banner: banner });
  }
  const animeTitleSet = new Set(aniAnimeTitles.map(norm));
  const animeByTitle = anime
    .filter(x => x.art && (animeTitleSet.has(norm(x.t))))
    .map(x => ({ ...x, _banner: x.art }));
  const animeMatches = [...new Map([...animeById, ...animeByTitle].map(x => [x.aid, x])).values()];
  const animeFallback = anime
    .filter(x => x.art)
    .concat(anime.filter(x => !x.art && x.poster && (x.tag === "trending" || Number(x.s || 0) >= 8.3)))
    .slice(0, 40)
    .map(x => ({ ...x, _banner: x.art || "" }));
  // Only push fallback entries that have a real landscape `art` (or live AniList `bannerImage`)
  const animePool = pickDailyPool({
    matched: animeMatches,
    fallback: animeFallback.filter(x => x._banner),
    getKey: x => String(x.aid || ""),
    getTitle: x => String(x.t || "").trim(),
    getArt: x => x._banner || "",
    limit: 15,
    offset: 3
  });

  // Comics & Manga: match AniList trending manga IDs + Google/Wiki terms
  const comicsById = comics.filter(x => x.art && aniMangaIds.has(Number(x.al)));
  const comicsByTitle = matchTermsToCatalog(comics, x => x.t, x => x.art, [...aniMangaTitles, ...trendTerms]);
  const comicsMatches = [...new Map([...comicsById, ...comicsByTitle].map(x => [x.cmId || x.t, x])).values()];
  const comicsFallback = comics
    .filter(x => x.art && Number(x.s || 0) >= 7.8)
    .sort((a, b) => (Number(b.s || 0) - Number(a.s || 0)))
    .slice(0, 50);
  const comicsPool = pickDailyPool({
    matched: comicsMatches,
    fallback: comicsFallback,
    getKey: x => String(x.cmId || x.t || ""),
    getTitle: x => String(x.t || "").trim(),
    limit: 15,
    offset: 5
  });

  // Cartoons: match Google Trends + Wikipedia top articles, fallback to top-rated with backdrops
  const cartoonMatches = matchTermsToCatalog(cartoons, x => x.n, x => x.backdrop, trendTerms);
  const cartoonFallback = cartoons
    .filter(x => x.backdrop && Number(x.s || 0) >= 7.6)
    .sort((a, b) => (Number(b.s || 0) - Number(a.s || 0)))
    .slice(0, 40);
  const cartoonPool = pickDailyPool({
    matched: cartoonMatches,
    fallback: cartoonFallback,
    getKey: x => String(x.id || ""),
    getTitle: x => String(x.n || "").trim(),
    limit: 15,
    offset: 7
  });

  const payload = {
    updatedAt: new Date().toISOString(),
    dayKey: DAY_KEY,
    sources: {
      googleTrendsIN: inTrends.length,
      googleTrendsUS: usTrends.length,
      wikiTop: wikiTop.length,
      aniListAnime: aniAnime.length,
      aniListManga: aniManga.length
    },
    cinema: cinemaPool,
    anime: animePool,
    comics: comicsPool,
    cartoons: cartoonPool
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2) + "\n", "utf8");
  bumpVersion("daily-trending.json");
  console.log(`Updated daily-trending.json (${DAY_KEY})`);
  console.log(`  Sources: Google IN=${inTrends.length}, US=${usTrends.length}, Wiki=${wikiTop.length}, AniList Anime=${aniAnime.length}, Manga=${aniManga.length}`);
  console.log(`  Cinema  (${cinemaPool.length}, live=${cinemaMatches.length}): ${cinemaPool.slice(0, 5).map(x => x.t).join(" | ")}`);
  console.log(`  Anime   (${animePool.length}, live=${animeMatches.length}): ${animePool.slice(0, 5).map(x => x.t).join(" | ")}`);
  console.log(`  Comics  (${comicsPool.length}, live=${comicsMatches.length}): ${comicsPool.slice(0, 5).map(x => x.t).join(" | ")}`);
  console.log(`  Cartoon (${cartoonPool.length}, live=${cartoonMatches.length}): ${cartoonPool.slice(0, 5).map(x => x.t).join(" | ")}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
