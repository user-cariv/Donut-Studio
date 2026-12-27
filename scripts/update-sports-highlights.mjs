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
const F1_OUT_PATH = path.join(WEBSITE_DIR, "f1-data.json");
const WATCH_HTML_PATH = path.join(WEBSITE_DIR, "watch.html");
const WATCH_JS_PATH = path.join(WEBSITE_DIR, "watch.js");
const F1_SOURCE_URL = "https://f1net1.dpdns.org/source.txt";
const F1_CHANNEL_ID = "UCB_qr75-ydFVKSF9Dmo6izg";
const DEAD_F1_HOSTS_RX = /(?:^|\.)(?:taifood-blog\.asia|videocdn-4726\.website|westreamf1\.(?:com|st))$/i;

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

function inferHighlightCat(title, fallbackCat) {
  const s = String(title || "");
  if (/\b(college basketball|basketball|nba|ncaa hoops?|wnba)\b/i.test(s)) return "Basketball";
  if (/\b(nfl|american football|college football|touchdown|tnf|mnf|snf)\b/i.test(s)) return "American Football";
  if (/\b(premier league|la liga|champions league|serie a|bundesliga|soccer|football highlights|best goals)\b/i.test(s)) return "Football";
  if (/\b(ufc|mma|boxing|wwe|smackdown|raw|nxt|backlash|summerslam|wrestlemania)\b/i.test(s)) return "Fight";
  if (/\b(cricket|test match|t20|odi|innings|wicket|ashes|second test|first test)\b/i.test(s)) return "Cricket";
  if (/\b(formula\s*1|f1|grand prix|sprint highlight|qualifying)\b/i.test(s)) return "F1";
  if (/\b(nhl|hockey)\b/i.test(s)) return "Hockey";
  if (/\b(mlb|baseball)\b/i.test(s)) return "Baseball";
  return fallbackCat;
}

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
        cat: inferHighlightCat(title, ch.cat),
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

function bumpVersion(fileKey = "sports-highlights.json") {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
  const rx = new RegExp(fileKey.replace(/\./g, "\\.") + "\\?v=[^\"'\\s)]+", "g");
  for (const fp of [WATCH_HTML_PATH, WATCH_JS_PATH]) {
    if (!fs.existsSync(fp)) continue;
    const src = fs.readFileSync(fp, "utf8");
    const next = src.replace(rx, `${fileKey}?v=${stamp}`);
    if (next !== src) fs.writeFileSync(fp, next, "utf8");
  }
}

async function refreshF1Data() {
  const prev = fs.existsSync(F1_OUT_PATH)
    ? JSON.parse(fs.readFileSync(F1_OUT_PATH, "utf8"))
    : { sessions: [], liveStreams: [], replays: [] };

  const curYear = new Date().getUTCFullYear();
  let sessions = [];
  for (const yr of [curYear, curYear + 1]) {
    try {
      const r = await fetch(`https://api.openf1.org/v1/sessions?year=${yr}`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const arr = await r.json();
      for (const s of (Array.isArray(arr) ? arr : [])) {
        const start = Date.parse(s.date_start || "");
        const end = Date.parse(s.date_end || "");
        if (!start || !end) continue;
        sessions.push({
          name: String(s.session_name || s.session_type || "Session").trim(),
          loc: String(s.location || s.country_name || "Grand Prix").trim(),
          circuit: String(s.circuit_short_name || "").trim(),
          start,
          end
        });
      }
    } catch (e) {
      console.warn(`[F1 OpenF1 ${yr}] ${e?.message || e}`);
    }
  }
  sessions.sort((a, b) => a.start - b.start);
  if (!sessions.length) sessions = Array.isArray(prev.sessions) ? prev.sessions : [];

  const liveStreams = [];
  try {
    const r = await fetch(F1_SOURCE_URL, { signal: AbortSignal.timeout(9000) });
    if (r.ok) {
      const txt = await r.text();
      for (const line of txt.split(/\r?\n/)) {
        const parts = line.split("|").map(s => s.trim());
        if (parts.length < 3) continue;
        const [name, slug, url] = parts;
        if (!/^https?:\/\//i.test(url)) continue;
        try {
          if (DEAD_F1_HOSTS_RX.test(new URL(url).hostname)) continue;
        } catch {
          continue;
        }
        liveStreams.push({ name: name || slug, url });
      }
    }
  } catch (e) {
    console.warn(`[F1Net source.txt] ${e?.message || e}`);
  }
  const finalLive = liveStreams.length ? liveStreams : (Array.isArray(prev.liveStreams) ? prev.liveStreams : []);

  // Merge newest non-Short F1 race/qualifying/sprint/highlight/replay videos from official Formula 1 RSS
  const freshReplays = [];
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${F1_CHANNEL_ID}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(10000)
    });
    if (r.ok) {
      const xml = await r.text();
      for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
        const b = m[1];
        const videoId = (b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
        const title = decodeXml((b.match(/<title>([^<]+)<\/title>/) || [])[1]);
        const link = (b.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || "";
        const published = (b.match(/<published>([^<]+)<\/published>/) || [])[1] || "";
        if (!videoId || !title) continue;
        if (link.includes("/shorts/") || /#shorts\b/i.test(title)) continue;
        if (!/\b(highlights?|replay|race|qualifying|sprint|grand prix|opening lap)\b/i.test(title)) continue;
        const pubMs = Date.parse(published) || 0;
        freshReplays.push({
          id: videoId,
          t: title,
          ch: "Formula 1",
          cat: "F1",
          pub: pubMs ? new Date(pubMs).toISOString() : undefined,
          ts: pubMs || undefined,
          p: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          url: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`
        });
      }
    }
  } catch (e) {
    console.warn(`[F1 YouTube RSS] ${e?.message || e}`);
  }

  const seen = new Set();
  const replays = [];
  for (const it of [...freshReplays, ...(Array.isArray(prev.replays) ? prev.replays : [])]) {
    if (!it?.id || seen.has(it.id)) continue;
    seen.add(it.id);
    replays.push(it);
  }
  const finalReplays = replays.slice(0, 16);

  const prevSig = JSON.stringify({ s: prev.sessions?.length || 0, l: prev.liveStreams || [], r: (prev.replays || []).map(x => x.id) });
  const nextSig = JSON.stringify({ s: sessions.length, l: finalLive, r: finalReplays.map(x => x.id) });
  if (prevSig !== nextSig) {
    fs.writeFileSync(F1_OUT_PATH, JSON.stringify({
      updatedAt: new Date().toISOString(),
      source: F1_SOURCE_URL,
      sessions,
      liveStreams: finalLive,
      replays: finalReplays
    }), "utf8");
    bumpVersion("f1-data.json");
    console.log(`Updated f1-data.json: sessions=${sessions.length}, liveStreams=${finalLive.length}, replays=${finalReplays.length}`);
  } else {
    console.log("f1-data.json unchanged.");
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
  const prevList = fs.existsSync(OUT_PATH)
    ? (() => { try { const p = JSON.parse(fs.readFileSync(OUT_PATH, "utf8")); return Array.isArray(p) ? p : []; } catch { return []; } })()
    : [];
  const mergedSeen = new Set();
  const mergedList = [];
  for (const it of [...items, ...prevList]) {
    if (!it?.id || mergedSeen.has(it.id)) continue;
    if (it.ts && now - Number(it.ts) > MAX_AGE_MS) continue;
    mergedSeen.add(it.id);
    mergedList.push(it);
  }
  mergedList.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  const finalList = mergedList.slice(0, MAX_ITEMS);

  if (!finalList.length) {
    console.warn("No fresh highlights returned; leaving existing file unchanged.");
    return;
  }

  const prevIds = prevList.map(x => x.id).join(",");
  const nextIds = finalList.map(x => x.id).join(",");

  fs.writeFileSync(OUT_PATH, JSON.stringify(finalList), "utf8");
  if (prevIds !== nextIds) bumpVersion();

  console.log(`Saved ${finalList.length} recent match highlights (pruned >7 days old).`);
  console.log("Sample:", finalList.slice(0, 5).map(x => `[${x.ch}] ${x.t} (${x.pub.slice(0, 10)})`));
  await refreshF1Data();
}

main().catch(e => {
  console.error("Fatal highlights error:", e);
  process.exit(1);
});
