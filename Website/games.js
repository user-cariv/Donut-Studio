/* Donut Games — Apple tvOS Liquid Glass Engine */
(() => {
  'use strict';

  if (!window.__donutGamesShield) {
    window.__donutGamesShield = true;
    const nativeOpen = window.open?.bind(window);
    window.open = function guardedGameOpen(url, target, features) {
      if (document.getElementById('game-player-stage')?.querySelector('iframe')) {
        return null;
      }
      return nativeOpen ? nativeOpen(url, target, features) : null;
    };
  }

  const PER_PAGE = 65;
  const K_RECENT = 'dg-recent';
  const K_SAVED = 'dg-saved';
  const K_LIKES = 'dg-likes';
  const K_SUGGEST = 'dg-suggestions';

  const app = document.getElementById('app');
  const navPills = document.getElementById('tv-nav-pills');
  const mobileNavPills = document.getElementById('mobile-nav-pills');
  const spotlight = document.getElementById('tv-spotlight');
  const openSearchBtn = document.getElementById('open-search-btn');
  const closeSpotlightBtn = document.getElementById('close-spotlight-btn');
  const searchForm = document.getElementById('top-search-form');
  const searchInput = document.getElementById('top-search-input');
  const spotChipsEl = document.getElementById('spot-chips');
  const searchPanelTop = document.getElementById('hs-panel-top');
  const toastEl = document.getElementById('donut-toast');
  const toTopBtn = document.querySelector('.to-top');

  let CATALOG = null;
  let GAMES = [];
  let BY_SLUG = new Map();
  let heroTimer = 0;
  let gameSessionActive = false;

  let state = {
    view: 'home', // home | games | recent | favorite | cat | plat | game | categories | changelog
    cat: '',
    plat: '',
    game: '',
    q: '',
    sort: 'played',
    page: 1,
    heroIdx: 0,
    spotTag: 'All',
    f: { phone: false, mp: false, own: false, pad: false, newOnly: false },
    recent: readJSON(K_RECENT, []),
    recentMeta: readJSON(K_RECENT + '-meta', {}),
    saved: readJSON(K_SAVED, []),
    likes: readJSON(K_LIKES, {})
  };

  function getSignedUid() {
    return window.DonutAccount?.getUserId?.() || window.DonutAccount?.getUser?.()?.id || '';
  }

  function trackGamesActive() {
    if (!getSignedUid()) return;
    const isMob = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || innerWidth <= 760;
    void window.DonutAccount?.trackApp?.('games', isMob ? 'mobile-web' : 'web', 'active', '1.0');
  }

  function applySyncedGamesState() {
    const uid = getSignedUid();
    if (!uid) return false;
    const prefs = window.DonutAccount?.getPreferences?.() || {};
    let changed = false;

    const mergedMeta = { ...(state.recentMeta || {}) };
    state.recent.forEach((s, idx) => {
      if (!mergedMeta[s]) mergedMeta[s] = Date.now() - (idx + 1) * 1000;
    });

    if (Array.isArray(prefs.gamesRecent)) {
      for (let i = 0; i < prefs.gamesRecent.length; i++) {
        const entry = prefs.gamesRecent[i];
        const s = typeof entry === 'string' ? entry : entry?.s;
        const t = typeof entry === 'object' && entry?.t ? Number(entry.t) : (Date.now() - (i + 1) * 1000);
        if (s && (!mergedMeta[s] || t > mergedMeta[s])) {
          mergedMeta[s] = t;
        }
      }
    }
    const nextRecent = Object.entries(mergedMeta)
      .sort((a, b) => Number(b[1] || 0) - Number(a[1] || 0))
      .slice(0, 24)
      .map(([s]) => s);
    if (JSON.stringify(nextRecent) !== JSON.stringify(state.recent)) {
      state.recent = nextRecent;
      state.recentMeta = mergedMeta;
      writeJSON(K_RECENT, state.recent);
      writeJSON(K_RECENT + '-meta', state.recentMeta);
      changed = true;
    }

    if (Array.isArray(prefs.gamesSaved)) {
      const mergedSaved = [...new Set([...(prefs.gamesSaved || []), ...(state.saved || [])])];
      if (JSON.stringify(mergedSaved) !== JSON.stringify(state.saved)) {
        state.saved = mergedSaved;
        writeJSON(K_SAVED, state.saved);
        changed = true;
      }
    }
    return changed;
  }

  function pushGamesSyncToCloud() {
    if (!getSignedUid()) return;
    const gamesRecent = state.recent.slice(0, 24).map((s, idx) => ({
      s,
      t: Number(state.recentMeta?.[s] || (Date.now() - idx * 1000))
    }));
    window.DonutAccount?.savePreferences?.({
      gamesRecent,
      gamesSaved: state.saved.slice(0, 60)
    }).catch?.(() => {});
  }

  const HERO_SLUGS = ['gta-v', 'modern-warfare-2', 'halo-ce', 'minecraft', 'counter-strike'];

  const FEATURED_CATS = [
    { slug: 'gta', title: 'GTA Series', count: 15, img: 'games-assets/covers/gta-v-official.jpg' },
    { slug: 'call-of-duty', title: 'Call of Duty', count: 9, img: 'games-assets/covers/modern-warfare-2-official.jpg' },
    { slug: 'fifa', title: 'FIFA & PES', count: 16, img: 'games-assets/covers/fifa-14-art.webp' },
    { slug: 'call-of-duty-zombies', title: 'COD Zombies', count: 8, img: 'games-assets/covers/bo1-zombies.webp' },
    { slug: 'half-life-series', title: 'Half-Life', count: 6, img: 'games-assets/covers/counter-strike-official.jpg' },
    { slug: 'need-for-speed', title: 'Need for Speed', count: 8, img: 'games-assets/covers/nfs-most-wanted-official.jpg' },
    { slug: 'mario', title: 'Mario', count: 12, img: 'games-assets/covers/super-mario-zombies.webp' },
    { slug: 'resident-evil', title: 'Resident Evil', count: 6, img: 'games-assets/covers/resident-evil-4-official.jpg' },
    { slug: 'wwe', title: 'WWE', count: 5, img: 'games-assets/covers/wwe-here-comes-the-pain-art.webp' },
    { slug: 'dragon-ball', title: 'Dragon Ball Z', count: 6, img: 'games-assets/covers/dragon-ball-bt3.webp' },
    { slug: 'spider-man-games', title: 'Spider-Man', count: 3, img: 'games-assets/covers/spider-man-2-approved.webp' },
    { slug: 'tekken', title: 'Tekken', count: 4, img: 'games-assets/covers/tekken-5-dark-resurrection-art.webp' }
  ];

  const labels = {
    home: 'Home', games: 'Games', recent: 'Recent', favorite: 'Favorite',
    other: 'Other Apps', allGames: 'All Games', newLabel: 'New & Updated',
    continuePlaying: 'Continue Playing', playNow: 'Play Now'
  };
  const tr = key => labels[key] || key;

  function readJSON(k, fallback) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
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

  /* ---- Smooth Sliding Pill Nav ---- */
  function activeTabName() {
    if (state.view === 'home') return 'home';
    if (state.view === 'recent') return 'recent';
    if (state.view === 'favorite' || state.view === 'saved') return 'favorite';
    return 'games';
  }

  function syncNavPill(instant = false) {
    const navs = [navPills, mobileNavPills].filter(Boolean);
    if (!navs.length) return;
    const current = activeTabName();
    navs.forEach(nav => {
      if (!instant) nav.dataset.ready = '1';
      [...nav.querySelectorAll('[data-pill-tab]')].forEach(el => {
        const k = el.dataset.pillTab;
        if (el.tagName === 'BUTTON') {
          const label = el.querySelector('.tab-label');
          if (label) label.textContent = tr(k);
          else el.textContent = tr(k);
          if (k === current) el.setAttribute('aria-current', 'page');
          else el.removeAttribute('aria-current');
        }
      });
      const active = nav.querySelector('[aria-current="page"]');
      if (!active) { nav.style.setProperty('--pill-on', '0'); return; }
      nav.style.setProperty('--pill-x', `${active.offsetLeft}px`);
      nav.style.setProperty('--pill-w', `${active.offsetWidth}px`);
      nav.style.setProperty('--pill-on', '1');
    });
  }

  /* ---- Smooth Apple View Transitions ---- */
  function swapContent(htmlFn) {
    const apply = () => {
      htmlFn();
      const first = app.firstElementChild;
      if (first) first.classList.add('tv-view-enter');
    };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      try {
        document.startViewTransition(() => { apply(); });
        return;
      } catch {}
    }
    apply();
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
    if (state.view === 'favorite' || state.view === 'saved') {
      const s = new Set(state.saved); return GAMES.filter(g => s.has(g.slug));
    }
    if (state.view === 'recent') {
      const order = new Map(state.recent.map((s, i) => [s, i]));
      return GAMES.filter(g => order.has(g.slug)).sort((a, b) => order.get(a.slug) - order.get(b.slug));
    }
    return GAMES;
  }
  function ratingPct(g) { return g.rating?.n ? (g.rating.up / g.rating.n) * 100 : 0; }
  function sortGames(list) {
    const arr = list.slice();
    if (state.q.trim()) return arr.sort((a, b) => scoreSearch(b, state.q) - scoreSearch(a, state.q) || (b.plays || 0) - (a.plays || 0));
    if (state.view === 'recent') return arr;
    if (state.sort === 'new') return arr.sort((a, b) => (b.added || '').localeCompare(a.added || '') || (b.plays || 0) - (a.plays || 0));
    if (state.sort === 'az') return arr.sort((a, b) => a.title.localeCompare(b.title, 'en'));
    if (state.sort === 'rating') return arr.sort((a, b) => (ratingPct(b) - ratingPct(a)) || ((b.rating?.n || 0) - (a.rating?.n || 0)) || (b.plays || 0) - (a.plays || 0));
    return arr.sort((a, b) => (b.plays || 0) - (a.plays || 0));
  }
  function getShownGames() { return sortGames(getBasePool().filter(g => fitsView(g) && matchesQuery(g, state.q))); }

  /* ---- Poster Card ---- */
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

  /* ---- Apple TV+ Peek Track Hero Billboard ---- */
  function stopHeroTimer() { clearInterval(heroTimer); heroTimer = 0; }
  function renderHeroBillboard() {
    const heroes = HERO_SLUGS.map(s => BY_SLUG.get(s)).filter(Boolean);
    if (!heroes.length) return '';
    const idx = ((state.heroIdx % heroes.length) + heroes.length) % heroes.length;

    return `<section class="tv-hero-stage" id="tv-hero-stage" aria-label="Featured spotlight">
      <div class="tv-hero-viewport">
        <div class="tv-hero-track" id="tv-hero-track" style="--slide:${idx}">
          ${heroes.map((h, i) => {
            const saved = state.saved.includes(h.slug);
            const genre = (h.tags || []).find(tag => !/^(multiplayer|single player)$/i.test(tag)) || 'Featured';
            const mode = h.mp ? 'Multiplayer' : 'Single Player';
            return `<article class="tv-hero-slide${i === idx ? ' is-active' : ''}" data-slide-idx="${i}" ${i === idx ? '' : 'inert'}>
              <img class="tv-hero-bg" src="${esc(h.hero || h.cover)}" alt="" loading="${i < 2 ? 'eager' : 'lazy'}">
              <div class="tv-hero-scrim" aria-hidden="true"></div>
              <div class="tv-hero-body">
                <p class="tv-hero-eyebrow"><span>Donut Games Spotlight · </span>${esc(genre)} · ${esc(mode)}</p>
                ${i === 0 ? `<h1>${esc(h.title)}</h1>` : `<h2>${esc(h.title)}</h2>`}
                <p class="tv-hero-desc">${esc(h.blurb || h.desc)}</p>
                <div class="tv-hero-actions">
                  <a class="tv-btn-play" href="?game=${encodeURIComponent(h.slug)}" data-nav="game:${esc(h.slug)}">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                    <span>${esc(tr('playNow'))}</span>
                  </a>
                  <button type="button" class="tv-btn-glass" data-hero-save="${esc(h.slug)}">${saved ? '✓ Saved' : '+ Save'}</button>
                  <a class="tv-btn-glass" href="?game=${encodeURIComponent(h.slug)}" data-nav="game:${esc(h.slug)}">Details</a>
                </div>
              </div>
            </article>`;
          }).join('')}
        </div>
      </div>
      <button type="button" class="tv-hero-arrow tv-hero-arrow-prev" data-hero-prev aria-label="Previous featured game">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>
      </button>
      <button type="button" class="tv-hero-arrow tv-hero-arrow-next" data-hero-next aria-label="Next featured game">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
      </button>
      <div class="tv-hero-dots" aria-label="Spotlight slides">
        ${heroes.map((it, i) => `<button type="button" class="${i === idx ? 'active' : ''}" data-hero-dot="${i}" aria-label="Show ${esc(it.title)}"></button>`).join('')}
      </div>
    </section>`;
  }

  function updateHeroSlide(nextIdx) {
    const heroesCount = document.querySelectorAll('.tv-hero-slide').length;
    if (!heroesCount) return;
    state.heroIdx = ((nextIdx % heroesCount) + heroesCount) % heroesCount;
    const track = document.getElementById('tv-hero-track');
    if (!track) return;
    track.style.setProperty('--slide', state.heroIdx);
    track.querySelectorAll('.tv-hero-slide').forEach((slide, i) => {
      slide.inert = i !== state.heroIdx;
      slide.classList.toggle('is-active', !slide.inert);
    });
    document.querySelectorAll('.tv-hero-dots button').forEach((d, i) => d.classList.toggle('active', i === state.heroIdx));
  }

  function startHeroCycle() {
    stopHeroTimer();
    if (state.view !== 'home' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    heroTimer = setInterval(() => updateHeroSlide(state.heroIdx + 1), 7500);
  }

  function wireHeroButtons() {
    document.querySelectorAll('[data-hero-prev], [data-hero-next]').forEach(button => {
      button.onclick = () => {
        updateHeroSlide(state.heroIdx + (button.hasAttribute('data-hero-next') ? 1 : -1));
        startHeroCycle();
      };
    });
    document.querySelectorAll('[data-hero-dot]').forEach(b => {
      b.onclick = () => {
        updateHeroSlide(Number(b.dataset.heroDot) || 0);
        startHeroCycle();
      };
    });
    document.querySelectorAll('[data-hero-save]').forEach(btn => {
      btn.onclick = () => {
        const slug = btn.dataset.heroSave;
        const on = state.saved.includes(slug);
        state.saved = on ? state.saved.filter(x => x !== slug) : [slug, ...state.saved];
        writeJSON(K_SAVED, state.saved);
        showToast(on ? 'Removed from Favorite' : 'Added to Favorite');
        document.querySelectorAll(`[data-hero-save="${slug}"]`).forEach(el => { el.textContent = on ? '+ Save' : '✓ Saved'; });
      };
    });
    const stage = document.getElementById('tv-hero-stage');
    if (stage) {
      let start;
      stage.addEventListener('touchstart', e => {
        stopHeroTimer();
        start = e.touches.length === 1 ? e.touches[0] : null;
      }, { passive: true });
      stage.addEventListener('touchend', e => {
        if (start) {
          const end = e.changedTouches[0];
          const dx = start.clientX - end.clientX;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(start.clientY - end.clientY)) {
            updateHeroSlide(state.heroIdx + Math.sign(dx));
          }
        }
        start = null;
        startHeroCycle();
      }, { passive: true });
      stage.ontouchcancel = startHeroCycle;
      stage.onmouseenter = stopHeroTimer;
      stage.onmouseleave = startHeroCycle;
    }
  }

  /* ---- Home View ---- */
  function renderHomeView() {
    const topTouch = sortGames(GAMES.filter(g => g.phone && !g.down && (g.url || g.sources?.length))).slice(0, 10);
    const recGames = state.recent.map(s => BY_SLUG.get(s)).filter(Boolean);
    const continueList = (recGames.length ? recGames : GAMES.filter(g => g.isUpdated || g.isNew).slice(0, 10)).slice(0, 10);
    const newGames = GAMES.filter(g => g.isNew || g.isUpdated).slice(0, 12);
    const topGames = sortGames(GAMES).slice(0, 15);
    const latestSix = (CATALOG?.notifications || []).slice(0, 6);

    const chev = '<svg class="plat-go" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
    const plats = [
      { k: 'pc', t: 'PC Ports', n: GAMES.filter(g => (g.plats || []).includes('pc')).length, ic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' },
      { k: 'ps2', t: 'PlayStation 2', n: GAMES.filter(g => (g.plats || []).includes('ps2')).length, ic: '<img src="games-assets/logos/ps-white.webp" alt="">' },
      { k: 'psp', t: 'PSP', n: GAMES.filter(g => (g.plats || []).includes('psp')).length, ic: '<img src="games-assets/logos/psp-white.webp" alt="">' },
      { k: 'phone', t: 'Phone Ready', n: GAMES.filter(g => g.phone).length, ic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/></svg>' },
      { k: 'mp', t: 'Multiplayer', n: GAMES.filter(g => g.mp).length, ic: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 5 6"/></svg>' }
    ];

    app.innerHTML = `<div class="wrap">
      ${renderHeroBillboard()}
      <section class="sec touch-picks" aria-label="Touch-friendly games">
        <div class="sech">
          <h2>Play on mobile</h2>
          <a class="sech-more" href="?plat=phone" data-nav="plat:phone">See all ›</a>
        </div>
        <div class="tv-rail">${topTouch.map(g => renderCard(g, false)).join('')}</div>
      </section>

      <section class="sec" aria-label="Continue Playing">
        <div class="sech">
          <h2>${esc(recGames.length ? tr('continuePlaying') : 'Popular Right Now')}</h2>
          <a class="sech-more" href="?view=${recGames.length ? 'recent' : 'games'}" data-nav="view:${recGames.length ? 'recent' : 'games'}">${recGames.length ? 'Open Recent ›' : 'All Games ›'}</a>
        </div>
        <div class="tv-rail">${continueList.map((g, i) => renderCard(g, i < 5)).join('')}</div>
      </section>

      <section class="sec">
        <div class="sech">
          <h2>${esc(tr('newLabel'))} <span>${GAMES.filter(g => g.isNew || g.isUpdated).length}</span></h2>
          <button type="button" class="sech-more" id="view-all-new-btn">See All ›</button>
        </div>
        <div class="tv-rail">${newGames.map(g => renderCard(g, false)).join('')}</div>
      </section>

      <section class="sec">
        <div class="sech">
          <h2>Top Charts</h2>
          <a class="sech-more" href="?view=games" data-nav="view:games">Explore All ›</a>
        </div>
        <div class="tv-rail">${topGames.map(g => renderCard(g, false)).join('')}</div>
      </section>

      <section class="sec" aria-labelledby="browse-h">
        <div class="sech"><h2 id="browse-h">Collections &amp; Series</h2><a class="sech-more" href="?view=categories" data-nav="view:categories">See All ›</a></div>
        <div class="tv-cat-grid">${FEATURED_CATS.map(c => `<a class="tv-cat-card" href="?cat=${encodeURIComponent(c.slug)}" data-nav="cat:${esc(c.slug)}"><img src="${esc(c.img)}" alt="${esc(c.title)}" width="640" height="360" loading="lazy"><span class="tv-cat-card-t"><div><b>${esc(c.title)}</b><small>${c.count} titles</small></div>${chev}</span></a>`).join('')}</div>
      </section>

      <section class="sec" aria-labelledby="platform-h">
        <div class="sech"><h2 id="platform-h">Browse by Platform</h2></div>
        <div class="plats">${plats.map(p => `<a class="plat" href="?plat=${p.k}" data-nav="plat:${p.k}"><span class="plat-ic">${p.ic}</span><span class="plat-t"><b>${p.t}</b><small>${p.n} games</small></span>${chev}</a>`).join('')}</div>
      </section>

      <div class="tv-info-grid">
        <section class="tv-glass-card">
          <h2>Running in Your Browser</h2>
          <dl>
            <dt>Zero downloads or installation</dt>
            <dd>Every game runs right in your browser tab on macOS, Windows, Chromebook, or mobile. Multi-server titles let you switch Donut Server options under the player anytime.</dd>
          </dl>
        </section>
        <section class="tv-glass-card latest-updates">
          <h2>Latest Updates</h2>
          <ul>${latestSix.map(u => `<li><time datetime="${esc(u.date)}">${esc(fmtDate(u.date))}</time> <a href="?game=${encodeURIComponent(u.slug)}" data-nav="game:${esc(u.slug)}">${esc(u.title)}</a> · ${esc(u.line)}</li>`).join('')}</ul>
          <p class="see-all"><a href="?view=changelog" data-nav="view:changelog">See All Updates ›</a></p>
        </section>
      </div>

      <section class="suggest" id="suggest">
        <h2>Have a browser game we should add?</h2>
        <button type="button" class="tv-action-btn" id="open-suggest-btn">Suggest a Game</button>
      </section>
    </div>`;

    wireHeroButtons();
    startHeroCycle();
    document.getElementById('view-all-new-btn')?.addEventListener('click', () => {
      state.f = { phone: false, mp: false, own: false, pad: false, newOnly: true };
      navigate({ view: 'games', page: 1 });
    });
    document.getElementById('open-suggest-btn')?.addEventListener('click', openSuggestModal);
  }

  /* ---- Games / Recent / Favorite / Category / Platform View ---- */
  function renderCatalogView() {
    const shown = getShownGames();
    const totalPages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
    state.page = Math.min(state.page, totalPages);
    const pageSlice = shown.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE);

    let title = tr('allGames');
    let kick = 'Donut Games · Library';
    let emptyMsg = 'No titles match these filters yet.';

    if (state.q.trim()) {
      title = `Results for “${state.q.trim()}”`;
    } else if (state.view === 'cat' && state.cat) {
      const h = (CATALOG?.hubList || []).find(x => x.slug === state.cat);
      title = h ? h.link : state.cat;
    } else if (state.view === 'plat' && state.plat) {
      const n = { pc: 'PC Games in Browser', ps2: 'PlayStation 2 Games', psp: 'PSP Games', phone: 'Phone-Friendly Games', mp: 'Online Multiplayer' };
      title = n[state.plat] || state.plat.toUpperCase();
    } else if (state.view === 'recent') {
      title = tr('recent');
      emptyMsg = 'You haven’t launched any games yet. Hit Play on any title and it will appear here.';
    } else if (state.view === 'favorite' || state.view === 'saved') {
      title = tr('favorite');
      emptyMsg = 'No favorite games yet. Tap + Save on any game to pin it here.';
    } else if (state.f.newOnly) {
      title = tr('newLabel');
    }

    const filterBtns = [
      { k: 'phone', name: 'Works on Phone', n: GAMES.filter(g => g.phone).length },
      { k: 'mp', name: 'Multiplayer', n: GAMES.filter(g => g.mp).length },
      { k: 'own', name: 'Donut Originals', n: GAMES.filter(g => g.own).length },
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

    app.innerHTML = `<div class="wrap">
      <header class="head">
        <p class="kick">${esc(kick)}</p>
        <h1>${esc(title)}</h1>
      </header>

      <div class="controls-bar">
        <div class="sorts" role="group" aria-label="Sort">
          <button type="button" data-sort="played" aria-pressed="${state.sort === 'played'}">Most Played</button>
          <button type="button" data-sort="new" aria-pressed="${state.sort === 'new'}">Newest</button>
          <button type="button" data-sort="az" aria-pressed="${state.sort === 'az'}">A–Z</button>
          <button type="button" data-sort="rating" aria-pressed="${state.sort === 'rating'}">Top Rated</button>
        </div>
        <div class="fwrap">
          <button class="fpill${anyFilter ? ' on' : ''}" id="fpill" type="button" aria-haspopup="dialog" aria-expanded="false">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>
            <span>Filters</span>
          </button>
          <div class="fpop" id="fpop" role="dialog" aria-label="Filter games" hidden>
            ${filterBtns.map(b => `<button class="fsw" type="button" role="switch" data-f="${b.k}" aria-checked="${!!state.f[b.k]}"><span>${b.name}<em>${b.n}</em></span><i aria-hidden="true"></i></button>`).join('')}
          </div>
        </div>
      </div>

      ${chipsHtml ? `<div class="vline">${chipsHtml}</div>` : ''}

      <div class="grid" id="all">
        ${pageSlice.length ? pageSlice.map((g, i) => renderCard(g, i < 10)).join('') : `<div class="tv-glass-card" style="grid-column:1/-1;text-align:center;padding:42px 24px"><p>${esc(emptyMsg)}</p><button type="button" class="tv-action-btn" id="reset-empty-view" style="margin-top:14px">Browse All Games</button></div>`}
      </div>
      ${pagerHtml}
    </div>`;

    const fpill = document.getElementById('fpill');
    const fpop = document.getElementById('fpop');
    if (fpill && fpop) {
      fpill.onclick = e => { e.stopPropagation(); const open = fpop.hidden; fpop.hidden = !open; fpill.setAttribute('aria-expanded', String(open)); };
      fpop.querySelectorAll('.fsw[data-f]').forEach(btn => {
        btn.onclick = () => { state.f[btn.dataset.f] = !state.f[btn.dataset.f]; state.page = 1; render(); };
      });
    }
    document.querySelectorAll('.vchip[data-off]').forEach(ch => {
      ch.onclick = () => { state.f[ch.dataset.off] = false; state.page = 1; render(); };
    });
    document.querySelectorAll('.sorts button[data-sort]').forEach(btn => {
      btn.onclick = () => { state.sort = btn.dataset.sort; state.page = 1; render(); };
    });
    document.getElementById('reset-empty-view')?.addEventListener('click', () => {
      state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
      navigate({ view: 'games', cat: '', plat: '', q: '', page: 1 });
    });
    document.querySelectorAll('#pager a[data-page]').forEach(a => {
      a.onclick = e => { e.preventDefault(); state.page = Number(a.dataset.page) || 1; render(); scrollTo({ top: 0, behavior: document.body.classList.contains('tv-mode') ? 'auto' : 'smooth' }); };
    });
  }

  function renderCategoriesView() {
    const hubs = (CATALOG?.hubList || []).filter(h => h.kind !== 'console');
    const seriesMap = new Map((CATALOG?.panel?.series || []).map(s => [s.slug, s]));
    app.innerHTML = `<div class="wrap">
      <header class="head"><p class="kick">Donut Games · Collections</p><h1>All Series &amp; Categories</h1></header>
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
      <header class="head"><p class="kick">Donut Games · Release Log</p><h1>Latest Game Updates</h1></header>
      <div class="tv-glass-card latest-updates">
        <ul>${list.map(u => `<li><time datetime="${esc(u.date)}">${esc(fmtDate(u.date))}</time> <a href="?game=${encodeURIComponent(u.slug)}" data-nav="game:${esc(u.slug)}">${esc(u.title)}</a> · ${esc(u.text)}</li>`).join('')}</ul>
      </div>
    </div>`;
  }

  /* ---- Network Warmup (Preconnect / DNS Prefetch) ---- */
  const warmedOrigins = new Set();
  function warmOrigin(rawUrl) {
    if (!rawUrl || !/^https?:/i.test(rawUrl)) return;
    let origin = '';
    try { origin = new URL(rawUrl).origin; } catch { return; }
    if (!origin || origin === location.origin || warmedOrigins.has(origin)) return;
    if (warmedOrigins.size > 36) return;
    warmedOrigins.add(origin);
    const dns = document.createElement('link');
    dns.rel = 'dns-prefetch';
    dns.href = origin;
    const pre = document.createElement('link');
    pre.rel = 'preconnect';
    pre.href = origin;
    pre.crossOrigin = 'anonymous';
    document.head.append(dns, pre);
  }

  /* ---- Game Player View ---- */
  const WRAPPER_HOSTS = /(?:^|\.)(play\.gamesportedtobrowser\.com|inxanitylabs\.com)$/i;
  const isWrapperHost = url => {
    try {
      const u = new URL(url);
      return WRAPPER_HOSTS.test(u.hostname);
    } catch {
      return false;
    }
  };

  function renderGameView(slug) {
    const g = BY_SLUG.get(slug);
    if (!g) {
      app.innerHTML = `<div class="wrap"><h1>Title Not Found</h1><a class="tv-action-btn" href="games.html" data-nav="home">Back Home</a></div>`;
      return;
    }

    const rawSources = (g.sources && g.sources.length) ? g.sources : [{ name: 'Donut Games', url: g.url, embed: g.embed !== false, mp: g.mp }];
    // Prefer explicitly English hosts and skip known foreign-only mirrors when alternatives exist.
    const english = rawSources.filter(s => !s.down && /\bEnglish\b/i.test(s.extra));
    const alternatives = rawSources.filter(s => !/\b(Spanish|Portuguese|Russian|Japanese|Chinese|French|German)\b/i.test(s.extra) || english.includes(s));
    const available = alternatives.some(s => !s.down) ? alternatives : rawSources;
    const preferred = english[0] || rawSources[g.defaultSource || 0];
    const sources = available.map(s => {
      if (isWrapperHost(s.url)) {
        return { ...s, embed: false, wrapperOnly: true, name: !s.name || s.name === 'Donut Player' ? 'Donut Games' : s.name };
      }
      return s;
    });
    let activeIdx = Math.max(0, available.indexOf(preferred));
    if (sources[activeIdx]?.down || sources[activeIdx]?.embed === false) {
      const directIdx = sources.findIndex(s => !s.down && s.embed !== false);
      if (directIdx >= 0) activeIdx = directIdx;
      else if (sources[activeIdx]?.down) {
        const liveIdx = sources.findIndex(s => !s.down);
        if (liveIdx >= 0) activeIdx = liveIdx;
      }
    }
    sources.slice(0, 2).forEach(s => { if (s?.url && !s.down) warmOrigin(s.url); });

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
          <li><a href="games/" data-nav="home">Home</a></li>
          <li><a href="?view=games" data-nav="view:games">Games</a></li>
          ${hubs[0] ? `<li><a href="?cat=${encodeURIComponent(hubs[0].slug)}" data-nav="cat:${esc(hubs[0].slug)}">${esc(hubs[0].link)}</a></li>` : ''}
          <li aria-current="page">${esc(g.title)}</li>
        </ol>
      </nav>

      <div class="gtop">
        <h1>${esc(g.title)}</h1>
        <p class="by">${g.by ? `${esc(g.by)} · ` : ''}${esc((g.tags || []).join(' · '))}${fmtPlays(g.plays) ? ` · ${esc(fmtPlays(g.plays))}` : ''}</p>
        <div class="rt ${pct >= 70 ? 'rt-pos' : ''}"><b>${label}</b> · ${pct}% liked (${dispTotal} votes)</div>
      </div>

      <div class="player-slot" id="game-player-slot">
        <div class="player" id="game-player-stage">
          <div class="player-fp-bar" id="player-fp-bar">
            <button type="button" id="fp-crop-btn" hidden>⚙ Options</button>
            <button type="button" class="fp-stop" id="fp-exit-game-btn">✕ Exit Game</button>
            <button type="button" class="fp-controls-toggle" id="fp-controls-toggle" aria-label="Hide game controls" aria-expanded="true" aria-controls="player-fp-bar"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
          </div>
          <div class="poster" id="player-poster">
            <img src="${esc(g.cover)}" alt="${esc(g.title)}" width="1280" height="720">
            <div class="player-play-overlay">
              <div>
                <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">
                  <button type="button" class="tv-btn-play" id="player-launch-btn">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                    <span>${esc(tr('playNow'))}</span>
                  </button>
                </div>
                <p style="margin:12px 0 0;color:rgba(255,255,255,0.78);font-size:13px">${sources[activeIdx]?.embed === false ? 'This host blocks embedding — opens in a new tab ↗' : 'Plays directly inside Donut Games'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="player-toolbar">
        <div class="player-sources" id="player-sources">
          ${sources.map((s, i) => `<button type="button" class="src-btn${i === activeIdx ? ' on' : ''}${s.down ? ' down' : ''}" data-src-idx="${i}" ${s.down ? 'disabled' : ''}>${esc(s.name || 'Donut Server ' + (i + 1))}${s.embed === false && !s.down ? ' ↗' : ''}</button>`).join('')}
        </div>
        <div class="player-sources">
          <button type="button" class="tv-action-btn" id="like-up-btn" aria-pressed="${vote === 1}">👍 Like</button>
          <button type="button" class="tv-action-btn" id="like-down-btn" aria-pressed="${vote === -1}">👎</button>
          <button type="button" class="tv-action-btn" id="save-game-btn" aria-pressed="${saved}">${saved ? '✓ Favorited' : '+ Favorite'}</button>
          <button type="button" class="tv-action-btn tv-btn-exit" id="exit-game-btn" hidden>✕ Exit Game</button>
          <button type="button" class="tv-action-btn" id="toggle-crop-btn" hidden>⚙ Host Options</button>
          <button type="button" class="tv-action-btn" id="open-tab-btn">Launch Window ↗</button>
          <button type="button" class="tv-action-btn" id="share-copy-btn">Share</button>
        </div>
      </div>
      <p class="player-deck-note">${g.phone ? "Touch controls supported." : "Keyboard or controller recommended."}</p>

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

    const posterHtml = `<div class="poster" id="player-poster">
      <img src="${esc(g.cover)}" alt="${esc(g.title)}" width="1280" height="720">
      <div class="player-play-overlay">
        <div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center">
            <button type="button" class="tv-btn-play" id="player-launch-btn">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
              <span>${esc(tr('playNow'))}</span>
            </button>
          </div>
          <p style="margin:12px 0 0;color:rgba(255,255,255,0.78);font-size:13px">${sources[activeIdx]?.embed === false ? 'This host blocks embedding — opens in a new tab ↗' : 'Plays directly inside Donut Games'}</p>
        </div>
      </div>
    </div>`;

    const bindPoster = () => {
      document.getElementById('player-launch-btn')?.addEventListener('click', e => { e.stopPropagation(); launchSource(activeIdx, false); });
      document.getElementById('player-poster')?.addEventListener('click', () => launchSource(activeIdx, false));
    };

    let cropObserver = null;
    let loadStageTimers = [];
    const clearLoadTimers = () => {
      loadStageTimers.forEach(clearTimeout);
      loadStageTimers = [];
    };
    const clearCrop = () => {
      clearLoadTimers();
      if (cropObserver) { cropObserver.disconnect(); cropObserver = null; }
      const cbtn = document.getElementById('toggle-crop-btn');
      const fpCrop = document.getElementById('fp-crop-btn');
      if (cbtn) { cbtn.hidden = true; cbtn.setAttribute('aria-pressed', 'false'); cbtn.textContent = '⚙ Host Options'; }
      if (fpCrop) fpCrop.hidden = true;
    };

    const stopGame = () => {
      gameSessionActive = false;
      clearCrop();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setFullPage(false);
      const stage = document.getElementById('game-player-stage');
      const fpBar = document.getElementById('player-fp-bar');
      if (!stage) return;
      stage.classList.remove('is-uncropped');
      stage.querySelector('.player-loading')?.remove();
      stage.querySelector('.player-crop-box')?.remove();
      stage.querySelector('iframe')?.remove();
      if (!stage.querySelector('#player-poster')) {
        stage.insertAdjacentHTML('beforeend', posterHtml);
        if (fpBar) stage.append(fpBar);
        bindPoster();
      }
      const exitBtn = document.getElementById('exit-game-btn');
      if (exitBtn) exitBtn.hidden = true;
    };

    const setFullPage = on => {
      const stage = document.getElementById('game-player-stage');
      if (!stage) return;
      if (on) {
        if (stage.parentElement !== document.body) document.body.append(stage);
        stage.classList.add('is-fullpage');
        const fpBar = document.getElementById('player-fp-bar');
        const fpToggle = document.getElementById('fp-controls-toggle');
        fpBar?.classList.remove('is-collapsed');
        fpToggle?.setAttribute('aria-expanded', 'true');
        fpToggle?.setAttribute('aria-label', 'Hide game controls');
        fpToggle?.querySelector('path')?.setAttribute('d', 'm9 18 6-6-6-6');
        document.body.classList.add('cg-lock', 'cg-fullpage');
      } else {
        exitFullPage(false);
      }
    };

    const launchSource = (idx, fullPage = false) => {
      if (!requirePlayerAccount()) return;
      const s = sources[idx];
      if (!s || !s.url || s.down) return;
      activeIdx = idx;
      recordPlay(g.slug);

      document.querySelectorAll('#player-sources .src-btn').forEach(b => b.classList.toggle('on', Number(b.dataset.srcIdx) === idx));
      if (fullPage) setFullPage(true);
      if (s.embed === false) {
        window.open(s.url, '_blank', 'noopener');
        showToast(`Launched ${g.title} via Donut Games`);
        return;
      }
      gameSessionActive = true;
      clearCrop();
      const stage = document.getElementById('game-player-stage');
      const fpBar = document.getElementById('player-fp-bar');
      stage.classList.remove('is-uncropped');
      stage.querySelector('#player-poster')?.remove();
      stage.querySelector('.player-loading')?.remove();
      stage.querySelector('.player-crop-box')?.remove();
      stage.querySelector('iframe')?.remove();

      const loadingEl = document.createElement('div');
      loadingEl.className = 'player-loading';
      loadingEl.innerHTML = `<div class="player-loading-inner">
        <div class="player-spin" aria-hidden="true"></div>
        <p class="player-loading-title">Launching ${esc(g.title)}…</p>
        <p class="player-loading-sub" id="player-loading-status">Connecting to Donut Games server…</p>
      </div>`;
      stage.append(loadingEl);
      const hideLoading = () => {
        clearLoadTimers();
        if (!loadingEl.isConnected) return;
        loadingEl.classList.add('is-hidden');
        setTimeout(() => loadingEl.remove(), 300);
      };
      loadStageTimers.push(setTimeout(() => {
        const st = document.getElementById('player-loading-status');
        if (st) st.textContent = 'Starting game engine…';
      }, 1800));
      loadStageTimers.push(setTimeout(hideLoading, 4500));

      const iframe = document.createElement('iframe');
      iframe.src = s.url;
      iframe.title = g.title;
      iframe.loading = 'eager';
      iframe.setAttribute('fetchpriority', 'high');
      iframe.allow = 'autoplay; gamepad; pointer-lock; cross-origin-isolated; keyboard-map *; accelerometer; gyroscope; clipboard-read; clipboard-write';
      if (s.noSandbox !== true) {
        // Block popup tabs and top-frame ad redirects natively on devices without ad blockers.
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-downloads allow-modals allow-orientation-lock');
      }
      if (!s.corpIsolated && window.crossOriginIsolated) {
        iframe.setAttribute('credentialless', '');
      }
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      iframe.addEventListener('load', hideLoading, { once: true });

      const cropTop = Number(s.cropTop || g.cropTop || 0);
      if (cropTop > 0) {
        iframe.className = 'player-crop-iframe';
        iframe.setAttribute('scrolling', 'no');
        const box = document.createElement('div');
        box.className = 'player-crop-box';
        const vp = document.createElement('div');
        vp.className = 'player-crop-viewport';
        vp.append(iframe);
        box.append(vp);
        stage.append(box);
        const fitCrop = () => {
          if (stage.classList.contains('is-uncropped')) return;
          const bw = stage.clientWidth || 662;
          const bh = stage.clientHeight || 372;
          const sc = Math.min(bw / 662.4, bh / 372.6);
          vp.style.width = `${Math.round(662.4 * sc)}px`;
          vp.style.height = `${Math.round(372.6 * sc)}px`;
          iframe.style.transform = `translate(${(-28.8 * sc).toFixed(2)}px, ${(-cropTop * sc).toFixed(2)}px) scale(${sc.toFixed(5)})`;
        };
        fitCrop();
        requestAnimationFrame(fitCrop);
        if (typeof ResizeObserver !== 'undefined') {
          cropObserver = new ResizeObserver(fitCrop);
          cropObserver.observe(stage);
        }
        const cbtn = document.getElementById('toggle-crop-btn');
        const fpCrop = document.getElementById('fp-crop-btn');
        if (cbtn) cbtn.hidden = false;
        if (fpCrop) fpCrop.hidden = false;
      } else {
        stage.append(iframe);
      }

      if (fpBar) stage.append(fpBar);
      const exitBtn = document.getElementById('exit-game-btn');
      if (exitBtn) exitBtn.hidden = false;
    };

    const toggleCropMode = () => {
      const stage = document.getElementById('game-player-stage');
      if (!stage) return;
      const uncropped = stage.classList.toggle('is-uncropped');
      const cbtn = document.getElementById('toggle-crop-btn');
      const fpCrop = document.getElementById('fp-crop-btn');
      if (cbtn) {
        cbtn.setAttribute('aria-pressed', uncropped ? 'true' : 'false');
        cbtn.textContent = uncropped ? '✕ Clean Screen' : '⚙ Host Options';
      }
      if (fpCrop) fpCrop.textContent = uncropped ? '✕ Clean Screen' : '⚙ Options';
      if (!uncropped) window.dispatchEvent(new Event('resize'));
    };
    document.getElementById('toggle-crop-btn').onclick = toggleCropMode;
    document.getElementById('fp-crop-btn').onclick = toggleCropMode;

    bindPoster();
    if (!sources.some(s => s.url && !s.down)) {
      document.querySelector('.player-play-overlay').textContent = 'Currently unavailable';
      document.querySelectorAll('#player-sources button, #open-tab-btn').forEach(btn => { btn.disabled = true; });
      document.getElementById('player-poster').style.pointerEvents = 'none';
    }
    document.getElementById('open-tab-btn').onclick = () => {
      if (requirePlayerAccount()) window.open(sources[activeIdx].url, '_blank', 'noopener');
    };
    document.querySelectorAll('#player-sources .src-btn:not(.down)').forEach(btn => { btn.onclick = () => launchSource(Number(btn.dataset.srcIdx)); });
    document.getElementById('fp-exit-game-btn').onclick = stopGame;
    document.getElementById('exit-game-btn').onclick = stopGame;
    document.getElementById('fp-controls-toggle').onclick = event => {
      event.stopPropagation();
      const bar = document.getElementById('player-fp-bar');
      const button = event.currentTarget;
      const collapsed = bar.classList.toggle('is-collapsed');
      button.setAttribute('aria-expanded', String(!collapsed));
      button.setAttribute('aria-label', collapsed ? 'Show game controls' : 'Hide game controls');
      button.innerHTML = collapsed
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
    };
    document.getElementById('save-game-btn').onclick = () => {
      const on = state.saved.includes(g.slug);
      state.saved = on ? state.saved.filter(x => x !== g.slug) : [g.slug, ...state.saved];
      writeJSON(K_SAVED, state.saved);
      pushGamesSyncToCloud();
      showToast(on ? `Removed ${g.title} from Favorite` : `Added ${g.title} to Favorite`);
      const saveBtn = document.getElementById('save-game-btn');
      if (saveBtn) {
        saveBtn.setAttribute('aria-pressed', String(!on));
        saveBtn.textContent = !on ? '✓ Favorited' : '+ Favorite';
      }
    };
    const updateRatingUI = () => {
      const curVote = state.likes[g.slug] || 0;
      const upBtn = document.getElementById('like-up-btn');
      const dnBtn = document.getElementById('like-down-btn');
      if (upBtn) upBtn.setAttribute('aria-pressed', String(curVote === 1));
      if (dnBtn) dnBtn.setAttribute('aria-pressed', String(curVote === -1));
      const newUp = (g.rating?.up || 42) + (curVote === 1 ? 1 : 0);
      const newTotal = (g.rating?.n || 50) + (curVote !== 0 ? 1 : 0);
      const newPct = Math.round((newUp / Math.max(1, newTotal)) * 100);
      const newLabel = newPct >= 85 ? 'Very Positive' : newPct >= 70 ? 'Mostly Positive' : 'Mixed';
      const rt = app.querySelector('.gtop .rt');
      if (rt) {
        rt.className = `rt ${newPct >= 70 ? 'rt-pos' : ''}`;
        rt.innerHTML = `<b>${newLabel}</b> · ${newPct}% liked (${newTotal} votes)`;
      }
    };
    const setVote = val => {
      state.likes[g.slug] = state.likes[g.slug] === val ? 0 : val;
      writeJSON(K_LIKES, state.likes);
      updateRatingUI();
    };
    document.getElementById('like-up-btn').onclick = () => setVote(1);
    document.getElementById('like-down-btn').onclick = () => setVote(-1);
    document.getElementById('share-copy-btn').onclick = async () => {
      try { await navigator.clipboard.writeText(location.href); showToast('Link copied to clipboard'); } catch { showToast('Copy link from address bar'); }
    };
  }

  function recordPlay(slug) {
    state.recent = [slug, ...state.recent.filter(x => x !== slug)].slice(0, 24);
    state.recentMeta = { ...(state.recentMeta || {}), [slug]: Date.now() };
    writeJSON(K_RECENT, state.recent);
    writeJSON(K_RECENT + '-meta', state.recentMeta);
    pushGamesSyncToCloud();
  }

  /* ---- Spotlight Search (Apple TV / Gemini Liquid Glass) ---- */
  const SPOT_FILTERS = ['All', 'Open World', 'FPS', 'Multiplayer', 'Sandbox', 'Action'];

  function starScore(g) {
    const up = g.rating?.up || 44;
    const total = Math.max(1, g.rating?.n || 50);
    const val = Math.min(4.9, Math.max(4.0, (up / total) * 5));
    return val.toFixed(1);
  }

  function renderSpotCard(g) {
    const primaryTag = (g.tags || [])[0] || (g.mp ? 'Multiplayer' : 'Game');
    const subParts = [g.by || '', primaryTag].filter(Boolean).join(' · ');
    return `<a class="hs-g" href="?game=${encodeURIComponent(g.slug)}" data-nav="game:${esc(g.slug)}">
      <img src="${esc(g.cover)}" alt="" width="104" height="60" loading="lazy">
      <div class="hs-g-info">
        <b>${esc(g.title)}</b>
        <small>${esc(subParts)}</small>
        <div class="hs-g-meta">
          <span class="hs-g-tag">${esc(primaryTag)}</span>
          <span class="hs-g-rate"><i>★</i>${starScore(g)}</span>
        </div>
      </div>
    </a>`;
  }

  function matchesSpotChip(g, tag) {
    if (!tag || tag === 'All') return true;
    const t = tag.toLowerCase();
    if (t === 'multiplayer') return !!g.mp || (g.tags || []).some(x => x.toLowerCase().includes('multiplayer'));
    return [...(g.tags || []), ...(g.kw || [])].some(x => String(x).toLowerCase().includes(t));
  }

  function renderSpotChips() {
    if (!spotChipsEl) return;
    spotChipsEl.innerHTML = SPOT_FILTERS.map(tag => `<button type="button" class="tv-spot-chip" role="tab" aria-selected="${state.spotTag === tag}" data-spot-chip="${esc(tag)}">${esc(tag)}</button>`).join('');
    spotChipsEl.querySelectorAll('[data-spot-chip]').forEach(btn => {
      btn.onclick = () => {
        state.spotTag = btn.dataset.spotChip || 'All';
        renderSpotChips();
        renderTopSearchPanel(searchInput.value);
      };
    });
  }

  function openSpotlight(initial = '') {
    spotlight.hidden = false;
    document.body.classList.add('cg-lock');
    searchInput.value = initial;
    state.spotTag = 'All';
    renderSpotChips();
    renderTopSearchPanel(initial);
    setTimeout(() => searchInput.focus(), 20);
  }
  function closeSpotlight() {
    spotlight.hidden = true;
    document.body.classList.remove('cg-lock');
  }
  function renderTopSearchPanel(q) {
    const s = q.trim();
    const trendIcon = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/></svg>';

    if (!s && state.spotTag === 'All') {
      const trending = HERO_SLUGS.map(sl => BY_SLUG.get(sl)).filter(Boolean);
      searchPanelTop.innerHTML = `<div class="hs-head-row">
          <h3 class="hs-head-title">${trendIcon}<span>Trending Now</span></h3>
          <button type="button" class="hs-see-all" id="hs-search-submit">See All →</button>
        </div>
        <div class="hs-games">${trending.map(renderSpotCard).join('')}</div>`;
      document.getElementById('hs-search-submit').onclick = () => {
        closeSpotlight();
        state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
        navigate({ view: 'games', q: '', page: 1 });
      };
      return;
    }

    const base = GAMES.filter(g => matchesSpotChip(g, state.spotTag) && (!s || matchesQuery(g, s)));
    const hits = (s ? sortGames(base) : base.slice().sort((a, b) => (b.plays || 0) - (a.plays || 0))).slice(0, 8);
    const matchingSeries = s ? (CATALOG?.panel?.series || []).filter(c => c.s.toLowerCase().includes(s.toLowerCase())).slice(0, 4) : [];
    const labelText = s ? `Top Hits (${base.length})` : `${state.spotTag} (${base.length})`;

    searchPanelTop.innerHTML = `<div class="hs-head-row">
        <h3 class="hs-head-title">${trendIcon}<span>${esc(labelText)}</span></h3>
        <button type="button" class="hs-see-all" id="hs-search-submit">See All →</button>
      </div>
      ${matchingSeries.length ? `<div class="hs-cats">${matchingSeries.map(c => `<a class="hs-cat" href="?cat=${encodeURIComponent(c.slug)}" data-nav="cat:${esc(c.slug)}">${esc(c.t)} <small>${c.n}</small></a>`).join('')}</div>` : ''}
      ${hits.length ? `<div class="hs-games">${hits.map(renderSpotCard).join('')}</div>` : '<p style="color:var(--dim);font-size:13px;margin:4px 0 0">No matching games found.</p>'}`;
    document.getElementById('hs-search-submit').onclick = () => {
      closeSpotlight();
      state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
      navigate({ view: 'games', q: s || (state.spotTag !== 'All' ? state.spotTag : ''), page: 1 });
    };
  }

  /* ---- Suggest Dialog ---- */
  function openSuggestModal() {
    document.querySelector('dialog.sg-dlg')?.remove();
    const d = document.createElement('dialog');
    d.className = 'sg-dlg';
    d.innerHTML = `<button type="button" class="sg-x" aria-label="Close">×</button>
      <form class="form" id="sform" novalidate>
        <h2>Suggest a Game</h2>
        <p class="sub">Share a playable browser game link to add it to Donut Games.</p>
        <label><span>Title</span><input name="game" required maxlength="120" placeholder="e.g. Half-Life Web Port"></label>
        <label><span>Play URL</span><input name="link" type="url" required maxlength="300" placeholder="https://..."></label>
        <label><span>Notes (optional)</span><textarea name="note" maxlength="600" placeholder="Controls, multiplayer support…"></textarea></label>
        <div style="display:flex;gap:10px;align-items:center"><button class="tv-btn-play" style="height:38px;font-size:13.5px" type="submit">Submit Suggestion</button><span id="smsg" style="font-size:13px;color:var(--red)"></span></div>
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
      showToast('Suggestion saved.');
      d.close();
    };
    d.showModal();
  }

  /* ---- Routing ---- */
  function readUrlState() {
    const p = new URLSearchParams(location.search);
    if (p.has('game')) { state.view = 'game'; state.game = p.get('game') || ''; }
    else if (p.has('cat')) { state.view = 'cat'; state.cat = p.get('cat') || ''; }
    else if (p.has('plat')) { state.view = 'plat'; state.plat = p.get('plat') || ''; }
    else if (p.has('view')) {
      const v = p.get('view') || 'home';
      state.view = v === 'list' ? 'home' : v === 'saved' ? 'favorite' : v;
    } else if (p.has('q') || p.get('cg') === 'new') {
      state.view = 'games';
    } else {
      state.view = 'home';
    }
    if (p.get('cg') === 'new') state.f.newOnly = true;
    else if (p.get('cg') === 'mp') { state.view = 'plat'; state.plat = 'mp'; }
    else if (p.get('cg') === 'recent') state.view = 'recent';
    state.q = p.get('q') || '';
    state.sort = p.get('sort') || 'played';
    state.page = Math.max(1, Number(p.get('page')) || 1);
  }

  function pushUrlState() {
    const p = new URLSearchParams();
    if (state.view === 'game' && state.game) p.set('game', state.game);
    else if (state.view === 'cat' && state.cat) p.set('cat', state.cat);
    else if (state.view === 'plat' && state.plat) p.set('plat', state.plat);
    else if (state.view !== 'home') p.set('view', state.view);
    if (state.f.newOnly) p.set('cg', 'new');
    if (state.q.trim()) p.set('q', state.q.trim());
    if (state.sort && state.sort !== 'played') p.set('sort', state.sort);
    if (state.page > 1) p.set('page', String(state.page));
    const qs = p.toString();
    history.pushState({}, '', location.pathname + (qs ? '?' + qs : ''));
  }

  function resetToHome() {
    gameSessionActive = false;
    state.view = 'home'; state.cat = ''; state.plat = ''; state.game = ''; state.q = ''; state.sort = 'played'; state.page = 1;
    state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
    pushUrlState(); render(); scrollTo({ top: 0, behavior: document.body.classList.contains('tv-mode') ? 'auto' : 'smooth' });
  }

  function navigate(patch) {
    if ((patch.view && patch.view !== 'game') || (patch.game && patch.game !== state.game)) {
      gameSessionActive = false;
    }
    Object.assign(state, patch);
    if (patch.view && patch.view !== 'games') state.f.newOnly = false;
    pushUrlState(); render(); scrollTo({ top: 0, behavior: document.body.classList.contains('tv-mode') ? 'auto' : 'smooth' });
  }

  const getSignedInUser = () => window.DonutAccount?.getUser?.() || null;

  function requirePlayerAccount() {
    if (getSignedInUser()) return true;
    window.DonutAccount?.open?.('signin');
    return false;
  }

  function exitFullPage(destroyOrphan = false) {
    const stage = document.getElementById('game-player-stage');
    const slot = document.getElementById('game-player-slot');
    if (stage) {
      stage.classList.remove('is-fullpage');
      if (slot && stage.parentElement !== slot) slot.append(stage);
      else if (destroyOrphan && stage.parentElement === document.body) stage.remove();
    }
    document.body.classList.remove('cg-lock', 'cg-fullpage');
  }

  function render() {
    if (!CATALOG) return;
    exitFullPage(true);
    stopHeroTimer();
    syncNavPill(false);
    swapContent(() => {
      if (state.view === 'game') renderGameView(state.game);
      else if (state.view === 'categories') renderCategoriesView();
      else if (state.view === 'changelog') renderChangelogView();
      else if (state.view === 'home') renderHomeView();
      else renderCatalogView();
    });
  }

  function wireShell() {
    const handleTabClick = e => {
      const btn = e.target.closest('button[data-pill-tab]');
      if (!btn) return;
      const tab = btn.dataset.pillTab;
      if (tab === 'home') resetToHome();
      else if (tab === 'games') {
        state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
        navigate({ view: 'games', cat: '', plat: '', q: '', page: 1 });
      } else if (tab === 'recent') navigate({ view: 'recent', cat: '', plat: '', q: '', page: 1 });
      else if (tab === 'favorite') navigate({ view: 'favorite', cat: '', plat: '', q: '', page: 1 });
    };
    navPills?.addEventListener('click', handleTabClick);
    mobileNavPills?.addEventListener('click', handleTabClick);

    document.addEventListener('click', e => {
      const authBtn = e.target.closest('[data-donut-account]');
      if (authBtn) {
        const mode = authBtn.dataset.donutAccount === 'signin' ? 'signin' : 'create';
        window.DonutAccount?.open?.(mode);
        return;
      }

      const card = e.target.closest('a.card[data-slug]');
      if (card) { e.preventDefault(); closeSpotlight(); navigate({ view: 'game', game: card.dataset.slug, page: 1 }); return; }

      const navLink = e.target.closest('[data-nav]');
      if (navLink) {
        e.preventDefault(); closeSpotlight();
        const spec = navLink.dataset.nav;
        if (spec === 'home') { resetToHome(); return; }
        const [k, v] = spec.split(':');
        if (k === 'cat') navigate({ view: 'cat', cat: v, plat: '', q: '', page: 1 });
        else if (k === 'plat') navigate({ view: 'plat', plat: v, cat: '', q: '', page: 1 });
        else if (k === 'view') navigate({ view: v === 'saved' ? 'favorite' : v, cat: '', plat: '', q: '', page: 1 });
        else if (k === 'game') navigate({ view: 'game', game: v });
        else if (k === 'sort') navigate({ view: 'games', sort: v, page: 1 });
        return;
      }

      if (!e.target.closest('.fwrap')) {
        const pop = document.getElementById('fpop');
        if (pop && !pop.hidden) { pop.hidden = true; document.getElementById('fpill')?.setAttribute('aria-expanded', 'false'); }
      }
    });

    document.addEventListener('pointerenter', e => {
      const card = e.target?.closest?.('a.card[data-slug], a.hs-g[data-nav^="game:"], a[data-nav^="game:"]');
      const slug = card?.dataset?.slug || (card?.dataset?.nav?.startsWith('game:') ? card.dataset.nav.slice(5) : '');
      if (slug) {
        const g = BY_SLUG.get(slug);
        if (g?.url && g?.embed !== false) warmOrigin(g.url);
      }
    }, true);

    document.getElementById('brand-home').addEventListener('click', e => { e.preventDefault(); resetToHome(); });
    openSearchBtn.addEventListener('click', () => openSpotlight(state.q));
    closeSpotlightBtn.addEventListener('click', closeSpotlight);
    spotlight.addEventListener('click', e => { if (e.target === spotlight) closeSpotlight(); });
    searchInput.addEventListener('input', () => renderTopSearchPanel(searchInput.value));
    searchForm.addEventListener('submit', e => {
      e.preventDefault();
      const q = searchInput.value.trim() || (state.spotTag !== 'All' ? state.spotTag : '');
      closeSpotlight();
      state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
      navigate({ view: 'games', q, page: 1 });
    });

    document.getElementById('footer-suggest-link')?.addEventListener('click', e => { e.preventDefault(); openSuggestModal(); });
    document.getElementById('footLogoBtn')?.addEventListener('click', e => { e.preventDefault(); navigate({ view: 'home', page: 1 }); });

    if (toTopBtn) {
      toTopBtn.hidden = false;
      const syncTop = () => toTopBtn.classList.toggle('on', scrollY > innerHeight * 0.6);
      addEventListener('scroll', syncTop, { passive: true }); syncTop();
      toTopBtn.onclick = () => scrollTo({ top: 0, behavior: document.body.classList.contains('tv-mode') ? 'auto' : 'smooth' });
    }
    addEventListener('resize', () => syncNavPill(true), { passive: true });
    addEventListener('popstate', () => {
      const prevView = state.view;
      const prevGame = state.game;
      readUrlState();
      if (gameSessionActive && state.view === prevView && state.game === prevGame) return;
      gameSessionActive = false;
      render();
    });
    addEventListener('donut-account-change', () => {
      trackGamesActive();
      applySyncedGamesState();
      if (!gameSessionActive && !document.getElementById('game-player-stage')?.querySelector('iframe')) render();
    });
    addEventListener('donut-account-menu', e => {
      const action = e?.detail?.action;
      if (action === 'games:favorite') navigate({ view: 'favorite', cat: '', plat: '', q: '', page: 1 });
      else if (action === 'games:recent') navigate({ view: 'recent', cat: '', plat: '', q: '', page: 1 });
      else if (action === 'games:browse') {
        state.f = { phone: false, mp: false, own: false, pad: false, newOnly: false };
        navigate({ view: 'games', cat: '', plat: '', q: '', page: 1 });
      }
    });
    addEventListener('donut-preferences-change', () => {
      if (applySyncedGamesState() && !gameSessionActive && !document.getElementById('game-player-stage')?.querySelector('iframe')) {
        render();
      }
    });

    /* ---- Smart TV / Remote D-Pad Navigation ---- */
    const FORCE_TV_PARAM = /[?&]app=tv(?:&|$)/i.test(location.search);
    const TV_UA_RX = /Web0S|webOS|NetCast|Tizen|SMART-TV|SmartTV|Android.*TV|BRAVIA|AFT[A-Z0-9]|MIBOX|SHIELD|GoogleTV|Hisense|VIDAA|Viera|Opera TV|HbbTV|AppleTV|Xbox|PlayStation/i;
    let tvMode = TV_UA_RX.test(navigator.userAgent || '') || FORCE_TV_PARAM;
    if (tvMode) {
      document.documentElement.classList.add('tv-mode');
      document.body.classList.add('tv-mode');
    }
    try { window.tizen?.tvinputdevice?.registerKeyBatch?.(['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop']); } catch {}

    const tvCandidates = () => {
      const roots = !spotlight.hidden ? [spotlight] : [document.querySelector('.tv-header'), app, document.getElementById('site-footer')];
      const out = [];
      for (const root of roots) {
        if (!root || root.hidden) continue;
        for (const el of root.querySelectorAll('a[href], button:not(:disabled), input:not([type="hidden"]):not(:disabled), [tabindex="0"]')) {
          if (el.closest('[hidden]') || el.classList.contains('tv-rail-btn')) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 4 || r.height < 4) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || cs.display === 'none') continue;
          out.push({ el, r, cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
        }
      }
      return out;
    };

    const focusTvEl = el => {
      el.focus({ preventScroll: true });
      const rail = el.closest('.tv-rail');
      if (rail) {
        const rr = rail.getBoundingClientRect();
        const er = el.getBoundingClientRect();
        rail.scrollLeft += (er.left + er.width / 2) - (rr.left + rr.width / 2);
      }
      el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
      if (window.scrollX) window.scrollTo(0, window.scrollY);
    };

    const moveTvFocus = dir => {
      if (!tvMode) {
        tvMode = true;
        document.documentElement.classList.add('tv-mode');
        document.body.classList.add('tv-mode');
      }
      const items = tvCandidates();
      if (!items.length) return false;
      const cur = document.activeElement;
      const curItem = items.find(i => i.el === cur);
      if (!curItem) {
        const first = items.find(i => i.el.matches('#player-launch-btn, .tv-btn-play, .tv-card, .tv-tab')) || items[0];
        focusTvEl(first.el);
        return true;
      }
      let best = null, bestScore = Infinity;
      for (const item of items) {
        if (item.el === cur) continue;
        const dx = item.cx - curItem.cx, dy = item.cy - curItem.cy;
        let primary = 0, cross = 0;
        if (dir === 'ArrowRight') { if (dx <= 6) continue; primary = dx; cross = Math.abs(dy); }
        else if (dir === 'ArrowLeft') { if (dx >= -6) continue; primary = -dx; cross = Math.abs(dy); }
        else if (dir === 'ArrowDown') { if (dy <= 6) continue; primary = dy; cross = Math.abs(dx); }
        else if (dir === 'ArrowUp') { if (dy >= -6) continue; primary = -dy; cross = Math.abs(dx); }
        const overlapX = Math.min(curItem.r.right, item.r.right) - Math.max(curItem.r.left, item.r.left);
        const overlapY = Math.min(curItem.r.bottom, item.r.bottom) - Math.max(curItem.r.top, item.r.top);
        const aligned = (dir === 'ArrowLeft' || dir === 'ArrowRight') ? overlapY > 0 : overlapX > 0;
        const score = primary + cross * (aligned ? 0.6 : 2.6);
        if (score < bestScore) { bestScore = score; best = item; }
      }
      if (best) {
        focusTvEl(best.el);
        return true;
      }
      return false;
    };

    addEventListener('pointerdown', () => {
      if (!FORCE_TV_PARAM && !TV_UA_RX.test(navigator.userAgent || '') && tvMode) {
        tvMode = false;
        document.documentElement.classList.remove('tv-mode');
        document.body.classList.remove('tv-mode');
      }
    }, { passive: true });

    // rAF-coalesced Smart TV remote scroll wheel support across Donut Games
    let dgWheelRaf = 0;
    let dgWheelPending = 0;
    window.addEventListener('wheel', e => {
      if (!tvMode) return;
      const raw = e.deltaY || 0;
      if (!raw) return;
      const px = e.deltaMode === 1 ? raw * 36 : e.deltaMode === 2 ? raw * window.innerHeight * 0.8 : raw;
      const dy = Math.abs(px) < 48 ? Math.sign(px) * 140 : px * 1.45;
      if (e.target?.closest?.('.player iframe')) return;
      dgWheelPending += dy;
      if (!dgWheelRaf) {
        dgWheelRaf = requestAnimationFrame(() => {
          const y = dgWheelPending;
          dgWheelPending = 0;
          dgWheelRaf = 0;
          window.scrollBy(0, y);
        });
      }
    }, { passive: true, capture: true });

    addEventListener('keydown', e => {
      const ae = document.activeElement;
      const tag = (ae?.tagName || '').toUpperCase();
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';
      const kc = e.keyCode || 0;

      // Back / Return keys across Web, Android TV, LG webOS (461), Samsung Tizen (10009)
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || kc === 461 || kc === 10009 || (e.key === 'Backspace' && !inInput && tag !== 'IFRAME')) {
        const st = document.getElementById('game-player-stage');
        if (document.fullscreenElement) { e.preventDefault(); document.exitFullscreen().catch(() => {}); return; }
        if (st?.classList.contains('is-fullpage')) { e.preventDefault(); exitFullPage(false); return; }
        if (!spotlight.hidden) { e.preventDefault(); closeSpotlight(); return; }
        const exitBtn = document.getElementById('exit-game-btn');
        if (exitBtn && !exitBtn.hidden) { e.preventDefault(); exitBtn.click(); return; }
        if (state.view === 'game') { e.preventDefault(); navigate({ view: 'games', page: 1 }); return; }
        return;
      }

      // Let running game iframes own directional arrows once user clicks/focuses inside the game
      if (tag === 'IFRAME') return;

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (inInput && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
        if (moveTvFocus(e.key)) e.preventDefault();
      }
    });
  }

  async function init() {
    if ('serviceWorker' in navigator && /^https?:$/i.test(location.protocol) && location.pathname.includes('/games')) {
      const COI_KEY = 'dg_coi_reloaded_v2';
      if (window.crossOriginIsolated) {
        try { sessionStorage.removeItem(COI_KEY); } catch {}
      }
      const reloadForCoiOnce = () => {
        if (window.crossOriginIsolated || gameSessionActive) return;
        if (document.getElementById('game-player-stage')?.querySelector('iframe')) return;
        try {
          if (sessionStorage.getItem(COI_KEY) === '1') return;
          sessionStorage.setItem(COI_KEY, '1');
        } catch { return; }
        location.reload();
      };
      navigator.serviceWorker.getRegistrations().then(regs => {
        for (const r of regs) {
          const scriptUrl = r.active?.scriptURL || r.installing?.scriptURL || r.waiting?.scriptURL || '';
          if (/\/games-sw\.js/i.test(scriptUrl)) {
            r.unregister().catch(() => {});
          }
        }
      }).catch(() => {});
      try {
        const swUrl = new URL('games-coi-sw.js?v=2', document.baseURI).href;
        const swScope = new URL('games/', document.baseURI).pathname;
        if (!window.crossOriginIsolated) {
          navigator.serviceWorker.addEventListener('controllerchange', reloadForCoiOnce, { once: true });
        }
        navigator.serviceWorker.register(swUrl, { scope: swScope }).then(reg => {
          if (!window.crossOriginIsolated && reg.active && !navigator.serviceWorker.controller) {
            reloadForCoiOnce();
          }
        }).catch(() => {});
      } catch {}
    }
    readUrlState();
    wireShell();
    syncNavPill(true);
    app.innerHTML = '<div class="wrap"><div style="padding:80px 0;color:var(--dim);text-align:center">Loading Donut Games…</div></div>';
    try {
      const res = await fetch('games-catalog.json?v=30');
      CATALOG = await res.json();
      GAMES = CATALOG.games || [];
      BY_SLUG = new Map(GAMES.map(g => [g.slug, g]));
      trackGamesActive();
      applySyncedGamesState();
      render();
      requestAnimationFrame(() => syncNavPill(false));
    } catch {
      app.innerHTML = '<div class="wrap"><div class="tv-glass-card" style="text-align:center"><p>Could not load Donut Games catalog. Refresh to retry.</p></div></div>';
    }
  }

  init();
})();
