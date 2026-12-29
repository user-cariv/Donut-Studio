// Donut Blocker - community filter lists (EasyList, EasyPrivacy, Fanboy's Annoyance, Peter Lowe, uBlock, Badware).
// Downloads the lists, converts the safe subset to Chrome declarativeNetRequest rules
// and cosmetic (hide) selectors, and stores them. background.js turns them into rules.

const LIST_DEFS = {
  easylist: {
    url: "https://easylist.to/easylist/easylist.txt",
    headerCheck: (t) => t.startsWith("[Adblock Plus ") && t.toLowerCase().includes("! title: easylist"),
    minItems: 10000
  },
  easyprivacy: {
    url: "https://easylist.to/easylist/easyprivacy.txt",
    headerCheck: (t) => t.startsWith("[Adblock Plus ") && t.toLowerCase().includes("! title: easyprivacy"),
    minItems: 10000
  },
  fanboy: {
    url: "https://easylist.to/easylist/fanboy-annoyance.txt",
    headerCheck: (t) => t.startsWith("[Adblock Plus ") && t.toLowerCase().includes("fanboy's annoyance"),
    minItems: 1000
  },
  pgl: {
    url: "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext",
    headerCheck: (t) => t.startsWith("[Adblock Plus ") && t.toLowerCase().includes("peter lowe"),
    minItems: 1000
  },
  ublock: {
    url: "https://ublockorigin.github.io/uAssets/filters/filters.txt",
    headerCheck: (t) => t.toLowerCase().includes("! title: ublock filters"),
    minItems: 200
  },
  badware: {
    url: "https://ublockorigin.github.io/uAssets/filters/badware.txt",
    headerCheck: (t) => t.toLowerCase().includes("badware"),
    minItems: 200
  }
};

const LIST_URLS = Object.fromEntries(Object.entries(LIST_DEFS).map(([k, v]) => [k, v.url]));

const TYPE_MAP = {
  script: "script",
  image: "image",
  stylesheet: "stylesheet",
  object: "object",
  xmlhttprequest: "xmlhttprequest",
  subdocument: "sub_frame",
  ping: "ping",
  media: "media",
  font: "font",
  other: "other",
  websocket: "websocket"
};

// Keep space for allow/custom/builtin rules even on Chromium 111–119 (5,000 dynamic rule cap).
const MAX_NET = 3400;
const MAX_DOMAINS = 180000;
const MAX_COSM = 3500;

const BAD_SELECTOR = /:-abp-|:has-text|:xpath|:matches-|:remove|\+js\(|:style|:upward|:nth-ancestor|:min-text|:watch-attr/;

function parseList(text, out) {
  for (let line of text.split("\n")) {
    line = line.trim();
    if (!line || line[0] === "!" || line[0] === "[" || line.startsWith("@@")) continue;

    // Cosmetic (element hiding) rules
    const ci = line.indexOf("##");
    if (ci !== -1) {
      if (line.includes("#@#")) continue;
      const hosts = line.slice(0, ci);
      const sel = line.slice(ci + 2);
      if (!sel || sel.length > 200 || BAD_SELECTOR.test(sel)) continue;
      if (/[{}]|\/\*|\*\//.test(sel)) continue; // never let a list inject its own CSS
      if (!hosts) {
        if (out.generic.length < MAX_COSM) out.generic.push(sel);
      } else if (!hosts.includes("~") && out.hostCount < MAX_COSM) {
        for (const h of hosts.split(",")) (out.hosts[h] = out.hosts[h] || []).push(sel);
        out.hostCount++;
      }
      continue;
    }
    if (line.includes("#?#") || line.includes("#$#") || line.includes("#%#") || line.includes("#@")) continue;

    // Network rules: only the safe, common "||domain^..." form
    if (!line.startsWith("||")) continue;
    let pattern = line;
    let opts = "";
    const di = line.lastIndexOf("$");
    if (di !== -1) {
      pattern = line.slice(0, di);
      opts = line.slice(di + 1);
    }
    if (pattern.length < 6 || /[^\x21-\x7e]/.test(pattern)) continue;

    const types = [];
    let third = false;
    let ok = true;
    if (opts) {
      for (const o of new Set(opts.split(","))) {
        if (o === "third-party" || o === "3p") third = true;
        else if (o === "popup") continue; // allow safe fallback matching for popup-ad domains
        else if (o === "important") continue;
        else if (Object.hasOwn(TYPE_MAP, o)) types.push(TYPE_MAP[o]);
        else { ok = false; break; }
      }
    }
    if (!ok) continue;

    // Exact domain anchors share one requestDomains rule per batch. Keep
    // resource type and third-party restrictions on their original filters.
    if (!types.length && !third && /^\|\|(?:[a-z0-9-]+\.)+[a-z]{2,}\^$/i.test(pattern)) {
      if (out.domains.size < MAX_DOMAINS) out.domains.add(pattern.slice(2, -1).toLowerCase());
      continue;
    }
    if (out.net.length < MAX_NET) {
      const key = pattern + "|" + types.join() + "|" + third;
      if (!out.seen.has(key)) {
        out.seen.add(key);
        out.net.push({ p: pattern, t: types, tp: third });
      }
    }
  }
}

async function updateLists() {
  const s = await chrome.storage.local.get({ lists: {}, listsInfo: {} });
  const selection = (lists) => Object.keys(LIST_DEFS).filter((key) => lists[key]).join(",");
  const source = selection(s.lists);
  const rules = [];
  const cosmetic = {};
  let networkCount = 0, cosmeticCount = 0, remaining = MAX_NET, available = MAX_DOMAINS;
  const errors = [];
  let loaded = 0;
  let wanted = 0;

  for (const [key, def] of Object.entries(LIST_DEFS)) {
    if (!s.lists[key]) continue;
    wanted++;
    try {
      const res = await fetch(def.url, {
        cache: "no-store", redirect: "error", credentials: "omit", signal: AbortSignal.timeout(25000)
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let size = 0, text = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8 * 1024 * 1024) {
          await reader.cancel();
          throw new Error("Filter list exceeds the download limit");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      if (!def.headerCheck(text.slice(0, 4096))) throw new Error("Unexpected filter list");
      const out = { net: [], generic: [], hosts: Object.create(null), hostCount: 0, domains: new Set(), seen: new Set() };
      parseList(text, out);
      if (out.domains.size + out.net.length + out.generic.length + out.hostCount < def.minItems) {
        throw new Error("Incomplete filter list");
      }
      const domains = [...out.domains].sort().slice(0, available);
      available -= domains.length;
      for (let i = 0; i < domains.length; i += 500) {
        rules.push({ source: key, domains: domains.slice(i, i + 500) });
      }
      const filters = out.net.slice(0, remaining);
      remaining -= filters.length;
      for (const filter of filters) rules.push({ ...filter, source: key });
      networkCount += domains.length + filters.length;
      cosmetic[key] = { generic: out.generic, hosts: out.hosts };
      cosmeticCount += out.generic.length + out.hostCount;
      loaded++;
    } catch (e) {
      errors.push(key);
    }
  }

  // A slower download must not overwrite a newer selection.
  const current = await chrome.storage.local.get({ lists: {} });
  if (source !== selection(current.lists)) return;
  if (wanted === 0) {
    await chrome.storage.local.set({
      listRules: [],
      listCosmetic: {},
      listsInfo: { updated: Date.now(), net: 0, cosmetic: 0, errors: [] }
    });
    return;
  }
  if (!loaded || (errors.length && s.listsInfo.source === source && s.listsInfo.complete)) {
    if (s.listsInfo.source && s.listsInfo.source !== source) {
      await chrome.storage.local.set({ listRules: [], listCosmetic: {}, listsInfo: { errors, failedAt: Date.now() } });
    } else {
      await chrome.storage.local.set({ listsInfo: { ...s.listsInfo, errors, failedAt: Date.now() } });
    }
    return;
  }
  await chrome.storage.local.set({
    listRules: rules,
    listCosmetic: cosmetic,
    listsInfo: {
      updated: Date.now(),
      source,
      complete: errors.length === 0,
      net: networkCount,
      cosmetic: cosmeticCount,
      errors
    }
  });
}
