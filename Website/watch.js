/* Donut Watch — Streaming Engine (Aniwatch Live Catalog & Episodes + Donut Studio Integration) */
(() => {
  "use strict";

  const ANIWATCH_API = "https://aniwatch.co.at/wp-json/hianime/v1";
  const STORE_PREFIX = "donut_watch_u_v3";
  const TV_UA_RX = /Web0S|webOS|NetCast|Tizen|SMART-TV|SmartTV|Android.*TV|BRAVIA|AFT[A-Z0-9]|MIBOX|SHIELD|GoogleTV|Hisense|VIDAA|Viera|Opera TV|HbbTV|AppleTV|Xbox|PlayStation/i;
  let tvMode = TV_UA_RX.test(navigator.userAgent || "") || /[?&]app=tv(?:&|$)/i.test(location.search);
  if (tvMode) {
    document.documentElement.classList.add("tv-mode");
    document.body.classList.add("tv-mode");
  }
  const WATCH_UA_RX = /WatchOS|Apple Watch|Wear OS|Android.*Watch|SM-R\d|SM-L\d|Pixel Watch/i;
  const FORCE_WATCH_PARAM = /[?&]app=watch(?:&|$)/i.test(location.search);
  const isTinyWristViewport = () => {
    const sw = Math.min(window.innerWidth || 9999, window.screen?.width || 9999);
    const sh = Math.max(window.innerHeight || 9999, window.screen?.height || 9999);
    return sw <= 290 && sh <= 360;
  };
  let smartwatchMode = !tvMode && (FORCE_WATCH_PARAM || WATCH_UA_RX.test(navigator.userAgent || "") || isTinyWristViewport());
  if (smartwatchMode) {
    document.documentElement.classList.add("smartwatch-mode");
    document.body.classList.add("smartwatch-mode");
    // Support Digital Crown / rotary bezel wheel events cleanly inside overlays and main page
    window.addEventListener("wheel", ev => {
      if (!smartwatchMode) return;
      const dy = ev.deltaY || 0;
      if (!dy || ev.target?.closest?.(".row")) return;
      const ol = document.getElementById("overlay");
      if (ol?.classList.contains("open")) {
        const sc = ev.target?.closest?.(".player-sheet, .sheet") || ol;
        sc.scrollTop += dy;
      } else {
        window.scrollBy(0, dy);
      }
    }, { passive: true });
  }
  const BROWSE_STEP = tvMode ? 12 : (smartwatchMode ? 16 : 48);
  function tvImg(url, isBackdrop = false) {
    if (!tvMode || !url) return url;
    if (isBackdrop) return url.replace("https://image.tmdb.org/t/p/w1280/", "https://image.tmdb.org/t/p/w780/");
    return url.replace("https://image.tmdb.org/t/p/w500/", "https://image.tmdb.org/t/p/w342/");
  }

  const CINEMA_MOVIES = [
    { tmdb: 872585, tmdbType: "movie", t: "Oppenheimer", y: 2023, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "3h 0m", n: 1, mins: 180, s: 8.3, a: "16+", g: ["Drama", "Thriller"], d: "A brilliant physicist builds a weapon that changes the world — and haunts him for the rest of his life.", c: ["#431407", "#ea580c"], gl: "O", tag: "trending" },
    { tmdb: 414906, tmdbType: "movie", t: "The Batman", y: 2022, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "2h 56m", n: 1, mins: 176, s: 7.8, a: "16+", g: ["Crime", "Action", "Mystery"], d: "A brooding vigilante follows a killer's riddles through a rotting, rain-soaked Gotham.", c: ["#09090b", "#7f1d1d"], gl: "B" },
    { tmdb: 603692, tmdbType: "movie", t: "John Wick: Chapter 4", y: 2023, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "2h 49m", n: 1, mins: 169, s: 7.7, a: "18+", g: ["Action", "Thriller", "Crime"], d: "A hunted assassin fights through Osaka, Berlin and Paris for one last shot at a new life.", c: ["#1e1b4b", "#db2777"], gl: "JW", tag: "trending" },
    { tmdb: 157336, tmdbType: "movie", t: "Interstellar", y: 2014, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "2h 49m", n: 1, mins: 169, s: 8.7, a: "13+", g: ["Sci-Fi", "Drama", "Adventure"], d: "Explorers cross a wormhole searching for a new home while time slips away from the people they love.", c: ["#0c1a2e", "#38bdf8"], gl: "I" },
    { tmdb: 27205, tmdbType: "movie", t: "Inception", y: 2010, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "2h 28m", n: 1, mins: 148, s: 8.8, a: "13+", g: ["Sci-Fi", "Action", "Thriller"], d: "A thief who steals secrets from dreams takes one last job: plant an idea inside a mind.", c: ["#111827", "#0ea5e9"], gl: "IN", tag: "trending" },
    { tmdb: 299534, tmdbType: "movie", t: "Avengers: Endgame", y: 2019, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "3h 1m", n: 1, mins: 181, s: 8.4, a: "13+", g: ["Action", "Adventure", "Drama"], d: "The surviving heroes assemble for one impossible mission to undo the snap.", c: ["#172554", "#7c3aed"], gl: "A", tag: "trending" },
    { tmdb: 496243, tmdbType: "movie", t: "Parasite", y: 2019, k: "Movie", type: "Movie", section: "Cinema", sub: "Hollywood", e: "2h 12m", n: 1, mins: 132, s: 8.5, a: "16+", g: ["Thriller", "Drama", "Comedy"], d: "A poor family schemes its way into a rich household, one forged résumé at a time.", c: ["#1c1917", "#65a30d"], gl: "P" },
    { tmdb: 20453, tmdbType: "movie", lang: "hi", t: "3 Idiots", y: 2009, k: "Movie", type: "Movie", section: "Cinema", sub: "Bollywood", e: "2h 50m", n: 1, mins: 170, s: 8.4, a: "13+", g: ["Comedy", "Drama"], d: "Three engineering students question a system that grades pressure over real learning.", c: ["#713f12", "#f59e0b"], gl: "3I", tag: "trending" },
    { tmdb: 360814, tmdbType: "movie", lang: "hi", t: "Dangal", y: 2016, k: "Movie", type: "Movie", section: "Cinema", sub: "Bollywood", e: "2h 41m", n: 1, mins: 161, s: 8.3, a: "7+", g: ["Drama", "Sports"], d: "A former wrestler trains his daughters to fight for gold — and against every expectation.", c: ["#422006", "#dc2626"], gl: "D" }
  ];

  const CINEMA_SERIES = [
    { tmdb: 1396, tmdbType: "tv", t: "Breaking Bad", y: 2008, k: "Series", type: "Web Series", section: "Cinema", sub: "Web Series", e: "5 Seasons · 62 Episodes", n: 62, seasons: 5, seasonsList: [{ se: 1, ep: 7 }, { se: 2, ep: 13 }, { se: 3, ep: 13 }, { se: 4, ep: 13 }, { se: 5, ep: 16 }], s: 9.5, a: "18+", g: ["Crime", "Drama", "Thriller"], d: "A chemistry teacher turned meth cook builds an empire one lie at a time.", c: ["#052e16", "#16a34a"], gl: "BB", tag: "trending" },
    { tmdb: 66732, tmdbType: "tv", t: "Stranger Things", y: 2016, k: "Series", type: "Web Series", section: "Cinema", sub: "Web Series", e: "4 Seasons · 42 Episodes", n: 42, seasons: 4, s: 8.6, a: "16+", g: ["Sci-Fi", "Drama", "Horror"], d: "A small town, a missing boy, and a girl with powers open a door to the Upside Down.", c: ["#180505", "#dc2626"], gl: "ST", tag: "trending" },
    { tmdb: 101352, tmdbType: "tv", lang: "hi", t: "Panchayat", y: 2020, k: "Series", type: "Web Series", section: "Cinema", sub: "Web Series", e: "5 Seasons · 40 Episodes", n: 40, seasons: 5, seasonsList: [{ se: 1, ep: 8 }, { se: 2, ep: 8 }, { se: 3, ep: 8 }, { se: 4, ep: 8 }, { se: 5, ep: 8 }], s: 8.9, a: "13+", g: ["Comedy", "Drama"], d: "An engineering graduate becomes secretary of a village panchayat and slowly starts to belong.", c: ["#365314", "#f59e0b"], gl: "PA", tag: "trending" }
  ];

  const FALLBACK_ANIME = [
    { aid: 6920, al: 145064, tmdb: 95479, tt: "tv", tmdbSe: 2, slug: "jujutsu-kaisen-2nd-season", t: "Jujutsu Kaisen 2nd Season", y: 2023, k: "Series", sub: "Anime Series", e: "24 Episodes", n: 24, s: 8.9, a: "16+", g: ["Action", "Fantasy", "Supernatural"], d: "A student swallows a cursed finger and enters a secret war against curses.", c: ["#1e1b4b", "#7c3aed"], gl: "呪", tag: "trending", art: "watch-hero-jjk.jpg" },
    { aid: 6066, al: 142329, tmdb: 85937, tt: "tv", tmdbSe: 3, slug: "demon-slayer-entertainment-district-arc", t: "Demon Slayer: Entertainment District Arc", y: 2021, k: "Series", sub: "Anime Series", e: "11 Episodes", n: 11, s: 8.9, a: "16+", g: ["Action", "Fantasy", "Shounen"], d: "Tanjiro and Tengen Uzui infiltrate the red-light district to hunt an Upper Rank demon.", c: ["#052e2b", "#14b8a6"], gl: "鬼", tag: "trending", art: "watch-hero-demon-slayer.jpg" },
    { aid: 5148, al: 154587, tmdb: 209867, tt: "tv", slug: "frieren-beyond-journeys-end", t: "Frieren: Beyond Journey's End", y: 2023, k: "Series", sub: "Anime Series", e: "28 Episodes", n: 28, s: 9.4, a: "13+", g: ["Adventure", "Drama", "Fantasy"], d: "After the hero party saves the world, an immortal elf travels north to understand human connection.", c: ["#1e293b", "#94a3b8"], gl: "葬", tag: "trending", art: "watch-hero-frieren.jpg" },
    { aid: 42, al: 21, tmdb: 37854, tt: "tv", slug: "one-piece", t: "One Piece", y: 1999, k: "Series", sub: "Anime Series", e: "1180 Episodes", n: 1180, s: 8.7, a: "13+", g: ["Action", "Adventure", "Fantasy"], d: "Monkey D. Luffy sets sail across the Grand Line to find the legendary One Piece.", c: ["#7c2d12", "#f59e0b"], gl: "海", tag: "trending", art: "watch-hero-one-piece.jpg" }
  ];

  const LOGO_SVG = '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false"><g mask="url(#dwBite)"><circle cx="24" cy="24" r="17.8" fill="url(#dwCrust)"/><circle cx="23.6" cy="23.4" r="15" fill="url(#dwFrost)"/><circle cx="24" cy="24" r="7.9" fill="url(#dwHole)"/><path d="M29.5 13.2l3.2-1" stroke="#fff8f0" stroke-width="2" stroke-linecap="round"/><path d="M35.2 20.5l1 3.3" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/><path d="M31.5 31.8l-2.7 2.2" stroke="#fff8f0" stroke-width="2" stroke-linecap="round"/><path d="M20.5 35.2l3.4-.7" stroke="#ffd166" stroke-width="2" stroke-linecap="round"/><path d="M12.2 28.5l3.4.8" stroke="#fff8f0" stroke-width="2" stroke-linecap="round"/></g><path d="M21.4 19.6 29.6 24l-8.2 4.4Z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
  const PLAY = '<svg width="14" height="16" viewBox="7 4.5 13 15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const PLUS = '<svg width="14" height="14" viewBox="4 4 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const CHECK = '<svg width="15" height="12" viewBox="2 5 20 14" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>';
  const HEART = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.9-10-9.3C.4 8.6 2.3 5 5.7 5c2 0 3.4 1.1 4.3 2.4h4C15 6.1 16.4 5 18.3 5c3.4 0 5.3 3.6 3.7 6.7C19.5 16.1 12 21 12 21z" transform="scale(.92) translate(1,0)"/></svg>';
  const THUMBUP = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>';
  const SHAREICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';
  const XICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  const ANIME_HERO_AIDS = [6920, 6066, 5148, 42];
  const SUBS = {
    Anime: ["All", "Anime Series", "Anime Movies"],
    "Comics & Manga": ["All", "Manga", "Comics"],
    Cinema: ["All", "Hollywood", "Bollywood", "Web Series"],
    Cartoons: ["All", "Cartoon Series", "Cartoon Movies"],
    Sports: ["All", "Live", "Highlights", "F1", "Upcoming", "Basketball", "American Football", "Football", "Fight", "Cricket", "Darts", "Other"]
  };
  const ANIME_GENRES = ["All", "Action", "Adventure", "Comedy", "Drama", "Fantasy", "Isekai", "Mystery", "Romance", "School", "Sci-Fi", "Shounen", "Slice of Life", "Sports", "Supernatural", "Psychological"];
  const COMICS_GENRES = ["All", "Manga", "Comics", "Action", "Adventure", "Superheroes", "Fantasy", "Sci-Fi", "Drama", "Comedy", "Horror", "Mystery", "Crime", "Marvel", "DC", "Image"];
  const CINEMA_GENRES = ["All", "Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy", "Horror", "Mystery", "Romance", "Sci-Fi", "Series", "Thriller"];
  const CARTOON_GENRES = ["All", "Action", "Adventure", "Comedy", "Drama", "Family", "Fantasy", "Kids", "Mystery", "Sci-Fi", "Superhero", "Supernatural"];
  const SPORTS_GENRES = ["All", "Live", "Highlights", "F1", "Upcoming", "NBA", "NFL", "Premier League", "UFC", "WWE", "Cricket", "Football", "Basketball", "Darts"];
  const SPORTS_API_BASES = ["https://reedstreams.pk"];
  const F1_SOURCE_URL = "https://f1net1.dpdns.org/source.txt";
  const DEAD_F1_HOSTS_RX = /(?:^|\.)(?:taifood-blog\.asia|videocdn-4726\.website|westreamf1\.(?:com|st))$/i;
  const F1_LIVE_BUFFER_MS = 20 * 60 * 1000;
  const SPORT_CAT_NAMES = {
    "american-football": "American Football",
    basketball: "Basketball",
    football: "Football",
    baseball: "Baseball",
    hockey: "Hockey",
    "motor-sports": "Motor Sports",
    fight: "Fight",
    tennis: "Tennis",
    rugby: "Rugby",
    golf: "Golf",
    afl: "AFL",
    cricket: "Cricket",
    billiards: "Billiards",
    darts: "Darts",
    other: "Other"
  };
  const CINEMA_PALETTES = [
    ["#0c1a2e", "#38bdf8"], ["#431407", "#ea580c"], ["#1e1b4b", "#7c3aed"],
    ["#052e16", "#16a34a"], ["#450a0a", "#ef4444"], ["#713f12", "#f59e0b"],
    ["#0f172a", "#0ea5e9"], ["#134e4a", "#14b8a6"], ["#292524", "#d97706"]
  ];
  const NAV_FOR_SECTION = { Home: "home", Anime: "anime", "Comics & Manga": "comics", Cinema: "cinema", Cartoons: "cartoons", Sports: "sports" };
  const SECTION_ORDER = ["Home", "Anime", "Comics & Manga", "Cinema", "Cartoons", "Sports"];

  let CATALOG = [];
  const epCache = new Map();
  const srvCache = new Map();
  const comicManifestCache = new Map();
  const COMICS_BUCKET_URL = `${String(window.DONUT_SUPABASE_CONFIG?.url || "https://qigzqfntaokxnsfcejiy.supabase.co").replace(/\/+$/, "")}/storage/v1/object/public/watch-comics`;
  const reader = { id: null, manifest: null, chIdx: 0, page: 1, mode: "scroll", wide: false, observer: null };

  const state = {
    watchlist: {},
    liked: {},
    section: "Home",
    sub: "All",
    genre: "All",
    query: "",
    heroIdx: 0,
    heroTimer: null,
    browseLimit: BROWSE_STEP,
    continueWatching: [],
    cwDeleted: {},
    unloadedCW: []
  };

  const player = {
    id: null,
    ep: 1,
    season: 1,
    epId: 0,
    epTitle: "",
    servers: [],
    activeServerIdx: 0,
    embedUrl: "",
    t: 0,
    dur: 1440,
    playing: false,
    timer: null,
    streamTimer: null
  };

  let currentDetail = null;
  let detailTab = "episodes";
  let currentSeason = 1;
  let epShown = 12;
  let epRangeStart = 0;
  let epFilter = "";
  let pendingPlay = null;
  const EP_TITLES = ["The Beginning", "A New Path", "Turning Point", "The Promise", "Into the Fire", "What Was Lost", "No Way Back", "The Reckoning", "Quiet Before", "Crossroads", "The Truth Surfaces", "Standing Tall", "Beyond the Limit", "Fading Light", "The Long Night", "Reunion", "Breaking Point", "The Answer", "Ashes and Embers", "Homeward", "The Final Lesson", "Everything Changes", "Last Stand", "A New Dawn"];

  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byId = id => CATALOG[id];
  const findByAid = aid => CATALOG.find(x => x.aid === aid);
  const findIdByTitle = t => CATALOG.findIndex(x => x.t === t);
  const grad = x => `linear-gradient(160deg,${x.c[0]} 0%,${x.c[1]} 130%)`;
  const glSize = (x, base) => x.gl.length > 1 ? Math.round(base * 0.62) : base;
  const badgeLabel = x => x.section === "Sports"
    ? (x.isHighlight ? "HIGHLIGHTS" : x.isLive ? "LIVE" : String(x.league || x.sub || "SPORTS").toUpperCase())
    : x.isComic
      ? (x.isManga ? "MANGA" : "COMICS")
      : ({ "Anime Series": "ANIME", "Anime Movies": "ANIME MOVIE", Hollywood: "HOLLYWOOD", Bollywood: "BOLLYWOOD", "Web Series": "WEB SERIES", "Cartoon Series": "CARTOON", "Cartoon Movies": "CARTOON MOVIE" }[x.sub] || x.section.toUpperCase());
  const typeClass = x => x.section === "Sports"
    ? (x.isHighlight ? "t-cartoon" : x.isLive ? "t-live" : "t-movie")
    : x.isComic ? (x.isManga ? "t-manga" : "t-comic") : x.section === "Cartoons" ? "t-cartoon" : x.section === "Cinema" ? (x.sub === "Web Series" ? "t-series" : "t-movie") : "t-anime";
  const seasonsOf = x => x.type === "Movie" ? 0 : (Array.isArray(x.seasonsList) && x.seasonsList.length ? x.seasonsList.length : (x.seasons || Math.max(1, Math.min(8, Math.ceil((x.n || 1) / 24)))));
  const seasonEpisodeCount = (x, se) => {
    if (Array.isArray(x.seasonsList) && x.seasonsList.length) {
      const found = x.seasonsList.find(s => Number(s.se) === Number(se));
      if (found) return Math.max(1, Number(found.ep || 1));
    }
    const seasons = seasonsOf(x);
    const perSeason = Math.ceil((x.n || 10) / Math.max(1, seasons));
    const start = (se - 1) * perSeason;
    return Math.max(1, Math.min(perSeason, (x.n || 10) - start));
  };

  function getSignedInUserId() {
    const uid = window.DonutAccount?.getUserId?.();
    if (uid) return uid;
    const u = window.DonutAccount?.getUser?.();
    return u ? (u.id || u.email || u.username || u.name || "member") : null;
  }

  const party = { id: new URLSearchParams(location.search).get("party") || "", itemId: 0, itemKey: "", selectedItemId: 0, messages: [], channel: null, channelStatus: "connecting", mediaStatus: "", selfId: "", joinedAt: 0, members: [], peers: new Map(), peerCreating: new Map(), remoteStreams: new Map(), peerMedia: new Map(), pendingIce: new Map(), pendingRenegotiate: new Set(), iceRetries: new Map(), iceTimers: new Map(), makingOffer: new Set(), toggling: new Set(), readyPeers: new Set(), peerReadyEpoch: new Map(), peerLoading: new Map(), syncEpoch: 0, syncWaitTimer: 0, audioBlocked: false, docked: false, localStream: null, media: { audio: false, video: false }, playbackPaused: false, stateTimer: 0, audioCtx: null, analysers: new Map(), speakerTimer: 0, chimeCtx: null, presencePrimed: false, screenLocalStream: null, screenLocalVideo: null, screenLocalAudio: null, screenSharerId: "", screenSharerName: "", screenStartedAt: 0, screenHasAudio: false, screenStreamId: "", screenVideoTrackId: "", screenAudioTrackId: "", screenRemoteStream: null, screenExpanded: false, screenCardCollapsed: false, screenDismissedKey: "", screenMuted: false, screenVolume: 1, screenBusy: false, screenPromptOpen: false, screenStatsTimer: 0, screenLiveMeta: "", screenSbRatio: 0, relayChan: null, relayJoined: false, relayPeers: new Set(), relayTimers: new Map(), relayAudioCtx: null, relayVoiceGain: null, relayScrGain: null, relaySched: new Map(), relayMicStop: null, relayScrAudioStop: null, relayCamTimer: 0, relayCamCanvas: null, relayCamVid: null, relayScrTimer: 0, relayScrCanvas: null, relayScrVid: null, relayScrBusy: false, relayCamExpire: new Map(), relayScrExpire: 0, relayScrActive: false, relayLastScrAt: 0 };
  const PARTY_SCREEN_VIDEO_CONSTRAINTS = { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 60, max: 60 }, displaySurface: "browser" };
  const PARTY_SCREEN_AUDIO_CONSTRAINTS = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 } };
  const PARTY_SCREEN_BUDGET_BPS = 24000000; // Match Donut Launcher 1080p 60fps budget (24 Mbps shared across viewers)
  const PARTY_ICE_CONFIG = {
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun3.l.google.com:19302" },
      { urls: "stun:stun4.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:global.stun.twilio.com:3478" },
      ...(Array.isArray(window.DONUT_TURN_SERVERS) ? window.DONUT_TURN_SERVERS : [])
    ],
    iceCandidatePoolSize: 2
  };
  let partyIceFetchPromise = null;
  let partyIceFetchedAt = 0;
  let partyIceTtlMs = 300000;
  let partyTurnConfigured = Array.isArray(window.DONUT_TURN_SERVERS) && window.DONUT_TURN_SERVERS.length > 0;
  function partyLoadIceServers(force = false) {
    if (!force && partyIceFetchPromise && Date.now() - partyIceFetchedAt < partyIceTtlMs) return partyIceFetchPromise;
    const base = String(window.DONUT_SUPABASE_CONFIG?.url || "https://qigzqfntaokxnsfcejiy.supabase.co").replace(/\/+$/, "");
    const key = String(window.DONUT_SUPABASE_CONFIG?.publishableKey || "");
    partyIceFetchedAt = Date.now();
    partyIceFetchPromise = fetch(`${base}/functions/v1/get-turn-credentials`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { apikey: key, Authorization: `Bearer ${key}` } : {})
      },
      body: "{}"
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data && Array.isArray(data.iceServers) && data.iceServers.length) {
          PARTY_ICE_CONFIG.iceServers = [
            ...data.iceServers,
            ...(Array.isArray(window.DONUT_TURN_SERVERS) ? window.DONUT_TURN_SERVERS : [])
          ];
          partyTurnConfigured = Boolean(data.turnConfigured) || (Array.isArray(window.DONUT_TURN_SERVERS) && window.DONUT_TURN_SERVERS.length > 0);
          partyIceTtlMs = Math.max(60000, (Number(data.ttlSeconds) || 300) * 1000 * 0.75);
        }
        return PARTY_ICE_CONFIG;
      })
      .catch(() => PARTY_ICE_CONFIG);
    return partyIceFetchPromise;
  }
  const PARTY_AUDIO_CONSTRAINTS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: { ideal: 48000 }, sampleSize: 16 };
  const PARTY_VIDEO_CONSTRAINTS = { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 60, max: 60 }, facingMode: "user" };
  function partyVideoProfile(peerCount = Math.max(1, party.peers.size)) {
    if (peerCount <= 1) return { maxBitrate: 4500000, maxFramerate: 60, scaleDown: 1, audioBitrate: 128000 };
    if (peerCount <= 3) return { maxBitrate: 3000000, maxFramerate: 60, scaleDown: 1, audioBitrate: 96000 };
    if (peerCount <= 5) return { maxBitrate: 1500000, maxFramerate: 30, scaleDown: 1.5, audioBitrate: 64000 };
    return { maxBitrate: 800000, maxFramerate: 24, scaleDown: 2, audioBitrate: 48000 };
  }
  function partyIsHost() {
    if (party.host) return true;
    if (!party.id || !party.selfId || !party.members.length) return false;
    if (party.members.some(m => m.host)) return false;
    const sorted = [...party.members].sort((a, b) => (Number(a.joinedAt || 0) - Number(b.joinedAt || 0)) || String(a.id).localeCompare(String(b.id)));
    return sorted[0]?.id === party.selfId;
  }
  function partyEnsureHeartbeat() {
    if (partyIsHost()) {
      if (!party.stateTimer) {
        party.stateTimer = setInterval(() => {
          if (partyIsHost() && player.id !== null && !player.loading) partyBroadcastState("sync", false);
        }, 5000);
      }
    } else if (party.stateTimer) {
      clearInterval(party.stateTimer);
      party.stateTimer = 0;
    }
  }
  function partyNowTime() {
    const base = Math.max(0, Number(player.t || 0));
    if (player.loading || party.playbackPaused || player.playing === false || !player.tAnchorAt) return Math.floor(base);
    return Math.floor(base + Math.max(0, (Date.now() - player.tAnchorAt) / 1000));
  }
  function partySetTime(sec) {
    player.t = Math.max(0, Math.floor(Number(sec || 0)));
    player.tAnchorAt = Date.now();
  }
  function partyUpdateMemberBadges() {
    const status = $("#partyLayer .party-status");
    if (status) {
      status.classList.toggle("is-connected", party.channelStatus === "SUBSCRIBED");
      const count = Math.max(1, party.members.length);
      status.innerHTML = `<i></i>${party.channelStatus === "SUBSCRIBED" ? `Connected · ${count} watching` : party.channelStatus === "unavailable" ? "Chat and calls need a live connection" : "Connecting to party…"}`;
    }
    const grid = $("#partyCallGrid");
    if (!grid) return;
    grid.dataset.count = String(Math.max(1, grid.querySelectorAll(".party-call-tile").length));
    const selfTile = grid.querySelector("[data-party-self]");
    if (selfTile) {
      selfTile.classList.toggle("is-muted", !party.media.audio);
      const label = selfTile.querySelector("span");
      if (label) label.textContent = `You${partyIsHost() ? " · Host" : ""}`;
    }
    const anyExplicitHost = party.members.some(m => m.host);
    const electedHostId = anyExplicitHost ? "" : [...party.members].sort((a, b) => (Number(a.joinedAt || 0) - Number(b.joinedAt || 0)) || String(a.id).localeCompare(String(b.id)))[0]?.id;
    grid.querySelectorAll("[data-party-peer]").forEach(tile => {
      const id = tile.dataset.partyPeer;
      const member = party.members.find(m => m.id === id);
      const peerState = party.peerMedia.get(id);
      tile.classList.toggle("is-muted", peerState ? !peerState.audio : false);
      const label = tile.querySelector("span");
      if (label && member) label.textContent = `${member.name || "Friend"}${member.host || id === electedHostId ? " · Host" : ""}`;
    });
  }
  function partySyncTiles() {
    const grid = $("#partyCallGrid");
    if (!grid) { if (!$("#partyLayer")?.hidden && party.id) partyRender(); return; }
    const activePeers = party.members.filter(m => m.id && m.id !== party.selfId);
    const activeIds = new Set(activePeers.map(m => m.id));
    grid.querySelectorAll("[data-party-peer]").forEach(tile => {
      if (!activeIds.has(tile.dataset.partyPeer)) tile.remove();
    });
    activePeers.forEach(m => {
      let tile = grid.querySelector(`[data-party-peer="${m.id}"]`);
      if (!tile) {
        tile = document.createElement("div");
        tile.className = "party-call-tile";
        tile.dataset.partyPeer = m.id;
        tile.innerHTML = `<video autoplay playsinline></video><div class="party-avatar-fallback">${esc((m.name?.trim()[0] || "F").toUpperCase())}</div><i class="party-mic-badge" aria-hidden="true"></i><span>${esc(m.name || "Friend")}${m.host ? " · Host" : ""}</span>`;
        grid.appendChild(tile);
      }
    });
    partyUpdateMemberBadges();
    partyAttachMedia();
    partyStartSpeakerMonitor();
  }
  function partyStopSpeakerMonitor() {
    if (party.speakerTimer) { clearInterval(party.speakerTimer); party.speakerTimer = 0; }
    party.analysers.forEach(entry => { try { entry.src?.disconnect?.(); } catch {} });
    party.analysers.clear();
    if (party.audioCtx) { try { void party.audioCtx.close(); } catch {} party.audioCtx = null; }
  }
  function partyEnsureAnalyser(key, stream) {
    if (!stream || !stream.getAudioTracks().some(t => t.readyState === "live")) return null;
    const existing = party.analysers.get(key);
    if (existing && existing.stream === stream) return existing;
    if (existing) { try { existing.src?.disconnect?.(); } catch {} party.analysers.delete(key); }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!party.audioCtx || party.audioCtx.state === "closed") party.audioCtx = new AC();
      if (party.audioCtx.state === "suspended") void party.audioCtx.resume().catch(() => {});
      const src = party.audioCtx.createMediaStreamSource(stream);
      const analyser = party.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      src.connect(analyser);
      const entry = { src, analyser, data: new Uint8Array(analyser.frequencyBinCount), stream };
      party.analysers.set(key, entry);
      return entry;
    } catch { return null; }
  }
  function partyStartSpeakerMonitor() {
    if (party.speakerTimer || !party.id) return;
    party.speakerTimer = setInterval(() => {
      if (!party.id) { partyStopSpeakerMonitor(); return; }
      const grid = $("#partyCallGrid");
      if (!grid) return;
      const calcRms = entry => {
        if (!entry) return 0;
        entry.analyser.getByteFrequencyData(entry.data);
        let sum = 0;
        for (let i = 0; i < 24 && i < entry.data.length; i++) sum += entry.data[i];
        return sum / 24;
      };
      const selfTile = grid.querySelector("[data-party-self]");
      if (selfTile) {
        const active = party.media.audio && party.localStream && calcRms(partyEnsureAnalyser("__self__", party.localStream)) > 18;
        selfTile.classList.toggle("is-speaking", Boolean(active));
      }
      const aliveKeys = new Set(["__self__"]);
      grid.querySelectorAll("[data-party-peer]").forEach(tile => {
        const id = tile.dataset.partyPeer;
        aliveKeys.add(id);
        const stream = party.remoteStreams.get(id);
        const peerState = party.peerMedia.get(id);
        const muted = peerState ? !peerState.audio : false;
        const active = !muted && stream && calcRms(partyEnsureAnalyser(id, stream)) > 18;
        tile.classList.toggle("is-speaking", Boolean(active));
      });
      [...party.analysers.keys()].forEach(k => {
        if (!aliveKeys.has(k)) {
          try { party.analysers.get(k)?.src?.disconnect?.(); } catch {}
          party.analysers.delete(k);
        }
      });
    }, 180);
  }
  const partyName = () => window.DonutAccount?.getUser?.()?.name || window.DonutAccount?.getUser?.()?.username || "Guest";
  function partyRoomUrl() {
    const u = new URL(location.href);
    u.searchParams.set("party", party.id);
    if (party.itemId) u.searchParams.set("partyItem", party.itemId);
    const x = party.itemId ? byId(party.itemId) : (player.id !== null ? byId(player.id) : null);
    if (x) u.searchParams.set("partyKey", itemKey(x));
    return u.toString();
  }
  function partySetStatusText(msg) {
    party.mediaStatus = msg || "";
    const card = $("#partyLayer .party-card");
    if (!card) return;
    let note = card.querySelector(".party-media-status");
    if (!party.mediaStatus) { note?.remove(); return; }
    if (!note) {
      const controls = card.querySelector(".party-call-controls");
      if (!controls) return;
      note = document.createElement("div");
      note.className = "party-media-status";
      note.setAttribute("role", "status");
      controls.after(note);
    }
    note.textContent = party.mediaStatus;
  }
  const PARTY_MIC_ON_SVG = '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"/>';
  const PARTY_MIC_OFF_SVG = '<line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M12 19v3"/>';
  const PARTY_CAM_ON_SVG = '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3"/>';
  const PARTY_CAM_OFF_SVG = '<line x1="2" y1="2" x2="22" y2="22"/><path d="M10.66 6H14a2 2 0 0 1 2 2v2.34l1 1L21 8v8"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/>';
  const PARTY_EXPAND_SVG = '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>';
  const PARTY_MINIMIZE_SVG = '<line x1="6" y1="12" x2="18" y2="12"/>';
  const PARTY_END_SVG = '<path d="M18 6 6 18M6 6l12 12"/>';
  function partyChime(kind, off = false) {
    // Dedicated Web Audio chime synth inspired by Discord (crisp, punchy, kept separate from mic/screen audio).
    const patterns = {
      mic: off ? [[0, 783.99, 0.13], [0.068, 466.16, 0.21]] : [[0, 523.25, 0.13], [0.072, 783.99, 0.21]],
      cam: off ? [[0, 659.25, 0.12], [0.064, 554.37, 0.13], [0.128, 440, 0.22]] : [[0, 440, 0.12], [0.064, 554.37, 0.14], [0.132, 659.25, 0.24]],
      screen: off ? [[0, 880, 0.14], [0.078, 659.25, 0.16], [0.158, 440, 0.28]] : [[0, 440, 0.14], [0.078, 659.25, 0.16], [0.16, 880, 0.30]],
      join: [[0, 587.33, 0.15], [0.09, 880, 0.30]],
      leave: [[0, 659.25, 0.14], [0.088, 392.0, 0.30]]
    };
    const notes = patterns[kind];
    if (!notes) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!party.chimeCtx || party.chimeCtx.state === "closed") party.chimeCtx = new AC();
      const ctx = party.chimeCtx;
      const play = () => {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.003;
        comp.release.value = 0.12;
        comp.connect(ctx.destination);
        const level = kind === "join" || kind === "leave" ? 0.34 : 0.30;
        const base = ctx.currentTime + 0.008;
        for (const [delay, hz, dur] of notes) {
          const start = base + delay;
          const end = start + dur;
          // Layered sine + soft triangle harmonic for a strong, unmistakable Discord-style tone
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const filt = ctx.createBiquadFilter();
          const g = ctx.createGain();
          const g2 = ctx.createGain();
          osc1.type = "sine";
          osc2.type = "triangle";
          osc1.frequency.setValueAtTime(hz, start);
          osc2.frequency.setValueAtTime(hz * 2, start);
          filt.type = "lowpass";
          filt.frequency.setValueAtTime(Math.min(5200, hz * 4.5), start);
          g2.gain.setValueAtTime(0.18, start);
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(level, start + 0.012);
          g.gain.linearRampToValueAtTime(level * 0.72, start + dur * 0.42);
          g.gain.exponentialRampToValueAtTime(0.0001, end);
          osc1.connect(filt);
          osc2.connect(g2).connect(filt);
          filt.connect(g).connect(comp);
          osc1.start(start);
          osc2.start(start);
          osc1.stop(end + 0.02);
          osc2.stop(end + 0.02);
        }
        setTimeout(() => { try { comp.disconnect(); } catch {} }, 900);
      };
      if (ctx.state === "suspended") void ctx.resume().then(play).catch(() => {});
      else play();
    } catch {}
  }
  const PARTY_SCREEN_ON_SVG = '<path d="M2 15V5Q2 3 4 3H20Q22 3 22 5V15Q22 17 20 17H4Q2 17 2 15ZM8 21H16M12 17V21M8 11L12 7 16 11M12 7V14"/>';
  const PARTY_SCREEN_OFF_SVG = '<line x1="2" y1="2" x2="22" y2="22"/><path d="M17 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 1.5-1.93"/><path d="M9 3h11a2 2 0 0 1 2 2v10a2 2 0 0 1-.57 1.4"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>';
  const PARTY_VOL_ON_SVG = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
  const PARTY_VOL_OFF_SVG = '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>';
  const PARTY_CLOSE_SMALL_SVG = '<path d="M18 6 6 18M6 6l12 12"/>';
  const PARTY_EMOJI_SVG = '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2"/><line x1="9" y1="9.5" x2="9.01" y2="9.5"/><line x1="15" y1="9.5" x2="15.01" y2="9.5"/>';
  const PARTY_SEND_SVG = '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>';
  const PARTY_EMOJI_CATS = [
    { id: "smileys", icon: "😀", label: "Smileys & Emotion", list: "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 🫠 😉 😊 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢 🫣 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 😮‍💨 🤥 🫨 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 😵‍💫 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾" },
    { id: "people", icon: "👋", label: "Hands & People", list: "👋 🤚 🖐️ ✋ 🖖 🫱 🫲 🫳 🫴 🫷 🫸 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 🫵 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦵 🦶 👂 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🙍 🙎 🙅 🙆 💁 🙋 🧏 🙇 🤦 🤷 🕺 💃 👯 🏃 🚶 🧍 🧎 🫂 👥" },
    { id: "hearts", icon: "❤️", label: "Hearts & Symbols", list: "❤️ 🧡 💛 💚 💙 🩵 💜 🤎 🖤 🩶 🤍 🩷 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 💋 💯 💢 💥 💫 💦 💨 🕳️ 💬 👁️‍🗨️ 🗨️ 🗯️ 💭 💤 ✨ ⭐ 🌟 ⚡ 🔥 ☄️ 🌈 ☀️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💧 🌊 🎵 🎶 🎼 🎤 🎧 ✅ ❌ ❓ ❗ ‼️ ⁉️ ⭕ 🛑 ⛔ 🚫 ♻️ ⚠️ 🔰 ♾️ ➕ ➖ ✖️ ➗ 💲 🔁 🔂 🔀 ▶️ ⏸️ ⏹️ ⏺️ ⏭️ ⏮️ ⏩ ⏪ 🔼 🔽 🆕 🆒 🆓 🆗 🆘 🆙 🔞 🔟" },
    { id: "animals", icon: "🐶", label: "Animals & Nature", list: "🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐽 🐸 🐵 🙈 🙉 🙊 🐒 🐔 🐧 🐦 🐤 🐣 🐥 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🐛 🦋 🐌 🐞 🐜 🪰 🪲 🪳 🦟 🦗 🕷️ 🕸️ 🦂 🐢 🐍 🦎 🦖 🦕 🐙 🦑 🦐 🦞 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🦧 🦣 🐘 🦛 🦏 🐪 🐫 🦒 🦘 🦬 🐃 🐂 🐄 🐎 🐖 🐏 🐑 🦙 🐐 🦌 🐕 🐩 🦮 🐕‍🦺 🐈 🐈‍⬛ 🪶 🐓 🦃 🦤 🦚 🦜 🦢 🦩 🕊️ 🐇 🦝 🦨 🦡 🦫 🦦 🦥 🐁 🐀 🐿️ 🦔 🐾 🐉 🐲 🌵 🎄 🌲 🌳 🌴 🪵 🌱 🌿 ☘️ 🍀 🎍 🪴 🎋 🍃 🍂 🍁 🍄 🌾 💐 🌷 🌹 🥀 🪷 🌺 🌸 🌼 🌻 🌞 🌝 🌛 🌜 🌚 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 🌙 🌎 🌍 🌏 🪐" },
    { id: "food", icon: "🍕", label: "Food & Drink", list: "🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🫒 🧄 🧅 🥔 🍠 🥐 🥯 🍞 🥖 🥨 🧀 🥚 🍳 🧈 🥞 🧇 🥓 🥩 🍗 🍖 🦴 🌭 🍔 🍟 🍕 🫓 🥪 🥙 🧆 🌮 🌯 🫔 🥗 🥘 🫕 🥫 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🦪 🍤 🍙 🍚 🍘 🍥 🥠 🥮 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🫘 🍯 🥛 🍼 🫖 ☕ 🍵 🧃 🥤 🧋 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾 🧊" },
    { id: "activities", icon: "⚽", label: "Fun & Media", list: "⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🪃 🥅 ⛳ 🪁 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 ⛷️ 🏂 🪂 🏋️ 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎗️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🪘 🎷 🎺 🪗 🎸 🪕 🎻 🎲 ♟️ 🎯 🎳 🎮 🕹️ 🧩 🎉 🎊 🎈 🎁 🎀 🪅 🪩 🎃 🎄 🎆 🎇 🧨 🎄 📺 📻 🎥 🎞️ 📽️ 📹 📷 📸" },
    { id: "objects", icon: "🚀", label: "Objects & Travel", list: "🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🛻 🚚 🚛 🚜 🏍️ 🛵 🚲 🛴 🚂 🚆 🚇 🚊 ✈️ 🛫 🛬 🚀 🛸 🚁 ⛵ 🚤 🚢 ⚓ 🏖️ 🏝️ 🏜️ 🌋 ⛰️ 🏔️ 🗻 🏕️ 🏠 🏡 🏢 🏫 🏥 🏰 🗼 🗽 🗿 🗽 ⏰ ⏱️ ⏲️ 🕰️ ⏳ ⌛ 📱 📲 💻 ⌨️ 🖥️ 🖨️ 🖱️ 💿 💾 🔋 🔌 💡 🔦 🕯️ 💸 💵 💴 💶 💷 💰 💳 💎 ⚖️ 🔧 🔨 ⚒️ 🛠️ 🪓 🔑 🗝️ 🔒 🔓 💊 🩹 🩺 📚 📖 📝 ✏️ 🖊️ 📌 📍 📎 ✂️ 🗑️ 📣 📢 🔔 🔕" },
    { id: "flags", icon: "🇮🇳", label: "Flags", list: "🇮🇳 🇺🇸 🇬🇧 🇨🇦 🇦🇺 🇯🇵 🇰🇷 🇨🇳 🇫🇷 🇩🇪 🇮🇹 🇪🇸 🇵🇹 🇧🇷 🇲🇽 🇦🇷 🇷🇺 🇸🇦 🇦🇪 🇸🇬 🇹🇭 🇻🇳 🇮🇩 🇵🇭 🇲🇾 🇳🇿 🇿🇦 🇪🇬 🇹🇷 🇳🇱 🇸🇪 🇳🇴 🇩🇰 🇫🇮 🇵🇱 🇺🇦 🇨🇭 🇦🇹 🇧🇪 🇮🇪 🇬🇷 🇵🇰 🇧🇩 🇱🇰 🇳🇵 🏁 🚩 🏴 🏳️ 🏳️‍🌈 🏴‍☠️" }
  ];
  function partyFlagCode(em) {
    const cps = [...String(em || "")];
    if (cps.length !== 2) return "";
    const a = cps[0].codePointAt(0), b = cps[1].codePointAt(0);
    if (a < 0x1F1E6 || a > 0x1F1FF || b < 0x1F1E6 || b > 0x1F1FF) return "";
    return String.fromCharCode(a - 0x1F1E6 + 97, b - 0x1F1E6 + 97);
  }
  function partyRenderFlags(str) {
    return String(str || "").replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, m => {
      const code = partyFlagCode(m);
      return code ? `<img class="party-flag-img" src="https://flagcdn.com/${code}.svg" alt="${m}" draggable="false" loading="lazy">` : m;
    });
  }
  const PARTY_EMOJI_PICKER_HTML = `<div class="party-emoji-tabs" role="tablist" aria-label="Emoji categories">${PARTY_EMOJI_CATS.map((c, i) => `<button type="button" class="party-emoji-tab${i === 0 ? " is-active" : ""}" data-party-emoji-cat="${c.id}" title="${esc(c.label)}" aria-label="${esc(c.label)}">${partyRenderFlags(c.icon)}</button>`).join("")}</div><div class="party-emoji-grid" id="partyEmojiGrid">${PARTY_EMOJI_CATS.map(c => `<div class="party-emoji-sec" data-emoji-sec="${c.id}"><span>${esc(c.label)}</span><div>${c.list.trim().split(/\s+/).map(em => `<button type="button" class="party-emoji-item" data-party-emoji-pick="${em}" aria-label="${em}">${partyRenderFlags(em)}</button>`).join("")}</div></div>`).join("")}</div>`;
  function partySetDocked(docked) {
    party.docked = Boolean(docked && party.id);
    document.body.classList.toggle("party-docked", party.docked);
    document.documentElement.classList.toggle("party-docked", party.docked);
    const layer = $("#partyLayer");
    if (layer && party.docked) {
      layer.style.left = "";
      layer.style.right = "";
      layer.style.top = "";
      layer.style.maxHeight = "";
      layer.hidden = false;
      partySetExpanded(true);
    } else if (layer && !layer.hidden) {
      partyPlace();
    }
    const btn = $("#partyLayer [data-party-dock]");
    if (btn) {
      const label = party.docked ? "Minimize Watch Party to dropdown" : "Open Watch Party side by side";
      btn.setAttribute("aria-label", label);
      btn.setAttribute("aria-pressed", String(party.docked));
      btn.title = label;
      btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${party.docked ? PARTY_MINIMIZE_SVG : PARTY_EXPAND_SVG}</svg>`;
    }
    const sheet = $(".player-sheet.has-stream");
    const headingToggle = sheet?.querySelector("[data-toggle-player-heading]");
    if (sheet) {
      sheet.classList.toggle("heading-collapsed", party.docked);
      if (headingToggle) {
        headingToggle.setAttribute("aria-expanded", String(!party.docked));
        headingToggle.setAttribute("aria-label", party.docked ? "Show player heading" : "Hide player heading");
        headingToggle.title = party.docked ? "Show player heading" : "Hide player heading";
      }
      wakePlayerControls();
    }
    if (party.screenSharerId === party.selfId && party.screenLocalVideo) {
      partyUpdatePresence();
      partySync({ type: "screen-layout", id: party.selfId, sbRatio: partyLocalSidebarRatio() });
    } else if (party.screenExpanded) {
      requestAnimationFrame(() => partyApplyScreenCrop());
    }
  }
  function partyScreenButtonSpec() {
    const isSelf = Boolean(party.screenSharerId && party.screenSharerId === party.selfId && party.screenLocalVideo);
    const isOther = Boolean(party.screenSharerId && party.screenSharerId !== party.selfId);
    if (isSelf) return ["Screen", "Stop screen sharing", PARTY_SCREEN_ON_SVG, "is-on"];
    if (isOther) return ["Screen", `${party.screenSharerName || "Friend"} is sharing — only they can stop it`, PARTY_SCREEN_ON_SVG, "is-locked"];
    return ["Screen", "Share Donut Watch with audio (1080p 60 FPS)", PARTY_SCREEN_OFF_SVG, "is-off"];
  }
  function partyScreenSlotHtml() {
    if (!party.screenSharerId) return "";
    const isSelf = party.screenSharerId === party.selfId && Boolean(party.screenLocalVideo);
    if (!isSelf && party.screenExpanded) return "";
    if (isSelf) {
      const meta = party.screenLiveMeta || `1920×1080 · 60 FPS${party.screenHasAudio ? " · Audio" : ""}`;
      const col = Boolean(party.screenCardCollapsed);
      const arrowSvg = col ? '<path d="m6 9 6 6 6-6"/>' : '<path d="m18 15-6-6-6 6"/>';
      if (col) {
        return `<div class="party-screen-card is-self is-collapsed" id="partyScreenCard"><div class="party-screen-head is-compact"><span class="party-screen-badge"><i></i>SHARING</span><div class="party-screen-head-actions"><button type="button" class="party-screen-stop-btn" data-party-screen-stop>Stop</button><button type="button" class="party-screen-fold-btn" data-party-screen-fold aria-label="Show screen share details" title="Show screen share details" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true">${arrowSvg}</svg></button></div></div></div>`;
      }
      return `<div class="party-screen-card is-self" id="partyScreenCard"><div class="party-screen-head"><span class="party-screen-badge"><i></i>SHARING</span><span class="party-screen-meta" id="partyScreenMeta">${esc(meta)}</span></div><div class="party-screen-self-body"><span>Sharing Donut Watch tab${party.screenHasAudio ? " with audio" : ""}</span><div class="party-screen-head-actions"><button type="button" class="party-screen-stop-btn" data-party-screen-stop>Stop Sharing</button><button type="button" class="party-screen-fold-btn" data-party-screen-fold aria-label="Hide screen share details" title="Hide screen share details" aria-expanded="true"><svg viewBox="0 0 24 24" aria-hidden="true">${arrowSvg}</svg></button></div></div></div>`;
    }
    const sharer = party.screenSharerName || party.members.find(m => m.id === party.screenSharerId)?.name || "Friend";
    const meta = party.screenLiveMeta || `1080p · 60 FPS`;
    return `<div class="party-screen-card" id="partyScreenCard"><div class="party-screen-video-wrap"><video id="partyScreenVideo" autoplay playsinline muted></video><div class="party-screen-overlay-top"><span class="party-screen-badge"><i></i>LIVE</span><span class="party-screen-name">${esc(sharer)}</span><span class="party-screen-meta" id="partyScreenMeta">${esc(meta)}</span></div><div class="party-screen-overlay-actions"><button type="button" class="party-screen-act" data-party-screen-mute aria-label="${party.screenMuted ? "Unmute screen audio" : "Mute screen audio"}" title="${party.screenMuted ? "Unmute screen audio" : "Mute screen audio"}"><svg viewBox="0 0 24 24" aria-hidden="true">${party.screenMuted ? PARTY_VOL_OFF_SVG : PARTY_VOL_ON_SVG}</svg></button><button type="button" class="party-screen-act" data-party-screen-expand aria-label="Expand screen share" title="Expand screen share"><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_EXPAND_SVG}</svg></button></div></div></div>`;
  }
  function partyScreenPromptHtml() {
    if (!party.screenPromptOpen || !party.screenSharerId || party.screenSharerId === party.selfId) return "";
    const sharer = party.screenSharerName || party.members.find(m => m.id === party.screenSharerId)?.name || "Friend";
    return `<div class="party-screen-prompt" id="partyScreenPrompt" role="status" aria-label="Screen share active"><p><b>${esc(sharer)}</b> is currently sharing their screen. Only ${esc(sharer)} can stop their screen share.</p><div class="party-screen-prompt-actions"><button type="button" class="party-screen-prompt-cancel" data-party-screen-cancel>OK</button></div></div>`;
  }
  function partySyncCallControls() {
    const controls = $("#partyLayer .party-call-controls");
    if (!controls) return;
    const buttons = [...controls.querySelectorAll("button")];
    const specs = [
      ["Mic", party.media.audio ? "Mute microphone" : "Turn microphone on", party.media.audio ? PARTY_MIC_ON_SVG : PARTY_MIC_OFF_SVG, party.media.audio ? "is-on" : "is-off"],
      ["Camera", party.media.video ? "Turn camera off" : "Turn camera on", party.media.video ? PARTY_CAM_ON_SVG : PARTY_CAM_OFF_SVG, party.media.video ? "is-on" : "is-off"],
      partyScreenButtonSpec()
    ];
    buttons.forEach((button, index) => {
      const spec = specs[index];
      if (!spec) return;
      button.className = `party-call-button${spec[3] ? ` ${spec[3]}` : ""}`;
      button.setAttribute("aria-label", spec[1]);
      button.title = spec[1];
      button.innerHTML = `<span><svg viewBox="0 0 24 24" aria-hidden="true">${spec[2]}</svg></span>`;
    });
  }
  function partyAudioSinkEl() {
    let sink = document.getElementById("partyAudioSink");
    if (!sink) {
      sink = document.createElement("div");
      sink.id = "partyAudioSink";
      sink.setAttribute("aria-hidden", "true");
      sink.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;opacity:0;pointer-events:none;left:-9999px;top:-9999px";
      document.body.appendChild(sink);
    }
    return sink;
  }
  function partySyncAudioSink() {
    const sink = partyAudioSinkEl();
    sink.querySelectorAll("audio[data-party-audio]").forEach(el => {
      if (!party.remoteStreams.has(el.dataset.partyAudio)) {
        try { el.pause(); el.srcObject = null; } catch {}
        el.remove();
      }
    });
    party.remoteStreams.forEach((stream, peerId) => {
      const audioTracks = stream.getAudioTracks().filter(tr => tr.readyState === "live");
      let el = sink.querySelector(`audio[data-party-audio="${peerId}"]`);
      if (!audioTracks.length) {
        if (el) { try { el.pause(); el.srcObject = null; } catch {} el.remove(); }
        return;
      }
      if (!el) {
        el = document.createElement("audio");
        el.dataset.partyAudio = peerId;
        el.autoplay = true;
        el.playsInline = true;
        el.muted = false;
        el.volume = 1;
        sink.appendChild(el);
      }
      const trackSig = audioTracks.map(t => t.id).join(",");
      if (el.dataset.trackSig !== trackSig) {
        el.dataset.trackSig = trackSig;
        el.srcObject = new MediaStream(audioTracks);
        el.onloadedmetadata = () => { void el.play().catch(() => {}); };
      }
      el.muted = false;
      el.volume = 1;
      if (el.paused) {
        void el.play().catch(err => {
          if (err?.name === "NotAllowedError") {
            party.audioBlocked = true;
            partySetStatusText("Tap anywhere to hear your friends’ audio");
          }
        });
      }
    });
  }
  function partyUnlockRemoteAudio() {
    party.audioBlocked = false;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && (!party.chimeCtx || party.chimeCtx.state === "closed")) party.chimeCtx = new AC();
      if (party.chimeCtx?.state === "suspended") void party.chimeCtx.resume().catch(() => {});
    } catch {}
    if (party.audioCtx?.state === "suspended") void party.audioCtx.resume().catch(() => {});
    if (party.relayAudioCtx?.state === "suspended") void party.relayAudioCtx.resume().catch(() => {});
    partySyncRelayScrGain();
    document.querySelectorAll("#partyAudioSink audio").forEach(a => {
      try {
        if (a.id === "partyScreenAudio") {
          a.muted = Boolean(party.screenMuted);
          a.volume = Math.max(0, Math.min(1, Number(party.screenVolume ?? 1)));
        } else {
          a.muted = false;
          a.volume = 1;
        }
        if (a.srcObject && a.paused) void a.play().catch(() => {});
      } catch {}
    });
    document.querySelectorAll("[data-party-peer] video").forEach(v => {
      try {
        v.muted = true;
        if (v.srcObject && v.paused) void v.play().catch(() => {});
      } catch {}
    });
    if (/tap.*hear.*audio/i.test(party.mediaStatus || "")) partySetStatusText("");
    const unlockBtn = document.getElementById("partyScreenAudioUnlock");
    if (unlockBtn) unlockBtn.hidden = true;
  }
  ["pointerdown", "touchstart", "keydown"].forEach(evt => {
    document.addEventListener(evt, () => {
      if (party.id && (party.audioBlocked || party.remoteStreams.size)) partyUnlockRemoteAudio();
    }, { passive: true });
  });
  function partyRender() {
    const layer = $("#partyLayer"); if (!layer) return;
    const prevMsg = $("#partyMessage");
    const restoreMsg = prevMsg ? { val: prevMsg.value, focused: document.activeElement === prevMsg, start: prevMsg.selectionStart, end: prevMsg.selectionEnd } : null;
    const items = CATALOG.filter(x => ["Anime", "Comics & Manga", "Cinema", "Cartoons", "Sports"].includes(x.section));
    const selected = Number(party.selectedItemId || player.id || items[0]?.id || 0);
    party.selectedItemId = selected;
    const selectedItem = byId(selected) || items[0];
    layer.innerHTML = `<section class="party-card" role="dialog" aria-modal="false" aria-label="Watch party">${!party.id ? `<header class="party-head"><div><h2>Watch Party <span class="party-beta-badge">Beta</span></h2><p>Pick something to watch with friends.</p></div>${getSignedInUserId() ? "" : `<button type="button" class="party-signin" data-watch-auth="signin">Sign In</button>`}</header>` : ""}`
      + (!party.id ? `<label class="party-label" for="partySearch">Choose what to watch</label><div class="party-picker"><button type="button" class="party-picker-trigger" data-party-picker-toggle aria-expanded="false"><span><b>${esc(selectedItem?.t || "Choose a title")}</b><small>${esc(selectedItem?.section || "Donut Watch")}</small></span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button><div class="party-picker-menu" id="partyPickerMenu" hidden><label class="party-picker-search"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><input id="partySearch" type="search" placeholder="Search titles" autocomplete="off"></label><div class="party-picker-options">${items.map(x => `<button type="button" class="party-picker-option${x.id === selected ? " is-selected" : ""}" data-party-select="${x.id}" data-search-text="${esc(`${x.t} ${x.section}`.toLowerCase())}"><span>${esc(x.t)}</span><small>${esc(x.section)}</small></button>`).join("")}<div class="party-picker-empty" data-party-no-results hidden>No titles found.</div></div></div></div><button type="button" class="party-primary party-start-button" data-party-create><span aria-hidden="true">✦</span> Start Party</button><div class="party-divider"></div><label class="party-label" for="partyJoinUrl">Join with Link</label><div class="party-join-row"><input class="party-input" id="partyJoinUrl" placeholder="Paste party link…"><button type="button" class="party-join-button" data-party-join aria-label="Join party" title="Join party"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div></section>`
      : `<header class="party-live-head"><div><h2>Watch Party <span class="party-beta-badge">Beta</span></h2><p>Pick something to watch with friends.</p></div><div class="party-live-right"><span class="party-live-badge"><i></i> LIVE</span><button type="button" class="party-dock-btn" data-party-dock aria-label="${party.docked ? "Minimize Watch Party to dropdown" : "Open Watch Party side by side"}" aria-pressed="${party.docked}" title="${party.docked ? "Minimize Watch Party to dropdown" : "Open Watch Party side by side"}"><svg viewBox="0 0 24 24" aria-hidden="true">${party.docked ? PARTY_MINIMIZE_SVG : PARTY_EXPAND_SVG}</svg></button></div></header><button class="party-invite-button" data-party-copy><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3A5 5 0 0 0 13 2.93l-1.72 1.72M14 11a5 5 0 0 0-7.07 0l-3 3A5 5 0 0 0 11 21.07l1.72-1.72"/></svg> Invite Friends</button><div class="party-status ${party.channelStatus === "SUBSCRIBED" ? "is-connected" : ""}"><i></i>${party.channelStatus === "SUBSCRIBED" ? `Connected · ${Math.max(1, party.members.length)} watching` : "Connecting to party…"}</div>${partyScreenSlotHtml()}<div class="party-call-grid" id="partyCallGrid" data-count="${Math.max(1, party.members.length)}"><div class="party-call-tile${!party.media.audio ? " is-muted" : ""}" data-party-self><video autoplay playsinline muted></video><div class="party-avatar-fallback">${esc((partyName().trim()[0] || "Y").toUpperCase())}</div><i class="party-mic-badge" aria-hidden="true"></i><span>You${partyIsHost() ? " · Host" : ""}</span></div>${party.members.filter(m => m.id !== party.selfId).map(m => `<div class="party-call-tile${party.peerMedia.get(m.id)?.audio === false ? " is-muted" : ""}" data-party-peer="${esc(m.id)}"><video autoplay playsinline></video><div class="party-avatar-fallback">${esc((m.name?.trim()[0] || "F").toUpperCase())}</div><i class="party-mic-badge" aria-hidden="true"></i><span>${esc(m.name || "Friend")}${m.host ? " · Host" : ""}</span></div>`).join("")}</div><div class="party-call-controls"><button class="party-call-button ${party.media.audio ? "is-on" : "is-off"}" data-party-media="audio" aria-label="${party.media.audio ? "Mute microphone" : "Turn microphone on"}" title="${party.media.audio ? "Mute microphone" : "Turn microphone on"}"><span><svg viewBox="0 0 24 24" aria-hidden="true">${party.media.audio ? PARTY_MIC_ON_SVG : PARTY_MIC_OFF_SVG}</svg></span></button><button class="party-call-button ${party.media.video ? "is-on" : "is-off"}" data-party-media="video" aria-label="${party.media.video ? "Turn camera off" : "Turn camera on"}" title="${party.media.video ? "Turn camera off" : "Turn camera on"}"><span><svg viewBox="0 0 24 24" aria-hidden="true">${party.media.video ? PARTY_CAM_ON_SVG : PARTY_CAM_OFF_SVG}</svg></span></button><button class="party-call-button ${partyScreenButtonSpec()[3]}" data-party-screen aria-label="${esc(partyScreenButtonSpec()[1])}" title="${esc(partyScreenButtonSpec()[1])}"><span><svg viewBox="0 0 24 24" aria-hidden="true">${partyScreenButtonSpec()[2]}</svg></span></button><button class="party-call-button is-end" data-party-leave aria-label="End party" title="End party"><span><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_END_SVG}</svg></span></button></div>${partyScreenPromptHtml()}${party.mediaStatus ? `<div class="party-media-status" role="status">${esc(party.mediaStatus)}</div>` : ""}<div class="party-chat-head"><span>CHAT</span><span>● ${party.messages.length}</span></div><div class="party-chat" id="partyChat">${party.messages.map(m => `<div class="party-msg${m.sender === party.selfId ? " is-mine" : ""}"><b>${esc(m.name)}</b><span>${partyRenderFlags(esc(m.text))}</span></div>`).join("") || `<div class="party-note">No messages yet. Say hi while you watch!</div>`}</div><div class="party-compose-wrap"><div class="party-emoji-menu" id="partyEmojiMenu" hidden>${PARTY_EMOJI_PICKER_HTML}</div><form class="party-compose" id="partyForm"><button type="button" class="party-emoji-btn" data-party-emoji aria-label="Insert emoji" title="Emoji"><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_EMOJI_SVG}</svg></button><input class="party-input" id="partyMessage" maxlength="240" placeholder="Type a message…" autocomplete="off"><button class="party-send-button" aria-label="Send message" title="Send"><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_SEND_SVG}</svg></button></form></div></section>`);
    partyDecorate();
    partyAttachMedia();
    partyAttachScreen();
    partyStartSpeakerMonitor();
    if (restoreMsg?.focused) {
      const nextMsg = $("#partyMessage");
      if (nextMsg) {
        nextMsg.value = restoreMsg.val;
        nextMsg.focus({ preventScroll: true });
        try { nextMsg.setSelectionRange(restoreMsg.start ?? restoreMsg.val.length, restoreMsg.end ?? restoreMsg.val.length); } catch {}
      }
    }
    const chatBox = $("#partyChat");
    if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
  }
  function partyDecorate() {
    if (!party.id) return;
    const card = $("#partyLayer .party-card");
    const head = card?.querySelector(".party-head");
    if (head) {
      head.classList.add("party-live-head");
      if (!head.querySelector(".party-live-badge")) head.insertAdjacentHTML("beforeend", '<span class="party-live-badge"><i></i> LIVE</span>');
    }
    card?.querySelector(".party-roomcode")?.remove();
    const actions = card?.querySelector(".party-actions");
    const invite = actions?.querySelector("[data-party-copy]");
    const end = actions?.querySelector("[data-party-leave]");
    if (invite) {
      invite.className = "party-invite-button";
      invite.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3A5 5 0 0 0 13 2.93l-1.72 1.72M14 11a5 5 0 0 0-7.07 0l-3 3A5 5 0 0 0 11 21.07l1.72-1.72"/></svg> Invite Friends (Copy Link)';
    }
    const status = card?.querySelector(".party-status");
    if (status) { const cnt = Math.max(1, party.members.length); status.classList.toggle("is-connected", party.channelStatus === "SUBSCRIBED"); status.innerHTML = `<i></i>${party.channelStatus === "SUBSCRIBED" ? `Connected · ${cnt} watching` : party.channelStatus === "unavailable" ? "Chat and calls need a live connection" : "Connecting to party…"}`; }
    card?.querySelectorAll(".party-call-tile").forEach(tile => {
      if (!tile.querySelector(".party-avatar-fallback")) { const name = tile.querySelector("span")?.textContent || "Friend"; const fallback = document.createElement("div"); fallback.className = "party-avatar-fallback"; fallback.textContent = name.trim()[0]?.toUpperCase() || "F"; tile.insertBefore(fallback, tile.querySelector("span")); }
    });
    const controls = card?.querySelector(".party-call-controls");
    if (controls) {
      const buttons = [...controls.querySelectorAll("button")];
      const specs = [
        ["Mic", party.media.audio ? "Mute microphone" : "Turn microphone on", party.media.audio ? PARTY_MIC_ON_SVG : PARTY_MIC_OFF_SVG, party.media.audio ? "is-on" : "is-off"],
        ["Camera", party.media.video ? "Turn camera off" : "Turn camera on", party.media.video ? PARTY_CAM_ON_SVG : PARTY_CAM_OFF_SVG, party.media.video ? "is-on" : "is-off"],
        partyScreenButtonSpec()
      ];
      buttons.forEach((button, index) => { const spec = specs[index]; if (!spec) return; button.className = `party-call-button${spec[3] ? ` ${spec[3]}` : ""}`; button.setAttribute("aria-label", spec[1]); button.title = spec[1]; button.innerHTML = `<span><svg viewBox="0 0 24 24" aria-hidden="true">${spec[2]}</svg></span>`; });
      const endBtn = end || controls.querySelector("[data-party-leave]");
      if (endBtn) { endBtn.className = "party-call-button is-end"; endBtn.setAttribute("aria-label", "End party"); endBtn.title = "End party"; endBtn.innerHTML = `<span><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_END_SVG}</svg></span>`; if (end) controls.appendChild(end); }
      if (actions) actions.remove();
    }
    let chatHead = card?.querySelector(".party-chat-head");
    const chat = card?.querySelector(".party-chat");
    if (chat) {
      if (!chatHead) { chatHead = document.createElement("div"); chatHead.className = "party-chat-head"; chat.before(chatHead); }
      chatHead.innerHTML = `<span>CHAT</span><span>● ${party.messages.length}</span>`;
      chat.querySelectorAll(".party-msg").forEach((message, index) => message.classList.toggle("is-mine", party.messages[index]?.sender === party.selfId));
    }
    const form = card?.querySelector(".party-compose");
    const send = form?.querySelector("button.party-send-button") || form?.querySelector("button:last-child");
    if (send) { send.className = "party-send-button"; send.setAttribute("aria-label", "Send message"); send.title = "Send"; send.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_SEND_SVG}</svg>`; }
    if (party.mediaStatus) { let note = card?.querySelector(".party-media-status"); if (!note && controls) { note = document.createElement("div"); note.className = "party-media-status"; note.setAttribute("role", "status"); controls.after(note); } if (note) note.textContent = party.mediaStatus; }
  }
  function activePartyTrigger() {
    return [...document.querySelectorAll("[data-player-party-toggle]")].find(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) || $("#playerFriendsToggle") || $("#partyFab");
  }
  function partyPlace() {
    const playerBtn = [...document.querySelectorAll("[data-player-party-toggle]")].find(el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const trigger = playerBtn || $("#partyFab"), layer = $("#partyLayer");
    if (!trigger || !layer) return;
    if (document.fullscreenElement === $("#overlay") || party.docked) {
      layer.style.left = "";
      layer.style.right = "";
      layer.style.top = "";
      layer.style.maxHeight = "";
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const sheetFs = $("#playerSheet")?.classList.contains("is-mobile-fs");
    const accTrigger = !playerBtn ? $(".nav .account-trigger") : null;
    const topRect = accTrigger ? accTrigger.getBoundingClientRect() : rect;
    const width = layer.getBoundingClientRect().width || Math.min(320, innerWidth - 24);
    const right = Math.max(12, Math.min(innerWidth - width - 12, innerWidth - rect.right));
    const top = Math.round(Math.max(12, topRect.bottom + (sheetFs || playerBtn ? 10 : 16)));
    const maxHeight = document.body.classList.contains("tv-mode") ? 760 : 680;
    layer.style.left = "auto";
    layer.style.right = `${right}px`;
    layer.style.top = `${top}px`;
    layer.style.maxHeight = `${Math.max(160, Math.min(maxHeight, innerHeight - top - 12))}px`;
  }
  function partySetExpanded(open) { $("#partyFab")?.setAttribute("aria-expanded", String(open)); document.querySelectorAll("[data-player-party-toggle]").forEach(el => el.setAttribute("aria-expanded", String(open))); }
  function dwFsEl() {
    return document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null;
  }
  function dwEnterFs(el) {
    if (!el) return Promise.resolve();
    const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
    if (!fn) return Promise.reject(new Error("Fullscreen unsupported"));
    try { return Promise.resolve(fn.call(el)); } catch (err) { return Promise.reject(err); }
  }
  function dwExitFs() {
    const fn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
    if (!fn) return Promise.resolve();
    try { return Promise.resolve(fn.call(document)); } catch { return Promise.resolve(); }
  }
  function partyOpen() { partyUnlockRemoteAudio(); partyRender(); $("#partyLayer").hidden = false; partyPlace(); partySetExpanded(true); }
  function partySync(event) {
    if (party.channel) void party.channel.send({ type: "broadcast", event: "party", payload: event }).then(status => { if (status !== "ok") partySetStatusText("Party messages could not reach the room. Reconnect and try again."); }).catch(() => {});
  }
  function partyAppendChat(msg) {
    const chat = $("#partyChat");
    if (!chat) { if (!$("#partyLayer")?.hidden) partyRender(); return; }
    chat.querySelector(".party-note")?.remove();
    const row = document.createElement("div");
    row.className = `party-msg${msg.sender === party.selfId ? " is-mine" : ""}`;
    row.innerHTML = `<b>${esc(msg.name)}</b><span>${partyRenderFlags(esc(msg.text))}</span>`;
    chat.appendChild(row);
    chat.scrollTop = chat.scrollHeight;
    const cnt = $("#partyLayer .party-chat-head span:last-child");
    if (cnt) cnt.textContent = `● ${party.messages.length}`;
  }
  function preferHighQualityOpus(sdp) {
    if (!sdp || typeof sdp !== "string") return sdp;
    const opusMatch = sdp.match(/a=rtpmap:(\d+) opus\/48000\/2/i);
    if (!opusMatch) return sdp;
    const pt = opusMatch[1];
    const prof = partyVideoProfile();
    const sharing = Boolean(party.screenSharerId);
    // Disable DTX during screen share so quiet movie/anime soundtracks never get clipped
    const dtx = (!sharing && party.peers.size >= 3) ? 1 : 0;
    const audioBitrate = sharing ? Math.max(party.peers.size <= 1 ? 192000 : 128000, prof.audioBitrate) : prof.audioBitrate;
    const stereo = sharing ? ";stereo=1;sprop-stereo=1" : "";
    const fmtpRx = new RegExp(`(a=fmtp:${pt} )([^\r\n]+)`);
    const opts = `minptime=10;useinbandfec=1;usedtx=${dtx};maxaveragebitrate=${audioBitrate}${stereo}`;
    if (fmtpRx.test(sdp)) {
      return sdp.replace(fmtpRx, (_, pfx, params) => `${pfx}${params.replace(/;?maxaveragebitrate=\d+/gi, "").replace(/;?useinbandfec=\d+/gi, "").replace(/;?usedtx=\d+/gi, "").replace(/;?stereo=\d+/gi, "").replace(/;?sprop-stereo=\d+/gi, "")};${opts}`);
    }
    return sdp.replace(new RegExp(`(a=rtpmap:${pt} opus\/48000\/2\r?\n)`), `$1a=fmtp:${pt} ${opts}\r\n`);
  }
  function partyScreenPerViewerBps() {
    const connectedViewers = Math.max(1, [...party.peers.values()].filter(p => p.connectionState === "connected").length || party.peers.size);
    return connectedViewers <= 1 ? PARTY_SCREEN_BUDGET_BPS : Math.max(4500000, Math.floor(PARTY_SCREEN_BUDGET_BPS / connectedViewers));
  }
  function partyTuneScreenVideoSdp(sdp, pc = null) {
    if (!sdp || typeof sdp !== "string") return sdp;
    const scrMaxBps = partyScreenPerViewerBps();
    const scrMaxKbps = Math.min(16000, Math.round(scrMaxBps / 1000));
    const scrStartKbps = Math.min(scrMaxKbps, Math.max(4000, Math.round(scrMaxKbps * 0.45)));
    const scrMinKbps = Math.min(scrStartKbps, 800);
    const prof = partyVideoProfile();
    const camMaxBps = prof.maxBitrate;
    const camMaxKbps = Math.round(camMaxBps / 1000);
    const camStartKbps = Math.min(camMaxKbps, Math.max(1800, Math.round(camMaxKbps * 0.5)));
    const camMinKbps = Math.min(camStartKbps, 400);
    const targetMid = String(pc?._dwScreenVideoTransceiver?.mid ?? pc?._dwRemoteScreenVideoMid ?? "");
    const sections = sdp.split(/(?=m=)/);
    let videoCount = 0;
    const tuned = sections.map(sec => {
      if (!sec.startsWith("m=video ")) return sec;
      videoCount++;
      const midMatch = sec.match(/a=mid:([^\r\n]+)/);
      const mid = midMatch ? midMatch[1].trim() : "";
      const isScreenSec = Boolean(party.screenSharerId) && (targetMid ? mid === targetMid : videoCount >= 2);
      const maxBps = isScreenSec ? scrMaxBps : camMaxBps;
      const maxKbps = isScreenSec ? scrMaxKbps : camMaxKbps;
      const startKbps = isScreenSec ? scrStartKbps : camStartKbps;
      const minKbps = isScreenSec ? scrMinKbps : camMinKbps;
      let out = sec.replace(/^b=(AS|TIAS):[^\r\n]*\r?\n/gm, "");
      out = out.replace(/^(c=IN [^\r\n]+\r?\n)/m, `$1b=AS:${maxKbps}\r\nb=TIAS:${maxBps}\r\n`);
      const videoPts = [];
      const rtpmapRx = /a=rtpmap:(\d+) (H264|VP9|VP8|AV1)\/\d+/gi;
      let m;
      while ((m = rtpmapRx.exec(out)) !== null) videoPts.push(m[1]);
      for (const pt of videoPts) {
        const bwParams = `x-google-min-bitrate=${minKbps};x-google-start-bitrate=${startKbps};x-google-max-bitrate=${maxKbps}`;
        const fmtpRx = new RegExp(`(a=fmtp:${pt} )([^\r\n]+)`);
        if (fmtpRx.test(out)) {
          out = out.replace(fmtpRx, (_, pfx, params) => {
            const clean = params.replace(/;?x-google-(?:min|start|max)-bitrate=\d+/gi, "");
            return `${pfx}${clean ? `${clean};` : ""}${bwParams}`;
          });
        } else {
          out = out.replace(new RegExp(`(a=rtpmap:${pt} [^\r\n]+\r?\n)`), `$1a=fmtp:${pt} ${bwParams}\r\n`);
        }
      }
      return out;
    });
    return tuned.join("");
  }
  function partyPreferFullHd(pc) {
    // Only apply H.264 High/Main preference on the dedicated screen-share video transceiver,
    // intersected with receiver codecs so cross-browser mic/cam calls (Chrome <-> Safari/Firefox) never fail.
    if (!pc?._dwScreenVideoTransceiver || pc._dwScreenVideoTransceiver.stopped) return;
    try {
      const senderCodecs = RTCRtpSender.getCapabilities?.("video")?.codecs || [];
      const recvCodecs = RTCRtpReceiver.getCapabilities?.("video")?.codecs || [];
      const recvSet = new Set(recvCodecs.map(c => `${c.mimeType?.toLowerCase()}|${String(c.sdpFmtpLine || "").toLowerCase()}`));
      const codecs = recvCodecs.length ? senderCodecs.filter(c => recvSet.has(`${c.mimeType?.toLowerCase()}|${String(c.sdpFmtpLine || "").toLowerCase()}`)) : senderCodecs;
      const list = codecs.length ? codecs : senderCodecs;
      const h264Rank = c => {
        const fmtp = String(c.sdpFmtpLine || "").toLowerCase();
        const pm1 = fmtp.includes("packetization-mode=1") ? 0 : 10;
        if (fmtp.includes("profile-level-id=64")) return pm1 + 1;
        if (fmtp.includes("profile-level-id=4d")) return pm1 + 2;
        if (fmtp.includes("profile-level-id=42e0")) return pm1 + 3;
        if (fmtp.includes("profile-level-id=4200")) return pm1 + 4;
        return pm1 + 5;
      };
      const h264 = list.filter(c => c.mimeType?.toLowerCase() === "video/h264").sort((a, b) => h264Rank(a) - h264Rank(b));
      if (!h264.length) return;
      const preferred = [...h264, ...list.filter(c => !h264.includes(c))];
      pc._dwScreenVideoTransceiver.setCodecPreferences?.(preferred);
    } catch {}
  }
  function partyTuneReceiverLatency(receiver, isScreen = false) {
    if (!receiver) return;
    const kind = receiver.track?.kind;
    if (!kind) return;
    try {
      // Slightly cushioned jitter buffer for screen share avoids micro-stutter & audio pops on Wi-Fi
      if ("jitterBufferTarget" in receiver) {
        receiver.jitterBufferTarget = isScreen ? (kind === "audio" ? 80 : 50) : (kind === "audio" ? 60 : 35);
      }
    } catch {}
    try {
      if ("playoutDelayHint" in receiver) {
        receiver.playoutDelayHint = isScreen ? (kind === "audio" ? 0.08 : 0.05) : 0.04;
      }
    } catch {}
  }
  function partyIsScreenSender(pc, sender) {
    return Boolean(sender && ((pc._dwScreenVideoTransceiver && pc._dwScreenVideoTransceiver.sender === sender) || (pc._dwScreenAudioTransceiver && pc._dwScreenAudioTransceiver.sender === sender)));
  }
  async function applyPartySenderQuality(pc) {
    const prof = partyVideoProfile();
    const connectedViewers = Math.max(1, [...party.peers.values()].filter(p => p.connectionState === "connected").length || party.peers.size);
    const screenVideoBitrate = partyScreenPerViewerBps();
    const screenAudioBitrate = connectedViewers <= 1 ? 192000 : (connectedViewers <= 3 ? 128000 : 96000);
    for (const sender of (pc?.getSenders?.() || [])) {
      const kind = sender.track?.kind;
      if (!kind || typeof sender.getParameters !== "function") continue;
      try {
        const params = sender.getParameters() || {};
        if (!params.encodings || !params.encodings.length) params.encodings = [{}];
        if (partyIsScreenSender(pc, sender)) {
          if (kind === "video") {
            // Keep crisp native resolution (never collapse to 366x190 or oscillate/flicker) with up to 60 FPS
            params.degradationPreference = "maintain-resolution";
            params.encodings[0].scaleResolutionDownBy = 1;
            params.encodings[0].maxBitrate = Math.min(16000000, screenVideoBitrate);
            params.encodings[0].maxFramerate = 60;
            params.encodings[0].priority = "high";
            params.encodings[0].networkPriority = "high";
          } else if (kind === "audio") {
            params.encodings[0].maxBitrate = screenAudioBitrate;
            params.encodings[0].priority = "high";
            params.encodings[0].networkPriority = "high";
          }
        } else if (kind === "video") {
          params.degradationPreference = party.peers.size <= 2 ? "maintain-resolution" : "balanced";
          params.encodings[0].maxBitrate = prof.maxBitrate;
          params.encodings[0].maxFramerate = prof.maxFramerate;
          params.encodings[0].scaleResolutionDownBy = prof.scaleDown;
          params.encodings[0].priority = "high";
          params.encodings[0].networkPriority = "high";
        } else if (kind === "audio") {
          params.encodings[0].maxBitrate = prof.audioBitrate;
          params.encodings[0].priority = "high";
          params.encodings[0].networkPriority = "high";
        }
        await sender.setParameters(params);
      } catch {}
    }
  }
  function partyRebalanceAllSenders() {
    party.peers.forEach(pc => { void applyPartySenderQuality(pc); });
  }
  function partyAttachMedia() {
    const selfVideo = $("[data-party-self] video");
    if (selfVideo) {
      selfVideo.muted = true;
      selfVideo.playsInline = true;
      if (party.localStream && selfVideo.srcObject !== party.localStream) selfVideo.srcObject = party.localStream;
      const localVideo = party.localStream?.getVideoTracks().some(track => track.enabled && track.readyState === "live");
      selfVideo.closest(".party-call-tile")?.classList.toggle("has-video", Boolean(localVideo));
      if (party.localStream && selfVideo.paused) void selfVideo.play().catch(() => {});
    }
    // Dedicated hidden <audio> elements play every remote peer reliably even when cameras are off or Watch Party is minimized/hidden
    partySyncAudioSink();
    document.querySelectorAll("[data-party-peer]").forEach(tile => {
      const video = tile.querySelector("video"), stream = party.remoteStreams.get(tile.dataset.partyPeer);
      if (video && stream) {
        // Keep tile <video> muted because #partyAudioSink owns remote audio (zero double-audio echo!)
        video.muted = true;
        video.playsInline = true;
        const vidTracks = stream.getVideoTracks().filter(track => track.readyState === "live");
        const peerState = party.peerMedia.get(tile.dataset.partyPeer);
        const hasFrame = video.videoWidth > 0 && video.readyState >= 2;
        const peerWantsVideo = peerState ? Boolean(peerState.video) : true;
        const hasLiveVid = peerWantsVideo && (hasFrame || vidTracks.some(track => track.enabled && !track.muted));
        const vidSig = vidTracks.map(t => t.id).join(",");
        if (video.dataset.vidSig !== vidSig) {
          video.dataset.vidSig = vidSig;
          video.srcObject = vidTracks.length ? new MediaStream(vidTracks) : null;
          video.onloadedmetadata = () => { void video.play().catch(() => {}); };
          video.onloadeddata = () => { partyAttachMedia(); };
          video.onresize = () => { partyAttachMedia(); };
        }
        tile.classList.toggle("has-video", hasLiveVid);
        if (vidTracks.length && video.paused) void video.play().catch(() => {});
      }
    });
  }
  function partyFindTransceiver(pc, kind) {
    if (!pc) return null;
    if (kind === "audio" && pc._dwMicTransceiver && !pc._dwMicTransceiver.stopped) return pc._dwMicTransceiver;
    if (kind === "video" && pc._dwCamTransceiver && !pc._dwCamTransceiver.stopped) return pc._dwCamTransceiver;
    const list = (pc.getTransceivers?.() || []).filter(tr => !tr.stopped && tr !== pc._dwScreenVideoTransceiver && tr !== pc._dwScreenAudioTransceiver);
    return list.find(tr => tr.mid !== null && (tr.receiver?.track?.kind === kind || tr.sender?.track?.kind === kind))
      || list.find(tr => tr.receiver?.track?.kind === kind || tr.sender?.track?.kind === kind)
      || null;
  }
  function partyLocalSidebarRatio() {
    if (!party.docked || window.innerWidth <= 900) return 0;
    const sbW = document.body.classList.contains("tv-mode") ? 380 : 340;
    return Math.min(0.45, Math.max(0, sbW / Math.max(1, window.innerWidth)));
  }
  function partyApplyScreenCrop() {
    const body = document.querySelector("#partyScreenStage .party-screen-stage-body");
    const crop = document.getElementById("partyScreenCrop");
    if (!body || !crop) return;
    const vid = document.getElementById("partyScreenStageVideo");
    const img = document.getElementById("partyScreenStageRelay");
    const useImg = Boolean(img && !img.hidden && img.naturalWidth > 0 && img.naturalHeight > 0);
    const active = useImg ? img : vid;
    const natW = useImg ? img.naturalWidth : (vid?.videoWidth || 0);
    const natH = useImg ? img.naturalHeight : (vid?.videoHeight || 0);
    const r = Math.min(0.45, Math.max(0, Number(party.screenSbRatio || 0)));
    if (r > 0.04 && natW > 0 && natH > 0) {
      const cw = body.clientWidth || window.innerWidth;
      const ch = body.clientHeight || window.innerHeight;
      const visW = natW * (1 - r);
      const visH = natH;
      const scale = Math.min(cw / visW, ch / visH);
      const boxW = Math.max(1, Math.round(visW * scale));
      const boxH = Math.max(1, Math.round(visH * scale));
      const drawW = Math.max(1, Math.round(natW * scale));
      const drawH = Math.max(1, Math.round(natH * scale));
      crop.classList.add("is-cropped");
      crop.style.width = `${boxW}px`;
      crop.style.height = `${boxH}px`;
      if (active) {
        active.style.width = `${drawW}px`;
        active.style.height = `${drawH}px`;
        active.style.left = "0px";
        active.style.top = "0px";
      }
      // Keep the inactive sibling reset cleanly
      const other = useImg ? vid : img;
      if (other) { other.style.width = ""; other.style.height = ""; other.style.left = ""; other.style.top = ""; }
    } else {
      crop.classList.remove("is-cropped");
      crop.style.width = "";
      crop.style.height = "";
      if (vid) { vid.style.width = ""; vid.style.height = ""; vid.style.left = ""; vid.style.top = ""; }
      if (img) { img.style.width = ""; img.style.height = ""; img.style.left = ""; img.style.top = ""; }
    }
  }
  function partyScreenMetaPayload(pc = null) {
    if (party.screenSharerId !== party.selfId || !party.screenLocalVideo) return null;
    return {
      id: party.selfId,
      name: partyName(),
      startedAt: party.screenStartedAt,
      hasAudio: Boolean(party.screenLocalAudio && party.screenLocalAudio.readyState === "live"),
      streamId: party.screenStreamId,
      videoTrackId: party.screenVideoTrackId,
      audioTrackId: party.screenAudioTrackId,
      videoMid: pc?._dwScreenVideoTransceiver?.mid ?? "",
      audioMid: pc?._dwScreenAudioTransceiver?.mid ?? "",
      sbRatio: partyLocalSidebarRatio()
    };
  }
  function partyUpdatePresence() {
    if (!party.channel || party.channelStatus !== "SUBSCRIBED") return;
    const sharing = partyScreenMetaPayload();
    try {
      void party.channel.track({
        id: party.selfId,
        name: partyName(),
        host: party.host,
        joinedAt: party.joinedAt,
        sharing: sharing || null
      });
    } catch {}
  }
  function partyScreenAudioEl() {
    const sink = partyAudioSinkEl();
    let el = document.getElementById("partyScreenAudio");
    if (!el) {
      el = document.createElement("audio");
      el.id = "partyScreenAudio";
      el.autoplay = true;
      el.playsInline = true;
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      el.muted = Boolean(party.screenMuted);
      el.volume = Math.max(0, Math.min(1, Number(party.screenVolume ?? 1)));
      sink.appendChild(el);
    }
    return el;
  }
  function partyRemoveScreenAudio() {
    const el = document.getElementById("partyScreenAudio");
    if (el) {
      try { el.pause(); el.srcObject = null; } catch {}
      el.remove();
    }
  }
  function partyRefreshScreenSlot() {
    const card = $("#partyLayer .party-card");
    if (!card) return;
    const existing = $("#partyScreenCard");
    const html = partyScreenSlotHtml();
    if (!html) {
      existing?.remove();
    } else if (existing) {
      existing.outerHTML = html;
    } else {
      const grid = $("#partyCallGrid");
      if (grid) grid.insertAdjacentHTML("beforebegin", html);
    }
    const existingPrompt = $("#partyScreenPrompt");
    const promptHtml = partyScreenPromptHtml();
    if (!promptHtml) {
      existingPrompt?.remove();
    } else if (existingPrompt) {
      existingPrompt.outerHTML = promptHtml;
    } else {
      const controls = card.querySelector(".party-call-controls");
      if (controls) controls.insertAdjacentHTML("afterend", promptHtml);
    }
    partySyncCallControls();
    partyAttachScreen();
  }
  function partyEnsureWaitingStage() {
    if (!party.id || partyIsHost() || party.screenSharerId || party.leaving) {
      partyRemoveWaitingStage();
      return;
    }
    if (player.id !== null || $("#overlay")?.classList.contains("open")) {
      try { closeOverlay(); } catch {}
    }
    let stage = document.getElementById("partyWaitingStage");
    const hostMember = party.members.find(m => m.host && m.id !== party.selfId)
      || [...party.members].sort((a, b) => (Number(a.joinedAt || 0) - Number(b.joinedAt || 0)) || String(a.id).localeCompare(String(b.id))).find(m => m.id !== party.selfId);
    const hostName = hostMember?.name || "";
    const subText = hostName
      ? `${hostName} hasn’t started sharing yet. Waiting for live screen share…`
      : "Waiting for the screen share to start…";
    if (!stage) {
      stage = document.createElement("div");
      stage.id = "partyWaitingStage";
      stage.className = "party-waiting-stage";
      stage.setAttribute("role", "status");
      stage.setAttribute("aria-live", "polite");
      stage.innerHTML = `<div class="party-waiting-bar"><button type="button" class="party-screen-act" data-party-waiting-chat aria-label="Watch Party" title="Watch Party"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></button></div><div class="party-waiting-card"><div class="party-waiting-ico" aria-hidden="true"><svg viewBox="0 0 24 24">${PARTY_SCREEN_OFF_SVG}</svg></div><strong>User Is Not Sharing Screen</strong><p id="partyWaitingSub">${esc(subText)}</p></div>`;
      document.body.appendChild(stage);
    } else {
      const sub = stage.querySelector("#partyWaitingSub");
      if (sub) sub.textContent = subText;
    }
    const chatBtn = stage.querySelector("[data-party-waiting-chat]");
    if (chatBtn) chatBtn.classList.toggle("is-active", Boolean(party.docked));
    document.body.classList.add("party-waiting-open");
  }
  function partyRemoveWaitingStage() {
    document.getElementById("partyWaitingStage")?.remove();
    document.body.classList.remove("party-waiting-open");
  }
  function partyEnsureScreenStage() {
    if (!party.screenExpanded || !party.screenSharerId || party.screenSharerId === party.selfId) {
      partyRemoveScreenStage();
      return;
    }
    partyRemoveWaitingStage();
    let stage = document.getElementById("partyScreenStage");
    const hostParent = dwFsEl() === $("#overlay") ? $("#overlay") : document.body;
    const sharer = party.screenSharerName || party.members.find(m => m.id === party.screenSharerId)?.name || "Friend";
    const meta = party.screenLiveMeta || "1080p · 60 FPS";
    if (!stage) {
      stage = document.createElement("div");
      stage.id = "partyScreenStage";
      stage.className = "party-screen-stage";
      stage.setAttribute("role", "dialog");
      stage.setAttribute("aria-label", `${sharer}'s screen share`);
      stage.innerHTML = `<div class="party-screen-stage-bar"><div class="party-screen-stage-info"><span class="party-screen-badge"><i></i>LIVE</span><strong>${esc(sharer)}’s Screen</strong><span class="party-screen-meta" id="partyScreenStageMeta">${esc(meta)}</span></div><div class="party-screen-stage-actions"><button type="button" class="party-screen-act" data-party-screen-chat aria-label="Watch Party" title="Watch Party"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></button><button type="button" class="party-screen-act" data-party-screen-mute aria-label="${party.screenMuted ? "Unmute screen audio" : "Mute screen audio"}" title="${party.screenMuted ? "Unmute screen audio" : "Mute screen audio"}"><svg viewBox="0 0 24 24" aria-hidden="true">${party.screenMuted ? PARTY_VOL_OFF_SVG : PARTY_VOL_ON_SVG}</svg></button><input type="range" class="party-screen-vol" data-party-screen-vol min="0" max="1" step="0.05" value="${party.screenVolume}" aria-label="Screen share volume"><button type="button" class="party-screen-act" data-party-screen-fs aria-label="Full screen" title="Full screen"><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_EXPAND_SVG}</svg></button><button type="button" class="party-screen-act" data-party-screen-minimize aria-label="Minimize screen share" title="Minimize"><svg viewBox="0 0 24 24" aria-hidden="true">${PARTY_MINIMIZE_SVG}</svg></button></div></div><div class="party-screen-stage-body"><div class="party-screen-crop" id="partyScreenCrop"><video id="partyScreenStageVideo" autoplay playsinline webkit-playsinline muted></video></div><div class="party-screen-stage-wait" id="partyScreenStageWait">Connecting to ${esc(sharer)}’s screen…</div><button type="button" class="party-screen-audio-unlock" id="partyScreenAudioUnlock" hidden>Tap to turn on screen share audio</button></div>`;
      hostParent.appendChild(stage);
    } else if (stage.parentElement !== hostParent) {
      hostParent.appendChild(stage);
    }
    const nameEl = stage.querySelector(".party-screen-stage-info strong");
    if (nameEl) nameEl.textContent = `${sharer}’s Screen`;
    const metaEl = stage.querySelector("#partyScreenStageMeta");
    if (metaEl) metaEl.textContent = meta;
    const muteBtn = stage.querySelector("[data-party-screen-mute]");
    if (muteBtn) {
      muteBtn.setAttribute("aria-label", party.screenMuted ? "Unmute screen audio" : "Mute screen audio");
      muteBtn.title = party.screenMuted ? "Unmute screen audio" : "Mute screen audio";
      muteBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${party.screenMuted ? PARTY_VOL_OFF_SVG : PARTY_VOL_ON_SVG}</svg>`;
    }
    const vol = stage.querySelector("[data-party-screen-vol]");
    if (vol && document.activeElement !== vol) vol.value = String(party.screenVolume);
    const chatBtn = stage.querySelector("[data-party-screen-chat]");
    if (chatBtn) chatBtn.classList.toggle("is-active", Boolean(party.docked));
    const unlockBtn = stage.querySelector("#partyScreenAudioUnlock");
    if (unlockBtn) unlockBtn.hidden = !(party.audioBlocked && party.screenRemoteStream?.getAudioTracks?.().some(t => t.readyState === "live"));
    document.body.classList.add("party-screen-expanded");
    // Only show the screen share on the main big stage; keep sidebar strictly for face cams & chat
    document.getElementById("partyScreenCard")?.remove();
    partyApplyScreenCrop();
  }
  function partyRemoveScreenStage() {
    const wasExpanded = party.screenExpanded;
    party.screenExpanded = false;
    const stage = document.getElementById("partyScreenStage");
    if (stage) {
      if (dwFsEl() === stage) {
        void dwExitFs().catch(() => {});
      }
      const v = stage.querySelector("video");
      if (v) { try { v.pause(); v.srcObject = null; } catch {} }
      stage.remove();
    }
    document.body.classList.remove("party-screen-expanded");
    // Restore compact sidebar preview only when minimized back from the big stage
    if (wasExpanded && party.screenSharerId && party.screenSharerId !== party.selfId) {
      if (!$("#partyLayer")?.hidden) partyRefreshScreenSlot();
      const inlineVid = document.getElementById("partyScreenVideo");
      if (inlineVid && inlineVid.srcObject && inlineVid.paused) void inlineVid.play().catch(() => {});
    }
  }
  function partyAttachScreen() {
    const isSelf = Boolean(party.screenSharerId && party.screenSharerId === party.selfId && party.screenLocalVideo);
    if (!party.screenSharerId || isSelf) {
      partyRemoveScreenAudio();
      partyRemoveScreenStage();
      return;
    }
    const stream = party.screenRemoteStream;
    const vidTracks = stream?.getVideoTracks?.().filter(t => t.readyState === "live") || [];
    const audTracks = stream?.getAudioTracks?.().filter(t => t.readyState === "live") || [];
    const inlineVid = document.getElementById("partyScreenVideo");
    if (inlineVid) {
      inlineVid.muted = true;
      inlineVid.playsInline = true;
      inlineVid.setAttribute("playsinline", "");
      inlineVid.setAttribute("webkit-playsinline", "");
      inlineVid.disableRemotePlayback = true;
      const vidSig = vidTracks.map(t => t.id).join(",");
      if (inlineVid.dataset.vidSig !== vidSig) {
        inlineVid.dataset.vidSig = vidSig;
        inlineVid.srcObject = vidTracks.length ? new MediaStream(vidTracks) : null;
        inlineVid.onloadedmetadata = () => { if (!party.screenExpanded) void inlineVid.play().catch(() => {}); };
      }
      // Pause hidden inline preview when expanded stage is open to cut GPU decode/compositing load in half
      if (party.screenExpanded) {
        if (!inlineVid.paused) { try { inlineVid.pause(); } catch {} }
      } else if (vidTracks.length && inlineVid.paused) {
        void inlineVid.play().catch(() => {});
      }
    }
    if (audTracks.length) {
      const audioEl = partyScreenAudioEl();
      const audSig = audTracks.map(t => t.id).join(",");
      if (audioEl.dataset.audSig !== audSig) {
        audioEl.dataset.audSig = audSig;
        audioEl.srcObject = new MediaStream(audTracks);
        audioEl.onloadedmetadata = () => { void audioEl.play().catch(() => {}); };
      }
      audioEl.muted = Boolean(party.screenMuted);
      audioEl.volume = Math.max(0, Math.min(1, Number(party.screenVolume ?? 1)));
      if (audioEl.paused) {
        void audioEl.play().then(() => {
          const unlockBtn = document.getElementById("partyScreenAudioUnlock");
          if (unlockBtn) unlockBtn.hidden = true;
        }).catch(err => {
          if (err?.name === "NotAllowedError") {
            party.audioBlocked = true;
            partySetStatusText("Tap anywhere to hear screen share audio");
            const unlockBtn = document.getElementById("partyScreenAudioUnlock");
            if (unlockBtn) unlockBtn.hidden = false;
          }
        });
      }
    } else {
      partyRemoveScreenAudio();
    }
    if (party.screenExpanded) {
      partyEnsureScreenStage();
      const stageVid = document.getElementById("partyScreenStageVideo");
      const waitEl = document.getElementById("partyScreenStageWait");
      if (stageVid) {
        stageVid.muted = true;
        stageVid.playsInline = true;
        stageVid.setAttribute("playsinline", "");
        stageVid.setAttribute("webkit-playsinline", "");
        stageVid.disableRemotePlayback = true;
        const syncWait = () => {
          const w = document.getElementById("partyScreenStageWait");
          if (!w) return;
          const relayImg = document.getElementById("partyScreenStageRelay");
          const hasRelay = Boolean(relayImg && !relayImg.hidden && relayImg.naturalWidth > 0);
          const hasFrame = (stageVid.videoWidth > 0 && stageVid.readyState >= 2) || hasRelay;
          w.hidden = hasFrame;
          if (!hasFrame) {
            const pc = party.peers.get(party.screenSharerId);
            const st = pc?.connectionState || "";
            const name = party.screenSharerName || "friend";
            if (st === "failed" && party.relayPeers.has(party.screenSharerId)) {
              w.textContent = `Connecting to ${name}’s screen via live relay…`;
            } else if (st === "failed" && !partyTurnConfigured) {
              w.textContent = `Switching to live relay for ${name}’s screen…`;
            } else if (st === "failed" || st === "disconnected") {
              w.textContent = `Reconnecting to ${name}’s screen…`;
            } else {
              w.textContent = `Connecting to ${name}’s screen…`;
            }
          }
        };
        stageVid.onloadeddata = () => { syncWait(); partyApplyScreenCrop(); };
        stageVid.onplaying = () => { syncWait(); partyApplyScreenCrop(); };
        stageVid.onresize = () => { syncWait(); partyApplyScreenCrop(); };
        const vidSig = vidTracks.map(t => t.id).join(",");
        if (stageVid.dataset.vidSig !== vidSig) {
          stageVid.dataset.vidSig = vidSig;
          stageVid.srcObject = vidTracks.length ? new MediaStream(vidTracks) : null;
          stageVid.onloadedmetadata = () => { syncWait(); void stageVid.play().catch(() => {}); };
        }
        if (vidTracks.length && stageVid.paused) void stageVid.play().catch(() => {});
        syncWait();
      } else if (waitEl) {
        waitEl.hidden = false;
      }
    }
  }
  function partyStopScreenStats() {
    if (party.screenStatsTimer) { clearInterval(party.screenStatsTimer); party.screenStatsTimer = 0; }
    party.screenLiveMeta = "";
    party.screenSbRatio = 0;
  }
  function partyStartScreenStats() {
    if (party.screenStatsTimer) return;
    const updateMeta = async () => {
      if (!party.screenSharerId) { partyStopScreenStats(); return; }
      let text = "";
      if (party.screenSharerId === party.selfId && party.screenLocalVideo) {
        const s = party.screenLocalVideo.getSettings?.() || {};
        let w = s.width || 1920, h = s.height || 1080, fps = Math.round(s.frameRate || 60);
        // NOTE: Do NOT call setParameters() inside this loop — repeatedly mutating encoder params causes flickering!
        for (const pc of party.peers.values()) {
          if (pc.connectionState !== "connected" || !pc._dwScreenVideoTransceiver?.sender) continue;
          try {
            const stats = await pc._dwScreenVideoTransceiver.sender.getStats();
            stats.forEach(rep => {
              if (rep.type === "outbound-rtp" && rep.kind === "video") {
                if (rep.frameWidth && rep.frameHeight) { w = rep.frameWidth; h = rep.frameHeight; }
                if (typeof rep.framesPerSecond === "number" && rep.framesPerSecond > 0) fps = Math.round(rep.framesPerSecond);
              }
            });
            break;
          } catch {}
        }
        const hasAudio = Boolean(party.screenLocalAudio && party.screenLocalAudio.readyState === "live");
        text = `${w}×${h} · ${fps} FPS${hasAudio ? " · Audio" : ""}`;
      } else {
        const v = document.getElementById("partyScreenStageVideo") || document.getElementById("partyScreenVideo");
        let w = v?.videoWidth || 0;
        let h = v?.videoHeight || 0;
        let fps = 0;
        const pc = party.peers.get(party.screenSharerId);
        if (pc && pc.connectionState === "connected" && pc._dwScreenVideoTransceiver?.receiver) {
          try {
            partyTuneReceiverLatency(pc._dwScreenVideoTransceiver.receiver, true);
            partyTuneReceiverLatency(pc._dwScreenAudioTransceiver?.receiver, true);
            const stats = await pc._dwScreenVideoTransceiver.receiver.getStats();
            stats.forEach(rep => {
              if (rep.type === "inbound-rtp" && rep.kind === "video") {
                if (rep.frameWidth && rep.frameHeight) { w = rep.frameWidth; h = rep.frameHeight; }
                if (typeof rep.framesPerSecond === "number" && rep.framesPerSecond > 0) fps = Math.round(rep.framesPerSecond);
              }
            });
          } catch {}
        }
        if (!fps) {
          const track = party.screenRemoteStream?.getVideoTracks?.()[0];
          fps = Math.round(track?.getSettings?.()?.frameRate || 0);
        }
        text = w && h ? `${w}×${h}${fps ? ` · ${fps} FPS` : ""}` : "1080p · 60 FPS";
        const stageVid = document.getElementById("partyScreenStageVideo");
        const relayImg = document.getElementById("partyScreenStageRelay");
        const waitEl = document.getElementById("partyScreenStageWait");
        if (waitEl) {
          const hasFrame = (stageVid && stageVid.videoWidth > 0 && stageVid.readyState >= 2) || (relayImg && !relayImg.hidden && relayImg.naturalWidth > 0);
          waitEl.hidden = Boolean(hasFrame);
        }
      }
      if (text && text !== party.screenLiveMeta) {
        party.screenLiveMeta = text;
        const m1 = document.getElementById("partyScreenMeta");
        if (m1) m1.textContent = text;
        const m2 = document.getElementById("partyScreenStageMeta");
        if (m2) m2.textContent = text;
      }
    };
    void updateMeta();
    party.screenStatsTimer = setInterval(() => { void updateMeta(); }, 2000);
  }
  function partyRebuildRemoteScreenStream(peerId) {
    const pc = party.peers.get(peerId);
    if (!pc) return;
    const tracks = [];
    const seen = new Set();
    const pushTrack = tr => {
      const t = tr?.receiver?.track;
      if (t && t.readyState === "live" && !seen.has(t.id)) {
        seen.add(t.id);
        tracks.push(t);
      }
    };
    if (pc._dwScreenVideoTransceiver) { partyTuneReceiverLatency(pc._dwScreenVideoTransceiver.receiver, true); pushTrack(pc._dwScreenVideoTransceiver); }
    if (pc._dwScreenAudioTransceiver) { partyTuneReceiverLatency(pc._dwScreenAudioTransceiver.receiver, true); pushTrack(pc._dwScreenAudioTransceiver); }
    for (const tr of (pc.getTransceivers?.() || [])) {
      if (tr === pc._dwMicTransceiver || tr === pc._dwCamTransceiver) continue;
      if (pc._dwRemoteScreenVideoMid && tr.mid === pc._dwRemoteScreenVideoMid) pushTrack(tr);
      if (pc._dwRemoteScreenAudioMid && tr.mid === pc._dwRemoteScreenAudioMid) pushTrack(tr);
    }
    if (tracks.length) {
      party.screenRemoteStream = new MediaStream(tracks);
      // Remove any screen tracks accidentally mixed into regular remoteStreams
      const regular = party.remoteStreams.get(peerId);
      if (regular) {
        tracks.forEach(t => {
          const match = regular.getTracks().find(x => x.id === t.id);
          if (match) regular.removeTrack(match);
        });
      }
    }
    partyAttachScreen();
  }
  function partyClearScreenState() {
    partyStopScreenStats();
    party.screenSharerId = "";
    party.screenSharerName = "";
    party.screenStartedAt = 0;
    party.screenHasAudio = false;
    party.screenStreamId = "";
    party.screenVideoTrackId = "";
    party.screenAudioTrackId = "";
    party.screenRemoteStream = null;
    party.screenPromptOpen = false;
    party.screenDismissedKey = "";
    party.peers.forEach(pc => {
      pc._dwRemoteScreenVideoMid = "";
      pc._dwRemoteScreenAudioMid = "";
      pc._dwRemoteScreenStreamId = "";
    });
    partyRemoveScreenAudio();
    partyRemoveScreenStage();
    partyClearRelayScreenUi();
    partySyncRelaySenders();
    partyRefreshScreenSlot();
    if (party.id && !partyIsHost() && !party.leaving) partyEnsureWaitingStage();
  }
  async function partyAttachScreenTracks(pc) {
    if (!pc || party.screenSharerId !== party.selfId || !party.screenLocalVideo) return false;
    let needsOffer = false;
    const stream = party.screenLocalStream || new MediaStream([party.screenLocalVideo, ...(party.screenLocalAudio ? [party.screenLocalAudio] : [])]);
    // Video transceiver for 1080p 60fps screen share
    if (pc._dwScreenVideoTransceiver && !pc._dwScreenVideoTransceiver.stopped) {
      try {
        if (pc._dwScreenVideoTransceiver.direction !== "sendrecv" && pc._dwScreenVideoTransceiver.direction !== "sendonly") {
          pc._dwScreenVideoTransceiver.direction = "sendrecv";
          needsOffer = true;
        }
        await pc._dwScreenVideoTransceiver.sender.replaceTrack(party.screenLocalVideo);
      } catch {}
    } else {
      const spareVideo = (pc.getTransceivers?.() || []).find(tr => !tr.stopped && tr !== pc._dwCamTransceiver && tr !== pc._dwScreenVideoTransceiver && (tr.receiver?.track?.kind === "video" || tr.sender?.track?.kind === "video"));
      if (spareVideo) {
        pc._dwScreenVideoTransceiver = spareVideo;
        try {
          if (spareVideo.direction !== "sendrecv" && spareVideo.direction !== "sendonly") spareVideo.direction = "sendrecv";
          await spareVideo.sender.replaceTrack(party.screenLocalVideo);
        } catch {}
        needsOffer = true;
      } else {
        try {
          pc._dwScreenVideoTransceiver = pc.addTransceiver(party.screenLocalVideo, { direction: "sendrecv", streams: [stream] });
          needsOffer = true;
        } catch {}
      }
    }
    // Audio transceiver for screen share tab audio
    if (party.screenLocalAudio && party.screenLocalAudio.readyState === "live") {
      if (pc._dwScreenAudioTransceiver && !pc._dwScreenAudioTransceiver.stopped) {
        try {
          if (pc._dwScreenAudioTransceiver.direction !== "sendrecv" && pc._dwScreenAudioTransceiver.direction !== "sendonly") {
            pc._dwScreenAudioTransceiver.direction = "sendrecv";
            needsOffer = true;
          }
          await pc._dwScreenAudioTransceiver.sender.replaceTrack(party.screenLocalAudio);
        } catch {}
      } else {
        const spareAudio = (pc.getTransceivers?.() || []).find(tr => !tr.stopped && tr !== pc._dwMicTransceiver && tr !== pc._dwScreenAudioTransceiver && (tr.receiver?.track?.kind === "audio" || tr.sender?.track?.kind === "audio"));
        if (spareAudio) {
          pc._dwScreenAudioTransceiver = spareAudio;
          try {
            if (spareAudio.direction !== "sendrecv" && spareAudio.direction !== "sendonly") spareAudio.direction = "sendrecv";
            await spareAudio.sender.replaceTrack(party.screenLocalAudio);
          } catch {}
          needsOffer = true;
        } else {
          try {
            pc._dwScreenAudioTransceiver = pc.addTransceiver(party.screenLocalAudio, { direction: "sendrecv", streams: [stream] });
            needsOffer = true;
          } catch {}
        }
      }
    } else if (pc._dwScreenAudioTransceiver && !pc._dwScreenAudioTransceiver.stopped) {
      try { await pc._dwScreenAudioTransceiver.sender.replaceTrack(null); } catch {}
    }
    partyPreferFullHd(pc);
    await applyPartySenderQuality(pc);
    return needsOffer;
  }
  function partyNeedsScreenSync(pc) {
    if (!pc || party.screenSharerId !== party.selfId || !party.screenLocalVideo) return false;
    const vidOk = Boolean(pc._dwScreenVideoTransceiver && !pc._dwScreenVideoTransceiver.stopped && pc._dwScreenVideoTransceiver.sender?.track === party.screenLocalVideo);
    const audOk = !party.screenLocalAudio || Boolean(pc._dwScreenAudioTransceiver && !pc._dwScreenAudioTransceiver.stopped && pc._dwScreenAudioTransceiver.sender?.track === party.screenLocalAudio);
    return !(vidOk && audOk);
  }
  async function partySyncScreenToPeer(peerId, pc) {
    if (!partyNeedsScreenSync(pc)) return;
    if (pc.signalingState !== "stable") {
      party.pendingRenegotiate.add(peerId);
      return;
    }
    await partyAttachScreenTracks(pc);
    if (pc.signalingState === "stable") {
      await partySendOffer(peerId, pc, false);
    } else {
      party.pendingRenegotiate.add(peerId);
    }
  }
  function partyApplyScreenState(meta, fromOffer = false) {
    if (!meta || !meta.id) return;
    const isSelfSharing = Boolean(party.screenSharerId === party.selfId && party.screenLocalVideo);
    if (meta.id === party.selfId) return;
    // Tie-break simultaneous shares: earliest startedAt wins; if tied, smaller id wins.
    if (isSelfSharing) {
      const otherWins = (Number(meta.startedAt || 0) < Number(party.screenStartedAt || 0))
        || (Number(meta.startedAt || 0) === Number(party.screenStartedAt || 0) && String(meta.id).localeCompare(party.selfId) < 0);
      if (!otherWins) return;
      partyStopLocalScreenShare("lost-race", true);
      toast(`${meta.name || "A friend"} started sharing first. Only one screen share is allowed at a time.`);
    }
    const changed = party.screenSharerId !== meta.id || party.screenVideoTrackId !== (meta.videoTrackId || "");
    const wasOtherSharer = party.screenSharerId === meta.id;
    party.screenSharerId = meta.id;
    party.screenSharerName = meta.name || party.members.find(m => m.id === meta.id)?.name || "Friend";
    party.screenStartedAt = Number(meta.startedAt || Date.now());
    party.screenHasAudio = Boolean(meta.hasAudio);
    party.screenStreamId = meta.streamId || "";
    party.screenVideoTrackId = meta.videoTrackId || "";
    party.screenAudioTrackId = meta.audioTrackId || "";
    if (typeof meta.sbRatio === "number" && Number.isFinite(meta.sbRatio)) {
      party.screenSbRatio = Math.min(0.45, Math.max(0, meta.sbRatio));
    }
    const screenKey = `${meta.id}:${party.screenStartedAt}`;
    // Automatically show the sharer's exact Donut Watch tab full-size on every viewer (zero clicks needed)
    if (party.screenDismissedKey !== screenKey) {
      party.screenExpanded = true;
    }
    // Close any locally opened movie/video player on the viewer's device so ONLY the sharer's screen plays
    if (!wasOtherSharer && (player.id !== null || $("#overlay")?.classList.contains("open"))) {
      try { closeOverlay(); } catch {}
    }
    if (!wasOtherSharer && !fromOffer && party.presencePrimed) partyChime("screen", false);
    if (changed && !fromOffer) { party.screenRemoteStream = null; partyClearRelayScreenUi(); }
    const pc = party.peers.get(meta.id);
    if (pc) {
      if (meta.videoMid) pc._dwRemoteScreenVideoMid = meta.videoMid;
      if (meta.audioMid) pc._dwRemoteScreenAudioMid = meta.audioMid;
      if (meta.streamId) pc._dwRemoteScreenStreamId = meta.streamId;
    }
    partyStartScreenStats();
    if (!$("#partyLayer")?.hidden) partyRefreshScreenSlot();
    else partySyncCallControls();
    partyEnsureScreenStage();
    partyRebuildRemoteScreenStream(meta.id);
  }
  function partyStopLocalScreenShare(reason = "ended", silent = false) {
    const wasLocal = Boolean(party.screenLocalVideo || party.screenLocalStream || party.screenSharerId === party.selfId);
    const localVideo = party.screenLocalVideo;
    const localAudio = party.screenLocalAudio;
    const localStream = party.screenLocalStream;
    party.screenLocalVideo = null;
    party.screenLocalAudio = null;
    party.screenLocalStream = null;
    if (localVideo) { localVideo.onended = null; try { localVideo.stop(); } catch {} }
    if (localAudio) { localAudio.onended = null; try { localAudio.stop(); } catch {} }
    if (localStream) { localStream.getTracks().forEach(t => { try { t.stop(); } catch {} }); }
    party.peers.forEach(pc => {
      if (pc._dwScreenVideoTransceiver?.sender) { try { void pc._dwScreenVideoTransceiver.sender.replaceTrack(null); } catch {} }
      if (pc._dwScreenAudioTransceiver?.sender) { try { void pc._dwScreenAudioTransceiver.sender.replaceTrack(null); } catch {} }
    });
    if (wasLocal) {
      partyRelayBroadcast({ kind: "screen", from: party.selfId, img: null });
      partyClearScreenState();
      partyUpdatePresence();
      if (reason !== "lost-race") {
        if (reason !== "leave") partyChime("screen", true);
        partySync({ type: "screen-stop", id: party.selfId, target: party.selfId, by: party.selfId, byName: partyName(), reason });
      }
      if (!silent) {
        partySetStatusText(party.media.audio || party.media.video ? "Screen share stopped" : "");
      }
    }
  }
  async function partyStartScreenShare() {
    if (!party.id) { toast("Start or join a Watch Party first."); return; }
    if (!party.channel || party.channelStatus !== "SUBSCRIBED") {
      partySetStatusText("Party connection is still starting. Try again in a moment.");
      return;
    }
    if (party.screenSharerId === party.selfId && party.screenLocalVideo) {
      partyStopLocalScreenShare("ended", false);
      toast("Screen sharing stopped");
      return;
    }
    if (party.screenSharerId && party.screenSharerId !== party.selfId) {
      party.screenPromptOpen = true;
      partyRefreshScreenSlot();
      toast(`Only ${party.screenSharerName || "the sharer"} can stop their screen share.`);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      const msg = "Viewing works on all devices. To share your screen with audio, use Chrome or Edge on desktop.";
      partySetStatusText(msg);
      toast(msg);
      return;
    }
    if (party.screenBusy) return;
    party.screenBusy = true;
    partyUnlockRemoteAudio();
    let stream = null;
    try {
      const tiers = [
        {
          video: { ...PARTY_SCREEN_VIDEO_CONSTRAINTS },
          audio: { ...PARTY_SCREEN_AUDIO_CONSTRAINTS },
          preferCurrentTab: true,
          surfaceSwitching: "exclude",
          monitorTypeSurfaces: "exclude",
          systemAudio: "exclude"
        },
        {
          video: { ...PARTY_SCREEN_VIDEO_CONSTRAINTS },
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
          preferCurrentTab: true
        },
        {
          video: { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 60, max: 60 } },
          audio: true
        }
      ];
      let lastErr = null;
      for (const opts of tiers) {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia(opts);
          break;
        } catch (err) {
          lastErr = err;
          if (err?.name === "NotAllowedError" || err?.name === "AbortError") throw err;
          if (err?.name !== "TypeError" && err?.name !== "OverconstrainedError") throw err;
        }
      }
      if (!stream) throw lastErr || new Error("Screen capture unavailable");
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0] || null;
      if (!videoTrack || videoTrack.readyState !== "live") {
        stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        throw new Error("Capture ended");
      }
      // Enforce Donut Watch browser tab only (block monitor/window shares)
      const settings = videoTrack.getSettings?.() || {};
      if (settings.displaySurface && settings.displaySurface !== "browser") {
        stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        partySetStatusText("Only the Donut Watch tab can be screen shared.");
        toast("Only the Donut Watch tab can be screen shared.");
        return;
      }
      // Keep crisp 1080p capture up to 60 FPS without forcing min:60 (which makes Chrome collapse resolution to 366x190)
      if ("contentHint" in videoTrack) videoTrack.contentHint = "motion";
      try {
        await videoTrack.applyConstraints({
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
          frameRate: { ideal: 60, max: 60 }
        });
      } catch {}
      // Require tab audio on desktop Chromium (matches "only with audio")
      const isDesktopChromium = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") && /Chrome|Chromium|Edg\//.test(navigator.userAgent || "");
      if (!audioTrack && isDesktopChromium) {
        stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        partySetStatusText('Turn on "Also share tab audio" to screen share Donut Watch with audio.');
        toast('Enable "Also share tab audio" to share Donut Watch with audio.');
        return;
      }
      // Re-check single-sharer lock after user finishes picker
      if (party.screenSharerId && party.screenSharerId !== party.selfId) {
        stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        party.screenPromptOpen = true;
        partyRefreshScreenSlot();
        toast(`Only ${party.screenSharerName || "the sharer"} can stop their screen share.`);
        return;
      }
      if (!party.id) {
        stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        return;
      }
      party.screenLocalStream = stream;
      party.screenLocalVideo = videoTrack;
      party.screenLocalAudio = audioTrack;
      party.screenSharerId = party.selfId;
      party.screenSharerName = partyName();
      party.screenStartedAt = Date.now();
      party.screenHasAudio = Boolean(audioTrack);
      party.screenStreamId = stream.id || "";
      party.screenVideoTrackId = videoTrack.id || "";
      party.screenAudioTrackId = audioTrack?.id || "";
      party.screenPromptOpen = false;
      videoTrack.onended = () => {
        if (party.screenLocalVideo === videoTrack) partyStopLocalScreenShare("ended", false);
      };
      if (audioTrack) {
        audioTrack.onended = () => {
          if (party.screenLocalAudio === audioTrack) {
            party.screenLocalAudio = null;
            party.screenHasAudio = false;
            partyUpdatePresence();
            partyRefreshScreenSlot();
          }
        };
      }
      partyStartScreenStats();
      partyUpdatePresence();
      partyChime("screen", false);
      partySync({ type: "screen-start", ...partyScreenMetaPayload() });
      partySyncRelaySenders();
      partyRefreshScreenSlot();
      await Promise.allSettled([...party.peers.entries()].map(([peerId, pc]) => partySyncScreenToPeer(peerId, pc)));
      const s = videoTrack.getSettings?.() || {};
      const qLabel = `${s.width || 1920}×${s.height || 1080} · ${Math.round(s.frameRate || 60)} FPS`;
      partySetStatusText(audioTrack ? `Sharing Donut Watch · ${qLabel} with audio` : `Sharing Donut Watch · ${qLabel} (no tab audio from browser)`);
      toast(audioTrack ? `Sharing Donut Watch (${qLabel} with audio)` : `Sharing Donut Watch (${qLabel})`);
    } catch (err) {
      if (stream) stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
      if (err?.name !== "NotAllowedError" && err?.name !== "AbortError") {
        partySetStatusText("Could not start screen sharing. Check browser permissions and try again.");
      }
    } finally {
      party.screenBusy = false;
    }
  }
  async function partyAttachLocalTracks(pc, renegotiate = false) {
    if (!pc) return;
    let needsOffer = false;
    for (const kind of ["audio", "video"]) {
      const track = party.localStream?.getTracks?.().find(tr => tr.kind === kind && tr.readyState === "live") || null;
      let transceiver = partyFindTransceiver(pc, kind);
      if (!transceiver && renegotiate) {
        try { transceiver = pc.addTransceiver(kind, { direction: "sendrecv" }); needsOffer = true; } catch {}
      }
      if (!transceiver) continue;
      try {
        if (transceiver.direction !== "sendrecv" && transceiver.direction !== "sendonly") {
          transceiver.direction = "sendrecv";
          needsOffer = true;
        }
      } catch {}
      if (track) {
        try {
          await transceiver.sender.replaceTrack(track);
          if (transceiver.currentDirection && transceiver.currentDirection !== "sendrecv" && transceiver.currentDirection !== "sendonly") {
            needsOffer = true;
          }
        } catch {}
      }
    }
    await applyPartySenderQuality(pc);
    return needsOffer;
  }
  function partyBytes64(bytes) {
    let bin = "";
    const step = 8192;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + step)));
    }
    return btoa(bin);
  }
  function partyFrom64(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function partyRelayBroadcast(payload) {
    if (!party.relayChan || !party.relayJoined) return;
    try { void party.relayChan.send({ type: "broadcast", event: "r", payload }); } catch {}
  }
  function partySyncRelayScrGain() {
    if (party.relayScrGain) {
      try {
        const vol = Math.max(0, Math.min(1, Number(party.screenVolume ?? 1)));
        party.relayScrGain.gain.value = party.screenMuted ? 0 : vol * 0.72;
      } catch {}
    }
  }
  function partyEnsureRelayAudioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!party.relayAudioCtx || party.relayAudioCtx.state === "closed") {
      party.relayAudioCtx = new AC();
      const comp = party.relayAudioCtx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 10;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;
      comp.connect(party.relayAudioCtx.destination);
      party.relayComp = comp;
      party.relayVoiceGain = party.relayAudioCtx.createGain();
      party.relayVoiceGain.gain.value = 0.8;
      party.relayVoiceGain.connect(comp);
      party.relayScrGain = party.relayAudioCtx.createGain();
      partySyncRelayScrGain();
      party.relayScrGain.connect(comp);
    }
    if (party.relayAudioCtx.state === "suspended") void party.relayAudioCtx.resume().catch(() => {});
    return party.relayAudioCtx;
  }
  function partyClearRelayCamUi(peerId) {
    if (party.relayCamExpire.has(peerId)) { clearTimeout(party.relayCamExpire.get(peerId)); party.relayCamExpire.delete(peerId); }
    const tile = document.querySelector(`[data-party-peer="${peerId}"]`);
    if (tile) {
      tile.querySelector(".party-relay-cam")?.remove();
      tile.classList.remove("has-relay-video");
    }
  }
  function partyClearRelayScreenUi() {
    if (party.relayScrExpire) { clearTimeout(party.relayScrExpire); party.relayScrExpire = 0; }
    party.relayScrActive = false;
    const img1 = document.getElementById("partyScreenStageRelay");
    if (img1) { img1.hidden = true; img1.removeAttribute("src"); }
    const img2 = document.getElementById("partyScreenInlineRelay");
    if (img2) { img2.hidden = true; img2.removeAttribute("src"); }
  }
  function partyStartPcmSender(streamTrack, isScreenAudio) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !streamTrack || streamTrack.readyState !== "live") return null;
      const ctx = new AC();
      const src = ctx.createMediaStreamSource(new MediaStream([streamTrack]));
      // Anti-aliasing low-pass filter eliminates harsh robotic distortion when downsampling
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 9500;
      lp.Q.value = 0.707;
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      src.connect(lp); lp.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      void ctx.resume().catch(() => {});
      const targetRate = 24000;
      const acc = [];
      let offset = 0;
      let stopped = false;
      proc.onaudioprocess = ev => {
        if (stopped || !party.id || !party.relayPeers.size) return;
        if (!isScreenAudio && !party.media.audio) return;
        if (isScreenAudio && party.screenSharerId !== party.selfId) return;
        const input = ev.inputBuffer.getChannelData(0);
        const step = Math.max(1, ctx.sampleRate / targetRate);
        let pos = offset;
        for (; pos < input.length; pos += step) {
          const i = Math.floor(pos);
          const frac = pos - i;
          const s0 = input[i] || 0;
          const s1 = input[i + 1] ?? s0;
          // Soft headroom scaling prevents blasted/clipped audio
          const raw = (s0 + frac * (s1 - s0)) * 0.8;
          const s = Math.max(-0.95, Math.min(0.95, raw));
          acc.push(Math.round(s * 32767));
        }
        offset = pos - input.length;
        if (acc.length >= 1920) { // ~80 ms chunk at 24 kHz
          const samples = acc.splice(0, acc.length);
          const buf = new ArrayBuffer(samples.length * 2);
          const view = new DataView(buf);
          for (let i = 0; i < samples.length; i++) view.setInt16(i * 2, samples[i], true);
          partyRelayBroadcast({
            kind: "pcm",
            from: party.selfId,
            scr: isScreenAudio ? 1 : 0,
            r: targetRate,
            d: partyBytes64(new Uint8Array(buf))
          });
        }
      };
      return () => {
        stopped = true;
        try { proc.onaudioprocess = null; proc.disconnect(); lp.disconnect(); src.disconnect(); mute.disconnect(); } catch {}
        try { void ctx.close(); } catch {}
      };
    } catch { return null; }
  }
  function partyStartOpusSender(streamTrack, isScreenAudio) {
    if (!window.AudioEncoder || !window.MediaStreamTrackProcessor || !streamTrack || streamTrack.readyState !== "live") return null;
    let stopped = false;
    let reader = null;
    let encoder = null;
    let batch = [];
    let batchTimer = 0;
    let cfgRate = 48000;
    let cfgCh = 1;
    const flush = () => {
      if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
      if (!batch.length || stopped || !party.id || !party.relayPeers.size) { batch = []; return; }
      const frames = batch;
      batch = [];
      partyRelayBroadcast({ kind: "opus", from: party.selfId, scr: isScreenAudio ? 1 : 0, sr: cfgRate, ch: cfgCh, f: frames });
    };
    try {
      reader = new MediaStreamTrackProcessor({ track: streamTrack }).readable.getReader();
      encoder = new AudioEncoder({
        error: () => { try { void reader?.cancel(); } catch {} },
        output: chunk => {
          if (stopped || !party.id || !party.relayPeers.size) return;
          if (!isScreenAudio && !party.media.audio) return;
          if (isScreenAudio && party.screenSharerId !== party.selfId) return;
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          batch.push([chunk.timestamp, partyBytes64(bytes)]);
          if (batch.length >= 3) flush();
          else if (!batchTimer) batchTimer = setTimeout(flush, 45);
        }
      });
      let configured = false;
      void (async () => {
        try {
          while (!stopped && party.id) {
            const { value, done } = await reader.read();
            if (done || stopped) { if (value) value.close(); break; }
            try {
              if (!configured) {
                cfgRate = value.sampleRate || 48000;
                cfgCh = isScreenAudio ? Math.min(2, value.numberOfChannels || 1) : 1;
                encoder.configure({
                  codec: "opus",
                  sampleRate: cfgRate,
                  numberOfChannels: cfgCh,
                  bitrate: isScreenAudio ? 96000 : 48000
                });
                configured = true;
              }
              if (encoder.encodeQueueSize < 4) encoder.encode(value);
            } finally {
              value.close();
            }
          }
        } catch {} finally {
          if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
          try { if (encoder?.state === "configured") encoder.close(); } catch {}
        }
      })();
      return () => {
        stopped = true;
        if (batchTimer) { clearTimeout(batchTimer); batchTimer = 0; }
        batch = [];
        try { void reader?.cancel(); } catch {}
        try { if (encoder?.state === "configured") encoder.close(); } catch {}
      };
    } catch {
      return null;
    }
  }
  function partyStartRelayAudioSender(streamTrack, isScreenAudio) {
    const anyWantPcm = party.relayPeerWantPcm && party.relayPeerWantPcm.size > 0;
    if (!anyWantPcm && window.AudioEncoder && window.MediaStreamTrackProcessor) {
      const opusStop = partyStartOpusSender(streamTrack, isScreenAudio);
      if (opusStop) { opusStop._mode = "opus"; return opusStop; }
    }
    const pcmStop = partyStartPcmSender(streamTrack, isScreenAudio);
    if (pcmStop) pcmStop._mode = "pcm";
    return pcmStop;
  }
  async function partyRelayCaptureBlobB64(canvas, src, maxW, maxH, maxBytes, qualities) {
    if (!src || !src.videoWidth || !src.videoHeight || src.readyState < 2) return null;
    let ratio = Math.min(1, maxW / src.videoWidth, maxH / src.videoHeight);
    const ctx = canvas.getContext("2d");
    for (const q of qualities) {
      const w = Math.max(1, Math.round(src.videoWidth * ratio));
      const h = Math.max(1, Math.round(src.videoHeight * ratio));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      ctx.drawImage(src, 0, 0, w, h);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", q));
      if (!blob) return null;
      if (blob.size <= maxBytes) {
        const b64 = partyBytes64(new Uint8Array(await blob.arrayBuffer()));
        return { img: b64, w, h };
      }
      ratio *= Math.max(0.58, Math.min(0.9, Math.sqrt(maxBytes / blob.size)));
    }
    return null;
  }
  function partySyncRelaySenders() {
    const needRelay = Boolean(party.id && party.relayJoined && party.relayPeers.size > 0);
    const wantMode = (party.relayPeerWantPcm && party.relayPeerWantPcm.size > 0) || !(window.AudioEncoder && window.MediaStreamTrackProcessor) ? "pcm" : "opus";
    // 1. Microphone audio fallback (48 kHz Opus primary, anti-aliased 24 kHz PCM fallback)
    const micTrack = needRelay && party.media.audio ? party.localStream?.getAudioTracks?.().find(t => t.readyState === "live" && t.enabled) : null;
    if (party.relayMicStop && (!micTrack || party.relayMicStop._mode !== wantMode)) {
      party.relayMicStop(); party.relayMicStop = null;
    }
    if (micTrack && !party.relayMicStop) {
      party.relayMicStop = partyStartRelayAudioSender(micTrack, false);
    }
    // 2. Screen audio fallback (stereo 48 kHz Opus primary, anti-aliased PCM fallback)
    const scrAudTrack = needRelay && party.screenSharerId === party.selfId && party.screenLocalAudio?.readyState === "live" ? party.screenLocalAudio : null;
    if (party.relayScrAudioStop && (!scrAudTrack || party.relayScrAudioStop._mode !== wantMode)) {
      party.relayScrAudioStop(); party.relayScrAudioStop = null;
    }
    if (scrAudTrack && !party.relayScrAudioStop) {
      party.relayScrAudioStop = partyStartRelayAudioSender(scrAudTrack, true);
    }
    // 3. Camera frame fallback (async off-thread WebP toBlob — zero UI stutter)
    const camTrack = needRelay && party.media.video ? party.localStream?.getVideoTracks?.().find(t => t.readyState === "live" && t.enabled) : null;
    if (camTrack && !party.relayCamTimer) {
      party.relayCamCanvas = party.relayCamCanvas || document.createElement("canvas");
      party.relayCamVid = party.relayCamVid || document.createElement("video");
      party.relayCamVid.muted = true; party.relayCamVid.playsInline = true;
      party.relayCamVid.srcObject = new MediaStream([camTrack]);
      void party.relayCamVid.play().catch(() => {});
      party.relayCamTimer = setInterval(() => {
        if (party.relayCamBusy || !party.id || !party.media.video || !party.relayPeers.size) return;
        party.relayCamBusy = true;
        const src = document.querySelector("[data-party-self] video")?.videoWidth ? document.querySelector("[data-party-self] video") : party.relayCamVid;
        void partyRelayCaptureBlobB64(party.relayCamCanvas, src, 480, 360, 10500, [0.80, 0.66, 0.52, 0.40])
          .then(res => { if (res && party.media.video && party.relayPeers.size) partyRelayBroadcast({ kind: "cam", from: party.selfId, img: res.img }); })
          .catch(() => {})
          .finally(() => { party.relayCamBusy = false; });
      }, 180);
    } else if (!camTrack && party.relayCamTimer) {
      clearInterval(party.relayCamTimer); party.relayCamTimer = 0;
      if (party.relayCamVid) { try { party.relayCamVid.pause(); party.relayCamVid.srcObject = null; } catch {} }
      partyRelayBroadcast({ kind: "cam", from: party.selfId, img: null });
    }
    // 4. Screen share frame fallback (async off-thread WebP toBlob — zero lag on sharer)
    const scrVidTrack = needRelay && party.screenSharerId === party.selfId && party.screenLocalVideo?.readyState === "live" ? party.screenLocalVideo : null;
    if (scrVidTrack && !party.relayScrTimer) {
      party.relayScrCanvas = party.relayScrCanvas || document.createElement("canvas");
      party.relayScrVid = party.relayScrVid || document.createElement("video");
      party.relayScrVid.muted = true; party.relayScrVid.playsInline = true;
      party.relayScrVid.srcObject = new MediaStream([scrVidTrack]);
      void party.relayScrVid.play().catch(() => {});
      party.relayScrTimer = setInterval(() => {
        if (party.relayScrBusy || !party.id || party.screenSharerId !== party.selfId || !party.relayPeers.size) return;
        party.relayScrBusy = true;
        const shareAt = party.screenStartedAt;
        void partyRelayCaptureBlobB64(party.relayScrCanvas, party.relayScrVid, 1280, 720, 27000, [0.84, 0.72, 0.60, 0.48])
          .then(res => {
            if (res && party.screenSharerId === party.selfId && party.screenStartedAt === shareAt && party.relayPeers.size) {
              partyRelayBroadcast({ kind: "screen", from: party.selfId, share: shareAt, img: res.img, w: res.w, h: res.h, sbRatio: partyLocalSidebarRatio() });
            }
          })
          .catch(() => {})
          .finally(() => { party.relayScrBusy = false; });
      }, 95);
    } else if (!scrVidTrack && party.relayScrTimer) {
      clearInterval(party.relayScrTimer); party.relayScrTimer = 0;
      if (party.relayScrVid) { try { party.relayScrVid.pause(); party.relayScrVid.srcObject = null; } catch {} }
    }
  }
  function partyEnableRelay(peerId) {
    if (!peerId || peerId === party.selfId || !party.id) return;
    const pc = party.peers.get(peerId);
    if (pc?.connectionState === "connected") return;
    if (!party.relayPeers.has(peerId)) {
      party.relayPeers.add(peerId);
      const count = party.relayPeers.size;
      if (party.media.audio || party.media.video || party.screenSharerId === party.selfId) {
        partySetStatusText(`Live relay active · ${count + 1} connected`);
      }
      partyRelayBroadcast({ kind: "hello", from: party.selfId, pcm: window.AudioDecoder ? 0 : 1 });
    }
    partySyncRelaySenders();
  }
  function partyDisableRelay(peerId) {
    if (party.relayTimers.has(peerId)) { clearTimeout(party.relayTimers.get(peerId)); party.relayTimers.delete(peerId); }
    if (!party.relayPeers.delete(peerId)) return;
    party.relayPeerWantPcm?.delete(peerId);
    for (const [k, entry] of [...party.relaySched.entries()]) {
      if (k.startsWith(`${peerId}:`)) {
        try { if (entry.decoder?.state === "configured") entry.decoder.close(); } catch {}
        entry.set.forEach(s => { try { s.onended = null; s.stop(); s.disconnect(); } catch {} });
        entry.set.clear();
        party.relaySched.delete(k);
      }
    }
    partyClearRelayCamUi(peerId);
    if (!party.relayPeers.size && party.screenSharerId !== party.selfId) {
      partyClearRelayScreenUi();
    }
    partySyncRelaySenders();
  }
  function partyScheduleRelayBuffer(key, ctx, buf, isScreen) {
    let entry = party.relaySched.get(key);
    if (!entry) { entry = { next: 0, set: new Set(), decoder: null, decCfg: "" }; party.relaySched.set(key, entry); }
    const now = ctx.currentTime;
    if (entry.next > now + 0.36) return;
    if (!entry.next || entry.next < now) entry.next = now + 0.08;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(isScreen ? party.relayScrGain : party.relayVoiceGain);
    src.onended = () => { entry.set.delete(src); try { src.disconnect(); } catch {} };
    src.start(entry.next);
    entry.set.add(src);
    entry.next += buf.duration;
  }
  function partyRelayReceive(payload) {
    if (!payload || !payload.from || payload.from === party.selfId || !party.id) return;
    const peerId = payload.from;
    const pc = party.peers.get(peerId);
    if (pc?.connectionState === "connected") return; // Direct WebRTC already live — zero duplicate relay
    if (!party.relayPeers.has(peerId)) {
      partyEnableRelay(peerId);
    }
    if (payload.kind === "hello") {
      if (!party.relayPeerWantPcm) party.relayPeerWantPcm = new Set();
      if (payload.pcm) party.relayPeerWantPcm.add(peerId);
      else party.relayPeerWantPcm.delete(peerId);
      partySyncRelaySenders();
      return;
    }
    if (payload.kind === "opus" && Array.isArray(payload.f) && window.AudioDecoder) {
      const ctx = partyEnsureRelayAudioCtx();
      if (!ctx) return;
      const sr = Math.max(8000, Math.min(48000, Number(payload.sr) || 48000));
      const ch = payload.scr ? Math.max(1, Math.min(2, Number(payload.ch) || 1)) : 1;
      const isScr = Boolean(payload.scr);
      if (payload.scr && ctx.state === "suspended") {
        party.audioBlocked = true;
        const unlockBtn = document.getElementById("partyScreenAudioUnlock");
        if (unlockBtn) unlockBtn.hidden = false;
      }
      const key = `${peerId}:${isScr ? "so" : "vo"}`;
      let entry = party.relaySched.get(key);
      if (!entry) { entry = { next: 0, set: new Set(), decoder: null, decCfg: "" }; party.relaySched.set(key, entry); }
      const cfgKey = `${sr}x${ch}`;
      if (!entry.decoder || entry.decoder.state !== "configured" || entry.decCfg !== cfgKey) {
        try { if (entry.decoder?.state === "configured") entry.decoder.close(); } catch {}
        try {
          entry.decoder = new AudioDecoder({
            error: () => { try { entry.decoder?.close(); } catch {} entry.decoder = null; },
            output: frame => {
              try {
                if (!party.relayAudioCtx || party.peers.get(peerId)?.connectionState === "connected") return;
                const nc = Math.max(1, Math.min(2, frame.numberOfChannels || 1));
                const buf = party.relayAudioCtx.createBuffer(nc, frame.numberOfFrames, frame.sampleRate);
                for (let c = 0; c < nc; c++) {
                  frame.copyTo(buf.getChannelData(c), { planeIndex: c, format: "f32-planar" });
                }
                partyScheduleRelayBuffer(key, party.relayAudioCtx, buf, isScr);
              } catch {} finally {
                frame.close();
              }
            }
          });
          entry.decoder.configure({ codec: "opus", sampleRate: sr, numberOfChannels: ch });
          entry.decCfg = cfgKey;
        } catch {
          entry.decoder = null;
          return;
        }
      }
      if (entry.decoder.decodeQueueSize < 24) {
        for (const item of payload.f) {
          if (!Array.isArray(item) || typeof item[1] !== "string" || item[1].length > 8192) continue;
          try {
            entry.decoder.decode(new EncodedAudioChunk({ type: "key", timestamp: Number(item[0]) || 0, data: partyFrom64(item[1]) }));
          } catch {}
        }
      }
      return;
    }
    if (payload.kind === "pcm" && typeof payload.d === "string" && payload.d.length <= 28000) {
      const ctx = partyEnsureRelayAudioCtx();
      if (!ctx) return;
      try {
        const raw = partyFrom64(payload.d);
        const sr = Math.max(8000, Math.min(48000, Number(payload.r) || 24000));
        const len = Math.floor(raw.byteLength / 2);
        if (!len || len > sr * 0.3) return;
        const view = new DataView(raw.buffer, raw.byteOffset, len * 2);
        const buf = ctx.createBuffer(1, len, sr);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = view.getInt16(i * 2, true) / 32768;
        partyScheduleRelayBuffer(`${peerId}:${payload.scr ? "s" : "v"}`, ctx, buf, Boolean(payload.scr));
      } catch {}
      return;
    }
    if (payload.kind === "cam") {
      if (!payload.img) { partyClearRelayCamUi(peerId); return; }
      if (typeof payload.img !== "string" || payload.img.length > 16000) return;
      const mime = payload.img.startsWith("UklGR") ? "image/webp" : (payload.img.startsWith("/9j/") ? "image/jpeg" : "");
      if (!mime) return;
      let tile = document.querySelector(`[data-party-peer="${peerId}"]`);
      if (!tile && !$("#partyLayer")?.hidden) { partySyncTiles(); tile = document.querySelector(`[data-party-peer="${peerId}"]`); }
      if (!tile) return;
      let img = tile.querySelector(".party-relay-cam");
      if (!img) {
        img = document.createElement("img");
        img.className = "party-relay-cam";
        img.alt = "";
        tile.insertBefore(img, tile.querySelector(".party-avatar-fallback"));
      }
      img.src = `data:${mime};base64,${payload.img}`;
      tile.classList.add("has-relay-video");
      if (party.relayCamExpire.has(peerId)) clearTimeout(party.relayCamExpire.get(peerId));
      party.relayCamExpire.set(peerId, setTimeout(() => partyClearRelayCamUi(peerId), 5500));
      return;
    }
    if (payload.kind === "screen") {
      if (!payload.img) { partyClearRelayScreenUi(); return; }
      if (party.screenSharerId && party.screenSharerId !== peerId) return;
      if (typeof payload.img !== "string" || payload.img.length > 38000) return;
      const mime = payload.img.startsWith("UklGR") ? "image/webp" : (payload.img.startsWith("/9j/") ? "image/jpeg" : "");
      if (!mime) return;
      party.relayScrActive = true;
      party.relayLastScrAt = Date.now();
      if (typeof payload.sbRatio === "number" && Number.isFinite(payload.sbRatio)) {
        party.screenSbRatio = Math.min(0.45, Math.max(0, payload.sbRatio));
      }
      const srcUrl = `data:${mime};base64,${payload.img}`;
      if (party.screenExpanded) {
        partyEnsureScreenStage();
        const crop = document.getElementById("partyScreenCrop") || document.querySelector("#partyScreenStage .party-screen-stage-body");
        if (crop) {
          let img = document.getElementById("partyScreenStageRelay");
          if (!img) {
            img = document.createElement("img");
            img.id = "partyScreenStageRelay";
            img.className = "party-screen-relay-img";
            img.alt = "Shared screen";
            img.onload = () => { partyApplyScreenCrop(); };
            crop.appendChild(img);
          }
          img.hidden = false;
          img.src = srcUrl;
          partyApplyScreenCrop();
          const waitEl = document.getElementById("partyScreenStageWait");
          if (waitEl) waitEl.hidden = true;
        }
      } else {
        const wrap = document.querySelector("#partyScreenCard .party-screen-video-wrap");
        if (wrap) {
          let img = document.getElementById("partyScreenInlineRelay");
          if (!img) {
            img = document.createElement("img");
            img.id = "partyScreenInlineRelay";
            img.className = "party-screen-relay-img";
            img.alt = "Shared screen";
            wrap.insertBefore(img, wrap.querySelector(".party-screen-overlay-top"));
          }
          img.hidden = false;
          img.src = srcUrl;
        }
      }
      if (payload.w && payload.h) {
        const txt = `${payload.w}×${payload.h} · Live Relay`;
        party.screenLiveMeta = txt;
        const m1 = document.getElementById("partyScreenStageMeta"); if (m1) m1.textContent = txt;
        const m2 = document.getElementById("partyScreenMeta"); if (m2) m2.textContent = txt;
      }
      if (party.relayScrExpire) clearTimeout(party.relayScrExpire);
      party.relayScrExpire = setTimeout(() => { partyClearRelayScreenUi(); }, 6000);
    }
  }
  function partyStartRelayChannel(id) {
    try {
      const client = window.DonutAccount?.getClient?.();
      if (!client?.channel) return;
      party.relayChan = client.channel(`watch-party-relay:${id}`, { config: { broadcast: { ack: false, self: false } } });
      party.relayChan.on("broadcast", { event: "r" }, ({ payload }) => { partyRelayReceive(payload); });
      party.relayChan.subscribe(status => {
        party.relayJoined = status === "SUBSCRIBED";
        if (party.relayJoined && party.relayPeers.size) {
          partyRelayBroadcast({ kind: "hello", from: party.selfId, pcm: window.AudioDecoder ? 0 : 1 });
          partySyncRelaySenders();
        }
      });
    } catch {}
  }
  function partyStopAllRelay() {
    party.relayTimers.forEach(tid => clearTimeout(tid));
    party.relayTimers.clear();
    party.relayCamExpire.forEach(tid => clearTimeout(tid));
    party.relayCamExpire.clear();
    if (party.relayScrExpire) { clearTimeout(party.relayScrExpire); party.relayScrExpire = 0; }
    if (party.relayMicStop) { party.relayMicStop(); party.relayMicStop = null; }
    if (party.relayScrAudioStop) { party.relayScrAudioStop(); party.relayScrAudioStop = null; }
    if (party.relayCamTimer) { clearInterval(party.relayCamTimer); party.relayCamTimer = 0; }
    if (party.relayScrTimer) { clearInterval(party.relayScrTimer); party.relayScrTimer = 0; }
    if (party.relayCamVid) { try { party.relayCamVid.pause(); party.relayCamVid.srcObject = null; } catch {} party.relayCamVid = null; }
    if (party.relayScrVid) { try { party.relayScrVid.pause(); party.relayScrVid.srcObject = null; } catch {} party.relayScrVid = null; }
    party.relaySched.forEach(entry => {
      try { if (entry.decoder?.state === "configured") entry.decoder.close(); } catch {}
      entry.set.forEach(s => { try { s.onended = null; s.stop(); s.disconnect(); } catch {} });
      entry.set.clear();
    });
    party.relaySched.clear();
    party.relayPeerWantPcm?.clear();
    if (party.relayAudioCtx) { try { void party.relayAudioCtx.close(); } catch {} party.relayAudioCtx = null; party.relayVoiceGain = null; party.relayScrGain = null; party.relayComp = null; }
    party.relayPeers.clear();
    party.relayJoined = false;
    party.relayScrActive = false;
    if (party.relayChan) { try { party.relayChan.unsubscribe(); } catch {} party.relayChan = null; }
    partyClearRelayScreenUi();
  }
  function partySignal(to, data) { if (party.channel) void party.channel.send({ type: "broadcast", event: "signal", payload: { from: party.selfId, to, data } }).then(status => { if (status !== "ok") partySetStatusText("Call setup could not send a connection signal."); }).catch(() => {}); }
  function partyWaitForIce(pc, maxMs = 1500) {
    if (!pc || pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise(resolve => {
      let settle = 0;
      const done = () => {
        pc.removeEventListener("icegatheringstatechange", check);
        pc.removeEventListener("icecandidate", onCand);
        clearTimeout(cap);
        if (settle) clearTimeout(settle);
        resolve();
      };
      const check = () => { if (pc.iceGatheringState === "complete") done(); };
      const onCand = e => {
        if (!e.candidate) { done(); return; }
        if (/srflx|relay/.test(e.candidate.candidate || "") && !settle) settle = setTimeout(done, 350);
      };
      const cap = setTimeout(done, maxMs);
      pc.addEventListener("icegatheringstatechange", check);
      pc.addEventListener("icecandidate", onCand);
    });
  }
  async function partySendOffer(peerId, pc, iceRestart = false) {
    if (!pc || party.makingOffer.has(peerId) || pc.signalingState !== "stable") return;
    party.makingOffer.add(peerId);
    try {
      partyPreferFullHd(pc);
      const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (pc.signalingState !== "stable") return;
      const tunedSdp = partyTuneScreenVideoSdp(preferHighQualityOpus(offer.sdp), pc);
      const tuned = { type: offer.type, sdp: tunedSdp };
      try {
        await pc.setLocalDescription(tuned);
      } catch {
        const fallback = { type: offer.type, sdp: preferHighQualityOpus(offer.sdp) };
        await pc.setLocalDescription(fallback);
      }
      // Embed gathered STUN/TURN candidates on initial/restart offers (skip on already-connected renegotiation for instant speed)
      const needsIceWait = iceRestart || !pc.remoteDescription || pc.connectionState !== "connected";
      if (needsIceWait) await partyWaitForIce(pc, 1500);
      if (!party.peers.has(peerId) || pc.signalingState !== "have-local-offer" || pc.localDescription?.type !== "offer") return;
      const screenMeta = partyScreenMetaPayload(pc);
      const localSdp = { type: pc.localDescription.type, sdp: pc.localDescription.sdp };
      partySignal(peerId, { type: "offer", sdp: localSdp, ...(screenMeta ? { screenMeta } : {}) });
    } catch {} finally {
      party.makingOffer.delete(peerId);
    }
  }
  async function partyPeer(member, makeOffer = true) {
    if (!member?.id || member.id === party.selfId || party.peers.has(member.id)) return;
    if (party.peerCreating.has(member.id)) {
      await party.peerCreating.get(member.id);
      return;
    }
    const createPromise = (async () => {
      await partyLoadIceServers();
      if (!party.id || party.peers.has(member.id)) return;
      const leftAt = party.leftPeers?.get(member.id) || 0;
      if (leftAt && Date.now() - leftAt < 30000) return;
      const pc = new RTCPeerConnection(PARTY_ICE_CONFIG);
      party.peers.set(member.id, pc);
      // ONLY the offerer adds transceivers up front. Answerer binds to remote offer's m-lines
      // inside partySignalReceive() so BOTH sides share the exact same sendrecv transceivers!
      if (makeOffer && party.selfId.localeCompare(member.id) < 0) {
        pc._dwMicTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
        pc._dwCamTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
        await partyAttachLocalTracks(pc, false);
        if (party.screenSharerId === party.selfId && party.screenLocalVideo) {
          await partyAttachScreenTracks(pc);
        }
      }
      pc.ontrack = event => {
        const isScreenTrack = Boolean(
          (event.transceiver && (
            (pc._dwScreenVideoTransceiver && event.transceiver === pc._dwScreenVideoTransceiver) ||
            (pc._dwScreenAudioTransceiver && event.transceiver === pc._dwScreenAudioTransceiver) ||
            (pc._dwRemoteScreenVideoMid && event.transceiver.mid === pc._dwRemoteScreenVideoMid) ||
            (pc._dwRemoteScreenAudioMid && event.transceiver.mid === pc._dwRemoteScreenAudioMid) ||
            (pc._dwMicTransceiver && pc._dwCamTransceiver && event.transceiver !== pc._dwMicTransceiver && event.transceiver !== pc._dwCamTransceiver)
          )) ||
          (party.screenSharerId === member.id && (
            (party.screenVideoTrackId && event.track.id === party.screenVideoTrackId) ||
            (party.screenAudioTrackId && event.track.id === party.screenAudioTrackId) ||
            (party.screenStreamId && event.streams?.[0]?.id === party.screenStreamId)
          ))
        );
        if (isScreenTrack) {
          if (event.track.kind === "video") pc._dwScreenVideoTransceiver = event.transceiver;
          else if (event.track.kind === "audio") pc._dwScreenAudioTransceiver = event.transceiver;
          partyTuneReceiverLatency(event.receiver, true);
          const scStream = party.screenRemoteStream || new MediaStream();
          if (!scStream.getTracks().some(existing => existing.id === event.track.id)) scStream.addTrack(event.track);
          party.screenRemoteStream = scStream;
          event.track.onunmute = () => { partyAttachScreen(); partyStartScreenStats(); };
          event.track.onmute = () => { partyAttachScreen(); };
          event.track.onended = () => { partyAttachScreen(); };
          partyStartScreenStats();
          partyAttachScreen();
          return;
        }
        partyTuneReceiverLatency(event.receiver, false);
        const stream = party.remoteStreams.get(member.id) || new MediaStream();
        const incoming = event.streams[0]?.getTracks?.() || [];
        incoming.forEach(track => { if (!stream.getTracks().some(existing => existing.id === track.id)) stream.addTrack(track); });
        if (!stream.getTracks().some(existing => existing.id === event.track.id)) stream.addTrack(event.track);
        event.track.onunmute = () => { partySyncAudioSink(); partyAttachMedia(); partyStartSpeakerMonitor(); };
        event.track.onmute = () => { partySyncAudioSink(); partyAttachMedia(); };
        event.track.onended = () => { partySyncAudioSink(); partyAttachMedia(); };
        party.remoteStreams.set(member.id, stream);
        partySyncAudioSink();
        partyAttachMedia();
        if (!$("#partyLayer")?.hidden && !$(`[data-party-peer="${member.id}"]`)) partySyncTiles();
        else partyStartSpeakerMonitor();
      };
      pc.onsignalingstatechange = () => {
        if (pc.signalingState === "stable" && party.pendingRenegotiate.has(member.id)) {
          party.pendingRenegotiate.delete(member.id);
          void (async () => {
            const needsLocal = await partyAttachLocalTracks(pc, true);
            let needsScreen = false;
            if (party.screenSharerId === party.selfId && party.screenLocalVideo) {
              needsScreen = await partyAttachScreenTracks(pc);
            }
            if ((needsLocal || needsScreen) && pc.signalingState === "stable") {
              await partySendOffer(member.id, pc, false);
            }
          })();
        }
      };
      pc.onconnectionstatechange = () => {
        const st = pc.connectionState;
        if (st === "connected") {
          if (party.iceTimers.has(member.id)) { clearTimeout(party.iceTimers.get(member.id)); party.iceTimers.delete(member.id); }
          party.iceRetries.delete(member.id);
          partyDisableRelay(member.id);
          const connectedCount = [...party.peers.values()].filter(p => p.connectionState === "connected").length;
          partySetStatusText((party.media.audio || party.media.video) ? `HD call live · ${connectedCount + 1} connected` : `Call connected · ${connectedCount + 1} in room`);
          // Avoid concurrent duplicate setParameters() on the same pc: rebalance other peers separately
          void partyAttachLocalTracks(pc, false).then(needsOffer => {
            if (needsOffer && pc.signalingState === "stable") void partySendOffer(member.id, pc, false);
          });
          party.peers.forEach(other => { if (other !== pc && other.connectionState === "connected") void applyPartySenderQuality(other); });
          partySync({ type: "media-state", id: party.selfId, audio: party.media.audio, video: party.media.video });
          if (party.screenSharerId === party.selfId && party.screenLocalVideo && partyNeedsScreenSync(pc)) {
            void partySyncScreenToPeer(member.id, pc);
          }
        } else if (st === "failed" || st === "disconnected") {
          // Immediately activate Donut Launcher-style live relay when direct WebRTC fails or stalls
          if (st === "failed") {
            partyEnableRelay(member.id);
          } else if (!party.relayTimers.has(member.id)) {
            party.relayTimers.set(member.id, setTimeout(() => {
              party.relayTimers.delete(member.id);
              if (party.peers.get(member.id)?.connectionState !== "connected") partyEnableRelay(member.id);
            }, 2500));
          }
          const tries = party.iceRetries.get(member.id) || 0;
          const canRestart = party.selfId.localeCompare(member.id) < 0 || (st === "failed" && tries >= 1);
          if (tries < 4 && canRestart && !party.iceTimers.has(member.id)) {
            const waitMs = st === "failed" ? (tries === 0 ? 400 : Math.min(4000, tries * 1500)) : 2500;
            const tid = setTimeout(() => {
              party.iceTimers.delete(member.id);
              if (!party.peers.has(member.id) || pc.connectionState === "connected" || pc.connectionState === "closed") return;
              party.iceRetries.set(member.id, tries + 1);
              if (!party.relayPeers.has(member.id)) partySetStatusText("Reconnecting call…");
              void partySendOffer(member.id, pc, true);
            }, waitMs);
            party.iceTimers.set(member.id, tid);
          } else if (tries >= 4 && !party.relayPeers.has(member.id)) {
            partySetStatusText("Using live relay backup for mic, camera & screen share.");
          }
        }
      };
      // If direct WebRTC hasn't connected within 8.5 seconds (e.g. strict mobile/college NAT), start live relay automatically
      if (!party.relayTimers.has(member.id)) {
        party.relayTimers.set(member.id, setTimeout(() => {
          party.relayTimers.delete(member.id);
          const cur = party.peers.get(member.id);
          if (cur && cur.connectionState !== "connected" && cur.connectionState !== "closed") {
            partyEnableRelay(member.id);
          }
        }, 8500));
      }
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === "failed" && pc.connectionState !== "failed" && pc.connectionState !== "closed") {
          const tries = party.iceRetries.get(member.id) || 0;
          if (tries < 4 && !party.iceTimers.has(member.id)) {
            const tid = setTimeout(() => {
              party.iceTimers.delete(member.id);
              if (!party.peers.has(member.id) || pc.connectionState === "connected" || pc.connectionState === "closed") return;
              party.iceRetries.set(member.id, tries + 1);
              partySetStatusText("Reconnecting call…");
              void partySendOffer(member.id, pc, true);
            }, 500);
            party.iceTimers.set(member.id, tid);
          }
        }
      };
      pc.onicecandidate = event => { if (event.candidate) partySignal(member.id, { type: "ice", candidate: event.candidate.toJSON?.() || event.candidate }); };
      if (makeOffer && party.selfId.localeCompare(member.id) < 0) {
        await partySendOffer(member.id, pc, false);
        // If the remote peer missed our initial offer while subscribing, re-send it automatically
        setTimeout(() => {
          if (party.peers.get(member.id) === pc && !pc.remoteDescription && pc.signalingState === "have-local-offer") {
            const screenMeta = partyScreenMetaPayload(pc);
            const localSdp = pc.localDescription ? { type: pc.localDescription.type, sdp: pc.localDescription.sdp } : null;
            if (localSdp) partySignal(member.id, { type: "offer", sdp: localSdp, ...(screenMeta ? { screenMeta } : {}) });
          }
        }, 2200);
      }
    })();
    party.peerCreating.set(member.id, createPromise);
    try {
      await createPromise;
    } finally {
      if (party.peerCreating.get(member.id) === createPromise) party.peerCreating.delete(member.id);
    }
  }
  async function partySignalReceive(payload) {
    if (!payload || payload.to !== party.selfId || !payload.from) return;
    const data = payload.data;
    if (!data) return;
    let pc = party.peers.get(payload.from);
    // Queue early ICE candidates even if the remote offer hasn't created `pc` yet
    if (!pc && data.type === "ice" && data.candidate) {
      party.pendingIce.set(payload.from, [...(party.pendingIce.get(payload.from) || []), data.candidate]);
      return;
    }
    if (!pc && data.type === "offer") { await partyPeer({ id: payload.from }, false); pc = party.peers.get(payload.from); }
    if (!pc) return;
    try {
      if (data.type === "offer") {
        const polite = party.selfId.localeCompare(payload.from) > 0;
        const collision = party.makingOffer.has(payload.from) || pc.signalingState !== "stable";
        if (collision) {
          if (!polite) return;
          try { await pc.setLocalDescription({ type: "rollback" }); } catch {}
        }
        if (data.screenMeta && data.screenMeta.id) {
          if (data.screenMeta.videoMid) pc._dwRemoteScreenVideoMid = data.screenMeta.videoMid;
          if (data.screenMeta.audioMid) pc._dwRemoteScreenAudioMid = data.screenMeta.audioMid;
          if (data.screenMeta.streamId) pc._dwRemoteScreenStreamId = data.screenMeta.streamId;
        }
        await pc.setRemoteDescription(data.sdp);
        // Pin the first non-screen audio & video m-lines as mic & camera transceivers
        if (!pc._dwMicTransceiver) pc._dwMicTransceiver = pc.getTransceivers().find(tr => tr.receiver?.track?.kind === "audio" && (!data.screenMeta?.audioMid || tr.mid !== data.screenMeta.audioMid)) || null;
        if (!pc._dwCamTransceiver) pc._dwCamTransceiver = pc.getTransceivers().find(tr => tr.receiver?.track?.kind === "video" && (!data.screenMeta?.videoMid || tr.mid !== data.screenMeta.videoMid)) || null;
        if (data.screenMeta && data.screenMeta.id) {
          for (const tr of pc.getTransceivers()) {
            if (tr === pc._dwMicTransceiver || tr === pc._dwCamTransceiver) continue;
            if (data.screenMeta.videoMid && tr.mid === data.screenMeta.videoMid) pc._dwScreenVideoTransceiver = tr;
            if (data.screenMeta.audioMid && tr.mid === data.screenMeta.audioMid) pc._dwScreenAudioTransceiver = tr;
          }
          partyApplyScreenState(data.screenMeta, true);
        }
        // Bind answerer's live local tracks directly onto the negotiated remote m-lines (sendrecv)
        await partyAttachLocalTracks(pc, false);
        const queued = party.pendingIce.get(payload.from) || []; party.pendingIce.delete(payload.from);
        for (const candidate of queued) { try { await pc.addIceCandidate(candidate); } catch {} }
        const answer = await pc.createAnswer();
        const tuned = { type: answer.type, sdp: partyTuneScreenVideoSdp(preferHighQualityOpus(answer.sdp), pc) };
        try {
          await pc.setLocalDescription(tuned);
        } catch {
          await pc.setLocalDescription({ type: answer.type, sdp: preferHighQualityOpus(answer.sdp) });
        }
        const needsIceWait = !pc.remoteDescription || pc.connectionState !== "connected";
        if (needsIceWait) await partyWaitForIce(pc, 1500);
        if (!party.peers.has(payload.from) || pc.signalingState === "closed" || pc.localDescription?.type !== "answer") return;
        const localAns = { type: pc.localDescription.type, sdp: pc.localDescription.sdp };
        partySignal(payload.from, { type: "answer", sdp: localAns });
        partySync({ type: "media-state", id: party.selfId, audio: party.media.audio, video: party.media.video });
        if (party.screenSharerId === party.selfId && party.screenLocalVideo && pc.signalingState === "stable" && partyNeedsScreenSync(pc)) {
          void partySyncScreenToPeer(payload.from, pc);
        }
      } else if (data.type === "answer") {
        if (pc.signalingState !== "have-local-offer") return;
        await pc.setRemoteDescription(data.sdp);
        const queued = party.pendingIce.get(payload.from) || []; party.pendingIce.delete(payload.from);
        for (const candidate of queued) { try { await pc.addIceCandidate(candidate); } catch {} }
        await applyPartySenderQuality(pc);
      } else if (data.type === "ice" && data.candidate) {
        if (pc.remoteDescription) { try { await pc.addIceCandidate(data.candidate); } catch {} }
        else party.pendingIce.set(payload.from, [...(party.pendingIce.get(payload.from) || []), data.candidate]);
      }
    } catch (error) { console.warn("Watch party media signal failed", error); }
  }
  function partyPresenceSync() {
    const state = party.channel?.presenceState?.() || {};
    const members = Object.values(state).flat().map(entry => entry?.meta || entry).filter(entry => {
      if (!entry?.id) return false;
      const leftAt = party.leftPeers?.get(entry.id) || 0;
      if (leftAt && Date.now() - leftAt < 30000) return false;
      if (leftAt) party.leftPeers?.delete(entry.id);
      return true;
    });
    const prevIds = new Set(party.members.map(m => m.id));
    party.members = [...new Map(members.map(member => [member.id, member])).values()];
    const hasNewPeer = party.members.some(m => m.id !== party.selfId && !prevIds.has(m.id));
    party.members.forEach(member => { void partyPeer(member).catch(error => { console.warn("Watch party peer setup failed", error); partySetStatusText("Could not start the call connection in this browser."); }); });
    let removedAny = false;
    [...party.peers.keys()].forEach(id => {
      if (!party.members.some(member => member.id === id)) {
        removedAny = true;
        if (party.iceTimers.has(id)) { clearTimeout(party.iceTimers.get(id)); party.iceTimers.delete(id); }
        party.iceRetries.delete(id);
        party.pendingIce.delete(id);
        party.pendingRenegotiate.delete(id);
        party.peerMedia.delete(id);
        party.makingOffer.delete(id);
        party.readyPeers.delete(id);
        party.peerReadyEpoch.delete(id);
        party.peerLoading.delete(id);
        if (party.analysers.has(id)) { try { party.analysers.get(id)?.src?.disconnect?.(); } catch {} party.analysers.delete(id); }
        party.peers.get(id)?.close();
        party.peers.delete(id);
        party.peerCreating.delete(id);
        party.remoteStreams.delete(id);
        partyDisableRelay(id);
      }
    });
    if (removedAny) partySyncAudioSink();
    // Sync authoritative screen-share lock from presence so late joiners see who is sharing
    // and dropped sharers automatically release the lock.
    const presenceSharer = party.members.find(m => m.id && m.id !== party.selfId && m.sharing?.id === m.id);
    if (presenceSharer && (!party.screenSharerId || party.screenSharerId === presenceSharer.id)) {
      partyApplyScreenState(presenceSharer.sharing, true);
    } else if (party.screenSharerId && party.screenSharerId !== party.selfId) {
      const currentSharerMember = party.members.find(m => m.id === party.screenSharerId);
      if (!currentSharerMember || currentSharerMember.sharing === null) {
        partyClearScreenState();
      }
    }
    if (party.presencePrimed) {
      if (hasNewPeer) partyChime("join");
      else if (removedAny) partyChime("leave");
    } else if (party.members.length > 0) {
      party.presencePrimed = true;
    }
    if (hasNewPeer || removedAny) {
      partyRebalanceAllSenders();
      if (hasNewPeer && (party.media.audio || party.media.video)) {
        partySync({ type: "media-state", id: party.selfId, audio: party.media.audio, video: party.media.video });
      }
      if (hasNewPeer && party.screenSharerId === party.selfId && party.screenLocalVideo) {
        partySync({ type: "screen-start", ...partyScreenMetaPayload() });
      }
    }
    partyEnsureHeartbeat();
    if (party.id && !party.screenSharerId) {
      if (partyIsHost()) partyRemoveWaitingStage();
      else partyEnsureWaitingStage();
    }
    if (!$("#partyLayer")?.hidden && party.id) partySyncTiles();
  }
  async function partyToggleMedia(kind) {
    if (!party.channel || party.channelStatus !== "SUBSCRIBED") { partySetStatusText("Party connection is still starting. Try again in a moment."); return; }
    if (!navigator.mediaDevices?.getUserMedia) { partySetStatusText("This browser cannot access the microphone or camera."); return; }
    if (party.toggling.has(kind)) return;
    party.toggling.add(kind);
    partyUnlockRemoteAudio();
    try {
      const acquireTrack = async k => {
        const tiers = k === "video"
          ? [PARTY_VIDEO_CONSTRAINTS, { width: { ideal: 1280, max: 1280 }, height: { ideal: 720, max: 720 }, frameRate: { ideal: 60, max: 60 }, facingMode: "user" }, { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: "user" }, true]
          : [PARTY_AUDIO_CONSTRAINTS, { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, true];
        let lastErr = null;
        for (const c of tiers) {
          try { return await navigator.mediaDevices.getUserMedia({ [k]: c }); }
          catch (err) {
            lastErr = err;
            if (err?.name !== "OverconstrainedError" && err?.name !== "TypeError") throw err;
          }
        }
        throw lastErr;
      };
      if (!party.localStream) party.localStream = new MediaStream();
      party.localStream.getTracks().filter(tr => tr.kind === kind && tr.readyState === "ended").forEach(tr => party.localStream.removeTrack(tr));
      if (kind === "video" && party.media.video) {
        // Release camera hardware & upload bandwidth cleanly when turning video off (huge win on 3+ person calls)
        party.media.video = false;
        party.localStream.getVideoTracks().forEach(tr => { tr.stop(); party.localStream.removeTrack(tr); });
        for (const pc of party.peers.values()) {
          const tr = partyFindTransceiver(pc, "video");
          if (tr) { try { await tr.sender.replaceTrack(null); } catch {} }
        }
        partySync({ type: "media-state", id: party.selfId, audio: party.media.audio, video: false });
        partyChime("cam", true);
      } else {
        let reacquired = false;
        if (!party.localStream.getTracks().some(tr => tr.kind === kind && tr.readyState === "live")) {
          const extra = await acquireTrack(kind);
          extra.getTracks().forEach(tr => party.localStream.addTrack(tr));
          reacquired = true;
        }
        const track = party.localStream.getTracks().find(item => item.kind === kind && item.readyState === "live");
        if (track) {
          try { track.contentHint = kind === "video" ? "motion" : "speech"; } catch {}
          track.enabled = (kind === "video" || reacquired) ? true : !party.media[kind];
          party.media[kind] = track.enabled;
          partyChime(kind === "video" ? "cam" : "mic", !track.enabled);
          for (const [peerId, pc] of party.peers.entries()) {
            const needsOffer = await partyAttachLocalTracks(pc, Boolean(pc.remoteDescription));
            if (needsOffer) {
              if (pc.signalingState === "stable") void partySendOffer(peerId, pc, false);
              else party.pendingRenegotiate.add(peerId);
            }
          }
          partySync({ type: "media-state", id: party.selfId, audio: party.media.audio, video: party.media.video });
        }
      }
      const connectedCount = [...party.peers.values()].filter(pc => pc.connectionState === "connected").length;
      const relayCount = party.relayPeers.size;
      partySyncRelaySenders();
      partySetStatusText(party.members.length > 1 && !connectedCount && !relayCount ? "Device ready · connecting call with friends…" : ((party.media.audio || party.media.video) && (connectedCount || relayCount) ? `${connectedCount ? "HD call live" : "Live relay active"} · ${connectedCount + relayCount + 1} connected` : ""));
      // Update controls & tiles IN PLACE without destroying live remote <video> elements
      partySyncCallControls();
      partyUpdateMemberBadges();
      partyAttachMedia();
      partyStartSpeakerMonitor();
    } catch (error) {
      partySetStatusText(error?.name === "NotAllowedError" ? "Permission blocked. Allow camera and microphone for Donut Watch in browser settings." : error?.name === "NotFoundError" ? "No camera or microphone was found on this device." : error?.name === "NotReadableError" ? "Camera or microphone is already in use by another app." : `Could not start ${kind === "audio" ? "microphone" : "camera"}: ${error?.name || "browser error"}.`);
    } finally {
      party.toggling.delete(kind);
    }
  }
  function partyResolveItem(event) {
    if (event?.key) {
      const byK = findCatalogByItemKey(event.key);
      if (byK) return byK;
    }
    const numId = Number(event?.id || 0);
    return numId >= 0 ? byId(numId) : null;
  }
  function partyBroadcastState(type = "sync", forceReload = false, toPeerId = "") {
    if (!party.id || !party.channel || party.channelStatus !== "SUBSCRIBED") return;
    // When someone is screen sharing, do NOT tell other users to open the video player locally
    if (party.screenSharerId) return;
    const activeId = player.id !== null ? player.id : (party.itemId || 0);
    const x = byId(activeId);
    if (!x) return;
    if (forceReload && !toPeerId) {
      party.syncEpoch += 1;
      party.readyPeers.clear();
      party.peerReadyEpoch.clear();
      if (party.syncWaitTimer) { clearTimeout(party.syncWaitTimer); party.syncWaitTimer = 0; }
      const others = party.members.filter(m => m.id !== party.selfId);
      if (others.length > 0) {
        partySetStatusText(`Syncing friends… (0/${others.length} ready)`);
        party.syncWaitTimer = setTimeout(() => {
          party.syncWaitTimer = 0;
          if (partyIsHost()) {
            const count = Math.max(1, party.members.length);
            partySetStatusText(`Synced · ${count} watching`);
            setTimeout(() => { if (/^Synced ·/.test(party.mediaStatus || "")) partySetStatusText((party.media.audio || party.media.video) ? `HD call live · ${count} connected` : ""); }, 2600);
          }
        }, 10000);
      }
    }
    partySync({
      type,
      to: toPeerId || "",
      from: party.selfId,
      syncEpoch: party.syncEpoch,
      id: activeId,
      key: itemKey(x),
      ep: player.ep || 1,
      season: player.season || 1,
      serverIdx: player.activeServerIdx || 0,
      time: partyNowTime(),
      at: Date.now(),
      forceReload: Boolean(forceReload),
      playing: !party.playbackPaused && player.playing !== false
    });
  }
  function partyApply(event) {
    if (!event || !event.type) return;
    if (event.to && event.to !== party.selfId) return;
    // While watching someone else's screen share, never open or sync a duplicate local movie player
    if (party.screenSharerId && party.screenSharerId !== party.selfId) return;
    const targetItem = partyResolveItem(event);
    const targetId = targetItem ? targetItem.id : Number(event.id || 0);
    const targetEp = Math.max(1, Number(event.ep || 1));
    const targetSe = Math.max(1, Number(event.season || 1));
    const rawTime = Math.max(0, Math.floor(Number(event.time || 0)));
    const sentAt = Number(event.at || 0);
    const transitLag = (sentAt > 0 && event.playing !== false) ? Math.max(0, Math.min(8, Math.round((Date.now() - sentAt) / 1000))) : 0;
    const targetTime = rawTime + transitLag;
    const targetSrvIdx = Number.isInteger(event.serverIdx) ? Math.max(0, Number(event.serverIdx)) : null;

    if (event.type === "loading" && event.from) {
      party.peerLoading.set(event.from, true);
      party.readyPeers.delete(event.from);
      if (partyIsHost() && !player.loading) {
        const others = party.members.filter(m => m.id !== party.selfId);
        const readyCount = others.filter(m => party.readyPeers.has(m.id)).length;
        partySetStatusText(`Waiting for friends to load… (${readyCount}/${others.length} ready)`);
      }
      return;
    }
    if (event.type === "ready" && event.from) {
      const evEpoch = Number(event.syncEpoch || 0);
      if (party.syncEpoch > 0 && evEpoch > 0 && evEpoch < party.syncEpoch) return;
      party.peerLoading.set(event.from, false);
      party.readyPeers.add(event.from);
      if (evEpoch > 0) party.peerReadyEpoch.set(event.from, evEpoch);
      if (partyIsHost()) {
        const others = party.members.filter(m => m.id !== party.selfId);
        const readyCount = others.filter(m => party.syncEpoch > 0 ? (party.peerReadyEpoch.get(m.id) === party.syncEpoch || party.readyPeers.has(m.id)) : party.readyPeers.has(m.id)).length;
        const allReady = others.length > 0 && readyCount >= others.length;
        if (allReady && !player.loading) {
          if (party.syncWaitTimer) { clearTimeout(party.syncWaitTimer); party.syncWaitTimer = 0; }
          partyBroadcastState("play", false);
          partySetStatusText(`All ${others.length + 1} friends synced · watching together`);
          setTimeout(() => { if (/All \d+ friends synced/.test(party.mediaStatus || "")) partySetStatusText((party.media.audio || party.media.video) ? `HD call live · ${others.length + 1} connected` : ""); }, 2600);
        } else if (others.length > 0) {
          partySetStatusText(`Waiting for friends to load… (${readyCount}/${others.length} ready)`);
        }
      }
      return;
    }
    if (event.type === "play" || event.type === "sync") {
      // Guests never auto-open a duplicate local movie player — they only watch the screen share
      if (!partyIsHost()) {
        if (player.id !== null || $("#overlay")?.classList.contains("open")) {
          try { closeOverlay(); } catch {}
        }
        partyEnsureWaitingStage();
        return;
      }
      if (!targetItem) return;
      if (!partyIsHost() && Number(event.syncEpoch || 0) > party.syncEpoch) party.syncEpoch = Number(event.syncEpoch);
      const mismatch = targetId !== player.id || targetEp !== Number(player.ep || 1) || targetSe !== Number(player.season || 1);
      if (mismatch) {
        if ((event.type === "play" || event.forceReload) && getSignedInUserId()) {
          void openPlayer(targetId, targetEp, 0, targetSe, targetTime, targetSrvIdx);
        } else if (event.type === "sync" && player.id === null && getSignedInUserId() && !partyIsHost() && !party.autoOpenedOnce) {
          party.autoOpenedOnce = true;
          void openPlayer(targetId, targetEp, 0, targetSe, targetTime, targetSrvIdx);
        }
      } else {
        const srvMismatch = targetSrvIdx !== null && targetSrvIdx < player.servers.length && targetSrvIdx !== player.activeServerIdx;
        const drift = Math.abs(targetTime - partyNowTime());
        if (event.forceReload || (srvMismatch && event.type === "play") || (!player.loading && drift > 25)) {
          partySetTime(targetTime);
          if (targetSrvIdx !== null && targetSrvIdx < player.servers.length) {
            player.activeServerIdx = targetSrvIdx;
            player.embedUrl = player.servers[targetSrvIdx]?.url || player.embedUrl;
          }
          if (typeof event.playing === "boolean") player.playing = event.playing;
          updateLocalPlayerUI();
          if (player.embedUrl) renderPlayerShell(targetItem, { title: "Synced", body: "" });
        } else if (drift > 4 && !player.loading) {
          // Sub-second anchor align without destroying an active iframe
          partySetTime(targetTime);
          updateLocalPlayerUI();
        }
      }
    } else if (!partyIsHost()) {
      return;
    } else if (event.type === "seek" && targetId === player.id) {
      partySetTime(targetTime);
      updateLocalPlayerUI();
    } else if (event.type === "pause" && targetId === player.id) {
      partySetTime(rawTime);
      player.playing = false;
      clearInterval(player.timer);
      updateLocalPlayerUI();
    } else if (event.type === "resume" && targetId === player.id) {
      if (!player.playing) { partySetTime(targetTime); player.playing = true; clearInterval(player.timer); player.timer = setInterval(() => { partySetTime(player.t + 1); updateLocalPlayerUI(); }, 1000); }
    }
  }
  function partyRemovePeer(id, playChime = false) {
    if (!id || id === party.selfId) return;
    const existed = party.peers.has(id) || party.members.some(m => m.id === id);
    party.members = party.members.filter(m => m.id !== id);
    if (party.iceTimers.has(id)) { clearTimeout(party.iceTimers.get(id)); party.iceTimers.delete(id); }
    party.iceRetries.delete(id);
    party.pendingIce.delete(id);
    party.pendingRenegotiate.delete(id);
    party.peerMedia.delete(id);
    party.makingOffer.delete(id);
    party.readyPeers.delete(id);
    party.peerReadyEpoch.delete(id);
    party.peerLoading.delete(id);
    party.peerSeenAt?.delete(id);
    if (!party.leftPeers) party.leftPeers = new Map();
    party.leftPeers.set(id, Date.now());
    if (party.analysers.has(id)) { try { party.analysers.get(id)?.src?.disconnect?.(); } catch {} party.analysers.delete(id); }
    const pc = party.peers.get(id);
    if (pc) { try { pc.close(); } catch {} party.peers.delete(id); }
    party.peerCreating.delete(id);
    party.remoteStreams.delete(id);
    partyDisableRelay(id);
    if (party.screenSharerId === id) partyClearScreenState();
    partySyncAudioSink();
    if (!$("#partyLayer")?.hidden && party.id) partySyncTiles();
    if (existed && playChime && party.presencePrimed) partyChime("leave");
  }
  function partyLeaveNow() {
    if (!party.id || party.leaving) return;
    party.leaving = true;
    partyRemoveWaitingStage();
    try {
      if (party.screenLocalVideo || party.screenLocalStream) partyStopLocalScreenShare("leave", true);
    } catch {}
    try {
      if (party.channel && party.selfId) {
        void party.channel.send({ type: "broadcast", event: "party", payload: { type: "peer-leave", id: party.selfId } });
      }
    } catch {}
    try { party.channel?.untrack?.(); } catch {}
    try { party.channel?.unsubscribe?.(); } catch {}
    try { if (party.hbTimer) { clearInterval(party.hbTimer); party.hbTimer = 0; } } catch {}
    party.peers.forEach(pc => { try { pc.close(); } catch {} });
    party.peerCreating.clear();
    partyStopAllRelay();
    party.localStream?.getTracks().forEach(tr => { try { tr.stop(); } catch {} });
  }
  function partyJoinRoom(id, host, itemId, itemKeyHint = "") {
    party.leaving = false;
    if (!party.peerSeenAt) party.peerSeenAt = new Map();
    else party.peerSeenAt.clear();
    if (!party.leftPeers) party.leftPeers = new Map();
    else party.leftPeers.clear();
    if (party.hbTimer) { clearInterval(party.hbTimer); party.hbTimer = 0; }
    party.id = id;
    party.host = host;
    const resolvedHint = itemKeyHint ? findCatalogByItemKey(itemKeyHint) : null;
    party.itemKey = itemKeyHint || "";
    party.itemId = resolvedHint ? resolvedHint.id : Number(itemId || new URLSearchParams(location.search).get("partyItem") || 0);
    if (!party.itemKey && party.itemId && byId(party.itemId)) party.itemKey = itemKey(byId(party.itemId));
    party.readyPeers.clear();
    party.peerReadyEpoch.clear();
    party.peerLoading.clear();
    party.syncEpoch = 0;
    party.joinedAt = Date.now();
    party.presencePrimed = false;
    void partyLoadIceServers(true);
    partyChime("join");
    history.replaceState({}, "", partyRoomUrl());
    try {
      const client = window.DonutAccount?.getClient?.();
      if (client?.channel) {
        party.channel = client.channel(`watch-party:${id}`, { config: { broadcast: { self: false } } });
        party.selfId = `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
        party.channel.on("broadcast", { event: "party" }, ({ payload }) => {
          if (payload?.from || payload?.id) {
            const seenId = payload.from || payload.id;
            if (seenId !== party.selfId) {
              party.peerSeenAt?.set(seenId, Date.now());
              if (payload?.type !== "peer-leave") party.leftPeers?.delete(seenId);
            }
          }
          if (payload?.type === "chat") { party.messages.push(payload); partyAppendChat(payload); }
          else if (payload?.type === "peer-leave" && payload.id) { partyRemovePeer(payload.id, true); }
          else if (payload?.type === "hb" && payload.id) { /* timestamp recorded above */ }
          else if (payload?.type === "media-state" && payload.id) { party.peerMedia.set(payload.id, { audio: Boolean(payload.audio), video: Boolean(payload.video) }); partyUpdateMemberBadges(); partyAttachMedia(); }
          else if (payload?.type === "screen-start" && payload.id) { partyApplyScreenState(payload); }
          else if (payload?.type === "screen-layout" && payload.id && payload.id === party.screenSharerId) {
            if (typeof payload.sbRatio === "number" && Number.isFinite(payload.sbRatio)) {
              party.screenSbRatio = Math.min(0.45, Math.max(0, payload.sbRatio));
              partyApplyScreenCrop();
            }
          }
          else if (payload?.type === "screen-stop") {
            // Only the active sharer is allowed to stop their own screen share
            const senderId = payload.by || payload.id;
            if (!party.screenSharerId || senderId !== party.screenSharerId) return;
            if (party.screenSharerId !== party.selfId) {
              partyChime("screen", true);
              partyClearScreenState();
            }
          }
          else if (payload?.type === "request-sync" && partyIsHost()) {
            // Reply ONLY to the peer who requested sync so 3+ friends already watching aren't disturbed
            partyBroadcastState("play", false, payload.from || "");
          }
          else partyApply(payload);
        });
        party.channel.on("broadcast", { event: "signal" }, ({ payload }) => { void partySignalReceive(payload); });
        party.channel.on("presence", { event: "sync" }, partyPresenceSync);
        party.channel.subscribe(async status => {
          party.channelStatus = status;
          if (status === "SUBSCRIBED") {
            try { await party.channel.track({ id: party.selfId, name: partyName(), host: party.host, joinedAt: party.joinedAt }); } catch (error) { console.warn("Watch party presence failed", error); }
            partyPresenceSync();
            partyEnsureHeartbeat();
            if (!partyIsHost()) partySync({ type: "request-sync", from: party.selfId });
            if (!party.hbTimer) {
              party.hbTimer = setInterval(() => {
                if (!party.id || !party.channel || party.channelStatus !== "SUBSCRIBED") return;
                partySync({ type: "hb", id: party.selfId });
                // Auto-remove force-killed mobile/desktop peers whose WebRTC link is dead and missed heartbeats
                const now = Date.now();
                for (const [peerId, pc] of [...party.peers.entries()]) {
                  const last = party.peerSeenAt?.get(peerId) || party.joinedAt;
                  if (now - last > 20000 && ["failed", "disconnected", "closed"].includes(pc.connectionState)) {
                    partyRemovePeer(peerId, true);
                  }
                }
              }, 5000);
            }
          }
          else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) { party.channelStatus = "unavailable"; partySetStatusText(`Realtime channel ${status.toLowerCase().replaceAll("_", " ")}.`); }
        });
        partyStartRelayChannel(id);
      }
    } catch { party.channel = null; party.channelStatus = "unavailable"; }
    if (!party.channel) party.channelStatus = "unavailable";
    partyRender(); $("#partyLayer").hidden = false; partyPlace(); partySetExpanded(true);
    // Host opens partyItem locally to share it. Guests stay on the translucent waiting screen
    // until the host (or someone in the room) starts screen sharing.
    if (host && (party.itemId || resolvedHint)) {
      const target = resolvedHint || byId(party.itemId);
      if (target) {
        void openPlayer(target.id, 1, 0, 1, 0);
        partyBroadcastState("play", false);
      }
    } else if (!host) {
      partySetDocked(true);
      partyEnsureWaitingStage();
    }
  }

  function trackWatchActive() {
    if (!getSignedInUserId()) return;
    const isMob = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || innerWidth <= 760;
    void window.DonutAccount?.trackApp?.("watch", isMob ? "mobile-web" : "web", "active", "1.0");
  }

  function itemKey(x) {
    if (x.aid) return `aid:${x.aid}`;
    if (x.cmId) return `cm:${x.cmId}`;
    if (x.sportId) return `sp:${x.sportId}`;
    if (x.tmdb) return `tmdb:${x.tmdbType || "movie"}:${x.tmdb}`;
    return `t:${x.section}:${x.t}`;
  }

  function findCatalogByItemKey(key) {
    if (!key) return null;
    if (key.startsWith("aid:")) {
      const aid = Number(key.slice(4));
      return CATALOG.find(x => x.aid === aid) || null;
    }
    if (key.startsWith("cm:")) {
      const cid = key.slice(3);
      return CATALOG.find(x => x.cmId === cid) || null;
    }
    if (key.startsWith("sp:")) {
      const sid = key.slice(3);
      return CATALOG.find(x => x.sportId === sid) || null;
    }
    if (key.startsWith("tmdb:")) {
      const parts = key.split(":");
      const tt = parts[1] || "movie";
      const tmdb = Number(parts[2] || 0);
      return CATALOG.find(x => x.tmdb === tmdb && (x.tmdbType || "movie") === tt) || null;
    }
    if (key.startsWith("t:")) {
      const rest = key.slice(2);
      const colon = rest.indexOf(":");
      const sec = colon > -1 ? rest.slice(0, colon) : "";
      const title = colon > -1 ? rest.slice(colon + 1) : rest;
      return CATALOG.find(x => x.section === sec && x.t === title) || null;
    }
    return null;
  }

  function getSavedProgress(id) {
    if (!getSignedInUserId()) return null;
    return state.continueWatching.find(c => c.id === id) || null;
  }

  let toastTimer = null;
  function toast(msg) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function normalizeCinemaItem(raw, idx, section = "Cinema") {
    if (!raw) return null;
    const isCartoon = section === "Cartoons";
    const title = raw.n || raw.t || "Untitled";
    const tmdbType = raw.tmdbType === "tv" ? "tv" : "movie";
    const seasonsArr = Array.isArray(raw.seasons)
      ? raw.seasons.map(s => ({ se: Number(s.se), ep: Number(s.ep) })).filter(s => s.se > 0 && s.ep > 0)
      : [];
    const sCount = tmdbType === "tv" ? Math.max(1, seasonsArr.length || Number(raw.seasons) || 1) : 0;
    const epTotal = Number(raw.e || raw.n || (tmdbType === "tv" ? seasonsArr.reduce((a, s) => a + s.ep, 0) : 1)) || 1;
    const words = title.replace(/[^a-z0-9\s]/gi, " ").trim().split(/\s+/).filter(Boolean);
    const gl = raw.gl || (words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : (words[0] || "DW").slice(0, 2).toUpperCase());
    return {
      ...(raw.id ? { extId: String(raw.id) } : {}),
      tmdb: raw.tmdb,
      tmdbType,
      ...(raw.imdb ? { imdb: raw.imdb } : {}),
      ...(raw.isCam ? { isCam: true } : {}),
      ...(raw.camUrl ? { camUrl: raw.camUrl } : {}),
      ...(raw.camLabel ? { camLabel: raw.camLabel } : {}),
      t: title,
      y: Number(raw.y || 2024),
      k: tmdbType === "tv" ? "Series" : "Movie",
      type: tmdbType === "tv" ? (isCartoon ? "Cartoon Series" : "Web Series") : "Movie",
      section,
      sub: raw.sub || (isCartoon ? (tmdbType === "tv" ? "Cartoon Series" : "Cartoon Movies") : (tmdbType === "tv" ? "Web Series" : "Hollywood")),
      e: tmdbType === "tv" ? `${sCount} Season${sCount > 1 ? "s" : ""} · ${epTotal} Episodes` : "Movie",
      n: epTotal,
      seasons: sCount,
      seasonsList: seasonsArr,
      lang: raw.lang || "en",
      s: Number(raw.s || 7.5),
      a: raw.a || (isCartoon ? "7+" : (tmdbType === "tv" ? "16+" : "13+")),
      g: Array.isArray(raw.g) && raw.g.length ? raw.g : (isCartoon ? ["Family"] : ["Drama"]),
      poster: raw.p || raw.poster || "",
      art: raw.backdrop || raw.art || raw.p || "",
      ...(raw.logo ? { logo: raw.logo } : {}),
      d: raw.d || `${title} (${raw.y || ""}) on Donut Watch.`,
      c: raw.c || CINEMA_PALETTES[idx % CINEMA_PALETTES.length],
      gl,
      tag: idx < 24 ? "trending" : (Number(raw.y) >= 2025 ? "new" : "")
    };
  }

  function formatSportTime(ms) {
    if (!ms) return "Live Event";
    try {
      return new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
    } catch {
      return "Live Event";
    }
  }

  function videoQualityRank(source) {
    const label = `${source?.name || ""} ${source?.type || ""} ${source?.quality || ""} ${source?.resolution || ""}`.toLowerCase();
    if (/\b(4k|2160p|uhd)\b/.test(label)) return 0;
    if (/\b(1440p|2k|1080p|fhd|full hd)\b/.test(label)) return 1;
    if (/\b(720p|hd)\b/.test(label)) return 2;
    if (/\b(sd|480p|360p|low)\b/.test(label)) return 4;
    return 3;
  }
  function normalizeSportItem(raw, idx, base) {
    if (!raw || !raw.title) return null;
    const sources = Array.isArray(raw.sources)
      ? raw.sources.filter(s => s?.embedUrl && /^https?:\/\//i.test(s.embedUrl))
      : [];
    if (!sources.length) return null;
    const now = Date.now();
    const start = Number(raw.date) || 0;
    const end = Number(raw.ends_at) || (start ? start + 150 * 60 * 1000 : now + 150 * 60 * 1000);
    if (end && now - end >= 180 * 60 * 1000) return null;
    const isLive = start > 0 && now >= start && now < end;
    const statusLabel = isLive ? "LIVE NOW" : (now >= end ? "FINAL" : formatSportTime(start));
    const cat = SPORT_CAT_NAMES[raw.category] || "Other";
    const league = String(raw.league_name || raw.league?.name || raw.tag || cat).trim();
    const fullImg = p => !p ? "" : (/^https?:\/\//i.test(p) ? p : `${base}${p.startsWith("/") ? "" : "/"}${p}`);
    const poster = fullImg(raw.poster || raw.league_logo || raw.league?.logo || "");
    const title = String(raw.title).trim();
    const venue = raw.venue?.name ? `${raw.venue.name}${raw.venue.city ? `, ${raw.venue.city}` : ""}` : "";
    const sportServers = [...sources].sort((a, b) => videoQualityRank(a) - videoQualityRank(b)).map((s, i) => ({
      type: s.name && /\bsd\b/i.test(s.name) ? "SD" : (isLive ? "LIVE" : "HD"),
      name: s.name || `Stream ${i + 1}`,
      url: s.embedUrl,
      lang: "Live"
    }));
    const words = title.replace(/[^a-z0-9\s]/gi, " ").trim().split(/\s+/).filter(Boolean);
    const gl = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : "SP";
    const genres = [...new Set([isLive ? "Live" : "Upcoming", cat, league].filter(Boolean))];
    const homeObj = raw.teams?.home ? { name: String(raw.teams.home.name || "").trim(), badge: fullImg(raw.teams.home.badge || "") } : null;
    const awayObj = raw.teams?.away ? { name: String(raw.teams.away.name || "").trim(), badge: fullImg(raw.teams.away.badge || "") } : null;
    return {
      sportId: String(raw.id || idx),
      sportCat: String(raw.category || "").toLowerCase(),
      leagueId: String(raw.league_id || raw.league?.id || "").toLowerCase(),
      teams: (homeObj || awayObj) ? { home: homeObj, away: awayObj } : null,
      scores: raw.scores || null,
      odds: raw.odds || null,
      rawStatus: String(raw.status || ""),
      isSport: true,
      isLive,
      statusLabel,
      sportStatus: isLive ? "live" : (now >= end ? "finished" : "upcoming"),
      league,
      venue,
      sportServers,
      t: title,
      y: start ? new Date(start).getFullYear() : new Date().getFullYear(),
      k: "Live",
      type: "Live Sport",
      section: "Sports",
      sub: cat,
      e: isLive ? "LIVE" : statusLabel,
      n: sportServers.length,
      s: raw.popular ? 9.2 : (isLive ? 9.0 : 8.5),
      a: "LIVE",
      g: genres,
      poster,
      art: poster || "watch-hero-sports.jpg",
      d: "",
      c: isLive ? ["#450a0a", "#dc2626"] : CINEMA_PALETTES[idx % CINEMA_PALETTES.length],
      gl,
      tag: isLive ? "live" : (raw.popular ? "trending" : "")
    };
  }

  function relativeHighlightAge(ts) {
    const hrs = Math.max(0, Math.floor((Date.now() - Number(ts || 0)) / 3600000));
    if (hrs < 2) return "Just added";
    if (hrs < 24) return "Today";
    const days = Math.floor(hrs / 24);
    return days === 1 ? "1d ago" : `${days}d ago`;
  }

  function normalizeHighlightItem(raw, idx) {
    if (!raw?.id || !raw?.url || !raw?.t) return null;
    const age = relativeHighlightAge(raw.ts);
    const ch = String(raw.ch || "Official").trim();
    const cat = String(raw.cat || "Highlights").trim();
    const thumb = raw.p || `https://i.ytimg.com/vi/${raw.id}/hqdefault.jpg`;
    return {
      sportId: `hl-${raw.id}`,
      isSport: true,
      isHighlight: true,
      isLive: false,
      statusLabel: age,
      sportStatus: "highlights",
      league: ch,
      venue: `${ch} Official Highlights`,
      sportServers: [{ type: "YT · HD", name: `${ch} · Official YouTube`, url: raw.url, lang: "Official" }],
      t: String(raw.t).trim(),
      y: raw.pub ? Number(raw.pub.slice(0, 4)) : new Date().getFullYear(),
      k: "Highlights",
      type: "Match Highlights",
      section: "Sports",
      sub: "Highlights",
      e: age,
      n: 1,
      s: 9.1,
      a: "HD",
      g: [...new Set(["Highlights", cat, ch].filter(Boolean))],
      poster: thumb,
      art: thumb,
      d: "",
      c: CINEMA_PALETTES[idx % CINEMA_PALETTES.length],
      gl: "HL",
      tag: idx < 6 ? "new" : ""
    };
  }

  function parseF1SourceTxt(txt) {
    const out = [];
    for (const line of String(txt || "").split(/\r?\n/)) {
      const parts = line.split("|").map(s => s.trim());
      if (parts.length < 3) continue;
      const [name, slug, url] = parts;
      if (!/^https?:\/\//i.test(url)) continue;
      try {
        if (DEAD_F1_HOSTS_RX.test(new URL(url).hostname)) continue;
      } catch {
        continue;
      }
      out.push({ name: name || slug, url });
    }
    return out;
  }

  function findActiveF1Session(sessions) {
    const now = Date.now();
    return (sessions || []).find(s => s?.start && s?.end && now >= s.start - F1_LIVE_BUFFER_MS && now <= s.end + F1_LIVE_BUFFER_MS) || null;
  }

  function findNextF1Session(sessions) {
    const now = Date.now();
    return (sessions || []).find(s => s?.start && s.start > now) || null;
  }

  async function fetchWithTimeout(url, opts, timeoutMs) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tm = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
    try {
      return await fetch(url, controller ? { ...opts, signal: controller.signal } : opts);
    } finally {
      if (tm) clearTimeout(tm);
    }
  }

  async function fetchLiveF1Streams(fallbackStreams) {
    try {
      const res = await fetchWithTimeout(F1_SOURCE_URL, { cache: "no-store" }, 7000);
      if (res.ok) {
        const parsed = parseF1SourceTxt(await res.text());
        if (parsed.length) return parsed;
      }
    } catch {}
    return Array.isArray(fallbackStreams) ? fallbackStreams : [];
  }

  async function fetchOpenF1Sessions(fallbackSessions) {
    try {
      const yr = new Date().getUTCFullYear();
      const res = await fetchWithTimeout(`https://api.openf1.org/v1/sessions?year=${yr}`, { cache: "no-store" }, 7000);
      if (res.ok) {
        const arr = await res.json();
        const mapped = (Array.isArray(arr) ? arr : []).map(s => {
          const start = Date.parse(s.date_start || "");
          const end = Date.parse(s.date_end || "");
          if (!start || !end) return null;
          return {
            name: String(s.session_name || s.session_type || "Session").trim(),
            loc: String(s.location || s.country_name || "Grand Prix").trim(),
            circuit: String(s.circuit_short_name || "").trim(),
            start,
            end
          };
        }).filter(Boolean).sort((a, b) => a.start - b.start);
        if (mapped.length) return mapped;
      }
    } catch {}
    return Array.isArray(fallbackSessions) ? fallbackSessions : [];
  }

  function buildF1Items(f1Sessions, f1LiveStreams, f1Replays) {
    const active = findActiveF1Session(f1Sessions);
    const items = [];
    if (active && f1LiveStreams.length) {
      const servers = [...f1LiveStreams].sort((a, b) => {
        const sa = shouldSandboxEmbed(a.url) ? 0 : 1;
        const sb = shouldSandboxEmbed(b.url) ? 0 : 1;
        return sa !== sb ? sa - sb : videoQualityRank(a) - videoQualityRank(b);
      }).map((s, i) => ({
        type: /4k|uhd/i.test(s.name) ? "4K" : (/hd/i.test(s.name) ? "HD" : "LIVE"),
        name: s.name || `Stream ${i + 1}`,
        url: s.url,
        lang: "Live"
      }));
      items.push({
        sportId: `f1-live-${active.start}`,
        isSport: true,
        isF1: true,
        isLive: true,
        statusLabel: "LIVE NOW",
        sportStatus: "live",
        league: "Formula 1",
        venue: active.circuit || active.loc || "",
        sportServers: servers,
        t: `${active.loc || "Formula 1"} · ${active.name || "Live"}`,
        y: new Date(active.start).getFullYear(),
        k: "Live",
        type: "Live Sport",
        section: "Sports",
        sub: "F1",
        e: "LIVE",
        n: servers.length,
        s: 9.4,
        a: "LIVE",
        g: ["Live", "F1", "Formula 1"],
        poster: "watch-hero-sports.jpg",
        art: "watch-hero-sports.jpg",
        d: "",
        c: ["#450a0a", "#dc2626"],
        gl: "F1",
        tag: "live"
      });
    }
    // When F1 is NOT live: replays appear in F1 tab AND Highlights tab.
    // When F1 IS live: replays are removed from F1 tab (live stream takes its place) and kept in Highlights tab.
    for (let i = 0; i < (f1Replays || []).length; i++) {
      const r = f1Replays[i];
      if (!r?.id || !r?.url || !r?.t) continue;
      const thumb = r.p || `https://i.ytimg.com/vi/${r.id}/hqdefault.jpg`;
      items.push({
        sportId: `hl-${r.id}`,
        isSport: true,
        isF1: true,
        isF1Replay: true,
        isHighlight: Boolean(active),
        isLive: false,
        statusLabel: "Replay",
        sportStatus: active ? "highlights" : "f1",
        league: "Formula 1",
        venue: "",
        sportServers: [{ type: "YT · HD", name: "YouTube Replay", url: r.url, lang: "Official" }],
        t: String(r.t).trim(),
        y: r.pub ? Number(r.pub.slice(0, 4)) : new Date().getFullYear(),
        k: "Replay",
        type: "F1 Replay",
        section: "Sports",
        sub: active ? "Highlights" : "F1",
        e: "Replay",
        n: 1,
        s: 9.2,
        a: "HD",
        g: active ? ["Highlights", "F1", "Formula 1"] : ["F1", "Formula 1"],
        poster: thumb,
        art: thumb,
        d: "",
        c: ["#450a0a", "#ef4444"],
        gl: "F1",
        tag: i < 3 ? "new" : ""
      });
    }
    return { items, active, next: findNextF1Session(f1Sessions) };
  }

  async function fetchLiveSports() {
    for (const base of SPORTS_API_BASES) {
      try {
        const res = await fetchWithTimeout(`${base}/api/matches/all`, { cache: "no-store" }, 9000);
        if (!res.ok) continue;
        const data = await res.json();
        if (Array.isArray(data) && data.length) {
          return data.map((m, i) => normalizeSportItem(m, i, base)).filter(Boolean);
        }
      } catch {}
    }
    return [];
  }

  function normalizeComicItem(raw, idx) {
    if (!raw?.cmId || !raw?.t || !raw?.url) return null;
    const isManga = raw.sub === "Manga";
    const title = String(raw.t).trim();
    const words = title.replace(/[^a-z0-9\s]/gi, " ").trim().split(/\s+/).filter(Boolean);
    const gl = words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : title.slice(0, 2).toUpperCase();
    return {
      cmId: raw.cmId,
      isComic: true,
      isManga,
      readUrl: raw.url,
      comicSource: raw.source || (isManga ? "weebcentral" : "readcomicsonline"),
      embed: raw.embed !== false,
      chapters: Array.isArray(raw.chapters) && raw.chapters.length ? raw.chapters : null,
      pub: raw.pub || "",
      t: title,
      y: Number(raw.y || 2024),
      k: "Movie",
      type: isManga ? "Manga" : "Comics",
      section: "Comics & Manga",
      sub: isManga ? "Manga" : "Comics",
      e: raw.e || (isManga ? "Manga Series" : "Comics"),
      n: Number(raw.n || 0),
      s: Number(raw.s || 8.5),
      a: raw.a || "13+",
      g: Array.isArray(raw.g) && raw.g.length ? raw.g : [isManga ? "Manga" : "Comics"],
      poster: raw.p || "",
      art: raw.art || raw.p || "watch-hero-comics.jpg",
      d: raw.d || "",
      c: CINEMA_PALETTES[idx % CINEMA_PALETTES.length],
      gl,
      tag: raw.tag || ""
    };
  }

  function buildCatalog(animeItems, cinemaItems, cartoonItems, sportItems, comicItems) {
    const anime = (animeItems && animeItems.length ? animeItems : FALLBACK_ANIME).map(x => ({
      ...x,
      type: x.k === "Movie" ? "Movie" : "Anime",
      section: "Anime"
    }));
    const cinema = (cinemaItems && cinemaItems.length)
      ? cinemaItems.map((x, i) => normalizeCinemaItem(x, i, "Cinema")).filter(Boolean)
      : CINEMA_MOVIES.concat(CINEMA_SERIES);
    const cartoons = (cartoonItems && cartoonItems.length)
      ? cartoonItems.map((x, i) => normalizeCinemaItem(x, i, "Cartoons")).filter(Boolean)
      : [];
    const sports = Array.isArray(sportItems) ? sportItems : [];
    const comics = Array.isArray(comicItems) ? comicItems.map((x, i) => normalizeComicItem(x, i)).filter(Boolean) : [];
    CATALOG = anime.concat(comics, cinema, cartoons, sports);
    CATALOG.forEach((x, i) => { x.id = i; });
    window.DonutWatchAPI = {
      getCatalog: () => CATALOG,
      openDetail: (id) => {
        const x = byId(Number(id));
        if (!x) return false;
        if (x.section && x.section !== state.section) setSection(x.section);
        openDetail(x.id, false);
        return true;
      },
      openPlayer: (id) => {
        const x = byId(Number(id));
        if (!x) return false;
        if (x.section && x.section !== state.section) setSection(x.section);
        openPlayer(x.id, 1, 0, 1, 0);
        return true;
      }
    };
  }

  function comicLeftLabel(x, c) {
    const curEp = Math.max(1, Number(c?.ep || 1));
    const m = x?.cmId ? (comicManifestCache.get(x.cmId) || (x.chapters ? normalizeComicManifest(x.cmId, { chapters: x.chapters }) : null)) : null;
    if (m?.chapters?.length) {
      const idx = m.chapters.findIndex(ch => ch.num === curEp);
      const remCh = idx >= 0 ? Math.max(0, m.chapters.length - idx - 1) : Math.max(0, m.chapters.length - curEp);
      return remCh > 0 ? `${remCh} ch left` : "Last chapter";
    }
    const totalCh = Number(x?.n || 0);
    if (totalCh > 0) {
      const rem = Math.max(0, totalCh - curEp);
      return rem > 0 ? `${rem} ch left` : "Up to date";
    }
    return "Ongoing";
  }

  function rLeft(c) {
    const x = byId(c.id);
    if (x?.isComic) return comicLeftLabel(x, c);
    if (c.left) return c.left;
    const leftMin = Math.max(1, Math.round(((c.dur || 1440) - (c.t || 0)) / 60));
    return leftMin >= 60 ? `${Math.floor(leftMin / 60)}h ${leftMin % 60}m left` : `${leftMin}m left`;
  }

  function serializeCW(list) {
    return list.map(c => {
      const x = byId(c.id);
      if (!x) return null;
      return {
        k: itemKey(x),
        ep: c.ep || 1,
        season: c.season || 1,
        t: Math.max(0, Math.floor(c.t || 0)),
        dur: Math.max(60, Math.floor(c.dur || 1440)),
        pct: c.pct || 1,
        left: rLeft(c),
        at: Number(c.at || Date.now()),
        sec: x.section,
        title: x.t,
        img: x.art || x.poster || "",
        isMovie: x.type === "Movie"
      };
    }).filter(Boolean).slice(0, 20);
  }

  function hydrateCW(rawList) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const out = [];
    for (const r of rawList) {
      const x = r?.k ? findCatalogByItemKey(r.k) : (Number.isInteger(r?.id) ? byId(r.id) : null);
      if (!x || seen.has(x.id)) continue;
      seen.add(x.id);
      out.push({
        id: x.id,
        ep: Number(r.ep || 1),
        season: Number(r.season || 1),
        t: Math.max(0, Math.floor(Number(r.t || 0))),
        dur: Math.max(60, Math.floor(Number(r.dur || 1440))),
        pct: Math.max(1, Math.min(99, Number(r.pct || 1))),
        left: r.left || "",
        at: Number(r.at || 0)
      });
    }
    return out;
  }

  function mergeCWLists(localList, remoteList, deletedMap) {
    const del = deletedMap || {};
    const byItem = new Map();
    for (const c of [...(localList || []), ...(remoteList || [])]) {
      const x = byId(c.id);
      const key = x ? itemKey(x) : "";
      if (key && del[key] && Number(del[key]) >= Number(c.at || 0)) continue;
      const prev = byItem.get(c.id);
      if (!prev || Number(c.at || 0) >= Number(prev.at || 0)) {
        byItem.set(c.id, c);
      }
    }
    return [...byItem.values()].sort((a, b) => Number(b.at || 0) - Number(a.at || 0)).slice(0, 20);
  }

  function serializeWatchlist(wlObj) {
    return Object.keys(wlObj || {}).map(id => {
      const x = byId(+id);
      return x ? itemKey(x) : null;
    }).filter(Boolean).slice(0, 60);
  }

  let syncPrefTimer = 0;
  function saveState(immediate = false) {
    const uid = getSignedInUserId();
    if (!uid) return;
    const cwLive = serializeCW(state.continueWatching);
    const liveKeys = new Set(cwLive.map(c => c.k));
    const keptUnloaded = (state.unloadedCW || []).filter(r => r?.k && !liveKeys.has(r.k) && !(state.cwDeleted[r.k] && Number(state.cwDeleted[r.k]) >= Number(r.at || 0)));
    const cwSerialized = [...cwLive, ...keptUnloaded].sort((a, b) => Number(b.at || 0) - Number(a.at || 0)).slice(0, 20);
    const wlSerialized = serializeWatchlist(state.watchlist);
    const likedSerialized = serializeWatchlist(state.liked);
    try {
      localStorage.setItem(`${STORE_PREFIX}_${uid}`, JSON.stringify({
        watchlist: state.watchlist,
        liked: state.liked,
        continueWatching: cwSerialized,
        cwDeleted: state.cwDeleted
      }));
    } catch {}
    const pushCloud = () => {
      window.DonutAccount?.savePreferences?.({
        watchContinueWatching: cwSerialized,
        watchWatchlist: wlSerialized,
        watchLiked: likedSerialized,
        watchCwDeleted: state.cwDeleted
      }).catch?.(() => {});
    };
    clearTimeout(syncPrefTimer);
    if (immediate) pushCloud();
    else syncPrefTimer = setTimeout(pushCloud, 700);
  }

  function loadState() {
    const uid = getSignedInUserId();
    state.watchlist = {};
    state.liked = {};
    state.continueWatching = [];
    state.cwDeleted = {};
    state.unloadedCW = [];
    if (!uid) return;
    let localRawCW = [];
    try {
      const raw = localStorage.getItem(`${STORE_PREFIX}_${uid}`);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.watchlist) state.watchlist = d.watchlist;
        if (d.liked) state.liked = d.liked;
        if (d.cwDeleted && typeof d.cwDeleted === "object") state.cwDeleted = { ...d.cwDeleted };
        if (Array.isArray(d.continueWatching)) {
          localRawCW = d.continueWatching;
          state.continueWatching = hydrateCW(d.continueWatching);
        }
      }
    } catch {}
    const prefs = window.DonutAccount?.getPreferences?.() || {};
    if (prefs.watchCwDeleted && typeof prefs.watchCwDeleted === "object") {
      for (const [k, v] of Object.entries(prefs.watchCwDeleted)) {
        if (Number(v || 0) > Number(state.cwDeleted[k] || 0)) state.cwDeleted[k] = Number(v || 0);
      }
    }
    const remoteRawCW = Array.isArray(prefs.watchContinueWatching) ? prefs.watchContinueWatching : [];
    if (remoteRawCW.length) {
      state.continueWatching = mergeCWLists(state.continueWatching, hydrateCW(remoteRawCW), state.cwDeleted);
    } else {
      state.continueWatching = mergeCWLists(state.continueWatching, [], state.cwDeleted);
    }
    // Preserve sp: Sports/F1 items not yet present in CATALOG before refreshLiveSports() finishes.
    const seenUnloaded = new Set();
    for (const r of [...localRawCW, ...remoteRawCW]) {
      if (!r?.k || !String(r.k).startsWith("sp:") || findCatalogByItemKey(r.k) || seenUnloaded.has(r.k)) continue;
      if (state.cwDeleted[r.k] && Number(state.cwDeleted[r.k]) >= Number(r.at || 0)) continue;
      seenUnloaded.add(r.k);
      state.unloadedCW.push(r);
    }
    if (Array.isArray(prefs.watchWatchlist)) {
      for (const k of prefs.watchWatchlist) {
        const x = findCatalogByItemKey(k);
        if (x) state.watchlist[x.id] = true;
      }
    }
    if (Array.isArray(prefs.watchLiked)) {
      for (const k of prefs.watchLiked) {
        const x = findCatalogByItemKey(k);
        if (x) state.liked[x.id] = true;
      }
    }
  }

  /* ================= CARDS ================= */
  function posterHTML(x, rank) {
    const tag = `<span class="tag ${typeClass(x)}">${badgeLabel(x)}</span>${x.tag === "new" ? '<span class="tag new right">NEW</span>' : ""}`;
    const posterUrl = tvImg(x.poster, false);
    const posterImg = posterUrl ? `<img class="poster-img" src="${esc(posterUrl)}" alt="${esc(x.t)} cover" loading="lazy" decoding="async">` : "";
    const artBlock = (tvMode && x.poster)
      ? ""
      : `<div class="art" style="background:${grad(x)}"><div class="stars"></div><div class="ring r2"></div><div class="ring"></div>`
        + `<div class="glyph" style="font-size:${glSize(x, 104)}px">${esc(x.gl)}</div></div>`;
    const hoverPlay = tvMode ? "" : `<div class="hover-play"><span>${PLAY}</span></div>`;
    const inner = artBlock
      + posterImg
      + `<div class="shade"></div>${tag}`
      + (x.isSport ? "" : `<div class="p-title">${esc(x.t)}</div><div class="p-meta"><span class="score">★ ${Number(x.s || 8.0).toFixed(1)}</span><span>${x.y}</span><span>${esc(x.e)}</span></div>`)
      + hoverPlay;
    if (rank) return `<div class="poster"><div class="clip">${inner}</div><div class="rank-num">${rank}</div></div>`;
    return `<div class="poster">${inner}</div>`;
  }

  function cardHTML(x, rank) {
    return `<button type="button" class="card${rank ? " ranked" : ""}${x.isSport ? " sport-card" : ""}" data-open-detail="${x.id}" aria-label="${esc(x.t)} (${esc(x.section)} · ${esc(x.sub)})">`
      + posterHTML(x, rank)
      + `<div class="c-title">${esc(x.t)}</div>`
      + `<div class="c-sub">${x.isSport ? esc(x.isHighlight ? x.e : (x.isLive ? "LIVE NOW" : x.league)) : esc((x.g || []).slice(0, 2).join(" · ") + " · " + x.a)}</div></button>`;
  }

  function sideArrows(title) {
    return `<button type="button" class="row-arrow left" data-row-arrow="-1" aria-label="Scroll ${esc(title)} left"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg></button>`
      + `<button type="button" class="row-arrow right" data-row-arrow="1" aria-label="Scroll ${esc(title)} right"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m10 5 7 7-7 7"/></svg></button>`;
  }

  function wrapRow(title, rowHTML, cls) {
    return `<div class="row-wrap${cls ? " " + cls : ""}">${rowHTML}${sideArrows(title)}</div>`;
  }

  function rowSection(title, sub, items) {
    if (!items.length) return "";
    const id = "row-" + title.replace(/[^a-z0-9]/gi, "");
    return `<section><div class="sec-head"><h2>${esc(title)}</h2><span class="sub">${esc(sub)}</span></div>`


      + wrapRow(title, `<div class="row" id="${id}">${items.map(x => cardHTML(x, 0)).join("")}</div>`, items.every(x => x.isSport) ? "is-sport-row" : "")
      + `</section>`;
  }

  function syncRowArrows(wrap) {
    const row = wrap.querySelector(".row");
    if (!row) return;
    if (!tvMode) {
      const thumb = row.querySelector(".poster, .cw-thumb");
      if (thumb) {
        const wr = wrap.getBoundingClientRect();
        const tr = thumb.getBoundingClientRect();
        if (tr.height > 20) {
          const mid = Math.round((tr.top - wr.top + tr.height / 2) * 10) / 10;
          wrap.style.setProperty("--row-arrow-top", `${mid}px`);
        }
      }
    }
    const max = row.scrollWidth - row.clientWidth;
    wrap.classList.toggle("no-overflow", max < 16);
    wrap.classList.toggle("at-start", row.scrollLeft <= 12);
    wrap.classList.toggle("at-end", row.scrollLeft >= max - 12);
  }

  function initRowArrows(root) {
    (root || document).querySelectorAll(".row-wrap").forEach(wrap => {
      const row = wrap.querySelector(".row");
      if (!row || row.dataset.arrowsInit) return;
      row.dataset.arrowsInit = "1";
      row.addEventListener("scroll", () => syncRowArrows(wrap), { passive: true });
      syncRowArrows(wrap);
    });
  }

  /* ================= FILTERS & ROWS ================= */
  function pool() { return CATALOG.filter(x => x.section === state.section); }

  function normSearch(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function searchCatalog(rawQuery, sourceList = CATALOG) {
    const qNorm = normSearch(rawQuery);
    if (!qNorm) return [];
    const qCompact = qNorm.replace(/\s+/g, "");
    const tokens = qNorm.split(" ").filter(Boolean);
    const wordRx = new RegExp(`(?:^| )${qNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?: |$)`);
    const scored = [];
    for (const x of sourceList) {
      if (!x) continue;
      const tNorm = normSearch(x.t);
      const tCompact = tNorm.replace(/\s+/g, "");
      const metaNorm = normSearch(`${(x.g || []).join(" ")} ${x.league || ""} ${x.section || ""} ${x.sub || ""} ${x.y || ""} ${x.imdb || ""}`);
      const hay = `${tNorm} ${metaNorm}`;
      const hayCompact = `${tCompact}${metaNorm.replace(/\s+/g, "")}`;
      const allTokensHit = tokens.every(tok => hay.includes(tok) || hayCompact.includes(tok));
      if (!allTokensHit && !tCompact.includes(qCompact) && !hayCompact.includes(qCompact)) continue;
      let rank = 5;
      const nonYear = tokens.filter(tok => !/^(?:19|20)\d{2}$/.test(tok)).join(" ");
      const yearHit = tokens.some(tok => /^(?:19|20)\d{2}$/.test(tok) && tok === String(x.y || ""));
      if (tNorm === qNorm || tCompact === qCompact || (nonYear && yearHit && tNorm === nonYear)) rank = 0;
      else if (tNorm.startsWith(qNorm) || tCompact.startsWith(qCompact) || (nonYear && yearHit && tNorm.startsWith(nonYear))) rank = 1;
      else if (wordRx.test(tNorm)) rank = 2;
      else if (tNorm.includes(qNorm) || tCompact.includes(qCompact)) rank = 3;
      else if (tokens.every(tok => tNorm.includes(tok) || String(x.y || "") === tok)) rank = 4;
      scored.push({ x, rank });
    }
    scored.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const ac = Number(a.x.tmdb) === 1145110 ? 0 : 1;
      const bc = Number(b.x.tmdb) === 1145110 ? 0 : 1;
      if (ac !== bc && a.rank <= 2) return ac - bc;
      const yd = Number(b.x.y || 0) - Number(a.x.y || 0);
      if (yd !== 0) return yd;
      return Number(b.x.s || 0) - Number(a.x.s || 0);
    });
    return scored.map(e => e.x);
  }

  function filteredCatalog() {
    const q = state.query.trim();
    const base = pool().filter(x => {
      const okSub = state.sub === "All"
        || (x.isSport && state.sub === "Live" && x.isLive)
        || (x.isSport && state.sub === "F1" && x.isF1 && (x.isLive || x.sub === "F1"))
        || (x.isSport && state.sub === "Highlights" && x.isHighlight)
        || (x.isSport && state.sub === "Upcoming" && x.sportStatus === "upcoming")
        || x.sub === state.sub;
      const okGen = state.genre === "All" || (x.g || []).includes(state.genre);
      return okSub && okGen;
    });
    return q ? searchCatalog(q, base) : base;
  }

  function mixBySub(list, limit) {
    const subs = (SUBS[state.section] || []).slice(1);
    const buckets = subs.map(s => list.filter(x => x.sub === s));
    const out = [];
    const seen = new Set();
    let idx = 0;
    while (out.length < limit) {
      let pushed = false;
      for (const b of buckets) {
        if (b[idx] && !seen.has(b[idx].id)) {
          seen.add(b[idx].id);
          out.push(b[idx]);
          pushed = true;
          if (out.length >= limit) break;
        }
      }
      if (!pushed) break;
      idx++;
    }
    return out;
  }

  function continueHTML() {
    if (!getSignedInUserId()) return "";
    const items = state.continueWatching.filter(c => CATALOG[c.id] && CATALOG[c.id].section === state.section);
    if (!items.length) return "";
    const isComicsSec = state.section === "Comics & Manga";
    return `<section id="cwSec"><div class="sec-head"><h2>${isComicsSec ? "Continue Reading" : "Continue Watching"}</h2><span class="sub">Pick up where you left off</span></div>`
      + wrapRow(isComicsSec ? "Continue Reading" : "Continue Watching", `<div class="row">${items.map(c => {
        const x = byId(c.id);
        const epLbl = x.isComic
          ? (c.dur > 0 && c.dur < 1000 ? `Ch ${c.ep}${c.t > 1 ? ` · p. ${c.t}` : ""}` : (x.isManga ? "Manga" : "Comics"))
          : x.isSport
            ? (x.isHighlight ? "Highlights" : "Live Sport")
            : (x.type === "Movie" ? "Movie" : (x.tmdbType === "tv" ? `S${c.season || 1} · E${c.ep}` : `Episode ${c.ep}`));
        const atLbl = (x.isComic || x.isSport) ? "" : (c.t > 5 ? ` · At ${fmtTime(c.t)}` : "");
        const thumbImg = tvImg(x.art || x.poster, true);
        const thumbBg = thumbImg
          ? `<img class="poster-img" src="${esc(thumbImg)}" alt="" loading="lazy" decoding="async">`
          : `<div class="glyph" style="font-size:${glSize(x, 74)}px">${esc(x.gl)}</div>`;
        const thumbStyle = (tvMode && thumbImg) ? "" : ` style="background:${grad(x)}"`;
        return `<div class="cw-card"><div class="cw-thumb" tabindex="0" role="button" aria-label="Resume ${esc(x.t)}"${thumbStyle} data-play-id="${x.id}" data-play-ep="${c.ep}" data-play-pct="${c.pct}" data-play-time="${c.t || 0}" data-play-season="${c.season || 1}">`
          + `${thumbBg}<div class="shade"></div>`
          + `<span class="play-chip">${PLAY}</span>`
          + `<span class="left">${esc(x.isComic ? comicLeftLabel(x, c) : (c.left || `${c.pct}%`))}</span>`
          + `<div class="cw-bar"><i style="width:${c.pct}%"></i></div>`
          + `<button type="button" class="cw-remove" data-remove-cw="${x.id}" aria-label="Remove ${esc(x.t)}">${XICON}</button></div>`
          + `<div data-open-detail="${x.id}"><h3>${esc(x.t)}</h3><p>${epLbl}${atLbl}</p></div></div>`;
      }).join("")}</div>`, "cw")
      + `</section>`;
  }

  function watchlistHTML() {
    if (!getSignedInUserId()) return "";
    const items = Object.keys(state.watchlist).map(id => byId(+id)).filter(x => x && x.section === state.section);
    if (!items.length) return "";
    const wlHead = state.section === "Comics & Manga" ? "Your Reading List" : `Your ${esc(state.section)} Watchlist`;
    return `<section id="watchlistSec"><div class="sec-head"><h2>${wlHead}</h2></div>`
      + wrapRow("Watchlist", `<div class="row">${items.map(x => cardHTML(x, 0)).join("")}</div>`)
      + `</section>`;
  }

  let deferredInstallPrompt = null;
  const isStandaloneApp = () => {
    try {
      return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true || localStorage.getItem("dw_app_installed") === "1";
    } catch { return false; }
  };
  const isIosDevice = () => /iPad|iPhone|iPod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  window.addEventListener("beforeinstallprompt", ev => {
    ev.preventDefault();
    deferredInstallPrompt = ev;
    mountInstallBanner();
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    try { localStorage.setItem("dw_app_installed", "1"); } catch {}
    const card = $("#dwInstallCard");
    if (card) card.hidden = true;
    toast("Donut Watch installed to your home screen!");
  });
  function mountInstallBanner() {
    const card = $("#dwInstallCard");
    if (!card) return;
    const dismissed = (() => { try { return localStorage.getItem("dw_install_dismissed") === "1"; } catch { return false; } })();
    if (tvMode || isStandaloneApp() || dismissed) { card.hidden = true; return; }
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") || innerWidth <= 900;
    if (!isMobile || (!deferredInstallPrompt && !isIosDevice() && !/Android/i.test(navigator.userAgent || ""))) { card.hidden = true; return; }
    const sub = $("#dwInstallSub");
    const iosBox = $("#dwInstallIos");
    const btn = $("#dwInstallBtn");
    const closeBtn = $("#dwInstallClose");
    if (sub) sub.textContent = isIosDevice() ? "Add to iPhone/iPad home screen as an app" : "Install directly to your home screen";
    card.hidden = false;
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = "1";
      btn.addEventListener("click", async () => {
        if (deferredInstallPrompt) {
          try {
            deferredInstallPrompt.prompt();
            const res = await deferredInstallPrompt.userChoice;
            if (res?.outcome === "accepted") {
              try { localStorage.setItem("dw_app_installed", "1"); } catch {}
              card.hidden = true;
            }
          } catch {}
          deferredInstallPrompt = null;
        } else if (isIosDevice() && iosBox) {
          iosBox.hidden = !iosBox.hidden;
        } else if (iosBox) {
          iosBox.innerHTML = "Open your browser menu (<b>⋮</b>) and tap <b>Add to Home screen</b> / <b>Install app</b>.";
          iosBox.hidden = !iosBox.hidden;
        }
      });
    }
    if (closeBtn && !closeBtn.dataset.bound) {
      closeBtn.dataset.bound = "1";
      closeBtn.addEventListener("click", () => {
        try { localStorage.setItem("dw_install_dismissed", "1"); } catch {}
        card.hidden = true;
      });
    }
  }

  function renderMain() {
    const main = $("#main");
    if (!main) return;
    if (state.section === "Home" && !state.query.trim()) {
      main.replaceChildren($("#watchHome").content.cloneNode(true));
      mountInstallBanner();
      window.mountDonutRating?.($("#watchRating"), "Rate Donut Watch");
      return;
    }

    if (state.query.trim()) {
      const hits = searchCatalog(state.query.trim(), CATALOG);
      const shown = hits.slice(0, state.browseLimit);
      const rem = Math.max(0, hits.length - shown.length);
      main.innerHTML = `<section id="browseSec" style="padding-top:calc(var(--nav-top) + var(--nav-h) + 30px)"><div class="sec-head"><h2>Results for “${esc(state.query)}”</h2>`
        + `<span class="sub">Anime, Comics &amp; Manga, Cinema, Cartoons &amp; Sports</span>`
        + `<div class="arrows"><button type="button" class="chip" data-clear-search="1">Clear search</button></div></div>`
        + (shown.length
          ? `<div class="grid${state.section === "Sports" ? " sports-grid" : ""}">${shown.map(x => cardHTML(x, 0)).join("")}</div>`
            + (rem ? `<div class="load-more-wrap"><button type="button" class="load-more-btn" data-load-more="1">Show more</button></div>` : "")
          : `<div class="empty"><div class="big">${LOGO_SVG}</div><h3>No matches found</h3><p>No title in Anime, Comics &amp; Manga, Cinema, Cartoons, or Sports matches that search.</p></div>`)
        + `</section>`;
      return;
    }

    const P = pool();
    const rowLimit = tvMode ? 8 : 14;
    const trending = P.filter(x => x.tag === "trending");
    const fresh = P.filter(x => x.tag === "new" || x.y >= 2024);
    const top = P.slice().sort((a, b) => (b.s || 0) - (a.s || 0)).slice(0, rowLimit);
    const bySub = sub => P.filter(x => x.sub === sub).sort((a, b) => {
      if (sub === "Bollywood") {
        const ac = Number(a.tmdb) === 1145110 ? 0 : (Number(a.y || 0) >= 2026 ? 1 : 2);
        const bc = Number(b.tmdb) === 1145110 ? 0 : (Number(b.y || 0) >= 2026 ? 1 : 2);
        if (ac !== bc) return ac - bc;
      }
      return (b.s || 0) - (a.s || 0);
    }).slice(0, rowLimit);
    const genreRow = g => mixBySub(P.filter(x => (x.g || []).includes(g)), rowLimit);

    const dailyTrendingForRow = (sec, fallback) => {
      const picks = resolveDailyTrendingItems(sec);
      if (!picks.length) return rotateDaily(fallback, sec.length);
      const seen = new Set(picks.map(x => x.id));
      return picks.concat(rotateDaily(fallback.filter(x => !seen.has(x.id)), sec.length));
    };
    let rows = "";
    if (state.section === "Anime") {
      rows = rowSection("Trending Anime", "Trending today", dailyTrendingForRow("Anime", mixBySub(trending.length ? trending : top, rowLimit)).slice(0, rowLimit))
        + rowSection("Anime Series", "Complete episodes ready to stream", bySub("Anime Series"))
        + rowSection("Anime Movies", "Feature films in one sitting", bySub("Anime Movies"))
        + rowSection("Top Rated Anime", "Highest scored anime", top)
        + rowSection("Action Anime", "Fights worth rewinding", genreRow("Action"))
        + (tvMode ? "" :
            rowSection("Currently Airing & New", "Fresh this season", mixBySub(fresh.length ? fresh : top, rowLimit))
          + rowSection("Fantasy & Isekai", "New worlds and ancient magic", genreRow("Fantasy"))
          + rowSection("Romance Anime", "Slow burns and first loves", genreRow("Romance")));
    } else if (state.section === "Comics & Manga") {
      rows = rowSection("Trending Manga & Comics", "Trending today", dailyTrendingForRow("Comics & Manga", mixBySub(trending.length ? trending : top, rowLimit)).slice(0, rowLimit))
        + rowSection("Popular Manga", "Read directly inside Donut Watch", bySub("Manga"))
        + rowSection("Classic & Modern Comics", "Marvel, DC, Image & Dark Horse on Donut Watch", bySub("Comics"))
        + rowSection("Top Rated", "Highest scored manga and comics", top)
        + rowSection("Action & Superheroes", "Iconic battles and heroes", genreRow("Action").length ? genreRow("Action") : genreRow("Superheroes"))
        + (tvMode ? "" :
            rowSection("Fantasy & Sci-Fi", "Other worlds, magic & cosmic sagas", mixBySub(P.filter(x => (x.g || []).some(g => g === "Fantasy" || g === "Sci-Fi")), rowLimit)));
    } else if (state.section === "Cartoons") {
      rows = rowSection("Trending Cartoons", "Trending today", dailyTrendingForRow("Cartoons", mixBySub(trending.length ? trending : top, rowLimit)).slice(0, rowLimit))
        + rowSection("Cartoon Series", "Full seasons ready to stream", bySub("Cartoon Series"))
        + rowSection("Cartoon Movies", "Animated feature films in one sitting", bySub("Cartoon Movies"))
        + rowSection("Top Rated Cartoons", "Highest scored animated classics", top)
        + rowSection("Action & Adventure", "Heroes, aliens & epic quests", genreRow("Action"))
        + (tvMode ? "" :
            rowSection("Comedy Cartoons", "Laugh-out-loud animated favorites", genreRow("Comedy"))
          + rowSection("Sci-Fi & Fantasy", "Worlds beyond imagination", genreRow("Sci-Fi")));
    } else if (state.section === "Sports") {
      const liveNow = P.filter(x => x.isLive);
      const f1Live = P.filter(x => x.isF1 && x.isLive);
      const f1Replays = P.filter(x => x.isF1Replay && !f1Live.length);
      const f1RowItems = f1Live.length ? f1Live : f1Replays;
      const allHighlightsRaw = P.filter(x => x.isHighlight && !x.isF1Replay);
      const hlBuckets = new Map();
      for (const h of allHighlightsRaw) {
        const key = (h.g && h.g[1]) || h.league || "Other";
        if (!hlBuckets.has(key)) hlBuckets.set(key, []);
        hlBuckets.get(key).push(h);
      }
      const highlights = [];
      const hlCap = tvMode ? rowLimit : 24;
      let hlMore = true;
      for (let r = 0; hlMore && highlights.length < hlCap; r++) {
        hlMore = false;
        for (const arr of hlBuckets.values()) {
          if (r < arr.length) {
            highlights.push(arr[r]);
            hlMore = true;
            if (highlights.length >= hlCap) break;
          }
        }
      }
      const liveOrPop = P.filter(x => !x.isHighlight && !x.isF1Replay && (x.tag === "trending" || x.isLive));
      rows = (liveNow.length ? rowSection("Live Now", "", liveNow.slice(0, rowLimit)) : "")
        + (highlights.length ? rowSection("Highlights", "All sports", highlights) : "")
        + (f1RowItems.length ? rowSection("Formula 1", f1Live.length ? "Live now" : "Replays", f1RowItems.slice(0, rowLimit)) : "")
        + rowSection("Featured Matches", "", (liveOrPop.length ? liveOrPop : P.filter(x => !x.isHighlight && !x.isF1Replay)).slice(0, rowLimit))
        + rowSection("Basketball", "", bySub("Basketball"))
        + rowSection("American Football", "", bySub("American Football"))
        + rowSection("Football", "", bySub("Football"))
        + rowSection("Combat Sports", "", bySub("Fight"))
        + (tvMode ? "" :
            rowSection("Cricket & More", "", P.filter(x => !x.isHighlight && !x.isF1 && !["Basketball", "American Football", "Football", "Fight"].includes(x.sub)).slice(0, rowLimit)));
    } else {
      const latest2026 = P.filter(x => Number(x.tmdb) === 1145110 || Number(x.y || 0) >= 2026)
        .sort((a, b) => (Number(b.tmdb) === 1145110 ? 1 : 0) - (Number(a.tmdb) === 1145110 ? 1 : 0) || (Number(b.y || 0) - Number(a.y || 0)) || (Number(b.s || 0) - Number(a.s || 0)))
        .slice(0, rowLimit);
      rows = (latest2026.length ? rowSection("New & In Theatres (2026)", "Fresh releases", rotateDaily(latest2026, 2)) : "")
        + rowSection("Trending in Cinema", "Trending today", dailyTrendingForRow("Cinema", mixBySub(trending, rowLimit)).slice(0, rowLimit))
        + rowSection("Hollywood Blockbusters", "Big screens, bigger stories", bySub("Hollywood"))
        + rowSection("Bollywood Hits", "Dil se, for every mood", bySub("Bollywood"))
        + rowSection("Binge-Worthy Web Series", "One more episode. Always.", bySub("Web Series"))
        + rowSection("Top Rated", "Highest scored in Cinema", top)
        + rowSection("Action", "Full throttle", genreRow("Action"))
        + (tvMode ? "" :
            rowSection("Comedy", "Laughs on demand", genreRow("Comedy")));
    }

    const list = filteredCatalog();
    const shown = list.slice(0, state.browseLimit);
    const rem = Math.max(0, list.length - shown.length);
    const genres = state.section === "Anime" ? ANIME_GENRES : state.section === "Comics & Manga" ? COMICS_GENRES : state.section === "Cartoons" ? CARTOON_GENRES : state.section === "Sports" ? SPORTS_GENRES : CINEMA_GENRES;
    const browseTitle = state.genre === "All"
      ? `Browse ${state.sub === "All" ? state.section : state.sub}`
      : `${state.genre} · ${state.sub === "All" ? state.section : state.sub}`;
    const grid = shown.length
      ? `<div class="grid${state.section === "Sports" ? " sports-grid" : ""}">${shown.map(x => cardHTML(x, 0)).join("")}</div>`
        + (rem ? `<div class="load-more-wrap"><button type="button" class="load-more-btn" data-load-more="1">Show more</button></div>` : "")
      : `<div class="empty"><div class="big">${LOGO_SVG}</div><h3>${state.section === "Sports" && !P.length ? "Loading live matches…" : "Nothing here yet"}</h3><p>${state.section === "Sports" && !P.length ? "Live sports schedule is loading or temporarily unavailable. Please refresh in a moment." : `No titles match that filter in ${esc(state.section)}.`}</p></div>`;

    const spot = state.section === "Anime"
      ? { h: "Every Anime.<br>One Clean Screen.", p: `Anime series and movies with live episodes, Sub & Dub servers, and distraction-free playback.`, img: "watch-hero-frieren.jpg", alt: "Frieren: Beyond Journey's End artwork" }
      : state.section === "Comics & Manga"
        ? { h: "Manga &amp; Comics.<br>One Clean Screen.", p: `Read popular manga and explore Marvel, DC, Image &amp; Dark Horse comics right from Donut Watch.`, img: "watch-hero-comics.jpg?v=1", alt: "Comics and Manga spotlight artwork" }
        : state.section === "Cartoons"
        ? { h: "Every Cartoon.<br>One Clean Screen.", p: `Classic animated series and cartoon movies — ready to stream in HD across Desktop, Mobile, and Smart TV.`, img: "watch-hero-cartoons.jpg", alt: "Cartoons spotlight artwork" }
        : state.section === "Sports"
          ? { h: "Live Sports.<br>One Clean Screen.", p: `NBA, NFL, Football, UFC, Cricket and more — live schedules and HD streams right inside Donut Watch.`, img: "watch-hero-sports.jpg", alt: "Live sports spotlight artwork" }
          : { h: "Hollywood. Bollywood.<br>Web Series.", p: `Movies and web series across Hollywood, Bollywood, and global hits — streaming natively inside Donut Watch.`, img: "watch-hero-cinema.jpg", alt: "Cinema spotlight artwork" };

    main.innerHTML = continueHTML()
      + watchlistHTML()
      + rows
      + `<div class="spot"><img class="bg" src="${spot.img}" alt="${spot.alt}"><div class="shade"></div>`
      + `<div class="spot-inner"><h2>${spot.h}</h2><p>${spot.p}</p>`
      + `<div class="hero-cta" style="margin-top:0">`
      + SUBS[state.section].slice(1, 5).map(sub => `<button type="button" class="btn-glass" data-filter-sub="${esc(sub)}" data-scroll-browse="1">${esc(sub)}</button>`).join("")
      + `</div></div></div>`
      + `<section id="browseSec"><div class="sec-head"><h2>${esc(browseTitle)}</h2></div>`
      + `<div class="chips type-chips">${SUBS[state.section].map(sub => `<button type="button" class="chip${state.sub === sub ? " on" : ""}" data-filter-sub="${esc(sub)}">${esc(sub)}</button>`).join("")}</div>`
      + `<div class="chips" id="chips">${genres.map(g => `<button type="button" class="chip${state.genre === g ? " on" : ""}" data-filter-genre="${esc(g)}">${esc(g)}</button>`).join("")}</div>`
      + grid + `</section>`;

    initRowArrows(main);
  }

  /* ================= HERO & DAILY TRENDING ================= */
  let dailyTrending = null;

  function dailyDayIndex() {
    // Rotate once per day at 12:00 AM IST
    return Math.floor((Date.now() + 5.5 * 3600000) / 86400000);
  }

  function rotateDaily(arr, offset = 0) {
    if (!Array.isArray(arr) || arr.length <= 1) return arr || [];
    const k = Math.abs(dailyDayIndex() + offset) % arr.length;
    return arr.slice(k).concat(arr.slice(0, k));
  }

  function applyDailyTrendingArtwork() {
    if (!dailyTrending || !Array.isArray(dailyTrending.anime)) return;
    for (const entry of dailyTrending.anime) {
      if (!entry?.key || !entry?.art) continue;
      const item = findByAid(Number(entry.key));
      if (item && !item.art) item.art = entry.art;
    }
  }

  function resolveDailyTrendingItems(sec) {
    if (!dailyTrending) return [];
    const mapKey = sec === "Anime" ? "anime" : sec === "Cinema" ? "cinema" : sec === "Comics & Manga" ? "comics" : sec === "Cartoons" ? "cartoons" : "";
    const entries = mapKey && Array.isArray(dailyTrending[mapKey]) ? dailyTrending[mapKey] : [];
    const out = [];
    const seen = new Set();
    for (const entry of entries) {
      if (!entry?.key) continue;
      let item = null;
      if (sec === "Anime") {
        item = findByAid(Number(entry.key));
        if (item && entry.art && !item.art) item.art = entry.art;
      } else if (sec === "Comics & Manga") {
        item = CATALOG.find(x => x.isComic && (x.cmId === entry.key || x.t === entry.t));
      } else {
        item = CATALOG.find(x => x.section === sec && (x.extId === entry.key || x.t === entry.t));
      }
      if (item && item.art && !seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }

  function heroList() {
    const sec = state.section;
    if (sec === "Sports") {
      const sp = CATALOG.filter(x => x.section === "Sports");
      const live = sp.filter(x => x.isLive);
      const nonLiveHl = rotateDaily(sp.filter(x => !x.isLive && x.isHighlight && !x.isF1Replay), 11);
      const rest = rotateDaily(sp.filter(x => !x.isLive && !x.isHighlight), 13);
      return live.concat(nonLiveHl, rest).slice(0, 5).map(x => x.id);
    }
    const daily = resolveDailyTrendingItems(sec);
    if (daily.length >= 3) {
      return rotateDaily(daily, sec.length).slice(0, 5).map(x => x.id);
    }
    const poolWithArt = CATALOG.filter(x => x.section === sec && x.art);
    const ranked = poolWithArt.slice().sort((a, b) =>
      ((b.tag === "trending" ? 1 : 0) - (a.tag === "trending" ? 1 : 0)) ||
      (Number(b.y || 0) - Number(a.y || 0)) ||
      (Number(b.s || 0) - Number(a.s || 0))
    ).slice(0, 15);
    if (ranked.length) {
      return rotateDaily(ranked, sec.length).slice(0, 5).map(x => x.id);
    }
    if (sec === "Anime") {
      const picks = ANIME_HERO_AIDS.map(aid => findByAid(aid)).filter(Boolean);
      return rotateDaily(picks, 3).map(x => x.id);
    }
    return [];
  }

  function renderHero() {
    const heroEl = $("#hero");
    const ambientEl = $("#dwAmbientBg");
    if (!heroEl) return;
    heroEl.hidden = state.section === "Home";
    if (state.section === "Home") {
      if (ambientEl) { ambientEl.classList.remove("is-on"); ambientEl.innerHTML = ""; }
      document.body.classList.remove("has-ambient-bg");
      return;
    }
    if (heroEl.hidden) return;

    if (state.section === "Sports" && !heroList().length) {
      heroEl.classList.add("hero-soon");
      $("#heroBg").innerHTML = `<img src="watch-hero-sports.jpg" alt="Live sports" style="width:100%;height:100%;object-fit:cover;opacity:.35">`;
      $("#heroInner").innerHTML = `<div class="hero-fade">`
        + `<div class="hero-kicker"><span class="type-badge t-live" style="font-size:11px;padding:5px 11px">LIVE SPORTS</span><span class="rank">Donut Watch Sports</span></div>`
        + `<h1>Live Sports,<br>One Clean Screen.</h1>`
        + `<div class="hero-meta"><span>NBA</span><span>·</span><span>NFL</span><span>·</span><span>Football</span><span>·</span><span>UFC</span><span>·</span><span>Cricket</span></div>`
        + `<p>Loading today’s live matches and HD streams…</p></div>`;
      $("#heroDots").innerHTML = "";
      $("#heroThumbs").innerHTML = "";
      return;
    }

    heroEl.classList.remove("hero-soon");
    const list = heroList();
    if (!list.length) return;
    if (state.heroIdx >= list.length) state.heroIdx = 0;
    const x = byId(list[state.heroIdx]);
    if (!x) return;

    const slides = tvMode ? [list[state.heroIdx]] : list;
    $("#heroBg").innerHTML = slides.map((id, i) => {
      const f = byId(id);
      const on = tvMode || i === state.heroIdx ? " on" : "";
      if (f.art) return `<img src="${esc(tvImg(f.art, true))}" alt="Artwork for ${esc(f.t)}" class="${on.trim()}" decoding="async">`;
      return `<div class="hero-art${on}" style="background:${grad(f)}"><div class="stars"></div><div class="ring r2"></div><div class="ring"></div><div class="big-gl">${esc(f.gl)}</div></div>`;
    }).join("");

    // Seamless full-page ambient color wash bleeding smoothly from the active hero backdrop
    if (ambientEl && !tvMode) {
      const activeArt = x.art || x.poster || "";
      if (activeArt) {
        document.body.classList.add("has-ambient-bg");
        ambientEl.classList.add("is-on");
        if (ambientEl.dataset.art !== activeArt) {
          ambientEl.dataset.art = activeArt;
          const nextImg = document.createElement("img");
          nextImg.src = activeArt;
          nextImg.alt = "";
          nextImg.decoding = "async";
          nextImg.loading = "eager";
          const oldImgs = [...ambientEl.querySelectorAll("img")];
          ambientEl.appendChild(nextImg);
          requestAnimationFrame(() => {
            nextImg.classList.add("on");
            setTimeout(() => { oldImgs.forEach(im => im.remove()); }, 980);
          });
        }
      } else {
        document.body.classList.remove("has-ambient-bg");
        ambientEl.classList.remove("is-on");
        delete ambientEl.dataset.art;
        ambientEl.innerHTML = "";
      }
    } else if (ambientEl) {
      document.body.classList.remove("has-ambient-bg");
      ambientEl.classList.remove("is-on");
      delete ambientEl.dataset.art;
      ambientEl.innerHTML = "";
    }

    const inList = !!state.watchlist[x.id];
    const cw = getSavedProgress(x.id);
    const playLabel = x.isComic
      ? (x.embed ? "Read" : "Read ↗")
      : cw
        ? (x.type === "Movie" ? `Resume (${fmtTime(cw.t)})` : (x.tmdbType === "tv" ? `Resume S${cw.season || 1} E${cw.ep}` : `Resume Ep ${cw.ep}`))
        : "Watch Now";

    const heroMetaParts = x.isSport
      ? `<span class="${x.isLive ? "score" : ""}">${esc(x.isLive ? "LIVE NOW" : x.statusLabel)}</span><span class="dot" aria-hidden="true">•</span><span>${esc(x.league)}</span>`
      : [
          `<span class="score">★ ${Number(x.s || 8.0).toFixed(1)}</span>`,
          x.y ? `<span>${esc(x.y)}</span>` : "",
          x.a ? `<span class="pill">${esc(x.a)}</span>` : "",
          (x.g && x.g.length) ? `<span>${esc(x.g.slice(0, 4).join(" · "))}</span>` : "",
          x.e ? `<span class="pill">${esc(x.e)}</span>` : ""
        ].filter(Boolean).join(`<span class="dot" aria-hidden="true">•</span>`);

    $("#heroInner").innerHTML = `<div class="hero-fade">`
      + `<div class="hero-kicker">${x.isSport ? `<span class="hero-badge-pill">${badgeLabel(x)}</span>` : `<span class="hero-badge-pill"><span class="star" aria-hidden="true">★</span> #${state.heroIdx + 1} IN ${esc(String(state.section || "FEATURED").toUpperCase())}</span><span class="rank">${esc(badgeLabel(x))}</span>`}</div>`
      + `<h1>${esc(x.t)}</h1>`
      + `<div class="hero-meta">${heroMetaParts}</div>`
      + (x.d ? `<p>${esc(x.d)}</p>` : "")
      + `<div class="hero-cta"><button type="button" class="btn-play" data-play-id="${x.id}" data-play-ep="${cw?.ep || 1}" data-play-pct="${cw?.pct || 0}" data-play-time="${cw?.t || 0}" data-play-season="${cw?.season || 1}">${PLAY} ${esc(playLabel)}</button>`
      + `<button type="button" class="btn-glass${inList ? " in-list" : ""}" data-toggle-wl="${x.id}">${inList ? CHECK + " In Watchlist" : PLUS + " My List"}</button>`
      + `<button type="button" class="btn-glass" data-open-detail="${x.id}">More Info</button>`
      + `</div></div>`;

    $("#heroDots").innerHTML = list.map((id, i) => `<button type="button" class="${i === state.heroIdx ? "on" : ""}" data-hero-idx="${i}" aria-label="Featured ${i + 1}: ${esc(byId(id).t)}"><i></i></button>`).join("");
    $("#heroThumbs").innerHTML = "";
    // Silently warm cast, director, trailers, comments & episodes for the active Hero title so "More Info" opens instantaneously
    if (!smartwatchMode && x && !x.isSport) {
      prefetchDetail(x.id);
    }
  }

  function restartHeroTimer() {
    clearInterval(state.heroTimer);
    if (tvMode || smartwatchMode) return;
    const list = heroList();
    if (!list.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    state.heroTimer = setInterval(() => {
      if (tvMode || smartwatchMode) { clearInterval(state.heroTimer); return; }
      state.heroIdx = (state.heroIdx + 1) % list.length;
      renderHero();
    }, 6500);
  }

  /* ================= STREAM RESOLUTION ================= */
  async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tm = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
    try {
      const res = await fetch(url, { cache: "no-store", signal: controller ? controller.signal : undefined });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      if (tm) clearTimeout(tm);
    }
  }

  const BLOCKED_EMBED_HOSTS_RX = /(?:^|\.)(?:hdhub4u\.[a-z]+|hdhub\.[a-z]+|d7oc8z3lu6svo\.cloudfront\.net|umommy\.cyou|moonflix\.website|vidora\.ac|1anime\.site|embed\.filmu\.in|vidfast\.vc|vidfast\.pro|vidrock\.net|vidsrc\.wtf|autoembed\.co|autoembed\.me|vidly\.pro|vidgold\.net|megaplay\.buzz|nekostream\.site|hai8g\.com|chiripaethenes\.com|brightadnetwork\.com|flooderrr\.store|gussiessmutchy\.com|wpnxiswpuyrfn\.icu|histats\.com|aclib\.com|acscdn\.com|adcash\.com|capitalhospitals\.org|profitableratecpm\.com|highperformanceformat\.com|popads\.net|popcash\.net|propellerads\.com|exoclick\.com|juicyads\.com|trafficjunky\.net|clickadu\.com|hilltopads\.net|galaksion\.com|onclkds\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.com|adnxs\.com|adsrvr\.org|rubiconproject\.com|pubmatic\.com|openx\.net|casalemedia\.com|criteo\.com|criteo\.net|taboola\.com|outbrain\.com|revcontent\.com|mgid\.com|zergnet\.com|teads\.tv|spotxchange\.com|springserve\.com|smartadserver\.com|bidswitch\.net|sharethrough\.com|triplelift\.com|sovrn\.com|lijit\.com|media\.net|amazon-adsystem\.com|pushground\.com|richpush\.co|monetag\.com|adsterra\.com|yandexadexchange\.net|mc\.yandex\.ru|scorecardresearch\.com|quantserve\.com|bluekai\.com|krxd\.net|demdex\.net|adform\.net|coinhive\.com|coin-hive\.com|cryptoloot\.pro|jsecoin\.com|clarity\.ms|hotjar\.com|segment\.io|mixpanel\.com|amplitude\.com|adcolony\.com|applovin\.com|vungle\.com|inmobi\.com|ironsrc\.com|realpush\.media|pushame\.com|pushwelcome\.com|notix\.io|evadav\.com|richads\.com|admaven\.com|ad-maven\.com|bidvertiser\.com|adf\.ly|linkvertise\.com|shorte\.st|ouo\.io|bc\.vc|yllix\.com|trafficstars\.com|plugrush\.com|ero-advertising\.com|adxpansion\.com|popmyads\.com|popunder\.net|realsrv\.com|tsyndicate\.com|syndication\.exdynsrv\.com|a\.realsrv\.com|cdn\.popcash\.net|go\.onclasrv\.com|s\.zkcdn\.net|kettledroopingcontinuation\.com|effectivegatecpm\.com|highrevenuegate\.com|revenuecpmgate\.com|profitabledisplaynetwork\.com|pemsrv\.com|a\.magsrv\.com|s\.pemsrv\.com|magsrv\.com)$/i;
  const SANDBOX_BLOCKER_HOSTS_RX = /(?:^|\.)(?:hdplay4u\.net|vidnest\.fun|vidlink\.pro|streamer\.st|embdlol\.st|strmfree\.pk|vidsrc\.su)$/i;
  const SANDBOX_SAFE_HOSTS_RX = /(?:^|\.)(?:cinesrc\.st|player\.vidzee\.wtf|youtube-nocookie\.com|youtube\.com|flyembed\.sbs|weellz\.live|ch\.nexa\.st)$/i;
  function shouldSandboxEmbed(rawUrl) {
    try {
      const h = new URL(rawUrl).hostname.toLowerCase();
      if (SANDBOX_BLOCKER_HOSTS_RX.test(h)) return false;
      // Default to STRICT sandbox for all safe & unknown hosts so popups/redirects are blocked tightly.
      return true;
    } catch {
      return true;
    }
  }
  let shieldBlockedCount = 0;

  function isBlockedEmbed(rawUrl) {
    try {
      const u = new URL(rawUrl);
      const h = u.hostname.toLowerCase();
      // Allow hdplay4u.net ONLY in clean player-only ?embed=1 mode (no ad script, no header, no sidebar).
      if (/(?:^|\.)hdplay4u\.net$/i.test(h)) return u.searchParams.get("embed") !== "1";
      return BLOCKED_EMBED_HOSTS_RX.test(h);
    } catch {
      return true;
    }
  }

  function isAdOrTrackerUrl(rawUrl) {
    try {
      const u = new URL(rawUrl, location.href);
      if (u.origin === location.origin) return false;
      return BLOCKED_EMBED_HOSTS_RX.test(u.hostname.toLowerCase());
    } catch {
      return false;
    }
  }

  function bumpShieldCount() {
    shieldBlockedCount++;
    const badge = document.getElementById("dwShieldBadge");
    if (badge) badge.textContent = `🛡 Clean Servers · ${shieldBlockedCount} blocked`;
  }

  function installPopupShield() {
    if (window.__donutWatchShield) return;
    window.__donutWatchShield = true;

    const nativeOpen = window.open?.bind(window);
    window.open = function guardedOpen(url, target, features) {
      if (player.id !== null || (url && isAdOrTrackerUrl(url))) {
        bumpShieldCount();
        return null;
      }
      return nativeOpen ? nativeOpen(url, target, features) : null;
    };

    const stopHijackEvent = ev => {
      if (player.id === null) return;
      const a = ev.target?.closest?.("a[href]");
      if (!a) return;
      const target = String(a.getAttribute("target") || "").toLowerCase();
      if (isAdOrTrackerUrl(a.href) || (a.closest("#playerScreen") && target === "_blank")) {
        ev.preventDefault();
        ev.stopPropagation();
        bumpShieldCount();
      }
    };
    document.addEventListener("click", stopHijackEvent, true);
    document.addEventListener("auxclick", stopHijackEvent, true);

    document.addEventListener("submit", ev => {
      if (player.id === null) return;
      const form = ev.target;
      const action = form?.getAttribute?.("action") || "";
      const target = String(form?.getAttribute?.("target") || "").toLowerCase();
      if ((action && isAdOrTrackerUrl(action)) || (form?.closest?.("#playerScreen") && target === "_blank")) {
        ev.preventDefault();
        ev.stopPropagation();
        bumpShieldCount();
      }
    }, true);

    if (typeof navigator.sendBeacon === "function") {
      const nativeBeacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function guardedBeacon(url, data) {
        if (isAdOrTrackerUrl(url)) {
          bumpShieldCount();
          return true;
        }
        return nativeBeacon(url, data);
      };
    }

    if (typeof window.fetch === "function") {
      const nativeFetch = window.fetch.bind(window);
      window.fetch = function guardedFetch(input, init) {
        const raw = typeof input === "string" ? input : (input?.url || "");
        if (raw && isAdOrTrackerUrl(raw)) {
          bumpShieldCount();
          return Promise.resolve(new Response("", { status: 204, statusText: "Blocked" }));
        }
        return nativeFetch(input, init);
      };
    }
  }
  installPopupShield();
  (function lockAppZoom() {
    if (window.__dwZoomLocked) return;
    window.__dwZoomLocked = true;
    const stop = ev => { if (ev.cancelable) ev.preventDefault(); };
    document.addEventListener("gesturestart", stop, { passive: false });
    document.addEventListener("gesturechange", stop, { passive: false });
    document.addEventListener("gestureend", stop, { passive: false });
    document.addEventListener("touchmove", ev => { if (ev.touches && ev.touches.length > 1) stop(ev); }, { passive: false });
    window.addEventListener("wheel", ev => { if (ev.ctrlKey || ev.metaKey) stop(ev); }, { passive: false });
    const isEditable = t => Boolean(t?.closest?.("input, textarea, select, [contenteditable='true']"));
    const isTouchMob = () => window.matchMedia("(pointer: coarse)").matches || innerWidth <= 900;
    document.addEventListener("selectstart", ev => { if (isTouchMob() && !isEditable(ev.target)) ev.preventDefault(); });
    document.addEventListener("contextmenu", ev => { if (isTouchMob() && !isEditable(ev.target)) ev.preventDefault(); });
  })();

  function normalizeEmbedUrl(rawUrl) {
    return String(rawUrl || "");
  }

  function withResumeTime(url, resumeSec) {
    const sec = Math.floor(Number(resumeSec || 0));
    if (!url || !Number.isFinite(sec) || sec < 5) return url;
    try {
      const u = new URL(url);
      if (/(?:^|\.)cinesrc\.st$/i.test(u.hostname)) {
        // cinesrc.st expects `seek` to be the skip-interval (1-99s), NOT a resume timestamp.
        // Passing resume seconds (e.g. >99s) breaks playback with "Invalid Parameter".
        u.searchParams.delete("seek");
        return u.toString();
      }
      if (/(?:^|\.)(?:vidnest\.fun|vidlink\.pro)$/i.test(u.hostname)) {
        if (!u.searchParams.has("startAt")) u.searchParams.set("startAt", String(sec));
        return u.toString();
      }
      if (/(?:^|\.)(?:youtube\.com|youtube-nocookie\.com)$/i.test(u.hostname) && u.pathname.startsWith("/embed/")) {
        if (!u.searchParams.has("start")) u.searchParams.set("start", String(sec));
        return u.toString();
      }
      return url;
    } catch {
      return url;
    }
  }

  const INDIAN_CINEMA_LANGS = new Set(["hi", "ta", "te", "ml", "kn", "pa", "mr", "bn", "gu", "or"]);

  function buildAnimeServers(x, ep) {
    const al = Number(x.al || 0);
    const tmdb = Number(x.tmdb || 0);
    const epNum = Math.max(1, Number(ep || 1));
    const list = [];

    const tt = (x.k === "Movie" || x.tt === "movie") ? "movie" : "tv";
    let se = Number(x.tmdbSe || 0);
    if (!se && tt === "tv") {
      const titleStr = String(x.t || "");
      const mSe = titleStr.match(/\bseason\s*(\d{1,2})\b/i) || titleStr.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i);
      se = mSe ? Math.max(1, Number(mSe[1])) : 1;
    } else if (!se) {
      se = 1;
    }
    const tmdbSeg = tt === "movie" ? `movie/${tmdb}` : `tv/${tmdb}/${se}/${epNum}`;
    const epArg = tt === "movie" ? 1 : epNum;

    // Primary servers: cinesrc.st & player.vidzee.wtf — NO sandbox-blocker script, so strict iframe sandbox
    // blocks 100% of popup/popunder ads with ZERO "Please Disable Sandbox" errors!
    if (tmdb) {
      const csUrl = tt === "movie"
        ? `https://cinesrc.st/embed/movie/${tmdb}?autoplay=true&color=ff7a18`
        : `https://cinesrc.st/embed/tv/${tmdb}?s=${se}&e=${epNum}&autoplay=true&color=ff7a18`;
      const vzUrl = tt === "movie"
        ? `https://player.vidzee.wtf/embed/movie/${tmdb}`
        : `https://player.vidzee.wtf/embed/tv/${tmdb}/${se}/${epNum}`;
      const isMobView = innerWidth <= 900 && !tvMode;
      if (isMobView) {
        list.push({ type: "HD", name: `S${list.length + 1}`, url: vzUrl, sandboxSafe: true });
        list.push({ type: "ALT HD", name: `S${list.length + 1}`, url: csUrl, sandboxSafe: true });
      } else {
        list.push({ type: "HD", name: `S${list.length + 1}`, url: csUrl, sandboxSafe: true });
        list.push({ type: "ALT HD", name: `S${list.length + 1}`, url: vzUrl, sandboxSafe: true });
      }
    } else if (al) {
      // Fallback ONLY for anime titles without a TMDB ID (rendered unsandboxed so no sandbox error appears).
      list.push({ type: "SUB", name: `S${list.length + 1}`, url: `https://vidnest.fun/anime/${al}/${epArg}/sub`, sandboxSafe: false });
      if (tt === "movie" || !x.dubEp || Number(x.dubEp) >= epNum) {
        list.push({ type: "DUB", name: `S${list.length + 1}`, url: `https://vidnest.fun/anime/${al}/${epArg}/dub`, sandboxSafe: false });
      }
      list.push({ type: "SUB ALT", name: `S${list.length + 1}`, url: `https://vidlink.pro/anime/${al}/${epArg}/sub`, sandboxSafe: false });
      if (tt === "movie" || !x.dubEp || Number(x.dubEp) >= epNum) {
        list.push({ type: "DUB ALT", name: `S${list.length + 1}`, url: `https://vidlink.pro/anime/${al}/${epArg}/dub`, sandboxSafe: false });
      }
    }

    return list;
  }

  function buildCinemaServers(x, season, ep) {
    const tmdb = Number(x.tmdb || 0);
    if (!tmdb) return [];
    const se = Math.max(1, Number(season || 1));
    const epNum = Math.max(1, Number(ep || 1));
    const preferHindi = INDIAN_CINEMA_LANGS.has(String(x.lang || "").toLowerCase());
    const csUrl = x.tmdbType === "tv"
      ? `https://cinesrc.st/embed/tv/${tmdb}?s=${se}&e=${epNum}&autoplay=true&color=ff7a18${preferHindi ? "&subtitlelang=hi" : ""}`
      : `https://cinesrc.st/embed/movie/${tmdb}?autoplay=true&color=ff7a18${preferHindi ? "&subtitlelang=hi" : ""}`;
    const vzUrl = x.tmdbType === "tv"
      ? `https://player.vidzee.wtf/embed/tv/${tmdb}/${se}/${epNum}`
      : `https://player.vidzee.wtf/embed/movie/${tmdb}`;
    const isMobView = innerWidth <= 900 && !tvMode;
    // Both player.vidzee.wtf & cinesrc.st have ZERO sandbox-blocker scripts, so strict sandbox kills all popups/ads!
    // On narrow mobile portrait viewports, put vidzee.wtf first because its compact mobile controls never overlap.
    const ordered = isMobView
      ? [
          { type: "HD", name: "Server", url: vzUrl, sandboxSafe: true },
          { type: "ALT HD", name: "Server", url: csUrl, sandboxSafe: true }
        ]
      : [
          { type: "HD", name: "Server", url: csUrl, sandboxSafe: true },
          { type: "ALT HD", name: "Server", url: vzUrl, sandboxSafe: true }
        ];
    // For theatrical CAM-only titles, use clean player-only ?embed=1 route (zero HDPlay4u chrome, zero ad scripts).
    // Omit sandbox on hdplay4u.net because its embed-guard.js blocks sandboxed iframes while ?embed=1 already removes ads.
    if (x.isCam && x.camUrl && x.tmdbType !== "tv") {
      try {
        const cu = new URL(x.camUrl);
        if (/(?:^|\.)hdplay4u\.net$/i.test(cu.hostname)) cu.searchParams.set("embed", "1");
        ordered.unshift({ type: x.camLabel || "HDCAM", name: "Server", url: cu.toString(), sandboxSafe: !/(?:^|\.)hdplay4u\.net$/i.test(cu.hostname) });
      } catch {}
    }
    return ordered.map((s, i) => ({ ...s, name: `S${i + 1}` }));
  }

  let aniwatchDownUntil = 0;

  async function buildFallbackEpisodes(x) {
    const baseCount = Math.max(
      x?.type === "Movie" || x?.k === "Movie" ? 1 : 0,
      Number(x?.subEp || 0),
      Number(x?.dubEp || 0),
      Number(x?.n || 0)
    );
    const alId = Number(x?.al || 0);
    let total = baseCount || 1;
    const alMap = new Map();
    if (alId || x?.t) {
      try {
        const query = alId
          ? `query($id:Int){Media(id:$id,type:ANIME){episodes streamingEpisodes{title thumbnail}}}`
          : `query($s:String){Media(search:$s,type:ANIME){episodes streamingEpisodes{title thumbnail}}}`;
        const res = await fetchWithTimeout("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query, variables: alId ? { id: alId } : { s: x.t } })
        }, 5500);
        if (res.ok) {
          const json = await res.json();
          const m = json?.data?.Media;
          if (Number(m?.episodes) > total && (!baseCount || Number(m.episodes) <= baseCount + 12)) {
            total = Number(m.episodes);
          }
          for (const se of (m?.streamingEpisodes || [])) {
            const mt = String(se?.title || "").match(/^\s*Episode\s+(\d+)\s*[-:–—]?\s*(.*)$/i);
            if (!mt) continue;
            const num = Number(mt[1]);
            if (num > 0) {
              alMap.set(num, {
                title: mt[2].trim() || `Episode ${num}`,
                thumb: se?.thumbnail || ""
              });
            }
          }
          if (alMap.size > total) total = alMap.size;
        }
      } catch {}
    }
    const maxEp = Math.min(2000, Math.max(1, total));
    const list = [];
    for (let i = 1; i <= maxEp; i++) {
      const info = alMap.get(i);
      list.push({
        num: i,
        id: 0,
        title: info?.title || (x?.type === "Movie" || x?.k === "Movie" ? "Full Movie" : `Episode ${i}`),
        thumb: info?.thumb || "",
        href: "",
        synthetic: true
      });
    }
    return list;
  }

  async function fetchEpisodes(aid) {
    if (!aid) return [];
    if (epCache.has(aid)) return epCache.get(aid);
    const item = findByAid(aid);
    // Try aniwatch.co.at quickly with circuit-breaker if it's down/blocked
    if (Date.now() >= aniwatchDownUntil) {
      try {
        const data = await fetchJsonWithTimeout(`${ANIWATCH_API}/episode/list/${aid}`, 3500);
        const doc = new DOMParser().parseFromString(data.html || "", "text/html");
        const eps = [...doc.querySelectorAll(".ep-item")].map((el, idx) => ({
          num: Number(el.dataset.number || idx + 1),
          id: Number(el.dataset.id || 0),
          title: (el.querySelector(".ep-name")?.textContent || el.getAttribute("title") || `Episode ${idx + 1}`).trim(),
          href: el.getAttribute("href") || ""
        })).filter(ep => ep.id > 0);
        if (eps.length) {
          epCache.set(aid, eps);
          return eps;
        }
      } catch {
        aniwatchDownUntil = Date.now() + 5 * 60 * 1000;
      }
    }
    const fallbackEps = await buildFallbackEpisodes(item || { n: 1 });
    epCache.set(aid, fallbackEps);
    return fallbackEps;
  }

  async function fetchServers(epId) {
    if (!epId) return [];
    if (srvCache.has(epId)) return srvCache.get(epId);
    const data = await fetchJsonWithTimeout(`${ANIWATCH_API}/episode/servers/${epId}`, 8500);
    const doc = new DOMParser().parseFromString(data.html || "", "text/html");
    const list = [];
    for (const el of doc.querySelectorAll(".server-item")) {
      const hash = el.dataset.hash || "";
      let url = "";
      try { url = atob(hash); } catch {}
      url = normalizeEmbedUrl(url);
      if (/^https?:\/\//i.test(url)) {
        list.push({
          type: (el.dataset.type || "sub").toUpperCase(),
          name: (el.dataset.serverName || "Server").trim(),
          url
        });
      }
    }
    const cleanList = list.filter(s => !isBlockedEmbed(s.url));
    srvCache.set(epId, cleanList);
    return cleanList;
  }

  /* ================= DETAIL SHEET ================= */
  function renderEpisodeRows(x) {
    if (x.isComic) {
      const m = comicManifestCache.get(x.cmId) || (x.chapters ? normalizeComicManifest(x.cmId, { chapters: x.chapters }) : null);
      if (m && m.chapters.length) {
        const cw = getSavedProgress(x.id);
        return m.chapters.map(ch => {
          const isCur = cw && cw.ep === ch.num && cw.dur > 0 && cw.dur < 1000;
          const pctBar = isCur ? Math.max(6, Math.min(96, cw.pct || 0)) : 0;
          const pgLbl = `${ch.pages.length} ${ch.pages.length === 1 ? "page" : "pages"}`;
          return `<button type="button" class="ep${isCur ? " is-current" : ""}" data-play-id="${x.id}" data-play-ep="${ch.num}" data-play-pct="${isCur ? cw.pct : 0}" data-play-time="${isCur ? cw.t : 1}" data-play-season="1">`
            + `<span class="n">${ch.num}</span>`
            + `<span class="info"><b class="ep-t">${esc(ch.title)}</b><span class="ep-dur-inline">${pgLbl}${isCur && cw.t > 1 ? ` · Resume p. ${cw.t}` : ""}</span>${pctBar ? `<span class="ep-prog" style="width:${pctBar}%"></span>` : ""}</span>`
            + `<span class="dur">${pgLbl}</span></button>`;
        }).join("");
      }
      if (comicManifestCache.get(x.cmId) === undefined && !x.chapters) {
        return `<div class="ep-loading">Checking Donut Watch chapters…</div>`;
      }
      const actionNote = x.embed
        ? "Opens directly inside Donut Watch."
        : "Chapters are being added to Donut Watch Reader.";
      return `<div class="ep-loading" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between">`
        + `<span>${esc(actionNote)}</span>`
        + `<a class="player-tool-btn" href="${esc(x.readUrl)}" target="_blank" rel="noopener" style="text-decoration:none">Open in New Tab ↗</a>`
        + `</div>`;
    }
    if (x.isSport && Array.isArray(x.sportServers)) {
      const thumbImg = x.art || x.poster || "watch-hero-sports.jpg";
      return x.sportServers.map((s, i) => `<button type="button" class="ep" data-play-id="${x.id}" data-play-ep="${i + 1}" data-play-pct="0" data-play-time="0" data-play-season="1">`
        + `<span class="thumb" style="background:${grad(x)}"><img src="${esc(thumbImg)}" alt="" loading="lazy" decoding="async"><span class="pc">${PLAY}</span></span>`
        + `<span class="info"><b class="ep-t">${esc(x.isHighlight ? "Official Highlights" : `Stream ${i + 1}`)}</b><span class="ep-dur-inline">${esc(x.isLive ? "LIVE" : "HD")}</span></span>`
        + `<span class="dur">${x.isLive ? "LIVE" : "HD"}</span></button>`).join("");
    }
    if (x.aid) {
      if (!epCache.has(x.aid)) {
        return `<div class="ep-loading">Loading episodes…</div>`;
      }
      const eps = epCache.get(x.aid) || [];
      if (!eps.length) {
        return `<div class="ep-loading">No playable episodes found for this title yet.</div>`;
      }
      const q = epFilter.trim().toLowerCase();
      const filtered = q
        ? eps.filter(ep => String(ep.num) === q || ep.title.toLowerCase().includes(q))
        : eps;
      const CHUNK = 50;
      const chunks = [];
      for (let i = 0; i < filtered.length; i += CHUNK) {
        const s = filtered[i].num;
        const e = filtered[Math.min(i + CHUNK - 1, filtered.length - 1)].num;
        chunks.push({ startIdx: i, label: `${s}–${e}` });
      }
      if (epRangeStart >= filtered.length) epRangeStart = 0;
      const slice = filtered.slice(epRangeStart, epRangeStart + CHUNK);
      const thumbImg = x.art || x.poster;
      const dur = x.dur || "24m";
      const cw = getSavedProgress(x.id);

      const rangeBar = chunks.length > 1
        ? `<div class="season-row" role="group" aria-label="Episode ranges">${chunks.map(c =>
            `<button type="button" class="chip season${epRangeStart === c.startIdx ? " on" : ""}" data-ep-range="${c.startIdx}">${esc(c.label)}</button>`
          ).join("")}</div>`
        : "";

      const filterInput = eps.length > 12
        ? `<div class="ep-toolbar"><input id="epJumpInput" class="ep-jump" type="search" value="${esc(epFilter)}" placeholder="Jump to ep # or title…" aria-label="Filter episodes"></div>`
        : "";

      return filterInput + rangeBar + slice.map(ep => {
        const isResumable = cw && cw.ep === ep.num && cw.t > 5;
        const pctBar = isResumable ? Math.max(8, Math.min(96, cw.pct || 25)) : 0;
        const epThumb = ep.thumb || thumbImg;
        const thumbBg = epThumb ? `<img src="${esc(epThumb)}" alt="" loading="lazy">` : "";
        const synopsis = isResumable
          ? `Resume ${x.t} · Episode ${ep.num} from ${fmtTime(cw.t)} — stream in HD with Sub & Dub.`
          : `${ep.title} — Episode ${ep.num} of ${x.t}. Stream cleanly in HD with Sub & Dub audio options.`;
        return `<button type="button" class="ep${isResumable ? " is-current" : ""}" data-play-id="${x.id}" data-play-ep="${ep.num}" data-play-pct="${isResumable ? cw.pct : 0}" data-play-time="${isResumable ? cw.t : 0}" data-play-season="1">`
          + `<span class="n">${ep.num}</span>`
          + `<span class="thumb" style="background:${grad(x)}">${thumbBg}<span class="pc">${PLAY}</span>${pctBar ? `<span class="ep-prog" style="width:${pctBar}%"></span>` : ""}</span>`
          + `<span class="info"><b class="ep-t">${ep.num}. ${esc(ep.title)}</b><span class="ep-dur-inline">${esc(dur)}${isResumable ? ` · Resume ${fmtTime(cw.t)}` : ""}</span><span class="ep-desc-inline">${isResumable ? `Resume from ${fmtTime(cw.t)}` : "Available in Sub &amp; Dub"}</span></span>`
          + `<span class="ep-synopsis">${esc(synopsis)}</span>`
          + `<span class="dur">${esc(dur)}</span></button>`;
      }).join("");
    }

    if (x.type === "Movie") {
      const cw = getSavedProgress(x.id);
      const thumbImg = x.art || x.poster;
      const pctBar = cw?.t > 5 ? Math.max(8, Math.min(96, cw.pct || 25)) : 0;
      const thumbBg = thumbImg
        ? `<img src="${esc(thumbImg)}" alt="" loading="lazy">`
        : `<span class="g" style="font-size:${glSize(x, 34)}px">${esc(x.gl)}</span>`;
      return `<button type="button" class="ep" data-play-id="${x.id}" data-play-ep="1" data-play-pct="${cw?.pct || 0}" data-play-time="${cw?.t || 0}" data-play-season="1"><span class="n">▶</span>`
        + `<span class="thumb" style="background:${grad(x)}">${thumbBg}<span class="pc">${PLAY}</span>${pctBar ? `<span class="ep-prog" style="width:${pctBar}%"></span>` : ""}</span>`
        + `<span class="info"><b class="ep-t">Full Movie${cw?.t > 5 ? ` · Resume at ${fmtTime(cw.t)}` : ""}</b><span class="ep-dur-inline">${esc(x.e)}</span><span class="ep-desc-inline">${esc(x.d)}</span></span>`
        + `<span class="ep-synopsis">${esc(x.d)}</span>`
        + `<span class="dur">${esc(x.e)}</span></button>`;
    }

    const seasons = seasonsOf(x);
    const count = seasonEpisodeCount(x, currentSeason);
    const thumbImg = x.art || x.poster;
    const dur = "45m";
    const cw = getSavedProgress(x.id);
    let out = `<div class="season-row" role="group" aria-label="Seasons">${Array.from({ length: seasons }, (_, i) =>
      `<button type="button" class="chip season${currentSeason === i + 1 ? " on" : ""}" data-select-season="${i + 1}">Season ${i + 1}</button>`
    ).join("")}</div>`;
    for (let i = 1; i <= Math.min(epShown, count); i++) {
      const isResumable = cw && cw.season === currentSeason && cw.ep === i && cw.t > 5;
      const pctBar = isResumable ? Math.max(8, Math.min(96, cw.pct || 25)) : 0;
      const thumbBg = thumbImg
        ? `<img src="${esc(thumbImg)}" alt="" loading="lazy">`
        : `<span class="g" style="font-size:${glSize(x, 34)}px">${esc(x.gl)}</span>`;
      const epSyn = isResumable
        ? `Resume Season ${currentSeason} Episode ${i} at ${fmtTime(cw.t)}. ${x.d}`
        : `${x.d}`;
      out += `<button type="button" class="ep${isResumable ? " is-current" : ""}" data-play-id="${x.id}" data-play-ep="${i}" data-play-pct="${isResumable ? cw.pct : 0}" data-play-time="${isResumable ? cw.t : 0}" data-play-season="${currentSeason}"><span class="n">${i}</span>`
        + `<span class="thumb" style="background:${grad(x)}">${thumbBg}<span class="pc">${PLAY}</span>${pctBar ? `<span class="ep-prog" style="width:${pctBar}%"></span>` : ""}</span>`
        + `<span class="info"><b class="ep-t">${i}. Episode ${i} (S${currentSeason})</b><span class="ep-dur-inline">${dur}${isResumable ? ` · Resume ${fmtTime(cw.t)}` : ""}</span><span class="ep-desc-inline">${isResumable ? `Resume from ${fmtTime(cw.t)}` : `Stream on Donut Watch · HD`}</span></span>`
        + `<span class="ep-synopsis">${esc(epSyn)}</span>`
        + `<span class="dur">${dur}</span></button>`;
    }
    if (epShown < count) out += `<button type="button" class="more-btn" data-more-eps="1">Show more episodes (${count - epShown} remaining)</button>`;
    return out;
  }

  function openDetail(id, keepScroll) {
    const x = byId(id);
    if (!x) return;
    if (currentDetail !== id) {
      currentDetail = id;
      detailTab = "episodes";
      currentSeason = 1;
      epShown = 12;
      epRangeStart = 0;
      epFilter = "";
    }
    const inList = !!state.watchlist[id];
    const liked = !!state.liked[id];
    const sameType = CATALOG.filter(y => y.id !== id && y.section === x.section && (y.g || []).some(g => (x.g || []).includes(g)));
    const sameRest = CATALOG.filter(y => y.id !== id && y.section === x.section && !sameType.includes(y));
    const similar = sameType.concat(sameRest).slice(0, 12);

    const heroBgImg = x.art || x.poster;
    const heroArt = heroBgImg
      ? `<img id="detailHeroImg" src="${esc(heroBgImg)}" alt="Artwork for ${esc(x.t)}" decoding="async">`
      : `<div class="art" style="background:${grad(x)}"><div class="stars"></div><div class="glyph" style="font-size:${glSize(x, 170)}px">${esc(x.gl)}</div></div>`;
    const watchHead = x.isComic ? "Read" : (x.isSport ? (x.isHighlight ? "Watch" : "Streams") : (x.type === "Movie" ? "Watch" : "Episodes"));
    const watchSub = x.isComic
      ? "Donut Watch"
      : x.isSport
        ? (x.isHighlight ? esc(x.e) : esc(x.isLive ? "LIVE NOW" : x.statusLabel))
        : (x.aid
          ? `${esc(x.e)}${x.subEp ? ` · ${x.subEp} Sub` : ""}${x.dubEp ? ` · ${x.dubEp} Dub` : ""}`
          : esc(x.e));
    const cw = getSavedProgress(id);
    const primaryLabel = x.isComic
      ? (x.embed ? "Read" : "Read ↗")
      : x.isSport
        ? (x.isHighlight ? "Watch Highlights" : (x.isLive ? "Watch Live" : "Watch Stream"))
        : cw
          ? (x.type === "Movie" ? `Resume (${fmtTime(cw.t)})` : `Resume S${cw.season} E${cw.ep}`)
          : "Play";
    const statusLine = x.isSport
      ? ""
      : x.isComic
        ? (x.embed ? "Read chapters directly inside Donut Watch" : "Opens in a dedicated reader tab")
        : (cw
          ? `Continue from ${x.type === "Movie" ? fmtTime(cw.t) : `Season ${cw.season} · Episode ${cw.ep} (${fmtTime(cw.t)})`}`
          : (x.aid ? "Available in Sub & Dub · Ready to Watch" : "Stream in HD · Instant Playback on Donut Watch"));

    const LANG_NAMES = {
      en: "English", hi: "Hindi", ja: "Japanese", ko: "Korean", zh: "Chinese",
      es: "Spanish", fr: "French", de: "German", it: "Italian", pt: "Portuguese",
      ru: "Russian", tr: "Turkish", ta: "Tamil", te: "Telugu", ml: "Malayalam",
      bn: "Bengali", pa: "Punjabi", mr: "Marathi", th: "Thai", ar: "Arabic"
    };
    const langLabel = LANG_NAMES[String(x.lang || "").toLowerCase()] || (x.lang ? String(x.lang).toUpperCase() : "Multi");
    const infoRows = x.isSport
      ? [
          ["League", x.league || "Sports"],
          ["Status", x.isLive ? "LIVE NOW" : (x.statusLabel || "Scheduled")],
          ["Quality", "HD"]
        ]
      : [
          ["Section", x.section || "Cinema"],
          ["Format", x.type || "Movie"],
          ["Language", langLabel],
          ["Year", String(x.y || "—")],
          ...(x.type === "Movie"
            ? [["Quality", "HD"]]
            : [
                ["Seasons", String(seasonsOf(x) || 1)],
                ["Episodes", String(x.n || "—")]
              ]),
          ...(x.s ? [["Rating", `★ ${Number(x.s).toFixed(1)} / 10`]] : [])
        ];
    const infoCardHTML = `<aside class="detail-info-card" aria-label="Title information">`
      + infoRows.map(([k, v]) => `<div class="dic-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")
      + `</aside>`;
    const titleBlock = x.logo
      ? `<div class="detail-title-wrap"><img class="detail-title-logo" id="detailTitleLogo" src="${esc(x.logo)}" alt="${esc(x.t)}" decoding="async"><h2 class="detail-title-fallback" id="detailTitleFallback" hidden>${esc(x.t)}</h2></div>`
      : `<h2 class="detail-title-text">${esc(x.t)}</h2>`;

    const BACKICON = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`;
    const collection = findCollection(x);

    $("#sheetHost").innerHTML = `<div class="sheet detail-sheet is-fullscreen" role="dialog" aria-modal="true" aria-label="${esc(x.t)}">`
      + (heroBgImg && !tvMode ? `<div class="detail-ambient-bg" aria-hidden="true"><img src="${esc(heroBgImg)}" alt="" decoding="async"></div>` : "")
      + `<button type="button" class="close-x detail-back-btn" data-close-overlay="1" aria-label="Back">${BACKICON}</button>`
      + `<button type="button" class="close-x detail-close-x-mob" data-close-overlay="1" aria-label="Close">${XICON}</button>`
      + `<div class="detail-hero">${heroArt}<div class="shade"></div>`
      + `<div class="dh-inner">`
      + `<div class="dh-main">`
      + `<span class="type-badge ${typeClass(x)}" style="font-size:11px;padding:5px 11px">${esc(x.section.toUpperCase())} · ${badgeLabel(x)}</span>`
      + titleBlock
      + (!x.isSport && (x.g || []).length ? `<p class="dh-genres">${esc((x.g || []).join("  •  "))}</p>` : "")
      + (statusLine ? `<p class="dh-status-line">${esc(statusLine)}</p>` : "")
      + `<div class="detail-actions">`
      + `<button type="button" class="btn-play" data-play-id="${id}" data-play-ep="${cw?.ep || 1}" data-play-pct="${cw?.pct || 0}" data-play-time="${cw?.t || 0}" data-play-season="${cw?.season || 1}">${PLAY} <span>${esc(primaryLabel)}</span></button>`
      + `<button type="button" class="dh-circle-btn${inList ? " on" : ""}" data-toggle-wl="${id}" title="${inList ? "In My List" : "Add to My List"}" aria-label="${inList ? "In My List" : "Add to My List"}">${inList ? CHECK : PLUS}</button>`
      + `<button type="button" class="dh-circle-btn${liked ? " liked" : ""}" data-toggle-like="${id}" title="${liked ? "Liked" : "Like"}" aria-label="${liked ? "Liked" : "Like"}">${HEART}</button>`
      + `<button type="button" class="dh-circle-btn" data-share-detail="${id}" title="Share" aria-label="Share">${SHAREICON}</button>`
      + `</div>`
      + `<div class="detail-meta dh-meta-inline">${x.isSport ? `<span class="pill${x.isLive ? " age-pill" : ""}">${esc(x.isLive ? "LIVE NOW" : x.statusLabel)}</span><span>${esc(x.league)}</span><span class="pill">HD</span>` : `<span>${x.y}</span><span class="pill age-pill">${esc(x.a)}</span><span class="pill">HD</span><span class="score">★ ${Number(x.s || 8.0).toFixed(1)}</span><span>${esc(x.e)}</span>`}</div>`
      + `<p class="detail-director" id="detailDirector" hidden></p>`
      + (x.d ? `<p class="detail-desc dh-desc-inline">${esc(x.d)}</p>` : "")
      + `</div>`
      + infoCardHTML
      + `</div></div>`
      + `<div class="detail-body">`
      + `<div class="mobile-detail-head"><span class="dm-brand">${esc(x.section.toUpperCase())} · DONUT WATCH</span><h2>${esc(x.t)}</h2></div>`
      + `<div class="detail-meta dm-meta-mob">${x.isSport ? `<span class="pill${x.isLive ? " age-pill" : ""}">${esc(x.isLive ? "LIVE NOW" : x.statusLabel)}</span><span>${esc(x.league)}</span><span class="pill">HD</span>` : `<span>${x.y}</span><span class="pill age-pill">${esc(x.a)}</span><span class="pill lang-pill">${esc(langLabel)}</span>${x.type !== "Movie" && seasonsOf(x) > 1 ? `<span>${seasonsOf(x)} Seasons</span>` : ""}<span>${esc(x.e)}</span><span class="pill">HD</span><span class="score">★ ${Number(x.s || 8.0).toFixed(1)}</span><span class="meta-genres">${esc((x.g || []).join(" · "))}</span><span class="pill type-pill">${esc(x.section)} · ${esc(x.sub)}</span>`}</div>`
      + `<p class="detail-director dm-director-mob" id="detailDirectorMob" hidden></p>`
      + (statusLine ? `<p class="dm-status">${esc(statusLine)}</p>` : "")
      + `<div class="detail-actions dm-actions-mob">`
      + `<button type="button" class="btn-play" style="height:52px" data-play-id="${id}" data-play-ep="${cw?.ep || 1}" data-play-pct="${cw?.pct || 0}" data-play-time="${cw?.t || 0}" data-play-season="${cw?.season || 1}">${PLAY} <span>${esc(primaryLabel)}</span></button>`
      + `</div>`
      + (x.d ? `<p class="detail-desc dm-desc-mob">${esc(x.d)}</p>` : "")
      + `<div class="dm-icon-bar" role="group" aria-label="Title actions">`
      + `<button type="button" class="dm-icon-btn${inList ? " on" : ""}" data-toggle-wl="${id}">${inList ? CHECK : PLUS}<span>${inList ? "In My List" : "My List"}</span></button>`
      + `<button type="button" class="dm-icon-btn${liked ? " on" : ""}" data-toggle-like="${id}">${THUMBUP}<span>${liked ? "Liked" : "Rate"}</span></button>`
      + `<button type="button" class="dm-icon-btn" data-share-detail="${id}">${SHAREICON}<span>Share</span></button>`
      + `</div>`
      + `<div class="dm-tabs" role="tablist">`
      + `<button type="button" role="tab" aria-selected="${detailTab === "episodes"}" class="dm-tab-btn${detailTab === "episodes" ? " on" : ""}" data-detail-tab="episodes">${watchHead}</button>`
      + `<button type="button" role="tab" aria-selected="${detailTab === "similar"}" class="dm-tab-btn${detailTab === "similar" ? " on" : ""}" data-detail-tab="similar">More Like This</button>`
      + `</div>`
      + `<div class="detail-eps-panel${detailTab === "episodes" ? " is-active" : ""}">`
      + `<div class="eps-head"><h3>${watchHead}</h3><span>${watchSub}</span></div>`
      + `<div id="detailEpsHost">${renderEpisodeRows(x)}</div>`
      + `</div>`
      + (x.isSport && !x.isHighlight ? `<div id="detailLiveCenterHost" class="detail-extra-sec" hidden></div>` : "")
      + `<div id="detailCastHost" class="detail-extra-sec" hidden></div>`
      + `<div id="detailTrailersHost" class="detail-extra-sec" hidden></div>`
      + (collection.items.length ? `<div class="similar detail-extra-sec"><h3>Part of ${esc(collection.name)} Collection</h3>${wrapRow(collection.name, `<div class="row">${collection.items.map(y => cardHTML(y, 0)).join("")}</div>`)}</div>` : "")
      + `<div id="detailCommentsHost" class="detail-extra-sec"></div>`
      + (similar.length ? `<div class="similar detail-similar-panel${detailTab === "similar" ? " is-active" : ""}"><h3>More Like This</h3>${wrapRow("More Like This", `<div class="row">${similar.map(y => cardHTML(y, 0)).join("")}</div>`)}</div>` : "")
      + `</div></div>`;

    const logoImg = $("#detailTitleLogo");
    if (logoImg) {
      logoImg.addEventListener("error", () => {
        logoImg.hidden = true;
        const fb = $("#detailTitleFallback");
        if (fb) fb.hidden = false;
      }, { once: true });
    }
    const dHeroImg = $("#detailHeroImg");
    if (dHeroImg) {
      const checkHeroRatio = () => {
        if (dHeroImg.naturalWidth > 0 && dHeroImg.naturalHeight > 0 && dHeroImg.naturalWidth < dHeroImg.naturalHeight * 1.15) {
          dHeroImg.closest(".detail-hero")?.classList.add("is-portrait-hero");
        }
      };
      if (dHeroImg.complete) checkHeroRatio();
      else dHeroImg.addEventListener("load", checkHeroRatio, { once: true });
    }

    showOverlay(keepScroll);
    initRowArrows($("#sheetHost"));
    bindEpJumpInput(x);
    if (!keepScroll && tvMode) requestAnimationFrame(() => $("#sheetHost .btn-play")?.focus({ preventScroll: true }));

    if (!x.isSport) {
      // Frame-1 instant hydrate from memory/sessionStorage before triggering background refresh
      const cachedMeta = getCachedDetailMeta(x);
      if (cachedMeta) {
        applyEnrichedMeta(cachedMeta);
      } else if (!x.isComic && (x.art || x.poster)) {
        renderTrailersSection([
          { ytId: "", href: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${x.t}${x.y ? ` ${x.y}` : ""} official trailer`)}`, title: `${x.t} — Official Trailer`, thumb: x.art || x.poster },
          { ytId: "", href: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${x.t} ${x.y || ""} teaser trailer`)}`, title: `${x.t} — Teaser`, thumb: x.art || x.poster }
        ]);
      }
      if (!cachedMeta) void enrichDetailAsync(x, id);
      void loadDetailComments(x, id);
    }
    if (x.isSport && !x.isHighlight) startLiveMatchCenter(x, id);
    else stopLiveMatchCenter();

    if (x.isComic && !comicManifestCache.has(x.cmId)) {
      fetchComicManifest(x).then(() => {
        if (currentDetail === id && $("#overlay").classList.contains("open")) {
          const host = $("#detailEpsHost");
          if (host) host.innerHTML = renderEpisodeRows(x);
        }
      }).catch(() => {});
    }
    if (x.aid && !epCache.has(x.aid)) {
      fetchEpisodes(x.aid).then(() => {
        if (currentDetail === id && $("#overlay").classList.contains("open")) {
          const host = $("#detailEpsHost");
          if (host) {
            host.innerHTML = renderEpisodeRows(x);
            bindEpJumpInput(x);
          }
        }
      }).catch(async () => {
        const fb = await buildFallbackEpisodes(x);
        epCache.set(x.aid, fb);
        if (currentDetail === id && $("#overlay").classList.contains("open")) {
          const host = $("#detailEpsHost");
          if (host) {
            host.innerHTML = renderEpisodeRows(x);
            bindEpJumpInput(x);
          }
        }
      });
    }
  }

  function bindEpJumpInput(x) {
    const inp = $("#epJumpInput");
    if (!inp) return;
    const host = $("#detailEpsHost") || $("#mobPlayerEpsHost");
    const hostObj = currentDetail !== null ? byId(currentDetail) : (player.id !== null ? byId(player.id) : null);
    inp.addEventListener("input", () => {
      epFilter = inp.value;
      epRangeStart = 0;
      if (host && hostObj) {
        host.innerHTML = renderEpisodeRows(hostObj);
        bindEpJumpInput(hostObj);
        const reFocus = $("#epJumpInput");
        if (reFocus) {
          reFocus.focus();
          reFocus.setSelectionRange(reFocus.value.length, reFocus.value.length);
        }
      }
    });
  }

  /* ================= LIVE PLAYER ================= */
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }

  function updateLocalPlayerUI() {
    const pct = player.dur ? (player.t / player.dur) * 100 : 0;
    const f = $("#seekFill"), k = $("#seekKnob"), t = $("#ctlTime"), b = $("#bigToggle"), c = $("#ctlPlay");
    if (!f) return;
    f.style.width = pct + "%";
    k.style.left = pct + "%";
    t.textContent = `${fmtTime(player.t)} / ${fmtTime(player.dur)}`;
    b?.classList.toggle("hide", player.playing);
    if (c) {
      c.innerHTML = player.playing
        ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="#fff"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>'
        : PLAY;
    }
  }

  function toggleLocalPlay() {
    player.playing = !player.playing;
    if (party.id) partySync({ type: player.playing ? "resume" : "pause", id: player.id, time: player.t });
    clearInterval(player.timer);
    if (player.playing) {
      player.timer = setInterval(() => {
        player.t += 1;
        if (player.t >= player.dur) {
          player.t = player.dur;
          player.playing = false;
          clearInterval(player.timer);
          toast("Finished — thanks for watching on Donut Watch");
        }
        updateLocalPlayerUI();
        if (player.t % 5 === 0) saveProgress(player.id, player.ep, player.season, Math.round((player.t / player.dur) * 100), player.dur, player.t, false);
      }, 1000);
    }
    updateLocalPlayerUI();
    saveProgress(player.id, player.ep, player.season, Math.round((player.t / player.dur) * 100), player.dur, player.t, false);
  }

  function saveProgress(id, ep, season, pct, durSec, curSec, refreshMain = true) {
    if (id === null || id === undefined) return;
    if (!getSignedInUserId()) return;
    const dur = Math.max(60, Math.floor(durSec || 1440));
    const cur = Math.max(0, Math.min(dur, Math.floor(curSec ?? ((pct || 0) * dur / 100))));
    const clampedPct = Math.max(1, Math.min(99, Math.round(pct || ((cur / dur) * 100) || 1)));
    const leftMin = Math.max(1, Math.round((dur - cur) / 60));
    const savedObj = byId(id);
    const leftLabel = savedObj?.isComic
      ? comicLeftLabel(savedObj, { ep: ep || 1, t: cur, dur, pct: clampedPct })
      : (leftMin >= 60 ? `${Math.floor(leftMin / 60)}h ${leftMin % 60}m left` : `${leftMin}m left`);
    const entry = {
      id,
      ep: ep || 1,
      season: season || 1,
      t: cur,
      dur,
      pct: clampedPct,
      left: leftLabel,
      at: Date.now()
    };
    if (savedObj) {
      const sk = itemKey(savedObj);
      if (state.cwDeleted[sk]) delete state.cwDeleted[sk];
    }
    state.continueWatching = state.continueWatching.filter(c => c.id !== id);
    state.continueWatching.unshift(entry);
    saveState(true);
    if (refreshMain) renderMain();
  }

  function renderLocalPlayer(x) {
    const bgImg = x.art || x.poster;
    const art = bgImg
      ? `<img src="${esc(bgImg)}" alt="">`
      : `<div class="art" style="background:${grad(x)}"><div class="stars"></div><div class="glyph" style="font-size:${glSize(x, 190)}px">${esc(x.gl)}</div></div>`;
    const epLabel = x.type === "Movie" ? "Movie" : `S${player.season} E${player.ep}`;
    $("#sheetHost").innerHTML = `<div class="sheet player-sheet" id="playerSheet" role="dialog" aria-modal="true" aria-label="Player">`
      + `<div class="screen" id="playerScreen">${art}<div class="vig"></div>`
      + `<div class="now"><small>${esc(x.section)} · ${esc(epLabel)}</small><h3>${esc(x.t)}</h3></div>`
      + `<button type="button" class="close-x" data-close-overlay="1" aria-label="Close player">${XICON}</button>`
      + `<button type="button" class="big-toggle" id="bigToggle" data-local-toggle="1" aria-label="Play">${PLAY.replace('width="14" height="16"', 'width="24" height="28"')}</button>`
      + `<div class="controls"><div class="seek" id="seekBar"><div class="track"><div class="fill" id="seekFill"></div><div class="knob" id="seekKnob"></div></div></div>`
      + `<div class="ctl-row"><button type="button" class="ctl-btn" id="ctlPlay" data-local-toggle="1" aria-label="Play or pause">${PLAY}</button>`
      + `<button type="button" class="ctl-btn" data-local-skip="-10" aria-label="Back 10 seconds"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 5 12l6 7M19 5l-6 7 6 7"/></svg></button>`
      + `<button type="button" class="ctl-btn" data-local-skip="10" aria-label="Forward 10 seconds"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m13 5 6 7-6 7M5 5l6 7-6 7"/></svg></button>`
      + `<span class="ctl-time" id="ctlTime">0:00 / ${fmtTime(player.dur)}</span>`
      + `<div class="ctl-right"><button type="button" class="ctl-chip" data-toast-msg="Subtitles: English">CC</button>`
      + `<button type="button" class="ctl-chip" data-toast-msg="Quality: 1080p">1080p</button></div>`
      + `</div></div></div>`
      + `<div class="player-bar"><div class="player-bar-title"><h3>${esc(x.t)}</h3>${x.type === "Movie" ? "" : `<span class="player-ep-tag">${esc(epLabel)}</span>`}</div>`
      + `<div class="player-bar-actions"><button type="button" class="player-tool-btn" data-toggle-wl="${x.id}">${state.watchlist[x.id] ? CHECK + " Listed" : PLUS + " Watchlist"}</button>`
      + `<button type="button" class="player-tool-btn" data-open-detail="${x.id}">${x.type === "Movie" ? "Details" : "Episodes"}</button>`
      + `<button type="button" class="player-close-btn" data-close-overlay="1" aria-label="Close player">${XICON}<span>Close</span></button></div></div></div>`;
    updateLocalPlayerUI();
    const seek = $("#seekBar");
    seek?.addEventListener("click", ev => {
      const r = seek.getBoundingClientRect();
      player.t = Math.round(player.dur * Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)));
      updateLocalPlayerUI();
      saveProgress(player.id, player.ep, player.season, Math.round((player.t / player.dur) * 100), player.dur, player.t, false);
    });
  }

  function startStreamProgressTracker(id) {
    clearInterval(player.streamTimer);
    if (!getSignedInUserId()) return;
    player.streamTimer = setInterval(() => {
      if (player.id !== id || !player.embedUrl) {
        clearInterval(player.streamTimer);
        return;
      }
      // Do NOT advance the playback clock while the stream iframe is still loading
      if (player.loading) return;
      partySetTime(player.t + 5);
      if (player.t > player.dur) player.dur = player.t + 120;
      saveProgress(player.id, player.ep, player.season, Math.round((player.t / player.dur) * 100), player.dur, player.t, false);
    }, 5000);
  }

  function renderPlayerShell(x, statusMsg) {
    const bgImg = x.art || x.poster;
    const backdrop = bgImg
      ? `<img src="${esc(bgImg)}" alt="">`
      : `<div class="art" style="background:${grad(x)}"><div class="stars"></div><div class="glyph" style="font-size:${glSize(x, 190)}px">${esc(x.gl)}</div></div>`;
    const epLabel = x.type === "Movie" ? "Movie" : (x.tmdbType === "tv" ? `S${player.season} E${player.ep}` : `Episode ${player.ep}`);
    const epTag = x.isComic ? (x.isManga ? "MANGA" : "COMICS") : (x.isSport ? (x.isHighlight ? "HIGHLIGHTS" : (x.isLive ? "LIVE" : "HD")) : epLabel);
    const playerSubtitle = () => player.epTitle || (x.isSport
      ? (x.isLive ? "Live event" : (x.isHighlight ? "Match highlights" : x.section))
      : x.type === "Movie"
        ? [x.sub, x.y].filter(Boolean).join(" · ") || x.section
        : x.isComic
          ? x.section
          : (x.tmdbType === "tv" ? `Season ${player.season} · Episode ${player.ep}` : `Episode ${player.ep}`));
    const hasEmbed = Boolean(player.embedUrl) && !isBlockedEmbed(player.embedUrl);
    document.body.classList.toggle("dw-streaming", hasEmbed);
    document.documentElement.classList.toggle("dw-streaming", hasEmbed);
    const liveUrl = hasEmbed ? ((x.isSport || x.isComic) ? player.embedUrl : withResumeTime(player.embedUrl, player.t)) : "";
    const retryBtn = statusMsg?.canRetry
      ? `<button type="button" class="screen-retry-btn" data-play-id="${x.id}" data-play-ep="${player.ep}" data-play-time="${player.t || 0}" data-play-season="${player.season || 1}">Retry</button>`
      : "";
    const sandboxAttr = hasEmbed && shouldSandboxEmbed(liveUrl)
      ? ' sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"'
      : "";
    const nextSrvIdx = player.servers.length > 1 ? ((player.activeServerIdx + 1) % player.servers.length) : -1;
    const nextSrvLabel = nextSrvIdx >= 0 ? (x.isSport ? `S${nextSrvIdx + 1}` : `${player.servers[nextSrvIdx].name} · ${player.servers[nextSrvIdx].type}`) : "";
    const switchHintBtn = nextSrvIdx >= 0
      ? `<button type="button" class="player-switch-hint" id="playerSwitchHint" data-select-server="${nextSrvIdx}" hidden>Try ${esc(nextSrvLabel)} →</button>`
      : "";
    const screenContent = hasEmbed
      ? `<div class="player-loading" id="playerLoading" aria-hidden="true"><span class="player-spinner"></span><span>Loading stream…</span>${switchHintBtn}</div>`
        + `<iframe class="embed-frame" id="watchFrame" src="${esc(liveUrl)}"${sandboxAttr} allow="fullscreen; autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="Donut Watch — ${esc(x.t)} ${esc(epTag)}"></iframe>`
      : `${backdrop}<div class="vig"></div><div class="screen-status"><div class="screen-status-box"><h4>${esc(statusMsg.title)}</h4><p>${esc(statusMsg.body)}</p>${retryBtn}</div></div>`;

    const srvChips = player.servers.length > 1
      ? `<div class="player-servers" role="group" aria-label="Servers">${player.servers.map((srv, idx) => {
          const shortLbl = x.isSport ? `S${idx + 1}` : `${srv.name} · ${srv.type}`;
          return `<button type="button" class="srv-chip${idx === player.activeServerIdx ? " on" : ""}" data-select-server="${idx}">${esc(shortLbl)}</button>`;
        }).join("")}</div>`
      : "";

    let prevTarget = null;
    let nextTarget = null;
    if (x.aid) {
      const eps = epCache.get(x.aid) || [];
      if (eps.length) {
        const curIdx = eps.findIndex(e => e.num === player.ep);
        if (curIdx > 0) prevTarget = { se: 1, ep: eps[curIdx - 1].num, label: `‹ Ep ${eps[curIdx - 1].num}` };
        if (curIdx >= 0 && curIdx < eps.length - 1) nextTarget = { se: 1, ep: eps[curIdx + 1].num, label: `Ep ${eps[curIdx + 1].num} ›` };
      } else if (x.type !== "Movie") {
        if (player.ep > 1) prevTarget = { se: 1, ep: player.ep - 1, label: `‹ Ep ${player.ep - 1}` };
        if (player.ep < Number(x.n || 1)) nextTarget = { se: 1, ep: player.ep + 1, label: `Ep ${player.ep + 1} ›` };
      }
    } else if (x.tmdbType === "tv") {
      const sCount = seasonsOf(x);
      const maxEp = seasonEpisodeCount(x, player.season);
      if (player.ep > 1) {
        prevTarget = { se: player.season, ep: player.ep - 1, label: `‹ S${player.season} E${player.ep - 1}` };
      } else if (player.season > 1) {
        const prevSeasonEp = seasonEpisodeCount(x, player.season - 1);
        prevTarget = { se: player.season - 1, ep: prevSeasonEp, label: `‹ S${player.season - 1} E${prevSeasonEp}` };
      }
      if (player.ep < maxEp) {
        nextTarget = { se: player.season, ep: player.ep + 1, label: `S${player.season} E${player.ep + 1} ›` };
      } else if (player.season < sCount) {
        nextTarget = { se: player.season + 1, ep: 1, label: `S${player.season + 1} E1 ›` };
      }
    }

    const mobInList = !!state.watchlist[x.id];
    const mobWatchHead = x.isComic ? "Read" : (x.isSport ? (x.isHighlight ? "Watch" : "Streams") : (x.type === "Movie" ? "Watch" : "Episodes"));
    const mobSeasons = (!x.aid && x.tmdbType === "tv") ? seasonsOf(x) : 0;
    const mobEpCount = x.aid
      ? (epCache.get(x.aid)?.length || x.n || 0)
      : (x.tmdbType === "tv" ? seasonEpisodeCount(x, player.season || currentSeason) : 0);
    const mobWatchSub = x.isComic
      ? "Donut Watch"
      : x.isSport
        ? (x.isHighlight ? esc(x.e) : esc(x.isLive ? "LIVE NOW" : x.statusLabel))
        : (mobEpCount > 0 ? `${mobEpCount} Episode${mobEpCount === 1 ? "" : "s"}` : esc(x.e));
    const mobSeasonSelect = mobSeasons > 1
      ? `<select id="mobSeasonSelect" class="mob-season-select" aria-label="Select season">${Array.from({ length: mobSeasons }, (_, i) =>
          `<option value="${i + 1}"${(player.season || currentSeason) === i + 1 ? " selected" : ""}>Season ${i + 1}</option>`
        ).join("")}</select>`
      : "";
    const mobSubLine = x.isSport
      ? [x.isLive ? "LIVE NOW" : x.statusLabel, x.league].filter(Boolean).join(" · ")
      : x.type === "Movie"
        ? [x.y, x.sub, ...(x.g || []).slice(0, 2)].filter(Boolean).join(" · ")
        : (x.tmdbType === "tv"
          ? `Season ${player.season} · Episode ${player.ep}${player.epTitle ? ` · ${player.epTitle}` : ""}`
          : `Episode ${player.ep}${player.epTitle ? ` · ${player.epTitle}` : ""}`);
    const mobSimilar = hasEmbed ? CATALOG.filter(y => y.id !== x.id && y.section === x.section).slice(0, 10) : [];
    const wasMobFs = $("#playerSheet")?.classList.contains("is-mobile-fs") || document.fullscreenElement === $("#overlay");
    if (hasEmbed) {
      currentSeason = player.season || currentSeason;
      if (!x.aid && x.tmdbType === "tv" && epShown < mobEpCount) epShown = Math.min(60, mobEpCount);
    }
    const mobPanel = hasEmbed
      ? `<div class="mob-player-panel">`
        + `<div class="mob-player-head">`
        + `<div class="mob-player-copy"><h3>${esc(x.t)}</h3><p data-player-subtitle>${esc(mobSubLine)}</p></div>`
        + `<div class="mob-player-icons">`
        + `<button type="button" class="mob-icon-btn${mobInList ? " in-list" : ""}" data-toggle-wl="${x.id}" aria-label="${mobInList ? "Remove from My List" : "Add to My List"}" title="${mobInList ? "In My List" : "My List"}">${mobInList ? CHECK : PLUS}</button>`
        + `<button type="button" class="mob-icon-btn" data-player-fullscreen aria-label="Full screen" title="Full screen"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4"/></svg></button>`
        + `<button type="button" class="mob-icon-btn" data-close-overlay="1" aria-label="Close player" title="Close">${XICON}</button>`
        + `</div></div>`
        + (srvChips ? `<div class="mob-player-servers">${srvChips}</div>` : "")
        + ((prevTarget || nextTarget) ? `<div class="mob-player-epnav">${prevTarget ? `<button type="button" class="player-tool-btn" data-play-id="${x.id}" data-play-ep="${prevTarget.ep}" data-play-pct="0" data-play-time="0" data-play-season="${prevTarget.se}">${esc(prevTarget.label)}</button>` : ""}${nextTarget ? `<button type="button" class="player-tool-btn" data-play-id="${x.id}" data-play-ep="${nextTarget.ep}" data-play-pct="0" data-play-time="0" data-play-season="${nextTarget.se}">${esc(nextTarget.label)}</button>` : ""}</div>` : "")
        + (x.d ? `<p class="mob-player-desc">${esc(x.d)}</p>` : "")
        + `<div class="mob-player-eps">`
        + `<div class="eps-head mob-eps-head"><div class="mob-eps-left"><h3>${mobWatchHead}</h3>${mobSeasonSelect}</div><span id="mobEpsCount">${mobWatchSub}</span></div>`
        + `<div id="mobPlayerEpsHost">${renderEpisodeRows(x)}</div>`
        + `</div>`
        + (mobSimilar.length ? `<div class="mob-player-more"><h3>More Like This</h3><div class="row">${mobSimilar.map(y => cardHTML(y, 0)).join("")}</div></div>` : "")
        + `</div>`
      : "";

    const mobVideoTopbar = hasEmbed
      ? `<div class="mob-video-topbar">`
        + `<button type="button" class="mob-topbar-btn" data-close-overlay="1" aria-label="Back" title="Back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>`
        + `<span class="mob-topbar-title">${esc(x.t)}</span>`
        + `<button type="button" class="mob-topbar-btn" id="mobPlayerFriendsBtn" data-player-party-toggle aria-expanded="false" aria-controls="partyLayer" aria-label="Friends and Watch Party" title="Friends and Watch Party"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></button>`
        + `</div>`
      : "";
    $("#sheetHost").innerHTML = `<div class="sheet player-sheet${hasEmbed ? " has-stream" : ""}${wasMobFs && hasEmbed ? " is-mobile-fs" : ""}" id="playerSheet" role="dialog" aria-modal="true" aria-label="Donut Watch Player">`
      + mobVideoTopbar
      + `<div class="screen${hasEmbed ? " is-live" : ""}" id="playerScreen">${screenContent}`
      + `<button type="button" class="close-x" data-close-overlay="1" aria-label="Close player">${XICON}</button>`
      + `</div>`
      + `<div class="player-bar">`
      + `<div class="player-bar-title"><div class="player-heading-copy"><div class="player-heading-line"><h3>${esc(x.t)}</h3><span class="player-ep-tag${x.isSport && x.isLive ? " is-live" : ""}">${esc(epTag)}</span></div><p class="player-bar-subtitle" data-player-subtitle>${esc(playerSubtitle())}</p></div></div>`
      + `${srvChips}`
      + `<div class="player-bar-actions">`
      + (prevTarget ? `<button type="button" class="player-tool-btn" data-play-id="${x.id}" data-play-ep="${prevTarget.ep}" data-play-pct="0" data-play-time="0" data-play-season="${prevTarget.se}">${esc(prevTarget.label)}</button>` : "")
      + (nextTarget ? `<button type="button" class="player-tool-btn" data-play-id="${x.id}" data-play-ep="${nextTarget.ep}" data-play-pct="0" data-play-time="0" data-play-season="${nextTarget.se}">${esc(nextTarget.label)}</button>` : "")
      + (x.isComic ? `<a class="player-tool-btn" href="${esc(x.readUrl)}" target="_blank" rel="noopener" style="text-decoration:none">Open Tab ↗</a>` : "")
      + `<button type="button" class="player-tool-btn" data-open-detail="${x.id}">${x.isComic || x.isSport || x.type === "Movie" ? "Details" : "Episodes"}</button>`
      + (hasEmbed ? `<button type="button" class="player-tool-btn player-fullscreen-btn" data-player-fullscreen aria-label="Toggle full screen" title="Toggle full screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4"/></svg><span>${wasMobFs ? "Exit" : "Full screen"}</span></button>` : "")
      + `<button type="button" class="player-close-btn" data-close-overlay="1" aria-label="Close player">${XICON}<span>Close</span></button>`
      + `</div></div>`
      + mobPanel
      + (hasEmbed ? `<div class="player-wake-shield" aria-hidden="true"></div><div class="player-wake-strip" aria-hidden="true"></div><button type="button" class="player-fs-toggle" data-player-fullscreen aria-label="${wasMobFs ? "Exit full screen" : "Full screen with Watch Party"}" title="${wasMobFs ? "Exit full screen" : "Full screen with Watch Party"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${wasMobFs ? "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" : "M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4"}"/></svg></button><button type="button" class="player-heading-toggle" data-toggle-player-heading aria-expanded="true" aria-label="Hide player heading" title="Hide player heading"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button><button type="button" class="player-friends-toggle" id="playerFriendsToggle" data-player-party-toggle aria-expanded="false" aria-controls="partyLayer" aria-label="Friends and Watch Party" title="Friends and Watch Party"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></button>` : "")
      + `</div>`;
    if (hasEmbed) { bindEpJumpInput(x); wakePlayerControls(); }

    if (hasEmbed) {
      player.loading = true;
      player.tAnchorAt = 0;
      if (party.id) {
        partySync({ type: "loading", from: party.selfId, syncEpoch: party.syncEpoch, id: x.id, key: itemKey(x), ep: player.ep, season: player.season });
      }
      const frame = $("#watchFrame");
      const loader = $("#playerLoading");
      const switchHint = $("#playerSwitchHint");
      let done = false;
      const hintTimer = switchHint ? setTimeout(() => {
        if (!done && player.id === x.id && switchHint) switchHint.hidden = false;
      }, 3500) : 0;
      const tryFallbackServer = () => {
        if (player.id !== x.id || player.servers.length <= 1) return;
        if (!player.failedServers) player.failedServers = new Set();
        player.failedServers.add(player.activeServerIdx);
        const next = player.servers.findIndex((s, i) => !player.failedServers.has(i) && s?.url && !isBlockedEmbed(s.url));
        if (next >= 0) {
          player.activeServerIdx = next;
          player.embedUrl = player.servers[next].url;
          toast(`Switching to ${player.servers[next].name} backup server…`);
          renderPlayerShell(x, { title: "Loading", body: "" });
        }
      };
      const markReady = () => {
        if (done) return;
        done = true;
        if (hintTimer) clearTimeout(hintTimer);
        player.loading = false;
        player.tAnchorAt = Date.now();
        loader?.classList.add("is-hidden");
        if (party.id) {
          partySync({ type: "ready", from: party.selfId, syncEpoch: party.syncEpoch, id: x.id, key: itemKey(x), ep: player.ep, season: player.season, serverIdx: player.activeServerIdx, time: player.t });
          const others = party.members.filter(m => m.id !== party.selfId);
          if (partyIsHost() && others.some(m => party.peerLoading.get(m.id))) {
            const readyCount = others.filter(m => !party.peerLoading.get(m.id) && party.readyPeers.has(m.id)).length;
            partySetStatusText(`Waiting for friends to load… (${readyCount}/${others.length} ready)`);
            if (party.syncWaitTimer) clearTimeout(party.syncWaitTimer);
            party.syncWaitTimer = setTimeout(() => {
              party.syncWaitTimer = 0;
              if (partyIsHost() && player.id === x.id) partyBroadcastState("play", false);
            }, 10000);
          }
        }
      };
      frame?.addEventListener("load", markReady, { once: true });
      frame?.addEventListener("error", () => { if (!done) { done = true; if (hintTimer) clearTimeout(hintTimer); tryFallbackServer(); } }, { once: true });
      setTimeout(markReady, 7500);
    } else {
      player.loading = false;
      player.tAnchorAt = Date.now();
    }
  }

  function renderWatchAuthGate(x) {
    const bgImg = x.art || x.poster;
    const art = bgImg
      ? `<img class="dw-auth-bg" src="${esc(bgImg)}" alt="">`
      : `<div class="dw-auth-bg" style="background:${grad(x)}"></div>`;
    $("#sheetHost").innerHTML = `<div class="sheet player-sheet" id="playerSheet" role="dialog" aria-modal="true" aria-label="Sign in to watch">`
      + `<div class="dw-auth-gate">${art}`
      + `<button type="button" class="close-x" data-close-overlay="1" aria-label="Close">${XICON}</button>`
      + `<div class="dw-auth-card">`
      + `<div class="dw-auth-eyebrow">Donut Studio · Donut Watch</div>`
      + `<h2>Sign in to watch ${esc(x.t)}</h2>`
      + `<p>Sign in or create one free Donut Studio account to stream anime, movies &amp; web series and sync Continue Watching across your devices.</p>`
      + `<div class="dw-auth-actions">`
      + `<button type="button" class="btn-play" data-watch-auth="signin">Sign In →</button>`
      + `<button type="button" class="btn-glass" data-watch-auth="create">+ Create Account</button>`
      + `</div></div></div></div>`;
  }

  const PAID_ONLY_EMAILS = new Set();

  function isPaymentRequiredForWatch() {
    // Streaming is currently free for all users; Pricing & Billing pages remain live as-is.
    return false;
  }

  function renderWatchPaywall(x) {
    const bgImg = x.art || x.poster;
    const art = bgImg
      ? `<img class="dw-auth-bg" src="${esc(bgImg)}" alt="">`
      : `<div class="dw-auth-bg" style="background:${grad(x)}"></div>`;
    const subUrl = new URL("subscription/", document.baseURI);
    subUrl.searchParams.set("from", location.pathname);
    $("#sheetHost").innerHTML = `<div class="sheet player-sheet" id="playerSheet" role="dialog" aria-modal="true" aria-label="Payment required to watch">`
      + `<div class="dw-auth-gate">${art}`
      + `<button type="button" class="close-x" data-close-overlay="1" aria-label="Close">${XICON}</button>`
      + `<div class="dw-auth-card">`
      + `<div class="dw-auth-eyebrow">Donut Watch · Paid Plan Required</div>`
      + `<h2>Subscribe to watch ${esc(x.t)}</h2>`
      + `<p>Your account requires an active subscription plan before streaming. Pick a plan and complete payment to unlock playback.</p>`
      + `<div class="dw-auth-actions">`
      + `<a class="btn-play" href="${esc(subUrl.href)}">Pay &amp; Choose Plan →</a>`
      + `<button type="button" class="btn-glass" data-close-overlay="1">Close</button>`
      + `</div></div></div></div>`;
  }

  function resolveComicPageUrl(cmId, rawPage) {
    const s = String(rawPage || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    const rel = s.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
    return `${COMICS_BUCKET_URL}/${encodeURIComponent(cmId)}/${rel}`;
  }

  function normalizeComicManifest(cmId, raw) {
    const list = Array.isArray(raw?.chapters) ? raw.chapters : [];
    const chapters = list.map((ch, i) => {
      const pages = (Array.isArray(ch?.pages) ? ch.pages : [])
        .map(pg => resolveComicPageUrl(cmId, pg))
        .filter(Boolean);
      const num = Number(ch?.num ?? i + 1);
      return {
        num: Number.isFinite(num) ? num : i + 1,
        title: String(ch?.title || `Chapter ${i + 1}`),
        pages
      };
    }).filter(ch => ch.pages.length > 0).sort((a, b) => a.num - b.num);
    return chapters.length ? { cmId, chapters } : null;
  }

  async function fetchComicManifest(x) {
    if (!x?.isComic || !x.cmId) return null;
    if (x.chapters) {
      const inline = normalizeComicManifest(x.cmId, { chapters: x.chapters });
      comicManifestCache.set(x.cmId, inline);
      return inline;
    }
    if (comicManifestCache.has(x.cmId)) return comicManifestCache.get(x.cmId);
    try {
      const r = await fetch(`${COMICS_BUCKET_URL}/${encodeURIComponent(x.cmId)}/manifest.json`, {
        signal: AbortSignal.timeout(2500)
      });
      if (!r.ok) {
        comicManifestCache.set(x.cmId, null);
        return null;
      }
      const data = normalizeComicManifest(x.cmId, await r.json());
      comicManifestCache.set(x.cmId, data);
      return data;
    } catch {
      comicManifestCache.set(x.cmId, null);
      return null;
    }
  }

  function saveReaderProgress(x) {
    const ch = reader.manifest?.chapters?.[reader.chIdx];
    if (!x || !ch) return;
    const total = Math.max(1, ch.pages.length);
    const pg = Math.max(1, Math.min(total, reader.page));
    const pct = Math.max(5, Math.min(100, Math.round((pg / total) * 100)));
    saveProgress(x.id, ch.num, 1, pct, total, pg, false);
    const ind = $("#readerPageInd");
    if (ind) ind.textContent = `Page ${pg} / ${total}`;
  }

  function renderNativeReader(x) {
    if (reader.observer) { try { reader.observer.disconnect(); } catch {} reader.observer = null; }
    const chapters = reader.manifest?.chapters || [];
    if (!chapters.length) return;
    reader.chIdx = Math.max(0, Math.min(chapters.length - 1, reader.chIdx));
    const ch = chapters[reader.chIdx];
    const total = ch.pages.length;
    reader.page = Math.max(1, Math.min(total, reader.page));
    const prevCh = reader.chIdx > 0 ? chapters[reader.chIdx - 1] : null;
    const nextCh = reader.chIdx < chapters.length - 1 ? chapters[reader.chIdx + 1] : null;

    const opts = chapters.map((c, i) =>
      `<option value="${i}"${i === reader.chIdx ? " selected" : ""}>${esc(c.title)} (${c.pages.length}p)</option>`
    ).join("");

    const stageBody = reader.mode === "page"
      ? `<div class="reader-single">`
        + `<button type="button" class="reader-tap reader-tap-prev" data-reader-page="-1" aria-label="Previous page"></button>`
        + `<img class="reader-page-img" src="${esc(ch.pages[reader.page - 1])}" alt="${esc(x.t)} ${esc(ch.title)} page ${reader.page}" decoding="async">`
        + `<button type="button" class="reader-tap reader-tap-next" data-reader-page="1" aria-label="Next page"></button>`
        + `</div>`
      : `<div class="reader-strip${reader.wide ? " is-wide" : ""}">`
        + ch.pages.map((src, i) =>
          `<figure class="reader-frame" data-page-num="${i + 1}"><img class="reader-page-img" src="${esc(src)}" alt="${esc(x.t)} ${esc(ch.title)} page ${i + 1}" loading="${i < 2 ? "eager" : "lazy"}" decoding="async"><figcaption>${i + 1} / ${total}</figcaption></figure>`
        ).join("")
        + `<div class="reader-end-nav">`
        + (prevCh ? `<button type="button" class="btn-glass" data-reader-ch="${reader.chIdx - 1}">‹ ${esc(prevCh.title)}</button>` : "")
        + (nextCh ? `<button type="button" class="btn-play" data-reader-ch="${reader.chIdx + 1}">Read ${esc(nextCh.title)} →</button>` : `<button type="button" class="btn-glass" data-close-overlay="1">Done Reading</button>`)
        + `</div></div>`;

    $("#sheetHost").innerHTML = `<div class="sheet reader-sheet" id="readerSheet" role="dialog" aria-modal="true" aria-label="Donut Watch Reader">`
      + `<header class="reader-bar reader-top">`
      + `<div class="reader-brand"><span class="reader-title"><strong>${esc(x.t)}</strong><small>Donut Watch Reader · ${esc(ch.title)}</small></span></div>`
      + `<div class="reader-controls">`
      + `<select class="reader-select" id="readerChSelect" aria-label="Select chapter">${opts}</select>`
      + `<button type="button" class="player-tool-btn${reader.mode === "scroll" ? " is-on" : ""}" data-reader-mode="scroll">Scroll</button>`
      + `<button type="button" class="player-tool-btn${reader.mode === "page" ? " is-on" : ""}" data-reader-mode="page">Page</button>`
      + (reader.mode === "scroll" ? `<button type="button" class="player-tool-btn" data-reader-wide="1">${reader.wide ? "Fit" : "Wide"}</button>` : "")
      + `<button type="button" class="player-close-btn" data-close-overlay="1" aria-label="Close reader">${XICON}<span>Close</span></button>`
      + `</div></header>`
      + `<div class="reader-stage" id="readerStage">${stageBody}</div>`
      + `<footer class="reader-bar reader-bot">`
      + `<div class="reader-nav-group">`
      + (prevCh ? `<button type="button" class="player-tool-btn" data-reader-ch="${reader.chIdx - 1}">‹ Prev Ch</button>` : `<span class="reader-spacer"></span>`)
      + (reader.mode === "page" ? `<button type="button" class="player-tool-btn" data-reader-page="-1"${reader.page <= 1 && !prevCh ? " disabled" : ""}>‹ Page</button>` : "")
      + `<span class="reader-ind" id="readerPageInd">Page ${reader.page} / ${total}</span>`
      + (reader.mode === "page" ? `<button type="button" class="player-tool-btn" data-reader-page="1"${reader.page >= total && !nextCh ? " disabled" : ""}>Page ›</button>` : "")
      + (nextCh ? `<button type="button" class="player-tool-btn" data-reader-ch="${reader.chIdx + 1}">Next Ch ›</button>` : "")
      + `</div>`
      + `<div class="reader-nav-group">`
      + `<button type="button" class="player-tool-btn" data-toggle-wl="${x.id}">${state.watchlist[x.id] ? CHECK + " Listed" : PLUS + " Save"}</button>`
      + `<button type="button" class="player-tool-btn" data-open-detail="${x.id}">Details</button>`
      + `</div></footer></div>`;

    saveReaderProgress(x);
    const stage = $("#readerStage");
    if (reader.mode === "scroll" && stage) {
      if (reader.page > 1) {
        const targetFig = stage.querySelector(`.reader-frame[data-page-num="${reader.page}"]`);
        if (targetFig) targetFig.scrollIntoView({ block: "start", behavior: "auto" });
      } else {
        stage.scrollTop = 0;
      }
      if ("IntersectionObserver" in window) {
        reader.observer = new IntersectionObserver(entries => {
          let topPg = reader.page;
          for (const en of entries) {
            if (en.isIntersecting) {
              const pNum = Number(en.target.dataset.pageNum || 0);
              if (pNum > 0) topPg = pNum;
            }
          }
          if (topPg !== reader.page) {
            reader.page = topPg;
            saveReaderProgress(x);
          }
        }, { root: stage, rootMargin: "-20% 0px -55% 0px", threshold: 0 });
        stage.querySelectorAll(".reader-frame").forEach(el => reader.observer.observe(el));
      }
    } else if (reader.mode === "page" && reader.page < total) {
      const pre = new Image();
      pre.src = ch.pages[reader.page];
    }
    if (tvMode) requestAnimationFrame(() => $("#readerSheet .reader-select")?.focus({ preventScroll: true }));
  }

  async function openPlayer(id, ep, pct, season, resumeSec, forceServerIdx = null) {
    const x = byId(id);
    if (!x) return;
    if (!getSignedInUserId()) {
      pendingPlay = { id, ep, pct, season, resumeSec };
      currentDetail = null;
      player.id = null;
      showOverlay(false);
      renderWatchAuthGate(x);
      toast("Sign in or create an account to watch on Donut Watch");
      return;
    }
    if (isPaymentRequiredForWatch()) {
      pendingPlay = null;
      currentDetail = null;
      player.id = null;
      showOverlay(false);
      renderWatchPaywall(x);
      toast("Complete payment to watch on this account");
      return;
    }
    pendingPlay = null;
    trackWatchActive();
    if (x.isComic) {
      const manifest = comicManifestCache.get(x.cmId) || (x.chapters ? normalizeComicManifest(x.cmId, { chapters: x.chapters }) : null);
      if (manifest && manifest.chapters.length) {
        const cw = getSavedProgress(id);
        const reqCh = Number(ep || (cw && cw.dur > 0 && cw.dur < 1000 ? cw.ep : manifest.chapters[0].num));
        let chIdx = manifest.chapters.findIndex(c => c.num === reqCh);
        if (chIdx < 0) chIdx = 0;
        const reqPg = Number(resumeSec || (cw && cw.ep === manifest.chapters[chIdx].num && cw.dur > 0 && cw.dur < 1000 ? cw.t : 1)) || 1;
        currentDetail = null;
        player.id = id;
        player.embedUrl = "";
        reader.id = id;
        reader.manifest = manifest;
        reader.chIdx = chIdx;
        reader.page = reqPg;
        clearInterval(player.timer);
        clearInterval(player.streamTimer);
        document.body.classList.add("dw-playing");
        clearInterval(state.heroTimer);
        showOverlay(false);
        renderNativeReader(x);
        return;
      }
      if (!x.embed) {
        saveProgress(id, 1, 1, 10, 3600, 360, false);
        window.open(x.readUrl, "_blank", "noopener");
        toast(`Opening ${x.t} ↗`);
        return;
      }
      currentDetail = null;
      player.id = id;
      player.ep = 1;
      player.season = 1;
      player.dur = 3600;
      player.t = 0;
      player.servers = [{ type: "MANGA", name: "Donut Watch", url: x.readUrl, lang: "EN" }];
      player.activeServerIdx = 0;
      player.embedUrl = x.readUrl;
      clearInterval(player.timer);
      clearInterval(player.streamTimer);
      document.body.classList.add("dw-playing");
      clearInterval(state.heroTimer);
      showOverlay(false);
      saveProgress(id, 1, 1, 15, 3600, 540, false);
      renderPlayerShell(x, { title: "Donut Watch Reader", body: "" });
      return;
    }
    const saved = getSavedProgress(id);
    const useSaved = saved && (!ep || Number(ep) === saved.ep) && (!season || Number(season) === saved.season);
    const startSec = Number(resumeSec ?? (useSaved ? saved.t : 0)) || 0;

    currentDetail = null;
    player.id = id;
    player.ep = Number(ep || (useSaved ? saved.ep : 1)) || 1;
    player.season = Number(season || (useSaved ? saved.season : 1)) || 1;
    player.epTitle = "";
    player.servers = [];
    player.activeServerIdx = 0;
    player.failedServers = new Set();
    player.embedUrl = "";
    clearInterval(player.timer);
    clearInterval(player.streamTimer);
    document.body.classList.add("dw-playing");
    clearInterval(state.heroTimer);

    showOverlay(false);

    if (!x.aid) {
      if (x.isSport && x.sportServers?.length) {
        const sIdx = forceServerIdx !== null
          ? Math.max(0, Math.min(x.sportServers.length - 1, Number(forceServerIdx)))
          : Math.max(0, Math.min(x.sportServers.length - 1, (Number(ep) || 1) - 1));
        player.dur = 10800;
        player.t = 0;
        player.servers = x.sportServers;
        player.activeServerIdx = sIdx;
        player.embedUrl = x.sportServers[sIdx]?.url || "";
        saveProgress(id, sIdx + 1, 1, x.isHighlight ? 15 : 50, x.isHighlight ? 600 : 10800, 0, false);
        renderPlayerShell(x, { title: x.statusLabel || "Live", body: "" });
        return;
      }
      if (x.tmdb) {
        player.dur = x.type === "Movie" ? (Number(x.mins) > 0 ? Number(x.mins) * 60 : 7200) : (x.section === "Cartoons" ? 1320 : 2880);
        player.t = startSec > 0 ? startSec : Math.round((player.dur * (Number(pct) || 0)) / 100);
        const servers = buildCinemaServers(x, player.season, player.ep);
        player.servers = servers;
        player.activeServerIdx = (forceServerIdx !== null && forceServerIdx < servers.length) ? Math.max(0, Number(forceServerIdx)) : 0;
        player.embedUrl = servers[player.activeServerIdx]?.url || "";
        saveProgress(id, player.ep, player.season, Math.max(1, Math.round((player.t / player.dur) * 100)), player.dur, player.t, false);
        renderPlayerShell(x, { title: "Ready", body: "" });
        if (servers.length) startStreamProgressTracker(id);
        return;
      }
      player.dur = x.type === "Movie" ? (x.mins || 106) * 60 : 2880;
      player.t = startSec > 0 ? startSec : Math.round((player.dur * (Number(pct) || 0)) / 100);
      player.playing = false;
      renderLocalPlayer(x);
      saveProgress(id, player.ep, player.season, Math.round((player.t / player.dur) * 100), player.dur, player.t, false);
      return;
    }

    player.dur = x.type === "Movie" ? 6300 : 1440;
    player.t = startSec > 0 ? startSec : Math.round((player.dur * (Number(pct) || 0)) / 100);

    const directAnimeServers = buildAnimeServers(x, player.ep);
    if (directAnimeServers.length) {
      player.servers = directAnimeServers;
      player.activeServerIdx = (forceServerIdx !== null && forceServerIdx < directAnimeServers.length) ? Math.max(0, Number(forceServerIdx)) : 0;
      player.embedUrl = directAnimeServers[player.activeServerIdx]?.url || "";
      saveProgress(id, player.ep, player.season, Math.max(1, Math.round((player.t / player.dur) * 100)), player.dur, player.t, false);
      renderPlayerShell(x, { title: "Ready", body: "" });
      startStreamProgressTracker(id);

      // Enrich episode title and append any additional clean live servers for this anime episode
      const reqEp = player.ep;
      if (!x.al) {
        fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            query: "query($s:String){Page(perPage:1){media(search:$s,type:ANIME,sort:SEARCH_MATCH){id}}}",
            variables: { s: x.t }
          })
        }).then(r => r.ok ? r.json() : null).then(alData => {
          const alId = Number(alData?.data?.Page?.media?.[0]?.id || 0);
          if (!alId || player.id !== id || player.ep !== reqEp) return;
          x.al = alId;
          const seen = new Set(player.servers.map(s => s.url));
          const extra = buildAnimeServers(x, reqEp).filter(s => s.url && !seen.has(s.url));
          if (extra.length) {
            const baseLen = player.servers.length;
            player.servers.push(...extra.map((s, idx) => ({ ...s, name: `S${baseLen + idx + 1}` })));
            const bar = document.querySelector("#playerSheet .player-servers");
            if (bar) {
              bar.innerHTML = player.servers.map((srv, idx) =>
                `<button type="button" class="srv-chip${idx === player.activeServerIdx ? " on" : ""}" data-select-server="${idx}">${esc(`${srv.name} · ${srv.type}`)}</button>`
              ).join("");
            }
          }
        }).catch(() => {});
      }
      fetchEpisodes(x.aid).then(async eps => {
        if (player.id !== id || player.ep !== reqEp || !eps.length) return;
        const mobHost = $("#mobPlayerEpsHost");
        if (mobHost) {
          mobHost.innerHTML = renderEpisodeRows(x);
          bindEpJumpInput(x);
          const cnt = $("#mobEpsCount");
          if (cnt) cnt.textContent = `${eps.length} Episode${eps.length === 1 ? "" : "s"}`;
        }
        const target = eps.find(e => e.num === reqEp) || eps[Math.max(0, reqEp - 1)];
        if (target && target.title && player.epTitle !== target.title) {
          player.epTitle = target.title;
          document.querySelectorAll("#playerSheet [data-player-subtitle]").forEach(el => {
            el.textContent = el.closest(".mob-player-head")
              ? `Episode ${player.ep} · ${target.title}`
              : target.title;
          });
        }
        if (target?.id) {
          try {
            const liveSrvs = await fetchServers(target.id);
            if (player.id !== id || player.ep !== reqEp || !liveSrvs.length) return;
            const seen = new Set(player.servers.map(s => s.url));
            const added = liveSrvs
              .filter(s => s.url && !seen.has(s.url))
              .map(s => ({
                type: s.type || "SUB",
                name: `S${player.servers.length + 1}`,
                url: s.url
              }));
            if (added.length) {
              const baseLen = player.servers.length;
              player.servers.push(...added.map((s, idx) => ({ ...s, name: `S${baseLen + idx + 1}` })));
              const bar = document.querySelector("#playerSheet .player-servers");
              if (bar) {
                bar.innerHTML = player.servers.map((srv, idx) =>
                  `<button type="button" class="srv-chip${idx === player.activeServerIdx ? " on" : ""}" data-select-server="${idx}">${esc(`${srv.name} · ${srv.type}`)}</button>`
                ).join("");
              }
            }
          } catch {}
        }
      }).catch(() => {});
      return;
    }

    renderPlayerShell(x, {
      title: "Preparing stream…",
      body: `Loading ${x.t}${x.type === "Movie" ? "" : ` · Episode ${player.ep}`}${player.t > 5 ? ` · Resuming at ${fmtTime(player.t)}` : ""}.`
    });

    try {
      const reqEp = player.ep;
      const eps = await fetchEpisodes(x.aid);
      if (player.id !== id || player.ep !== reqEp) return;
      const target = eps.find(e => e.num === reqEp) || eps[Math.max(0, reqEp - 1)] || eps[0] || {
        num: Math.max(1, reqEp),
        id: 0,
        title: x.type === "Movie" ? "Full Movie" : `Episode ${Math.max(1, reqEp)}`,
        synthetic: true
      };
      player.ep = target.num;
      player.epId = target.id;
      player.epTitle = target.title;
      const subtitle = document.querySelector("#playerSheet [data-player-subtitle]");
      if (subtitle) subtitle.textContent = target.title || `Season ${player.season} · Episode ${player.ep}`;

      // Resolve AniList ID dynamically if catalog didn't have one
      if (!x.al) {
        try {
          const alRes = await fetch("https://graphql.anilist.co", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              query: "query($s:String){Page(perPage:1){media(search:$s,type:ANIME,sort:SEARCH_MATCH){id}}}",
              variables: { s: x.t }
            })
          });
          if (alRes.ok) {
            const alData = await alRes.json();
            const alId = Number(alData?.data?.Page?.media?.[0]?.id || 0);
            if (alId > 0) x.al = alId;
          }
        } catch {}
      }

      const servers = buildAnimeServers(x, player.ep);
      try {
        const liveSrvs = await fetchServers(target.id);
        const seen = new Set(servers.map(s => s.url));
        for (const s of liveSrvs) {
          if (s.url && !seen.has(s.url)) {
            servers.push({ type: `${s.type || "SUB"} · LIVE`, name: "Server", url: s.url });
            seen.add(s.url);
          }
        }
      } catch {}
      servers.forEach((s, i) => { s.name = `Server ${i + 1}`; });
      if (player.id !== id || player.ep !== target.num) return;
      player.servers = servers;
      player.activeServerIdx = 0;
      player.embedUrl = servers[0]?.url || "";

      saveProgress(id, player.ep, player.season, Math.max(1, Math.round((player.t / player.dur) * 100)), player.dur, player.t, false);
      renderPlayerShell(x, servers.length
        ? { title: "Ready", body: "" }
        : { title: "Stream Unavailable", body: "No streaming servers responded for this episode. Try another episode or retry.", canRetry: true });
      if (servers.length) startStreamProgressTracker(id);
    } catch {
      if (player.id !== id) return;
      renderPlayerShell(x, {
        title: "Stream Temporarily Unreachable",
        body: "The video stream took too long to respond. Tap Retry to try again.",
        canRetry: true
      });
    }
  }

  /* ================= OVERLAY & NAV ================= */
    let lastFocusBeforeOverlay = null;
    function showOverlay(keepScroll) {
    const o = $("#overlay");
    if (!o) return;
    if (!o.classList.contains("open") && document.activeElement && !o.contains(document.activeElement)) {
      lastFocusBeforeOverlay = document.activeElement;
    }
    o.classList.toggle("is-detail-view", !!$("#sheetHost .detail-sheet"));
    o.classList.add("open");
    document.body.style.overflow = "hidden";
    if (!keepScroll) o.scrollTop = 0;
  }

  function closeOverlay() {
    stopLiveMatchCenter();
    clearTimeout(playerIdleTimer);
    playerIdleTimer = 0;
    const wasPlaying = player.id !== null;
    pendingPlay = null;
    const o = $("#overlay");
    if (o) {
      o.classList.remove("open");
      o.classList.remove("is-detail-view");
    }
    document.body.classList.remove("dw-playing");
    document.body.classList.remove("dw-streaming");
    document.documentElement.classList.remove("dw-streaming");
    document.body.classList.remove("dw-player-fs");
    if (party.docked) partySetDocked(false);
    const pLayerClose = $("#partyLayer");
    if (pLayerClose && pLayerClose.parentElement === $("#overlay")) document.body.appendChild(pLayerClose);
    document.body.style.overflow = "";
    const host = $("#sheetHost");
    if (host) host.innerHTML = "";
    clearInterval(player.timer);
    clearInterval(player.streamTimer);
    if (reader.observer) { try { reader.observer.disconnect(); } catch {} reader.observer = null; }
    reader.id = null;
    reader.manifest = null;
    if (wasPlaying) {
      player.id = null;
      player.embedUrl = "";
      renderMain();
      renderHero();
    }
    restartHeroTimer();
    currentDetail = null;
    const prevEl = lastFocusBeforeOverlay;
    lastFocusBeforeOverlay = null;
    if (tvMode && prevEl && prevEl.isConnected) {
      requestAnimationFrame(() => prevEl.focus({ preventScroll: true }));
    }
  }

  function syncSearchAlign() {
    const accBtn = document.querySelector(".nav .account-trigger");
    if (accBtn && accBtn.offsetWidth) {
      document.documentElement.style.setProperty("--account-w", accBtn.offsetWidth + "px");
    }
  }

  function movePill(pill, btn) {
    if (!pill || !btn || !btn.offsetWidth) return;
    pill.style.width = btn.offsetWidth + "px";
    pill.style.transform = `translateX(${btn.offsetLeft}px)`;
    if (!pill.classList.contains("ready")) {
      void pill.offsetWidth;
      requestAnimationFrame(() => pill.classList.add("ready"));
    }
  }

  function movePills() {
    if (tvMode) return;
    syncSearchAlign();
    movePill($("#navPill"), document.querySelector("[data-nav].on"));
    movePill($("#bbPill"), document.querySelector("[data-mnav].on"));
  }

  function setActiveNav(key) {
    document.querySelectorAll(".nav-links [data-nav]").forEach(b => b.classList.toggle("on", b.dataset.nav === key));
    document.querySelectorAll("[data-mnav]").forEach(b => b.classList.toggle("on", b.dataset.mnav === key));
    const secMap = { anime: "Anime", comics: "Comics & Manga", cinema: "Cinema", cartoons: "Cartoons", sports: "Sports" };
    if (secMap[key]) markNavBadgeSeen(secMap[key]);
    movePills();
  }

  function animateSectionIn(dir) {
    if (tvMode || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !document.body.animate) return;
    const ease = "cubic-bezier(.2,.85,.25,1)";
    const bg = $("#heroBg"), inner = $("#heroInner"), dots = $("#heroDots");
    if (bg) bg.animate([{ opacity: 0.25, transform: "scale(1.045)" }, { opacity: 1, transform: "scale(1)" }], { duration: 640, easing: ease });
    if (inner) inner.animate([{ opacity: 0, transform: `translateX(${dir * 30}px)` }, { opacity: 1, transform: "none" }], { duration: 560, easing: ease });
    if (dots) dots.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: ease });
    document.querySelectorAll("#main > section, #main > .spot").forEach((el, i) => {
      el.animate([{ opacity: 0, transform: "translateY(20px)" }, { opacity: 1, transform: "none" }], { duration: 560, delay: Math.min(i, 6) * 55, easing: ease, fill: "backwards" });
    });
  }

  function scrollToBrowse() {
    const el = document.getElementById("browseSec");
    if (el) el.scrollIntoView({ behavior: tvMode ? "auto" : "smooth", block: "start" });
  }

  function setSection(sec) {
    const dir = SECTION_ORDER.indexOf(sec) >= SECTION_ORDER.indexOf(state.section) ? 1 : -1;
    const changed = sec !== state.section;
    state.section = sec;
    state.sub = "All";
    state.genre = "All";
    state.query = "";
    state.browseLimit = BROWSE_STEP;
    const si = $("#searchInput");
    if (si) si.value = "";
    state.heroIdx = 0;
    setActiveNav(NAV_FOR_SECTION[sec]);
    renderHero();
    renderMain();
    restartHeroTimer();
    if (changed) animateSectionIn(dir);
  }

  function navGo(key) {
    const sec = key === "home" ? "Home" : key === "comics" ? "Comics & Manga" : key === "cinema" ? "Cinema" : key === "cartoons" ? "Cartoons" : key === "sports" ? "Sports" : "Anime";
    setSection(sec);
    window.scrollTo({ top: 0, behavior: tvMode ? "auto" : "smooth" });
  }

  function openWatchlist() {
    if (!getSignedInUserId()) {
      window.DonutAccount?.open?.("signin");
      toast("Sign in to view your saved watchlist");
      return;
    }
    const ids = Object.keys(state.watchlist);
    if (!ids.length) {
      toast("Your watchlist is empty — tap + Watchlist on any title");
      return;
    }
    if (!ids.some(id => byId(+id)?.section === state.section)) {
      const first = byId(+ids[0]);
      if (first) setSection(first.section);
    }
    const el = document.getElementById("watchlistSec");
    if (el) el.scrollIntoView({ behavior: tvMode ? "auto" : "smooth", block: "start" });
  }

  function openSearch() {
    const w = $("#searchWrap");
    if (!w) return;
    w.classList.add("open");
    $("#searchBtn")?.setAttribute("aria-expanded", "true");
    setTimeout(() => $("#searchInput")?.focus(), 60);
  }

  function closeSuggest() {
    $("#suggest")?.classList.remove("open");
    $("#searchWrap")?.classList.remove("open");
    $("#searchBtn")?.setAttribute("aria-expanded", "false");
  }

  /* ================= EVENTS ================= */
  document.addEventListener("error", ev => {
    if (ev.target && ev.target.tagName === "IMG") {
      ev.target.style.display = "none";
    }
  }, true);

  document.addEventListener("click", ev => {
    const t = ev.target;

    const partyLayer = $("#partyLayer");
    if (!partyLayer.hidden && !party.docked && !t.closest("#partyLayer") && !t.closest("#partyFab") && !t.closest("[data-player-party-toggle]")) { partyLayer.hidden = true; partySetExpanded(false); }
    if (t.closest("[data-party-dock]")) { partySetDocked(!party.docked); return; }
    if (t.closest("[data-party-emoji]")) {
      const emMenu = $("#partyEmojiMenu");
      if (emMenu) emMenu.hidden = !emMenu.hidden;
      return;
    }
    const emCat = t.closest("[data-party-emoji-cat]");
    if (emCat) {
      const id = emCat.dataset.partyEmojiCat;
      const menu = $("#partyEmojiMenu");
      const sec = menu?.querySelector(`[data-emoji-sec="${id}"]`);
      const grid = menu?.querySelector("#partyEmojiGrid");
      menu?.querySelectorAll("[data-party-emoji-cat]").forEach(b => b.classList.toggle("is-active", b === emCat));
      if (sec && grid) grid.scrollTop = Math.max(0, sec.offsetTop - 4);
      return;
    }
    const emPick = t.closest("[data-party-emoji-pick]");
    if (emPick) {
      const input = $("#partyMessage");
      const em = emPick.dataset.partyEmojiPick || "";
      if (input && em) {
        const s = input.selectionStart ?? input.value.length;
        const e = input.selectionEnd ?? input.value.length;
        input.value = input.value.slice(0, s) + em + input.value.slice(e);
        input.focus({ preventScroll: true });
        try { input.setSelectionRange(s + em.length, s + em.length); } catch {}
      }
      return;
    }
    if (!t.closest(".party-compose-wrap")) {
      const emMenu = $("#partyEmojiMenu");
      if (emMenu && !emMenu.hidden) emMenu.hidden = true;
    }
    if (t.closest("#partyFab") || t.closest("[data-player-party-toggle]")) { if (partyLayer.hidden) partyOpen(); else { if (party.docked) partySetDocked(false); partyLayer.hidden = true; partySetExpanded(false); } return; }
    const mediaToggle = t.closest("[data-party-media]");
    if (mediaToggle) { void partyToggleMedia(mediaToggle.dataset.partyMedia); return; }
    if (t.closest("#partyLayer")) partyUnlockRemoteAudio();
    if (t.closest("[data-party-screen]")) { void partyStartScreenShare(); return; }
    if (t.closest("[data-party-screen-stop]")) {
      if (party.screenSharerId === party.selfId && party.screenLocalVideo) {
        partyStopLocalScreenShare("ended", false);
        toast("Screen sharing stopped");
      } else if (party.screenSharerId) {
        toast(`Only ${party.screenSharerName || "the sharer"} can stop their screen share.`);
      }
      return;
    }
    if (t.closest("[data-party-screen-cancel]")) { party.screenPromptOpen = false; partyRefreshScreenSlot(); return; }
    if (t.closest("[data-party-screen-fold]")) { party.screenCardCollapsed = !party.screenCardCollapsed; partyRefreshScreenSlot(); return; }
    if (t.closest("[data-party-screen-mute]")) {
      party.screenMuted = !party.screenMuted;
      const aud = document.getElementById("partyScreenAudio");
      if (aud) aud.muted = party.screenMuted;
      partySyncRelayScrGain();
      partyRefreshScreenSlot();
      if (party.screenExpanded) partyEnsureScreenStage();
      return;
    }
    if (t.closest("[data-party-screen-expand]")) { party.screenDismissedKey = ""; party.screenExpanded = true; partyEnsureScreenStage(); partyRefreshScreenSlot(); partyAttachScreen(); return; }
    if (t.closest("[data-party-screen-chat]")) {
      const nextDocked = !party.docked;
      partySetDocked(nextDocked);
      if (nextDocked) { partyRender(); $("#partyLayer").hidden = false; }
      partyEnsureScreenStage();
      partyAttachScreen();
      return;
    }
    if (t.closest("#partyScreenAudioUnlock")) { partyUnlockRemoteAudio(); partyAttachScreen(); return; }
    if (t.closest("[data-party-waiting-chat]")) {
      const nextDocked = !party.docked;
      partySetDocked(nextDocked);
      if (nextDocked) { partyRender(); $("#partyLayer").hidden = false; }
      partyEnsureWaitingStage();
      return;
    }
    if (t.closest("[data-party-screen-minimize]")) {
      if (party.screenSharerId) party.screenDismissedKey = `${party.screenSharerId}:${party.screenStartedAt}`;
      partyRemoveScreenStage();
      return;
    }
    if (t.closest("[data-party-screen-fs]")) {
      const stage = document.getElementById("partyScreenStage");
      if (!stage) return;
      if (dwFsEl() === stage) void dwExitFs().catch(() => {});
      else void dwEnterFs(stage).catch(() => {});
      return;
    }
    if (t.closest("[data-party-close]")) { partyLayer.hidden = true; partySetExpanded(false); return; }
    if (t.closest("[data-party-picker-toggle]")) {
      const menu = $("#partyPickerMenu"); const isOpen = menu?.hidden;
      if (menu) menu.hidden = !isOpen;
      t.closest("[data-party-picker-toggle]")?.setAttribute("aria-expanded", String(Boolean(isOpen)));
      if (isOpen) setTimeout(() => $("#partySearch")?.focus(), 0);
      return;
    }
    const partyChoice = t.closest("[data-party-select]");
    if (partyChoice) {
      party.selectedItemId = Number(partyChoice.dataset.partySelect || 0);
      partyRender();
      $("[data-party-picker-toggle]")?.focus();
      return;
    }
    if (t.closest("[data-party-create]")) {
      const id = Math.random().toString(36).slice(2, 6).toUpperCase();
      partyJoinRoom(id, true, Number(party.selectedItemId || player.id || 0)); return;
    }
    if (t.closest("[data-party-join]")) {
      let url; try { url = new URL($("#partyJoinUrl")?.value || "", location.href); } catch {}
      const id = url?.searchParams.get("party"); if (!id) { toast("Paste a valid party invite link"); return; }
      partyJoinRoom(id, false, url?.searchParams.get("partyItem") || null, url?.searchParams.get("partyKey") || ""); return;
    }
    if (t.closest("[data-party-copy]")) { navigator.clipboard?.writeText(partyRoomUrl()).then(() => toast("Party invite copied")); return; }
    if (t.closest("[data-party-leave]")) {
      partyChime("leave");
      party.presencePrimed = false;
      if (party.hbTimer) { clearInterval(party.hbTimer); party.hbTimer = 0; }
      if (party.channel && party.selfId) {
        try { void party.channel.send({ type: "broadcast", event: "party", payload: { type: "peer-leave", id: party.selfId } }); } catch {}
      }
      partyStopLocalScreenShare("leave", true);
      partyStopAllRelay();
      partyClearScreenState(); partyRemoveWaitingStage(); partySetDocked(false); if (party.stateTimer) { clearInterval(party.stateTimer); party.stateTimer = 0; } if (party.syncWaitTimer) { clearTimeout(party.syncWaitTimer); party.syncWaitTimer = 0; } partyStopSpeakerMonitor(); party.channel?.untrack?.(); party.channel?.unsubscribe?.(); party.channel = null; party.peers.forEach(pc => pc.close()); party.peers.clear(); party.peerCreating.clear(); party.remoteStreams.clear(); const sink = document.getElementById("partyAudioSink"); if (sink) sink.innerHTML = ""; party.iceTimers.forEach(tid => clearTimeout(tid)); party.iceTimers.clear(); party.peerMedia.clear(); party.pendingIce.clear(); party.pendingRenegotiate.clear(); party.toggling.clear(); party.iceRetries.clear(); party.makingOffer.clear(); party.readyPeers.clear(); party.peerReadyEpoch.clear(); party.peerLoading.clear(); party.syncEpoch = 0; party.joinedAt = 0; party.audioBlocked = false; party.autoOpenedOnce = false; party.localStream?.getTracks().forEach(track => track.stop()); party.localStream = null; party.media = { audio: false, video: false }; party.channelStatus = "connecting"; party.mediaStatus = ""; party.members = []; party.id = ""; party.itemKey = ""; party.host = false; party.messages = []; partyRemoveWaitingStage(); const u = new URL(location.href); u.searchParams.delete("party"); u.searchParams.delete("partyItem"); u.searchParams.delete("partyKey"); history.replaceState({}, "", u); $("#partyLayer").hidden = true; partySetExpanded(false); return; }

    const headingToggle = t.closest("[data-toggle-player-heading]");
    if (headingToggle) {
      const sheet = headingToggle.closest(".player-sheet.has-stream");
      if (sheet) {
        const collapsed = sheet.classList.toggle("heading-collapsed");
        headingToggle.setAttribute("aria-expanded", String(!collapsed));
        headingToggle.setAttribute("aria-label", collapsed ? "Show player heading" : "Hide player heading");
        headingToggle.title = collapsed ? "Show player heading" : "Hide player heading";
        wakePlayerControls();
      }
      return;
    }

    const fullscreenBtn = t.closest("[data-player-fullscreen]");
    if (fullscreenBtn) {
      const sheet = fullscreenBtn.closest(".player-sheet.has-stream");
      if (!sheet) return;
      const overlay = $("#overlay"), layer = $("#partyLayer");
      const fsEl = dwFsEl();
      const isNativeFs = Boolean(fsEl);
      const isMobFs = sheet.classList.contains("is-mobile-fs");
      // Chrome pillarboxes HTML5 requestFullscreen() into a shrunk centered box whenever preferCurrentTab sharing is active.
      // Avoid triggering that broken scaled box and guide desktop users to F11 (true full-screen with zero bars).
      if (innerWidth > 900 && !isNativeFs && party.screenSharerId === party.selfId && party.screenLocalVideo) {
        toast("Press F11 for fullscreen while sharing this tab (avoids Chrome's black side bars)");
        return;
      }
      // On desktop, trust actual OS fullscreen state so exiting fullscreen during a screen-share picker never jams the button
      const alreadyFullscreen = isNativeFs || (innerWidth <= 900 && isMobFs);
      const entering = !alreadyFullscreen;
      sheet.classList.toggle("is-mobile-fs", entering);
      document.body.classList.toggle("dw-player-fs", entering);
      document.getElementById("dwFsPromptBtn")?.remove();
      sheet.querySelectorAll(".player-fullscreen-btn span").forEach(sp => { sp.textContent = entering ? "Exit" : "Full screen"; });
      sheet.querySelectorAll(".player-fs-toggle").forEach(btn => {
        btn.setAttribute("aria-label", entering ? "Exit full screen" : "Full screen with Watch Party");
        btn.title = entering ? "Exit full screen" : "Full screen with Watch Party";
        const p = btn.querySelector("path");
        if (p) p.setAttribute("d", entering ? "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" : "M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4");
      });
      if (entering) {
        // Fullscreen documentElement first so both player AND Watch Party (docked or dropdown) stay in the Top Layer even while tab-sharing
        const fsTarget = document.documentElement;
        if (layer && layer.parentElement === overlay) document.body.appendChild(layer);
        void dwEnterFs(fsTarget).catch(() => {
          if (layer && layer.parentElement !== overlay) overlay.appendChild(layer);
          return dwEnterFs(overlay).catch(() => {
            if (innerWidth > 900) {
              sheet.classList.remove("is-mobile-fs");
              document.body.classList.remove("dw-player-fs");
              sheet.querySelectorAll(".player-fullscreen-btn span").forEach(sp => { sp.textContent = "Full screen"; });
              sheet.querySelectorAll(".player-fs-toggle").forEach(btn => {
                btn.setAttribute("aria-label", "Full screen with Watch Party");
                btn.title = "Full screen with Watch Party";
                const p = btn.querySelector("path");
                if (p) p.setAttribute("d", "M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4");
              });
              toast("Browser blocked fullscreen while sharing — press F11 for fullscreen");
            }
          });
        });
        wakePlayerControls();
      } else {
        if (isNativeFs) void dwExitFs().catch(() => {});
        if (layer && layer.parentElement === overlay) document.body.appendChild(layer);
        if (layer && !layer.hidden) partyPlace();
      }
      if (layer && !layer.hidden) requestAnimationFrame(partyPlace);
      return;
    }

    const closeBtn = t.closest("[data-close-overlay]");
    if (closeBtn || t === $("#overlay")) {
      closeOverlay();
      return;
    }

    const navBtn = t.closest("[data-nav]");
    if (navBtn) {
      navGo(navBtn.dataset.nav);
      return;
    }

    const mnavBtn = t.closest("[data-mnav]");
    if (mnavBtn) {
      const k = mnavBtn.dataset.mnav;
      if (k === "watchlist") { setActiveNav(k); openWatchlist(); }
      else if (k === "search") { openSearch(); }
      else navGo(k);
      return;
    }

    const rmCw = t.closest("[data-remove-cw]");
    if (rmCw) {
      ev.stopPropagation();
      const id = Number(rmCw.dataset.removeCw);
      const rmItem = byId(id);
      if (rmItem) state.cwDeleted[itemKey(rmItem)] = Date.now();
      state.continueWatching = state.continueWatching.filter(c => c.id !== id);
      saveState(true);
      renderMain();
      renderHero();
      toast("Removed from Continue Watching");
      return;
    }

    const dTabBtn = t.closest("[data-detail-tab]");
    if (dTabBtn) {
      detailTab = dTabBtn.dataset.detailTab === "similar" ? "similar" : "episodes";
      document.querySelectorAll(".dm-tab-btn").forEach(b => {
        const active = b.dataset.detailTab === detailTab;
        b.classList.toggle("on", active);
        b.setAttribute("aria-selected", String(active));
      });
      document.querySelector(".detail-eps-panel")?.classList.toggle("is-active", detailTab === "episodes");
      document.querySelector(".detail-similar-panel")?.classList.toggle("is-active", detailTab === "similar");
      return;
    }

    const shareDetBtn = t.closest("[data-share-detail]");
    if (shareDetBtn) {
      const x = byId(Number(shareDetBtn.dataset.shareDetail));
      const url = location.origin + location.pathname;
      if (navigator.share && x) {
        navigator.share({ title: `${x.t} · Donut Watch`, text: x.d, url }).catch(() => {});
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(() => toast("Link copied to clipboard")).catch(() => toast("Ready to share"));
      } else {
        toast("Ready to share");
      }
      return;
    }

    const playEl = t.closest("[data-play-id]");
    if (playEl) {
      const nextId = Number(playEl.dataset.playId);
      const nextEp = Number(playEl.dataset.playEp || 1);
      const nextSe = Number(playEl.dataset.playSeason || 1);
      const nextTime = playEl.dataset.playTime !== undefined ? Number(playEl.dataset.playTime) : 0;
      const hostBroadcast = Boolean(party.id && partyIsHost());
      if (hostBroadcast) {
        party.syncEpoch += 1;
        party.readyPeers.clear();
        party.peerReadyEpoch.clear();
      }
      void openPlayer(
        nextId,
        nextEp,
        Number(playEl.dataset.playPct || 0),
        nextSe,
        playEl.dataset.playTime !== undefined ? nextTime : undefined
      );
      if (hostBroadcast) {
        const x = byId(nextId);
        if (x) partySync({ type: "play", from: party.selfId, syncEpoch: party.syncEpoch, id: nextId, key: itemKey(x), ep: nextEp, season: nextSe, serverIdx: player.activeServerIdx || 0, time: Math.floor(nextTime || 0), at: Date.now(), forceReload: true, playing: true });
      }
      return;
    }

    const authBtn = t.closest("[data-watch-auth]");
    if (authBtn) {
      const mode = authBtn.dataset.watchAuth === "create" ? "create" : "signin";
      window.DonutAccount?.open?.(mode);
      return;
    }

    const detailEl = t.closest("[data-open-detail]");
    if (detailEl) {
      openDetail(Number(detailEl.dataset.openDetail), false);
      return;
    }

    const wlEl = t.closest("[data-toggle-wl]");
    if (wlEl) {
      if (!getSignedInUserId()) {
        window.DonutAccount?.open?.("signin");
        toast("Sign in to save titles to your Watchlist");
        return;
      }
      const id = Number(wlEl.dataset.toggleWl);
      const x = byId(id);
      if (!x) return;
      if (state.watchlist[id]) { delete state.watchlist[id]; toast(`Removed “${x.t}” from your watchlist`); }
      else { state.watchlist[id] = true; toast(`Added “${x.t}” to your watchlist`); }
      saveState();
      renderHero();
      renderMain();
      if ($("#overlay").classList.contains("open") && currentDetail === id) openDetail(id, true);
      else if (player.id === id) {
        const inL = !!state.watchlist[id];
        wlEl.classList.toggle("in-list", inL);
        wlEl.innerHTML = wlEl.classList.contains("mob-icon-btn")
          ? (inL ? CHECK : PLUS)
          : (inL ? CHECK + " In Watchlist" : PLUS + " Watchlist");
        if (wlEl.classList.contains("mob-icon-btn")) {
          wlEl.setAttribute("aria-label", inL ? "Remove from My List" : "Add to My List");
          wlEl.title = inL ? "In My List" : "My List";
        }
      }
      return;
    }

    const likeEl = t.closest("[data-toggle-like]");
    if (likeEl) {
      if (!getSignedInUserId()) {
        window.DonutAccount?.open?.("signin");
        toast("Sign in to like titles");
        return;
      }
      const id = Number(likeEl.dataset.toggleLike);
      const x = byId(id);
      if (!x) return;
      state.liked[id] = !state.liked[id];
      saveState();
      toast(state.liked[id] ? `You liked “${x.t}”` : "Removed your like");
      if (currentDetail === id) openDetail(id, true);
      return;
    }

    const heroDot = t.closest("[data-hero-idx]");
    if (heroDot) {
      state.heroIdx = Number(heroDot.dataset.heroIdx || 0);
      renderHero();
      restartHeroTimer();
      return;
    }

    const fSub = t.closest("[data-filter-sub]");
    if (fSub) {
      state.sub = fSub.dataset.filterSub;
      state.browseLimit = BROWSE_STEP;
      renderMain();
      if (fSub.dataset.scrollBrowse) scrollToBrowse();
      return;
    }

    const fGenre = t.closest("[data-filter-genre]");
    if (fGenre) {
      state.genre = fGenre.dataset.filterGenre;
      state.query = "";
      state.browseLimit = BROWSE_STEP;
      const si = $("#searchInput");
      if (si) si.value = "";
      renderMain();
      return;
    }

    const rangeBtn = t.closest("[data-ep-range]");
    if (rangeBtn && (currentDetail !== null || player.id !== null)) {
      epRangeStart = Number(rangeBtn.dataset.epRange || 0);
      const host = $("#detailEpsHost") || $("#mobPlayerEpsHost");
      const x = currentDetail !== null ? byId(currentDetail) : byId(player.id);
      if (host && x) {
        host.innerHTML = renderEpisodeRows(x);
        bindEpJumpInput(x);
      }
      return;
    }

    const rdMode = t.closest("[data-reader-mode]");
    if (rdMode && reader.id !== null) {
      const x = byId(reader.id);
      reader.mode = rdMode.dataset.readerMode === "page" ? "page" : "scroll";
      if (x) renderNativeReader(x);
      return;
    }
    if (t.closest("[data-reader-wide]") && reader.id !== null) {
      const x = byId(reader.id);
      reader.wide = !reader.wide;
      if (x) renderNativeReader(x);
      return;
    }
    const rdCh = t.closest("[data-reader-ch]");
    if (rdCh && reader.id !== null && reader.manifest) {
      const x = byId(reader.id);
      reader.chIdx = Number(rdCh.dataset.readerCh || 0);
      reader.page = 1;
      if (x) renderNativeReader(x);
      return;
    }
    const rdPg = t.closest("[data-reader-page]");
    if (rdPg && reader.id !== null && reader.manifest) {
      const x = byId(reader.id);
      const ch = reader.manifest.chapters[reader.chIdx];
      const step = Number(rdPg.dataset.readerPage || 0);
      if (x && ch) {
        const nextPg = reader.page + step;
        if (nextPg < 1 && reader.chIdx > 0) {
          reader.chIdx--;
          reader.page = reader.manifest.chapters[reader.chIdx].pages.length;
        } else if (nextPg > ch.pages.length && reader.chIdx < reader.manifest.chapters.length - 1) {
          reader.chIdx++;
          reader.page = 1;
        } else {
          reader.page = Math.max(1, Math.min(ch.pages.length, nextPg));
        }
        renderNativeReader(x);
      }
      return;
    }

    const srvBtn = t.closest("[data-select-server]");
    if (srvBtn && player.id !== null) {
      const idx = Number(srvBtn.dataset.selectServer || 0);
      const srv = player.servers[idx];
      const x = byId(player.id);
      if (srv && x) {
        if (isBlockedEmbed(srv.url)) {
          toast("That server is blocked for ads — try another server");
          return;
        }
        player.activeServerIdx = idx;
        player.embedUrl = srv.url;
        renderPlayerShell(x, { title: "Loading", body: "" });
        if (!x.isSport && !x.isComic) startStreamProgressTracker(x.id);
        if (party.id && partyIsHost()) partyBroadcastState("play", true);
        if (tvMode) {
          requestAnimationFrame(() => document.querySelector(`#playerSheet [data-select-server="${idx}"]`)?.focus({ preventScroll: true }));
        }
      }
      return;
    }

    const seasonBtn = t.closest("[data-select-season]");
    if (seasonBtn && (currentDetail !== null || player.id !== null)) {
      currentSeason = Number(seasonBtn.dataset.selectSeason || 1);
      epShown = 12;
      if (currentDetail !== null) {
        openDetail(currentDetail, true);
      } else {
        const mobHost = $("#mobPlayerEpsHost");
        const px = byId(player.id);
        if (mobHost && px) mobHost.innerHTML = renderEpisodeRows(px);
      }
      return;
    }

    if (t.closest("[data-more-eps]") && (currentDetail !== null || player.id !== null)) {
      epShown += 12;
      if (currentDetail !== null) {
        openDetail(currentDetail, true);
      } else {
        const mobHost = $("#mobPlayerEpsHost");
        const px = byId(player.id);
        if (mobHost && px) mobHost.innerHTML = renderEpisodeRows(px);
      }
      return;
    }

    if (t.closest("[data-local-toggle]") && player.id !== null) {
      toggleLocalPlay();
      return;
    }

    const skipBtn = t.closest("[data-local-skip]");
    if (skipBtn && player.id !== null) {
      player.t = Math.min(player.dur, Math.max(0, player.t + Number(skipBtn.dataset.localSkip || 0)));
      if (party.id) partySync({ type: "seek", id: player.id, time: player.t });
      updateLocalPlayerUI();
      saveProgress(player.id, player.ep, player.season, Math.round((player.t / player.dur) * 100), player.dur, player.t, false);
      return;
    }

    const toastBtn = t.closest("[data-toast-msg]");
    if (toastBtn) {
      toast(toastBtn.dataset.toastMsg || "");
      return;
    }

    if (t.closest("[data-load-more]")) {
      state.browseLimit += BROWSE_STEP;
      renderMain();
      return;
    }

    if (t.closest("[data-clear-search]")) {
      state.query = "";
      state.browseLimit = BROWSE_STEP;
      const si = $("#searchInput");
      if (si) si.value = "";
      renderMain();
      return;
    }

    const rowBtn = t.closest("[data-row-arrow]");
    if (rowBtn) {
      const row = rowBtn.parentElement?.querySelector(".row");
      if (row) row.scrollBy({ left: Number(rowBtn.dataset.rowArrow) * row.clientWidth * 0.8, behavior: tvMode ? "auto" : "smooth" });
      return;
    }

    const headArrow = t.closest("[data-scroll-row]");
    if (headArrow) {
      const row = document.getElementById(headArrow.dataset.scrollRow);
      if (row) row.scrollBy({ left: Number(headArrow.dataset.dir) * row.clientWidth * 0.8, behavior: tvMode ? "auto" : "smooth" });
      return;
    }

    const pickBtn = t.closest("[data-pick-suggest]");
    if (pickBtn) {
      const id = Number(pickBtn.dataset.pickSuggest);
      closeSuggest();
      const si = $("#searchInput");
      if (si) si.value = "";
      state.query = "";
      const x = byId(id);
      if (x && x.section !== state.section) setSection(x.section);
      openDetail(id, false);
      return;
    }

    if (!t.closest("#searchWrap") && !t.closest(".bottom-bar")) closeSuggest();
  });

  document.addEventListener("submit", ev => {
    if (ev.target.id !== "partyForm") return;
    ev.preventDefault(); const input = $("#partyMessage"); const value = input?.value.trim(); if (!value) return;
    const message = { type: "chat", sender: party.selfId, name: partyName(), text: value };
    party.messages.push(message); partySync(message); partyAppendChat(message);
    if (input) { input.value = ""; input.focus({ preventScroll: true }); }
  });
  document.addEventListener("input", ev => {
    if (ev.target.matches?.("[data-party-screen-vol]")) {
      const vol = Math.max(0, Math.min(1, Number(ev.target.value)));
      party.screenVolume = vol;
      party.screenMuted = vol === 0;
      const aud = document.getElementById("partyScreenAudio");
      if (aud) { aud.volume = vol; aud.muted = party.screenMuted; }
      partySyncRelayScrGain();
      const muteBtn = document.querySelector("#partyScreenStage [data-party-screen-mute]");
      if (muteBtn) {
        muteBtn.setAttribute("aria-label", party.screenMuted ? "Unmute screen audio" : "Mute screen audio");
        muteBtn.title = party.screenMuted ? "Unmute screen audio" : "Mute screen audio";
        muteBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${party.screenMuted ? PARTY_VOL_OFF_SVG : PARTY_VOL_ON_SVG}</svg>`;
      }
      return;
    }
    if (ev.target.id === "partyJoinUrl") {
      $(".party-join-row")?.classList.toggle("is-ready", Boolean(ev.target.value.trim()));
      return;
    }
    if (ev.target.id !== "partySearch") return;
    const query = ev.target.value.trim().toLowerCase(); let shown = 0;
    document.querySelectorAll("[data-party-select]").forEach(option => {
      const match = option.dataset.searchText.includes(query);
      option.hidden = !match; if (match) shown++;
    });
    const empty = $("[data-party-no-results]"); if (empty) empty.hidden = shown > 0;
  });
  document.addEventListener("change", ev => {
    if (ev.target.id === "mobSeasonSelect" && player.id !== null) {
      const px = byId(player.id);
      if (px) {
        currentSeason = Math.max(1, Number(ev.target.value || 1));
        const cnt = seasonEpisodeCount(px, currentSeason);
        epShown = Math.min(60, Math.max(12, cnt));
        const mobHost = $("#mobPlayerEpsHost");
        if (mobHost) mobHost.innerHTML = renderEpisodeRows(px);
        const cntEl = $("#mobEpsCount");
        if (cntEl) cntEl.textContent = `${cnt} Episode${cnt === 1 ? "" : "s"}`;
      }
      return;
    }
    if (ev.target.id !== "readerChSelect" || reader.id === null) return;
    const x = byId(reader.id);
    reader.chIdx = Number(ev.target.value || 0);
    reader.page = 1;
    if (x) renderNativeReader(x);
  });

  let playerIdleTimer = 0;
  let playerShieldArmedAt = 0;
  function wakePlayerControls() {
    const sheet = $("#playerSheet");
    if (!sheet || !sheet.classList.contains("has-stream")) return;
    sheet.classList.remove("player-controls-idle");
    clearTimeout(playerIdleTimer);
    playerIdleTimer = setTimeout(() => {
      const cur = $("#playerSheet");
      if (cur && cur.classList.contains("has-stream") && cur.classList.contains("heading-collapsed")) {
        playerShieldArmedAt = Date.now() + 180;
        cur.classList.add("player-controls-idle");
      }
    }, 3000);
  }
  ["pointermove", "mousemove", "mousedown", "pointerdown", "touchstart", "keydown", "wheel"].forEach(evt => {
    document.addEventListener(evt, ev => {
      if (!document.body.classList.contains("dw-playing")) return;
      const onShield = ev.target?.classList?.contains?.("player-wake-shield");
      if (onShield && (evt === "pointermove" || evt === "mousemove") && Date.now() < playerShieldArmedAt) return;
      wakePlayerControls();
    }, { passive: true, capture: true });
  });
  document.addEventListener("pointerenter", ev => {
    if (ev.target?.classList?.contains?.("player-wake-strip")) wakePlayerControls();
  }, true);

  let redirectingIframeFs = false;
  let dwFsPromptTimer = 0;
  function dwShowFsPromptBtn(overlay) {
    document.getElementById("dwFsPromptBtn")?.remove();
    clearTimeout(dwFsPromptTimer);
    if (!overlay) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "dwFsPromptBtn";
    btn.className = "dw-fs-prompt-btn";
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4"/></svg><span>Enter Full Screen</span>';
    btn.addEventListener("click", () => {
      btn.remove();
      clearTimeout(dwFsPromptTimer);
      const sheet = $("#playerSheet"), layer = $("#partyLayer");
      if (sheet) {
        sheet.classList.add("is-mobile-fs");
        document.body.classList.add("dw-player-fs");
      }
      if (layer && layer.parentElement === overlay) document.body.appendChild(layer);
      void dwEnterFs(document.documentElement).catch(() => {
        if (layer && layer.parentElement !== overlay) overlay.appendChild(layer);
        return dwEnterFs(overlay).catch(() => {});
      });
      wakePlayerControls();
    });
    overlay.appendChild(btn);
    dwFsPromptTimer = setTimeout(() => { btn.remove(); }, 6000);
  }
  const onDwFullscreenChange = () => {
    const overlay = $("#overlay"), layer = $("#partyLayer"), sheet = $("#playerSheet"), frame = $("#watchFrame");
    const fsEl = dwFsEl();
    // Only intercept inner iframe fullscreen when in a Watch Party so solo fullscreen stays native.
    if (party.id && overlay && sheet && fsEl && fsEl !== overlay && fsEl !== document.documentElement && (fsEl === frame || sheet.contains(fsEl))) {
      redirectingIframeFs = true;
      sheet.classList.add("is-mobile-fs");
      document.body.classList.add("dw-player-fs");
      sheet.querySelectorAll(".player-fullscreen-btn span").forEach(sp => { sp.textContent = "Exit"; });
      sheet.querySelectorAll(".player-fs-toggle").forEach(btn => {
        btn.setAttribute("aria-label", "Exit full screen");
        btn.title = "Exit full screen";
        const p = btn.querySelector("path");
        if (p) p.setAttribute("d", "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6");
      });
      if (layer && layer.parentElement === overlay) document.body.appendChild(layer);
      layer?.classList.add("party-fullscreen");
      if (layer) { layer.style.left = ""; layer.style.right = ""; layer.style.top = ""; layer.style.maxHeight = ""; }
      wakePlayerControls();
      const sharingSelf = Boolean(party.screenSharerId === party.selfId && party.screenLocalVideo);
      dwExitFs().then(() => {
        if (sharingSelf && innerWidth > 900) {
          sheet.classList.remove("is-mobile-fs");
          document.body.classList.remove("dw-player-fs");
          toast("Press F11 for fullscreen while sharing this tab");
          return;
        }
        return dwEnterFs(document.documentElement).catch(() => dwEnterFs(overlay).catch(() => {
          // Browsers require a fresh click to re-enter OS fullscreen after exiting iframe fullscreen.
          dwShowFsPromptBtn(overlay);
        }));
      }).finally(() => {
        setTimeout(() => {
          redirectingIframeFs = false;
          wakePlayerControls();
          if (layer && !layer.hidden) partyPlace();
        }, 250);
      });
      return;
    }
    const active = fsEl === overlay || fsEl === document.documentElement;
    if (active) {
      document.getElementById("dwFsPromptBtn")?.remove();
      clearTimeout(dwFsPromptTimer);
      if (fsEl === overlay && layer && layer.parentElement !== overlay) overlay.appendChild(layer);
      if (fsEl === document.documentElement && layer && layer.parentElement === overlay) document.body.appendChild(layer);
      wakePlayerControls();
    }
    if (sheet && !active && !redirectingIframeFs && sheet.classList.contains("is-mobile-fs") && innerWidth > 900) {
      sheet.classList.remove("is-mobile-fs");
      document.body.classList.remove("dw-player-fs");
    }
    if (sheet) {
      const isFs = active || sheet.classList.contains("is-mobile-fs");
      sheet.querySelectorAll(".player-fullscreen-btn span").forEach(sp => { sp.textContent = isFs ? "Exit" : "Full screen"; });
      sheet.querySelectorAll(".player-fs-toggle").forEach(btn => {
        btn.setAttribute("aria-label", isFs ? "Exit full screen" : "Full screen with Watch Party");
        btn.title = isFs ? "Exit full screen" : "Full screen with Watch Party";
        const p = btn.querySelector("path");
        if (p) p.setAttribute("d", isFs ? "M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" : "M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4");
      });
    }
    layer?.classList.toggle("party-fullscreen", active);
    if (active && layer) { layer.style.left = ""; layer.style.right = ""; layer.style.top = ""; layer.style.maxHeight = ""; }
    if (!active && !redirectingIframeFs && layer && layer.parentElement === overlay) { document.body.appendChild(layer); if (!layer.hidden) partyPlace(); }
  };
  document.addEventListener("fullscreenchange", onDwFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onDwFullscreenChange);

  $("#logoBtn")?.addEventListener("click", ev => { ev.preventDefault(); navGo("home"); });
  $("#footLogoBtn")?.addEventListener("click", ev => { ev.preventDefault(); navGo("home"); });
  $("#searchBtn")?.addEventListener("click", () => {
    if ($("#searchWrap")?.classList.contains("open")) closeSuggest();
    else openSearch();
  });

  const searchInput = $("#searchInput");
  const suggest = $("#suggest");
  if (searchInput && suggest) {
    const runSearchInput = () => {
      const q = searchInput.value.trim();
      if (!q) { suggest.classList.remove("open"); return; }
      const hits = searchCatalog(q, CATALOG).slice(0, 12);
      suggest.innerHTML = hits.length ? hits.map(x => {
        const img = x.poster ? `<img src="${esc(x.poster)}" alt="" loading="lazy">` : esc(x.gl);
        const meta = x.isSport
          ? `${esc(x.league)} · ${esc(x.e)}`
          : `${x.y} · ${(x.g || []).slice(0, 3).join(" · ")} · ★ ${Number(x.s || 8.0).toFixed(1)}`;
        return `<button type="button" data-pick-suggest="${x.id}"><span class="mini" style="background:${grad(x)};font-size:${glSize(x, 17)}px">${img}</span>`
          + `<span class="grow"><b>${esc(x.t)}</b><span>${meta}</span></span>`
          + `<span class="type-badge ${typeClass(x)}">${badgeLabel(x)}</span></button>`;
      }).join("") : `<div class="none">Nothing found for “${esc(searchInput.value)}” in Anime, Comics &amp; Manga, Cinema, Cartoons or Sports</div>`;
      suggest.classList.add("open");
    };
    const commitSearch = () => {
      const qText = searchInput.value.trim();
      if (qText) {
        const allHits = searchCatalog(qText, CATALOG);
        const curHasHits = state.section !== "Home" && allHits.some(x => x.section === state.section);
        if (state.section === "Home" || !curHasHits) {
          setSection(allHits[0]?.section || "Cinema");
          if (searchInput) searchInput.value = qText;
        }
      }
      state.query = qText;
      state.browseLimit = BROWSE_STEP;
      renderMain();
      closeSuggest();
      scrollToBrowse();
    };
    searchInput.addEventListener("input", runSearchInput);
    searchInput.addEventListener("search", () => {
      if (!searchInput.value.trim()) {
        state.query = "";
        suggest.classList.remove("open");
        renderMain();
      } else {
        commitSearch();
      }
    });
    searchInput.addEventListener("keydown", ev => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        commitSearch();
      }
    });
    searchInput.addEventListener("focus", () => {
      if (searchInput.value.trim()) runSearchInput();
    });
  }

  /* ================= SMART TV REMOTE / D-PAD NAVIGATION ================= */
  try {
    window.tizen?.tvinputdevice?.registerKeyBatch?.(["MediaPlayPause", "MediaPlay", "MediaPause", "MediaFastForward", "MediaRewind", "MediaStop"]);
  } catch {}

  function enableTvMode() {
    if (tvMode) return;
    tvMode = true;
    document.documentElement.classList.add("tv-mode");
    document.body.classList.add("tv-mode");
  }

  function focusAndScrollTv(el) {
    el.focus({ preventScroll: true });
    const row = el.closest(".row");
    if (row && row.scrollWidth > row.clientWidth + 4) {
      const rr = row.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (er.left < rr.left || er.right > rr.right) {
        row.scrollLeft += (er.left + er.width / 2) - (rr.left + rr.width / 2);
      }
    }
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight || 1080;
    const topPad = 110;
    const botPad = 48;
    if (r.top < topPad) {
      window.scrollTo(0, Math.max(0, window.scrollY + r.top - topPad));
    } else if (r.bottom > vh - botPad) {
      window.scrollTo(0, window.scrollY + r.bottom - (vh - botPad));
    }
  }

  function tvCandidates() {
    const overlayOpen = $("#overlay")?.classList.contains("open");
    const roots = overlayOpen ? [$("#overlay")] : [$("#nav"), $("#hero"), $("#main"), $("footer")];
    const sel = 'a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), [tabindex="0"]';
    const out = [];
    const vh = window.innerHeight || 1080;
    for (const root of roots) {
      if (!root || root.hidden) continue;
      for (const el of root.querySelectorAll(sel)) {
        if (el.classList.contains("row-arrow") || el.offsetParent === null) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;
        if (!overlayOpen && (r.bottom < -220 || r.top > vh + 220)) continue;
        out.push({ el, r, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
      }
    }
    return out;
  }

  function moveTvFocus(dir) {
    enableTvMode();
    const items = tvCandidates();
    if (!items.length) return false;
    const cur = document.activeElement;
    const curItem = items.find(i => i.el === cur);
    if (!curItem) {
      const first = items.find(i => i.el.matches(".btn-play, .watch-choices button, .card, .cw-thumb")) || items[0];
      focusAndScrollTv(first.el);
      return true;
    }

    let best = null;
    let bestScore = Infinity;
    for (const item of items) {
      if (item.el === cur) continue;
      const dx = item.cx - curItem.cx;
      const dy = item.cy - curItem.cy;
      let primary = 0, cross = 0;
      if (dir === "ArrowRight") {
        if (dx <= 6) continue;
        primary = dx;
        cross = Math.abs(dy);
      } else if (dir === "ArrowLeft") {
        if (dx >= -6) continue;
        primary = -dx;
        cross = Math.abs(dy);
      } else if (dir === "ArrowDown") {
        if (dy <= 6) continue;
        primary = dy;
        cross = Math.abs(dx);
      } else if (dir === "ArrowUp") {
        if (dy >= -6) continue;
        primary = -dy;
        cross = Math.abs(dx);
      }
      // Prefer same-row/same-column targets over far diagonal jumps
      const overlapX = Math.min(curItem.r.right, item.r.right) - Math.max(curItem.r.left, item.r.left);
      const overlapY = Math.min(curItem.r.bottom, item.r.bottom) - Math.max(curItem.r.top, item.r.top);
      const aligned = (dir === "ArrowLeft" || dir === "ArrowRight") ? overlapY > 0 : overlapX > 0;
      const score = primary + cross * (aligned ? 0.6 : 2.6);
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best) {
      focusAndScrollTv(best.el);
      return true;
    }
    return false;
  }

  const FORCE_TV_PARAM = /[?&]app=tv(?:&|$)/i.test(location.search);
  document.addEventListener("pointerdown", () => {
    if (!FORCE_TV_PARAM && !TV_UA_RX.test(navigator.userAgent || "") && tvMode) {
      tvMode = false;
      document.documentElement.classList.remove("tv-mode");
      document.body.classList.remove("tv-mode");
      restartHeroTimer();
    }
  }, { passive: true });

  // LG webOS Magic Remote scroll wheel support — rAF-coalesced, zero forced reflows, works on ALL pages & overlays
  function tvWheelDelta(val, mode) {
    if (!val) return 0;
    const px = mode === 1 ? val * 36 : mode === 2 ? val * window.innerHeight * 0.8 : val;
    return Math.abs(px) < 48 ? Math.sign(px) * 140 : px * 1.45;
  }
  let tvWheelRaf = 0;
  let tvWheelPendingY = 0;
  let tvWheelPendingTarget = null;
  window.addEventListener("wheel", ev => {
    if (!tvMode) return;
    const rawY = ev.deltaY || 0;
    const rawX = ev.deltaX || 0;
    const dy = tvWheelDelta(rawY, ev.deltaMode);
    const dx = tvWheelDelta(rawX, ev.deltaMode);
    const tgt = ev.target && ev.target.closest ? ev.target : null;

    // 1. Search suggestion list
    const sug = tgt?.closest?.("#suggest");
    if (sug && dy) {
      sug.scrollTop += dy;
      return;
    }

    // 2. Detail / Watchlist / Auth overlay (don't steal events over the video player screen)
    const overlay = $("#overlay");
    if (overlay && overlay.classList.contains("open")) {
      const rStage = tgt?.closest?.("#readerStage");
      if (rStage && dy) {
        rStage.scrollTop += dy;
        return;
      }
      if (tgt?.closest?.(".screen")) return;
      const oRow = tgt?.closest?.(".row");
      if (oRow && (Math.abs(rawX) > Math.abs(rawY) || (ev.shiftKey && rawY))) {
        oRow.scrollLeft += Math.abs(rawX) > Math.abs(rawY) ? dx : dy;
        return;
      }
      if (dy) {
        tvWheelPendingTarget = overlay;
        tvWheelPendingY += dy;
        if (!tvWheelRaf) {
          tvWheelRaf = requestAnimationFrame(() => {
            const y = tvWheelPendingY;
            const target = tvWheelPendingTarget;
            tvWheelPendingY = 0;
            tvWheelRaf = 0;
            if (target && target !== window) target.scrollTop += y;
            else window.scrollBy(0, y);
          });
        }
      }
      return;
    }

    // 3. Horizontal shelves (horizontal wheel or Shift+wheel)
    const row = tgt?.closest?.(".row");
    if (row && (Math.abs(rawX) > Math.abs(rawY) || (ev.shiftKey && rawY))) {
      row.scrollLeft += Math.abs(rawX) > Math.abs(rawY) ? dx : dy;
      return;
    }

    // 4. Main vertical scroll across Home, Anime, Comics & Manga, Cinema, Cartoons & Sports
    if (dy) {
      tvWheelPendingTarget = window;
      tvWheelPendingY += dy;
      if (!tvWheelRaf) {
        tvWheelRaf = requestAnimationFrame(() => {
          const y = tvWheelPendingY;
          tvWheelPendingY = 0;
          tvWheelRaf = 0;
          window.scrollBy(0, y);
        });
      }
    }
  }, { passive: true, capture: true });

  document.addEventListener("keydown", ev => {
    const tag = (document.activeElement?.tagName || "").toUpperCase();
    const inInput = tag === "INPUT" || tag === "TEXTAREA";
    const kc = ev.keyCode || 0;

    // Back / Return keys across Web, Android TV, LG webOS (461), and Samsung Tizen (10009)
    if (ev.key === "Escape" || ev.key === "GoBack" || ev.key === "BrowserBack" || kc === 461 || kc === 10009 || (ev.key === "Backspace" && !inInput)) {
      ev.preventDefault();
      if (party.screenExpanded) {
        if (party.screenSharerId) party.screenDismissedKey = `${party.screenSharerId}:${party.screenStartedAt}`;
        partyRemoveScreenStage();
      } else if ($("#overlay")?.classList.contains("open")) {
        closeOverlay();
      } else {
        closeSuggest();
      }
      return;
    }

    // TV remote media playback keys
    if (player.id !== null) {
      if (ev.key === "MediaPlayPause" || ev.key === "MediaPlay" || ev.key === "MediaPause" || kc === 179 || kc === 415 || kc === 19) {
        if ($("#bigToggle")) { ev.preventDefault(); toggleLocalPlay(); }
        return;
      }
      if (ev.key === "MediaFastForward" || kc === 417) {
        if ($("#seekBar")) { ev.preventDefault(); $("[data-local-skip=\"10\"]")?.click(); }
        return;
      }
      if (ev.key === "MediaRewind" || kc === 412) {
        if ($("#seekBar")) { ev.preventDefault(); $("[data-local-skip=\"-10\"]")?.click(); }
        return;
      }
      if (ev.key === "MediaStop" || kc === 413) {
        ev.preventDefault();
        closeOverlay();
        return;
      }
    }

    // Native Donut Watch Reader page flip (Page mode)
    if (reader.id !== null && reader.mode === "page" && !inInput && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) {
      ev.preventDefault();
      const btn = document.querySelector(`#readerSheet [data-reader-page="${ev.key === "ArrowRight" ? "1" : "-1"}"]`);
      if (btn) btn.click();
      return;
    }

    // Directional D-pad navigation (Smart TVs / explicit TV mode only — never hijack desktop/laptop arrow keys)
    if (ev.key === "ArrowUp" || ev.key === "ArrowDown" || ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      if (inInput && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) return;
      if (!tvMode && !FORCE_TV_PARAM && !TV_UA_RX.test(navigator.userAgent || "")) return;
      if (moveTvFocus(ev.key)) ev.preventDefault();
      return;
    }

    // Enter / DPadCenter activation for custom role="button" elements like .cw-thumb
    if ((ev.key === "Enter" || ev.key === "DPadCenter" || ev.key === "Select" || kc === 13) && !inInput) {
      const ae = document.activeElement;
      if (ae && ae.tagName === "DIV" && ae.getAttribute("role") === "button") {
        ev.preventDefault();
        ae.click();
      }
    }
  });

  window.addEventListener("message", ev => {
    if (player.id === null) return;
    const curItem = byId(player.id);
    if (!curItem || curItem.isComic || (curItem.isSport && curItem.isLive)) return;
    let payload = ev.data;
    if (typeof payload === "string") {
      try { payload = JSON.parse(payload); } catch { return; }
    }
    if (!payload || typeof payload !== "object") return;
    const d = payload.data && typeof payload.data === "object" ? payload.data : payload;
    const dur = Number(d.duration || payload.duration || 0);
    const cur = Number(d.currentTime ?? d.time ?? payload.currentTime ?? payload.time ?? 0);
    if (Number.isFinite(cur) && cur > 3 && cur < 43200) {
      player.t = Math.floor(cur);
      if (Number.isFinite(dur) && dur > 30 && dur < 43200) player.dur = Math.floor(dur);
      const pct = player.dur ? Math.round((player.t / player.dur) * 100) : 1;
      if (Math.abs(pct - (getSavedProgress(player.id)?.pct || 0)) >= 2) {
        saveProgress(player.id, player.ep, player.season, pct, player.dur, player.t, false);
      }
    }
  });

  window.addEventListener("donut-account-change", () => {
    trackWatchActive();
    loadState();
    renderHero();
    renderMain();
    syncSearchAlign();
    if (getSignedInUserId() && pendingPlay) {
      const req = pendingPlay;
      pendingPlay = null;
      openPlayer(req.id, req.ep, req.pct, req.season, req.resumeSec);
    } else if (!getSignedInUserId() && player.id !== null) {
      closeOverlay();
    }
  });

  window.addEventListener("donut-account-menu", ev => {
    const action = ev?.detail?.action;
    if (action === "watch:watchlist") {
      openWatchlist();
    } else if (action === "watch:history") {
      if (!getSignedInUserId()) return;
      if (!state.continueWatching.length) {
        toast("Nothing in Continue Watching yet — start watching any title");
        return;
      }
      if (!state.continueWatching.some(c => byId(c.id)?.section === state.section)) {
        const first = byId(state.continueWatching[0].id);
        if (first) setSection(first.section);
      }
      document.getElementById("cwSec")?.scrollIntoView({ behavior: tvMode ? "auto" : "smooth", block: "start" });
    }
  });

  function persistLocalStateOnly() {
    const uid = getSignedInUserId();
    if (!uid) return;
    const cwLive = serializeCW(state.continueWatching);
    const liveKeys = new Set(cwLive.map(c => c.k));
    const keptUnloaded = (state.unloadedCW || []).filter(r => r?.k && !liveKeys.has(r.k) && !(state.cwDeleted[r.k] && Number(state.cwDeleted[r.k]) >= Number(r.at || 0)));
    const cwSerialized = [...cwLive, ...keptUnloaded].sort((a, b) => Number(b.at || 0) - Number(a.at || 0)).slice(0, 20);
    try {
      localStorage.setItem(`${STORE_PREFIX}_${uid}`, JSON.stringify({
        watchlist: state.watchlist,
        liked: state.liked,
        continueWatching: cwSerialized,
        cwDeleted: state.cwDeleted
      }));
    } catch {}
    return cwSerialized;
  }
  window.addEventListener("donut-preferences-change", () => {
    if (!getSignedInUserId()) return;
    const prefs = window.DonutAccount?.getPreferences?.() || {};
    if (prefs.watchCwDeleted && typeof prefs.watchCwDeleted === "object") {
      for (const [k, v] of Object.entries(prefs.watchCwDeleted)) {
        if (Number(v || 0) > Number(state.cwDeleted[k] || 0)) state.cwDeleted[k] = Number(v || 0);
      }
    }
    if (Array.isArray(prefs.watchContinueWatching)) {
      state.continueWatching = mergeCWLists(state.continueWatching, hydrateCW(prefs.watchContinueWatching), state.cwDeleted);
    } else {
      state.continueWatching = mergeCWLists(state.continueWatching, [], state.cwDeleted);
    }
    state.unloadedCW = (state.unloadedCW || []).filter(r => !(r?.k && state.cwDeleted[r.k] && Number(state.cwDeleted[r.k]) >= Number(r.at || 0)));
    if (Array.isArray(prefs.watchWatchlist)) {
      const nextWl = {};
      for (const k of prefs.watchWatchlist) {
        const x = findCatalogByItemKey(k);
        if (x) nextWl[x.id] = true;
      }
      state.watchlist = nextWl;
    }
    if (Array.isArray(prefs.watchLiked)) {
      const nextLiked = {};
      for (const k of prefs.watchLiked) {
        const x = findCatalogByItemKey(k);
        if (x) nextLiked[x.id] = true;
      }
      state.liked = nextLiked;
    }
    persistLocalStateOnly();
    if (player.id === null) {
      renderHero();
      renderMain();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && getSignedInUserId() && player.id !== null) saveState(true);
    if (!document.hidden && party.id && party.channelStatus === "SUBSCRIBED") {
      partySync({ type: "hb", id: party.selfId });
      partyPresenceSync();
    }
  });
  window.addEventListener("beforeunload", () => {
    partyLeaveNow();
    if (getSignedInUserId() && player.id !== null) saveState(true);
  });
  window.addEventListener("pagehide", () => {
    partyLeaveNow();
    if (getSignedInUserId() && player.id !== null) saveState(true);
  });

  window.addEventListener("scroll", () => {
    $("#nav")?.classList.toggle("scrolled", window.scrollY > 40);
  }, { passive: true });

  $("#hero")?.addEventListener("mouseenter", () => clearInterval(state.heroTimer));
  $("#hero")?.addEventListener("mouseleave", restartHeroTimer);
  window.addEventListener("resize", () => { movePills(); if (!tvMode) document.querySelectorAll(".row-wrap").forEach(syncRowArrows); if (!$("#partyLayer")?.hidden) partyPlace(); if (party.screenExpanded) partyApplyScreenCrop(); if (party.screenSharerId === party.selfId && party.screenLocalVideo) partySync({ type: "screen-layout", id: party.selfId, sbRatio: partyLocalSidebarRatio() }); });
  window.addEventListener("orientationchange", () => { setTimeout(() => { movePills(); if (!$("#partyLayer")?.hidden) partyPlace(); }, 120); });
  window.addEventListener("load", movePills);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(movePills);

  /* ================= INIT ================= */
  async function init() {
    const splash = document.getElementById("dwSplash");
    if (splash) {
      const hideSplash = () => {
        if (splash.dataset.done) return;
        splash.dataset.done = "1";
        splash.classList.add("is-out");
        setTimeout(() => splash.remove(), 480);
      };
      if (tvMode || window.matchMedia("(display-mode: standalone)").matches) {
        setTimeout(hideSplash, 1050);
      } else {
        splash.remove();
      }
    }
    if ("serviceWorker" in navigator && /^https?:$/i.test(location.protocol)) {
      try {
        const swUrl = new URL("watch-sw.js?v=3", document.baseURI).href;
        const swScope = new URL("watch/", document.baseURI).pathname;
        if (location.pathname.includes("/watch")) navigator.serviceWorker.register(swUrl, { scope: swScope }).catch(() => {});
      } catch {}
    }
    renderMain();
    requestAnimationFrame(movePills);
    const [animeItems, cinemaItems, cartoonItems, highlightRaw, f1Raw, comicRaw, trendingRaw] = await Promise.all([
      fetch("aniwatch-catalog.json?v=202701021104").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("cinema-catalog.json?v=202701021104").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("cartoon-catalog.json?v=202612252222").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("sports-highlights.json?v=202701020001").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("f1-data.json?v=202701020001").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("comics-manga-catalog.json?v=202612270852").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch("daily-trending.json?v=202701020632").then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    dailyTrending = trendingRaw && typeof trendingRaw === "object" ? trendingRaw : null;
    const comicItems = Array.isArray(comicRaw?.items) ? comicRaw.items : [];
    let f1Sessions = Array.isArray(f1Raw?.sessions) ? f1Raw.sessions : [];
    let f1LiveStreams = Array.isArray(f1Raw?.liveStreams) ? f1Raw.liveStreams : [];
    const f1Replays = Array.isArray(f1Raw?.replays) ? f1Raw.replays : [];
    const f1ReplayIds = new Set(f1Replays.map(r => `hl-${r.id}`));
    const highlightItems = (Array.isArray(highlightRaw) ? highlightRaw.map(normalizeHighlightItem).filter(Boolean) : [])
      .filter(h => !f1ReplayIds.has(h.sportId));
    const initialF1 = buildF1Items(f1Sessions, f1LiveStreams, f1Replays).items;
    buildCatalog(animeItems, cinemaItems, cartoonItems, highlightItems.concat(initialF1), comicItems);
    applyDailyTrendingArtwork();
    updateNavBadges();
    const initialPartyId = new URLSearchParams(location.search).get("party");
    if (initialPartyId) partyJoinRoom(initialPartyId, false, new URLSearchParams(location.search).get("partyItem"), new URLSearchParams(location.search).get("partyKey") || "");
    else if (new URLSearchParams(location.search).get("openParty") === "1") { try { const u = new URL(location.href); u.searchParams.delete("openParty"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {} setTimeout(() => partyOpen(), 80); }
    trackWatchActive();
    loadState();
    renderHero();
    renderMain();
    restartHeroTimer();
    requestAnimationFrame(movePills);
    setTimeout(movePills, 250);
    const resumeQs = new URLSearchParams(location.search);
    const resumeKey = resumeQs.get("resume");
    const tryAutoResume = () => {
      if (!resumeKey) return false;
      const target = findCatalogByItemKey(resumeKey);
      if (!target) return false;
      setSection(target.section);
      openPlayer(target.id, Number(resumeQs.get("ep") || 1), 0, Number(resumeQs.get("se") || 1), Number(resumeQs.get("t") || 0));
      try { const u = new URL(location.href); u.searchParams.delete("resume"); u.searchParams.delete("se"); u.searchParams.delete("ep"); u.searchParams.delete("t"); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch {}
      return true;
    };
    const applyHashSection = () => {
      const h = (location.hash || "").replace(/^#/, "").trim().toLowerCase();
      if (h === "watchlist" || h === "saved") { openWatchlist(); return; }
      const map = { home: "Home", anime: "Anime", comics: "Comics & Manga", "comics-manga": "Comics & Manga", manga: "Comics & Manga", cinema: "Cinema", cartoons: "Cartoons", sports: "Sports" };
      if (map[h] && map[h] !== state.section) setSection(map[h]);
    };
    const resumedNow = tryAutoResume();
    if (!resumedNow) applyHashSection();
    window.addEventListener("hashchange", applyHashSection);
    const refreshLiveSports = () => Promise.all([
      fetchLiveSports(),
      fetchOpenF1Sessions(f1Sessions),
      fetchLiveF1Streams(f1LiveStreams)
    ]).then(([sportItems, nextSessions, nextLiveStreams]) => {
      if (currentDetail !== null || player.id !== null) return;
      if (tvMode && state.section === "Sports" && document.activeElement?.closest("#main")) return;
      f1Sessions = nextSessions;
      f1LiveStreams = nextLiveStreams;
      const f1Items = buildF1Items(f1Sessions, f1LiveStreams, f1Replays).items;
      const mergedSports = (sportItems.length ? sportItems : CATALOG.filter(x => x.isSport && !x.isHighlight && !x.isF1))
        .concat(highlightItems, f1Items);
      buildCatalog(animeItems, cinemaItems, cartoonItems, mergedSports, comicItems);
      updateNavBadges();
      if (!resumedNow && resumeKey && resumeKey.startsWith("sp:")) tryAutoResume();
      if (state.section === "Sports" || state.query.trim()) {
        renderHero();
        renderMain();
        restartHeroTimer();
      }
    });
    refreshLiveSports();
    setInterval(() => {
      if (!document.hidden && state.section === "Sports" && currentDetail === null && player.id === null) refreshLiveSports();
    }, 180000);
  }

  function showAdblockNotice() {
    if (tvMode || party.id || document.getElementById("dwAdblockNotice")) return;
    try { if (sessionStorage.getItem("dw_adblock_notice_dismissed") === "1") return; } catch {}
    const el = document.createElement("aside");
    el.id = "dwAdblockNotice";
    el.className = "dw-adblock-notice";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `<div class="dw-adblock-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg></div><div class="dw-adblock-body"><div class="dw-adblock-meta"><span>DONUT WATCH</span><em>now</em><button type="button" class="dw-adblock-close" data-adblock-dismiss aria-label="Dismiss notification" title="Dismiss"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div><strong>Movie night tip: bring an ad blocker</strong><p>Turn on any ad blocker for the smoothest, drama-free stream. Without one, a few uninvited pop-ups might try to grab popcorn with you.</p><div class="dw-adblock-actions"><button type="button" class="dw-adblock-btn" data-adblock-dismiss>Got it</button></div></div>`;
    const dismiss = () => {
      try { sessionStorage.setItem("dw_adblock_notice_dismissed", "1"); } catch {}
      el.classList.remove("is-open");
      setTimeout(() => el.remove(), 280);
    };
    el.querySelectorAll("[data-adblock-dismiss]").forEach(btn => btn.addEventListener("click", dismiss));
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("is-open"));
  }

  const detailMetaCache = new Map();
  const detailCommentsCache = new Map();
  const detailPrefetchInFlight = new Set();

  function getCachedDetailMeta(x) {
    const key = itemKey(x);
    if (detailMetaCache.has(key)) return detailMetaCache.get(key);
    try {
      const saved = sessionStorage.getItem(`dw_meta_v2_${key}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        detailMetaCache.set(key, parsed);
        return parsed;
      }
    } catch {}
    return null;
  }

  function getCachedComments(key) {
    if (detailCommentsCache.has(key)) return detailCommentsCache.get(key);
    try {
      const saved = sessionStorage.getItem(`dw_comments_v1_${key}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        detailCommentsCache.set(key, parsed);
        return parsed;
      }
    } catch {}
    return null;
  }

  function prefetchDetail(id) {
    const x = byId(Number(id));
    if (!x || x.isSport) return;
    const key = itemKey(x);
    if (detailPrefetchInFlight.has(key)) return;
    detailPrefetchInFlight.add(key);
    if (!getCachedDetailMeta(x)) {
      void enrichDetailAsync(x, x.id, true).catch(() => {});
    }
    if (x.aid && !epCache.has(x.aid)) {
      void fetchEpisodes(x.aid).catch(() => {});
    }
    const client = window.DonutAccount?.getClient?.();
    if (client && !detailCommentsCache.has(key)) {
      void (async () => {
        try {
          const { data: comments } = await client
            .from("watch_comments")
            .select("id, parent_id, user_id, author_name, author_avatar, body, created_at")
            .eq("item_key", key)
            .order("created_at", { ascending: false })
            .limit(100);
          const list = Array.isArray(comments) ? comments : [];
          const votes = [];
          if (list.length) {
            const { data: vd } = await client
              .from("watch_comment_votes")
              .select("comment_id, user_id, value")
              .in("comment_id", list.map(c => c.id));
            if (Array.isArray(vd)) votes.push(...vd);
          }
          const payload = { list, votes };
          detailCommentsCache.set(key, payload);
          try { sessionStorage.setItem(`dw_comments_v1_${key}`, JSON.stringify(payload)); } catch {}
        } catch {}
      })();
    }
    setTimeout(() => detailPrefetchInFlight.delete(key), 15000);
  }

  // Hover / touch / focus prefetch so clicking any card or "More Info" opens instantaneously
  let lastPrefetchId = -1;
  const onPrefetchEvent = ev => {
    const el = ev.target?.closest?.("[data-open-detail]");
    if (!el) return;
    const pid = Number(el.dataset.openDetail);
    if (!Number.isFinite(pid) || pid === lastPrefetchId) return;
    lastPrefetchId = pid;
    prefetchDetail(pid);
  };
  document.addEventListener("pointerenter", onPrefetchEvent, { capture: true, passive: true });
  document.addEventListener("pointerdown", onPrefetchEvent, { capture: true, passive: true });
  document.addEventListener("focusin", onPrefetchEvent, { passive: true });

  function findCollection(x) {
    if (!x || x.isSport) return { name: "", items: [] };
    const clean = String(x.t || "").trim();
    const parts = clean.split(/\s*[:\-–—]\s*/);
    let base = parts[0].trim();
    if (base.length < 4 || /^(the|a|an)$/i.test(base)) {
      base = clean.replace(/\s+(?:part\s*)?(?:\d+|ii|iii|iv|v|vi|2nd|3rd|4th|season\s*\d+|chapter\s*\d+)$/i, "").trim();
    }
    if (base.length < 4) return { name: "", items: [] };
    const baseLow = base.toLowerCase();
    const items = CATALOG.filter(y => {
      if (y.id === x.id || y.section !== x.section) return false;
      const yt = String(y.t || "").toLowerCase();
      return yt === baseLow || yt.startsWith(baseLow + ":") || yt.startsWith(baseLow + " -") || yt.startsWith(baseLow + " –") || yt.startsWith(baseLow + " ");
    }).slice(0, 12);
    return items.length ? { name: base, items } : { name: "", items: [] };
  }

  function renderCastSection(cast) {
    const host = $("#detailCastHost");
    if (!host || !Array.isArray(cast) || !cast.length) return;
    host.hidden = false;
    host.innerHTML = `<h3>Cast</h3><div class="detail-cast-scroll">`
      + cast.map(c => {
          const initials = String(c.name || "?").split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase();
          return `<div class="detail-cast-card">`
            + `<div class="detail-cast-avatar" data-init="${esc(initials)}">${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.name)}" loading="lazy" decoding="async">` : esc(initials)}</div>`
            + `<b>${esc(c.name)}</b>`
            + (c.role ? `<span>${esc(c.role)}</span>` : "")
            + `</div>`;
        }).join("")
      + `</div>`;
    host.querySelectorAll(".detail-cast-avatar img").forEach(img => {
      img.addEventListener("error", () => {
        const av = img.parentElement;
        if (av) av.textContent = av.dataset.init || "?";
      }, { once: true });
    });
  }

  function renderTrailersSection(trailers) {
    const host = $("#detailTrailersHost");
    if (!host || !Array.isArray(trailers) || !trailers.length) return;
    host.hidden = false;
    host.innerHTML = `<h3>Trailers</h3><div class="detail-trailers-grid">`
      + trailers.map(t => t.ytId
          ? `<button type="button" class="detail-trailer-card" data-play-trailer="${esc(t.ytId)}" data-trailer-title="${esc(t.title)}">`
            + `<img src="${esc(t.thumb || `https://i.ytimg.com/vi/${t.ytId}/hqdefault.jpg`)}" alt="${esc(t.title)}" loading="lazy" decoding="async">`
            + `<div class="detail-trailer-shade"></div>`
            + `<span class="detail-trailer-play" aria-hidden="true">${PLAY}</span>`
            + `<div class="detail-trailer-meta"><b>${esc(t.title)}</b><span>Trailer</span></div>`
            + `</button>`
          : `<a class="detail-trailer-card" href="${esc(t.href)}" target="_blank" rel="noopener noreferrer">`
            + `<img src="${esc(t.thumb)}" alt="${esc(t.title)}" loading="lazy" decoding="async">`
            + `<div class="detail-trailer-shade"></div>`
            + `<span class="detail-trailer-play" aria-hidden="true">${PLAY}</span>`
            + `<div class="detail-trailer-meta"><b>${esc(t.title)}</b><span>Watch on YouTube ↗</span></div>`
            + `</a>`).join("")
      + `</div>`;
    host.querySelectorAll("[data-play-trailer]").forEach(btn => {
      btn.addEventListener("click", () => openTrailerModal(btn.dataset.playTrailer, btn.dataset.trailerTitle));
    });
  }

  function openTrailerModal(ytId, title) {
    if (!ytId) return;
    document.querySelector(".dw-trailer-modal")?.remove();
    const wrap = document.createElement("div");
    wrap.className = "dw-trailer-modal";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-label", title || "Trailer");
    wrap.innerHTML = `<button type="button" class="dw-trailer-close" aria-label="Close trailer">${XICON}</button>`
      + `<div class="dw-trailer-box"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe></div>`;
    const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
    const onKey = ev => { if (ev.key === "Escape") close(); };
    wrap.querySelector(".dw-trailer-close")?.addEventListener("click", close);
    wrap.addEventListener("click", ev => { if (ev.target === wrap) close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(wrap);
    if (tvMode) requestAnimationFrame(() => wrap.querySelector(".dw-trailer-close")?.focus({ preventScroll: true }));
  }

  function cleanMetaTitle(t) {
    return String(t || "")
      .replace(/\s*\(\d{4}\)\s*/g, " ")
      .replace(/\s+(?:Movie|Season\s*\d+|S\d+|Part\s*\d+|\d+(?:st|nd|rd|th)\s+Season|Reboot)$/i, "")
      .replace(/\s*[:\-–—]\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  async function fetchWikidataMeta(title, year, kind) {
    const out = { director: "", cast: [], trailers: [] };
    const clean = cleanMetaTitle(title);
    const queries = [...new Set([String(title || "").trim(), clean].filter(Boolean))];
    let hitId = "";
    const badDesc = kind === "movie"
      ? /\b(?:composer|actor|actress|director|producer|screenwriter|soundtrack|album|score|novel|book|song|single|video game|franchise|critic|cinematographer|editor)\b/i
      : /\b(?:soundtrack|album|score|novel|book|song|single|video game|composer|actor|actress|director|producer|critic)\b/i;
    const goodDesc = kind === "movie"
      ? /\b(?:film|movie|animated film|documentary)\b/i
      : /\b(?:television|tv|web series|animated|anime|miniseries|sitcom|drama|series|cartoon|show)\b/i;

    for (const q of queries) {
      try {
        const sr = await fetch(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(q)}&language=en&format=json&origin=*&limit=8`);
        if (!sr.ok) continue;
        const sj = await sr.json();
        const hits = Array.isArray(sj?.search) ? sj.search : [];
        if (!hits.length) continue;
        const scored = hits.map(h => {
          const desc = String(h.description || "");
          const lbl = String(h.label || "").toLowerCase();
          let score = 0;
          if (lbl === q.toLowerCase() || lbl === clean.toLowerCase()) score += 5;
          if (goodDesc.test(desc)) score += 6;
          if (badDesc.test(desc)) score -= 8;
          if (year && new RegExp(`\\b${year}\\b`).test(desc)) score += 4;
          return { id: h.id, score };
        }).sort((a, b) => b.score - a.score);
        if (scored[0] && scored[0].score > 0) {
          hitId = scored[0].id;
          break;
        }
      } catch {}
    }
    if (!hitId) return out;
    try {
      const er = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(hitId)}&props=claims&format=json&origin=*`);
      if (!er.ok) return out;
      const ej = await er.json();
      const cl = ej?.entities?.[hitId]?.claims || {};
      const dirIds = (cl.P57 || []).map(c => c?.mainsnak?.datavalue?.value?.id).filter(Boolean).slice(0, 2);
      const rawCast = [...(cl.P161 || []), ...(cl.P725 || [])];
      const seenA = new Set();
      const castClaims = [];
      for (const c of rawCast) {
        const aid = c?.mainsnak?.datavalue?.value?.id;
        if (!aid || seenA.has(aid)) continue;
        seenA.add(aid);
        castClaims.push({ aid, rid: c?.qualifiers?.P453?.[0]?.datavalue?.value?.id || "" });
        if (castClaims.length >= 14) break;
      }
      const ytIds = [...new Set((cl.P1651 || []).map(c => String(c?.mainsnak?.datavalue?.value || "").trim()).filter(v => /^[\w-]{6,20}$/.test(v)))].slice(0, 3);
      for (let i = 0; i < ytIds.length; i++) {
        out.trailers.push({
          ytId: ytIds[i],
          title: i === 0 ? `${title} — Official Trailer` : `${title} — Trailer ${i + 1}`,
          thumb: `https://i.ytimg.com/vi/${ytIds[i]}/hqdefault.jpg`
        });
      }
      const allIds = [...new Set([...dirIds, ...castClaims.map(c => c.aid), ...castClaims.map(c => c.rid).filter(Boolean)])].slice(0, 50);
      if (allIds.length) {
        const br = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${allIds.join("|")}&props=labels|claims&languages=en&format=json&origin=*`);
        if (br.ok) {
          const bj = await br.json();
          const ents = bj?.entities || {};
          const dirs = dirIds.map(did => ents[did]?.labels?.en?.value).filter(Boolean);
          if (dirs.length) out.director = dirs.join(", ");
          for (const cc of castClaims) {
            const name = ents[cc.aid]?.labels?.en?.value || "";
            if (!name) continue;
            const role = cc.rid ? (ents[cc.rid]?.labels?.en?.value || "") : "";
            const p18 = ents[cc.aid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value || "";
            const img = p18 ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p18)}?width=240` : "";
            out.cast.push({ name, role, img });
          }
        }
      }
    } catch {}
    return out;
  }

  async function fetchWikipediaCastFallback(title, year) {
    const out = { director: "", cast: [] };
    const wikiBase = "https://en.wikipedia.org/w/api.php";
    try {
      const q = `${cleanMetaTitle(title)}${year ? ` ${year}` : ""} film`;
      const sr = await fetch(`${wikiBase}?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&format=json&origin=*`);
      if (!sr.ok) return out;
      const sj = await sr.json();
      const hitTitle = sj?.query?.search?.[0]?.title;
      if (!hitTitle) return out;
      const secRes = await fetch(`${wikiBase}?action=parse&page=${encodeURIComponent(hitTitle)}&prop=sections&format=json&origin=*`);
      if (!secRes.ok) return out;
      const secJson = await secRes.json();
      const cs = (secJson?.parse?.sections || []).find(s => /^(?:main\s+|voice\s+)?cast(?:\s+and\s+characters)?$|^starring$/i.test(String(s.line || "").trim()));
      if (!cs?.index) return out;
      const wtRes = await fetch(`${wikiBase}?action=parse&page=${encodeURIComponent(hitTitle)}&section=${encodeURIComponent(cs.index)}&prop=wikitext&format=json&origin=*`);
      if (!wtRes.ok) return out;
      const wt = String((await wtRes.json())?.parse?.wikitext?.["*"] || "");
      const cleanWikiText = s => String(s || "")
        .replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1")
        .replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^/]*\/>/gi, "")
        .replace(/'{2,}/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const parsed = [];
      for (const line of wt.split("\n")) {
        const m = line.match(/^\*+\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\](?:\s+(?:as|[–—-])\s+(.+))?/i);
        if (!m) continue;
        const page = m[1].trim();
        const actor = (m[2] || m[1]).replace(/\s*\([^)]*\)\s*$/, "").trim();
        if (!actor || actor.length > 48 || /^(?:see also|list of|notes|references)$/i.test(actor)) continue;
        const rawRole = m[3] ? cleanWikiText(m[3]).split(/[,.;:(]/)[0].replace(/^(?:young|old|older|adult|teen)\s+/i, "").trim() : "";
        if (!parsed.some(p => p.actor === actor)) parsed.push({ page, actor, role: rawRole.slice(0, 42) });
        if (parsed.length >= 14) break;
      }
      if (parsed.length) {
        const imgMap = new Map();
        try {
          const titlesParam = encodeURIComponent(parsed.map(p => p.page).join("|"));
          const imgRes = await fetch(`${wikiBase}?action=query&titles=${titlesParam}&prop=pageimages&pithumbsize=240&redirects=1&format=json&origin=*`);
          if (imgRes.ok) {
            const ij = await imgRes.json();
            const normMap = new Map();
            for (const n of (ij?.query?.normalized || [])) normMap.set(n.from, n.to);
            for (const rd of (ij?.query?.redirects || [])) normMap.set(rd.from, rd.to);
            for (const pg of Object.values(ij?.query?.pages || {})) {
              if (pg?.title && pg?.thumbnail?.source) imgMap.set(pg.title, pg.thumbnail.source);
            }
            for (const p of parsed) {
              let k = p.page;
              for (let i = 0; i < 3 && normMap.has(k); i++) k = normMap.get(k);
              p.img = imgMap.get(k) || imgMap.get(p.actor) || "";
            }
          }
        } catch {}
        out.cast = parsed.map(p => ({ name: p.actor, role: p.role, img: p.img || "" }));
      }
    } catch {}
    return out;
  }

  async function enrichDetailAsync(x, id, isPrefetch = false) {
    const key = itemKey(x);
    const existing = getCachedDetailMeta(x);
    if (existing) {
      if (!isPrefetch && currentDetail === id) applyEnrichedMeta(existing);
      return;
    }
    const meta = { director: "", cast: [], trailers: [] };
    try {
      if (x.aid || x.isManga || x.al) {
        const mediaType = x.isManga ? "MANGA" : "ANIME";
        const fetchAni = async (useId) => {
          const query = useId
            ? `query ($id: Int) { Media(id: $id, type: ${mediaType}) { trailer { id site thumbnail } characters(perPage: 16, sort: [ROLE, FAVOURITES_DESC]) { edges { role node { name { full } image { medium } } voiceActors(language: JAPANESE) { name { full } image { medium } } } } } }`
            : `query ($search: String) { Media(search: $search, type: ${mediaType}) { trailer { id site thumbnail } characters(perPage: 16, sort: [ROLE, FAVOURITES_DESC]) { edges { role node { name { full } image { medium } } voiceActors(language: JAPANESE) { name { full } image { medium } } } } } }`;
          const res = await fetch("https://graphql.anilist.co", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ query, variables: useId ? { id: Number(x.al) } : { search: cleanMetaTitle(x.t) || x.t } })
          });
          if (!res.ok) return null;
          const json = await res.json();
          return json?.data?.Media || null;
        };
        const fetchKitsuTrailer = async () => {
          if (x.isManga) return "";
          try {
            const kr = await fetch(`https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(cleanMetaTitle(x.t) || x.t)}&page[limit]=3`);
            if (!kr.ok) return "";
            const kj = await kr.json();
            return (kj?.data || []).find(d => d?.attributes?.youtubeVideoId)?.attributes?.youtubeVideoId || "";
          } catch { return ""; }
        };
        const [aniFirst, kitsuYt] = await Promise.all([
          x.al ? fetchAni(true) : fetchAni(false),
          fetchKitsuTrailer()
        ]);
        let m = aniFirst;
        if (!m && x.al) m = await fetchAni(false);
        if (m?.trailer?.site === "youtube" && m.trailer.id) {
          meta.trailers.push({ ytId: m.trailer.id, title: `${x.t} — Official Trailer`, thumb: m.trailer.thumbnail || `https://i.ytimg.com/vi/${m.trailer.id}/hqdefault.jpg` });
        } else if (kitsuYt) {
          meta.trailers.push({ ytId: kitsuYt, title: `${x.t} — Official Trailer`, thumb: `https://i.ytimg.com/vi/${kitsuYt}/hqdefault.jpg` });
        }
        for (const edge of (m?.characters?.edges || [])) {
          const va = edge?.voiceActors?.[0];
          const name = va?.name?.full || edge?.node?.name?.full || "";
          if (!name) continue;
          meta.cast.push({
            name,
            role: va ? (edge?.node?.name?.full || "") : (edge?.role || ""),
            img: va?.image?.medium || edge?.node?.image?.medium || ""
          });
        }
        if (!meta.cast.length && !x.isManga) {
          const wd = await fetchWikidataMeta(x.t, x.y, x.type === "Movie" ? "movie" : "tv");
          if (wd.director) meta.director = wd.director;
          if (wd.cast.length) meta.cast = wd.cast;
          if (!meta.trailers.length && wd.trailers.length) meta.trailers = wd.trailers;
        }
      } else if (x.tmdbType === "tv") {
        const [tvRes, wd] = await Promise.all([
          (async () => {
            for (const q of [...new Set([x.t, cleanMetaTitle(x.t)].filter(Boolean))]) {
              try {
                const r = await fetch(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}&embed=cast`);
                if (!r.ok) continue;
                const show = await r.json();
                const list = (show?._embedded?.cast || []).slice(0, 14)
                  .filter(c => c?.person?.name)
                  .map(c => ({
                    name: c.person.name,
                    role: c?.character?.name || "",
                    img: c.person.image?.medium || c.person.image?.original || ""
                  }));
                if (list.length) return list;
              } catch {}
            }
            return [];
          })(),
          fetchWikidataMeta(x.t, x.y, "tv")
        ]);
        if (wd.director) meta.director = wd.director;
        if (wd.trailers.length) meta.trailers.push(...wd.trailers);
        meta.cast = tvRes.length >= 3 ? tvRes : (wd.cast.length ? wd.cast : tvRes);
        if (!meta.cast.length) {
          const wp = await fetchWikipediaCastFallback(x.t, x.y);
          if (wp.cast.length) meta.cast = wp.cast;
        }
      } else if (x.type === "Movie") {
        // Wikidata first: fast CORS-friendly cast (P161+P725), director (P57), portraits (P18), & official YouTube trailers (P1651)
        const wd = await fetchWikidataMeta(x.t, x.y, "movie");
        if (wd.director) meta.director = wd.director;
        if (wd.cast.length) meta.cast = wd.cast;
        if (wd.trailers.length) meta.trailers.push(...wd.trailers);
        if (meta.cast.length < 3) {
          const wp = await fetchWikipediaCastFallback(x.t, x.y);
          if (!meta.director && wp.director) meta.director = wp.director;
          if (wp.cast.length > meta.cast.length) meta.cast = wp.cast;
        }
      }
      // Fallback YouTube search trailer cards when no direct YouTube video ID exists across AniList/Kitsu/Wikidata
      if (!meta.trailers.length && !x.isSport && !x.isComic && (x.art || x.poster)) {
        const q = `${x.t}${x.y ? ` ${x.y}` : ""} official trailer`;
        meta.trailers.push({
          ytId: "",
          href: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
          title: `${x.t} — Official Trailer`,
          thumb: x.art || x.poster
        });
        meta.trailers.push({
          ytId: "",
          href: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${x.t} ${x.y || ""} teaser trailer`)}`,
          title: `${x.t} — Teaser`,
          thumb: x.art || x.poster
        });
      }
    } catch {}
    const hasRealTrailer = meta.trailers.some(t => Boolean(t.ytId));
    if (meta.cast.length || meta.director || hasRealTrailer) {
      detailMetaCache.set(key, meta);
      try { sessionStorage.setItem(`dw_meta_v2_${key}`, JSON.stringify(meta)); } catch {}
    }
    if (currentDetail === id && $("#overlay")?.classList.contains("open")) {
      applyEnrichedMeta(meta);
    }
  }

  function applyEnrichedMeta(meta) {
    if (!meta) return;
    if (meta.director) {
      ["#detailDirector", "#detailDirectorMob"].forEach(sel => {
        const dirEl = $(sel);
        if (dirEl) {
          dirEl.innerHTML = `Director: <b>${esc(meta.director)}</b>`;
          dirEl.hidden = false;
        }
      });
    }
    if (meta.cast?.length) renderCastSection(meta.cast);
    if (meta.trailers?.length) renderTrailersSection(meta.trailers);
  }

  function fmtCommentDate(iso) {
    try { return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
    catch { return ""; }
  }

  async function loadDetailComments(x, id) {
    const host = $("#detailCommentsHost");
    if (!host) return;
    const key = itemKey(x);
    const client = window.DonutAccount?.getClient?.();
    const uid = getSignedInUserId();
    const renderShell = (comments, votesMap, myVotes) => {
      const roots = comments.filter(c => !c.parent_id);
      const repliesByParent = new Map();
      for (const c of comments) {
        if (!c.parent_id) continue;
        if (!repliesByParent.has(c.parent_id)) repliesByParent.set(c.parent_id, []);
        repliesByParent.get(c.parent_id).push(c);
      }
      const renderOne = (c, isReply = false) => {
        const score = votesMap.get(c.id) || { up: 0, down: 0 };
        const mine = myVotes.get(c.id) || 0;
        const init = String(c.author_name || "U").slice(0, 1).toUpperCase();
        const reps = isReply ? [] : (repliesByParent.get(c.id) || []);
        return `<div class="detail-comment-item" data-cid="${esc(c.id)}">`
          + `<div class="detail-comment-avatar">${c.author_avatar ? `<img src="${esc(c.author_avatar)}" alt="">` : esc(init)}</div>`
          + `<div>`
          + `<div class="detail-comment-meta"><b>${esc(c.author_name)}</b><span>${esc(fmtCommentDate(c.created_at))}</span></div>`
          + `<div class="detail-comment-text">${esc(c.body)}</div>`
          + `<div class="detail-comment-actions">`
          + `<button type="button" class="detail-comment-act${mine === 1 ? " on" : ""}" data-cvote="1" data-cid="${esc(c.id)}">↑ <span>${score.up}</span></button>`
          + `<button type="button" class="detail-comment-act${mine === -1 ? " on" : ""}" data-cvote="-1" data-cid="${esc(c.id)}">↓ <span>${score.down}</span></button>`
          + (!isReply ? `<button type="button" class="detail-comment-act" data-creply="${esc(c.id)}">Reply</button>` : "")
          + (uid && c.user_id === uid ? `<button type="button" class="detail-comment-act del" data-cdel="${esc(c.id)}">Delete</button>` : "")
          + `</div>`
          + `<div class="detail-reply-slot" id="replySlot-${esc(c.id)}"></div>`
          + (reps.length ? `<div class="detail-comment-replies">${reps.map(r => renderOne(r, true)).join("")}</div>` : "")
          + `</div></div>`;
      };

      host.innerHTML = `<div class="detail-comments-head"><h3>Comments</h3><span>(${comments.length})</span></div>`
        + (uid
          ? `<form class="detail-comment-box" id="detailCommentForm"><input type="text" id="detailCommentInput" maxlength="800" placeholder="Leave a comment..." autocomplete="off"><button type="submit" class="detail-comment-post">Post</button></form>`
          : `<div class="detail-comment-box"><button type="button" class="detail-comment-signin" id="detailCommentSignin">Sign in to leave a comment.</button></div>`)
        + `<div class="detail-comment-list">${roots.length ? roots.map(c => renderOne(c)).join("") : `<div class="detail-comment-empty">No comments yet. Be the first to share what you think!</div>`}</div>`;

      host.querySelector("#detailCommentSignin")?.addEventListener("click", () => window.DonutAccount?.open?.("signin"));
      host.querySelector("#detailCommentForm")?.addEventListener("submit", async ev => {
        ev.preventDefault();
        const inp = host.querySelector("#detailCommentInput");
        const body = String(inp?.value || "").trim();
        if (!body || !client || !uid) return;
        inp.disabled = true;
        const u = window.DonutAccount?.getUser?.() || {};
        const author = String(u.name || u.username || "Member").slice(0, 80);
        const avatar = /^https?:\/\//i.test(String(u.avatar || "")) ? String(u.avatar) : "";
        const { error } = await client.from("watch_comments").insert({ item_key: key, user_id: uid, author_name: author, author_avatar: avatar, body });
        if (!error) void loadDetailComments(x, id);
        else { toast("Could not post comment."); inp.disabled = false; }
      });
      host.querySelectorAll("[data-cvote]").forEach(btn => {
        btn.addEventListener("click", async () => {
          if (!uid || !client) { window.DonutAccount?.open?.("signin"); return; }
          const cid = btn.dataset.cid;
          const val = Number(btn.dataset.cvote);
          const cur = myVotes.get(cid) || 0;
          if (cur === val) await client.from("watch_comment_votes").delete().eq("comment_id", cid).eq("user_id", uid);
          else await client.from("watch_comment_votes").upsert({ comment_id: cid, user_id: uid, value: val });
          void loadDetailComments(x, id);
        });
      });
      host.querySelectorAll("[data-cdel]").forEach(btn => {
        btn.addEventListener("click", async () => {
          if (!uid || !client) return;
          await client.from("watch_comments").delete().eq("id", btn.dataset.cdel).eq("user_id", uid);
          void loadDetailComments(x, id);
        });
      });
      host.querySelectorAll("[data-creply]").forEach(btn => {
        btn.addEventListener("click", () => {
          if (!uid || !client) { window.DonutAccount?.open?.("signin"); return; }
          const slot = host.querySelector(`#replySlot-${CSS.escape(btn.dataset.creply)}`);
          if (!slot) return;
          if (slot.innerHTML) { slot.innerHTML = ""; return; }
          slot.innerHTML = `<form class="detail-reply-form"><input type="text" maxlength="800" placeholder="Write a reply..." autocomplete="off"><button type="submit" class="detail-comment-post">Reply</button></form>`;
          const inp = slot.querySelector("input");
          inp?.focus();
          slot.querySelector("form")?.addEventListener("submit", async ev => {
            ev.preventDefault();
            const body = String(inp?.value || "").trim();
            if (!body) return;
            const u = window.DonutAccount?.getUser?.() || {};
            const author = String(u.name || u.username || "Member").slice(0, 80);
            const avatar = /^https?:\/\//i.test(String(u.avatar || "")) ? String(u.avatar) : "";
            const { error } = await client.from("watch_comments").insert({ item_key: key, parent_id: btn.dataset.creply, user_id: uid, author_name: author, author_avatar: avatar, body });
            if (!error) void loadDetailComments(x, id);
          });
        });
      });
    };

    // Instant frame-1 render from cache (or empty shell) before stale-while-revalidate refresh
    const buildVoteMaps = (votesArr) => {
      const votesMap = new Map();
      const myVotes = new Map();
      for (const v of (Array.isArray(votesArr) ? votesArr : [])) {
        const cur = votesMap.get(v.comment_id) || { up: 0, down: 0 };
        if (v.value === 1) cur.up++;
        else if (v.value === -1) cur.down++;
        votesMap.set(v.comment_id, cur);
        if (uid && v.user_id === uid) myVotes.set(v.comment_id, v.value);
      }
      return { votesMap, myVotes };
    };
    const cachedC = getCachedComments(key);
    if (cachedC) {
      const { votesMap, myVotes } = buildVoteMaps(cachedC.votes);
      renderShell(cachedC.list || [], votesMap, myVotes);
    } else {
      renderShell([], new Map(), new Map());
    }

    if (!client) return;
    try {
      const { data: comments } = await client
        .from("watch_comments")
        .select("id, parent_id, user_id, author_name, author_avatar, body, created_at")
        .eq("item_key", key)
        .order("created_at", { ascending: false })
        .limit(100);
      const list = Array.isArray(comments) ? comments : [];
      let rawVotes = [];
      if (list.length) {
        const { data: votes } = await client
          .from("watch_comment_votes")
          .select("comment_id, user_id, value")
          .in("comment_id", list.map(c => c.id));
        if (Array.isArray(votes)) rawVotes = votes;
      }
      const payload = { list, votes: rawVotes };
      detailCommentsCache.set(key, payload);
      try { sessionStorage.setItem(`dw_comments_v1_${key}`, JSON.stringify(payload)); } catch {}
      const { votesMap, myVotes } = buildVoteMaps(rawVotes);
      if (currentDetail === id) renderShell(list, votesMap, myVotes);
    } catch {}
  }

  function navSeenKey() {
    const day = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
    return `dw_seen_nav_${day}`;
  }
  function getSeenNavSet() {
    try {
      const raw = localStorage.getItem(navSeenKey());
      return new Set(raw ? JSON.parse(raw) : []);
    } catch { return new Set(); }
  }
  function markNavBadgeSeen(sec) {
    if (!sec || sec === "Home") return;
    try {
      const seen = getSeenNavSet();
      if (!seen.has(sec)) {
        seen.add(sec);
        localStorage.setItem(navSeenKey(), JSON.stringify([...seen]));
      }
    } catch {}
    updateNavBadges();
  }
  function updateNavBadges() {
    const seen = getSeenNavSet();
    const liveSportsCount = CATALOG.filter(x => x.section === "Sports" && x.isLive).length;
    const freshHighlightsCount = CATALOG.filter(x => x.section === "Sports" && x.isHighlight && !x.isF1Replay && x.tag === "new").length;
    const counts = {
      Anime: Array.isArray(dailyTrending?.anime) && dailyTrending.anime.length
        ? dailyTrending.anime.length
        : Math.min(99, CATALOG.filter(x => x.section === "Anime" && x.tag === "new").length),
      "Comics & Manga": Array.isArray(dailyTrending?.comics) && dailyTrending.comics.length
        ? dailyTrending.comics.length
        : Math.min(99, CATALOG.filter(x => x.section === "Comics & Manga" && x.tag === "new").length),
      Cinema: Array.isArray(dailyTrending?.cinema) && dailyTrending.cinema.length
        ? dailyTrending.cinema.length
        : Math.min(99, CATALOG.filter(x => x.section === "Cinema" && Number(x.y || 0) >= 2026).length),
      Cartoons: Array.isArray(dailyTrending?.cartoons) && dailyTrending.cartoons.length
        ? dailyTrending.cartoons.length
        : Math.min(99, CATALOG.filter(x => x.section === "Cartoons" && x.tag === "new").length),
      Sports: liveSportsCount > 0 ? liveSportsCount : freshHighlightsCount
    };
    document.querySelectorAll("[data-nav-badge]").forEach(el => {
      const sec = el.getAttribute("data-nav-badge") || "";
      const n = counts[sec] || 0;
      const isLive = sec === "Sports" && liveSportsCount > 0;
      el.classList.toggle("is-live", isLive);
      if (isLive) {
        el.textContent = `${Math.min(n, 99)} Live`;
        el.hidden = false;
      } else if (n > 0 && !seen.has(sec) && state.section !== sec) {
        el.textContent = `${Math.min(n, 99)} New`;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    });
  }

  /* =====================================================================
     Universal Live Match Center — All Sports, Live Stats, Lineups & 1s Feed
     Uses official CORS-friendly ESPN Site API + OpenF1 + Reedstreams fallback
     ===================================================================== */
  let liveStatsTimer = 0;
  let liveStatsInFlight = false;
  let liveStatsKey = "";
  let liveStatsTab = "stats";
  let liveStatsPaused = false;
  let liveStatsEventCache = new Map();
  let liveStatsLastData = null;

  function stopLiveMatchCenter() {
    if (liveStatsTimer) {
      clearInterval(liveStatsTimer);
      liveStatsTimer = 0;
    }
    liveStatsInFlight = false;
    liveStatsKey = "";
    liveStatsLastData = null;
  }

  function normTeamName(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/\b(?:fc|sc|ac|cf|afc|club|united|city|the|vs|at)\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function teamMatchScore(target, candidate) {
    const a = normTeamName(target);
    const b = normTeamName(candidate);
    if (!a || !b) return 0;
    if (a === b) return 10;
    if (a.includes(b) || b.includes(a)) return 7;
    const at = new Set(a.split(" ").filter(w => w.length >= 3));
    const bt = b.split(" ").filter(w => w.length >= 3);
    let hits = 0;
    for (const w of bt) if (at.has(w)) hits++;
    return hits * 3;
  }

  function parseMatchTeams(x) {
    if (x.teams?.home?.name || x.teams?.away?.name) {
      return {
        home: x.teams.home?.name || "",
        away: x.teams.away?.name || "",
        homeBadge: x.teams.home?.badge || "",
        awayBadge: x.teams.away?.badge || ""
      };
    }
    const parts = String(x.t || "").split(/\s+(?:vs\.?|at|v\.?|—|-)\s+/i);
    return {
      home: (parts[0] || "").trim(),
      away: (parts[1] || "").trim(),
      homeBadge: "",
      awayBadge: ""
    };
  }

  function resolveEspnPaths(x) {
    const cat = String(x.sportCat || x.sub || "").toLowerCase();
    const lid = String(x.leagueId || "").toLowerCase();
    const lg = String(x.league || "").toLowerCase();
    const soccerMap = {
      "premier-league": "soccer/eng.1",
      "laliga": "soccer/esp.1",
      "serie-a": "soccer/ita.1",
      "bundesliga": "soccer/ger.1",
      "ligue-1": "soccer/fra.1",
      "champions-league": "soccer/uefa.champions",
      "europa-league": "soccer/uefa.europa",
      "conference-league": "soccer/uefa.europa.conf",
      "mls": "soccer/usa.1",
      "fa-cup": "soccer/eng.fa",
      "carabao-cup": "soccer/eng.league_cup",
      "eredivisie": "soccer/ned.1",
      "primeira-liga": "soccer/por.1"
    };
    if (x.isF1 || /\b(f1|formula\s*1)\b/.test(lg + " " + cat)) return ["racing/f1"];
    if (cat.includes("football") && !cat.includes("american") || cat.includes("soccer")) {
      const p = soccerMap[lid];
      return p ? [p, "soccer/all"] : ["soccer/all"];
    }
    if (cat.includes("basketball")) {
      if (lid === "nba" || /\bnba\b/.test(lg)) return ["basketball/nba"];
      if (lid === "nbl" || /\bnbl\b/.test(lg)) return ["basketball/nbl"];
      if (lid === "wnba" || /\bwnba\b/.test(lg)) return ["basketball/wnba"];
      if (/college|ncaa/.test(lid + " " + lg)) return ["basketball/mens-college-basketball", "basketball/womens-college-basketball"];
      return ["basketball/nba", "basketball/nbl", "basketball/mens-college-basketball"];
    }
    if (cat.includes("american") || /\bnfl\b/.test(lid + " " + lg)) {
      return /college|ncaa/.test(lid + " " + lg) ? ["football/college-football"] : ["football/nfl", "football/college-football"];
    }
    if (cat.includes("hockey") || /\bnhl\b/.test(lid + " " + lg)) return ["hockey/nhl"];
    if (cat.includes("baseball") || /\bmlb\b/.test(lid + " " + lg)) return ["baseball/mlb"];
    if (cat.includes("fight") || /ufc|mma/.test(lid + " " + lg)) return ["mma/ufc"];
    if (cat.includes("tennis")) return ["tennis/atp", "tennis/wta"];
    if (cat.includes("cricket")) return ["cricket/8039", "cricket/8048"];
    return [];
  }

  function parseNumericStat(v) {
    const s = String(v ?? "").trim();
    const pct = s.match(/^(\d+(?:\.\d+)?)\s*%?$/);
    if (pct) return Number(pct[1]);
    const frac = s.match(/^(\d+)\s*[-/]\s*(\d+)$/);
    if (frac) return Number(frac[1]);
    return NaN;
  }

  function parseEspnSummary(sum, path, fallback) {
    const comp = sum?.header?.competitions?.[0] || {};
    const comps = Array.isArray(comp.competitors) ? comp.competitors : [];
    const homeC = comps.find(c => c.homeAway === "home") || comps[0] || {};
    const awayC = comps.find(c => c.homeAway === "away") || comps[1] || {};
    const homeTeam = {
      name: homeC?.team?.displayName || fallback.home || "Home",
      abbr: homeC?.team?.abbreviation || "",
      logo: homeC?.team?.logos?.[0]?.href || homeC?.team?.logo || fallback.homeBadge || "",
      score: homeC?.score ?? fallback.homeScore ?? "—"
    };
    const awayTeam = {
      name: awayC?.team?.displayName || fallback.away || "Away",
      abbr: awayC?.team?.abbreviation || "",
      logo: awayC?.team?.logos?.[0]?.href || awayC?.team?.logo || fallback.awayBadge || "",
      score: awayC?.score ?? fallback.awayScore ?? "—"
    };
    const state = comp?.status?.type?.state || "pre";
    const isPre = state === "pre";
    if (isPre) {
      homeTeam.score = "0";
      awayTeam.score = "0";
    }
    const clock = comp?.status?.type?.shortDetail || comp?.status?.displayClock || fallback.clock || "";
    const venue = sum?.gameInfo?.venue?.fullName || fallback.venue || "";

    // Team Stats Comparison (never show ESPN season-wide totals before kickoff — show 0 until match starts)
    const stats = [];
    const preMatchLabels = (p) => {
      if (p.startsWith("soccer/")) return ["Goals", "Shots", "On Target", "Fouls", "Yellow Cards", "Red Cards", "Corners", "Offsides"];
      if (p.startsWith("basketball/")) return ["Points", "Rebounds", "Assists", "FG", "3PT", "Steals", "Blocks", "Turnovers"];
      if (p.startsWith("football/")) return ["Points", "Total Yards", "Passing Yards", "Rushing Yards", "First Downs", "Turnovers"];
      if (p.startsWith("hockey/")) return ["Goals", "Shots", "Hits", "Blocked Shots", "Takeaways", "Penalty Min"];
      if (p.startsWith("baseball/")) return ["Runs", "Hits", "Home Runs", "Strikeouts", "Walks", "Errors"];
      return ["Points", "Attempts", "Fouls"];
    };
    if (isPre) {
      for (const lbl of preMatchLabels(path)) stats.push({ label: lbl, home: "0", away: "0" });
    } else {
      const bt = Array.isArray(sum?.boxscore?.teams) ? sum.boxscore.teams : [];
      if (bt.length >= 2) {
        const hBt = bt.find(t => t?.team?.id === homeC?.team?.id) || bt[0];
        const aBt = bt.find(t => t?.team?.id === awayC?.team?.id) || bt[1];
        const aMap = new Map();
        for (const st of (aBt?.statistics || [])) aMap.set(st.label || st.name, st.displayValue ?? "");
        for (const st of (hBt?.statistics || [])) {
          const lbl = st.label || st.name;
          if (!lbl || !aMap.has(lbl)) continue;
          stats.push({ label: lbl, home: String(st.displayValue ?? "—"), away: String(aMap.get(lbl) ?? "—") });
          if (stats.length >= 14) break;
        }
      }
    }

    // Playing Players / Lineups (BOTH teams)
    const rosters = [];
    const isSoccer = path.startsWith("soccer/");
    if (isSoccer && Array.isArray(sum?.rosters) && sum.rosters.length) {
      for (const r of sum.rosters) {
        const teamName = r?.team?.displayName || "Team";
        const teamLogo = r?.team?.logos?.[0]?.href || r?.team?.logo || "";
        const list = (r?.roster || []).map(p => ({
          name: p?.athlete?.displayName || p?.athlete?.shortName || "",
          pos: p?.position?.abbreviation || "",
          jersey: p?.jersey || "",
          starter: Boolean(p?.starter),
          active: !isPre && (Boolean(p?.starter && !p?.subbedOut) || Boolean(p?.subbedIn && !p?.subbedOut)),
          stats: []
        })).filter(p => p.name);
        rosters.push({ team: teamName, logo: teamLogo, isSoccer: true, labels: [], players: list });
      }
    } else if (Array.isArray(sum?.boxscore?.players) && sum.boxscore.players.length) {
      for (const bp of sum.boxscore.players) {
        const teamName = bp?.team?.displayName || "Team";
        const teamLogo = bp?.team?.logos?.[0]?.href || bp?.team?.logo || "";
        const grp = (bp?.statistics || []).find(g => (g?.athletes || []).length > 0) || bp?.statistics?.[0];
        if (!grp) continue;
        const labels = (grp.labels || grp.names || []).slice(0, 6);
        const list = (grp.athletes || []).map(a => ({
          name: a?.athlete?.displayName || a?.athlete?.shortName || "",
          pos: a?.athlete?.position?.abbreviation || "",
          jersey: a?.athlete?.jersey || "",
          starter: Boolean(a?.starter),
          active: !isPre && Boolean(a?.active),
          stats: isPre ? labels.map(() => "0") : (a?.stats || []).slice(0, labels.length)
        })).filter(p => p.name).slice(0, 18);
        if (list.length) rosters.push({ team: teamName, logo: teamLogo, isSoccer: false, labels, players: list });
      }
    }

    // Live Feed (Play-by-Play / Key Events / Commentary)
    const rawFeed = isPre ? [] : (
      Array.isArray(sum?.plays) && sum.plays.length
        ? sum.plays.slice(-30).reverse()
        : Array.isArray(sum?.keyEvents) && sum.keyEvents.length
          ? sum.keyEvents.slice(-30).reverse()
          : Array.isArray(sum?.commentary) && sum.commentary.length
            ? sum.commentary.slice(-30).reverse()
            : []
    );
    const feed = rawFeed.map(ev => ({
      clock: ev?.clock?.displayValue || (ev?.period?.displayValue || ""),
      text: String(ev?.text || ev?.shortText || ev?.type?.text || "").trim(),
      score: Boolean(ev?.scoringPlay) || /\b(goal|scores?|touchdown|three point|3-point|home run|penalty|red card|yellow card|wicket)\b/i.test(String(ev?.text || ""))
    })).filter(f => f.text);

    return {
      source: "espn",
      state,
      clock: clock || (state === "in" ? "LIVE" : state === "post" ? "FINAL" : "Scheduled"),
      venue,
      home: homeTeam,
      away: awayTeam,
      stats,
      rosters,
      feed,
      odds: fallback.odds || null,
      updatedAt: new Date().toLocaleTimeString([], { hour12: true, hour: "2-digit", minute: "2-digit", second: "2-digit" })
    };
  }

  async function fetchOpenF1LiveData(x) {
    try {
      const [drRes, posRes, intRes] = await Promise.all([
        fetch("https://api.openf1.org/v1/drivers?session_key=latest", { cache: "no-store" }),
        fetch("https://api.openf1.org/v1/position?session_key=latest", { cache: "no-store" }),
        fetch("https://api.openf1.org/v1/intervals?session_key=latest", { cache: "no-store" }).catch(() => null)
      ]);
      if (!drRes.ok) return null;
      const drivers = await drRes.json();
      const positions = posRes.ok ? await posRes.json() : [];
      const intervals = intRes?.ok ? await intRes.json() : [];
      const latestPos = new Map();
      for (const p of (Array.isArray(positions) ? positions : [])) latestPos.set(p.driver_number, p.position);
      const latestInt = new Map();
      for (const it of (Array.isArray(intervals) ? intervals : [])) latestInt.set(it.driver_number, it.gap_to_leader ?? it.interval ?? "");
      const rows = (Array.isArray(drivers) ? drivers : [])
        .map(d => ({
          pos: latestPos.get(d.driver_number) ?? 99,
          name: d.full_name || d.name_acronym || `#${d.driver_number}`,
          team: d.team_name || "",
          num: String(d.driver_number || ""),
          gap: latestInt.get(d.driver_number) ?? ""
        }))
        .sort((a, b) => a.pos - b.pos)
        .slice(0, 22);
      if (!rows.length) return null;
      return {
        source: "openf1",
        state: x.isLive ? "in" : "post",
        clock: x.isLive ? "LIVE TIMING" : (x.statusLabel || "LATEST SESSION"),
        venue: x.venue || "Formula 1",
        home: { name: rows[0]?.name || "Leader", abbr: "P1", logo: "", score: "P1" },
        away: { name: rows[1]?.name || "P2", abbr: "P2", logo: "", score: rows[1]?.gap ? `+${rows[1].gap}s` : "P2" },
        stats: [],
        rosters: [{
          team: "Formula 1 Live Timing",
          logo: "",
          isSoccer: false,
          labels: ["POS", "TEAM", "GAP"],
          players: rows.map(r => ({
            name: r.name,
            pos: r.num,
            starter: r.pos <= 3,
            active: r.pos <= 10,
            stats: [r.pos < 99 ? `P${r.pos}` : "—", r.team.slice(0, 18), r.pos === 1 ? "LEAD" : (r.gap !== "" ? `+${r.gap}` : "—")]
          }))
        }],
        feed: [],
        updatedAt: new Date().toLocaleTimeString([], { hour12: true, hour: "2-digit", minute: "2-digit", second: "2-digit" })
      };
    } catch { return null; }
  }

  async function fetchLiveMatchData(x) {
    const tInfo = parseMatchTeams(x);
    const fallback = {
      home: tInfo.home || x.t,
      away: tInfo.away || "",
      homeBadge: tInfo.homeBadge,
      awayBadge: tInfo.awayBadge,
      homeScore: x.scores?.home ?? "—",
      awayScore: x.scores?.away ?? "—",
      clock: x.scores?.status || x.rawStatus || x.statusLabel || "",
      venue: x.venue || "",
      odds: x.odds || null
    };
    if (x.isF1) {
      const f1 = await fetchOpenF1LiveData(x);
      if (f1) return f1;
    }
    const cacheKey = x.sportId || x.t;
    let target = liveStatsEventCache.get(cacheKey);
    if (!target) {
      const paths = resolveEspnPaths(x);
      for (const path of paths) {
        try {
          const sbRes = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard`, { cache: "no-store" });
          if (!sbRes.ok) continue;
          const sb = await sbRes.json();
          const events = Array.isArray(sb?.events) ? sb.events : [];
          let best = null;
          let bestScore = 0;
          for (const ev of events) {
            const comps = ev?.competitions?.[0]?.competitors || [];
            const names = comps.map(c => c?.team?.displayName || c?.athlete?.displayName || "");
            const s1 = teamMatchScore(tInfo.home, names[0]) + teamMatchScore(tInfo.away, names[1]);
            const s2 = teamMatchScore(tInfo.home, names[1]) + teamMatchScore(tInfo.away, names[0]);
            const sc = Math.max(s1, s2, teamMatchScore(x.t, ev?.name || ""));
            if (sc > bestScore) { bestScore = sc; best = ev; }
          }
          if (best && bestScore >= 6) {
            const evPath = best?.league?.slug && path === "soccer/all" ? `soccer/${best.league.slug}` : path;
            target = { path: evPath, eventId: best.id, pathBase: path };
            liveStatsEventCache.set(cacheKey, target);
            break;
          }
        } catch {}
      }
    }
    if (target) {
      try {
        const sumRes = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${target.path}/summary?event=${encodeURIComponent(target.eventId)}`, { cache: "no-store" });
        if (sumRes.ok) {
          const sum = await sumRes.json();
          return parseEspnSummary(sum, target.path, fallback);
        }
      } catch {}
    }
    return {
      source: "fallback",
      state: x.isLive ? "in" : (x.sportStatus === "finished" ? "post" : "pre"),
      clock: fallback.clock || (x.isLive ? "LIVE NOW" : "Scheduled"),
      venue: fallback.venue,
      home: { name: fallback.home || "Home", abbr: "", logo: fallback.homeBadge, score: fallback.homeScore },
      away: { name: fallback.away || "Away", abbr: "", logo: fallback.awayBadge, score: fallback.awayScore },
      stats: [],
      rosters: [],
      feed: [],
      odds: fallback.odds,
      updatedAt: new Date().toLocaleTimeString([], { hour12: true, hour: "2-digit", minute: "2-digit", second: "2-digit" })
    };
  }

  function renderLiveMatchCenter(data) {
    const host = $("#detailLiveCenterHost");
    if (!host || !data) return;
    host.hidden = false;
    const isLive = data.state === "in";
    const isFinal = data.state === "post";
    const pillClass = liveStatsPaused ? "is-paused" : (isLive ? "" : (isFinal ? "is-final" : "is-paused"));
    const pillText = liveStatsPaused ? "Paused" : (isLive ? "LIVE · 1s" : (isFinal ? "Final" : "Auto · 1s"));
    const teamLogo = (t) => t.logo
      ? `<img src="${esc(t.logo)}" alt="${esc(t.name)}" loading="lazy" decoding="async">`
      : `<div class="lc-team-fallback">${esc((t.abbr || t.name || "T").slice(0, 3).toUpperCase())}</div>`;

    const statsHTML = data.stats.length
      ? data.stats.map(s => {
          const hn = parseNumericStat(s.home);
          const an = parseNumericStat(s.away);
          const bothZero = !Number.isNaN(hn) && !Number.isNaN(an) && hn === 0 && an === 0;
          const valid = !Number.isNaN(hn) && !Number.isNaN(an) && (hn + an > 0);
          const hPct = bothZero ? 0 : (valid ? Math.round((hn / (hn + an)) * 100) : 50);
          const aPct = bothZero ? 0 : (valid ? Math.round((an / (hn + an)) * 100) : 50);
          const hLead = valid && hn > an;
          const aLead = valid && an > hn;
          return `<div class="lc-stat-row">`
            + `<div class="lc-stat-vals"><span class="${hLead ? "lead" : "dim"}">${esc(s.home)}</span><span class="lbl">${esc(s.label)}</span><span class="${aLead ? "lead" : "dim"}">${esc(s.away)}</span></div>`
            + `<div class="lc-stat-bar"><div class="lc-bar-side left${hLead ? " is-lead" : ""}"><i style="width:${hPct}%"></i></div><div class="lc-bar-side${aLead ? " is-lead" : ""}"><i style="width:${aPct}%"></i></div></div>`
            + `</div>`;
        }).join("")
      : `<div class="lc-empty">${data.odds?.details ? `Line: <b>${esc(data.odds.details)}</b>${data.odds.over_under ? ` · O/U ${esc(data.odds.over_under)}` : ""}<br>` : ""}Live team stats will appear automatically once official match feed data is active.</div>`;

    const playersHTML = data.rosters.length
      ? `<div class="lc-teams-grid">` + data.rosters.map(r => {
          if (r.isSoccer) {
            const starters = r.players.filter(p => p.starter);
            const subs = r.players.filter(p => !p.starter);
            const renderList = arr => arr.map(p =>
              `<tr><td><span class="lc-p-name">${p.active ? `<span class="lc-p-live" title="On pitch"></span>` : ""}${p.jersey ? `<span class="lc-p-pos">#${esc(p.jersey)}</span>` : ""}${esc(p.name)}</span></td><td>${esc(p.pos)}</td></tr>`
            ).join("");
            return `<div class="lc-roster-card"><div class="lc-roster-head">${r.logo ? `<img src="${esc(r.logo)}" alt="">` : ""}<b>${esc(r.team)}</b></div>`
              + (starters.length ? `<div class="lc-roster-sub">Starting XI</div><div class="lc-player-scroll"><table class="lc-players-table"><tbody>${renderList(starters)}</tbody></table></div>` : "")
              + (subs.length ? `<div class="lc-roster-sub">Substitutes</div><div class="lc-player-scroll"><table class="lc-players-table"><tbody>${renderList(subs)}</tbody></table></div>` : "")
              + `</div>`;
          }
          return `<div class="lc-roster-card"><div class="lc-roster-head">${r.logo ? `<img src="${esc(r.logo)}" alt="">` : ""}<b>${esc(r.team)}</b></div>`
            + `<div class="lc-player-scroll"><table class="lc-players-table"><thead><tr><th>Player</th>${r.labels.map(l => `<th>${esc(l)}</th>`).join("")}</tr></thead><tbody>`
            + r.players.map(p => `<tr><td><span class="lc-p-name">${p.active ? `<span class="lc-p-live" title="On court/field"></span>` : ""}${esc(p.name)}${p.pos ? ` <span class="lc-p-pos">${esc(p.pos)}</span>` : ""}</span></td>${p.stats.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")
            + `</tbody></table></div></div>`;
        }).join("") + `</div>`
      : `<div class="lc-empty">Playing lineups & player boxscores appear here once live roster data is published for this match.</div>`;

    const feedHTML = data.feed.length
      ? `<div class="lc-feed-list">` + data.feed.map(f =>
          `<div class="lc-feed-item${f.score ? " is-score" : ""}"><span class="lc-feed-clock">${esc(f.clock || "•")}</span><span>${esc(f.text)}</span></div>`
        ).join("") + `</div>`
      : `<div class="lc-empty">No play-by-play events yet. Live updates stream here every second once play begins.</div>`;

    const prevFeedScroll = host.querySelector(".lc-feed-list")?.scrollTop || 0;
    const prevFocusEl = document.activeElement && host.contains(document.activeElement) ? document.activeElement : null;
    const prevFocusSel = prevFocusEl?.id === "lcPauseBtn"
      ? "#lcPauseBtn"
      : (prevFocusEl?.dataset?.lcTab ? `[data-lc-tab="${prevFocusEl.dataset.lcTab}"]` : "");
    host.innerHTML = `<div class="dw-live-center">`
      + `<div class="lc-head">`
      + `<h3>Live Match Center <span class="lc-live-pill ${pillClass}"><span class="lc-pulse"></span>${esc(pillText)}</span></h3>`
      + `<div class="lc-controls"><span class="lc-updated">Updated ${esc(data.updatedAt)}</span><button type="button" class="lc-toggle-btn" id="lcPauseBtn">${liveStatsPaused ? "Resume" : "Pause"}</button></div>`
      + `</div>`
      + `<div class="lc-scoreboard">`
      + `<div class="lc-team">${teamLogo(data.home)}<div class="lc-team-meta"><b>${esc(data.home.name)}</b><span>${esc(data.home.abbr || "Home")}</span></div></div>`
      + `<div class="lc-score-mid"><div class="lc-score-val">${esc(data.home.score)} – ${esc(data.away.score)}</div><div class="lc-score-clock">${esc(data.clock)}</div>${data.venue ? `<div class="lc-score-venue">${esc(data.venue)}</div>` : ""}</div>`
      + `<div class="lc-team is-away">${teamLogo(data.away)}<div class="lc-team-meta"><b>${esc(data.away.name)}</b><span>${esc(data.away.abbr || "Away")}</span></div></div>`
      + `</div>`
      + `<div class="lc-tabs" role="tablist">`
      + `<button type="button" role="tab" class="lc-tab-btn${liveStatsTab === "stats" ? " on" : ""}" data-lc-tab="stats">Match Stats${data.stats.length ? ` (${data.stats.length})` : ""}</button>`
      + `<button type="button" role="tab" class="lc-tab-btn${liveStatsTab === "players" ? " on" : ""}" data-lc-tab="players">Playing Players${data.rosters.length ? ` (${data.rosters.reduce((a, r) => a + r.players.length, 0)})` : ""}</button>`
      + `<button type="button" role="tab" class="lc-tab-btn${liveStatsTab === "feed" ? " on" : ""}" data-lc-tab="feed">Live Feed${data.feed.length ? ` (${data.feed.length})` : ""}</button>`
      + `</div>`
      + `<div class="lc-panel">${liveStatsTab === "stats" ? statsHTML : (liveStatsTab === "players" ? playersHTML : feedHTML)}</div>`
      + `</div>`;

    const feedEl = host.querySelector(".lc-feed-list");
    if (feedEl && prevFeedScroll) feedEl.scrollTop = prevFeedScroll;
    host.querySelectorAll("[data-lc-tab]").forEach(btn => {
      btn.addEventListener("click", () => {
        liveStatsTab = btn.dataset.lcTab || "stats";
        if (liveStatsLastData) renderLiveMatchCenter(liveStatsLastData);
      });
    });
    host.querySelector("#lcPauseBtn")?.addEventListener("click", () => {
      liveStatsPaused = !liveStatsPaused;
      if (liveStatsLastData) renderLiveMatchCenter(liveStatsLastData);
    });
    if (prevFocusSel) {
      host.querySelector(prevFocusSel)?.focus({ preventScroll: true });
    }
  }

  function startLiveMatchCenter(x, id) {
    const key = itemKey(x);
    if (liveStatsKey !== key) {
      stopLiveMatchCenter();
      liveStatsKey = key;
      liveStatsTab = "stats";
      liveStatsPaused = false;
    }
    const tick = async () => {
      if (currentDetail !== id || !$("#overlay")?.classList.contains("open")) {
        stopLiveMatchCenter();
        return;
      }
      if (liveStatsPaused || document.hidden || liveStatsInFlight) return;
      liveStatsInFlight = true;
      try {
        const data = await fetchLiveMatchData(x);
        if (currentDetail === id && $("#overlay")?.classList.contains("open")) {
          liveStatsLastData = data;
          renderLiveMatchCenter(data);
        }
      } finally {
        liveStatsInFlight = false;
      }
    };
    void tick();
    if (!liveStatsTimer) liveStatsTimer = setInterval(tick, 1000);
  }

  init();
  setTimeout(showAdblockNotice, 1200);
})();
