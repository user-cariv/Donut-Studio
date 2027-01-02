// Donut AdBlocker — Portable MV3 Static Ruleset Compiler (1,000,000+ Unique Blocked Domains)
// Compiles EasyList, EasyPrivacy, Fanboy's Annoyance, Peter Lowe's, uBlock Filters, uBlock Badware,
// EasyList India, HaGeZi Multi PRO++, HaGeZi Full Threat Intelligence Feed (TIF), HaGeZi Pop-Up Ads,
// OISD Big, AdGuard DNS Filter, AdGuard Tracking Protection, Phishing Army, and StevenBlack Unified
// into 5 balanced MV3 static rulesets WITH @@ allowlist exception rules (priority 3).
const fs = require("fs");
const path = require("path");
const https = require("https");

const OUT_DIR = path.resolve(__dirname, "../Extension/rulesets");

const LISTS = [
  { name: "easylist", url: "https://easylist.to/easylist/easylist.txt", maxNet: 9000, maxAllow: 2000 },
  { name: "easyprivacy", url: "https://easylist.to/easylist/easyprivacy.txt", maxNet: 9000, maxAllow: 1500 },
  { name: "annoyances", url: "https://easylist.to/easylist/fanboy-annoyance.txt", maxNet: 4500, maxAllow: 900 },
  { name: "pgl", url: "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext", maxNet: 1500, maxAllow: 200 },
  { name: "ublock", url: "https://ublockorigin.github.io/uAssets/filters/filters.txt", maxNet: 5000, maxAllow: 1500 },
  { name: "badware", url: "https://ublockorigin.github.io/uAssets/filters/badware.txt", maxNet: 3500, maxAllow: 800 },
  { name: "easylist-ind", url: "https://easylist-downloads.adblockplus.org/indianlist.txt", maxNet: 1200, maxAllow: 300 },
  { name: "hagezi-pro-plus", url: "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/pro.plus.txt", maxNet: 0, maxAllow: 500, domainsOnly: true, maxDomains: 450000 },
  { name: "hagezi-tif", url: "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/tif.txt", maxNet: 0, maxAllow: 300, domainsOnly: true, maxDomains: 700000 },
  { name: "hagezi-popupads", url: "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/adblock/popupads.txt", maxNet: 0, maxAllow: 100, domainsOnly: true, maxDomains: 150000 },
  { name: "oisd-big", url: "https://big.oisd.nl/", maxNet: 0, maxAllow: 300, domainsOnly: true, maxDomains: 400000 },
  { name: "adguard-dns", url: "https://adguardteam.github.io/AdGuardSDNSFilter/Filters/filter.txt", maxNet: 0, maxAllow: 300, domainsOnly: true, maxDomains: 200000 },
  { name: "adguard-tracking", url: "https://filters.adtidy.org/extension/chromium/filters/3.txt", maxNet: 0, maxAllow: 300, domainsOnly: true, maxDomains: 150000 },
  { name: "phishing", url: "https://phishing.army/download/phishing_army_blocklist.txt", maxNet: 0, maxAllow: 0, plainHosts: true, maxDomains: 200000 },
  { name: "stevenblack", url: "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts", maxNet: 0, maxAllow: 0, plainHosts: true, maxDomains: 250000 }
];

const TYPE_MAP = {
  script: "script", image: "image", stylesheet: "stylesheet", object: "object",
  xmlhttprequest: "xmlhttprequest", xhr: "xmlhttprequest", subdocument: "sub_frame",
  frame: "sub_frame", ping: "ping", media: "media", font: "font", other: "other",
  websocket: "websocket", document: "main_frame"
};

const GLOBAL_ALLOW_DOMAINS = [
  "user-cariv.github.io", "supabase.co", "accounts.google.com", "appleid.apple.com",
  "login.microsoftonline.com", "github.com", "githubusercontent.com",
  "stripe.com", "paypal.com", "razorpay.com", "cashfree.com",
  "paytm.com", "phonepe.com", "whatsapp.com", "discord.com"
];

const DOMAIN_CHUNK = 1000;

function fetchText(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("too many redirects: " + url));
    const req = https.get(url, { timeout: 60000, headers: { "User-Agent": "DonutAdBlocker-Compiler/1.8" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).href;
        return fetchText(nextUrl, redirects + 1).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`${url} -> HTTP ${res.statusCode}`));
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.on("timeout", () => { req.destroy(); reject(new Error("timeout " + url)); });
  });
}

function cleanDomain(d) {
  d = d.trim().toLowerCase();
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(d) || d.length > 253) return null;
  if (d === "localhost" || d.endsWith(".local")) return null;
  return d;
}

function safeAsciiUrlFilter(p) {
  if (!p || p.length < 4 || p.length > 220 || /[^\x21-\x7e]/.test(p)) return null;
  if (p.includes("@@") || p.includes("$") || p.includes("##")) return null;
  const body = p.startsWith("||") ? p.slice(2) : p.startsWith("|") ? p.slice(1) : p;
  if ((body.endsWith("|") ? body.slice(0, -1) : body).includes("|")) return null;
  return p;
}

function parseFilterList(text, def) {
  const { maxNet, maxAllow, domainsOnly, plainHosts, maxDomains = Infinity } = def;
  const blockDomains = new Set();
  const allowDomains = new Set();
  const blockRules = [];
  const allowRules = [];
  const seenBlock = new Set();
  const seenAllow = new Set();

  for (const raw of text.split("\n")) {
    let line = raw.trim();
    if (!line || line[0] === "!" || line[0] === "#" || line[0] === "[") continue;

    if (plainHosts) {
      if (blockDomains.size >= maxDomains) break;
      const dom = cleanDomain(line.split(/\s+/).pop());
      if (dom) blockDomains.add(dom);
      continue;
    }

    if (line.includes("##") || line.includes("#@#") || line.includes("#?#") || line.includes("#$#") || line.includes("#%#")) continue;

    const isAllow = line.startsWith("@@");
    if (isAllow) line = line.slice(2);
    if (!line.startsWith("||")) continue;

    let pattern = line;
    let opts = "";
    const di = line.lastIndexOf("$");
    if (di !== -1) { pattern = line.slice(0, di); opts = line.slice(di + 1); }
    pattern = safeAsciiUrlFilter(pattern);
    if (!pattern) continue;

    const exactMatch = /^\|\|((?:[a-z0-9-]+\.)+[a-z]{2,})\^$/i.exec(pattern);
    if (domainsOnly) {
      if (exactMatch && !opts) {
        const dom = cleanDomain(exactMatch[1]);
        if (dom) {
          if (isAllow) allowDomains.add(dom);
          else if (blockDomains.size < maxDomains) blockDomains.add(dom);
        }
      }
      continue;
    }

    const types = [];
    const initDomains = [];
    const exInitDomains = [];
    let third = false, first = false, ok = true, important = false;

    if (opts) {
      for (const rawOpt of opts.split(",")) {
        const o = rawOpt.trim().toLowerCase();
        if (!o) continue;
        if (o === "third-party" || o === "3p") third = true;
        else if (o === "~third-party" || o === "1p" || o === "first-party") first = true;
        else if (o === "important") important = true;
        else if (o === "popup") types.push("main_frame");
        else if (o === "all") { /* default */ }
        else if (o.startsWith("domain=") || o.startsWith("from=")) {
          const val = o.slice(o.indexOf("=") + 1);
          for (const d of val.split("|")) {
            const neg = d.startsWith("~");
            const cd = cleanDomain(neg ? d.slice(1) : d);
            if (!cd) { ok = false; break; }
            (neg ? exInitDomains : initDomains).push(cd);
          }
          if (!ok) break;
        } else if (Object.hasOwn(TYPE_MAP, o)) types.push(TYPE_MAP[o]);
        else { ok = false; break; }
      }
    }
    if (!ok || (third && first)) continue;
    if (!isAllow && types.includes("main_frame") && opts.toLowerCase().includes("document")) continue;

    if (exactMatch && !types.length && !initDomains.length && !exInitDomains.length && !third && !first) {
      const dom = cleanDomain(exactMatch[1]);
      if (dom) (isAllow ? allowDomains : blockDomains).add(dom);
      continue;
    }

    const uniqueTypes = [...new Set(types)].filter((t) => !(!isAllow && t === "main_frame" && !opts.toLowerCase().includes("popup")));
    if (types.length && !uniqueTypes.length) continue;

    const cond = exactMatch ? { requestDomains: [cleanDomain(exactMatch[1])].filter(Boolean) } : { urlFilter: pattern };
    if (cond.requestDomains && !cond.requestDomains.length) continue;
    if (uniqueTypes.length) cond.resourceTypes = uniqueTypes;
    if (third) cond.domainType = "thirdParty";
    else if (first) cond.domainType = "firstParty";
    if (initDomains.length) cond.initiatorDomains = [...new Set(initDomains)].slice(0, 50);
    if (exInitDomains.length) cond.excludedInitiatorDomains = [...new Set(exInitDomains)].slice(0, 50);

    const key = JSON.stringify(cond);
    if (isAllow) {
      // Never emit global allow rules for major ad scripts without explicit initiatorDomains
      if (!initDomains.length && /(googlesyndication|doubleclick|googleadservices|adservice\.google|taboola|outbrain|popads|popcash|adsterra|propellerads)/i.test(pattern)) {
        continue;
      }
      if (allowRules.length < maxAllow && !seenAllow.has(key)) {
        seenAllow.add(key);
        if (uniqueTypes.includes("main_frame")) cond.resourceTypes = ["main_frame", "sub_frame"];
        allowRules.push({ priority: 3, action: { type: "allow" }, condition: cond });
      }
    } else if (blockRules.length < maxNet && !seenBlock.has(key)) {
      seenBlock.add(key);
      blockRules.push({ priority: important ? 2 : 1, action: { type: "block" }, condition: cond });
    }
  }
  return { blockDomains, allowDomains, blockRules, allowRules };
}

function packGroup(name, parts, dedupeAgainst = new Set()) {
  const blockDomains = new Set();
  const allowDomains = new Set(GLOBAL_ALLOW_DOMAINS);
  const blockRules = [];
  const allowRules = [];
  for (const p of parts) {
    for (const d of p.blockDomains) {
      if (!dedupeAgainst.has(d)) blockDomains.add(d);
    }
    for (const d of p.allowDomains) allowDomains.add(d);
    for (const r of p.blockRules) blockRules.push(r);
    for (const r of p.allowRules) allowRules.push(r);
  }
  for (const d of allowDomains) blockDomains.delete(d);

  const rules = [];
  let id = 1;
  const sb = [...blockDomains].sort();
  for (let i = 0; i < sb.length; i += DOMAIN_CHUNK) {
    rules.push({ id: id++, priority: 1, action: { type: "block" }, condition: { requestDomains: sb.slice(i, i + DOMAIN_CHUNK) } });
  }
  const sa = [...allowDomains].sort();
  for (let i = 0; i < sa.length; i += DOMAIN_CHUNK) {
    rules.push({ id: id++, priority: 3, action: { type: "allow" }, condition: { requestDomains: sa.slice(i, i + DOMAIN_CHUNK) } });
  }
  for (const r of blockRules) rules.push({ id: id++, ...r });
  for (const r of allowRules) rules.push({ id: id++, ...r });

  const json = JSON.stringify(rules);
  fs.writeFileSync(path.join(OUT_DIR, `${name}.json`), json, "utf8");
  console.log(`[${name}] rules=${rules.length} domains=${sb.length} allows=${sa.length + allowRules.length} size=${(Buffer.byteLength(json) / 1024 / 1024).toFixed(2)} MB`);
  return blockDomains;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = {};
  for (const def of LISTS) {
    process.stdout.write(`Fetching ${def.name}... `);
    try {
      const text = await fetchText(def.url);
      console.log(`${(text.length / 1024 / 1024).toFixed(2)} MB`);
      results[def.name] = parseFilterList(text, def);
    } catch (e) {
      console.log(`SKIPPED (${e.message})`);
      results[def.name] = { blockDomains: new Set(), allowDomains: new Set(), blockRules: [], allowRules: [] };
    }
  }
  const s1 = packGroup("easylist", [results.easylist, results.pgl, results["easylist-ind"]]);
  const s2 = packGroup("easyprivacy", [results.easyprivacy, results["adguard-tracking"], results["oisd-big"], results["adguard-dns"]], s1);
  const seen = new Set([...s1, ...s2]);
  const s3 = packGroup("annoyances", [results.annoyances, results["hagezi-popupads"]], seen);
  for (const d of s3) seen.add(d);
  const s4 = packGroup("ublock", [results.ublock, results.badware], seen);
  for (const d of s4) seen.add(d);
  const s5 = packGroup("threat", [results["hagezi-pro-plus"], results["hagezi-tif"], results.phishing, results.stevenblack], seen);
  console.log(`\nGRAND TOTAL UNIQUE BLOCKED DOMAINS: ${seen.size + s5.size}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
