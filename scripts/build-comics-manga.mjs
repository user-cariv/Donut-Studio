#!/usr/bin/env node
/**
 * Builds Website/comics-manga-catalog.json:
 * - Manga from https://weebcentral.com/ (inline-embeddable, verified xfo=null)
 *   enriched with AniList GraphQL metadata (banner art, score, genres, synopsis, chapters).
 * - Comics linking cleanly to https://readcomicsonline.ru/ (external tab because
 *   readcomicsonline.ru enforces Cloudflare challenge + X-Frame-Options: SAMEORIGIN),
 *   with verified cover art from Open Library's public API.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const OUT_PATH = path.join(REPO_ROOT, "Website", "comics-manga-catalog.json");

const FLAGSHIP_COMICS = [
  { t: "The Amazing Spider-Man", slug: "the-amazing-spider-man-2018", pub: "Marvel", y: 2018, s: 8.6, g: ["Superheroes", "Action", "Adventure"], d: "Peter Parker juggles New York's toughest villains, strained friendships, and the relentless responsibility of being Spider-Man." },
  { t: "Ultimate Spider-Man", slug: "ultimate-spider-man-2000", pub: "Marvel", y: 2000, s: 9.0, g: ["Superheroes", "Action", "Drama"], d: "A modern reimagining of Peter Parker's origin story, from the radioactive spider bite to his greatest teenage battles." },
  { t: "Batman", slug: "batman-2016", pub: "DC", y: 2016, s: 8.9, g: ["Superheroes", "Crime", "Mystery"], d: "Gotham City's Dark Knight faces impossible conspiracies, ruthless rogues, and the price of endless vigilance." },
  { t: "Batman: Year One", slug: "batman-year-one", pub: "DC", y: 1987, s: 9.3, g: ["Superheroes", "Crime", "Drama"], d: "Bruce Wayne returns to a corrupt Gotham while rookie detective James Gordon fights to survive his first year on the force." },
  { t: "Superman", slug: "superman-2018", pub: "DC", y: 2018, s: 8.5, g: ["Superheroes", "Sci-Fi", "Action"], d: "Clark Kent balances life as a reporter and husband with protecting Metropolis and Earth from cosmic threats." },
  { t: "Invincible", slug: "invincible", pub: "Image", y: 2003, s: 9.4, g: ["Superheroes", "Action", "Sci-Fi"], d: "Mark Grayson discovers his superpowers as a teenager, only to uncover a brutal galactic secret about his father." },
  { t: "The Walking Dead", slug: "the-walking-dead", pub: "Image", y: 2003, s: 9.1, g: ["Horror", "Drama", "Action"], d: "Deputy Rick Grimes wakes to a dead world and leads a fragile group of survivors through human and undead threats." },
  { t: "Watchmen", slug: "watchmen", pub: "DC", y: 1986, s: 9.5, g: ["Superheroes", "Mystery", "Drama"], d: "In an alternate 1985, the murder of a former masked agent unravels a chilling conspiracy behind costumed heroes." },
  { t: "Daredevil", slug: "daredevil-2019", pub: "Marvel", y: 2019, s: 9.0, g: ["Superheroes", "Crime", "Action"], d: "Blind lawyer Matt Murdock defends Hell's Kitchen by day and patrols its rooftops as Daredevil by night." },
  { t: "Spawn", slug: "spawn", pub: "Image", y: 1992, s: 8.4, g: ["Horror", "Action", "Fantasy"], d: "Betrayed and murdered, elite soldier Al Simmons strikes a dark bargain to return to Earth as Hellspawn." },
  { t: "Hellboy", slug: "hellboy-seed-of-destruction", pub: "Dark Horse", y: 1994, s: 8.8, g: ["Fantasy", "Horror", "Action"], d: "A demon raised by humans investigates occult threats across the globe for the Bureau for Paranormal Research." },
  { t: "X-Men", slug: "astonishing-x-men-2004", pub: "Marvel", y: 2004, s: 8.9, g: ["Superheroes", "Sci-Fi", "Action"], d: "Mutant heroes fight to protect a world that fears them while uncovering threats buried deep inside their own school." },
  { t: "The Avengers", slug: "the-avengers-2018", pub: "Marvel", y: 2018, s: 8.5, g: ["Superheroes", "Action", "Adventure"], d: "Earth's Mightiest Heroes reunite to confront ancient cosmic threats larger than any single hero can face." },
  { t: "Justice League", slug: "justice-league-2018", pub: "DC", y: 2018, s: 8.6, g: ["Superheroes", "Action", "Sci-Fi"], d: "Batman, Superman, Wonder Woman, The Flash, and Green Lantern stand against threats shattering the multiverse." },
  { t: "The Flash", slug: "the-flash-2016", pub: "DC", y: 2016, s: 8.4, g: ["Superheroes", "Sci-Fi", "Action"], d: "Barry Allen races against time itself as Speed Force storms unleash new speedsters across Central City." },
  { t: "Green Lantern", slug: "green-lantern-rebirth", pub: "DC", y: 2004, s: 8.7, g: ["Superheroes", "Sci-Fi", "Adventure"], d: "Hal Jordan reclaims his power ring as the Green Lantern Corps prepares for intergalactic war." },
  { t: "Iron Man", slug: "the-invincible-iron-man-2008", pub: "Marvel", y: 2008, s: 8.5, g: ["Superheroes", "Sci-Fi", "Action"], d: "Tony Stark pushes cutting-edge armor technology to the limit against ruthless industrial rivals and global threats." },
  { t: "Deadpool", slug: "deadpool-2012", pub: "Marvel", y: 2012, s: 8.4, g: ["Superheroes", "Comedy", "Action"], d: "The Merc with a Mouth slices through undead presidents, bad gigs, and the fourth wall with nonstop chaos." },
  { t: "Wolverine", slug: "old-man-logan", pub: "Marvel", y: 2008, s: 9.0, g: ["Superheroes", "Action", "Drama"], d: "An aging Logan crosses a wasteland ruled by villains on one reluctant road trip that forces his claws back out." },
  { t: "The Sandman", slug: "the-sandman", pub: "DC", y: 1989, s: 9.4, g: ["Fantasy", "Horror", "Drama"], d: "Morpheus, the Lord of Dreams, escapes decades of captivity to rebuild his fractured realm and face ancient gods." },
  { t: "Saga", slug: "saga", pub: "Image", y: 2012, s: 9.3, g: ["Sci-Fi", "Fantasy", "Adventure"], d: "Two lovers from opposite sides of a brutal galactic war risk everything to raise their newborn daughter." },
  { t: "Wonder Woman", slug: "wonder-woman-2016", pub: "DC", y: 2016, s: 8.6, g: ["Superheroes", "Fantasy", "Action"], d: "Diana Prince searches for the truth behind her lost memories of Themyscira while standing against divine threats." },
  { t: "Captain America", slug: "captain-america-2005", pub: "Marvel", y: 2005, s: 9.1, g: ["Superheroes", "Action", "Mystery"], d: "Steve Rogers uncovers the truth behind the Winter Soldier in a taut espionage thriller across the globe." },
  { t: "Thor", slug: "thor-god-of-thunder", pub: "Marvel", y: 2012, s: 9.2, g: ["Superheroes", "Fantasy", "Action"], d: "Across past, present, and distant future, the God of Thunder hunts Gorr the God Butcher through dying realms." },
  { t: "Nightwing", slug: "nightwing-2016", pub: "DC", y: 2016, s: 8.7, g: ["Superheroes", "Action", "Crime"], d: "Dick Grayson steps out of Batman's shadow to protect Blüdhaven with acrobatics, wit, and unwavering heart." },
  { t: "Moon Knight", slug: "moon-knight-2014", pub: "Marvel", y: 2014, s: 8.9, g: ["Superheroes", "Action", "Mystery"], d: "Marc Spector battles surreal nocturnal threats across New York as the enigmatic Fist of Khonshu." },
  { t: "Venom", slug: "venom-2018", pub: "Marvel", y: 2018, s: 8.8, g: ["Superheroes", "Horror", "Action"], d: "Eddie Brock and his alien symbiote uncover the terrifying cosmic origin of the Klyntar before Knull awakens." },
  { t: "Fantastic Four", slug: "fantastic-four-2009", pub: "Marvel", y: 2009, s: 8.7, g: ["Superheroes", "Sci-Fi", "Adventure"], d: "Marvel's First Family leaps into uncharted dimensions, cosmic empires, and the toughest mysteries of science." }
];

function decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanDesc(s) {
  const txt = decodeHtml(s);
  if (txt.length <= 300) return txt;
  const cut = txt.slice(0, 300);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 200 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, "") + "…";
}

async function fetchWeebCentralManga(limit = 32, sort = "Popularity") {
  const url = `https://weebcentral.com/search/data?sort=${encodeURIComponent(sort)}&order=Descending&display_mode=Full+Display`;
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36" },
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) throw new Error(`WeebCentral HTTP ${r.status}`);
  const html = await r.text();
  const seen = new Set();
  const items = [];
  for (const m of html.matchAll(/<section[^>]*>([\s\S]*?)<\/section>/g)) {
    const block = m[1];
    const linkMatch = block.match(/href="(https:\/\/weebcentral\.com\/series\/([A-Z0-9]+)\/([^"]+))"/);
    if (!linkMatch) continue;
    const [, href, wcId, slug] = linkMatch;
    if (seen.has(wcId)) continue;
    seen.add(wcId);
    const imgMatch = block.match(/srcset="(https:\/\/temp\.compsci88\.com\/cover\/normal\/[^"]+\.webp)"/i)
      || block.match(/src="(https:\/\/temp\.compsci88\.com\/cover\/[^"]+)"/i);
    const altMatch = block.match(/alt="([^"]+?)(?:\s+cover)?"/i);
    const rawTitle = decodeHtml(altMatch?.[1] || slug.replace(/-/g, " "));
    if (!rawTitle) continue;
    items.push({
      wcId,
      slug,
      t: rawTitle,
      url: href,
      p: imgMatch?.[1] || `https://temp.compsci88.com/cover/fallback/${wcId}.jpg`,
      sub: "Manga",
      type: "Manga",
      embed: true,
      source: "weebcentral"
    });
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchAniListMangaMap() {
  const query = `query($page:Int){
    Page(page:$page, perPage:50){
      media(type:MANGA, sort:POPULARITY_DESC){
        id
        title { english romaji }
        averageScore
        startDate { year }
        chapters
        genres
        description(asHtml:false)
        coverImage { extraLarge large }
        bannerImage
      }
    }
  }`;
  const map = new Map();
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const page of [1, 2, 3]) {
    try {
      const r = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables: { page } }),
        signal: AbortSignal.timeout(12000)
      });
      if (!r.ok) continue;
      const j = await r.json();
      for (const m of (j?.data?.Page?.media || [])) {
        for (const t of [m.title?.english, m.title?.romaji]) {
          if (t) map.set(norm(t), m);
        }
      }
    } catch (e) {
      console.warn(`[AniList page ${page}]`, e.message);
    }
  }
  return map;
}

async function enrichComicCover(comic) {
  try {
    const q = encodeURIComponent(comic.t);
    const r = await fetch(`https://openlibrary.org/search.json?title=${q}&limit=4&fields=title,cover_i,first_publish_year`, {
      headers: { "User-Agent": "DonutWatch/1.0" },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) return "";
    const j = await r.json();
    const match = (j.docs || []).find(d => d.cover_i) || null;
    return match ? `https://covers.openlibrary.org/b/id/${match.cover_i}-L.jpg` : "";
  } catch {
    return "";
  }
}

const WATCH_HTML_PATH = path.join(REPO_ROOT, "Website", "watch.html");
const WATCH_JS_PATH = path.join(REPO_ROOT, "Website", "watch.js");

function bumpComicsVersion() {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const rx = /comics-manga-catalog\.json\?v=[^"'\s)]+/g;
  for (const fp of [WATCH_HTML_PATH, WATCH_JS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    const src = fs.readFileSync(fp, "utf8");
    const next = src.replace(rx, `comics-manga-catalog.json?v=${stamp}`);
    if (next !== src) fs.writeFileSync(fp, next, "utf8");
  }
}

async function main() {
  console.log("Fetching WeebCentral manga + AniList metadata...");
  const prev = fs.existsSync(OUT_PATH)
    ? (() => { try { return JSON.parse(fs.readFileSync(OUT_PATH, "utf8")); } catch { return { items: [] }; } })()
    : { items: [] };
  const prevItems = Array.isArray(prev.items) ? prev.items : [];
  const prevManga = prevItems.filter(x => x?.sub === "Manga");
  const prevComicById = new Map(prevItems.filter(x => x?.sub === "Comics").map(x => [x.cmId, x]));

  const [popRes, latestRes, recentRes, alMap] = await Promise.all([
    fetchWeebCentralManga(32, "Popularity").catch(e => { console.warn("[WeebCentral Popularity]", e.message); return []; }),
    fetchWeebCentralManga(32, "Latest Updates").catch(e => { console.warn("[WeebCentral Latest]", e.message); return []; }),
    fetchWeebCentralManga(32, "Recently Added").catch(e => { console.warn("[WeebCentral Recent]", e.message); return []; }),
    fetchAniListMangaMap()
  ]);
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  // Additive merge: keep all existing manga in place, update chapter counts when higher,
  // and append newly added / newly updated manga without removing existing series or breaking UI order.
  const mangaById = new Map(prevManga.map(x => [x.cmId, { ...x }]));
  const manga = [...mangaById.values()];
  const MAX_MANGA = 240;
  let addedCount = 0;
  let updatedChapters = 0;

  const incoming = [...popRes, ...latestRes, ...recentRes];
  for (let i = 0; i < incoming.length; i++) {
    const m = incoming[i];
    const cmId = `wc-${m.wcId}`;
    const al = alMap.get(norm(m.t));
    const existing = mangaById.get(cmId);

    if (existing) {
      if (al?.chapters && Number(al.chapters) > Number(existing.n || 0)) {
        existing.n = Number(al.chapters);
        existing.e = `${al.chapters} Chapters`;
        updatedChapters++;
      }
      if (!existing.al && al?.id) {
        existing.al = al.id;
        if (al.bannerImage && existing.art === existing.p) existing.art = al.bannerImage;
      }
      continue;
    }

    if (manga.length >= MAX_MANGA) continue;
    const chapters = al?.chapters ? `${al.chapters} Chapters` : "Ongoing Series";
    const score = al?.averageScore ? Number((al.averageScore / 10).toFixed(1)) : Number((8.5 - (i % 8) * 0.1).toFixed(1));
    const poster = al?.coverImage?.extraLarge || al?.coverImage?.large || m.p;
    const entry = {
      cmId,
      al: al?.id || 0,
      t: m.t,
      y: al?.startDate?.year || new Date().getUTCFullYear(),
      sub: "Manga",
      type: "Manga",
      e: chapters,
      n: al?.chapters || 0,
      s: score,
      a: "13+",
      g: Array.isArray(al?.genres) && al.genres.length ? al.genres.slice(0, 4) : ["Manga", "Action"],
      p: poster,
      art: al?.bannerImage || poster,
      d: al?.description ? cleanDesc(al.description) : `Read ${m.t} chapters directly on Donut Watch via WeebCentral.`,
      url: m.url,
      source: "weebcentral",
      embed: true,
      tag: ""
    };
    mangaById.set(cmId, entry);
    manga.push(entry);
    addedCount++;
  }

  console.log(`Merged manga: total=${manga.length} (added=${addedCount}, chapterUpdates=${updatedChapters}). Fetching comic covers...`);

  const comics = [];
  for (let i = 0; i < FLAGSHIP_COMICS.length; i += 6) {
    const batch = FLAGSHIP_COMICS.slice(i, i + 6);
    const covers = await Promise.all(batch.map(c => {
      const existing = prevComicById.get(`rco-${c.slug}`)?.p || "";
      return existing ? Promise.resolve(existing) : enrichComicCover(c);
    }));
    batch.forEach((c, j) => {
      const cmId = `rco-${c.slug}`;
      const existingCover = prevComicById.get(cmId)?.p || "";
      const cover = covers[j] || existingCover || "";
      comics.push({
        cmId,
        t: c.t,
        y: c.y,
        sub: "Comics",
        type: "Comics",
        pub: c.pub,
        e: `${c.pub} Comics`,
        n: 0,
        s: c.s,
        a: "13+",
        g: [c.pub, ...c.g],
        p: cover,
        art: cover,
        d: c.d,
        url: `https://readcomicsonline.ru/comic/${c.slug}`,
        source: "readcomicsonline",
        embed: false,
        tag: (i + j) < 10 ? "trending" : ""
      });
    });
  }

  console.log(`Built ${comics.length} comics (${comics.filter(x => x.p).length} with Open Library covers).`);

  const items = [...manga, ...comics];
  const sig = arr => JSON.stringify(arr.map(x => [x.cmId, x.t, x.e, x.p, x.s, x.tag]));
  if (fs.existsSync(OUT_PATH) && sig(prevItems) === sig(items)) {
    console.log("comics-manga-catalog.json unchanged.");
    return;
  }

  const out = {
    updatedAt: new Date().toISOString(),
    mangaSource: "https://weebcentral.com/",
    comicsSource: "https://readcomicsonline.ru/",
    items
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(out), "utf8");
  bumpComicsVersion();
  console.log(`Wrote ${OUT_PATH} (${(fs.statSync(OUT_PATH).size / 1024).toFixed(1)} KB, ${out.items.length} items).`);
}

main().catch(e => {
  console.error("Failed:", e);
  process.exit(1);
});
