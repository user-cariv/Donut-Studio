/* Donut Games — Client Application Engine */
(() => {
  'use strict';

  const PER_PAGE = 67;
  const K_RECENT = 'dg-recent';
  const K_SAVED = 'dg-saved';
  const K_LIKES = 'dg-likes';
  const K_NOTIF = 'dg-notif';
  const K_LANG = 'dg-lang';
  const K_SUGGEST = 'dg-suggestions';

  const app = document.getElementById('app');
  const side = document.getElementById('cg-side');
  const menuBtn = document.getElementById('cg-menu-btn');
  const backDrop = document.getElementById('cg-back');
  const searchForm = document.getElementById('top-search-form');
  const searchInput = document.getElementById('top-search-input');
  const searchClear = document.getElementById('top-search-clear');
  const searchPanelTop = document.getElementById('hs-panel-top');
  const notifBtn = document.getElementById('notif-btn');
  const notifBadge = document.getElementById('notif-badge');
  const notifPanel = document.getElementById('notif-panel');
  const toastEl = document.getElementById('donut-toast');
  const langBox = document.getElementById('nav-lang');
  const toTopBtn = document.querySelector('.to-top');
  const fakeBanner = document.getElementById('ix-fake');

  let CATALOG = null;
  let GAMES = [];
  let BY_SLUG = new Map();
  let state = {
    view: 'list', // list | cat | plat | game | library | recent | saved | categories | changelog | gta-6
    cat: '',
    plat: '',
    game: '',
    q: '',
    sort: 'played',
    page: 1,
    f: { phone: false, mp: false, own: false, pad: false, newOnly: false },
    showAllNew: false,
    lang: readJSON(K_LANG, 'en'),
    recent: readJSON(K_RECENT, []),
    saved: readJSON(K_SAVED, []),
    likes: readJSON(K_LIKES, {}),
    notif: normNotif(readJSON(K_NOTIF, null))
  };

  const BENTO_TILES = [
    { kind: 't-lg', slug: 'gta', title: 'GTA', count: 15, img: 'games-assets/covers/gta-v.webp', arrow: true },
    { kind: 't-lg', slug: 'call-of-duty', title: 'Call of Duty', count: 9, img: 'games-assets/covers/modern-warfare-2.webp', arrow: true },
    { kind: 't-md', slug: 'fifa', title: 'FIFA and PES', count: 16, img: 'games-assets/covers/fifa-14-art.webp', arrow: true },
    { kind: 't-md', slug: 'call-of-duty-zombies', title: 'COD zombies', count: 8, img: 'games-assets/covers/bo1-zombies.webp', arrow: true },
    {
      kind: 'block',
      tiles: [
        { slug: 'half-life-series', title: 'Half-Life', count: 6, img: 'games-assets/covers/counter-strike.webp' },
        { slug: 'wwe', title: 'WWE', count: 5, img: 'games-assets/covers/wwe-here-comes-the-pain-art.webp' },
        { slug: 'need-for-speed', title: 'Need for Speed', count: 8, img: 'games-assets/covers/nfs-most-wanted-art.webp' },
        { slug: 'dragon-ball', title: 'Dragon Ball Z', count: 6, img: 'games-assets/covers/dragon-ball-bt3.webp' }
      ]
    },
    { kind: 't-sm t-row', slug: 'spider-man-games', title: 'Spider-Man', count: 3, img: 'games-assets/covers/spider-man-2-approved.webp' },
    { kind: 't-sm t-row', slug: 'resident-evil', title: 'Resident Evil', count: 6, img: 'games-assets/covers/resident-evil-4-approved.webp' },
    { kind: 't-sm t-row', slug: 'mario', title: 'Mario', count: 12, img: 'games-assets/covers/super-mario-zombies.webp' },
    { kind: 't-sm t-row', slug: 'tekken', title: 'Tekken', count: 4, img: 'games-assets/covers/tekken-5-dark-resurrection-art.webp' },
    { kind: 't-sm t-row', slug: 'midnight-club', title: 'Midnight Club', count: 3, img: 'games-assets/covers/midnight-club-3-art.webp' }
  ];

  const I18N = {
    en: { code: 'EN', pos: '0%', heroH1: 'Free browser games: PC and console ports', allGames: 'All games', newLabel: 'New', recentLabel: 'Recently played', libraryLabel: 'My library', savedLabel: 'Saved games', onlineLabel: 'Multiplayer', searchPh: 'Search games', mostPlayed: 'Most played', newest: 'Newest', az: 'A–Z', topRated: 'Top rated', playNow: 'Play now' },
    es: { code: 'ES', pos: '14.286%', heroH1: 'Juegos gratis en navegador: PC y consolas', allGames: 'Todos los juegos', newLabel: 'Nuevo', recentLabel: 'Jugados recientemente', libraryLabel: 'Mi biblioteca', savedLabel: 'Guardados', onlineLabel: 'Multijugador', searchPh: 'Buscar juegos', mostPlayed: 'Más jugados', newest: 'Recientes', az: 'A–Z', topRated: 'Mejor valorados', playNow: 'Jugar ahora' },
    de: { code: 'DE', pos: '28.571%', heroH1: 'Kostenlose Browserspiele: PC- und Konsolen-Ports', allGames: 'Alle Spiele', newLabel: 'Neu', recentLabel: 'Zuletzt gespielt', libraryLabel: 'Meine Bibliothek', savedLabel: 'Gespeichert', onlineLabel: 'Mehrspieler', searchPh: 'Spiele suchen', mostPlayed: 'Meistgespielt', newest: 'Neueste', az: 'A–Z', topRated: 'Top bewertet', playNow: 'Jetzt spielen' },
    pt: { code: 'PT', pos: '42.857%', heroH1: 'Jogos grátis no navegador: PC e consoles', allGames: 'Todos os jogos', newLabel: 'Novo', recentLabel: 'Jogados recentemente', libraryLabel: 'Minha biblioteca', savedLabel: 'Salvos', onlineLabel: 'Multijogador', searchPh: 'Buscar jogos', mostPlayed: 'Mais jogados', newest: 'Mais novos', az: 'A–Z', topRated: 'Mais bem avaliados', playNow: 'Jogar agora' },
    ar: { code: 'AR', pos: '57.143%', heroH1: 'ألعاب متصفح مجانية: ألعاب PC وكونسول بدون تحميل', allGames: 'كل الألعاب', newLabel: 'جديد', recentLabel: 'لُعبت مؤخراً', libraryLabel: 'مكتبتي', savedLabel: 'المحفوظات', onlineLabel: 'أونلاين', searchPh: 'ابحث عن لعبة', mostPlayed: 'الأكثر لعباً', newest: 'الأحدث', az: 'أ–ي', topRated: 'الأعلى تقييماً', playNow: 'العب الآن' },
    fr: { code: 'FR', pos: '71.429%', heroH1: 'Jeux navigateur gratuits : ports PC et console', allGames: 'Tous les jeux', newLabel: 'Nouveau', recentLabel: 'Joués récemment', libraryLabel: 'Ma bibliothèque', savedLabel: 'Favoris', onlineLabel: 'Multijoueur', searchPh: 'Rechercher des jeux', mostPlayed: 'Les plus joués', newest: 'Récents', az: 'A–Z', topRated: 'Mieux notés', playNow: 'Jouer' },
    uk: { code: 'UK', pos: '85.714%', heroH1: 'Безкоштовні браузерні ігри: порти ПК і консолей', allGames: 'Усі ігри', newLabel: 'Нове', recentLabel: 'Нещодавні ігри', libraryLabel: 'Моя бібліотека', savedLabel: 'Збережені', onlineLabel: 'Онлайн', searchPh: 'Пошук ігор', mostPlayed: 'Найпопулярніші', newest: 'Найновіші', az: 'А–Я', topRated: 'Топ рейтингу', playNow: 'Грати зараз' }
  };

  function tr(key) {
    return (I18N[state.lang] || I18N.en)[key] || I18N.en[key] || key;
  }

  function readJSON(k, fallback) {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : fallback;
    } catch { return fallback; }
  }

  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
  }

  function normNotif(s) {
    return {
      seen: Array.isArray(s?.seen) ? s.seen : [],
      read: Array.isArray(s?.read) ? s.read : [],
      cleared: Array.isArray(s?.cleared) ? s.cleared : [],
      tab: s?.tab || 'all'
    };
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtPlays(n) {
    if (!n || n < 1) return '';
    if (n >= 1000) {
      const k = n >= 10000 ? Math.round(n / 1000) : Math.round(n / 100) / 10;
      return `${String(k).replace(/\.0$/, '')}K plays`;
    }
    return `${n} plays`;
  }

  function fmtDate(d) {
    if (!d) return '';
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const [y, m, day] = String(d).split('-').map(Number);
    return y && m && day ? `${MONTHS[m - 1]} ${day}, ${y}` : d;
  }

  let toastTimer = 0;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
  }

  /* ---- Sidebar Build ---- */
  function buildSidebar() {
    const ic = d => `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const icons = {
      library: ic('<rect x="3" y="4" width="4.6" height="16" rx="1.2"/><rect x="9.4" y="4" width="4.6" height="16" rx="1.2"/><path d="m16.5 5.6 3.6-1a1.2 1.2 0 0 1 1.5.9l3.2 12.6-4.6 1.2z" transform="translate(-1.6 0)"/>'),
      recent: ic('<path fill-rule="evenodd" stroke="none" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5.2a1 1 0 0 0-2 0v5c0 .3.2.6.4.8l3.2 2.1a1 1 0 1 0 1.1-1.7L13 11.7z"/>'),
      saved: ic('<path d="M7 3h10a1.5 1.5 0 0 1 1.5 1.5v16.2l-6.5-4.6-6.5 4.6V4.5A1.5 1.5 0 0 1 7 3z"/>'),
      fresh: ic('<path d="m12 2.8 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
      mp: ic('<circle cx="9" cy="8" r="3.6" stroke="none"/><path stroke="none" d="M2.5 20.5a6.5 6.5 0 0 1 13 0z"/><circle cx="17.3" cy="9" r="2.8" stroke="none"/><path stroke="none" d="M16.4 14.2a5.6 5.6 0 0 1 5.1 6.3h-4.2a8 8 0 0 0-.9-6.3z"/>'),
      vi: ic('<path stroke="none" d="M2.5 5h3.4l2.6 9 2.6-9h3.4l-4.6 14H7z"/><rect x="17" y="5" width="3.8" height="14" rx="1" stroke="none"/>'),
      feedback: ic('<path fill-rule="evenodd" stroke="none" d="M12 2.5a9.5 9.5 0 1 0 4.6 17.8l3.7.9a.7.7 0 0 0 .8-.9l-1-3.6A9.5 9.5 0 0 0 12 2.5zM8 10.8a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zm4 0a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zm4 0a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5z"/>'),
      suggest: ic('<path fill-rule="evenodd" stroke="none" d="M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zm5 4.8a.9.9 0 0 0-.9.9v2.4H8.7a.9.9 0 0 0 0 1.8h2.4v2.4a.9.9 0 0 0 1.8 0v-2.4h2.4a.9.9 0 0 0 0-1.8h-2.4V8.7a.9.9 0 0 0-.9-.9z"/>')
    };

    const items = [
      { id: '/games/library', action: 'view:library', full: tr('libraryLabel'), short: 'Library', icon: icons.library },
      { id: 'recent', action: 'view:recent', full: tr('recentLabel'), short: 'Recent', icon: icons.recent },
      { id: '/games/saved', action: 'view:saved', full: tr('savedLabel'), short: 'Saved', icon: icons.saved },
      null,
      { id: 'new', action: 'view:new', full: tr('newLabel'), short: 'New', icon: icons.fresh, isNew: true },
      { id: 'mp', action: 'plat:mp', full: tr('onlineLabel'), short: 'Online', icon: icons.mp },
      { id: '/games/gta-6', action: 'view:gta-6', full: 'GTA 6 on PC', short: 'GTA 6', icon: icons.vi },
      null,
      { id: '/feedback', action: 'feedback', full: 'Feedback', short: 'Feedback', icon: icons.feedback },
      { id: '/games#suggest', action: 'suggest', full: 'Suggest a game', short: 'Suggest', icon: icons.suggest }
    ];

    side.innerHTML = `<div class="cg-drawer-hd"><b>Donut Games</b><button type="button" class="cg-close" id="cg-drawer-close" aria-label="Close">×</button></div>` +
      items.map(it => {
        if (!it) return '<hr>';
        return `<a href="?view=${encodeURIComponent(it.action)}" data-cg="${esc(it.id)}" data-side-action="${esc(it.action)}" title="${esc(it.full)}">${it.icon}<span>${esc(it.full)}</span><b aria-hidden="true">${esc(it.short)}</b>${it.isNew ? '<i class="card-new" aria-hidden="true">New</i>' : ''}</a>`;
      }).join('');

    updateSidebarActive();
  }

  function updateSidebarActive() {
    if (!side) return;
    const links = side.querySelectorAll('a[data-side-action]');
    for (const a of links) {
      const act = a.dataset.sideAction;
      const active =
        (act === 'view:library' && state.view === 'library') ||
        (act === 'view:recent' && state.view === 'recent') ||
        (act === 'view:saved' && state.view === 'saved') ||
        (act === 'view:new' && state.f.newOnly) ||
        (act === 'plat:mp' && state.view === 'plat' && state.plat === 'mp') ||
        (act === 'view:gta-6' && state.view === 'gta-6');
      a.classList.toggle('on', active);
    }
  }

  /* ---- Filtering & Sorting ---- */
  function fitsView(g, f = state.f) {
    if (f.phone && !g.phone) return false;
    if (f.mp && !g.mp) return false;
    if (f.own && !g.own) return false;
    if (f.pad && !g.pad) return false;
    if (f.newOnly && !g.isNew && !g.isUpdated) return false;
    return true;
  }

  function matchesQuery(g, q) {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const hay = [g.title, g.slug, g.by, g.desc, g.blurb, ...(g.tags || []), ...(g.kw || [])].join(' ').toLowerCase();
    return terms.every(t => hay.includes(t));
  }

  function scoreSearch(g, q) {
    const s = q.trim().toLowerCase();
    const title = g.title.toLowerCase();
    if (title === s) return 1000;
    if (title.startsWith(s)) return 500;
    if (title.includes(s)) return 200;
    return (g.plays || 0) / 100000;
  }

  function getBasePool() {
    let pool = GAMES;
    if (state.view === 'cat' && state.cat) {
      const hubIndex = (CATALOG?.hubList || []).findIndex(h => h.slug === state.cat);
      if (hubIndex >= 0) {
        pool = GAMES.filter(g => (g.hubs || []).includes(hubIndex));
      } else {
        pool = GAMES.filter(g => [...(g.tags || []), ...(g.kw || [])].some(t => t.toLowerCase().includes(state.cat.replace(/-/g, ' '))));
      }
    } else if (state.view === 'plat' && state.plat) {
      if (state.plat === 'mp') pool = GAMES.filter(g => g.mp);
      else if (state.plat === 'phone') pool = GAMES.filter(g => g.phone);
      else pool = GAMES.filter(g => (g.plats || []).includes(state.plat));
    } else if (state.view === 'saved') {
      const set = new Set(state.saved);
      pool = GAMES.filter(g => set.has(g.slug));
    } else if (state.view === 'recent') {
      const order = new Map(state.recent.map((s, i) => [s, i]));
      pool = GAMES.filter(g => order.has(g.slug)).sort((a, b) => order.get(a.slug) - order.get(b.slug));
    } else if (state.view === 'library') {
      const set = new Set([...state.recent, ...state.saved]);
      pool = GAMES.filter(g => set.has(g.slug));
    }
    return pool;
  }

  function ratingPct(g) {
    if (!g.rating?.n) return 0;
    return (g.rating.up / g.rating.n) * 100;
  }

  function sortGames(list) {
    const arr = list.slice();
    if (state.q.trim()) {
      return arr.sort((a, b) => scoreSearch(b, state.q) - scoreSearch(a, state.q) || (b.plays || 0) - (a.plays || 0));
    }
    if (state.view === 'recent') return arr;
    if (state.sort === 'new') {
      return arr.sort((a, b) => (b.added || '').localeCompare(a.added || '') || (b.plays || 0) - (a.plays || 0));
    }
    if (state.sort === 'az') {
      return arr.sort((a, b) => a.title.localeCompare(b.title));
    }
    if (state.sort === 'rating') {
      return arr.sort((a, b) => (ratingPct(b) - ratingPct(a)) || ((b.rating?.n || 0) - (a.rating?.n || 0)) || (b.plays || 0) - (a.plays || 0));
    }
    return arr.sort((a, b) => (b.plays || 0) - (a.plays || 0));
  }

  function getShownGames() {
    const base = getBasePool();
    const filtered = base.filter(g => fitsView(g) && matchesQuery(g, state.q));
    return sortGames(filtered);
  }

  /* ---- Card Markup ---- */
  function renderCard(g, eager = false) {
    const badge = g.isNew ? '<span class="card-new">New</span>' : g.isUpdated ? '<span class="card-new is-upd">Updated</span>' : '';
    const playsStr = fmtPlays(g.plays);
    const hoverTags = [];
    if (!g.embed) hoverTags.push('Opens in new tab');
    else hoverTags.push('Plays here');
    for (const t of (g.tags || []).slice(0, 2)) hoverTags.push(t);
    const covTags = `<div class="cg-tags" aria-hidden="true">${hoverTags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>`;
    return `<a class="card" href="?game=${encodeURIComponent(g.slug)}" data-slug="${esc(g.slug)}">${badge}
      <div class="cov"><img src="${esc(g.cover)}" alt="${esc(g.title)} in the browser" width="640" height="360" loading="${eager ? 'eager' : 'lazy'}" decoding="async">${covTags}</div>
      <div class="meta"><h3>${esc(g.title)}</h3><p>${esc(g.blurb || g.desc)}</p>
        <div class="tags">${playsStr ? `<span class="tag plays">${esc(playsStr)}</span>` : ''}${(g.tags || []).slice(0, 2).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
      </div></a>`;
  }

  /* ---- Recent & Library Strip ---- */
  function renderRecentStrip() {
    const recentList = state.recent.map(s => BY_SLUG.get(s)).filter(Boolean);
    const savedList = state.saved.map(s => BY_SLUG.get(s)).filter(Boolean);
    if (!recentList.length && !savedList.length) return '';
    const combined = [...new Map([...recentList, ...savedList].map(g => [g.slug, g])).values()].slice(0, 10);
    return `<section class="ix-recent ix-recent-head" aria-label="Recently played">
      <div class="sech"><h2>${esc(tr('recentLabel'))}</h2><a class="browse-all" href="?view=library" data-nav="view:library">${esc(tr('libraryLabel'))} (${combined.length}) →</a></div>
      <div class="grid recent-grid">${combined.map(g => renderCard(g, true)).join('')}</div>
    </section>`;
  }

  /* ---- Bento & Platforms ---- */
  function tilePadIcon() {
    return '<svg class="tile-pad" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.3 5H6.7a4 4 0 0 0-3.9 3.2l-1.3 6.2A3 3 0 0 0 4.4 18c.9 0 1.7-.5 2.1-1.2L8 15h8l1.5 1.8c.4.7 1.2 1.2 2.1 1.2a3 3 0 0 0 2.9-3.6l-1.3-6.2A4 4 0 0 0 17.3 5z"/></svg>';
  }

  function tileGoArrow() {
    return '<span class="tile-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>';
  }

  function renderBentoTile(t, cls) {
    return `<a class="tile ${cls || t.kind}" href="?cat=${encodeURIComponent(t.slug)}" data-nav="cat:${esc(t.slug)}"><img src="${esc(t.img)}" alt="${esc(t.title)}" width="640" height="360" loading="lazy" decoding="async"><span class="tile-t"><b>${esc(t.title)}</b><small>${tilePadIcon()}${t.count} games</small></span>${t.arrow ? tileGoArrow() : ''}</a>`;
  }

  function renderBrowseSection() {
    const bentoHtml = BENTO_TILES.map(item => {
      if (item.kind === 'block') {
        return `<div class="t-block">${item.tiles.map(st => renderBentoTile(st, 't-sm')).join('')}</div>`;
      }
      return renderBentoTile(item);
    }).join('') + `<a class="tile t-sm t-row t-more" href="?view=categories" data-nav="view:categories"><svg class="more-ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/></svg><span class="tile-t"><b>More<br>categories</b></span></a>`;

    const chev = '<svg class="plat-go" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
    const plats = [
      { k: 'pc', t: 'PC', n: GAMES.filter(g => (g.plats || []).includes('pc')).length, ic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' },
      { k: 'ps2', t: 'PS2', n: GAMES.filter(g => (g.plats || []).includes('ps2')).length, ic: '<img src="games-assets/logos/ps-white.webp" alt="" width="72" height="56" loading="lazy" decoding="async">' },
      { k: 'psp', t: 'PSP', n: GAMES.filter(g => (g.plats || []).includes('psp')).length, ic: '<img src="games-assets/logos/psp-white.webp" alt="" width="346" height="56" loading="lazy" decoding="async" class="m-psp">' },
      { k: 'phone', t: 'Phone', n: GAMES.filter(g => g.phone).length, ic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/></svg>' },
      { k: 'mp', t: 'Multiplayer', n: GAMES.filter(g => g.mp).length, ic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14a5 5 0 0 1 5 6"/></svg>' }
    ];

    return `<section class="sec browse" aria-labelledby="browse-h">
      <div class="browse-hd"><div><p class="browse-k">Browse</p><h2 id="browse-h">Browse by category</h2></div><a class="browse-all" href="?view=categories" data-nav="view:categories">View all categories →</a></div>
      <div class="bento">${bentoHtml}</div>
      <p class="hub-sections"><a href="?view=gta-6" data-nav="view:gta-6">GTA 6 on PC</a></p>
      <h2 class="browse-h2" id="platform-h">Browse by platform</h2>
      <div class="plats">${plats.map(p => `<a class="plat" href="?plat=${p.k}" data-nav="plat:${p.k}"><span class="plat-ic">${p.ic}</span><span class="plat-t"><b>${p.t}</b><small>${p.n} games</small></span>${chev}</a>`).join('')}</div>
    </section>`;
  }

  /* ---- Render Main Catalog / Filtered View ---- */
  function renderListView() {
    const shown = getShownGames();
    const isHome = state.view === 'list' && !state.q.trim() && !Object.values(state.f).some(Boolean);
    const totalPages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
    state.page = Math.min(state.page, totalPages);
    const pageSlice = shown.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);

    const newGames = GAMES.filter(g => g.isNew || g.isUpdated);
    const newVisible = state.showAllNew ? newGames : newGames.slice(0, 15);

    let h1 = tr('heroH1');
    let kick = `DONUT GAMES · ${GAMES.length} GAMES · NO DOWNLOAD · NO INSTALL · LINKS CHECKED DAILY`;
    let sectionTitle = tr('allGames');

    if (state.q.trim()) {
      h1 = `Results for “${state.q.trim()}”`;
      sectionTitle = 'Matching games';
    } else if (state.view === 'cat' && state.cat) {
      const hObj = (CATALOG?.hubList || []).find(h => h.slug === state.cat);
      h1 = hObj ? hObj.link : state.cat.replace(/-/g, ' ');
      sectionTitle = h1;
    } else if (state.view === 'plat' && state.plat) {
      const names = { pc: 'PC games in browser', ps2: 'PS2 games in browser', psp: 'PSP games in browser', phone: 'Phone browser games', mp: 'Multiplayer browser games' };
      h1 = names[state.plat] || state.plat.toUpperCase();
      sectionTitle = h1;
    } else if (state.view === 'saved') {
      h1 = tr('savedLabel');
      sectionTitle = 'Bookmarked games';
    } else if (state.view === 'recent') {
      h1 = tr('recentLabel');
      sectionTitle = 'Play history';
    } else if (state.view === 'library') {
      h1 = tr('libraryLabel');
      sectionTitle = 'Recent & saved games';
    } else if (state.f.newOnly) {
      h1 = 'New & recently updated games';
      sectionTitle = 'New games';
    }

    const filterBtns = [
      { k: 'phone', name: 'Works on phone', n: GAMES.filter(g => g.phone).length, ic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>' },
      { k: 'mp', name: 'Multiplayer', n: GAMES.filter(g => g.mp).length, ic: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 19a6.5 6.5 0 0 1 13 0z"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 13.2A5.5 5.5 0 0 1 22 19h-4.6a8 8 0 0 0-2.4-5.5z"/></svg>' },
      { k: 'own', name: 'Donut Player', n: GAMES.filter(g => g.own).length, ic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="14" rx="2.5"/><path d="M10 8.5v5l4.5-2.5z" fill="currentColor"/><path d="M8 21h8"/></svg>' },
      { k: 'pad', name: 'Controller', n: GAMES.filter(g => g.pad).length, ic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12h4M8 10v4M15 13h.01M18 11h.01"/><rect x="2" y="6" width="20" height="12" rx="6"/></svg>' }
    ];

    const anyFilter = Object.values(state.f).some(Boolean);
    const chipsHtml = Object.entries(state.f).filter(([, v]) => v).map(([k]) => {
      const lbl = k === 'newOnly' ? 'New & updated' : (filterBtns.find(b => b.k === k)?.name || k);
      return `<button type="button" class="vchip" data-off="${k}">${esc(lbl)} <svg class="x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" width="13" height="13"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
    }).join('');

    let pagerHtml = '';
    if (totalPages > 1) {
      const pageBtn = (p, label, rel) => `<a href="?page=${p}" data-page="${p}"${p === state.page ? ' aria-current="page"' : ''}${rel ? ` rel="${rel}"` : ''}>${label}</a>`;
      pagerHtml = `<nav class="pager" id="pager" aria-label="Pages of games">${state.page > 1 ? pageBtn(state.page - 1, '← Previous', 'prev') : ''}${Array.from({ length: totalPages }, (_, i) => pageBtn(i + 1, i + 1)).join('')}${state.page < totalPages ? pageBtn(state.page + 1, 'Next →', 'next') : ''}</nav>`;
    }

    const latestSix = (CATALOG?.notifications || []).slice(0, 6);

    app.innerHTML = `<div class="wrap">
      ${isHome ? renderRecentStrip() : `<div class="view-back-bar"><a class="btn sm" href="games.html" data-nav="home">← All Donut Games</a></div>`}
      <header class="head">
        <div class="kick">${esc(kick)} <a class="kick-don" href="index.html#support" title="Support Donut Studio">♥ SUPPORT DONUT STUDIO</a></div>
        <h1>${esc(h1)}</h1>
      </header>

      ${isHome && state.page === 1 ? `
      <section class="sec" id="new-sec" aria-labelledby="new-h">
        <div class="sech">
          <h2 id="new-h"><mark class="badge">${esc(tr('newLabel'))}</mark> <span>${newGames.length}</span></h2>
          <button type="button" class="bell" id="hero-notif-btn" title="Get notified about new games" aria-label="New game notifications">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 22a2.2 2.2 0 0 0 2.15-1.75h-4.3A2.2 2.2 0 0 0 12 22zm7-5.5c-1.15-1.2-1.75-2.8-1.75-5.5 0-3.1-1.95-5.45-4.5-6.1V4a1 1 0 0 0-2 0v.9C8.2 5.55 6.25 7.9 6.25 11c0 2.7-.6 4.3-1.75 5.5a.9.9 0 0 0 .65 1.5h13.7a.9.9 0 0 0 .65-1.5z"/></svg>
          </button>
          ${newGames.length > 15 ? `<button type="button" class="btn sm" id="toggle-all-new" style="margin-left:auto">${state.showAllNew ? 'Show fewer' : `Show all ${newGames.length} →`}</button>` : ''}
        </div>
        <div class="grid" id="new">${newVisible.map((g, i) => renderCard(g, i < 5)).join('')}</div>
      </section>` : ''}

      <section class="sec" id="all-sec" aria-labelledby="all-h">
        <div class="sech">
          <h2 id="all-h">${esc(sectionTitle)} <span id="all-n">${shown.length}</span></h2>
          <div class="fwrap">
            <button class="fpill${anyFilter ? ' on' : ''}" id="fpill" type="button" aria-haspopup="dialog" aria-expanded="false">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>
              <b id="fpill-n">${shown.length}</b> games
              <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            <div class="fpop" id="fpop" role="dialog" aria-label="Filter games" hidden>
              ${filterBtns.map(b => `<button class="fsw" type="button" role="switch" data-f="${b.k}" aria-checked="${!!state.f[b.k]}">${b.ic}<span>${b.name}<em data-n="${b.k}">${b.n}</em></span><i aria-hidden="true"></i></button>`).join('')}
              <p class="flinks">Browse <a href="?plat=phone" data-nav="plat:phone">Phone games</a><a href="?plat=pc" data-nav="plat:pc">PC games</a><a href="?plat=mp" data-nav="plat:mp">Multiplayer games</a></p>
            </div>
          </div>
        </div>
        ${chipsHtml ? `<div class="vline" id="vline">${chipsHtml}</div>` : ''}
        <div class="sorts" role="group" aria-label="Sort">
          <button type="button" data-sort="played" aria-pressed="${state.sort === 'played'}">${esc(tr('mostPlayed'))}</button>
          <button type="button" data-sort="new" aria-pressed="${state.sort === 'new'}">${esc(tr('newest'))}</button>
          <button type="button" data-sort="az" aria-pressed="${state.sort === 'az'}">${esc(tr('az'))}</button>
          <button type="button" data-sort="rating" aria-pressed="${state.sort === 'rating'}">${esc(tr('topRated'))}</button>
        </div>
        <div class="grid" id="all">
          ${pageSlice.length ? pageSlice.map((g, i) => renderCard(g, i < 5)).join('') : `<p class="none">No games match this view yet. <button type="button" class="btn sm" id="reset-empty-view" style="margin-left:8px">Reset filters</button></p>`}
        </div>
        ${pagerHtml}
      </section>

      ${isHome ? `
      ${renderBrowseSection()}
      <section class="sec howto" aria-labelledby="list-faq-h">
        <h2 id="list-faq-h">Questions</h2>
        <dl class="faq">
          <dt>Are these games unblocked?</dt>
          <dd>They run in a browser tab with nothing to download or install, so a Chromebook, a school laptop or a work computer that won't let you install software can still play them. What we can't control is the network: a school or work filter decides which sites load, and we can't promise a site isn't blocked. Games that play on this page need both this site and the game's own site to load. Many games list more than one site in their picker, and the rules of the network you're on still apply.</dd>
        </dl>
      </section>
      <section class="latest-updates" aria-labelledby="latest-updates-h">
        <h2 id="latest-updates-h">Latest updates</h2>
        <ul>
          ${latestSix.map(u => `<li><time datetime="${esc(u.date)}">${esc(fmtDate(u.date))}</time> <a href="?game=${encodeURIComponent(u.slug)}" data-nav="game:${esc(u.slug)}">${esc(u.title)}</a>: ${esc(u.line)}</li>`).join('')}
        </ul>
        <p class="see-all"><a href="?view=changelog" data-nav="view:changelog">See all updates →</a></p>
      </section>
      <section class="suggest" id="suggest">
        <h2>Know a game that should be here?</h2>
        <button type="button" class="btn" id="open-suggest-btn">Suggest a game</button>
      </section>
      <section class="cg-about" id="about-donut-games">
        <h2>About Donut Games</h2>
        <p class="lead">Free browser games with no download: ${GAMES.length} PC and console games, ported and compiled to run right inside your browser tab on Donut Games. Open worlds like GTA 5, GTA Vice City and Morrowind; shooters like Halo: Combat Evolved, Half-Life, Counter-Strike 1.6 online, Quake and Black Ops zombies; racing with Need for Speed: Most Wanted, Burnout 3 and Mario Kart; PES, FIFA 14, WWE SmackDown and Tekken 5; horror like Five Nights at Freddy's; and indie favorites like Hollow Knight, Stardew Valley, Cuphead and Minecraft 1.8. Looking for something specific? See every <a href="?plat=mp" data-nav="plat:mp">multiplayer browser game</a> or every <a href="?plat=phone" data-nav="plat:phone">browser game that works on a phone</a>.</p>
      </section>` : ''}
    </div>`;

    wireListInteractions();
  }

  function wireListInteractions() {
    const fpill = document.getElementById('fpill');
    const fpop = document.getElementById('fpop');
    if (fpill && fpop) {
      fpill.onclick = e => {
        e.stopPropagation();
        const open = fpop.hidden;
        fpop.hidden = !open;
        fpill.setAttribute('aria-expanded', String(open));
      };
      fpop.querySelectorAll('.fsw[data-f]').forEach(btn => {
        btn.onclick = () => {
          const k = btn.dataset.f;
          state.f[k] = !state.f[k];
          state.page = 1;
          render();
        };
      });
    }

    document.querySelectorAll('.vchip[data-off]').forEach(ch => {
      ch.onclick = () => {
        state.f[ch.dataset.off] = false;
        state.page = 1;
        render();
      };
    });

    document.querySelectorAll('.sorts button[data-sort]').forEach(btn => {
      btn.onclick = () => {
        state.sort = btn.dataset.sort;
        state.page = 1;
        render();
      };
    });

    const toggleNew = document.getElementById('toggle-all-new');
    if (toggleNew) {
      toggleNew.onclick = () => {
        state.showAllNew = !state.showAllNew;
        render();
      };
    }

    const heroNotif = document.getElementById('hero-notif-btn');
    if (heroNotif) heroNotif.onclick = () => toggleNotifPanel(true);

    const openSug = document.getElementById('open-suggest-btn');
    if (openSug) openSug.onclick = () => openSuggestModal();

    const resetBtn = document.getElementById('reset-empty-view');
    if (resetBtn) resetBtn.onclick = () => resetToHome();

    document.querySelectorAll('#pager a[data-page]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        state.page = Number(a.dataset.page) || 1;
        render();
        document.getElementById('all-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
  }

  /* ---- Categories Directory View ---- */
  function renderCategoriesView() {
    const hubs = (CATALOG?.hubList || []).filter(h => h.kind !== 'console');
    const seriesMap = new Map((CATALOG?.panel?.series || []).map(s => [s.slug, s]));
    app.innerHTML = `<div class="wrap">
      <div class="view-back-bar"><a class="btn sm" href="games.html" data-nav="home">← All Donut Games</a></div>
      <header class="head"><div class="kick">DONUT GAMES · SERIES & FRANCHISES</div><h1>All game categories & series</h1></header>
      <div class="bento" style="margin-top:16px">
        ${hubs.map(h => {
          const i = CATALOG.hubList.indexOf(h);
          const matching = GAMES.filter(g => (g.hubs || []).includes(i));
          const info = seriesMap.get(h.slug);
          const img = info?.c || matching[0]?.cover || 'games-assets/covers/gta-v.webp';
          return `<a class="tile t-sm t-row" href="?cat=${encodeURIComponent(h.slug)}" data-nav="cat:${esc(h.slug)}"><img src="${esc(img)}" alt="${esc(h.link)}" width="640" height="360" loading="lazy"><span class="tile-t"><b>${esc(h.link)}</b><small>${tilePadIcon()}${matching.length} games</small></span></a>`;
        }).join('')}
      </div>
    </div>`;
  }

  /* ---- Changelog View ---- */
  function renderChangelogView() {
    const list = CATALOG?.notifications || [];
    app.innerHTML = `<div class="wrap">
      <div class="view-back-bar"><a class="btn sm" href="games.html" data-nav="home">← All Donut Games</a></div>
      <header class="head"><div class="kick">DONUT GAMES · DAILY LINK CHECKS</div><h1>Latest game updates</h1></header>
      <section class="latest-updates" style="margin-top:14px">
        <ul>${list.map(u => `<li><time datetime="${esc(u.date)}">${esc(fmtDate(u.date))}</time> <a href="?game=${encodeURIComponent(u.slug)}" data-nav="game:${esc(u.slug)}">${esc(u.title)}</a>: ${esc(u.text)}</li>`).join('')}</ul>
      </section>
    </div>`;
  }

  /* ---- GTA 6 View ---- */
  function renderGta6View() {
    const gtaGames = GAMES.filter(g => g.slug.startsWith('gta'));
    app.innerHTML = `<div class="wrap">
      <div class="view-back-bar"><a class="btn sm" href="games.html" data-nav="home">← All Donut Games</a></div>
      <header class="head">
        <div class="kick">DONUT GAMES · TRACKER</div>
        <h1>GTA 6 on PC & Browser GTA Ports</h1>
        <p class="lead">While GTA VI prepares for release, play every playable browser GTA port right now on Donut Games—from GTA V and GTA IV to Vice City, San Andreas, and GTA III.</p>
      </header>
      <section class="sec"><div class="grid">${gtaGames.map((g, i) => renderCard(g, i < 5)).join('')}</div></section>
    </div>`;
  }

  /* ---- Game Player / Detail View ---- */
  function renderGameView(slug) {
    const g = BY_SLUG.get(slug);
    if (!g) {
      app.innerHTML = `<div class="wrap"><div class="view-back-bar"><a class="btn sm" href="games.html" data-nav="home">← Back to Donut Games</a></div><h1>Game not found</h1></div>`;
      return;
    }

    const sources = (g.sources && g.sources.length)
      ? g.sources
      : [{ name: g.by || 'Play host', url: g.url, embed: g.embed !== false, mp: g.mp }];

    let activeIdx = Math.min(Math.max(0, g.defaultSource || 0), sources.length - 1);
    if (sources[activeIdx]?.down) {
      const liveIdx = sources.findIndex(s => !s.down);
      if (liveIdx >= 0) activeIdx = liveIdx;
    }

    const saved = state.saved.includes(g.slug);
    const userVote = state.likes[g.slug] || 0;
    const baseUp = g.rating?.up || 42;
    const baseTotal = g.rating?.n || 50;
    const dispUp = baseUp + (userVote === 1 ? 1 : 0);
    const dispTotal = baseTotal + (userVote !== 0 ? 1 : 0);
    const pct = Math.round((dispUp / Math.max(1, dispTotal)) * 100);
    const label = pct >= 85 ? 'Very Positive' : pct >= 70 ? 'Mostly Positive' : 'Mixed';

    const hubs = (g.hubs || []).map(i => CATALOG.hubList[i]).filter(Boolean);
    const relatedGames = (g.related || []).map(s => BY_SLUG.get(s)).filter(Boolean);
    const fallbackRelated = relatedGames.length ? relatedGames : GAMES.filter(x => x.slug !== g.slug && (x.tags || []).some(t => (g.tags || []).includes(t))).slice(0, 10);

    app.innerHTML = `<div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <ol>
          <li><a href="index.html">Donut Studio</a></li>
          <li><a href="games.html" data-nav="home">Donut Games</a></li>
          ${hubs[0] ? `<li><a href="?cat=${encodeURIComponent(hubs[0].slug)}" data-nav="cat:${esc(hubs[0].slug)}">${esc(hubs[0].link)}</a></li>` : ''}
          <li aria-current="page">${esc(g.title)}</li>
        </ol>
      </nav>

      <div class="gtop">
        <div>
          <h1>Play ${esc(g.title)} in your browser</h1>
          <p class="by">${g.by ? `By ${esc(g.by)} · ` : ''}${esc((g.tags || []).join(' · '))}<span class="chk"> · Checked daily</span></p>
          <div class="rt ${pct >= 70 ? 'rt-pos' : ''}">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 3 2l-1 5h6a2 2 0 0 1 2 2l-2 7a2 2 0 0 1-2 1.4H7"/></svg>
            <b>${label}</b><span class="rt-sep"> · </span><span class="rt-n">${dispTotal}</span> <span class="rt-v">player votes</span>
            <small class="rt-pct"><span>${pct}% liked</span> · <span>${(pct / 10).toFixed(1)}/10</span></small>
            ${fmtPlays(g.plays) ? `<span class="tag plays" style="margin-left:8px">${esc(fmtPlays(g.plays))}</span>` : ''}
          </div>
        </div>
      </div>

      <div class="player" id="game-player-stage">
        <div class="poster" id="player-poster">
          <img src="${esc(g.cover)}" alt="${esc(g.title)} gameplay preview" width="1280" height="720">
          <div class="player-play-overlay">
            <div>
              <button type="button" class="player-play-cta" id="player-launch-btn">
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                <span>${esc(tr('playNow'))}</span>
              </button>
              <p style="margin:12px 0 0;color:#d6d6dc;font-size:13px">${sources[activeIdx]?.embed === false ? 'Opens in a clean game tab · Select mirror below anytime' : 'Plays right on this page · Fullscreen supported'}</p>
            </div>
          </div>
        </div>
      </div>

      <div class="player-toolbar">
        <div class="player-sources" id="player-sources">
          ${sources.map((s, i) => `<button type="button" class="src-btn${i === activeIdx ? ' on' : ''}${s.down ? ' down' : ''}" data-src-idx="${i}" ${s.down ? 'disabled title="Currently offline"' : ''}>${esc(s.name || 'Mirror ' + (i + 1))}${s.extra ? ` · ${esc(s.extra)}` : ''}</button>`).join('')}
        </div>
        <div class="g-detail-actions">
          <button type="button" class="btn sm" id="like-up-btn" aria-pressed="${userVote === 1}">👍 Like</button>
          <button type="button" class="btn sm" id="like-down-btn" aria-pressed="${userVote === -1}">👎</button>
          <button type="button" class="btn sm" id="save-game-btn" aria-pressed="${saved}">${saved ? '★ Saved' : '☆ Save game'}</button>
          <button type="button" class="btn sm" id="fullscreen-game-btn">⛶ Fullscreen</button>
          <a class="btn sm" id="open-tab-btn" href="${esc(sources[activeIdx]?.url || g.url)}" target="_blank" rel="noopener">Open in new tab ↗</a>
          <button type="button" class="btn sm" id="share-copy-btn">Share link</button>
        </div>
      </div>

      ${g.availabilityNote || g.note ? `<div class="g-note-warn">${esc(g.availabilityNote || g.note)}</div>` : ''}

      <div class="g-about-grid">
        <div class="g-box">
          <h2>About ${esc(g.title)}</h2>
          <p>${esc(g.desc || g.blurb)}</p>
          ${(g.about || []).map(p => `<p>${esc(p)}</p>`).join('')}
          ${g.answer ? `<p><b>How it runs:</b> ${esc(g.answer)}</p>` : ''}
        </div>
        <div class="g-box">
          <h2>Details & controls</h2>
          <ul style="list-style:none;padding:0;margin:0;display:grid;gap:8px">
            <li><b>Category:</b> ${esc((g.tags || ['Browser Game']).join(', '))}</li>
            <li><b>Mobile / Touch:</b> ${g.phone ? 'Supported' : 'Keyboard / PC recommended'}</li>
            <li><b>Multiplayer:</b> ${g.mp ? 'Online multiplayer' : 'Single-player / Local'}</li>
            <li><b>Controller:</b> ${g.pad ? 'Gamepad ready' : 'Keyboard & mouse'}</li>
            ${g.keys ? `<li><b>Controls:</b> ${esc(typeof g.keys === 'string' ? g.keys : Object.entries(g.keys).map(([k, v]) => `${k}: ${v}`).join(' · '))}</li>` : ''}
          </ul>
          ${hubs.length ? `<div style="margin-top:14px"><b>Part of:</b><div class="player-sources" style="margin-top:8px">${hubs.map(h => `<a class="btn sm" href="?cat=${encodeURIComponent(h.slug)}" data-nav="cat:${esc(h.slug)}">${esc(h.link)}</a>`).join('')}</div></div>` : ''}
        </div>
      </div>

      ${fallbackRelated.length ? `<section class="sec" style="margin-top:32px"><div class="sech"><h2>More games like ${esc(g.title)}</h2></div><div class="grid">${fallbackRelated.slice(0, 10).map(rg => renderCard(rg, false)).join('')}</div></section>` : ''}
    </div>`;

    const launchSource = idx => {
      const s = sources[idx];
      if (!s || s.down) return;
      activeIdx = idx;
      recordPlay(g.slug);
      document.getElementById('open-tab-btn').href = s.url;
      document.querySelectorAll('#player-sources .src-btn').forEach(b => b.classList.toggle('on', Number(b.dataset.srcIdx) === idx));
      if (s.embed === false || g.isolated) {
        window.open(s.url, '_blank', 'noopener');
        showToast(`Opened ${g.title} on ${s.name || 'host'} in a new tab`);
        return;
      }
      const stage = document.getElementById('game-player-stage');
      stage.innerHTML = `<iframe src="${esc(s.url)}" title="${esc(g.title)}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen loading="eager"></iframe>`;
    };

    document.getElementById('player-poster')?.addEventListener('click', () => launchSource(activeIdx));
    document.querySelectorAll('#player-sources .src-btn:not(.down)').forEach(btn => {
      btn.onclick = () => launchSource(Number(btn.dataset.srcIdx));
    });

    document.getElementById('save-game-btn').onclick = () => {
      const on = state.saved.includes(g.slug);
      state.saved = on ? state.saved.filter(x => x !== g.slug) : [g.slug, ...state.saved];
      writeJSON(K_SAVED, state.saved);
      showToast(on ? `Removed ${g.title} from Saved` : `Saved ${g.title}`);
      renderGameView(slug);
    };

    const setVote = val => {
      state.likes[g.slug] = state.likes[g.slug] === val ? 0 : val;
      writeJSON(K_LIKES, state.likes);
      renderGameView(slug);
    };
    document.getElementById('like-up-btn').onclick = () => setVote(1);
    document.getElementById('like-down-btn').onclick = () => setVote(-1);

    document.getElementById('fullscreen-game-btn').onclick = () => {
      const stage = document.getElementById('game-player-stage');
      if (stage && !stage.querySelector('iframe')) launchSource(activeIdx);
      stage?.requestFullscreen?.().catch(() => {});
    };

    document.getElementById('share-copy-btn').onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        showToast('Game link copied');
      } catch {
        showToast('Copy link from address bar');
      }
    };
  }

  function recordPlay(slug) {
    state.recent = [slug, ...state.recent.filter(x => x !== slug)].slice(0, 24);
    writeJSON(K_RECENT, state.recent);
  }

  /* ---- Notifications Panel ---- */
  function updateNotifBadge() {
    const items = CATALOG?.notifications || [];
    const cleared = new Set(state.notif.cleared);
    const read = new Set(state.notif.read);
    const unread = items.filter(it => !cleared.has(it.id) && !read.has(it.id)).length;
    notifBadge.hidden = unread === 0;
    notifBadge.textContent = unread > 9 ? '9+' : String(unread);
  }

  function renderNotifPanel() {
    const all = (CATALOG?.notifications || []).filter(it => !state.notif.cleared.includes(it.id));
    const readSet = new Set(state.notif.read);
    const tab = state.notif.tab;
    const filtered = all.filter(it => tab === 'all' ? true : tab === 'new' ? it.kind === 'new' : it.kind !== 'new');
    notifPanel.innerHTML = `<div class="ix-nb-hd">
      <h2>Notifications</h2>
      <div class="ix-nb-acts">
        <button type="button" class="ix-nb-ib" id="nb-mark-all" title="Mark all read" aria-label="Mark all read"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg></button>
        <button type="button" class="ix-nb-ib" id="nb-clear-all" title="Clear notifications" aria-label="Clear notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg></button>
      </div>
    </div>
    <div class="ix-nb-tabs">
      <button type="button" class="ix-nb-tab" data-nbtab="all" aria-pressed="${tab === 'all'}">All <i>${all.length}</i></button>
      <button type="button" class="ix-nb-tab" data-nbtab="new" aria-pressed="${tab === 'new'}">New games <i>${all.filter(x => x.kind === 'new').length}</i></button>
      <button type="button" class="ix-nb-tab" data-nbtab="upd" aria-pressed="${tab === 'upd'}">Updates <i>${all.filter(x => x.kind !== 'new').length}</i></button>
    </div>
    <div class="ix-nb-body" style="overflow:auto;max-height:380px">
      ${filtered.length ? filtered.slice(0, 20).map(it => `<a class="ix-nb-item${readSet.has(it.id) ? '' : ' unread'}" href="?game=${encodeURIComponent(it.slug)}" data-nb-id="${esc(it.id)}" data-nav="game:${esc(it.slug)}" style="display:flex;gap:10px;padding:10px 14px;text-decoration:none;color:inherit;border-bottom:1px solid #222227;align-items:center">
        <img src="${esc(it.cover)}" alt="" width="64" height="36" style="border-radius:6px;object-fit:cover;flex:none">
        <div style="min-width:0;flex:1"><strong style="display:block;font-size:13px;color:#fff">${esc(it.title)}</strong><small style="display:block;font-size:12px;color:#a3a3a8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.line)}</small></div>
        ${!readSet.has(it.id) ? '<span style="width:8px;height:8px;border-radius:50%;background:#ffe14d;flex:none"></span>' : ''}
      </a>`).join('') : '<p style="padding:20px;color:#a3a3a8;text-align:center">No notifications right now.</p>'}
    </div>
    <div style="padding:10px 14px;border-top:1px solid #2a2a2e"><a href="?view=changelog" data-nav="view:changelog" style="color:#ffe14d;font-weight:700;font-size:13px;text-decoration:none">See every update →</a></div>`;

    notifPanel.querySelectorAll('[data-nbtab]').forEach(b => b.onclick = () => { state.notif.tab = b.dataset.nbtab; renderNotifPanel(); });
    document.getElementById('nb-mark-all').onclick = () => {
      state.notif.read = (CATALOG?.notifications || []).map(x => x.id);
      writeJSON(K_NOTIF, state.notif);
      updateNotifBadge();
      renderNotifPanel();
    };
    document.getElementById('nb-clear-all').onclick = () => {
      state.notif.cleared = (CATALOG?.notifications || []).map(x => x.id);
      writeJSON(K_NOTIF, state.notif);
      updateNotifBadge();
      renderNotifPanel();
    };
    notifPanel.querySelectorAll('[data-nb-id]').forEach(a => a.addEventListener('click', () => {
      if (!state.notif.read.includes(a.dataset.nbId)) {
        state.notif.read.push(a.dataset.nbId);
        writeJSON(K_NOTIF, state.notif);
        updateNotifBadge();
      }
      toggleNotifPanel(false);
    }));
  }

  function toggleNotifPanel(force) {
    const open = typeof force === 'boolean' ? force : notifPanel.hidden;
    notifPanel.hidden = !open;
    notifPanel.classList.toggle('open', open);
    notifBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      renderNotifPanel();
      try { notifPanel.showPopover?.(); } catch {}
    } else {
      try { notifPanel.hidePopover?.(); } catch {}
    }
  }

  /* ---- Live Search Dropdown ---- */
  function renderTopSearchPanel(q) {
    const s = q.trim();
    if (!s) { searchPanelTop.hidden = true; return; }
    const hits = sortGames(GAMES.filter(g => matchesQuery(g, s))).slice(0, 8);
    const matchingSeries = (CATALOG?.panel?.series || []).filter(c => c.s.toLowerCase().includes(s.toLowerCase())).slice(0, 4);

    searchPanelTop.innerHTML = `<div class="hs-body" style="padding:12px">
      <button type="button" class="hs-all" id="hs-search-submit" style="width:100%;text-align:left;padding:9px 12px;border-radius:9px;border:0;background:#1c1c1f;color:#ffe14d;font:700 13.5px var(--sans);cursor:pointer;margin-bottom:10px">Search all games for “${esc(s)}”</button>
      ${matchingSeries.length ? `<div class="hs-sec"><h3>Categories</h3><div class="hs-cats">${matchingSeries.map(c => `<a class="hs-cat" href="?cat=${encodeURIComponent(c.slug)}" data-nav="cat:${esc(c.slug)}">${esc(c.t)} <small>${c.n}</small></a>`).join('')}</div></div>` : ''}
      ${hits.length ? `<div class="hs-sec"><h3>Games</h3><div class="hs-games">${hits.map(g => `<a class="hs-g" href="?game=${encodeURIComponent(g.slug)}" data-nav="game:${esc(g.slug)}"><img src="${esc(g.cover)}" alt="" width="120" height="68"><div><b>${esc(g.title)}</b><small>${esc((g.tags || [])[0] || '')}</small></div></a>`).join('')}</div></div>` : '<p style="color:#a3a3a8;font-size:13px;padding:6px">No games found matching that query.</p>'}
      <div class="hs-foot"><span>↑ ↓ Select</span><span>Enter Open</span><span>Esc Close</span></div>
    </div>`;
    searchPanelTop.hidden = false;

    document.getElementById('hs-search-submit').onclick = () => {
      searchPanelTop.hidden = true;
      navigate({ view: 'list', q: s, page: 1 });
    };
  }

  /* ---- Suggest & Install Modals ---- */
  function openSuggestModal() {
    document.querySelector('dialog.sg-dlg')?.remove();
    const d = document.createElement('dialog');
    d.className = 'sg-dlg';
    d.innerHTML = `<button type="button" class="sg-x" aria-label="Close">×</button>
      <form class="form" id="sform" novalidate>
        <h2>Suggest a game</h2>
        <p class="sub">Send it over. If it runs in a browser, we can add it to Donut Games.</p>
        <label><span>Game</span><input name="game" required maxlength="120" placeholder="e.g. Half-Life in the browser"></label>
        <label><span>Link to play it</span><input name="link" type="url" required maxlength="300" placeholder="https://..."></label>
        <label><span>Notes <i>(optional)</i></span><textarea name="note" maxlength="600" placeholder="Why it's great, controls, multiplayer..."></textarea></label>
        <div class="row"><button class="btn pri" type="submit">Send suggestion</button><span class="msg" id="smsg"></span></div>
      </form>`;
    document.body.append(d);
    d.querySelector('.sg-x').onclick = () => d.close();
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    d.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      if (!String(fd.game || '').trim() || !/^https?:\/\//i.test(String(fd.link || '').trim())) {
        d.querySelector('#smsg').textContent = 'Enter a game name and valid https:// URL.';
        return;
      }
      const prev = readJSON(K_SUGGEST, []);
      prev.unshift({ ...fd, at: new Date().toISOString() });
      writeJSON(K_SUGGEST, prev.slice(0, 20));
      showToast('Suggestion saved! Thanks for helping grow Donut Games.');
      d.close();
    };
    d.showModal();
  }

  function openInstallModal() {
    document.querySelector('dialog.dg-dlg')?.remove();
    const d = document.createElement('dialog');
    d.className = 'dg-dlg';
    d.innerHTML = `<button type="button" class="dg-dlg-x" aria-label="Close">×</button>
      <h2>Install Donut Games</h2>
      <p>Play faster with one click from your desktop or home screen, or grab Donut Launcher to keep Steam, Epic, GOG, and browser titles together.</p>
      <div style="display:grid;gap:10px">
        <a class="btn pri" href="launcher.html" style="justify-content:center;text-decoration:none">Get Donut Launcher for Windows & macOS →</a>
        <button type="button" class="btn" id="dg-bookmark-tip" style="justify-content:center">Bookmark or Add to Dock (Ctrl+D)</button>
      </div>`;
    document.body.append(d);
    d.querySelector('.dg-dlg-x').onclick = () => d.close();
    d.querySelector('#dg-bookmark-tip').onclick = () => {
      showToast('Press Ctrl+D (or Cmd+D on Mac) or use browser Share → Add to Home Screen.');
      d.close();
    };
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    d.showModal();
  }

  /* ---- Navigation & Routing ---- */
  function readUrlState() {
    const p = new URLSearchParams(location.search);
    if (p.has('game')) {
      state.view = 'game';
      state.game = p.get('game') || '';
    } else if (p.has('cat')) {
      state.view = 'cat';
      state.cat = p.get('cat') || '';
    } else if (p.has('plat')) {
      state.view = 'plat';
      state.plat = p.get('plat') || '';
    } else if (p.has('view')) {
      state.view = p.get('view') || 'list';
    } else {
      state.view = 'list';
    }
    if (p.get('cg') === 'new') state.f.newOnly = true;
    else if (p.get('cg') === 'mp') { state.view = 'plat'; state.plat = 'mp'; }
    else if (p.get('cg') === 'recent') state.view = 'recent';
    state.q = p.get('q') || '';
    state.sort = p.get('sort') || 'played';
    state.page = Math.max(1, Number(p.get('page')) || 1);
    searchInput.value = state.q;
    searchClear.hidden = !state.q;
  }

  function pushUrlState() {
    const p = new URLSearchParams();
    if (state.view === 'game' && state.game) p.set('game', state.game);
    else if (state.view === 'cat' && state.cat) p.set('cat', state.cat);
    else if (state.view === 'plat' && state.plat) p.set('plat', state.plat);
    else if (state.view !== 'list') p.set('view', state.view);
    if (state.f.newOnly) p.set('cg', 'new');
    if (state.q.trim()) p.set('q', state.q.trim());
    if (state.sort && state.sort !== 'played') p.set('sort', state.sort);
    if (state.page > 1) p.set('page', String(state.page));
    const qs = p.toString();
    const target = location.pathname + (qs ? '?' + qs : '');
    history.pushState({}, '', target);
  }

  function resetToHome() {
    state.view = 'list';
    state.cat = '';
    state.plat = '';
    state.game = '';
    state.q = '';
    state.sort = 'played';
    state.page = 1;
    state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
    searchInput.value = '';
    searchClear.hidden = true;
    searchPanelTop.hidden = true;
    pushUrlState();
    render();
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigate(patch) {
    Object.assign(state, patch);
    if (patch.view && patch.view !== 'list') state.f.newOnly = false;
    pushUrlState();
    render();
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  function render() {
    if (!CATALOG) return;
    buildSidebar();
    updateNotifBadge();
    searchInput.placeholder = tr('searchPh');
    if (state.view === 'game') renderGameView(state.game);
    else if (state.view === 'categories') renderCategoriesView();
    else if (state.view === 'changelog') renderChangelogView();
    else if (state.view === 'gta-6') renderGta6View();
    else renderListView();
  }

  /* ---- Global Event Wiring ---- */
  function wireShell() {
    // Delegated navigation clicks for internal [data-nav], cards, and sidebar
    document.addEventListener('click', e => {
      const card = e.target.closest('a.card[data-slug]');
      if (card) {
        e.preventDefault();
        searchPanelTop.hidden = true;
        navigate({ view: 'game', game: card.dataset.slug, page: 1 });
        return;
      }

      const sideLink = e.target.closest('#cg-side a[data-side-action]');
      if (sideLink) {
        e.preventDefault();
        toggleMobileMenu(false);
        const act = sideLink.dataset.sideAction;
        if (act === 'suggest' || act === 'feedback') { openSuggestModal(); return; }
        if (act === 'view:new') {
          state.view = 'list';
          state.f = { phone: false, mp: false, own: false, pad: false, newOnly: !state.f.newOnly };
          state.page = 1;
          pushUrlState();
          render();
          return;
        }
        const [k, v] = act.split(':');
        if (k === 'view') navigate({ view: v, cat: '', plat: '', q: '', page: 1 });
        else if (k === 'plat') navigate({ view: 'plat', plat: v, cat: '', q: '', page: 1 });
        return;
      }

      const navLink = e.target.closest('[data-nav]');
      if (navLink) {
        e.preventDefault();
        searchPanelTop.hidden = true;
        const spec = navLink.dataset.nav;
        if (spec === 'home') { resetToHome(); return; }
        const [k, v] = spec.split(':');
        if (k === 'cat') navigate({ view: 'cat', cat: v, plat: '', q: '', page: 1 });
        else if (k === 'plat') navigate({ view: 'plat', plat: v, cat: '', q: '', page: 1 });
        else if (k === 'view') navigate({ view: v, cat: '', plat: '', q: '', page: 1 });
        else if (k === 'game') navigate({ view: 'game', game: v });
        else if (k === 'sort') navigate({ view: 'list', sort: v, page: 1 });
        return;
      }

      if (!e.target.closest('.fwrap')) {
        const pop = document.getElementById('fpop');
        if (pop && !pop.hidden) { pop.hidden = true; document.getElementById('fpill')?.setAttribute('aria-expanded', 'false'); }
      }
      if (!e.target.closest('#ix-nb')) {
        if (!notifPanel.hidden) toggleNotifPanel(false);
      }
      if (!e.target.closest('#top-search-form')) {
        searchPanelTop.hidden = true;
      }
      if (langBox.open && !langBox.contains(e.target)) langBox.open = false;
    });

    document.getElementById('brand-home').addEventListener('click', e => {
      e.preventDefault();
      resetToHome();
    });

    searchInput.addEventListener('input', () => {
      searchClear.hidden = !searchInput.value;
      renderTopSearchPanel(searchInput.value);
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      searchClear.hidden = true;
      searchPanelTop.hidden = true;
      if (state.q) navigate({ view: 'list', q: '', page: 1 });
      searchInput.focus();
    });
    searchForm.addEventListener('submit', e => {
      e.preventDefault();
      searchPanelTop.hidden = true;
      navigate({ view: 'list', q: searchInput.value.trim(), page: 1 });
    });

    notifBtn.addEventListener('click', e => {
      e.stopPropagation();
      toggleNotifPanel();
    });

    document.getElementById('nav-install').addEventListener('click', openInstallModal);
    document.getElementById('footer-suggest-link').addEventListener('click', e => {
      e.preventDefault();
      openSuggestModal();
    });

    // Language selector
    const applyLang = code => {
      state.lang = I18N[code] ? code : 'en';
      writeJSON(K_LANG, state.lang);
      const info = I18N[state.lang];
      const sum = langBox.querySelector('summary');
      sum.innerHTML = `<i class="fl" aria-hidden="true" style="background-position-y:${info.pos}"></i><span>${info.code}</span>`;
      langBox.open = false;
      render();
    };
    langBox.querySelectorAll('button[data-lang]').forEach(btn => {
      btn.onclick = () => applyLang(btn.dataset.lang);
    });
    const initInfo = I18N[state.lang] || I18N.en;
    langBox.querySelector('summary').innerHTML = `<i class="fl" aria-hidden="true" style="background-position-y:${initInfo.pos}"></i><span>${initInfo.code}</span>`;

    // Fake warning banner
    try {
      if (localStorage.getItem('dg-fake-off') !== '1') fakeBanner.hidden = false;
    } catch { fakeBanner.hidden = false; }
    document.getElementById('fake-dismiss-btn').onclick = () => {
      fakeBanner.hidden = true;
      try { localStorage.setItem('dg-fake-off', '1'); } catch {}
    };
    document.getElementById('fake-inst-btn').onclick = openInstallModal;

    // Mobile drawer
    const toggleMobileMenu = open => {
      const want = typeof open === 'boolean' ? open : !document.body.classList.contains('cg-menu-open');
      document.body.classList.toggle('cg-menu-open', want);
      document.documentElement.classList.toggle('cg-lock', want);
      backDrop.hidden = !want;
      menuBtn.setAttribute('aria-expanded', String(want));
    };
    menuBtn.onclick = () => toggleMobileMenu();
    backDrop.onclick = () => toggleMobileMenu(false);
    document.addEventListener('click', e => {
      if (e.target.closest('#cg-drawer-close')) toggleMobileMenu(false);
    });
    document.getElementById('mobile-search-btn').onclick = () => {
      searchInput.focus();
      searchInput.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };

    // Back to top
    if (toTopBtn) {
      toTopBtn.hidden = false;
      const syncTop = () => toTopBtn.classList.toggle('on', scrollY > innerHeight * 0.6);
      addEventListener('scroll', syncTop, { passive: true });
      syncTop();
      toTopBtn.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
    }

    addEventListener('popstate', () => {
      readUrlState();
      render();
    });
    addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        searchPanelTop.hidden = true;
        if (!notifPanel.hidden) toggleNotifPanel(false);
      }
    });
  }

  async function init() {
    readUrlState();
    wireShell();
    app.innerHTML = '<div class="wrap"><div style="padding:48px 0;color:#a3a3a8">Loading 411 Donut Games…</div></div>';
    try {
      const res = await fetch('games-catalog.json');
      CATALOG = await res.json();
      GAMES = CATALOG.games || [];
      BY_SLUG = new Map(GAMES.map(g => [g.slug, g]));
      render();
    } catch (err) {
      app.innerHTML = `<div class="wrap"><p class="none">Could not load Donut Games catalog. Please refresh the page.</p></div>`;
    }
  }

  init();
})();
