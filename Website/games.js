/* Donut Games — Apple TV UI Engine */
(() => {
  'use strict';

  const PER_PAGE = 65;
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

  let CATALOG = null;
  let GAMES = [];
  let BY_SLUG = new Map();
  let heroTimer = 0;

  let state = {
    view: 'list',
    cat: '',
    plat: '',
    game: '',
    q: '',
    sort: 'played',
    page: 1,
    heroIdx: 0,
    f: { phone: false, mp: false, own: false, pad: false, newOnly: false },
    lang: readJSON(K_LANG, 'en'),
    recent: readJSON(K_RECENT, []),
    saved: readJSON(K_SAVED, []),
    likes: readJSON(K_LIKES, {}),
    notif: normNotif(readJSON(K_NOTIF, null))
  };

  const HERO_SLUGS = ['gta-v', 'modern-warfare-2', 'cyberpunk-2077', 'minecraft', 'counter-strike'];

  const FEATURED_CATS = [
    { slug: 'gta', title: 'GTA Series', count: 15, img: 'games-assets/covers/gta-v.webp' },
    { slug: 'call-of-duty', title: 'Call of Duty', count: 9, img: 'games-assets/covers/modern-warfare-2.webp' },
    { slug: 'fifa', title: 'FIFA & PES', count: 16, img: 'games-assets/covers/fifa-14-art.webp' },
    { slug: 'call-of-duty-zombies', title: 'COD Zombies', count: 8, img: 'games-assets/covers/bo1-zombies.webp' },
    { slug: 'half-life-series', title: 'Half-Life', count: 6, img: 'games-assets/covers/counter-strike.webp' },
    { slug: 'need-for-speed', title: 'Need for Speed', count: 8, img: 'games-assets/covers/nfs-most-wanted-art.webp' },
    { slug: 'mario', title: 'Mario', count: 12, img: 'games-assets/covers/super-mario-zombies.webp' },
    { slug: 'resident-evil', title: 'Resident Evil', count: 6, img: 'games-assets/covers/resident-evil-4-approved.webp' },
    { slug: 'wwe', title: 'WWE', count: 5, img: 'games-assets/covers/wwe-here-comes-the-pain-art.webp' },
    { slug: 'dragon-ball', title: 'Dragon Ball Z', count: 6, img: 'games-assets/covers/dragon-ball-bt3.webp' },
    { slug: 'spider-man-games', title: 'Spider-Man', count: 3, img: 'games-assets/covers/spider-man-2-approved.webp' },
    { slug: 'tekken', title: 'Tekken', count: 4, img: 'games-assets/covers/tekken-5-dark-resurrection-art.webp' }
  ];

  const I18N = {
    en: { code: 'EN', pos: '0%', allGames: 'All Games', newLabel: 'New & Updated', recentLabel: 'Continue Playing', libraryLabel: 'My Library', savedLabel: 'Saved', onlineLabel: 'Multiplayer', searchPh: 'Search 411 games, series, genres…', mostPlayed: 'Most Played', newest: 'Newest', az: 'A–Z', topRated: 'Top Rated', playNow: 'Play Now' },
    es: { code: 'ES', pos: '14.286%', allGames: 'Todos los juegos', newLabel: 'Novedades', recentLabel: 'Seguir jugando', libraryLabel: 'Biblioteca', savedLabel: 'Guardados', onlineLabel: 'Multijugador', searchPh: 'Buscar juegos, series…', mostPlayed: 'Populares', newest: 'Recientes', az: 'A–Z', topRated: 'Mejor valorados', playNow: 'Jugar ahora' },
    de: { code: 'DE', pos: '28.571%', allGames: 'Alle Spiele', newLabel: 'Neu & Aktualisiert', recentLabel: 'Weiterspielen', libraryLabel: 'Mediathek', savedLabel: 'Gespeichert', onlineLabel: 'Mehrspieler', searchPh: 'Spiele suchen…', mostPlayed: 'Beliebt', newest: 'Neueste', az: 'A–Z', topRated: 'Top bewertet', playNow: 'Jetzt spielen' },
    pt: { code: 'PT', pos: '42.857%', allGames: 'Todos os Jogos', newLabel: 'Novidades', recentLabel: 'Continuar Jogando', libraryLabel: 'Biblioteca', savedLabel: 'Salvos', onlineLabel: 'Multijogador', searchPh: 'Buscar jogos…', mostPlayed: 'Populares', newest: 'Recentes', az: 'A–Z', topRated: 'Mais bem avaliados', playNow: 'Jogar Agora' },
    ar: { code: 'AR', pos: '57.143%', allGames: 'كل الألعاب', newLabel: 'جديد ومحدّث', recentLabel: 'متابعة اللعب', libraryLabel: 'مكتبتي', savedLabel: 'المحفوظات', onlineLabel: 'أونلاين', searchPh: 'ابحث عن لعبة…', mostPlayed: 'الأكثر لعباً', newest: 'الأحدث', az: 'أ–ي', topRated: 'الأعلى تقييماً', playNow: 'العب الآن' },
    fr: { code: 'FR', pos: '71.429%', allGames: 'Tous les jeux', newLabel: 'Nouveautés', recentLabel: 'Reprendre', libraryLabel: 'Bibliothèque', savedLabel: 'Favoris', onlineLabel: 'Multijoueur', searchPh: 'Rechercher des jeux…', mostPlayed: 'Populaires', newest: 'Récents', az: 'A–Z', topRated: 'Mieux notés', playNow: 'Jouer' },
    uk: { code: 'UK', pos: '85.714%', allGames: 'Усі ігри', newLabel: 'Нове та оновлене', recentLabel: 'Продовжити гру', libraryLabel: 'Бібліотека', savedLabel: 'Збережені', onlineLabel: 'Онлайн', searchPh: 'Пошук ігор…', mostPlayed: 'Популярні', newest: 'Найновіші', az: 'А–Я', topRated: 'Топ рейтингу', playNow: 'Грати зараз' }
  };

  const tr = key => (I18N[state.lang] || I18N.en)[key] || I18N.en[key] || key;

  function readJSON(k, fallback) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
  }
  function normNotif(s) {
    return { seen: Array.isArray(s?.seen) ? s.seen : [], read: Array.isArray(s?.read) ? s.read : [], cleared: Array.isArray(s?.cleared) ? s.cleared : [], tab: s?.tab || 'all' };
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtPlays(n) {
    if (!n || n < 1) return '';
    if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M plays`;
    if (n >= 1000) return `${(n >= 10000 ? Math.round(n / 1000) : Math.round(n / 100) / 10).toString().replace(/\.0$/, '')}K plays`;
    return `${n} plays`;
  }
  function fmtDate(d) {
    if (!d) return '';
    const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const [y, m, day] = String(d).split('-').map(Number);
    return y && m && day ? `${M[m - 1]} ${day}, ${y}` : d;
  }

  let toastTimer = 0;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
  }

  /* ---- Sidebar ---- */
  function buildSidebar() {
    const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const icons = {
      home: ic('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/>'),
      library: ic('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6M9 13h6M9 17h4"/>'),
      recent: ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>'),
      saved: ic('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>'),
      fresh: ic('<path d="M12 3l2.6 5.5 6 .9-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.9z"/>'),
      mp: ic('<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 5 6"/>'),
      featured: ic('<rect x="2" y="6" width="20" height="12" rx="4"/><path d="M6 12h4M8 10v4M15 13h.01M18 11h.01"/>'),
      suggest: ic('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>')
    };

    const items = [
      { action: 'home', full: 'Home', short: 'Home', icon: icons.home },
      { action: 'view:library', full: tr('libraryLabel'), short: 'Library', icon: icons.library },
      { action: 'view:recent', full: tr('recentLabel'), short: 'Recent', icon: icons.recent },
      { action: 'view:saved', full: tr('savedLabel'), short: 'Saved', icon: icons.saved },
      null,
      { action: 'view:new', full: tr('newLabel'), short: 'New', icon: icons.fresh },
      { action: 'plat:mp', full: tr('onlineLabel'), short: 'Online', icon: icons.mp },
      { action: 'view:gta-6', full: 'GTA Collection', short: 'GTA', icon: icons.featured },
      null,
      { action: 'suggest', full: 'Suggest a Game', short: 'Suggest', icon: icons.suggest }
    ];

    side.innerHTML = `<div class="cg-drawer-hd"><b>Donut Games</b><button type="button" class="cg-close" id="cg-drawer-close" aria-label="Close">×</button></div>` +
      items.map(it => it ? `<a href="?view=${encodeURIComponent(it.action)}" data-side-action="${esc(it.action)}" title="${esc(it.full)}">${it.icon}<span>${esc(it.full)}</span><b aria-hidden="true">${esc(it.short)}</b></a>` : '<hr>').join('');

    updateSidebarActive();
  }

  function updateSidebarActive() {
    for (const a of side.querySelectorAll('a[data-side-action]')) {
      const act = a.dataset.sideAction;
      const isHome = state.view === 'list' && !state.f.newOnly && !state.q.trim();
      const active =
        (act === 'home' && isHome) ||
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
    const s = q.trim().toLowerCase(), title = g.title.toLowerCase();
    if (title === s) return 1000;
    if (title.startsWith(s)) return 500;
    if (title.includes(s)) return 200;
    return (g.plays || 0) / 100000;
  }
  function getBasePool() {
    if (state.view === 'cat' && state.cat) {
      const idx = (CATALOG?.hubList || []).findIndex(h => h.slug === state.cat);
      if (idx >= 0) return GAMES.filter(g => (g.hubs || []).includes(idx));
      return GAMES.filter(g => [...(g.tags || []), ...(g.kw || [])].some(t => t.toLowerCase().includes(state.cat.replace(/-/g, ' '))));
    }
    if (state.view === 'plat' && state.plat) {
      if (state.plat === 'mp') return GAMES.filter(g => g.mp);
      if (state.plat === 'phone') return GAMES.filter(g => g.phone);
      return GAMES.filter(g => (g.plats || []).includes(state.plat));
    }
    if (state.view === 'saved') {
      const s = new Set(state.saved); return GAMES.filter(g => s.has(g.slug));
    }
    if (state.view === 'recent') {
      const order = new Map(state.recent.map((s, i) => [s, i]));
      return GAMES.filter(g => order.has(g.slug)).sort((a, b) => order.get(a.slug) - order.get(b.slug));
    }
    if (state.view === 'library') {
      const s = new Set([...state.recent, ...state.saved]); return GAMES.filter(g => s.has(g.slug));
    }
    return GAMES;
  }
  function ratingPct(g) { return g.rating?.n ? (g.rating.up / g.rating.n) * 100 : 0; }
  function sortGames(list) {
    const arr = list.slice();
    if (state.q.trim()) return arr.sort((a, b) => scoreSearch(b, state.q) - scoreSearch(a, state.q) || (b.plays || 0) - (a.plays || 0));
    if (state.view === 'recent') return arr;
    if (state.sort === 'new') return arr.sort((a, b) => (b.added || '').localeCompare(a.added || '') || (b.plays || 0) - (a.plays || 0));
    if (state.sort === 'az') return arr.sort((a, b) => a.title.localeCompare(b.title));
    if (state.sort === 'rating') return arr.sort((a, b) => (ratingPct(b) - ratingPct(a)) || ((b.rating?.n || 0) - (a.rating?.n || 0)) || (b.plays || 0) - (a.plays || 0));
    return arr.sort((a, b) => (b.plays || 0) - (a.plays || 0));
  }
  function getShownGames() { return sortGames(getBasePool().filter(g => fitsView(g) && matchesQuery(g, state.q))); }

  /* ---- Cards ---- */
  function renderCard(g, eager = false) {
    const badge = g.isNew ? '<span class="card-badge is-new">New</span>' : g.isUpdated ? '<span class="card-badge is-upd">Updated</span>' : '';
    const playsStr = fmtPlays(g.plays);
    const subParts = [(g.tags || [])[0] || (g.embed ? 'Browser Port' : 'Web Game'), playsStr].filter(Boolean);
    return `<a class="card" href="?game=${encodeURIComponent(g.slug)}" data-slug="${esc(g.slug)}">
      <div class="cov">${badge}<img src="${esc(g.cover)}" alt="${esc(g.title)}" width="640" height="360" loading="${eager ? 'eager' : 'lazy'}" decoding="async">
        <div class="cov-play"><span><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span></div>
      </div>
      <div class="meta">
        <h3>${esc(g.title)}</h3>
        <p class="meta-sub">${esc(subParts.join(' · '))}</p>
      </div></a>`;
  }

  /* ---- Apple TV+ Hero Billboard ---- */
  function stopHeroTimer() { clearInterval(heroTimer); heroTimer = 0; }
  function renderHeroBillboard() {
    const heroes = HERO_SLUGS.map(s => BY_SLUG.get(s)).filter(Boolean);
    if (!heroes.length) return '';
    const idx = ((state.heroIdx % heroes.length) + heroes.length) % heroes.length;
    const h = heroes[idx];
    const saved = state.saved.includes(h.slug);
    const genre = (h.tags || [])[0] || 'Featured';
    const mode = h.mp ? 'Multiplayer' : 'Single Player';

    return `<section class="tv-hero" id="tv-hero" aria-label="Featured spotlight">
      <img class="tv-hero-bg" src="${esc(h.cover)}" alt="">
      <div class="tv-hero-scrim" aria-hidden="true"></div>
      <div class="tv-hero-body">
        <p class="tv-hero-eyebrow"><span class="dot"></span> Donut Games Spotlight · ${esc(genre)} · ${esc(mode)}</p>
        <h1>${esc(h.title)}</h1>
        <p class="tv-hero-desc">${esc(h.blurb || h.desc)}</p>
        <div class="tv-hero-actions">
          <a class="tv-btn-play" href="?game=${encodeURIComponent(h.slug)}" data-nav="game:${esc(h.slug)}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            <span>${esc(tr('playNow'))}</span>
          </a>
          <button type="button" class="tv-btn-glass" id="hero-save-btn" data-hero-save="${esc(h.slug)}">${saved ? '✓ In Saved' : '+ Save'}</button>
          <a class="tv-btn-glass" href="?game=${encodeURIComponent(h.slug)}" data-nav="game:${esc(h.slug)}">Details</a>
        </div>
      </div>
      <div class="tv-hero-dots" aria-label="Spotlight slides">
        ${heroes.map((it, i) => `<button type="button" class="${i === idx ? 'active' : ''}" data-hero-dot="${i}" aria-label="Show ${esc(it.title)}"></button>`).join('')}
      </div>
    </section>`;
  }

  function startHeroCycle() {
    stopHeroTimer();
    if (state.view !== 'list' || state.q.trim() || state.page > 1 || Object.values(state.f).some(Boolean)) return;
    heroTimer = setInterval(() => {
      state.heroIdx = (state.heroIdx + 1) % HERO_SLUGS.length;
      const el = document.getElementById('tv-hero');
      if (el) {
        el.outerHTML = renderHeroBillboard();
        wireHeroButtons();
      }
    }, 7500);
  }

  function wireHeroButtons() {
    document.querySelectorAll('[data-hero-dot]').forEach(b => {
      b.onclick = () => {
        state.heroIdx = Number(b.dataset.heroDot) || 0;
        const el = document.getElementById('tv-hero');
        if (el) { el.outerHTML = renderHeroBillboard(); wireHeroButtons(); }
        startHeroCycle();
      };
    });
    const hs = document.getElementById('hero-save-btn');
    if (hs) {
      hs.onclick = () => {
        const slug = hs.dataset.heroSave;
        const on = state.saved.includes(slug);
        state.saved = on ? state.saved.filter(x => x !== slug) : [slug, ...state.saved];
        writeJSON(K_SAVED, state.saved);
        showToast(on ? 'Removed from Saved' : 'Added to Saved');
        hs.textContent = on ? '+ Save' : '✓ In Saved';
      };
    }
    const heroBox = document.getElementById('tv-hero');
    if (heroBox) {
      heroBox.onmouseenter = stopHeroTimer;
      heroBox.onmouseleave = startHeroCycle;
    }
  }

  /* ---- Rails ---- */
  function renderContinueRail() {
    const rec = state.recent.map(s => BY_SLUG.get(s)).filter(Boolean);
    const sav = state.saved.map(s => BY_SLUG.get(s)).filter(Boolean);
    const list = [...new Map([...rec, ...sav].map(g => [g.slug, g])).values()].slice(0, 12);
    if (!list.length) return '';
    return `<section class="sec" aria-label="Continue Playing">
      <div class="sech"><h2>${esc(tr('recentLabel'))} <span>${list.length}</span></h2><a class="sech-more" href="?view=library" data-nav="view:library">Open Library ›</a></div>
      <div class="tv-rail">${list.map(g => renderCard(g, true)).join('')}</div>
    </section>`;
  }

  function renderBrowseSection() {
    const chev = '<svg class="plat-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
    const plats = [
      { k: 'pc', t: 'PC Ports', n: GAMES.filter(g => (g.plats || []).includes('pc')).length, ic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' },
      { k: 'ps2', t: 'PlayStation 2', n: GAMES.filter(g => (g.plats || []).includes('ps2')).length, ic: '<img src="games-assets/logos/ps-white.webp" alt="">' },
      { k: 'psp', t: 'PSP', n: GAMES.filter(g => (g.plats || []).includes('psp')).length, ic: '<img src="games-assets/logos/psp-white.webp" alt="">' },
      { k: 'phone', t: 'Phone Ready', n: GAMES.filter(g => g.phone).length, ic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/></svg>' },
      { k: 'mp', t: 'Multiplayer', n: GAMES.filter(g => g.mp).length, ic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 5 6"/></svg>' }
    ];

    return `<section class="sec" aria-labelledby="browse-h">
      <div class="sech"><h2 id="browse-h">Collections & Series</h2><a class="sech-more" href="?view=categories" data-nav="view:categories">See All ›</a></div>
      <div class="tv-cat-grid">${FEATURED_CATS.map(c => `<a class="tv-cat-card" href="?cat=${encodeURIComponent(c.slug)}" data-nav="cat:${esc(c.slug)}"><img src="${esc(c.img)}" alt="${esc(c.title)}" width="640" height="360" loading="lazy"><span class="tv-cat-card-t"><div><b>${esc(c.title)}</b><small>${c.count} titles</small></div>${chev}</span></a>`).join('')}</div>
    </section>
    <section class="sec" aria-labelledby="platform-h">
      <div class="sech"><h2 id="platform-h">Browse by Platform</h2></div>
      <div class="plats">${plats.map(p => `<a class="plat" href="?plat=${p.k}" data-nav="plat:${p.k}"><span class="plat-ic">${p.ic}</span><span class="plat-t"><b>${p.t}</b><small>${p.n} games</small></span>${chev}</a>`).join('')}</div>
    </section>`;
  }

  /* ---- Home & Filtered List View ---- */
  function renderListView() {
    const shown = getShownGames();
    const isHome = state.view === 'list' && !state.q.trim() && !Object.values(state.f).some(Boolean);
    const totalPages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
    state.page = Math.min(state.page, totalPages);
    const pageSlice = shown.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);
    const newGames = GAMES.filter(g => g.isNew || g.isUpdated).slice(0, 15);

    let subHead = 'All Games';
    let pageH1 = '';
    let kick = `Donut Games · ${GAMES.length} Browser Titles`;
    if (state.q.trim()) { pageH1 = `Results for “${state.q.trim()}”`; subHead = 'Search Results'; }
    else if (state.view === 'cat' && state.cat) { const h = (CATALOG?.hubList || []).find(x => x.slug === state.cat); pageH1 = h ? h.link : state.cat; subHead = pageH1; }
    else if (state.view === 'plat' && state.plat) { const n = { pc: 'PC Games in Browser', ps2: 'PlayStation 2 Games', psp: 'PSP Games', phone: 'Phone-Friendly Games', mp: 'Online Multiplayer' }; pageH1 = n[state.plat] || state.plat.toUpperCase(); subHead = pageH1; }
    else if (state.view === 'saved') { pageH1 = tr('savedLabel'); subHead = 'Bookmarked'; }
    else if (state.view === 'recent') { pageH1 = tr('recentLabel'); subHead = 'History'; }
    else if (state.view === 'library') { pageH1 = tr('libraryLabel'); subHead = 'Recent & Saved'; }
    else if (state.f.newOnly) { pageH1 = tr('newLabel'); subHead = tr('newLabel'); }

    const filterBtns = [
      { k: 'phone', name: 'Works on Phone', n: GAMES.filter(g => g.phone).length },
      { k: 'mp', name: 'Multiplayer', n: GAMES.filter(g => g.mp).length },
      { k: 'own', name: 'Donut Player', n: GAMES.filter(g => g.own).length },
      { k: 'pad', name: 'Controller Support', n: GAMES.filter(g => g.pad).length }
    ];

    const anyFilter = Object.values(state.f).some(Boolean);
    const chipsHtml = Object.entries(state.f).filter(([, v]) => v).map(([k]) => {
      const lbl = k === 'newOnly' ? 'New & Updated' : (filterBtns.find(b => b.k === k)?.name || k);
      return `<button type="button" class="vchip" data-off="${k}">${esc(lbl)} ×</button>`;
    }).join('');

    let pagerHtml = '';
    if (totalPages > 1) {
      const pageBtn = (p, lbl, rel) => `<a href="?page=${p}" data-page="${p}"${p === state.page ? ' aria-current="page"' : ''}${rel ? ` rel="${rel}"` : ''}>${lbl}</a>`;
      pagerHtml = `<nav class="pager" id="pager" aria-label="Pages of games">${state.page > 1 ? pageBtn(state.page - 1, '‹ Prev', 'prev') : ''}${Array.from({ length: totalPages }, (_, i) => pageBtn(i + 1, i + 1)).join('')}${state.page < totalPages ? pageBtn(state.page + 1, 'Next ›', 'next') : ''}</nav>`;
    }

    const latestSix = (CATALOG?.notifications || []).slice(0, 6);

    app.innerHTML = `<div class="wrap">
      ${isHome && state.page === 1 ? renderHeroBillboard() : `<div style="margin-bottom:14px"><a class="tv-pill-link" href="games.html" data-nav="home">‹ All Donut Games</a></div><header class="head"><p class="kick">${esc(kick)}</p><h1>${esc(pageH1 || tr('allGames'))}</h1></header>`}

      ${isHome && state.page === 1 ? renderContinueRail() : ''}

      ${isHome && state.page === 1 ? `<section class="sec" id="new-sec">
        <div class="sech"><h2>${esc(tr('newLabel'))} <span>${GAMES.filter(g => g.isNew || g.isUpdated).length}</span></h2><button type="button" class="sech-more" id="view-all-new-btn">See All ›</button></div>
        <div class="tv-rail">${newGames.map((g, i) => renderCard(g, i < 5)).join('')}</div>
      </section>` : ''}

      <section class="sec" id="all-sec">
        <div class="sech">
          <h2>${esc(isHome ? tr('allGames') : subHead)} <span id="all-n">${shown.length}</span></h2>
        </div>

        <div class="controls-bar">
          <div class="sorts" role="group" aria-label="Sort">
            <button type="button" data-sort="played" aria-pressed="${state.sort === 'played'}">${esc(tr('mostPlayed'))}</button>
            <button type="button" data-sort="new" aria-pressed="${state.sort === 'new'}">${esc(tr('newest'))}</button>
            <button type="button" data-sort="az" aria-pressed="${state.sort === 'az'}">${esc(tr('az'))}</button>
            <button type="button" data-sort="rating" aria-pressed="${state.sort === 'rating'}">${esc(tr('topRated'))}</button>
          </div>
          <div class="fwrap">
            <button class="fpill${anyFilter ? ' on' : ''}" id="fpill" type="button" aria-haspopup="dialog" aria-expanded="false">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>
              <span>Filters · ${shown.length}</span>
            </button>
            <div class="fpop" id="fpop" role="dialog" aria-label="Filter games" hidden>
              ${filterBtns.map(b => `<button class="fsw" type="button" role="switch" data-f="${b.k}" aria-checked="${!!state.f[b.k]}"><span>${b.name}<em>${b.n}</em></span><i aria-hidden="true"></i></button>`).join('')}
            </div>
          </div>
        </div>

        ${chipsHtml ? `<div class="vline">${chipsHtml}</div>` : ''}

        <div class="grid" id="all">
          ${pageSlice.length ? pageSlice.map((g, i) => renderCard(g, i < 5)).join('') : `<div class="tv-glass-card" style="grid-column:1/-1;text-align:center"><p>No titles match these filters yet.</p><button type="button" class="tv-action-btn" id="reset-empty-view" style="margin-top:12px">Reset Filters</button></div>`}
        </div>
        ${pagerHtml}
      </section>

      ${isHome ? `
      ${renderBrowseSection()}
      <div class="tv-info-grid">
        <section class="tv-glass-card" aria-labelledby="list-faq-h">
          <h2 id="list-faq-h">Running in Your Browser</h2>
          <dl>
            <dt>No downloads or installs required</dt>
            <dd>Every game runs directly inside a modern browser tab on Mac, Windows, Chromebook, or mobile. Multi-mirror titles let you switch hosts seamlessly under the player if a school or workplace filter blocks one source.</dd>
          </dl>
        </section>
        <section class="tv-glass-card latest-updates" aria-labelledby="latest-updates-h">
          <h2 id="latest-updates-h">Latest Updates</h2>
          <ul>${latestSix.map(u => `<li><time datetime="${esc(u.date)}">${esc(fmtDate(u.date))}</time> <a href="?game=${encodeURIComponent(u.slug)}" data-nav="game:${esc(u.slug)}">${esc(u.title)}</a> · ${esc(u.line)}</li>`).join('')}</ul>
          <p class="see-all"><a href="?view=changelog" data-nav="view:changelog">See All Updates ›</a></p>
        </section>
      </div>
      <section class="suggest" id="suggest">
        <h2>Have a browser game we should add?</h2>
        <button type="button" class="tv-action-btn" id="open-suggest-btn">Suggest a Game</button>
      </section>` : ''}
    </div>`;

    wireHeroButtons();
    startHeroCycle();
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
          state.f[btn.dataset.f] = !state.f[btn.dataset.f];
          state.page = 1;
          render();
        };
      });
    }
    document.querySelectorAll('.vchip[data-off]').forEach(ch => {
      ch.onclick = () => { state.f[ch.dataset.off] = false; state.page = 1; render(); };
    });
    document.querySelectorAll('.sorts button[data-sort]').forEach(btn => {
      btn.onclick = () => { state.sort = btn.dataset.sort; state.page = 1; render(); };
    });
    document.getElementById('view-all-new-btn')?.addEventListener('click', () => {
      state.view = 'list';
      state.f = { phone: false, mp: false, own: false, pad: false, newOnly: true };
      state.page = 1;
      pushUrlState();
      render();
      scrollTo({ top: 0, behavior: 'smooth' });
    });
    document.getElementById('open-suggest-btn')?.addEventListener('click', openSuggestModal);
    document.getElementById('reset-empty-view')?.addEventListener('click', resetToHome);
    document.querySelectorAll('#pager a[data-page]').forEach(a => {
      a.onclick = e => {
        e.preventDefault();
        state.page = Number(a.dataset.page) || 1;
        render();
        document.getElementById('all-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });
  }

  /* ---- Categories Directory ---- */
  function renderCategoriesView() {
    const hubs = (CATALOG?.hubList || []).filter(h => h.kind !== 'console');
    const seriesMap = new Map((CATALOG?.panel?.series || []).map(s => [s.slug, s]));
    app.innerHTML = `<div class="wrap">
      <div style="margin-bottom:14px"><a class="tv-pill-link" href="games.html" data-nav="home">‹ All Donut Games</a></div>
      <header class="head"><p class="kick">Donut Games · Collections</p><h1>All Series & Categories</h1></header>
      <div class="tv-cat-grid">
        ${hubs.map(h => {
          const idx = CATALOG.hubList.indexOf(h);
          const count = GAMES.filter(g => (g.hubs || []).includes(idx)).length;
          const img = seriesMap.get(h.slug)?.c || GAMES.find(g => (g.hubs || []).includes(idx))?.cover || 'games-assets/covers/gta-v.webp';
          return `<a class="tv-cat-card" href="?cat=${encodeURIComponent(h.slug)}" data-nav="cat:${esc(h.slug)}"><img src="${esc(img)}" alt="${esc(h.link)}" width="640" height="360" loading="lazy"><span class="tv-cat-card-t"><div><b>${esc(h.link)}</b><small>${count} titles</small></div></span></a>`;
        }).join('')}
      </div>
    </div>`;
  }

  function renderChangelogView() {
    const list = CATALOG?.notifications || [];
    app.innerHTML = `<div class="wrap">
      <div style="margin-bottom:14px"><a class="tv-pill-link" href="games.html" data-nav="home">‹ All Donut Games</a></div>
      <header class="head"><p class="kick">Donut Games · Release Log</p><h1>Latest Game Updates</h1></header>
      <div class="tv-glass-card latest-updates">
        <ul>${list.map(u => `<li><time datetime="${esc(u.date)}">${esc(fmtDate(u.date))}</time> <a href="?game=${encodeURIComponent(u.slug)}" data-nav="game:${esc(u.slug)}">${esc(u.title)}</a> · ${esc(u.text)}</li>`).join('')}</ul>
      </div>
    </div>`;
  }

  function renderGta6View() {
    const gtaGames = GAMES.filter(g => g.slug.startsWith('gta'));
    app.innerHTML = `<div class="wrap">
      <div style="margin-bottom:14px"><a class="tv-pill-link" href="games.html" data-nav="home">‹ All Donut Games</a></div>
      <header class="head"><p class="kick">Donut Games · Collection</p><h1>GTA Series on Donut Games</h1><p class="lead">Play every working GTA web port directly in your browser—from GTA V and GTA IV to Vice City, San Andreas, and GTA III.</p></header>
      <div class="grid">${gtaGames.map((g, i) => renderCard(g, i < 5)).join('')}</div>
    </div>`;
  }

  /* ---- Game Player View ---- */
  function renderGameView(slug) {
    const g = BY_SLUG.get(slug);
    if (!g) {
      app.innerHTML = `<div class="wrap"><a class="tv-pill-link" href="games.html" data-nav="home">‹ All Donut Games</a><h1>Title Not Found</h1></div>`;
      return;
    }

    const sources = (g.sources && g.sources.length) ? g.sources : [{ name: g.by || 'Play Host', url: g.url, embed: g.embed !== false, mp: g.mp }];
    let activeIdx = Math.min(Math.max(0, g.defaultSource || 0), sources.length - 1);
    if (sources[activeIdx]?.down) {
      const liveIdx = sources.findIndex(s => !s.down);
      if (liveIdx >= 0) activeIdx = liveIdx;
    }

    const saved = state.saved.includes(g.slug);
    const vote = state.likes[g.slug] || 0;
    const dispUp = (g.rating?.up || 42) + (vote === 1 ? 1 : 0);
    const dispTotal = (g.rating?.n || 50) + (vote !== 0 ? 1 : 0);
    const pct = Math.round((dispUp / Math.max(1, dispTotal)) * 100);
    const label = pct >= 85 ? 'Very Positive' : pct >= 70 ? 'Mostly Positive' : 'Mixed';

    const hubs = (g.hubs || []).map(i => CATALOG.hubList[i]).filter(Boolean);
    const rel = (g.related || []).map(s => BY_SLUG.get(s)).filter(Boolean);
    const related = rel.length ? rel : GAMES.filter(x => x.slug !== g.slug && (x.tags || []).some(t => (g.tags || []).includes(t))).slice(0, 10);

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
        <h1>${esc(g.title)}</h1>
        <p class="by">${g.by ? `${esc(g.by)} · ` : ''}${esc((g.tags || []).join(' · '))}${fmtPlays(g.plays) ? ` · ${esc(fmtPlays(g.plays))}` : ''}</p>
        <div class="rt ${pct >= 70 ? 'rt-pos' : ''}"><b>${label}</b> · ${pct}% liked (${dispTotal} votes)</div>
      </div>

      <div class="player" id="game-player-stage">
        <div class="poster" id="player-poster">
          <img src="${esc(g.cover)}" alt="${esc(g.title)} preview" width="1280" height="720">
          <div class="player-play-overlay">
            <div>
              <button type="button" class="tv-btn-play" id="player-launch-btn">
                <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                <span>${esc(tr('playNow'))}</span>
              </button>
              <p style="margin:12px 0 0;color:rgba(255,255,255,0.75);font-size:13px">${sources[activeIdx]?.embed === false ? 'Launches in a dedicated browser tab' : 'Streams inline · Fullscreen ready'}</p>
            </div>
          </div>
        </div>
      </div>

      <div class="player-toolbar">
        <div class="player-sources" id="player-sources">
          ${sources.map((s, i) => `<button type="button" class="src-btn${i === activeIdx ? ' on' : ''}${s.down ? ' down' : ''}" data-src-idx="${i}" ${s.down ? 'disabled' : ''}>${esc(s.name || 'Mirror ' + (i + 1))}</button>`).join('')}
        </div>
        <div class="player-sources">
          <button type="button" class="tv-action-btn" id="like-up-btn" aria-pressed="${vote === 1}">👍 Like</button>
          <button type="button" class="tv-action-btn" id="like-down-btn" aria-pressed="${vote === -1}">👎</button>
          <button type="button" class="tv-action-btn" id="save-game-btn" aria-pressed="${saved}">${saved ? '✓ Saved' : '+ Save'}</button>
          <button type="button" class="tv-action-btn" id="fullscreen-game-btn">⛶ Fullscreen</button>
          <a class="tv-action-btn" id="open-tab-btn" href="${esc(sources[activeIdx]?.url || g.url)}" target="_blank" rel="noopener">Open in Tab ↗</a>
          <button type="button" class="tv-action-btn" id="share-copy-btn">Share</button>
        </div>
      </div>

      ${g.availabilityNote || g.note ? `<div class="g-note-warn">${esc(g.availabilityNote || g.note)}</div>` : ''}

      <div class="g-about-grid">
        <div class="tv-glass-card">
          <h2>About</h2>
          <p>${esc(g.desc || g.blurb)}</p>
          ${(g.about || []).map(p => `<p style="margin-top:10px">${esc(p)}</p>`).join('')}
          ${g.answer ? `<p style="margin-top:10px"><b>How it runs:</b> ${esc(g.answer)}</p>` : ''}
        </div>
        <div class="tv-glass-card">
          <h2>Information</h2>
          <ul style="list-style:none;padding:0;margin:0;display:grid;gap:8px;font-size:13.5px;color:var(--dim)">
            <li><b style="color:#fff">Genre:</b> ${esc((g.tags || ['Browser Port']).join(', '))}</li>
            <li><b style="color:#fff">Touch Controls:</b> ${g.phone ? 'Supported' : 'Desktop Recommended'}</li>
            <li><b style="color:#fff">Multiplayer:</b> ${g.mp ? 'Online' : 'Single Player'}</li>
            <li><b style="color:#fff">Controller:</b> ${g.pad ? 'Supported' : 'Keyboard & Mouse'}</li>
            ${g.keys ? `<li><b style="color:#fff">Controls:</b> ${esc(typeof g.keys === 'string' ? g.keys : Object.entries(g.keys).map(([k, v]) => `${k}: ${v}`).join(' · '))}</li>` : ''}
          </ul>
          ${hubs.length ? `<div class="player-sources" style="margin-top:14px">${hubs.map(h => `<a class="tv-action-btn" href="?cat=${encodeURIComponent(h.slug)}" data-nav="cat:${esc(h.slug)}">${esc(h.link)}</a>`).join('')}</div>` : ''}
        </div>
      </div>

      ${related.length ? `<section class="sec" style="margin-top:34px"><div class="sech"><h2>Related Games</h2></div><div class="tv-rail">${related.slice(0, 10).map(rg => renderCard(rg, false)).join('')}</div></section>` : ''}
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
        showToast(`Opened ${g.title} on ${s.name || 'host'}`);
        return;
      }
      document.getElementById('game-player-stage').innerHTML = `<iframe src="${esc(s.url)}" title="${esc(g.title)}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen></iframe>`;
    };

    document.getElementById('player-poster')?.addEventListener('click', () => launchSource(activeIdx));
    document.querySelectorAll('#player-sources .src-btn:not(.down)').forEach(btn => { btn.onclick = () => launchSource(Number(btn.dataset.srcIdx)); });
    document.getElementById('save-game-btn').onclick = () => {
      const on = state.saved.includes(g.slug);
      state.saved = on ? state.saved.filter(x => x !== g.slug) : [g.slug, ...state.saved];
      writeJSON(K_SAVED, state.saved);
      showToast(on ? `Removed ${g.title} from Saved` : `Saved ${g.title}`);
      renderGameView(slug);
    };
    const setVote = val => { state.likes[g.slug] = state.likes[g.slug] === val ? 0 : val; writeJSON(K_LIKES, state.likes); renderGameView(slug); };
    document.getElementById('like-up-btn').onclick = () => setVote(1);
    document.getElementById('like-down-btn').onclick = () => setVote(-1);
    document.getElementById('fullscreen-game-btn').onclick = () => {
      const stage = document.getElementById('game-player-stage');
      if (stage && !stage.querySelector('iframe')) launchSource(activeIdx);
      stage?.requestFullscreen?.().catch(() => {});
    };
    document.getElementById('share-copy-btn').onclick = async () => {
      try { await navigator.clipboard.writeText(location.href); showToast('Link copied to clipboard'); } catch { showToast('Copy link from address bar'); }
    };
  }

  function recordPlay(slug) {
    state.recent = [slug, ...state.recent.filter(x => x !== slug)].slice(0, 24);
    writeJSON(K_RECENT, state.recent);
  }

  /* ---- Notifications ---- */
  function updateNotifBadge() {
    const items = CATALOG?.notifications || [];
    const cleared = new Set(state.notif.cleared), read = new Set(state.notif.read);
    const unread = items.filter(it => !cleared.has(it.id) && !read.has(it.id)).length;
    notifBadge.hidden = unread === 0;
    notifBadge.textContent = unread > 9 ? '9+' : String(unread);
  }
  function renderNotifPanel() {
    const all = (CATALOG?.notifications || []).filter(it => !state.notif.cleared.includes(it.id));
    const readSet = new Set(state.notif.read);
    const tab = state.notif.tab;
    const filtered = all.filter(it => tab === 'all' ? true : tab === 'new' ? it.kind === 'new' : it.kind !== 'new');
    notifPanel.innerHTML = `<div class="ix-nb-hd"><h2>Notifications</h2>
      <div class="ix-nb-acts">
        <button type="button" class="ix-nb-ib" id="nb-mark-all" title="Mark all read"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg></button>
        <button type="button" class="ix-nb-ib" id="nb-clear-all" title="Clear"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-1 0v14H9V6"/></svg></button>
      </div></div>
      <div class="ix-nb-tabs">
        <button type="button" class="ix-nb-tab" data-nbtab="all" aria-pressed="${tab === 'all'}">All <i>${all.length}</i></button>
        <button type="button" class="ix-nb-tab" data-nbtab="new" aria-pressed="${tab === 'new'}">New <i>${all.filter(x => x.kind === 'new').length}</i></button>
        <button type="button" class="ix-nb-tab" data-nbtab="upd" aria-pressed="${tab === 'upd'}">Updates <i>${all.filter(x => x.kind !== 'new').length}</i></button>
      </div>
      <div class="ix-nb-body">
        ${filtered.length ? filtered.slice(0, 20).map(it => `<a class="ix-nb-item" href="?game=${encodeURIComponent(it.slug)}" data-nb-id="${esc(it.id)}" data-nav="game:${esc(it.slug)}"><img src="${esc(it.cover)}" alt="" width="64" height="36" style="border-radius:7px;object-fit:cover;flex:none"><div style="min-width:0;flex:1"><strong style="display:block;font-size:13px;color:#fff">${esc(it.title)}</strong><small style="display:block;font-size:12px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.line)}</small></div>${!readSet.has(it.id) ? '<span style="width:7px;height:7px;border-radius:50%;background:var(--blue);flex:none"></span>' : ''}</a>`).join('') : '<p style="padding:20px;color:var(--dim);text-align:center">No notifications right now.</p>'}
      </div>`;
    notifPanel.querySelectorAll('[data-nbtab]').forEach(b => b.onclick = () => { state.notif.tab = b.dataset.nbtab; renderNotifPanel(); });
    document.getElementById('nb-mark-all').onclick = () => { state.notif.read = (CATALOG?.notifications || []).map(x => x.id); writeJSON(K_NOTIF, state.notif); updateNotifBadge(); renderNotifPanel(); };
    document.getElementById('nb-clear-all').onclick = () => { state.notif.cleared = (CATALOG?.notifications || []).map(x => x.id); writeJSON(K_NOTIF, state.notif); updateNotifBadge(); renderNotifPanel(); };
    notifPanel.querySelectorAll('[data-nb-id]').forEach(a => a.addEventListener('click', () => {
      if (!state.notif.read.includes(a.dataset.nbId)) { state.notif.read.push(a.dataset.nbId); writeJSON(K_NOTIF, state.notif); updateNotifBadge(); }
      toggleNotifPanel(false);
    }));
  }
  function toggleNotifPanel(force) {
    const open = typeof force === 'boolean' ? force : notifPanel.hidden;
    notifPanel.hidden = !open;
    notifBtn.setAttribute('aria-expanded', String(open));
    if (open) renderNotifPanel();
  }

  /* ---- Spotlight Search Dropdown ---- */
  function renderTopSearchPanel(q) {
    const s = q.trim();
    if (!s) { searchPanelTop.hidden = true; return; }
    const hits = sortGames(GAMES.filter(g => matchesQuery(g, s))).slice(0, 8);
    const matchingSeries = (CATALOG?.panel?.series || []).filter(c => c.s.toLowerCase().includes(s.toLowerCase())).slice(0, 4);
    searchPanelTop.innerHTML = `<div class="hs-body">
      <button type="button" class="hs-all" id="hs-search-submit">Show all results for “${esc(s)}” ›</button>
      ${matchingSeries.length ? `<div class="hs-sec"><h3>Collections</h3><div class="hs-cats">${matchingSeries.map(c => `<a class="hs-cat" href="?cat=${encodeURIComponent(c.slug)}" data-nav="cat:${esc(c.slug)}">${esc(c.t)} <small>${c.n}</small></a>`).join('')}</div></div>` : ''}
      ${hits.length ? `<div class="hs-sec"><h3>Top Hits</h3><div class="hs-games">${hits.map(g => `<a class="hs-g" href="?game=${encodeURIComponent(g.slug)}" data-nav="game:${esc(g.slug)}"><img src="${esc(g.cover)}" alt="" width="88" height="50"><div><b>${esc(g.title)}</b><small>${esc((g.tags || [])[0] || '')}</small></div></a>`).join('')}</div></div>` : '<p style="color:var(--dim);font-size:13px;margin:0">No matching games found.</p>'}
      <div class="hs-foot"><span>Enter to search</span><span>Esc to dismiss</span></div>
    </div>`;
    searchPanelTop.hidden = false;
    document.getElementById('hs-search-submit').onclick = () => { searchPanelTop.hidden = true; navigate({ view: 'list', q: s, page: 1 }); };
  }

  /* ---- Suggest & Get App Dialogs ---- */
  function openSuggestModal() {
    document.querySelector('dialog.sg-dlg')?.remove();
    const d = document.createElement('dialog');
    d.className = 'sg-dlg';
    d.innerHTML = `<button type="button" class="sg-x" aria-label="Close">×</button>
      <form class="form" id="sform" novalidate>
        <h2>Suggest a Game</h2>
        <p class="sub">Share a playable browser game link to feature it on Donut Games.</p>
        <label><span>Title</span><input name="game" required maxlength="120" placeholder="e.g. Half-Life Web Port"></label>
        <label><span>Play URL</span><input name="link" type="url" required maxlength="300" placeholder="https://..."></label>
        <label><span>Notes (optional)</span><textarea name="note" maxlength="600" placeholder="Controls, multiplayer support…"></textarea></label>
        <div style="display:flex;gap:10px;align-items:center"><button class="tv-cta-pill" type="submit">Submit Suggestion</button><span id="smsg" style="font-size:13px;color:var(--red)"></span></div>
      </form>`;
    document.body.append(d);
    d.querySelector('.sg-x').onclick = () => d.close();
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    d.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      if (!String(fd.game || '').trim() || !/^https?:\/\//i.test(String(fd.link || '').trim())) {
        d.querySelector('#smsg').textContent = 'Enter a title and valid https:// link.';
        return;
      }
      const prev = readJSON(K_SUGGEST, []);
      prev.unshift({ ...fd, at: new Date().toISOString() });
      writeJSON(K_SUGGEST, prev.slice(0, 20));
      showToast('Suggestion saved for review.');
      d.close();
    };
    d.showModal();
  }

  function openInstallModal() {
    document.querySelector('dialog.dg-dlg')?.remove();
    const d = document.createElement('dialog');
    d.className = 'dg-dlg';
    d.innerHTML = `<button type="button" class="dg-dlg-x" aria-label="Close">×</button>
      <h2>Get Donut Launcher</h2>
      <p>Keep all 411 browser titles alongside Steam, Epic Games, Xbox, and GOG inside Donut Launcher for Windows &amp; macOS.</p>
      <div style="display:grid;gap:10px">
        <a class="tv-btn-play" href="launcher.html" style="justify-content:center">Explore Donut Launcher ›</a>
        <button type="button" class="tv-btn-glass" id="dg-bookmark-tip" style="justify-content:center">Bookmark Donut Games (Ctrl+D)</button>
      </div>`;
    document.body.append(d);
    d.querySelector('.dg-dlg-x').onclick = () => d.close();
    d.querySelector('#dg-bookmark-tip').onclick = () => { showToast('Press Ctrl+D (or Cmd+D) to pin Donut Games.'); d.close(); };
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    d.showModal();
  }

  /* ---- Routing ---- */
  function readUrlState() {
    const p = new URLSearchParams(location.search);
    if (p.has('game')) { state.view = 'game'; state.game = p.get('game') || ''; }
    else if (p.has('cat')) { state.view = 'cat'; state.cat = p.get('cat') || ''; }
    else if (p.has('plat')) { state.view = 'plat'; state.plat = p.get('plat') || ''; }
    else if (p.has('view')) { state.view = p.get('view') || 'list'; }
    else { state.view = 'list'; }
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
    history.pushState({}, '', location.pathname + (qs ? '?' + qs : ''));
  }

  function resetToHome() {
    state.view = 'list'; state.cat = ''; state.plat = ''; state.game = ''; state.q = ''; state.sort = 'played'; state.page = 1;
    state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
    searchInput.value = ''; searchClear.hidden = true; searchPanelTop.hidden = true;
    pushUrlState(); render(); scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigate(patch) {
    Object.assign(state, patch);
    if (patch.view && patch.view !== 'list') state.f.newOnly = false;
    pushUrlState(); render(); scrollTo({ top: 0, behavior: 'smooth' });
  }

  function render() {
    if (!CATALOG) return;
    stopHeroTimer();
    buildSidebar();
    updateNotifBadge();
    searchInput.placeholder = tr('searchPh');
    if (state.view === 'game') renderGameView(state.game);
    else if (state.view === 'categories') renderCategoriesView();
    else if (state.view === 'changelog') renderChangelogView();
    else if (state.view === 'gta-6') renderGta6View();
    else renderListView();
  }

  function wireShell() {
    document.addEventListener('click', e => {
      const card = e.target.closest('a.card[data-slug]');
      if (card) { e.preventDefault(); searchPanelTop.hidden = true; navigate({ view: 'game', game: card.dataset.slug, page: 1 }); return; }

      const sideLink = e.target.closest('#cg-side a[data-side-action]');
      if (sideLink) {
        e.preventDefault(); toggleMobileMenu(false);
        const act = sideLink.dataset.sideAction;
        if (act === 'home') { resetToHome(); return; }
        if (act === 'suggest') { openSuggestModal(); return; }
        if (act === 'view:new') {
          state.view = 'list'; state.f = { phone: false, mp: false, own: false, pad: false, newOnly: true }; state.page = 1;
          pushUrlState(); render(); return;
        }
        const [k, v] = act.split(':');
        if (k === 'view') navigate({ view: v, cat: '', plat: '', q: '', page: 1 });
        else if (k === 'plat') navigate({ view: 'plat', plat: v, cat: '', q: '', page: 1 });
        return;
      }

      const navLink = e.target.closest('[data-nav]');
      if (navLink) {
        e.preventDefault(); searchPanelTop.hidden = true;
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
      if (!e.target.closest('#ix-nb') && !notifPanel.hidden) toggleNotifPanel(false);
      if (!e.target.closest('#top-search-form')) searchPanelTop.hidden = true;
      if (langBox.open && !langBox.contains(e.target)) langBox.open = false;
    });

    document.getElementById('brand-home').addEventListener('click', e => { e.preventDefault(); resetToHome(); });
    searchInput.addEventListener('input', () => { searchClear.hidden = !searchInput.value; renderTopSearchPanel(searchInput.value); });
    searchClear.addEventListener('click', () => { searchInput.value = ''; searchClear.hidden = true; searchPanelTop.hidden = true; if (state.q) navigate({ view: 'list', q: '', page: 1 }); searchInput.focus(); });
    searchForm.addEventListener('submit', e => { e.preventDefault(); searchPanelTop.hidden = true; navigate({ view: 'list', q: searchInput.value.trim(), page: 1 }); });

    notifBtn.addEventListener('click', e => { e.stopPropagation(); toggleNotifPanel(); });
    document.getElementById('nav-install').addEventListener('click', openInstallModal);
    document.getElementById('footer-suggest-link').addEventListener('click', e => { e.preventDefault(); openSuggestModal(); });

    const applyLang = code => {
      state.lang = I18N[code] ? code : 'en';
      writeJSON(K_LANG, state.lang);
      const info = I18N[state.lang];
      langBox.querySelector('summary').innerHTML = `<i class="fl" aria-hidden="true" style="background-position-y:${info.pos}"></i><span>${info.code}</span>`;
      langBox.open = false;
      render();
    };
    langBox.querySelectorAll('button[data-lang]').forEach(btn => { btn.onclick = () => applyLang(btn.dataset.lang); });
    const initInfo = I18N[state.lang] || I18N.en;
    langBox.querySelector('summary').innerHTML = `<i class="fl" aria-hidden="true" style="background-position-y:${initInfo.pos}"></i><span>${initInfo.code}</span>`;

    const toggleMobileMenu = open => {
      const want = typeof open === 'boolean' ? open : !document.body.classList.contains('cg-menu-open');
      document.body.classList.toggle('cg-menu-open', want);
      document.body.classList.toggle('cg-lock', want);
      backDrop.hidden = !want;
      menuBtn.setAttribute('aria-expanded', String(want));
    };
    menuBtn.onclick = () => toggleMobileMenu();
    backDrop.onclick = () => toggleMobileMenu(false);
    document.addEventListener('click', e => { if (e.target.closest('#cg-drawer-close')) toggleMobileMenu(false); });

    if (toTopBtn) {
      toTopBtn.hidden = false;
      const syncTop = () => toTopBtn.classList.toggle('on', scrollY > innerHeight * 0.6);
      addEventListener('scroll', syncTop, { passive: true }); syncTop();
      toTopBtn.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
    }
    addEventListener('popstate', () => { readUrlState(); render(); });
    addEventListener('keydown', e => { if (e.key === 'Escape') { searchPanelTop.hidden = true; if (!notifPanel.hidden) toggleNotifPanel(false); } });
  }

  async function init() {
    readUrlState();
    wireShell();
    app.innerHTML = '<div class="wrap"><div style="padding:80px 0;color:var(--dim);text-align:center">Loading Donut Games…</div></div>';
    try {
      const res = await fetch('games-catalog.json');
      CATALOG = await res.json();
      GAMES = CATALOG.games || [];
      BY_SLUG = new Map(GAMES.map(g => [g.slug, g]));
      render();
    } catch {
      app.innerHTML = '<div class="wrap"><div class="tv-glass-card" style="text-align:center"><p>Could not load Donut Games catalog. Refresh to retry.</p></div></div>';
    }
  }

  init();
})();
