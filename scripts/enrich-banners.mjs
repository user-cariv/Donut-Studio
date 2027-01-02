#!/usr/bin/env node
/**
 * Enriches Website/aniwatch-catalog.json with official HD 16:9 bannerImage (`art`)
 * and crisp extraLarge cover posters (`poster`) directly from AniList GraphQL.
 * Runs in batches of 50 AniList IDs (~11 requests total, zero API key needed).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const WEBSITE_DIR = path.join(REPO_ROOT, "Website");
const ANIME_PATH = path.join(WEBSITE_DIR, "aniwatch-catalog.json");
const CINEMA_PATH = path.join(WEBSITE_DIR, "cinema-catalog.json");
const WATCH_HTML_PATH = path.join(WEBSITE_DIR, "watch.html");
const WATCH_JS_PATH = path.join(WEBSITE_DIR, "watch.js");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const MANUAL_AL_FIX = {
  97962: 21519 // "Your Name" movie (97962 pointed to the wrong AniList entry)
};

async function fetchAniListBatch(ids) {
  const query = `
    query ($ids: [Int]) {
      Page(page: 1, perPage: 50) {
        media(id_in: $ids, type: ANIME) {
          id
          bannerImage
          coverImage { extraLarge large }
        }
      }
    }
  `;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables: { ids } }),
        signal: AbortSignal.timeout(15000)
      });
      if (res.status === 429) {
        await sleep(3500 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return json?.data?.Page?.media || [];
    } catch (e) {
      if (attempt === 2) console.warn(`[AniList batch] failed: ${e?.message || e}`);
      await sleep(1500);
    }
  }
  return [];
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
  const anime = JSON.parse(fs.readFileSync(ANIME_PATH, "utf8"));
  for (const x of anime) {
    const fixed = MANUAL_AL_FIX[Number(x.al)];
    if (fixed) {
      x.al = fixed;
      delete x.art;
      delete x.poster;
    }
  }
  const ids = [...new Set(anime.map(x => Number(x.al)).filter(n => n > 0))];
  const mediaMap = new Map();

  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    process.stdout.write(`Batch ${Math.floor(i / 50) + 1}/${Math.ceil(ids.length / 50)} (${batch.length} IDs)... `);
    const items = await fetchAniListBatch(batch);
    console.log(`got ${items.length}`);
    for (const m of items) mediaMap.set(Number(m.id), m);
    if (i + 50 < ids.length) await sleep(850);
  }

  let artAdded = 0;
  let posterUpgraded = 0;
  for (const x of anime) {
    const m = mediaMap.get(Number(x.al));
    if (!m) continue;
    if (!x.art && m.bannerImage) {
      x.art = m.bannerImage;
      artAdded++;
    }
    const hdPoster = m.coverImage?.extraLarge || m.coverImage?.large || "";
    if (hdPoster && (!x.poster || /aniwatch\.co\.at\/wp-content\/.*\?w=\d+/i.test(x.poster))) {
      x.poster = hdPoster;
      posterUpgraded++;
    }
  }

  // Report missing Cinema backdrops cleanly
  const cinema = JSON.parse(fs.readFileSync(CINEMA_PATH, "utf8"));
  let cinemaFixed = 0;
  for (const c of cinema) {
    if (!c.backdrop && c.p) {
      c.backdrop = c.p;
      cinemaFixed++;
    }
  }

  fs.writeFileSync(ANIME_PATH, JSON.stringify(anime), "utf8");
  if (cinemaFixed > 0) fs.writeFileSync(CINEMA_PATH, JSON.stringify(cinema), "utf8");
  if (artAdded > 0 || posterUpgraded > 0) bumpVersion("aniwatch-catalog.json");
  if (cinemaFixed > 0) bumpVersion("cinema-catalog.json");

  const nowHasArt = anime.filter(x => x.art).length;
  console.log(`\nDONE!`);
  console.log(`  Anime art added:       +${artAdded} (total ${nowHasArt}/${anime.length} have official 16:9 HD banners!)`);
  console.log(`  Anime HD posters:      +${posterUpgraded} upgraded to AniList extraLarge!`);
  console.log(`  Cinema missing fixed:  ${cinemaFixed}`);
  console.log(`  Still missing art:     ${anime.length - nowHasArt}`);
}

main().catch(e => { console.error(e); process.exit(1); });
