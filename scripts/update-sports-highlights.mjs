#!/usr/bin/env node
/**
 * Refreshes Website/sports-highlights.json every 24 hours from official
 * YouTube RSS feeds (NBA, NFL, Cricket, Football, UFC, WWE, F1, NHL, MLB, ESPN).
 * Automatically prunes highlights older than 7 days and keeps newest first.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const WEBSITE_DIR = path.join(REPO_ROOT, "Website");
const OUT_PATH = path.join(WEBSITE_DIR, "sports-highlights.json");
const WATCH_HTML_PATH = path.join(WEBSITE_DIR, "watch.html");
const WATCH_JS_PATH = path.join(WEBSITE_DIR, "watch.js");

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 36;
const MAX_PER_CHANNEL = 5;

const CHANNELS = [
  { name: "NBA", cat: "Basketball", id: "UCWJ2lWNubArHWmf3FIHbfcQ" },
  { name: "NFL", cat: "American Football", id: "UCDVYQ4Zhbm3S2dlz7P1GBDg" },
  { name: "cricket.com.au", cat: "Cricket", id: "UCkBY0aHJP9BwjZLDYxAQrKg" },
  { name: "England Cricket", cat: "Cricket", id: "UCz1D0n02BR3t51KuBOPmfTQ" },
  { name: "Sky Sports PL", cat: "Football", id: "UCNAf1k0yIjyGu3k9BwAg3lg" },
  { name: "NBC Sports", cat: "Football", id: "UCqZQlzSHbVJrwrn5XvzrzcA" },
  { name: "UFC", cat: "Fight", id: "UCvgfXK4nTYKudb0rFR6noLA" },
  { name: "WWE", cat: "Fight", id: "UCJ5v_MCY6GNUBTO8-D3XoAg" },
  { name: "Formula 1", cat: "Motor Sports", id: "UCB_qr75-ydFVKSF9Dmo6izg" },
  { name: "NHL", cat: "Hockey", id: "UCqFMzb-4AUf6WAIbl132QKA" },
  { name: "MLB", cat: "Baseball", id: "UCoLrcjPV5PbUrUyXq5mjc_A" },
  { name: "ESPN", cat: "Featured", id: "UCiWLfSweyRNmLpgEHekhoAg" }
];

const HIGHLIGHT_RX = /\b(highlights?|recap|recapping|extended|full match|full game|innings|race|qualifying|sprint|thrillers?|best goals|day \w+ highlights)\b/i;

function decodeXml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#0*39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchChannel(ch, now) {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`;
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(10000)
    });
    if (!r.ok) {
      console.warn(`[${ch.name}] HTTP ${r.status}`);
      return [];
    }
    const xml = await r.text();
    const entries = [];
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const b = m[1];
      const videoId = (b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
      const title = decodeXml((b.match(/<title>([^<]+)<\/title>/) || [])[1]);
      const link = (b.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || "";
      const published = (b.match(/<published>([^<]+)<\/published>/) || [])[1] || "";
      if (!videoId || !title) continue;
      if (link.includes("/shorts/") || /#shorts\b/i.test(title)) continue;
      const pubMs = Date.parse(published) || 0;
      if (!pubMs || now - pubMs > MAX_AGE_MS) continue;
      if (!HIGHLIGHT_RX.test(title)) continue;
      entries.push({
        id: videoId,
        t: title,
        ch: ch.name,
        cat: ch.cat,
        pub: new Date(pubMs).toISOString(),
        ts: pubMs,
        p: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        url: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`
      });
    }
    return entries.sort((a, b) => b.ts - a.ts).slice(0, MAX_PER_CHANNEL);
  } catch (e) {
    console.warn(`[${ch.name}] error: ${e?.message || e}`);
    return [];
  }
}

function bumpVersion() {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
  for (const fp of [WATCH_HTML_PATH, WATCH_JS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    const src = fs.readFileSync(fp, "utf8");
    const next = src.replace(/sports-highlights\.json\?v=[^"'\s)]+/g, `sports-highlights.json?v=${stamp}`);
    if (next !== src) fs.writeFileSync(fp, next, "utf8");
  }
}

async function main() {
  const now = Date.now();
  const batches = await Promise.all(CHANNELS.map(ch => fetchChannel(ch, now)));
  const seen = new Set();
  const items = [];
  for (const b of batches) {
    for (const it of b) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      items.push(it);
    }
  }
  items.sort((a, b) => b.ts - a.ts);
  const finalList = items.slice(0, MAX_ITEMS);

  if (!finalList.length) {
    console.warn("No fresh highlights returned; leaving existing file unchanged.");
    return;
  }

  const prevIds = fs.existsSync(OUT_PATH)
    ? JSON.parse(fs.readFileSync(OUT_PATH, "utf8")).map(x => x.id).join(",")
    : "";
  const nextIds = finalList.map(x => x.id).join(",");

  fs.writeFileSync(OUT_PATH, JSON.stringify(finalList), "utf8");
  if (prevIds !== nextIds) bumpVersion();

  console.log(`Saved ${finalList.length} recent match highlights (pruned >7 days old).`);
  console.log("Sample:", finalList.slice(0, 5).map(x => `[${x.ch}] ${x.t} (${x.pub.slice(0, 10)})`));
}

main().catch(e => {
  console.error("Fatal highlights error:", e);
  process.exit(1);
});
