/* =============================================================
   恋爱积分簿 — App Logic
   ServiceNow backend (Scripted REST API) + localStorage fallback
   ============================================================= */

function togglePw(id, btn) {
  const inp = document.getElementById(id);
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  btn.textContent = show ? '🙈' : '👁';
}

const App = (() => {

  /* ── Config ── */
  const SN_API_PATH = '/api/x_887486_love_app/love_score';
  const SN_INSTANCE = 'dev405150.service-now.com';
  /* ── Maintenance mode ──
     Flip `on` to true to close the app while work is in progress: the login
     form is replaced by a notice, and a saved session will NOT auto-resume
     (otherwise whoever is already signed in keeps using a half-updated app).
     Local Demo stays reachable so you can still preview your own changes. */
  // Bypass: open the app with ?dev=1 once and this device remembers it, so you
  // can keep testing the real login while everyone else sees the notice.
  // Clear it with ?dev=0. Good enough for a two-person private app — it is a
  // convenience gate, not a security boundary.
  const _maintBypass = (() => {
    try {
      const q = new URLSearchParams(location.search).get('dev');
      if (q === '1') localStorage.setItem('maint_bypass', '1');
      if (q === '0') localStorage.removeItem('maint_bypass');
      return localStorage.getItem('maint_bypass') === '1';
    } catch { return false; }
  })();

  const MAINTENANCE = {
    on: false,
    title: '系统升级中 🛠️',
    message: '我们正在给小窝加新东西<br>暂时先不能登录哦 💕',
    sub: '很快就好，等一下再来看看吧',
  };

  const APP_VERSION = 'v2026.12.26-119';  // bump on each deploy — shown in ⚙️设置 + console
  const APP_BUILT = '2026-12-26 20:13';   // when this version went live, Singapore time — bump WITH APP_VERSION (设置 shows it)
  // which version this is, as people say it: 'v-100', and when it went live: '11月29日 10:30'
  const appVer = () => { const n = (APP_VERSION.match(/-(\d+)$/) || [])[1], m = /^\d{4}-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(APP_BUILT); return { n: n ? 'v-' + n : APP_VERSION, when: m ? `${+m[1]}月${+m[2]}日 ${m[3]}` : '' }; };

  /* ── Theme (light / dark / follow device) ──
     Device-local preference in localStorage — deliberately NOT synced to SN,
     each partner picks their own. index.html stamps the theme pre-paint;
     these keep it in sync afterwards (incl. live OS changes in auto mode). */
  const THEME_KEY = 'theme_mode';   // 'time' | 'auto' | 'light' | 'dark'
  const themeMode = () => localStorage.getItem(THEME_KEY) || 'time';
  // 新外观 (ui3d, §7.31): per phone like the theme. Declared up here because the
  // render hooks read it and some renders run at module load, before the block.
  const LOOK_KEY = 'look';           // 'classic' | 'ui3d'
  const _u3d = { on: false, counted: false, daysTarget: '', last: {}, held: false, tilting: null };

  /* Time of day comes from the DEVICE clock and nothing else. A server-side
     "it is night now" would be wrong for hours every day — the ServiceNow
     instance runs behind UTC+8 (§2), and it would also be wrong for whichever
     partner is travelling. So there is no scheduled job anywhere: the phone
     already knows, and it re-reads on open plus once a minute while open. */
  const PERIODS = [
    { id:'morning', from:6,  name:'早晨', emoji:'🌅', hi:'早安' },
    { id:'day',     from:11, name:'白天', emoji:'🌤', hi:'午安' },
    { id:'dusk',    from:17, name:'黄昏', emoji:'🌇', hi:'傍晚好' },
    { id:'night',   from:19, name:'夜晚', emoji:'🌙', hi:'晚安' },
  ];
  // Takes a date so the boundaries are testable without waiting for 6pm.
  function periodOf(d) {
    const h = (d || new Date()).getHours();
    if (h < PERIODS[0].from) return PERIODS[PERIODS.length - 1];  // 00:00–05:59 is still night
    let best = PERIODS[0];
    for (const p of PERIODS) if (h >= p.from) best = p;
    return best;
  }

  /* ── The moon is the real moon ──────────────────────────────────────────
     Its shape follows the actual lunar cycle, so it is a full circle on
     农历十五 (which is what 中秋 IS) and invisible on 初一. Computed from the
     mean synodic month rather than a lookup table, so unlike LUNAR it never
     runs out of years. Verified against the 农历 dates the app already knows:
     春节 = 初一 (new), 端午 = 初五, 中秋 = 十五 (full).                       */
  const SYNODIC   = 29.530588853;                       // mean lunar month, days
  const NEW_MOON0 = Date.UTC(2000, 0, 6, 18, 14);       // a known new moon

  function moonInfo(d) {
    const days = ((d || new Date()).getTime() - NEW_MOON0) / 86400000;
    let age = days % SYNODIC;
    if (age < 0) age += SYNODIC;                        // dates before 2000
    const phase = age / SYNODIC;                        // 0 new · 0.5 full · 1 new
    return {
      age,
      phase,
      lunarDay: Math.floor(age) + 1,                    // 农历几号 (1–30)
      illum: (1 - Math.cos(2 * Math.PI * phase)) / 2,   // 0 dark … 1 full
      name: age < 1.5 ? '新月' : age < 6.5 ? '娥眉月' : age < 9.5 ? '上弦月'
          : age < 13.5 ? '盈凸月' : age < 16.5 ? '满月' : age < 20.5 ? '亏凸月'
          : age < 23.5 ? '下弦月' : age < 28.5 ? '残月' : '新月',
    };
  }

  // Lit area as one path: a half-disc plus the terminator ellipse. Past full
  // the whole thing mirrors, because a zero-width terminator can't tell a
  // waxing half-moon from a waning one on its own.
  function moonSvg(d) {
    const m = moonInfo(d);
    const R = 34, C = 40;
    const waning = m.phase > 0.5;
    const k  = Math.cos(2 * Math.PI * (waning ? 1 - m.phase : m.phase));
    const rx = Math.abs(k) * R;
    const lit = `M ${C},${C - R} A ${R},${R} 0 0 1 ${C},${C + R}`
              // sweep 0 retraces the lit edge (new moon, nothing lit); sweep 1
              // carries the terminator round the far side (full moon, all lit).
              + ` A ${rx.toFixed(2)},${R} 0 0 ${k > 0 ? 0 : 1} ${C},${C - R} Z`;
    return `<svg viewBox="0 0 80 80" class="moon-svg" aria-hidden="true">
      <circle cx="${C}" cy="${C}" r="${R}" fill="rgba(226,232,246,0.10)"/>
      <g${waning ? ` transform="translate(80,0) scale(-1,1)"` : ''}>
        <path d="${lit}" fill="#F2ECD6"/>
        <circle cx="${C - 9}" cy="${C - 7}" r="4.5" fill="#DED6BC" opacity="0.55"/>
        <circle cx="${C + 6}" cy="${C + 8}" r="6"   fill="#DED6BC" opacity="0.4"/>
        <circle cx="${C + 2}" cy="${C - 13}" r="3"  fill="#DED6BC" opacity="0.45"/>
      </g></svg>`;
  }

  function renderMoon() {
    const el = document.querySelector('.sky-bg .moon');
    if (!el) return;
    const m = moonInfo();
    el.innerHTML = moonSvg();
    el.title = `${m.name} · 农历${m.lunarDay}`;
    // Full moon sits bigger and glows harder — 中秋 should feel like an event.
    el.style.setProperty('--moon-glow', (0.18 + m.illum * 0.5).toFixed(2));
    el.style.setProperty('--moon-size', (46 + m.illum * 16).toFixed(0) + 'px');
  }

  /* ── Real local weather ─────────────────────────────────────────────────
     If it is raining outside, it rains in the app. Two deliberate choices:

     · Location comes from the DEVICE TIMEZONE, not GPS. No permission prompt
       for a decoration, nothing personal leaves the phone, and it still
       follows you if you travel (the phone's zone changes with you).
     · Everything fails silent. Offline, blocked, or an API change just leaves
       the app looking exactly as it does today — weather is a garnish and
       must never be able to break the screen.                              */
  const WEATHER_KEY = 'weather_cache';
  const WEATHER_TTL = 20 * 60 * 1000;          // don't re-ask on every open
  const TZ_COORDS = {
    'Asia/Singapore':[1.35,103.82],   'Asia/Kuala_Lumpur':[3.14,101.69],
    'Asia/Hong_Kong':[22.32,114.17],  'Asia/Taipei':[25.03,121.57],
    'Asia/Shanghai':[31.23,121.47],   'Asia/Tokyo':[35.68,139.65],
    'Asia/Seoul':[37.57,126.98],      'Asia/Bangkok':[13.76,100.50],
    'Asia/Jakarta':[-6.21,106.85],    'Asia/Manila':[14.60,120.98],
    'Australia/Sydney':[-33.87,151.21],'Europe/London':[51.51,-0.13],
    'America/New_York':[40.71,-74.01],'America/Los_Angeles':[34.05,-118.24],
  };
  const DEFAULT_COORDS = TZ_COORDS['Asia/Singapore'];

  /* Where the weather comes from is the user's call:
       city    – from the device timezone. No permission prompt, but a city
                 coordinate cannot tell whether it is raining at YOUR window.
                 Singapore showers are hyper-local: pouring in one district and
                 dry two streets away, which reads as "why is it raining in the
                 app when it is not raining here".
       precise – real coordinates, asks once. Accurate to your actual block.
       off     – no weather layer at all.                                    */
  const WX_MODE_KEY = 'weather_mode';
  const wxMode = () => localStorage.getItem(WX_MODE_KEY) || 'city';
  let _preciseCoords = null;

  async function preciseCoords() {
    if (_preciseCoords) return _preciseCoords;
    try {
      const c = JSON.parse(localStorage.getItem('wx_coords') || 'null');
      if (c && Date.now() - c.at < 7 * 86400000) return (_preciseCoords = [c.lat, c.lon]);
    } catch {}
    if (!navigator.geolocation) return null;
    return new Promise(resolve => {
      navigator.geolocation.getCurrentPosition(
        pos => {
          const lat = +pos.coords.latitude.toFixed(2), lon = +pos.coords.longitude.toFixed(2);
          // Two decimals ≈ 1km. Enough for weather, and deliberately not a
          // precise home address sitting in localStorage.
          try { localStorage.setItem('wx_coords', JSON.stringify({ lat, lon, at: Date.now() })); } catch {}
          resolve(_preciseCoords = [lat, lon]);
        },
        () => resolve(null),                       // refused or unavailable
        { timeout: 8000, maximumAge: 6 * 3600000 });
    });
  }

  async function setWeatherMode(mode) {
    localStorage.setItem(WX_MODE_KEY, mode);
    localStorage.removeItem(WEATHER_KEY);          // don't show a stale reading
    if (mode === 'off') {
      applyWeather('');
      showToast('☁️ 已关闭天气');
      return;
    }
    if (mode === 'precise') {
      showToast('📍 正在取位置…');
      const c = await preciseCoords();
      if (!c) {
        localStorage.setItem(WX_MODE_KEY, 'city');
        showToast('拿不到位置，先用城市天气');
      }
    }
    const kind = await refreshWeather();
    showToast(kind ? `${wxIcon(kind, _wxDay)} ${WX_LABEL[kind] || ''}` : '天气暂时取不到');
  }

  function guessCoords() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return TZ_COORDS[tz] || DEFAULT_COORDS;
    } catch { return DEFAULT_COORDS; }
  }

  /* WMO code → the handful of moods we draw, gated on how much water is
     ACTUALLY falling.

     The code alone is far too eager. Measured live: 市中心 reported code 53
     with 0.2mm, 榜鹅 and 樟宜 code 51 with 0.1mm — light drizzle you would not
     even call rain — and the app drew a full downpour for all of them. 0.3mm/h
     is roughly "you would notice it on your face"; below that it is overcast,
     not rain. Thunder and snow still trust the code, because you do not need
     a millimetre threshold to know it is thundering.                        */
  const RAIN_MM = 0.3;
  function weatherKind(code, precip) {
    const c = Number(code);
    if (!Number.isFinite(c)) return '';
    if (c >= 95) return 'thunder';
    if (c >= 85) return 'snow';
    if (c >= 71 && c <= 77) return 'snow';
    const wet = Number(precip);
    const wetKnown = Number.isFinite(wet);
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) {
      // No reading at all → fall back to trusting the code.
      if (!wetKnown || wet >= RAIN_MM) return 'rain';
      return 'cloudy';                    // drizzle that is not really falling
    }
    if (c >= 45 && c <= 48) return 'fog';
    if (c >= 1)  return 'cloudy';
    return 'clear';
  }

  let _wxKind = '';
  function applyWeather(kind) {
    _wxKind = kind || '';
    const root = document.documentElement;
    if (kind) root.dataset.weather = kind; else delete root.dataset.weather;
    const sky = document.querySelector('.sky-bg');
    if (!sky) return;
    sky.querySelectorAll('.wx-drop').forEach(e => e.remove());
    try { renderRoomWeather(); } catch (e) {}
    try { renderPartnerWeather(); } catch (e) {}
    if (kind !== 'rain' && kind !== 'thunder' && kind !== 'snow') return;
    const snow = kind === 'snow';
    let html = '';
    for (let i = 0; i < (snow ? 22 : 34); i++) {
      // --d is unitless and applied as a NEGATIVE delay, so every drop starts
      // already part-way down. With positive delays the first seconds of rain
      // were an empty sky — you'd open the app and see nothing falling.
      html += `<span class="wx-drop${snow ? ' snow' : ''}" style="--x:${(i * 97) % 100}%;` +
              `--d:${((i * 37) % 40) / 10};--t:${(snow ? 5 : 0.9) + ((i * 13) % 7) / 10}s;` +
              `--o:${0.45 + ((i * 7) % 5) / 10}"></span>`;
    }
    sky.insertAdjacentHTML('beforeend', html);
  }

  const WX_LABEL = { clear:'晴', cloudy:'多云', rain:'下雨', thunder:'雷雨',
                     snow:'下雪', fog:'有雾' };
  const WX_ICON  = { clear:'☀️', cloudy:'☁️', rain:'🌧', thunder:'⛈',
                     snow:'❄️', fog:'🌫' };
  /* A weather condition is not a time of day — same trap as 夏's ☀️ particle
     (§7.23). At 23:15 the card read 「你这边 ☀️ 晴」 while the whole app was in
     its night palette. 晴 is still the right WORD at night (Chinese forecasts
     say 晴 around the clock), so only the icon changes. Rain, fog, snow and
     thunder read fine in the dark and are deliberately left alone; a cloud on
     its own is time-neutral too, but a moon behind it says night far better. */
  const WX_ICON_NIGHT = { clear:'🌙', cloudy:'☁️' };
  function wxIcon(kind, day) {
    if (day === false || day === 0) return WX_ICON_NIGHT[kind] || WX_ICON[kind] || '🌤';
    return WX_ICON[kind] || '🌤';
  }
  // Open-Meteo reports is_day for the queried point, which beats guessing from
  // a clock — it accounts for the real sunrise/sunset at that latitude.
  let _wxDay = null;                       // null = unknown, fall back to hours
  const _dayByHour = (h) => !(h >= 19 || h < 6);
  const WX_STALE = 3 * 60 * 60 * 1000;      // older than this = they're not around

  // Each partner writes ONLY their own slot (u_wx_1 / u_wx_2), so two phones
  // updating at once can never overwrite each other. Hour travels with it so
  // the card can say "21:00 那边在下雨" even across time zones.
  // The first refreshWeather() runs at script load, BEFORE login — so
  // S.usingSN is still false and this used to just return, leaving the next
  // attempt 20 minutes away. Anyone using the app for less than that never
  // published anything and their partner saw nothing at all. Hold the reading
  // and flush it the moment a session exists.
  let _wxPending = '', _lastPublished = null;
  function publishWeather(kind) {
    if (kind) _wxPending = kind;
    if (!S.usingSN || !kind) return;
    _wxPending = '';
    // _me(), never S.activeChar: that is also the whose-points switch, and on the
    // partner it wrote this phone's weather into THEIR slot (tools/identity-test.js)
    const slot = _me() === 'char2' ? 'wx2' : 'wx1';
    // d = is it daylight THERE. Their hour alone would be a decent guess, but
    // it is wrong near the poles and around DST, and Open-Meteo already knows.
    const day = (_wxDay === null) ? _dayByHour(new Date().getHours()) : _wxDay;
    const payload = JSON.stringify({ k: kind, h: new Date().getHours(),
                                     at: Date.now(), d: day ? 1 : 0 });
    _lastPublished = { slot, payload };
    Data.saveConfig({ [slot]: payload }).catch(() => {});   // best effort, never blocks
  }

  // Called once the session is up (both login paths + a resumed session).
  function flushWeather() {
    if (!S.usingSN) return;
    noteUpdate();
    try { Live.sync(); } catch (e) {}   // a show that started before login can go live now
    if (_wxPending) publishWeather(_wxPending);
    else refreshWeather().catch(() => {});   // warm cache → publishes, no refetch
    try { renderPartnerWeather(); } catch (e) {}
  }

  // After an update reaches this phone, say so once: 「已更新到 v-100 · 11月29日 10:30」. A phone opening the app for
  // the first time only remembers the version, quietly. Per phone, like the 小窝's NEW badges.
  function noteUpdate(force) {   // force: this tab reloaded itself for the update (Upd), so it always says so
    let seen = null; try { seen = localStorage.getItem('app_seen_ver'); localStorage.setItem('app_seen_ver', APP_VERSION); } catch (e) { return; }
    if ((seen || force) && seen !== APP_VERSION) setTimeout(() => { const v = appVer(); showToast(`已更新到 ${v.n}${v.when ? ' · ' + v.when : ''}`); }, 1500);
  }

  /* ── 🔄 A new version reaches a phone that is already open (asked 2026-12-01: 「make sure everything is auto update
     and auto show without anything manual」, v-112) ──
     The loader in index.html runs only when the app opens, and a phone keeps it open for days: a home-screen app
     resumes, it does not reopen. So every deploy waited for someone to close the app, open it, tap the start page and
     type the password. Now:
     - CHECK when the app is looked at again and every 10 minutes while it is on screen: a HEAD for app.js's ETag (a few
       hundred bytes) against the one this page loaded, and only when they differ the first 8 KB of app.js (a Range) for
       its APP_VERSION. GitHub Pages gives every edge the same ETag and answers ranges (checked 2026-12-01).
     - RELOAD by itself at a moment that costs nothing: never with a game, the house, a film, a sheet or a page open,
       never while typing, never with points still on their way (_inFlight), never within 15 s of a tap, never hidden.
       Coming back to the app is the usual moment — nothing has been touched yet.
     - RESUME where it was: the same tab, signed in — no start page, no password, no 继续. Only for the reload this tab
       asked for (sessionStorage), within 90 s. 「已更新到 …」 then says what happened; the song comes back at the first
       tap (sound needs one).
     - Once per version per tab, so a server briefly serving two versions can't reload in a loop.
     Only on the live site, or with localStorage upd_on = 1 (tools/update-test.js): the local suites edit app.js under
     open pages and must not be reloaded by it. */
  const Upd = (() => {
    let on = false, every = 600000;
    try { on = /\.github\.io$/.test(location.hostname) || localStorage.getItem('upd_on') === '1'; const e = +localStorage.getItem('upd_every'); if (e >= 1000) every = e; } catch (e) {}
    let newer = '', sameTag = '', checking = false, lastCheck = 0, lastInput = 0, shownAt = Date.now(), waitT = 0, noted = '';
    // what is on screen and must not be pulled away: games, the house, films, sheets, pages, a sheet's confirm
    const BUSY = '.modal-overlay.open, .u3d-sheet, .buy-sheet-overlay.open, .buy-confirm-sheet.open, .letter-reader-overlay.open, '
      + '.shop-page.open, .letter-page.open, .pet-page.open, .love-page.open, .year-review-page.open, '
      + '#anv-root, #bdf-root, .mg-root, .cg-home, .cg-stage, .cg-ed, .cg-sc, .hm-root, .kb-root';
    const loaded = () => { try { const s = [...document.scripts].find(x => /app\.js\?e=/.test(x.src)); return s ? decodeURIComponent(s.src.split('e=')[1]) : ''; } catch (e) { return ''; } };
    function busy() {
      if (document.hidden) return 'hidden';
      if (document.querySelector(BUSY)) return 'open';
      const a = document.activeElement;
      if (a && (a.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !/^(button|submit|checkbox|radio|range|color|file)$/.test(a.type)))) return 'typing';
      if (_inFlight.size) return 'saving';
      if (lastInput > shownAt && Date.now() - lastInput < 15000) return 'using';
      return '';
    }
    async function check() {
      if (!on || newer || checking || document.hidden || Date.now() - lastCheck < Math.min(30000, every / 2)) return;
      lastCheck = Date.now(); checking = true;
      try {
        let t = '';
        const tag = loaded();
        if (tag) {
          const h = await fetch('app.js', { method: 'HEAD', cache: 'no-store' });
          t = h.ok ? (h.headers.get('ETag') || h.headers.get('Last-Modified') || '') : '';
          if (!t || t === tag || t === sameTag) return;
        }
        const r = await fetch('app.js', { cache: 'no-store', headers: { Range: 'bytes=0-8191' } });
        if (!r.ok) return;
        const m = /const APP_VERSION = '([^']+)'/.exec(await r.text());
        if (!m) return;
        if (m[1] === APP_VERSION) { sameTag = t; return; }   // the same version under a new tag: don't fetch it again
        // only forward: an edge still serving the release before must never pull a phone back to it
        const num = (v) => +((/-(\d+)$/.exec(v) || [])[1]), a = num(m[1]), b = num(APP_VERSION);
        if (a > 0 && b > 0 && a <= b) { sameTag = t; return; }
        try { if (sessionStorage.getItem('upd_tried_' + m[1])) return; } catch (e) {}
        newer = m[1];
        apply();
      } catch (e) { /* offline or blocked: try again next time */ } finally { checking = false; }
    }
    function apply() {
      clearTimeout(waitT);
      if (!newer) return;
      const b = busy();
      if (b) {
        // the house, a game, a film… is open, so it waits — and says so once (again on coming back to the app), or a phone
        // left in 我们的家 sits on the old version with nothing to tell why (reported 2026-12-01: 「still cant skip」, on v-112)
        if (b === 'open' && noted !== newer) { noted = newer; const n = (/-(\d+)$/.exec(newer) || [])[1]; showToast(`🔄 有新版本${n ? ' v-' + n : ''} · 退出这里就会自己更新`, 5000); }
        waitT = setTimeout(apply, 10000); return;
      }
      try {
        sessionStorage.setItem('upd_tried_' + newer, '1');
        const entered = !document.getElementById('start-page') && !!document.getElementById('setup-overlay')?.classList.contains('hidden');
        sessionStorage.setItem('upd_resume', JSON.stringify({ at: Date.now(), to: newer, entered, demo: entered && !S.usingSN, tab: document.documentElement.dataset.tab || 'home', y: Math.round(window.scrollY) }));
      } catch (e) {}
      // a new address, so the phone can't hand back a cached index.html (§7.27); any ?look= etc. is kept
      const u = new URL(location.href); u.searchParams.set('u', Date.now().toString(36)); u.searchParams.delete('fresh');
      location.replace(u.href);
    }
    // the end of boot(): back to where the reload left off, or false for the usual start page and sign-in
    function resume() {
      let r = null;
      try { r = JSON.parse(sessionStorage.getItem('upd_resume') || 'null'); sessionStorage.removeItem('upd_resume'); } catch (e) {}
      const back = () => document.documentElement.classList.remove('upd-back');   // index.html hid the start page for this
      if (!r || !r.entered || !(Date.now() - r.at < 90000)) { back(); return false; }
      if (!S.usingSN && !r.demo) { back(); return false; }   // the saved session didn't come back: the usual sign-in
      document.getElementById('start-page')?.remove();
      document.getElementById('setup-overlay')?.classList.add('hidden');
      back();
      noteUpdate(true);   // 「已更新到 …」 — before flushWeather's own call, which then finds it said
      if (r.tab && r.tab !== 'home' && /^[a-z]+$/.test(r.tab)) { try { _setTab(r.tab); } catch (e) {} }
      if (r.y > 0) requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, r.y)));
      // the song, if it was on: at the first tap (a reload can't start sound by itself)
      const kick = () => { try { Music.kick(); } catch (e) {} };
      document.addEventListener('pointerdown', kick, { once: true, capture: true });
      return true;
    }
    function start() {
      if (!on) return;
      for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
      const seen = () => { shownAt = Date.now(); lastCheck = 0; noted = ''; if (newer) apply(); else check(); };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) seen(); });
      window.addEventListener('pageshow', (e) => { if (e.persisted) seen(); });
      const tick = () => { setTimeout(tick, every); check(); };
      setTimeout(tick, every);
    }
    return { start, resume, check: () => { lastCheck = 0; return check(); }, state: () => ({ on, every, newer, busy: busy(), loaded: loaded() }) };
  })();

  function partnerWeather() {
    const raw = _me() === 'char2' ? S.wx1 : S.wx2;
    if (!raw) return null;
    try {
      const w = JSON.parse(raw);
      if (!w || !w.k || !w.at) return null;
      if (Date.now() - w.at > WX_STALE) return null;        // gone quiet — say nothing
      // Their night, not mine: partners can be in different time zones, and the
      // payload carries their own daylight flag. Older payloads have no `d`, so
      // fall back to the hour they published.
      const day = ('d' in w) ? !!w.d : _dayByHour(Number(w.h));
      if (!WX_LABEL[w.k]) return null;                     // never trust the wire: an unknown kind is dropped, not shown
      return { kind: w.k, hour: w.h, label: WX_LABEL[w.k], icon: wxIcon(w.k, day) };
    } catch { return null; }
  }

  function renderPartnerWeather() {
    const el = document.getElementById('partner-wx');
    if (!el) return;
    const w = partnerWeather();
    const mine = _wxKind;
    // Show YOUR side as soon as there is one. Previously the whole card hid
    // until the partner reported, so "it says rain but it isn't raining" had
    // nowhere to be checked — you could not see what the app thought.
    if (!w && !mine) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const name = _me() === 'char2' ? (S.charName1 || 'TA') : (S.charName2 || 'TA');
    const mineBit = mine
      ? `<span class="pwx-ico">${wxIcon(mine, _wxDay)}</span>
         <span class="pwx-txt">你这边 ${WX_LABEL[mine] || ''}</span>` : '';
    if (!w) {
      el.innerHTML = mineBit +
        `<span class="pwx-same">${_escHtml(name)} 还没打开过</span>`;
      return;
    }
    const hour = Number.isFinite(w.hour) ? `${String(w.hour).padStart(2,'0')}:00 ` : '';
    const same = mine && mine === w.kind;
    el.innerHTML = mineBit +
      `<span class="pwx-sep">·</span>
       <span class="pwx-ico">${w.icon}</span>
       <span class="pwx-txt">${_escHtml(name)}那边 ${hour}${w.label}</span>
       ${same ? `<span class="pwx-same">一样 💛</span>` : ''}`;
  }

  async function refreshWeather() {
    try {
      if (wxMode() === 'off') { applyWeather(''); return ''; }
      const c = JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null');
      if (c && Date.now() - c.at < WEATHER_TTL) {
        // A cached reading can outlive sunset, so never cache day/night with it.
        _wxDay = _dayByHour(new Date().getHours());
        applyWeather(c.kind); publishWeather(c.kind); return c.kind;
      }
      if (wxMode() === 'off') { applyWeather(''); return ''; }
      const [lat, lon] = (wxMode() === 'precise' && await preciseCoords()) || guessCoords();
      const res = await fetch(`https://api.open-meteo.com/v1/forecast` +
        `?latitude=${lat}&longitude=${lon}&current=weather_code,precipitation,is_day`,
        { cache: 'no-store' });
      if (!res.ok) throw new Error('weather ' + res.status);
      const j = await res.json();
      const cur  = (j && j.current) || {};
      const kind = weatherKind(cur.weather_code, cur.precipitation);
      _wxDay = Number.isFinite(+cur.is_day) ? !!+cur.is_day
                                            : _dayByHour(new Date().getHours());
      localStorage.setItem(WEATHER_KEY, JSON.stringify({ at: Date.now(), kind }));
      applyWeather(kind);
      publishWeather(kind);
      return kind;
    } catch (e) {
      return '';                       // silent on purpose — see the note above
    }
  }

  // Set once the very first applyTheme() call has gotten past the boot-order
  // hazard below, so the self-heal retry can never fire more than once.
  let _themeBootRetried = false;

  // Takes an optional date so festival ambiance is testable the same way
  // currentTheme()/periodOf() already are, without touching the system clock.
  function applyTheme(d) {
    const mode = themeMode();
    const per  = periodOf(d);
    const dark = mode === 'dark'
      || (mode === 'time' && per.id === 'night')
      || (mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const root = document.documentElement;
    root.dataset.theme  = dark ? 'dark' : 'light';
    root.dataset.period = per.id;      // sky + accents follow the clock in EVERY mode
    renderMoon();
    try {
      // currentTheme()/THEMES/Music are all declared further down this same
      // file. The very first applyTheme() call happens synchronously while
      // this IIFE is still being evaluated, before any of that has run — a
      // genuine temporal-dead-zone ReferenceError, not a bug in the festival
      // logic. Every later call (ticks, theme toggle, tests) is fine, so
      // this only ever needs to self-heal once, via a same-tick retry after
      // the rest of the script has finished loading.
      const fest = currentTheme(d);
      // Remove rather than set to '' when there's no festival: CSS
      // `[data-festival]` matches an empty-string value too, so a plain
      // `= ''` would make "no festival" indistinguishable from "a festival
      // with no id" for any selector that just checks presence (used below
      // to hide the ambient clouds only on real festival days).
      if (fest && fest.priority >= 10) root.dataset.festival = fest.id;
      else delete root.dataset.festival;
      renderHomeFestival(fest, d);
      Music.syncFestivalTrack(fest);
    } catch (e) {
      if (!_themeBootRetried) { _themeBootRetried = true; setTimeout(() => applyTheme(d), 0); }
    }
  }
  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode() === 'auto') applyTheme();
  });
  // Roll into 黄昏/夜晚 while the app is left open. Cheap, and it means a phone
  // sitting on the table at 18:59 still looks right at 19:01.
  let _lastPeriod = periodOf().id;
  // NOT set here: todayStr() is a const declared further down the file, so
  // calling it at this point hits the temporal dead zone and takes the whole
  // boot with it. boot() sets it once everything exists. Leaving it to the
  // first tick instead meant an app opened at 23:59:30 latched the NEW day on
  // its first tick at 00:00:30 and never saw midnight pass — no day count, no
  // new-season stock, no anniversary envelope until the next reopen.
  let _lastDay = null;

  // One tick handles both boundaries the app can cross while sitting open:
  // the hour band (早晨→白天→黄昏→夜晚) and midnight itself. Without the date
  // half, a phone left open overnight kept yesterday's day count and never
  // showed the new season's furniture until you happened to navigate.
  function _clockTick() {
    if (_myBirthdayTomorrow()) { try { renderBdayCard(); } catch (e) {} }   // the teaser's countdown
    const per = periodOf().id;
    if (per !== _lastPeriod) {
      _lastPeriod = per;
      applyTheme();
      try { renderPetBanner(); } catch (e) {}
    }
    const day = todayStr();
    if (_lastDay === null) { _lastDay = day; return; }
    if (day !== _lastDay) {
      _lastDay = day;
      // The header still said 9 月 after midnight on 10/1 until something
      // happened to call refresh(). New entries no longer depend on S.month
      // (they take the month of their own date), but the label should not lie.
      S.month = monthKey();
      try { document.getElementById('month-label').textContent = monthLabel(S.month); } catch (e) {}
      try { renderTogetherBanner(); } catch (e) {}   // 天数 + 里程碑
      try { renderSeasonCard(); }      catch (e) {}   // 限定家具上架
      try { renderCharacters(); renderBdayCard(); _bdayArmMidnight(); } catch (e) {}   // 生日: crown, card
      try { renderPetBanner(); }       catch (e) {}
      // Festival windows are date-based (from/to, lunar span) and can flip
      // exactly at midnight without the hour-band changing at all — the same
      // class of bug as the two lines above, so applyTheme() needs the same
      // day-tick, not just the period-tick further up.
      try { applyTheme(); } catch (e) {}
      if (document.visibilityState === 'visible') maybeShowAnniversary();
    }
  }
  setInterval(_clockTick, 60000);
  refreshWeather();                                   // once now…
  setInterval(refreshWeather, WEATHER_TTL);           // …then every 20 min

  function setTheme(mode) {
    localStorage.setItem(THEME_KEY, mode);
    applyTheme();
    showToast(mode === 'time' ? '🕑 跟着一天的时间变化'
            : mode === 'auto' ? '🌗 跟随系统主题'
            : mode === 'dark' ? '🌙 一直深色' : '☀️ 一直浅色');
  }

  // Self-heal stale caches: app.js is always fetched fresh, but index.html can
  // be served from an old cache (mixed new-JS/old-HTML broke the UI). If the
  // freshness marker is missing, force ONE reload with a cache-busting query.
  // Must match <meta name="app-html-v"> in index.html. Bump BOTH together.
  const HTML_V = '2026.12.06';

  (function ensureFreshHtml() {
    try {
      // Compare the marker, don't just check that one exists. The old version
      // of this only fired when the meta was ABSENT — but a phone holding a
      // cached index.html still has the meta, just an older value, so the
      // reload never triggered. Result: new app.js driving old HTML/CSS, which
      // is exactly the mismatch this guard exists to prevent (new elements
      // unstyled, new layout missing entirely).
      const meta = document.querySelector('meta[name="app-html-v"]');
      const got  = meta ? (meta.getAttribute('content') || '') : '';
      if (got === HTML_V) return;
      // Key the flag by version so every new release gets exactly one retry,
      // instead of one stale flag blocking reloads forever.
      const key = 'html_reloaded_' + HTML_V;
      if (sessionStorage.getItem(key)) return;      // already tried; don't loop
      sessionStorage.setItem(key, '1');
      console.warn(`[恋爱积分簿] stale index.html (${got || 'none'} → ${HTML_V}), reloading once`);
      location.replace(location.pathname + '?fresh=' + Date.now());
    } catch (e) { /* never block boot */ }
  })();

  // The check-in UI's CSS ships WITH app.js (injected at runtime). app.js is
  // always cache-busted fresh, but index.html (and its inline CSS) can stay
  // cached on phones — shipping component CSS here keeps new JS + old HTML
  // from mismatching (labels/dots rendering "flying").
  (function injectCheckinCSS() {
    if (document.getElementById('checkin-css')) return;
    const st = document.createElement('style');
    st.id = 'checkin-css';
    st.textContent = `
    .checkin-banner { background: linear-gradient(135deg, rgba(91,155,213,0.14), rgba(120,180,120,0.14)); border: 1.5px solid rgba(91,155,213,0.28); border-radius: 16px; padding: 11px 18px; display: flex; align-items: center; justify-content: space-between; margin: 0 16px 12px; cursor: pointer; transition: transform 0.15s; }
    .checkin-banner:active { transform: scale(0.97); }
    .checkin-banner-left { display: flex; align-items: center; gap: 9px; }
    .checkin-banner-title { font-size: 15px; font-weight: 800; color: var(--blue); line-height: 1.1; }
    .checkin-banner-sub { font-size: 12px; color: var(--sub-ink); font-weight: 600; margin-top: 2px; }
    .checkin-banner-badge { font-size: 13px; font-weight: 800; color: white; white-space: nowrap; background: linear-gradient(135deg, #5B9BD5, #3D7BB8); padding: 7px 14px; border-radius: 20px; }
    .checkin-banner-badge.done { background: #E4E9F0; color: var(--sub); }
    .checkin-rule { font-size: 12px; color: var(--sub); text-align: center; margin-bottom: 14px; }
    .checkin-rule b { color: var(--blue); }
    .checkin-rule .sun-b { color: #FF9F43; }
    .checkin-stats { display: flex; gap: 8px; margin-bottom: 16px; }
    .checkin-stat { flex: 1; border-radius: 16px; padding: 12px 6px 10px; text-align: center; background: linear-gradient(165deg, #FFFFFF, #F2F7FD); border: 1.5px solid var(--card-border); }
    .checkin-stat-num { font-size: 22px; font-weight: 900; line-height: 1; }
    .checkin-stat-num.streak { color: #FF7A45; }
    .checkin-stat-num.days   { color: var(--blue); }
    .checkin-stat-num.pts    { color: #E8609A; }
    .checkin-stat-label { font-size: 10.5px; color: var(--sub); font-weight: 700; margin-top: 5px; }
    .cal-weekdays, .cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
    .cal-weekdays { margin-bottom: 7px; }
    .cal-weekday { text-align: center; font-size: 11px; font-weight: 800; color: var(--sub); padding: 2px 0; }
    .cal-weekday.sun { color: #FF9F43; }
    .cal-cell { aspect-ratio: 1; border-radius: 13px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: 13px; font-weight: 800; color: var(--dark); background: #F4F7FB; position: relative; transition: transform 0.15s; overflow: hidden; }
    .cal-cell.blank { background: transparent; }
    .cal-cell.any { background: #EAF6EE; }
    .cal-cell.sun { color: #FF9F43; background: #FFF6EC; }
    .cal-cell.sun.any { background: #FFF0DA; }
    .cal-cell.today { box-shadow: 0 0 0 3px var(--gold); animation: calPulse 1.6s ease-in-out infinite; }
    @keyframes calPulse { 0%,100% { box-shadow: 0 0 0 3px rgba(255,200,0,0.9); } 50% { box-shadow: 0 0 0 3px rgba(255,200,0,0.35); } }
    .cal-cell.future { opacity: 0.4; }
    .cal-daynum { line-height: 1; }
    .cal-dots { display: flex; gap: 4px; height: 7px; align-items: center; }
    .cal-dot { width: 6.5px; height: 6.5px; border-radius: 50%; background: #DCE2EB; flex-shrink: 0; }
    .cal-dot.c1.on { background: var(--blue); box-shadow: 0 0 0 1px rgba(91,155,213,0.25); }
    .cal-dot.c2.on { background: #E8609A; box-shadow: 0 0 0 1px rgba(232,96,154,0.25); }
    .checkin-today { display: flex; justify-content: center; align-items: center; gap: 8px 18px; flex-wrap: wrap; font-size: 13px; font-weight: 700; margin-bottom: 14px; }
    .checkin-today .who { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; flex-shrink: 0; }
    .checkin-today .who .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
    .checkin-today .who.c1 { color: var(--blue); }
    .checkin-today .who.c2 { color: #E8609A; }
    .checkin-today .who.c1 .dot { background: var(--blue); }
    .checkin-today .who.c2 .dot { background: #E8609A; }
    .checkin-today .who.miss { color: var(--sub); }
    .checkin-today .who.miss .dot { background: #DCE2EB; }
    .checkin-btn { width: 100%; border: none; border-radius: 16px; cursor: pointer; padding: 15px; font-size: 15px; font-weight: 800; color: white; background: linear-gradient(135deg, #66BB6A, #43A047); box-shadow: 0 5px 16px rgba(67,160,71,0.38); margin-top: 16px; transition: transform 0.15s; }
    .checkin-btn.sunday { background: linear-gradient(135deg, #FFC24B, #FF8A2B); box-shadow: 0 5px 16px rgba(255,138,43,0.42); }
    .checkin-btn.partner { background: linear-gradient(135deg, #F48FB1, #EC5C8D); box-shadow: 0 5px 16px rgba(236,92,141,0.35); margin-top: 10px; }
    .checkin-btn:disabled { background: #E4E9F0; color: var(--sub); box-shadow: none; cursor: default; }
    .checkin-btn:active:not(:disabled) { transform: scale(0.97); }
    @media (max-width: 360px) {
      .checkin-stats { gap: 6px; }
      .checkin-stat { padding: 10px 4px 8px; border-radius: 13px; }
      .checkin-stat-num { font-size: 19px; }
      .checkin-stat-label { font-size: 9.5px; }
      .cal-weekdays, .cal-grid { gap: 4px; }
      .cal-cell { font-size: 12px; border-radius: 10px; }
      .checkin-rule { font-size: 11px; }
    }
    html[data-theme="dark"] .checkin-stat { background: linear-gradient(165deg, #1E2A3D, #223047); }
    html[data-theme="dark"] .cal-cell { background: #1E2A3D; color: var(--dark); }
    html[data-theme="dark"] .cal-cell.blank { background: transparent; }
    html[data-theme="dark"] .cal-cell.any { background: rgba(107,203,119,0.14); }
    html[data-theme="dark"] .cal-cell.sun { background: rgba(255,159,67,0.12); }
    html[data-theme="dark"] .cal-cell.sun.any { background: rgba(255,159,67,0.2); }
    html[data-theme="dark"] .cal-dot { background: #3A4763; }
    html[data-theme="dark"] .checkin-btn:disabled { background: #2A3448; }
    html[data-theme="dark"] .checkin-banner-badge.done { background: #2A3448; }`;
    document.head.appendChild(st);
  })();

  // A game covers the whole screen, but ~60 animations kept running underneath it (the aurora, a conic
  // ring repainting every frame, both portraits, two closed pages sliding nowhere) — a third of a slowed
  // phone's main thread, spent on things nobody can see. While a game is up (html.game-cover, set by
  // _gameCover) they hold still, and once the game has faded in (0.3 s) they stop being drawn at all.
  // A class, not body:has(… :not([hidden])): 一起回家 shows and hides its bubbles every frame, and a :has()
  // that mentions [hidden] made Chrome restyle all ~3000 elements behind the game on each of those frames.
  // (2026-12-06) The page behind is marked element by element (.game-under on each of the body's children that is not
  // the game), not by one class on <html>: a class on <html> restyled EVERYTHING, the game's own elements too — opening
  // 我们的家 restyled its ~1300 along with the app's, one 70 ms frame on a slowed phone. html.game-cover stays, for the
  // body's own ::before/::after and as the "a game is up" flag; children added while a game is up are marked as they come.
  const _GC_KEEP = '.cng-root, .mg-root, .cg-home, .cg-stage, .cg-ed, .cg-sc, .hm-root, .kb-root, .toast, #anv-root, .bdf-root, .bdf-tab, script, style, link, meta';   // .kb-root: 卡丁车 / 烟花炸弹 (2026-11-27)   // .cg-ed: 一起回家's level editor (2026-11-26); .cg-sc: the story's comics (2026-11-27)
  (function injectGameCoverCSS() {
    if (document.getElementById('game-cover-css')) return;
    const on = 'html.game-cover body';
    // (anything that can open OVER a game stays out of it: the toast, and the anniversary / birthday films at 00:00)
    const st = document.createElement('style');
    st.id = 'game-cover-css';
    st.textContent = `${on}::before, ${on}::after, .game-under, .game-under *, .game-under *::before, .game-under *::after { animation-play-state: paused !important; }
    ${on}::before, ${on}::after, .game-under { visibility: hidden; transition: visibility 0s linear .3s; }`;
    document.head.appendChild(st);
  })();
  let _gcObs = null;
  const _gcMark = (el) => { if (el.nodeType === 1 && !el.matches(_GC_KEEP)) el.classList.add('game-under'); };
  function _gameCover() {
    try {
      const on = !!document.querySelector('body > .mg-root, body > .cg-home, body > .cg-stage, body > .hm-root, body > .kb-root');
      document.documentElement.classList.toggle('game-cover', on);
      if (on) {
        for (const el of document.body.children) _gcMark(el);
        if (!_gcObs && window.MutationObserver) { _gcObs = new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) _gcMark(n); }); _gcObs.observe(document.body, { childList: true }); }
      } else {
        if (_gcObs) { _gcObs.disconnect(); _gcObs = null; }
        for (const el of document.querySelectorAll('.game-under')) el.classList.remove('game-under');
      }
    } catch (e) {}
  }

  /* ── State ── */
  let S = {
    mode: 'reward',
    month: '',
    score: 0,               // active character's score (convenience alias)
    char1Score: 0,
    char2Score: 0,
    char1NegPts: 0,
    char2NegPts: 0,
    activeChar: 'char1',   // 'char1' | 'char2'
    entries: [],
    categories: [],
    rewards: [],
    punishments: [],
    rewardTarget: 100,
    punishThreshold: -80,
    charName1: 'Pochacco',
    charName2: '阿呆',
    charImg1: '',
    charImg2: '',
    snInstance: '',
    apiKey: '',
    usingSN: false,
    matchId: '',
    historyRecords: [],
    needsSetup: false,
    startDate: '',
    birthday1: '', birthday2: '',     // 'MM-DD' or 'YYYY-MM-DD' (§7.30)
    shopItems: [],
    bagItems: [],
    bagHistory: [],
    shopTab: 'shop',
    catTab: 'reward',   // quick-entry tab: 'reward' (加分) | 'punish' (扣分)
    shopEditId: null,
    goalName: '', goalIcon: '🎯', goalTarget: 0,
    petName: '', petSpecies: '', petExpStored: 0, petBase: 0, petPick: '',
    wx1: '', wx2: '',                 // each partner's last reported weather
    equipped: null, decorOwned: [], decorTab: 'floor', decorSel: null, roomSig: '',
    achievements: [],
    letters: [],
    letterReaderId: null,   // id of the letter currently open in the reader overlay
    photos: [],
  };

  /* ── Helpers ──
     now() is a function declaration, not `const now = () => ...`, on purpose:
     currentTheme(d = now()) uses it as a default-parameter value, and
     applyTheme() (defined much earlier in this file) now calls currentTheme()
     synchronously at module load — a `const` here would put that first call
     in the temporal dead zone. A hoisted declaration has no such ordering
     dependency. */
  function now() { return new Date(); }

  // Compress an image File to a small base64 JPEG for SN storage
  function compressImage(file, maxDim = 150, quality = 0.6) {
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
        const canvas = document.createElement('canvas');
        canvas.width  = Math.round(img.width  * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
      img.src = url;
    });
  }
  const monthKey = (d = now()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  // Local calendar date (YYYY-MM-DD). NOT toISOString() — that returns UTC,
  // which is a day behind for UTC+8 users in the early morning.
  const todayStr = (d = now()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const monthLabel = (k) => { const [y,m] = k.split('-'); return `${y} 年 ${parseInt(m)} 月`; };

  function _snUnwrap(json) {
    let data = json.result !== undefined ? json.result : json;
    // Unwrap a second level if old SN scripts double-wrapped with { result: ... }
    if (data !== null && typeof data === 'object' && !Array.isArray(data) && data.result !== undefined) {
      data = data.result;
    }
    return data;
  }

  // SN PDI MySQL uses utf8mb3 (3-byte max) — supplementary (4-byte) emoji corrupt on write.
  // Workaround: encode as \xCODEPOINT (7 chars) which fits in a 10-char SN field.
  function encodeForSN(str) {
    if (!str) return str;
    // Spread via [...str] correctly iterates Unicode code points (handles surrogate pairs)
    return [...str].map(ch => {
      const cp = ch.codePointAt(0);
      return cp > 0xFFFF ? `\\x${cp.toString(16).toUpperCase()}` : ch;
    }).join('');
  }

  // ServiceNow's MySQL is utf8mb3: 3-byte emoji (❤️) survive, 4-byte ones (🎯)
  // get mangled — some land back as base64 of their UTF-8 bytes. Recover those
  // on read so already-corrupted values heal themselves. Deliberately strict:
  // only accepts a decode that yields a real supplementary-plane character, so
  // ordinary text that happens to look like base64 ("test") is left alone.
  function _recoverBase64Emoji(str) {
    // SN prefixes the base64 with U+FDD6/U+FDD7 sentinels (they show as ▢▢) —
    // strip those non-characters before testing, or the payload never matches.
    const c = str.replace(/[\uFDD0-\uFDEF\uFFFE\uFFFF]/g, '');
    if (!/^[A-Za-z0-9+/]{4,}={0,2}$/.test(c) || c.length % 4 !== 0) return null;
    try {
      const bin = atob(c);
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      const out = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return [...out].some(ch => ch.codePointAt(0) > 0xFFFF) ? out : null;
    } catch { return null; }
  }

  function decodeFromSN(str) {
    if (!str) return str;
    const recovered = _recoverBase64Emoji(str);
    if (recovered) return recovered;
    // Decode \xCODEPOINT format (e.g. \x1F61A → 😚)
    if (str.includes('\\x')) {
      str = str.replace(/\\x([0-9a-fA-F]+)/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
    }
    // Also decode legacy \uXXXX surrogate format saved by older versions
    if (str.includes('\\u')) {
      str = str.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
    return str;
  }

  /* A phone hopping between wifi and 4G, or a moment of weak signal, drops one
     request — and with no retry that surfaced as 「无法连接服务器（CORS 或网络
     问题）」, which is alarming, unhelpful, and almost never actually CORS.
     HTTP errors (401/404/500) are NOT retried: the server answered, and asking
     again will not change its mind.
     A network-level throw does NOT mean the request never arrived: an answer
     lost on the way back (wifi → 4G mid-reply) throws the same TypeError, and
     resending a POST then stored it twice — two rows for one tap, two
     purchases, and a password change answered 「当前密码不对」 after it had
     worked (found 12-05, proven against a server that drops its answer). So
     only what is harmless twice is resent: GET/HEAD, PUT (a set to a value)
     and DELETE (a resent one that finds nothing is the first one's success),
     and a POST only when its caller says so (`retry: true`: login, or a body
     the server de-duplicates). auth/password opts out (`retry: false`).    */
  const NET_RETRIES = 2;
  const _isNetworkError = (e) =>
    e instanceof TypeError ||                       // fetch's network failure
    /Failed to fetch|NetworkError|Load failed|network/i.test(e.message || '');

  async function _fetchWithRetry(url, init = {}) {
    const { retry, ...req } = init;
    const m = String(req.method || 'GET').toUpperCase();
    const tries = retry === false ? 0 : (retry === true || m === 'GET' || m === 'HEAD' || m === 'PUT' || m === 'DELETE') ? NET_RETRIES : 0;
    let last;
    for (let i = 0; i <= tries; i++) {
      try {
        const res = await fetch(url, req);
        if (i > 0) res._resent = true;
        return res;
      } catch (e) {
        last = e;
        if (!_isNetworkError(e) || i === tries) break;
        await new Promise(r => setTimeout(r, 400 * (i + 1)));   // 400ms, 800ms
      }
    }
    throw last;
  }

  /* ── Supabase backend ──
     ServiceNow exposed one REST resource per path+method; Supabase Edge
     Functions are one function per slug. Translating the old paths here
     means every call site below keeps calling '/entries/{id}' and friends
     exactly as before — the transport is the only thing that moved.      */
  const SB_URL = 'https://yvllstktmjoedfsgojgs.supabase.co';
  const SB_KEY = 'sb_publishable_YEULeHekm3gNb3zGHI90mw_36KV7XLB';

  function _sbUrl(path) {
    const [raw, qs] = path.split('?');
    const seg = raw.split('/').filter(Boolean);
    const [a, b, c] = seg;
    const extra = qs ? '&' + qs : '';
    const withId = (slug, id) => `${slug}?id=${encodeURIComponent(id)}${extra}`;

    let fn;
    if (a === 'auth')                        fn = `auth-${b}`;              // /auth/login
    else if (a === 'monthly')                fn = 'monthly-settle';
    else if (a === 'decor')                  fn = 'decor-buy';
    else if (a === 'shop' && b === 'buy')    fn = withId('shop-buy', c);
    else if (a === 'bag'  && b === 'use')    fn = withId('bag-use', c);
    else if (a === 'bag'  && b === 'history') fn = 'bag-history';
    else if (a === 'bag'  && b === 'claim')  fn = 'bag-claim';
    else if (b)                              fn = withId(`${a}-id`, b);     // /entries/{id}
    else                                     fn = a;                        // /entries
    if (!fn.includes('?') && qs) fn += `?${qs}`;
    return `${SB_URL}/functions/v1/${fn}`;
  }

  /* ServiceNow's apiKey never expired; a Supabase access token lasts about an
     hour. Without this the app would start 401-ing mid-session and look
     logged out. Refresh once, silently, then retry the original request.   */
  // Single-flight. Several requests can 401 at once (init fires four), and
  // Supabase rotates the refresh token on use — four parallel refreshes would
  // spend the same token four times. Everyone waits on the one in progress.
  let _refreshing = null;
  function _sbRefresh() {
    if (!_refreshing) _refreshing = _sbRefreshOnce().finally(() => { _refreshing = null; });
    return _refreshing;
  }
  async function _sbRefreshOnce() {
    const rt = localStorage.getItem('sn_refresh');
    if (!rt) return false;
    try {
      const res = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: rt }),
      });
      if (!res.ok) { if (res.status === 400 || res.status === 401) _sbDead = true; return false; }   // the refresh token itself was refused
      const d = await res.json();
      if (!d.access_token) return false;
      S.apiKey = d.access_token;
      localStorage.setItem('sn_api_key', d.access_token);
      if (d.refresh_token) localStorage.setItem('sn_refresh', d.refresh_token);
      return true;
    } catch { return false; }
  }

  /* The session is gone for good — its refresh token was refused, which is what
     a password change on another device does (it revokes every session, §0.0).
     Every tap used to add points and take them back with 「保存失败: SN 401」
     until the app was closed and opened again. Now it says why and goes back to
     sign-in, keeping the username (found 12-05). A network failure is NOT this:
     _sbDead is set only when the auth server answered no.                     */
  let _sbDead = false, _goneShown = false;
  function _sessionGone() {
    if (_goneShown || !S.usingSN) return;
    _goneShown = true;
    ['sn_api_key', 'sn_refresh', 'sn_char', 'sn_match'].forEach(k => localStorage.removeItem(k));
    try { sessionStorage.setItem('sn_gone', '1'); } catch {}
    showToast('🔑 密码在另一台设备上改过了，请重新登录', 4000);
    setTimeout(() => location.reload(), 2200);
  }

  // Bumped by every write, so a list fetched before one is never served after it.
  let _writeGen = 0;
  async function snFetch(path, opts = {}) {
    const url = _sbUrl(path);
    if (opts.method && opts.method !== 'GET') _writeGen++;
    const send = () => _fetchWithRetry(url, {
      ...opts,
      headers: {
        'apikey': SB_KEY,
        'Authorization': 'Bearer ' + S.apiKey,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...(opts.headers || {}),
      },
    });
    let res = await send();
    if (res.status === 401 && await _sbRefresh()) res = await send();
    if (res.status === 401 && _sbDead) _sessionGone();
    if (res.status === 404 && res._resent && String(opts.method || '').toUpperCase() === 'DELETE') return {};   // the first one landed
    if (!res.ok) throw new Error(`SN ${res.status}: ${await res.text()}`);
    return _snUnwrap(await res.json());
  }

  async function snPublicFetch(path, opts = {}) {
    const res = await _fetchWithRetry(_sbUrl(path), {
      ...opts,
      headers: {
        'apikey': SB_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...(opts.headers || {}),
      },
    });
    if (!res.ok) throw new Error(`SN ${res.status}: ${await res.text()}`);
    return _snUnwrap(await res.json());
  }

  /* ── LocalStorage (demo) backend ── */
  const LS = {
    KEY: 'love_score_data',
    load() {
      try { return JSON.parse(localStorage.getItem(this.KEY)) || this.defaults(); }
      catch { return this.defaults(); }
    },
    save(data) { localStorage.setItem(this.KEY, JSON.stringify(data)); },
    defaults() {
      return {
        mode: 'reward',
        rewardTarget: 100,
        punishThreshold: -80,
        entries: {},      // { 'YYYY-MM': [...] }
        history: [],
        archive: [],      // settled entries, kept for 年度回顾
        letters: [],      // 情书: [{ id, charId, text, date, opened }]
        photos: [],       // 回忆相册: [{ id, charId, image, caption, date }]
        goalName: '', goalIcon: '🎯', goalTarget: 0,   // 共同目标
        petName: '', petSpecies: '', petExp: 0, petBase: 0, petEquipped: '',   // 恋爱小窝
        wx1: '', wx2: '',
        charName1: '线条小狗·他',
        charName2: '线条小狗·她',
        charImg1: '',
        charImg2: '',
        categories: [
          { id:'c1', icon:'💑', name:'陪伴时光',   pts:10,  active:true },
          { id:'c2', icon:'🎁', name:'惊喜礼物',   pts:15,  active:true },
          { id:'c3', icon:'🍳', name:'亲自煮饭',   pts:8,   active:true },
          { id:'c4', icon:'🧹', name:'做家务',     pts:5,   active:true },
          { id:'c5', icon:'📅', name:'记住重要日',  pts:20,  active:true },
          { id:'c6', icon:'🙏', name:'主动道歉',   pts:10,  active:true },
          { id:'c7', icon:'💌', name:'甜蜜消息',   pts:5,   active:true },
          { id:'c8', icon:'😤', name:'忘记约定',   pts:-10, active:true },
          { id:'c9', icon:'⏰', name:'约会迟到',   pts:-5,  active:true },
          { id:'c10',icon:'📱', name:'手机太久',   pts:-5,  active:true },
          { id:'c11',icon:'😡', name:'争吵没道歉', pts:-15, active:true },
          { id:'c12',icon:'🍕', name:'乱花钱',    pts:-8,  active:true },
        ],
        rewards: [
          { id:'r1', icon:'🍦', name:'小零食一份',  minPts:30,  desc:'任意选一样零食' },
          { id:'r2', icon:'🎬', name:'约会一次',    minPts:60,  desc:'对方全程安排约会' },
          { id:'r3', icon:'🛍️', name:'想要的东西',  minPts:100, desc:'在预算内的礼物' },
          { id:'r4', icon:'🍽️', name:'浪漫晚餐',   minPts:140, desc:'高级餐厅二人行' },
          { id:'r5', icon:'✈️', name:'旅行一次',    minPts:200, desc:'两人小旅行' },
        ],
        punishments: [
          { id:'p1', icon:'🧹', name:'做一周家务',  minPts:30,  desc:'全部家务包揽' },
          { id:'p2', icon:'🎮', name:'一周不打游戏', minPts:60,  desc:'还要陪伴对方' },
          { id:'p3', icon:'💆', name:'按摩七天',   minPts:80,  desc:'每天十分钟' },
          { id:'p4', icon:'🍕', name:'供应零食一月', minPts:120, desc:'每周采购一次' },
          { id:'p5', icon:'👑', name:'对方全权决定', minPts:160, desc:'下次约会完全听对方' },
        ],
      };
    },
  };

  /* ── Data layer (adapts SN or LS) ── */
  const _safeStr = (v) => (v != null && v !== 'undefined') ? String(v) : '';
  const _escHtml = (s) => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const _normTier = (x) => ({
    ...x,
    icon:   decodeFromSN(_safeStr(x.icon)),
    name:   _safeStr(x.name),
    minPts: x.minPts != null ? parseInt(x.minPts) : 0,
    desc:   _safeStr(x.desc),
  });

  // History is small (month summaries) so it's always refetched. Letters and
  // ESPECIALLY photos are not: /photos returns full base64 images, so pulling
  // them on every home refresh would re-download megabytes on mobile data.
  // They're fetched once per data source and then kept current by the flows
  // that change them (loadLetters / loadMemories write straight into S).
  let _heavyStatsLoaded = false;
  let _statsOk = false;                 // every stats source answered on the last load (adopt / reset / 年度回顾 wait for it)
  const _LOAD_FAIL = { failed: true };
  // /entries, asked for alongside the four in init() — refresh() always wants
  // it straight after, and waiting for init first cost a whole round trip on
  // every open (CLAUDE.md §7.4). Used once, only if nothing was written since.
  let _entriesAhead = null;
  // S.historyRecords starts as [] — "not loaded yet" must not read as "none".
  let _historyFetched = false;
  // S.letters came from the current session (home's stats load, or 情书 itself)
  let _lettersFresh = false;

  const Data = {
    // { entries: false } when nothing will read the ledger next (the room's sync).
    async init({ entries = true } = {}) {
      // We're (re)connecting to a data source, so any cached letters/photos
      // belong to the previous one. boot() runs a refresh BEFORE login, which
      // would otherwise latch the cache on an empty dataset and leave the pet
      // and badges under-counting for the rest of the session.
      _heavyStatsLoaded = false;
      _lettersFresh = false;
      _bdayReset();
      if (S.usingSN) {
        // All four at once. They don't depend on each other, and one after
        // another they were most of a 6-second login (≈1s each, measured on
        // the live site): auth → config → categories → rewards → punishments.
        if (entries) {
          const ahead = { gen: _writeGen, at: Date.now(), p: snFetch(`/entries?month=${monthKey()}`) };
          ahead.p.catch(() => {});        // a failure here just means getEntries asks again
          _entriesAhead = ahead;
        }
        const [cfg, cats, rws, pns] = await Promise.all([
          snFetch('/config'), snFetch('/categories'), snFetch('/rewards'), snFetch('/punishments'),
        ]);
        if (cfg && cfg.configured === false) {
          S.mode            = 'reward';
          S.rewardTarget    = 100;
          S.punishThreshold = -80;
          S.needsSetup      = true;
        } else {
          S.mode            = cfg.mode            || 'reward';
          S.rewardTarget    = cfg.rewardTarget    || 100;
          S.punishThreshold = cfg.punishThreshold || -80;
          S.needsSetup      = false;
        }
        const cn1 = decodeFromSN(cfg.char1Name || ''), cn2 = decodeFromSN(cfg.char2Name || '');
        if (cn1) { S.charName1 = cn1; localStorage.setItem('sn_charname1', cn1); }
        if (cn2) { S.charName2 = cn2; localStorage.setItem('sn_charname2', cn2); }
        S.startDate = cfg.startDate || '';
        S.birthday1 = cfg.birthday1 || '';
        S.birthday2 = cfg.birthday2 || '';
        // Shared goal — blank until the couple sets one (and stays blank on an
        // instance whose u_love_config lacks the u_goal_* fields yet)
        S.goalName   = decodeFromSN(cfg.goalName || '');
        S.goalIcon   = decodeFromSN(cfg.goalIcon || '') || '🎯';
        S.goalTarget = parseInt(cfg.goalTarget) || 0;
        S.petName      = decodeFromSN(cfg.petName || '');
        S.petSpecies   = cfg.petSpecies || '';
        S.petExpStored = parseInt(cfg.petExp) || 0;
        S.petBase      = parseInt(cfg.petBase) || 0;
        S.petSpendBase = cfg.petSpendBase == null ? null : (parseInt(cfg.petSpendBase) || 0);
        S.goalBase     = parseInt(cfg.goalBase) || 0;
        S.wx1          = cfg.wx1 || '';
        S.wx2          = cfg.wx2 || '';
        S.equipped     = parseEquipped(cfg.petEquipped);
        // Profile pictures come from SN auth records; blank if not set
        S.charImg1 = cfg.charImg1 || '';
        S.charImg2 = cfg.charImg2 || '';
        const normCat = (x) => ({
          ...x,
          icon:   decodeFromSN(_safeStr(x.icon)),
          name:   _safeStr(x.name),
          pts:    x.pts    != null ? parseInt(x.pts)   : 0,
          active: x.active != null ? (x.active === true || x.active === '1' || x.active === 1) : true,
        });
        S.categories  = (cats || []).map(normCat);
        S.rewards     = (rws  || []).map(_normTier);
        S.punishments = (pns  || []).map(_normTier);
      } else {
        const d = LS.load();
        S.mode            = d.mode;
        S.rewardTarget    = d.rewardTarget;
        S.punishThreshold = d.punishThreshold;
        S.categories      = d.categories;
        S.rewards         = d.rewards;
        S.punishments     = d.punishments;
        S.charName1       = d.charName1 || 'Pochacco';
        S.charName2       = d.charName2 || '阿呆';
        S.charImg1        = d.charImg1  || '';
        S.charImg2        = d.charImg2  || '';
        S.startDate       = d.startDate || '';
        S.birthday1       = d.birthday1 || '';
        S.birthday2       = d.birthday2 || '';
        S.goalName        = d.goalName  || '';
        S.goalIcon        = d.goalIcon  || '🎯';
        S.goalTarget      = parseInt(d.goalTarget) || 0;
        S.petName         = d.petName    || '';
        S.petSpecies      = d.petSpecies || '';
        S.petExpStored    = parseInt(d.petExp) || 0;
        S.petBase         = parseInt(d.petBase) || 0;
        S.petSpendBase    = d.petSpendBase == null ? null : (parseInt(d.petSpendBase) || 0);
        S.goalBase        = parseInt(d.goalBase) || 0;
        S.wx1             = d.wx1 || '';
        S.wx2             = d.wx2 || '';
        S.equipped        = parseEquipped(d.petEquipped);
      }
    },

    // Returns every UNSETTLED entry regardless of calendar month — settling
    // (not the calendar rolling over) is what removes an entry from this
    // list. See r04_GET_entries.js for why: filtering by "this month" used
    // to silently hide any entry left over from a missed 月末结算 the moment
    // the month changed, even though it was still sitting there unsettled.
    async getEntries() {
      if (S.usingSN) {
        // Still send ?month= even though the fixed r04 ignores it — purely
        // so the app doesn't hard-crash against an instance that hasn't had
        // r04 re-pasted yet (the OLD script's no-param fallback throws:
        // GlideDate has no .substring()). Harmless once r04 is updated.
        const ahead = _entriesAhead;
        _entriesAhead = null;
        let entries = null;
        if (ahead && ahead.gen === _writeGen && Date.now() - ahead.at < 10000) {
          entries = await ahead.p.catch(() => null);
        }
        if (!entries) entries = await snFetch(`/entries?month=${monthKey()}`);
        return entries.map(e => ({ ...e, icon: decodeFromSN(e.icon) }));
      }
      const d = LS.load();
      const all = Object.keys(d.entries || {}).flatMap(m => d.entries[m] || []);
      return all.sort((a, b) => new Date(b.date) - new Date(a.date));
    },

    // Every entry of a given year, INCLUDING settled ones. Needed by 年度回顾:
    // getEntries() only returns unsettled entries, so once a month is settled
    // its check-ins vanish and a yearly count silently shrinks to the current
    // month. Falls back to what we have if the backend doesn't support ?year.
    // Couple-wide furniture: the room is shared, so a sofa one partner bought
    // must be placeable by the other (real-world rewards stay per-person).
    async getDecorOwned() {
      if (S.usingSN) {
        return ((await snFetch('/bag?type=decor')) || []).map(r => ({
          ...r, itemName: decodeFromSN(r.itemName), itemIcon: decodeFromSN(r.itemIcon) }));
      }
      return (LS.load().decorOwned || []);
    },

    async buyDecor(itemId) {
      const it = DECOR[itemId];
      if (!it) throw new Error('unknown item');
      if (S.usingSN) {
        return snFetch('/decor/buy', { method:'POST', body: JSON.stringify({
          itemId, itemName: encodeForSN(it.name), itemIcon: encodeForSN(it.art || ''), price: it.price,
          charId: S.activeChar, date: todayStr(), month: monthKey(),
        }) });
      }
      const d = LS.load();
      d.decorOwned = d.decorOwned || [];
      if (d.decorOwned.some(r => r.itemId === itemId)) throw new Error('already_owned');
      d.decorOwned.push({ id:'d'+Date.now(), itemId, owner:S.activeChar,
                          itemName:it.name, itemIcon:it.art||'', ptsSpent:it.price });
      LS.save(d);
    },

    // 我们的家: an upgrade or a festival piece, paid in the same 小窝币 through the same
    // decor-buy (so the wallet stays one ledger). The buyer is the login (§6).
    async buyHouse(itemId, it) {
      if (!/^hm_[a-z0-9_]+$/.test(itemId)) throw new Error('unknown item');
      if (S.usingSN) {
        return snFetch('/decor/buy', { method:'POST', body: JSON.stringify({
          itemId, itemName: encodeForSN(it.name), itemIcon: encodeForSN(it.icon || ''), price: it.price,
          charId: _me(), date: todayStr(), month: monthKey(),
        }) });
      }
      const d = LS.load();
      d.decorOwned = d.decorOwned || [];
      if (d.decorOwned.some(r => r.itemId === itemId)) throw new Error('already_owned');
      d.decorOwned.push({ id:'d'+Date.now(), itemId, owner:_me(), itemName:it.name, itemIcon:it.icon||'', ptsSpent:it.price });
      LS.save(d);
    },

    // One small save per couple per game (game-save). Every write names the rev it read; a write
    // against an older one comes back as { stale, data, rev } — the newer save — and nothing is written.
    async getGameSave(game, slot = '') {
      if (S.usingSN) {
        const r = await snFetch(`/game-save?game=${encodeURIComponent(game)}${slot ? `&slot=${encodeURIComponent(slot)}` : ''}`);
        return { data: r && r.data, rev: (r && r.rev) || 0 };
      }
      const g = (LS.load().gameSaves || {})[slot ? `${game}:${slot}` : game];
      return g ? { data: g.data, rev: g.rev } : { data: null, rev: 0 };
    },
    async putGameSave(game, data, rev, slot = '') {
      if (S.usingSN) {
        const send = () => _fetchWithRetry(_sbUrl('/game-save'), { method: 'PUT',
          headers: { apikey: SB_KEY, Authorization: 'Bearer ' + S.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ game, slot, data, rev }) });
        _writeGen++;
        let res = await send();
        if (res.status === 401 && await _sbRefresh()) res = await send();
        const body = await res.json().catch(() => ({}));
        if (res.status === 409 && body.error === 'stale') throw Object.assign(new Error('stale'), { stale: true, data: body.data, rev: body.rev || 0 });
        if (!res.ok) throw Object.assign(new Error(`SN ${res.status}: ${body.error || ''}`), { status: res.status });
        return { rev: body.rev };
      }
      // demo: the same compare-and-set, so the app's replay path runs here too
      const d = LS.load(), key = slot ? `${game}:${slot}` : game;
      d.gameSaves = d.gameSaves || {};
      const cur = d.gameSaves[key] || { data: null, rev: 0 };
      if (cur.rev !== rev) throw Object.assign(new Error('stale'), { stale: true, data: cur.data, rev: cur.rev });
      d.gameSaves[key] = { data, rev: rev + 1 };
      LS.save(d);
      return { rev: rev + 1 };
    },

    async getEntriesOfYear(year) {
      if (S.usingSN) {
        const list = await snFetch(`/entries?year=${year}`);
        return (list || []).map(e => ({ ...e, icon: decodeFromSN(e.icon) }));
      }
      const d = LS.load();
      const live = Object.keys(d.entries || {}).flatMap(m => d.entries[m] || [])
        .map(e => ({ ...e, settled: false }));
      const archived = (d.archive || []).map(e => ({ ...e, settled: true }));
      return [...live, ...archived].filter(e =>
        String(e.month || (e.date || '').slice(0, 7)).startsWith(String(year)));
    },

    async addEntry(entry) {
      if (S.usingSN) {
        const encoded = { ...entry, icon: encodeForSN(entry.icon) };
        // resent after a lost answer: the server keeps ONE row per local id (entries.client_id)
        return snFetch('/entries', { method:'POST', retry: true, body: JSON.stringify(encoded) });
      }
      const d = LS.load();
      if (!d.entries[entry.month]) d.entries[entry.month] = [];
      // Several can be saved in the same millisecond (the ＋ sheet's multi-select);
      // a shared id would make deleting one delete them all.
      const taken = new Set(Object.values(d.entries).flat().map(x => x.id));
      let id = 'e' + Date.now();
      for (let n = 1; taken.has(id); n++) id = 'e' + Date.now() + '_' + n;
      const e = { ...entry, id };
      d.entries[entry.month].unshift(e);
      LS.save(d);
      return e;
    },

    // No `month` param: an entry can now legitimately be shown (and edited or
    // deleted) from a month other than S.month once a 月末结算 gets missed, so
    // the caller's "current month" is not reliable as a bucket key — look the
    // id up across every bucket instead.
    async deleteEntry(id) {
      if (S.usingSN) return snFetch(`/entries/${id}`, { method:'DELETE' });
      const d = LS.load();
      Object.keys(d.entries || {}).forEach(m => {
        d.entries[m] = (d.entries[m] || []).filter(e => e.id !== id);
      });
      LS.save(d);
    },

    async updateEntry(id, data) {
      if (S.usingSN) {
        const encoded = data.icon ? { ...data, icon: encodeForSN(data.icon) } : data;
        return snFetch(`/entries/${id}`, { method:'PUT', body: JSON.stringify(encoded) });
      }
      const d = LS.load();
      for (const m of Object.keys(d.entries || {})) {
        const idx = (d.entries[m] || []).findIndex(e => e.id === id);
        if (idx < 0) continue;
        const e = { ...d.entries[m][idx], ...data };
        // A new date can mean a new month: re-bucket it, like the server
        // relabels it, so demo settles agree with real ones.
        if (e.date) e.month = String(e.date).slice(0, 7);
        if (e.month === m) { d.entries[m][idx] = e; break; }
        d.entries[m].splice(idx, 1);
        (d.entries[e.month] ||= []).unshift(e);
        break;
      }
      LS.save(d);
    },

    async getHistory() {
      if (S.usingSN) return snFetch('/history');
      return LS.load().history || [];
    },

    /* ── 情书 (private love letters between the couple only) ── */
    async getLetters() {
      let list;
      if (S.usingSN) {
        list = (await snFetch('/letters')).map(l => ({ ...l, text: decodeFromSN(l.text) }));
      } else {
        list = LS.load().letters || [];
      }
      return list.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    },

    async addLetter(letter) {
      if (S.usingSN) {
        const encoded = { ...letter, text: encodeForSN(letter.text) };
        return snFetch('/letters', { method:'POST', body: JSON.stringify(encoded) });
      }
      const d = LS.load();
      d.letters = d.letters || [];
      const l = { ...letter, id: 'ltr'+Date.now() };
      d.letters.push(l);
      if (d.letters.length > 500) d.letters = d.letters.slice(-500);
      LS.save(d);
      return l;
    },

    async markLetterOpened(id) {
      if (S.usingSN) return snFetch(`/letters/${id}`, { method:'PUT', body: JSON.stringify({ opened: true }) });
      const d = LS.load();
      const l = (d.letters || []).find(x => x.id === id);
      if (l) l.opened = true;
      LS.save(d);
    },

    async deleteLetter(id) {
      if (S.usingSN) return snFetch(`/letters/${id}`, { method:'DELETE' });
      const d = LS.load();
      d.letters = (d.letters || []).filter(l => l.id !== id);
      LS.save(d);
    },

    /* ── 周年悄悄话 (sealed until the day — the SERVER decides, §7.258) ── */
    async getAnnivNote(openOn) {
      if (S.usingSN) return snFetch(`/anniv-note?openOn=${encodeURIComponent(openOn)}`);
      // Demo keeps the same shape and the same opening rule, so the UI is
      // exercised exactly as it will be against the real backend.
      const d = LS.load(), list = d.annivNotes || [];
      const me = S.activeChar, other = me === 'char2' ? 'char1' : 'char2';
      const mine = list.find(n => n.char === me && n.openOn === openOn);
      const their = list.find(n => n.char === other && n.openOn === openOn);
      const open = !!their && Date.now() >= Date.parse(`${openOn}T00:00:00Z`) - their.tz * 60000;
      return { openOn, mine: mine?.text || '', sealed: !!mine, theirs: open ? their.text : '', released: open };
    },

    async saveAnnivNote(openOn, text) {
      const tz = -new Date().getTimezoneOffset();
      if (S.usingSN) return snFetch('/anniv-note', { method: 'PUT', body: JSON.stringify({ openOn, text, tz }) });
      const d = LS.load();
      d.annivNotes = (d.annivNotes || []).filter(n => !(n.char === S.activeChar && n.openOn === openOn));
      const t = [...String(text || '').trim()].slice(0, 200).join('');
      if (t) d.annivNotes.push({ char: S.activeChar, openOn, tz, text: t });
      LS.save(d);
      return { success: true, text: t };
    },

    /* ── 生日惊喜 (sealed until 00:00 on the birthday — the SERVER decides, §7.30) ── */
    async getSurprise(openOn) {
      const tz = -new Date().getTimezoneOffset();
      if (S.usingSN) return snFetch(`/surprise?openOn=${encodeURIComponent(openOn)}&tz=${tz}`);
      return _bdayDemo.get(openOn, tz);          // the same rules, on the phone clock
    },
    async saveSurprise(body) {
      const b = { ...body, tz: -new Date().getTimezoneOffset() };
      if (S.usingSN) return snFetch('/surprise', { method: 'PUT', body: JSON.stringify(b) });
      return _bdayDemo.put(b);
    },
    async openSurprise(openOn) {
      if (S.usingSN) return snFetch('/surprise', { method: 'POST', body: JSON.stringify({ openOn, date: todayStr(), month: monthKey() }) });
      return _bdayDemo.open(openOn);
    },
    async listSurprises() {
      if (S.usingSN) return snFetch('/surprise?list=1');
      return _bdayDemo.list();
    },

    /* ── 回忆相册 (memory photos, couple-private) ── */
    async getPhotos() {
      let list;
      if (S.usingSN) {
        list = (await snFetch('/photos')).map(p => ({ ...p, caption: decodeFromSN(p.caption) }));
      } else {
        list = LS.load().photos || [];
      }
      return list.slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    },

    async addPhoto(photo) {
      if (S.usingSN) {
        const encoded = { ...photo, caption: encodeForSN(photo.caption || '') };
        return snFetch('/photos', { method:'POST', body: JSON.stringify(encoded) });
      }
      const d = LS.load();
      d.photos = d.photos || [];
      const p = { ...photo, id: 'ph'+Date.now() };
      d.photos.push(p);
      if (d.photos.length > 30) d.photos = d.photos.slice(-30);  // localStorage quota guard
      LS.save(d);
      return p;
    },

    async deletePhoto(id) {
      if (S.usingSN) return snFetch(`/photos/${id}`, { method:'DELETE' });
      const d = LS.load();
      d.photos = (d.photos || []).filter(p => p.id !== id);
      LS.save(d);
    },

    // Refetch rewards/punishments so claim states stay fresh (partner may
    // have claimed or settled from their own device)
    async reloadTiers() {
      if (!S.usingSN) return;
      const [rws, pns] = await Promise.all([snFetch('/rewards'), snFetch('/punishments')]);
      S.rewards     = rws.map(_normTier);
      S.punishments = pns.map(_normTier);
    },

    // `seen` is what this phone counted — [id, pts, charId] per entry. The
    // server refuses (409 stale) unless it is exactly what it would archive,
    // so a partner's entry logged a second ago can't be archived uncounted.
    async settleMonth(month, char1Pts, char2Pts, mode, result1, result2, seen) {
      if (S.usingSN) return snFetch('/monthly/settle', {
        method: 'POST',
        body: JSON.stringify({ month, char1Pts, char2Pts, mode, result1, result2, seen }),
      });
      const d = LS.load();
      d.history = d.history || [];
      d.history.unshift({ month, char1Pts, char2Pts, mode, result1, result2, settledAt: new Date().toISOString() });
      // Archive rather than delete — settled entries still exist server-side
      // (monthly_id stamped) and 年度回顾 needs them for yearly counts.
      // By LABEL, across every bucket, exactly like the server.
      const settle = [];
      for (const m of Object.keys(d.entries || {})) {
        const keep = [];
        for (const e of d.entries[m] || []) ((e.month || m) === month ? settle : keep).push(e);
        d.entries[m] = keep;
      }
      d.archive = (d.archive || []).concat(settle);
      LS.save(d);
    },

    // Any config field that can hold emoji MUST be encoded — utf8mb3 mangles
    // 4-byte characters. Done here rather than at each call site so a new
    // caller can't forget (that's exactly how the goal icon got corrupted).
    _CFG_TEXT: ['goalName', 'goalIcon', 'petName', 'charName1', 'charName2'],

    async saveConfig(cfg) {
      if (S.usingSN) {
        const body = { ...cfg };
        this._CFG_TEXT.forEach(k => {
          if (body[k] !== undefined) body[k] = encodeForSN(String(body[k]));
        });
        return snFetch('/config', { method:'PUT', body: JSON.stringify(body) });
      }
      const d = LS.load();
      const { entries, history, categories, rewards, punishments, ...rest } = cfg;
      Object.assign(d, rest);
      LS.save(d);
    },

    /* ── CRUD: categories / rewards / punishments ── */
    _endpoint(type) {
      return type === 'category' ? '/categories' : type === 'reward' ? '/rewards' : '/punishments';
    },
    _arr(d, type) {
      return type === 'category' ? d.categories : type === 'reward' ? d.rewards : d.punishments;
    },

    async addItem(type, data) {
      if (S.usingSN) {
        const r = await snFetch(this._endpoint(type), { method:'POST', body: JSON.stringify(data) });
        // SN only returns { id, success } — rebuild full item for in-memory use
        return { ...data, icon: decodeFromSN(data.icon || '') || '', id: r.id };
      }
      const d = LS.load();
      const item = { ...data, id: type[0] + Date.now() };
      this._arr(d, type).push(item);
      LS.save(d);
      return item;
    },

    async updateItem(type, id, data) {
      if (S.usingSN) return snFetch(`${this._endpoint(type)}/${id}`, { method:'PUT', body: JSON.stringify(data) });
      const d = LS.load();
      const arr = this._arr(d, type);
      const idx = arr.findIndex(x => x.id === id);
      if (idx >= 0) arr[idx] = { ...arr[idx], ...data };
      LS.save(d);
    },

    async deleteItem(type, id) {
      if (S.usingSN) return snFetch(`${this._endpoint(type)}/${id}`, { method:'DELETE' });
      const d = LS.load();
      if (type === 'category')   d.categories  = d.categories.filter(x => x.id !== id);
      else if (type === 'reward') d.rewards     = d.rewards.filter(x => x.id !== id);
      else                        d.punishments = d.punishments.filter(x => x.id !== id);
      LS.save(d);
    },
  };

  /* ── Shop / Bag data layer ── */
  const ShopData = {
    async getItems() {
      if (!S.usingSN) return [];
      const items = await snFetch('/shop');
      return items.map(i => ({ ...i, icon: decodeFromSN(i.icon || '') }));
    },
    async addItem(data) {
      return snFetch('/shop', { method: 'POST', body: JSON.stringify(data) });
    },
    async updateItem(id, data) {
      return snFetch(`/shop/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    },
    async deleteItem(id) {
      return snFetch(`/shop/${id}`, { method: 'DELETE' });
    },
    async buyItem(id) {
      // Send the client's local date/month — the SN instance runs in a
      // different timezone, so server-computed "today" can be a day behind.
      return snFetch(`/shop/buy/${id}`, { method: 'POST', body: JSON.stringify({ date: todayStr(), month: monthKey() }) });
    },
    async getBag() {
      if (!S.usingSN) return [];
      const items = await snFetch('/bag');
      return items.map(i => ({ ...i, itemIcon: decodeFromSN(i.itemIcon || '') }));
    },
    async useItem(id) {
      return snFetch(`/bag/use/${id}`, { method: 'POST', body: JSON.stringify({ date: todayStr() }) });
    },
    async getBagHistory() {
      if (!S.usingSN) return [];
      const items = await snFetch('/bag/history');
      return items.map(i => ({ ...i, itemIcon: decodeFromSN(i.itemIcon || '') }));
    },
    async claimReward(rewardId) {
      // charId: claims are per character — claim for whoever is active
      return snFetch('/bag/claim', { method: 'POST', body: JSON.stringify({ rewardId, charId: S.activeChar, date: todayStr(), month: monthKey() }) });
    },
  };

  /* ── Score calc helpers ── */
  function calcScore(entries) {
    return entries.reduce((sum, e) => sum + (parseInt(e.pts) || 0), 0);
  }

  // Shop purchases are logged as negative entries so they reduce the spendable
  // balance, but they are NOT bad behavior — they must never count toward the
  // punishment threshold.
  const isPurchaseEntry = (e) => e.catName === '🛒 商店兑换';

  function calcCharScores(entries) {
    let c1 = 0, c2 = 0, n1 = 0, n2 = 0;
    entries.forEach(e => {
      const pts = parseInt(e.pts) || 0;
      const badPts = (pts < 0 && !isPurchaseEntry(e)) ? Math.abs(pts) : 0;
      if (!e.charId || e.charId === 'char1') { c1 += pts; n1 += badPts; }
      else                                    { c2 += pts; n2 += badPts; }
    });
    return { char1: c1, char2: c2, neg1: n1, neg2: n2 };
  }

  function activeNegPts() {
    return S.activeChar === 'char1' ? S.char1NegPts : S.char2NegPts;
  }

  function activeScore() {
    return S.activeChar === 'char1' ? S.char1Score : S.char2Score;
  }

  // Score used for outcome lookup: reward mode judges by net score, punishment
  // mode judges by accumulated bad-behavior points (shop purchases excluded)
  function outcomeScoreFor(charId) {
    if (S.mode === 'reward') return charId === 'char2' ? S.char2Score : S.char1Score;
    return -(charId === 'char2' ? S.char2NegPts : S.char1NegPts);
  }

  function charDisplayName(charId) {
    return charId === 'char1' ? (S.charName1 || 'CS') : (S.charName2 || 'YY');
  }

  function progressInfo(score, mode, negPts) {
    if (mode === 'reward') {
      const target = S.rewardTarget;
      const pct    = Math.min(100, Math.max(0, Math.round((score / target) * 100)));
      const gap    = Math.max(0, target - score);
      return { pct, gap, reached: score >= target, label: `奖励目标 ${target} 分`, type: 'reward' };
    } else {
      const threshold = Math.abs(S.punishThreshold);
      // Use total bad-behavior pts accumulated (not net score) so the bar fills
      // even when positive entries offset punishments, and shop purchases
      // (negative balance entries) never push anyone toward punishment
      const neg = (negPts != null && negPts > 0) ? negPts : Math.max(0, -score);
      const pct = Math.min(100, Math.round((neg / threshold) * 100));
      const gap = Math.max(0, threshold - neg);
      return { pct, gap, reached: neg >= threshold, label: `惩罚阈值 ${S.punishThreshold} 分`, type: 'punishment' };
    }
  }

  function getOutcome(score, mode) {
    const list = mode === 'reward' ? S.rewards : S.punishments;
    const sorted = [...list].sort((a,b) => b.minPts - a.minPts);
    const absScore = mode === 'reward' ? score : Math.abs(Math.min(0, score));
    for (const item of sorted) {
      if (absScore >= item.minPts) return item;
    }
    return null;
  }

  /* ── UI Renders ── */
  function renderScore(score) {
    const el = document.getElementById('score-number');
    const txt = score >= 0 ? `+${score}` : `${score}`;
    const moved = el.textContent !== txt;   // a catch-up refresh with the same number stays still
    el.textContent = txt;
    el.className = 'score-number ' + (score >= 0 ? 'positive' : 'negative');
    if (!moved) return;
    el.classList.add('score-bump');
    setTimeout(() => el.classList.remove('score-bump'), 400);
  }

  function renderEntryCounts() {
    const charId = S.activeChar;
    const mine = S.entries.filter(e => !e.charId && charId === 'char1' || e.charId === charId);
    // Shop purchases are spending, not bad behavior — count them separately
    const good = mine.filter(e => (parseInt(e.pts) || 0) > 0).length;
    const bad  = mine.filter(e => (parseInt(e.pts) || 0) < 0 && !isPurchaseEntry(e)).length;
    const buys = mine.filter(e => (parseInt(e.pts) || 0) < 0 && isPurchaseEntry(e)).length;
    const gEl = document.getElementById('stat-good');
    const bEl = document.getElementById('stat-bad');
    const sEl = document.getElementById('stat-shop');
    if (gEl) gEl.textContent = `✅ ${good} 次好行为`;
    if (bEl) bEl.textContent = `😣 ${bad} 次扣分`;
    if (sEl) { sEl.textContent = `🛒 ${buys} 次兑换`; sEl.style.display = buys ? '' : 'none'; }
  }

  function renderProgress(score) {
    const info = progressInfo(score, S.mode, activeNegPts());
    const fill = document.getElementById('progress-fill');
    fill.style.width = info.pct + '%';
    fill.className = 'progress-bar-fill ' + info.type;
    document.getElementById('progress-pct').textContent = info.pct + '%';
    // Punishment bar tracks bad-behavior points only; the net 积分 balance is
    // a separate number (big score display) — don't mix them on the bar
    document.getElementById('progress-left-label').textContent =
      info.type === 'punishment' ? `已扣 ${activeNegPts()} 分` : score + ' 分';
    document.getElementById('progress-right-label').textContent = info.label;

    document.getElementById('status-text').innerHTML = _progressStatus(score, info);
  }

  function _progressStatus(score, info) {
    if (info.reached) {
      if (info.type === 'reward') {
        const outcome = getOutcome(score, 'reward');
        return `🎉 已达成奖励！ <span class="status-badge badge-reward">${outcome ? _escHtml(outcome.name) : '奖励'}</span>`;
      }
      const outcome = getOutcome(-activeNegPts(), 'punishment');
      return `⚠️ 达到惩罚阈值！ <span class="status-badge badge-danger">${outcome ? _escHtml(outcome.name) : '惩罚'}</span>`;
    }
    if (info.type === 'reward') return `再加 <span id="status-gap">${info.gap}</span> 分 → 下一个奖励 🏆`;
    const neg = activeNegPts();
    if (neg > 0) return `⚠️ 已扣 ${neg} 分，再扣 <span id="status-gap">${info.gap}</span> 分将触发惩罚`;
    return `😊 安全！本月没有扣分，继续保持 <span class="status-badge badge-safe">积分 ${score >= 0 ? '+' + score : score}</span>`;
  }

  function renderCharacterMood(pct) {
    const p = document.getElementById('char-pochacco');
    const a = document.getElementById('char-adai');
    const mouthP = document.getElementById('pochacco-mouth');
    const mouthA = document.getElementById('adai-mouth');

    p.className = 'char-wrap pochacco';
    a.className = 'char-wrap adai';

    if (pct >= 100) {
      p.classList.add('celebrate');
      a.classList.add('celebrate');
      if (mouthP) mouthP.setAttribute('d', 'M 43 74 Q 55 88 67 74');
      if (mouthA) mouthA.setAttribute('d', 'M 43 74 Q 55 88 67 74');
    } else if (pct >= 60) {
      p.classList.add('happy');
      a.classList.add('happy');
      if (mouthP) mouthP.setAttribute('d', 'M 45 74 Q 55 86 65 74');
      if (mouthA) mouthA.setAttribute('d', 'M 45 74 Q 55 86 65 74');
    } else if (pct <= 20 && S.mode === 'punishment') {
      p.classList.add('sad');
      a.classList.add('sad');
      if (mouthP) mouthP.setAttribute('d', 'M 46.5 80 Q 55 73 63.5 80');
      if (mouthA) mouthA.setAttribute('d', 'M 46.5 80 Q 55 73 63.5 80');
    } else {
      if (mouthP) mouthP.setAttribute('d', 'M 46.5 74 Q 55 84 63.5 74');
      if (mouthA) mouthA.setAttribute('d', 'M 46.5 74 Q 55 84 63.5 74');
    }
  }

  function renderCategories() {
    const grid = document.getElementById('categories-grid');
    const cats = S.categories.filter(c => c.active !== false);
    if (!cats.length) { grid.innerHTML = '<div class="empty-state">暂无分类</div>'; return; }

    const card = _catCardHtml;

    // Split reward (加分) from punishment (扣分), shown one tab at a time.
    // Sort each by point magnitude ascending — small at top, big at bottom.
    const byMag = (a, b) => Math.abs(a.pts) - Math.abs(b.pts);
    const rewards  = cats.filter(c => c.pts >= 0).sort(byMag);
    const punishes = cats.filter(c => c.pts <  0).sort(byMag);
    const active   = S.catTab === 'punish' ? punishes : rewards;

    const tabs = `
      <div class="cat-tabs">
        <div class="cat-tab reward ${S.catTab==='reward'?'active':''}" onclick="App.switchCatTab('reward')">💙 加分</div>
        <div class="cat-tab punish ${S.catTab==='punish'?'active':''}" onclick="App.switchCatTab('punish')">💔 扣分</div>
      </div>`;

    const body = active.length
      ? `<div class="categories-grid">${active.map(card).join('')}</div>`
      : `<div class="empty-state">${S.catTab==='punish'?'还没有扣分项目':'还没有加分项目'}</div>`;

    grid.innerHTML = tabs + body;
  }

  function _catCardHtml(c) {
    const pos = c.pts >= 0;
    return `<div class="cat-card ${pos?'positive':'negative'}" role="button" tabindex="0" onclick="App.quickEntry('${c.id}')">
        <div class="cat-icon">${_escHtml(c.icon || '📌')}</div>
        <div class="cat-name">${_escHtml(c.name || '分类')}</div>
        <div class="cat-pts ${pos?'positive':'negative'}">${pos?'+':''}${c.pts} 分</div>
      </div>`;
  }

  /* ── 首页 (CLAUDE.md §7.36) ──
     The home page answers 「what is there to do today?」: the header and the
     hero as before, then 今天 (only what is still to do, each with its own
     button), 本月 (one line of progress) and the four scores used most. All
     three are worked out from what the phone already has — no request of
     their own. */

  // 常用记分: the four used most this month, shown in the grid's own order so a
  // tile never jumps under the next tap; fewer than four used → the smallest 加分.
  function renderQuickTop() {
    const el = document.getElementById('quick-top');
    if (!el) return;
    const forEl = document.getElementById('quick-for');
    if (forEl) { forEl.textContent = '给 ' + charDisplayName(S.activeChar); forEl.className = 'home-sec-for ' + S.activeChar; }
    const cats = (S.categories || []).filter(c => c.active !== false);
    if (!cats.length) { el.innerHTML = '<div class="empty-state">还没有记分项目 · 在 积分 › 记分 › 管理 里加</div>'; return; }
    const byMag = (a, b) => Math.abs(a.pts) - Math.abs(b.pts);
    const order = [...cats.filter(c => c.pts >= 0).sort(byMag), ...cats.filter(c => c.pts < 0).sort(byMag)];
    const used = {};
    for (const e of S.entries || []) if (e.catId) used[e.catId] = (used[e.catId] || 0) + 1;
    const pick = order.filter(c => used[c.id]).sort((a, b) => used[b.id] - used[a.id] || order.indexOf(a) - order.indexOf(b)).slice(0, 4);
    for (const c of order) { if (pick.length >= 4) break; if (!pick.includes(c)) pick.push(c); }
    pick.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    el.innerHTML = `<div class="categories-grid">${pick.map(_catCardHtml).join('')}</div>`;
  }

  // An older month still open needs settling (it is a task for 今天); the last
  // three days of the month only get a reminder on the 本月 card.
  function _settleDue() {
    const mk = monthKey(), t = now(), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    const older = [...new Set((S.entries || []).map(e => e.month || String(e.date || '').slice(0, 7)).filter(m => m && m < mk))].sort();
    return { older, end: t.getDate() >= last - 2 };
  }
  const _monthWord = (m) => (m.slice(0, 4) === String(now().getFullYear()) ? `${parseInt(m.slice(5), 10)} 月` : monthLabel(m));

  function renderMonthMini() {
    const el = document.getElementById('month-mini');
    if (!el) return;
    const who = S.activeChar, score = activeScore(), info = progressInfo(score, S.mode, activeNegPts());
    const due = _settleDue();
    // an older month left open is 今天's own row, right above: saying it twice on one screen was noise (12-05)
    const dueTxt = due.older.length ? ''
      : due.end ? '月底快到了 · 记得月末结算' : '';
    el.innerHTML = `<div class="mm-top"><span class="mm-who ${who}">${_escHtml(charDisplayName(who))}</span>`
      + `<span class="mm-num ${score < 0 ? 'neg' : ''}">${score > 0 ? '+' : ''}${score}<small>分</small></span>`
      + `<span class="mm-pct">${info.pct}%</span></div>`
      + `<div class="mm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${info.pct}"><i class="${info.type}" style="width:${info.pct}%"></i></div>`
      + `<div class="mm-status">${_progressStatus(score, info).replace(' id="status-gap"', '')}</div>`
      + (dueTxt ? `<div class="mm-due">🎯 ${dueTxt}</div>` : '');
  }

  // 今天: 签到, the garden, a sealed letter, a game not played yet, a month left open.
  // What is done folds into chips at the bottom; when nothing is left, it says so.
  function renderToday() {
    const card = document.getElementById('today-card');
    if (!card) return;
    const today = todayStr(), who = S.activeChar, other = who === 'char1' ? 'char2' : 'char1';
    const nm = (c) => _escHtml(charDisplayName(c));
    const rows = [], done = [];
    const row = (id, kind, ic, t, sub, btn, go, open) => rows.push(
      `<div class="td-row" id="${id}"><button type="button" class="td-main" onclick="${open || go}">`
      + `<span class="td-ic ${kind}" aria-hidden="true">${ic}</span><span class="td-txt"><span class="td-t">${t}</span>`
      + `<span class="td-s"${id === 'checkin-banner' ? ' id="checkin-banner-sub"' : ''}>${sub}</span></span></button>`
      + `<button type="button" class="td-go ${kind}"${id === 'checkin-banner' ? ' id="checkin-banner-badge"' : ''} onclick="${go}">${btn}</button></div>`);
    const chip = (t, go) => done.push(`<button type="button" class="td-chip" onclick="${go}">${t}</button>`);

    // 签到 follows the whose-points switch, like the calendar it opens (§6)
    const meDone = checkinDatesFor(who).has(today), paDone = checkinDatesFor(other).has(today);
    if (!meDone) row('checkin-banner', '', '📅', '每日签到',
      `${nm(who)} 还没签 · ${nm(other)} ${paDone ? '已签 ✓' : '还没签'}`, `签到 +${checkinPtsFor()}`, 'App.doCheckin()', 'App.openCheckin()');
    else chip(`${nm(who)} 已签到`, 'App.openCheckin()');

    // a month left open
    const due = _settleDue();
    if (due.older.length) row('today-settle', 'settle', '🎯', `${due.older.map(_monthWord).join('、')}还没结算`,
      '把它存进历史，下个月从 0 开始', '去结算', 'App.openSettleModal()');

    // the garden — the counts are home.js's own rule (one copy of it)
    const g = _gardenToday();
    if (g && (g.thirsty || g.bloom)) row('today-garden', 'garden', g.bloom ? '🌸' : '🌱', '花园',
      g.bloom ? `花开了 ${g.bloom} 盆，去收进图鉴${g.thirsty ? ` · 还有 ${g.thirsty} 盆要浇水` : ''}` : `${g.thirsty} 盆花等你浇水`,
      g.thirsty ? '去浇水' : '去收花', 'App.openHome()');
    else if (g && g.pots) chip('花都浇过了', 'App.openHome()');

    // a letter still sealed for me
    const from = _me() === 'char2' ? 'char1' : 'char2';
    const unread = (S.letters || []).filter(l => l.charId === from && !l.opened).length;
    if (unread) row('today-letter', 'letter', '💌', `${nm(from)} 给你写了信`, `${unread} 封还没拆`, '拆开', 'App.showLetters()');

    // 小游戏: a nudge until today's first points, then a chip
    const games = Object.keys(GAMES).concat(Object.keys(TOGETHER));
    const paid = games.reduce((n, k) => n + gamePaidToday(k), 0);
    if (!paid) row('today-games', 'games', '🎮', '小游戏', '还没玩 · 玩一局就能拿分', '去玩', 'App.openGames()');
    else chip(`小游戏 +${paid}`, 'App.openGames()');

    const left = rows.length;
    const note = document.getElementById('today-note');
    if (note) { note.textContent = left ? `还有 ${left} 件` : '都做完了 ✓'; note.classList.toggle('all-done', !left); }
    card.innerHTML = rows.join('')
      + (done.length || !left ? `<div class="td-done">${left ? '' : '<div class="td-all">今天都做完了，明天见 🌙</div>'}${done.join('')}</div>` : '');
  }

  // How the garden stands today for the one holding the phone; null until it is known.
  function _gardenToday() {
    const d = S.homeSave, today = todayStr(), bit = _me() === 'char2' ? 2 : 1;
    const pots = (d && Array.isArray(d.pots) ? d.pots : []).filter(Boolean);
    if (!pots.length) return { pots: 0, thirsty: 0, bloom: 0 };
    if (!window.HomeGame) { if (!_homeCardLoading) { _homeCardLoading = true; _homeLoad().then(_homeCard, () => {}); } return null; }
    let thirsty = 0, bloom = 0;
    for (const pt of pots) {
      const gr = window.HomeGame.test.grow(pt, today);
      if (gr.stage >= 5) bloom++;
      else if (!((pt.w || {})[today] & bit)) thirsty++;
    }
    return { pots: pots.length, thirsty, bloom };
  }

  /* ── The three pages and the bar (CLAUDE.md §7.36) ── */
  const _tabScroll = {};
  function _setTab(tab, navId = tab, keepScroll = false) {
    const root = document.documentElement, was = root.dataset.tab || 'home';
    if (was !== tab) _tabScroll[was] = window.scrollY;
    document.querySelectorAll('#app > .app-tab').forEach(t => { t.hidden = t.dataset.tab !== tab; });
    root.dataset.tab = tab;
    ['home', 'points', 'together', 'shop'].forEach(n => {
      const b = document.getElementById('nav-' + n);
      if (!b) return;
      b.classList.toggle('active', n === navId);
      if (n === navId) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // a page you come back to is where you left it; tapping the page you are on goes to its top
    // (the shop opening over a page, and closing again, leaves it where it was)
    const y = was === tab ? 0 : (_tabScroll[tab] || 0);
    if (!keepScroll) try { window.scrollTo({ top: y, behavior: was === tab && !_u3dReduce() ? 'smooth' : 'auto' }); } catch (e) { window.scrollTo(0, y); }
    _u3dNavPlace();
  }
  let _ptPane = 'month';
  function pointsPane(pane) {
    if (!['month', 'history', 'rules'].includes(pane)) pane = 'month';
    _ptPane = pane;
    document.querySelectorAll('.pt-seg [data-pane]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.pane === pane)));
    ['month', 'history', 'rules'].forEach(k => { const el = document.getElementById('pt-' + k); if (el) el.hidden = k !== pane; });
    if (pane === 'history') _loadHistoryPane();
    else if (pane === 'rules') _loadRulesPane();
  }
  // ＋ — the sheet in the new look, the 自定义记分 form in 经典
  function openAdd() {
    const btn = document.querySelector('.u3d-add');
    if (_u3d.on && btn) openQuickAdd(btn);
    else openAddModal();
  }
  // 一起's tiles that are not drawn by their own feature
  function renderTogetherTiles() {
    const love = document.getElementById('tg-love-sub');
    if (love) {
      const n = (S.photos || []).length;
      love.textContent = n ? `照片 ${n} 张 · 年度回顾 · 周年悄悄话` : '照片 · 年度回顾 · 周年悄悄话';
    }
  }

  function switchCatTab(tab) {
    S.catTab = tab;
    renderCategories();
  }

  const WEEKDAYS = ['周日','周一','周二','周三','周四','周五','周六'];
  function formatDayHeader(dateStr) {
    if (!dateStr) return '未知日期';
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d)) return dateStr;
    const md = `${d.getMonth()+1}月${d.getDate()}日`;
    const wd = WEEKDAYS[d.getDay()];
    if (dateStr === todayStr()) return `今天 · ${md} ${wd}`;
    if (dateStr === todayStr(new Date(now().getTime() - 86400000))) return `昨天 · ${md} ${wd}`;
    return `${md} ${wd}`;
  }

  function renderEntries(entries) {
    const list = document.getElementById('entries-list');
    if (!entries.length) {
      list.innerHTML = `<div class="empty-state"><div class="es-icon">📝</div>本月还没有记录<br>点下面的 ＋ 记第一笔</div>`;
      return;
    }

    // Group consecutive-by-date entries into day buckets, preserving existing order.
    const groups = [];
    const byDate = new Map();
    entries.forEach(e => {
      const key = e.date || '';
      let g = byDate.get(key);
      if (!g) { g = { date: key, items: [], total: 0 }; byDate.set(key, g); groups.push(g); }
      g.items.push(e);
      g.total += (e.pts || 0);
    });

    list.innerHTML = groups.map(g => {
      const dayPos = g.total >= 0;
      const itemsHtml = g.items.map(e => {
        const pos    = e.pts >= 0;
        const charId = e.charId || 'char1';
        const name   = charDisplayName(charId);
        return `<div class="entry-item" id="entry-${e.id}">
          <div class="entry-icon">${_escHtml(e.icon || '📌')}</div>
          <div class="entry-info">
            <div class="entry-cat">${_escHtml((e.catName && e.catName !== 'undefined') ? e.catName : (e.name && e.name !== 'undefined' ? e.name : '自定义'))}</div>
            <div class="entry-desc">${_escHtml(e.desc || '')}</div>
          </div>
          <span class="entry-char-badge ${charId}">${_escHtml(name)}</span>
          <div class="entry-pts ${pos?'positive':'negative'}">${pos?'+':''}${e.pts}</div>
          <div class="entry-edit" onclick="App.openEditEntryModal('${e.id}')">✏️</div>
          <div class="entry-delete" onclick="App.deleteEntry('${e.id}')">🗑️</div>
        </div>`;
      }).join('');
      return `<div class="entry-day-group">
        <div class="entry-day-header">
          <span class="entry-day-label">${formatDayHeader(g.date)}</span>
          <span class="entry-day-total ${dayPos?'positive':'negative'}">${dayPos?'+':''}${g.total}</span>
        </div>
        <div class="entry-day-items">${itemsHtml}</div>
      </div>`;
    }).join('');
  }

  /* ── The Pochacco SVG markup (default for char 1) ── */
  const POCHACCO_SVG = `<svg class="char-svg" id="char-svg-1" viewBox="0 0 110 132" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="55" cy="127" rx="25" ry="4" fill="rgba(0,0,0,0.09)"/>
    <g id="pochacco-left-ear">
      <path d="M 28 45 Q 4 43 4 65 Q 4 86 18 93 Q 32 98 39 82 Q 46 64 36 43 Z" fill="#F0F0F0" stroke="#D8D8D8" stroke-width="1.5"/>
    </g>
    <g id="pochacco-right-ear">
      <path d="M 82 45 Q 106 43 106 65 Q 106 86 92 93 Q 78 98 71 82 Q 64 64 74 43 Z" fill="#F0F0F0" stroke="#D8D8D8" stroke-width="1.5"/>
    </g>
    <ellipse cx="55" cy="86" rx="37" ry="42" fill="white" stroke="#D8D8D8" stroke-width="1.5"/>
    <ellipse cx="55" cy="65" rx="27" ry="24" fill="#F8F8F8" stroke="#E0E0E0" stroke-width="1"/>
    <path d="M 39 52 Q 44 48.5 49 52" stroke="#1A1A1A" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M 61 52 Q 66 48.5 71 52" stroke="#1A1A1A" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle id="c1-eye-l" cx="44" cy="58" r="5" fill="#1A1A1A"/>
    <circle id="c1-eye-r" cx="66" cy="58" r="5" fill="#1A1A1A"/>
    <circle cx="46" cy="55.5" r="1.8" fill="rgba(255,255,255,0.9)"/>
    <circle cx="68" cy="55.5" r="1.8" fill="rgba(255,255,255,0.9)"/>
    <ellipse cx="55" cy="68" rx="5.5" ry="3.8" fill="#1A1A1A"/>
    <circle cx="53" cy="69" r="1.3" fill="#3A3A3A"/>
    <circle cx="57" cy="69" r="1.3" fill="#3A3A3A"/>
    <path id="pochacco-mouth" d="M 46.5 74 Q 55 84 63.5 74" stroke="#1A1A1A" stroke-width="2" fill="none" stroke-linecap="round"/>
    <rect x="33" y="90" width="44" height="8" rx="4" fill="#5B9BD5" stroke="#2B6AB3" stroke-width="0.5"/>
    <circle cx="55" cy="94" r="3.5" fill="#2B6AB3"/>
    <circle cx="55" cy="94" r="1.5" fill="#A8D4F8"/>
  </svg>`;

  const ADAI_SVG = `<svg class="char-svg" id="char-svg-2" viewBox="0 0 110 132" xmlns="http://www.w3.org/2000/svg">
    <ellipse cx="55" cy="127" rx="25" ry="4" fill="rgba(255,143,160,0.15)"/>
    <g id="adai-left-ear">
      <path d="M 28 45 Q 4 43 4 65 Q 4 86 18 93 Q 32 98 39 82 Q 46 64 36 43 Z" fill="#FFB8D0" stroke="#D9607A" stroke-width="1.8"/>
    </g>
    <g id="adai-right-ear">
      <path d="M 82 45 Q 106 43 106 65 Q 106 86 92 93 Q 78 98 71 82 Q 64 64 74 43 Z" fill="#FFB8D0" stroke="#D9607A" stroke-width="1.8"/>
    </g>
    <ellipse cx="55" cy="86" rx="37" ry="42" fill="#FFC8DE" stroke="#D9607A" stroke-width="1.8"/>
    <ellipse cx="55" cy="65" rx="27" ry="24" fill="#FFD9EB" stroke="#D9607A" stroke-width="1"/>
    <path d="M 55 38 Q 42 28 38 36 Q 36 44 44 47 Q 50 49 55 43 Z" fill="#FF8FA0" stroke="#E8607A" stroke-width="0.8"/>
    <path d="M 55 38 Q 68 28 72 36 Q 74 44 66 47 Q 60 49 55 43 Z" fill="#FF8FA0" stroke="#E8607A" stroke-width="0.8"/>
    <ellipse cx="55" cy="40.5" rx="5.5" ry="6" fill="#E8607A"/>
    <circle cx="55" cy="39" r="2.5" fill="#FFB3C6"/>
    <path d="M 39 52 Q 44 48.5 49 52" stroke="#1A1A1A" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M 61 52 Q 66 48.5 71 52" stroke="#1A1A1A" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle id="c2-eye-l" cx="44" cy="58" r="5" fill="#1A1A1A"/>
    <circle id="c2-eye-r" cx="66" cy="58" r="5" fill="#1A1A1A"/>
    <circle cx="46" cy="55.5" r="1.8" fill="rgba(255,255,255,0.9)"/>
    <circle cx="68" cy="55.5" r="1.8" fill="rgba(255,255,255,0.9)"/>
    <line x1="38" y1="54" x2="35" y2="51" stroke="#1A1A1A" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="41" y1="52.5" x2="39" y2="49.5" stroke="#1A1A1A" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="72" y1="54" x2="75" y2="51" stroke="#1A1A1A" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="69" y1="52.5" x2="71" y2="49.5" stroke="#1A1A1A" stroke-width="2.2" stroke-linecap="round"/>
    <ellipse cx="55" cy="68" rx="5.5" ry="3.8" fill="#1A1A1A"/>
    <circle cx="53" cy="69" r="1.3" fill="#3A3A3A"/>
    <circle cx="57" cy="69" r="1.3" fill="#3A3A3A"/>
    <path id="adai-mouth" d="M 46.5 74 Q 55 84 63.5 74" stroke="#1A1A1A" stroke-width="2" fill="none" stroke-linecap="round"/>
    <rect x="33" y="90" width="44" height="8" rx="4" fill="#FF8FA0" stroke="#E8607A" stroke-width="0.5"/>
    <circle cx="55" cy="94" r="3.5" fill="#E8607A"/>
    <circle cx="55" cy="94" r="1.5" fill="#FFD4E8"/>
  </svg>`;

  function renderCharacters() {
    // Names
    const n1 = document.getElementById('char-name-1');
    const n2 = document.getElementById('char-name-2');
    if (n1) n1.textContent = S.charName1 || '线条小狗·他';
    if (n2) n2.textContent = S.charName2 || '线条小狗·她';

    // Images (1)
    const wrap1 = document.getElementById('char-img-wrap-1');
    if (wrap1) {
      if (S.charImg1) {
        wrap1.innerHTML = `<img src="${_escHtml(S.charImg1)}" class="char-img-custom" alt="${_escHtml(S.charName1 || '')}"/>`;
      } else {
        wrap1.innerHTML = POCHACCO_SVG;
      }
    }
    // Images (2)
    const wrap2 = document.getElementById('char-img-wrap-2');
    if (wrap2) {
      if (S.charImg2) {
        wrap2.innerHTML = `<img src="${_escHtml(S.charImg2)}" class="char-img-custom pink" alt="${_escHtml(S.charName2 || '')}"/>`;
      } else {
        wrap2.innerHTML = ADAI_SVG;
      }
    }
    // 生日: a crown on whoever's birthday it is, on both phones (§7.30)
    try {
      for (const b of birthdaysToday()) {
        const w = document.getElementById(`char-img-wrap-${b.char === 'char1' ? 1 : 2}`);
        if (!w) continue;
        _bdfStyle();
        // seated on the drawn head, not the box; YY's bow stays in front of hers; an uploaded photo has no bow and starts at the top
        const photo = !!w.querySelector('.char-img-custom'), back = !photo && b.char === 'char2';
        w.insertAdjacentHTML(back ? 'afterbegin' : 'beforeend',
          `<span class="bdf-crown-l${photo ? ' bdf-crown-photo' : back ? ' bdf-crown-back' : ''}" aria-hidden="true"><span class="bdf-crown">${_BDF_CROWN}</span></span>`);
      }
    } catch (e) {}
  }

  function renderCharSelector() {
    const p = document.getElementById('char-pochacco');
    const a = document.getElementById('char-adai');
    const isChar1 = S.activeChar === 'char1';

    if (p) { p.classList.toggle('selected', isChar1);  p.classList.toggle('not-selected', !isChar1); }
    if (a) { a.classList.toggle('selected', !isChar1); a.classList.toggle('not-selected', isChar1); }

    // Score badges
    const b1 = document.getElementById('char1-score-badge');
    const b2 = document.getElementById('char2-score-badge');
    const fmtScore = (s) => (s > 0 ? '+' : '') + s;
    if (b1) { b1.textContent = fmtScore(S.char1Score); b1.className = 'char-score-badge ' + (S.char1Score > 0 ? 'pos' : S.char1Score < 0 ? 'neg' : 'zero'); }
    if (b2) { b2.textContent = fmtScore(S.char2Score); b2.className = 'char-score-badge ' + (S.char2Score > 0 ? 'pos' : S.char2Score < 0 ? 'neg' : 'zero'); }
    _u3dPop(b1, S.char1Score, 'c1'); _u3dPop(b2, S.char2Score, 'c2'); _u3dSettleDue();

    // 积分's switch: the same thing as tapping a portrait on 首页
    const ws = document.getElementById('who-switch');
    if (ws) ws.innerHTML = ['char1', 'char2'].map(c => {
      const sc = c === 'char1' ? S.char1Score : S.char2Score, on = S.activeChar === c;
      return `<button type="button" class="who-btn ${c}${on ? ' on' : ''}" aria-pressed="${on}" onclick="App.selectChar('${c}')">`
        + `<b>${_escHtml(charDisplayName(c))}</b><span>${fmtScore(sc)}</span></button>`;
    }).join('');

    // Active-for chip
    const chip = document.getElementById('active-for-chip');
    if (chip) {
      chip.textContent = charDisplayName(S.activeChar);
      chip.className   = 'active-char-chip ' + S.activeChar;
    }
  }

  function renderMode() {
    const toggle = document.getElementById('mode-toggle');
    const knob   = document.getElementById('mode-knob');
    const lr     = document.getElementById('label-reward');
    const lp     = document.getElementById('label-punishment');

    if (S.mode === 'reward') {
      toggle.className = 'mode-toggle-wrap reward';
      knob.textContent = '🏆';
      lr.classList.add('active');
      lp.classList.remove('active');
    } else {
      toggle.className = 'mode-toggle-wrap punishment';
      knob.textContent = '😈';
      lr.classList.remove('active');
      lp.classList.add('active');
    }
  }

  async function refresh() {
    S.month = monthKey();
    document.getElementById('month-label').textContent = monthLabel(S.month);
    renderMode();
    renderCharacters();
    renderTogetherBanner();
    // The 周年 theme needs start_date, which only arrives with the config —
    // the boot-time applyTheme() ran before anyone was logged in, and the
    // ticks only re-apply on a new hour band or a new day.
    applyTheme();

    const entries = await Data.getEntries();
    S.entries = _withInFlight(entries);
    _renderLedger();
    // Needs settled history for the lifetime total — fetch in the background
    // so the home page never blocks on it.
    // Needs settled history + letters/photos for the lifetime totals the goal
    // card and the pet both read — fetch in the background so home never waits.
    _loadStatsSources().then(() => {
      renderSharedGoal();
      renderPetBanner();
      _syncPetExp();
    }).catch(() => { renderSharedGoal(); renderPetBanner(); });
    renderSeasonCard();
    renderBdayCard();
    _bdayArmMidnight();
    renderPartnerWeather();
  }

  // Everything on home that is worked out from the ledger. refresh() calls it
  // after a fetch; a save calls it the moment it is tapped (_saveRows).
  function _renderLedger() {
    const { char1, char2, neg1, neg2 } = calcCharScores(S.entries);
    S.char1Score = char1; S.char2Score = char2;
    S.char1NegPts = neg1; S.char2NegPts = neg2;
    S.score = activeScore();

    renderCharSelector();
    renderScore(S.score);
    const info = progressInfo(S.score, S.mode, activeNegPts());
    renderProgress(S.score);
    renderEntryCounts();
    renderCharacterMood(info.pct);
    renderEntries(S.entries);
    renderCategories();
    renderCheckinBanner();
    renderMonthMini();
    renderQuickTop();
  }

  /* ── Points land the moment you tap (CLAUDE.md §7.4) ──
     A save was two round trips — the POST, then a fresh /entries — and the
     score sat still for 1–1.5 s on a phone. Now the rows join the ledger at
     once under a local id and the score moves; when the server answers, each
     row takes its real id, or is taken back out if it failed. refresh() is
     still the only reader of the server's list: it keeps any row still in
     flight, and an id seen twice (a refresh that lands mid-save) counts once.
     Edit and delete wait for the real id — the server has never heard of a
     local one. */
  const _inFlight = new Map();   // local id → row
  function _withInFlight(list) {
    const ids = new Set(list.map(e => e.id));
    const extra = [..._inFlight.values()].filter(r => !ids.has(r.id));
    return extra.length ? _byDate([...extra, ...list]) : list;
  }
  // newest date first; same-day rows keep their order (new ones lead)
  const _byDate = (list) => list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const _stillSaving = (id) => {
    if (!_inFlight.has(id)) return false;
    showToast('还在保存，稍等一下 ⏳');
    return true;
  };
  // Resolves to Promise.allSettled's answer, one per row.
  async function _saveRows(rows) {
    rows.forEach(r => _inFlight.set(r.id, r));
    S.entries = _byDate([...rows, ...S.entries]);
    _renderLedger();
    const done = await Promise.allSettled(rows.map(r => Data.addEntry(r)));
    rows.forEach((r, i) => {
      _inFlight.delete(r.id);
      if (done[i].status === 'fulfilled') {
        const id = done[i].value && done[i].value.id;
        if (id) r.id = id;
      } else {
        S.entries = S.entries.filter(e => e !== r);
      }
    });
    const seen = new Set();
    S.entries = S.entries.filter(e => !seen.has(e.id) && seen.add(e.id));
    _renderLedger();
    if (_heavyStatsLoaded) { renderSharedGoal(); renderPetBanner(); }
    // Catch up with the server behind the screen: real ids everywhere, and
    // anything the partner logged meanwhile.
    if (done.some(d => d.status === 'fulfilled')) refresh().catch(() => {});
    return done;
  }

  /* ── Daily check-in (签到) ── */
  const CHECKIN_CAT = '📅 每日签到';
  const checkinPtsFor = (d = now()) => (d.getDay() === 0 ? 5 : 2);   // Sunday +5, else +2

  // Check-in entries/dates for a given character (defaults to active)
  function checkinEntries(charId = S.activeChar) {
    return S.entries.filter(e => e.catName === CHECKIN_CAT && (e.charId || 'char1') === charId);
  }
  /* A 月末结算 empties S.entries, and with it every check-in this phone could
     see: the same day then checked in a second time (+2 again), and the streak
     started over after every settle (found 12-05). So the phone remembers the
     check-in dates it has seen, per couple and person, for 70 days. A deleted
     check-in is forgotten (forgetCheckin). Per phone, like the games' flags
     (§7.32); a server rule against two on one day is the real guard.        */
  const CK_SEEN = 'ck_seen_v1';
  function _ckStore() { try { return JSON.parse(localStorage.getItem(CK_SEEN) || '{}') || {}; } catch { return {}; } }
  function checkinDatesFor(charId) {
    const set = new Set(checkinEntries(charId).map(e => e.date));
    const all = _ckStore(), k = (S.matchId || 'demo') + '|' + charId, had = all[k] || [];
    const cut = (() => { const d = now(); d.setDate(d.getDate() - 70); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
    had.forEach(d => set.add(d));
    const keep = [...set].filter(d => /^\d{4}-\d\d-\d\d$/.test(d) && d >= cut).sort();
    if (keep.join() !== had.join()) { all[k] = keep; try { localStorage.setItem(CK_SEEN, JSON.stringify(all)); } catch {} }
    return set;
  }
  function forgetCheckin(charId, date) {
    const all = _ckStore(), k = (S.matchId || 'demo') + '|' + charId;
    if (!all[k]) return;
    all[k] = all[k].filter(d => d !== date);
    try { localStorage.setItem(CK_SEEN, JSON.stringify(all)); } catch {}
  }
  function checkinDates() {
    return checkinDatesFor(S.activeChar);
  }
  // Consecutive check-in days ending today (or yesterday if not yet checked today)
  function checkinStreak() {
    const set = checkinDates();
    const fmt = (dt) => `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
    const d = now();
    if (!set.has(fmt(d))) d.setDate(d.getDate() - 1);   // grace: streak can end yesterday
    let streak = 0;
    while (set.has(fmt(d))) { streak++; d.setDate(d.getDate() - 1); }
    return streak;
  }

  // 签到 is a row of 首页's 今天 (both partners' state, a button that checks in);
  // once done it folds into a chip that opens the calendar.
  function renderCheckinBanner() { renderToday(); }

  function openCheckin() {
    const forEl = document.getElementById('checkin-for');
    if (forEl) forEl.textContent = '· ' + charDisplayName(S.activeChar);
    renderCheckinCalendar();
    openModal('modal-checkin');
  }

  function renderCheckinCalendar() {
    const cal = document.getElementById('checkin-calendar');
    if (!cal) return;
    const c1 = checkinDatesFor('char1');
    const c2 = checkinDatesFor('char2');
    const checked = checkinDates();            // active char (for stats/button)
    const today   = todayStr();
    const nowD    = now();
    const year = nowD.getFullYear(), month = nowD.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();      // 0=Sun
    const daysInMonth  = new Date(year, month + 1, 0).getDate();

    // Today status line for both partners.
    // Built entirely with inline styles (plain centered text) so it renders
    // identically no matter what CSS a cached index.html carries — it cannot
    // overlap, wrap mid-text, or shift position.
    const todayEl = document.getElementById('checkin-today');
    if (todayEl) {
      todayEl.setAttribute('style',
        'display:block;text-align:center;font-size:13px;font-weight:700;line-height:1.9;margin:0 0 14px;');
      const w = (charId, color) => {
        const on = (charId === 'char1' ? c1 : c2).has(today);
        return `<span style="white-space:nowrap;display:inline-block;margin:0 8px;color:${on ? color : '#8A94A6'}">${charId==='char1'?'💙':'🩷'} ${_escHtml(charDisplayName(charId))} ${on?'已签到 ✓':'未签到'}</span>`;
      };
      todayEl.innerHTML = w('char1', '#5B9BD5') + w('char2', '#E8609A');
    }

    // Cell inner layout + dots use inline styles only (classes still provide
    // the background tints / today ring, which are safe) — so the dots are
    // pixel-fixed under each date number regardless of any cached CSS.
    const CELL_LAYOUT = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;';
    const dot = (on, color) =>
      `<i style="display:inline-block;width:6.5px;height:6.5px;border-radius:50%;flex-shrink:0;background:${on ? color : 'var(--cal-dot-off, #DCE2EB)'}"></i>`;

    const wk = ['日','一','二','三','四','五','六'];
    let html = '<div class="cal-weekdays">' +
      wk.map((w,i) => `<div class="cal-weekday ${i===0?'sun':''}">${w}</div>`).join('') + '</div>';
    html += '<div class="cal-grid">';
    for (let i = 0; i < firstWeekday; i++) html += '<div class="cal-cell blank"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const ds  = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const dow = new Date(year, month, d).getDay();
      const on1 = c1.has(ds), on2 = c2.has(ds);
      const cls = ['cal-cell'];
      if (dow === 0) cls.push('sun');
      if (on1 || on2) cls.push('any');
      if (ds === today) cls.push('today');
      if (ds > today) cls.push('future');
      html += `<div class="${cls.join(' ')}" style="${CELL_LAYOUT}">
        <span style="line-height:1">${d}</span>
        <span style="display:flex;gap:4px;align-items:center;justify-content:center;height:7px">${dot(on1,'#5B9BD5')}${dot(on2,'#E8609A')}</span>
      </div>`;
    }
    html += '</div>';
    cal.innerHTML = html;

    // Stat cards: streak · this-month days · points earned
    const statsEl = document.getElementById('checkin-stats');
    if (statsEl) {
      const totalPts = checkinEntries().reduce((s, e) => s + (parseInt(e.pts) || 0), 0);
      statsEl.innerHTML = `
        <div class="checkin-stat"><div class="checkin-stat-num streak">🔥 ${checkinStreak()}</div><div class="checkin-stat-label">连续签到</div></div>
        <div class="checkin-stat"><div class="checkin-stat-num days">${checked.size}</div><div class="checkin-stat-label">本月天数</div></div>
        <div class="checkin-stat"><div class="checkin-stat-num pts">+${totalPts}</div><div class="checkin-stat-label">累计积分</div></div>`;
    }

    const isSun = now().getDay() === 0;
    const pts   = checkinPtsFor();

    const btn = document.getElementById('checkin-btn');
    if (btn) {
      btn.classList.toggle('sunday', isSun && !checked.has(today));
      if (checked.has(today)) { btn.disabled = true; btn.textContent = '今天已签到 ✓ 明天再来~'; }
      else { btn.disabled = false; btn.textContent = isSun ? `🎉 周日签到 +${pts} 分` : `今天签到 +${pts} 分`; }
    }

    // Partner "help check in" button — only when partner hasn't checked in today
    const partner   = S.activeChar === 'char1' ? 'char2' : 'char1';
    const paChecked = (partner === 'char1' ? c1 : c2).has(today);
    const pbtn = document.getElementById('checkin-btn-partner');
    if (pbtn) {
      if (paChecked) { pbtn.style.display = 'none'; }
      else {
        pbtn.style.display = '';
        pbtn.disabled = false;
        pbtn.textContent = `💝 帮 ${charDisplayName(partner)} 签到 +${pts}`;
      }
    }
  }

  async function doCheckin(charId = S.activeChar) {
    if (checkinDatesFor(charId).has(todayStr())) { showToast('今天已经签到啦 ✅'); return; }
    const isSun = now().getDay() === 0;
    const pts   = checkinPtsFor();
    const forPartner = charId !== S.activeChar;
    const btnId = forPartner ? 'checkin-btn-partner' : 'checkin-btn';
    const btn = document.getElementById(btnId);
    if (btn) { btn.disabled = true; btn.textContent = '签到中…'; }
    const date = todayStr();
    spawnParticles(true);
    const who = forPartner ? `帮 ${charDisplayName(charId)} ` : '';
    showToast(`📅 ${who}签到成功！+${pts} 分${isSun ? ' 🎉 周日加倍' : ''}`);
    const saving = _saveRows([{
      id: 'e' + Date.now() + '_' + (++_qeSeq),
      catId: '', catName: CHECKIN_CAT, icon: '📅', pts,
      desc: isSun ? '周日签到 🎉' : '每日签到',
      charId, month: date.slice(0, 7), date,
    }]);
    renderCheckinCalendar();          // the day is ticked already; a second tap says so
    const [res] = await saving;
    if (res.status === 'rejected') showToast('签到失败: ' + ((res.reason && res.reason.message) || res.reason));
    renderCheckinCalendar();
  }
  // Check in on behalf of the partner (the non-active character)
  function doCheckinPartner() {
    doCheckin(S.activeChar === 'char1' ? 'char2' : 'char1');
  }


  /* ── 小游戏 — 接零食 (the couple's own pet) and 记忆翻牌 (their own photos) ──
     Asked for 2026-11-17 after a try-out page. Two rules shape all of it:

     · Points are small and capped: each game pays each PERSON at most once a
       day (接零食 up to +3, 翻牌 up to +3), and after that it is just for fun.
       The payout is an ordinary entry — 「🎮 小游戏」 in 本月记录, on both
       phones — so "already paid today" is derived from the ledger (§4), with
       a per-phone flag only as the backstop for a month settled the same day.
     · The player is the login, _me(), never S.activeChar (§6): a game played
       with the whose-points switch on the partner still pays the player.

     Styles are injected from here (mg-*), so a stale cached index.html can't
     leave it unstyled (§7.27), and the overlay sits above 小窝 (125) and the
     装扮 sheet (140) (§1.3). */
  const GAME_CAT = '🎮 小游戏';
  const GAMES = {
    catch: { name: '接零食',   icon: '🦴', how: '一关比一关快：接够数量就过关，躲开辣椒和炸弹', max: 3, unit: '个' },
    cards: { name: '记忆翻牌', icon: '🃏', how: '用你们的照片找出一样的一对，步数有限，一共 4 关', max: 3, unit: '步' },
    puzzle: { name: '照片拼图', icon: '🧩', how: '今日拼图：用你们的一张照片，点挨着空格的那一块，把它拼回原样', max: 3, unit: '步' },
  };
  // The two you play together (coop.js, CLAUDE.md §7.33). They pay differently:
  // the FIRST clear of each level pays once, so replaying never farms points.
  const TOGETHER = {
    coop: { name: '一起回家', icon: '🏠', how: '📖 故事模式「找回我们的相册」、🗺️ 自由选关（50 关、10 个世界）、♾️ 一直走下去：钥匙和锁、气球、涨潮、抬相框、叠罗汉、大炮……两个人都进小屋才算过关', max: 3,
      open: "App.openCoop('home')", payHow: '每一关第一次过关 +1', note: '🤝 可以各用自己的手机一起玩' },
    beat: { name: '默契拍拍', icon: '💓', how: '跟着心跳，两个人在同一刻拍下去，一共 5 关', max: 3,
      open: "App.openCoop('beat')", payHow: '每一关第一次过关 +1', note: '🤝 可以各用自己的手机一起玩' },
    // 🏎️ 卡丁车 and 💣 烟花炸弹 (kartbomb.html in a frame, CLAUDE.md §7.37): the first win on each track or cup, the
    // first clear of each maze — paid like the two above (one key each, never twice, at most +3 a day)
    kart: { name: '卡丁车', icon: '🏎️', how: '九条赛道、樱花杯和云朵杯、影子赛：漂移攒火花冲刺，跳台、蹦床、大风、落叶堆，开出云边会掉下去', max: 3,
      open: "App.openKB('kart')", payHow: '每条赛道第一次拿第一 +1', note: '🤝 可以各用自己的手机一起比，也能一部手机两个人' },
    bomb: { name: '烟花炸弹', icon: '💣', how: '七个地方的迷宫：放烟花炸开箱子，赶跑小云、放小海龟、点冰灯、收糖果、找苹果、穿传送门，最后打败闷闷', max: 3,
      open: "App.openKB('bomb')", payHow: '每个地方第一次过关 +1', note: '🤝 可以各用自己的手机一起闯，也能一部手机两个人' },
  };
  const _gameDef = (g) => GAMES[g] || TOGETHER[g];
  // 接零食 never ends by itself: each level asks for more, falls faster and adds a hazard.
  const catchLevel = (n) => ({
    time: 15,
    need: Math.min(16, n <= 3 ? 6 + n * 2 : 9 + n),          // 8, 10, 12, 13, 14, 15, 16…
    speed: 120 + n * 24,
    gap: Math.max(.26, .64 - n * .06),
    chilli: Math.min(.3, .1 + n * .035),
    bomb: n >= 3 ? Math.min(.14, .05 + (n - 3) * .03) : 0,   // costs a heart
    star: n >= 2 ? .07 : 0,                                   // worth three
  });
  // 翻牌: more pairs, then the same pairs with fewer moves to spare.
  const CARD_LEVELS = [
    { pairs: 6,  cols: 3, limit: 14 },
    { pairs: 8,  cols: 4, limit: 20 },
    { pairs: 10, cols: 4, limit: 25 },
    { pairs: 10, cols: 4, limit: 21 },
  ];
  const _mgFlag = (g, who) => `mg_done_${g}_${who}_${todayStr()}`;
  // Points this person has already been paid for this game today. Derived from
  // the entries (§4); the per-phone number only covers a month settled today.
  function gamePaidToday(g, who = _me()) {
    const today = todayStr();
    const fromLedger = (S.entries || []).filter(e => e.catName === GAME_CAT && e.date === today
        && (e.charId || 'char1') === who && String(e.desc || '').startsWith(_gameDef(g).name))
      .reduce((n, e) => n + (parseInt(e.pts) || 0), 0);
    let local = 0;
    try { local = parseInt(localStorage.getItem(_mgFlag(g, who))) || 0; } catch (e) {}
    return Math.min(_gameDef(g).max, Math.max(fromLedger, local));
  }
  // lv = levels CLEARED in the run. 接零食: 1 / 3 / 5 关 → +1 / +2 / +3. 翻牌: 1 / 2 / 3 关.
  function gamePoints(g, lv) {
    if (g === 'catch') return lv >= 5 ? 3 : lv >= 3 ? 2 : lv >= 1 ? 1 : 0;
    return Math.max(0, Math.min(3, lv));
  }
  // Pays the DIFFERENCE up to what this run earned, so a better run later the
  // same day tops the day up — but a day never pays more than the game's max.
  async function _mgAward(g, want, detail) {
    const who = _me(), paid = gamePaidToday(g, who), pts = Math.min(GAMES[g].max, want) - paid;
    if (pts <= 0) return 0;
    const flag = _mgFlag(g, who);
    try {   // set BEFORE the request: a second finish while it is in flight must not pay twice
      Object.keys(localStorage).filter(k => k.startsWith('mg_done_') && !k.endsWith(todayStr())).forEach(k => localStorage.removeItem(k));
      localStorage.setItem(flag, String(paid + pts));
    } catch (e) {}
    try {
      const date = todayStr();
      await Data.addEntry({
        id: 'e' + Date.now(), catId: '', catName: GAME_CAT, icon: '🎮', pts,
        desc: `${GAMES[g].name} · ${detail}`, charId: who, month: date.slice(0, 7), date,
      });
      await refresh();
      return pts;
    } catch (err) {
      try { paid ? localStorage.setItem(flag, String(paid)) : localStorage.removeItem(flag); } catch (e) {}
      showToast('分数没记上: ' + err.message);
      return 0;
    }
  }
  // Personal records — per person, kept on this phone. { lv, n }: levels cleared,
  // then 接零食's total caught (more is better) or 翻牌's total moves (fewer is better).
  const _mgBestKey = (g, who = _me()) => `mg_best_${g}_${who}`;
  function gameBest(g) {
    try { const b = JSON.parse(localStorage.getItem(_mgBestKey(g)) || 'null'); return b && b.lv >= 0 ? b : null; } catch (e) { return null; }
  }
  function _mgRecord(g, lv, n) {
    const b = gameBest(g);
    const better = !b || lv > b.lv || (lv === b.lv && lv > 0 && (g === 'catch' ? n > b.n : n < b.n));
    if (better && (lv > 0 || !b)) { try { localStorage.setItem(_mgBestKey(g), JSON.stringify({ lv, n })); } catch (e) {} Prog.sync(); }
    return better && lv > 0 && !!b;   // "new record" only when there was one to beat
  }

  /* 🪙 Games pay 小窝币 too (asked 2026-11-30: 「help me build if play game also can earn money to buy items」; the user
     picked 2 a level and 30 a day): every level cleared — replays as well — pays the person holding the phone GC_PER, at
     most GC_DAY a day each, on top of the love points (which stay exactly as they were). A coin from a game is pet EXP ×2,
     like a picked flower (petExpDerived), so the one wallet, the pet's growth and re-adopting all work as they did. Each
     person's coins are in their own progress save ('play', Prog) as one counter per device, so a phone and an iPad add up
     instead of overwriting each other; the partner's come from theirs. game-save keeps every counter growing, never more
     than a day's worth at once and never over a day's cap. */
  const GC_PER = 2, GC_DAY = 30;
  const _gcKey = (who = _me()) => `gc_${who === 'char2' ? 'yy' : 'cs'}`;
  function _gcDev() {
    try { let d = localStorage.getItem('gc_dev'); if (!/^[a-z0-9]{4,12}$/.test(d || '')) { d = Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x'); localStorage.setItem('gc_dev', d); } return d; } catch (e) { return 'phone'; }
  }
  function _gcMap(who = _me()) {
    try { const m = JSON.parse(localStorage.getItem(_gcKey(who)) || '{}'); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; } catch (e) { return {}; }
  }
  const _gcOk = (e) => e && typeof e === 'object' && Number.isInteger(e.t) && e.t >= 0;
  const gcTotal = (m) => Object.values(m || {}).reduce((n, e) => n + (_gcOk(e) ? e.t : 0), 0);
  const gcToday = (m) => { const t = todayStr(); return Object.values(m || {}).reduce((n, e) => n + (_gcOk(e) && e.d === t && Number.isInteger(e.n) ? e.n : 0), 0); };
  // every coin the two of you have won in the games: yours (this phone and your others, as Prog last merged them) and your partner's
  function gameCoinsAll() { return gcTotal(_gcMap()) + Math.max(0, S.gcPartner || 0); }
  // `levels` cleared → { got, today }. The app's toast says so, unless the game's own result card does (quiet).
  function gameCoins(levels, label, quiet) {
    const want = Math.max(0, Math.floor(+levels || 0)) * GC_PER, m = _gcMap(), used = gcToday(m);
    if (!want) return { got: 0, today: used };
    const got = Math.max(0, Math.min(want, GC_DAY - used));
    if (got) {
      const dev = _gcDev(), today = todayStr(), e = _gcOk(m[dev]) ? m[dev] : { t: 0, d: today, n: 0 };
      if (e.d !== today) { e.d = today; e.n = 0; }
      e.t += got; e.n = (Number.isInteger(e.n) ? e.n : 0) + got; m[dev] = e;
      try { localStorage.setItem(_gcKey(), JSON.stringify(m)); } catch (err) {}
      try { _syncPetExp(); } catch (err) {}
      Prog.sync();
    }
    if (!quiet) showToast(got ? `🪙 +${got} 小窝币 · ${label}（今天 ${used + got}/${GC_DAY}）` : `🪙 今天玩游戏的 ${GC_DAY} 个小窝币拿满了，明天再来`);
    return { got, today: used + got };
  }

  function _mgStyle() {
    if (document.getElementById('mg-style')) return;
    const st = document.createElement('style');
    st.id = 'mg-style';
    st.textContent = `
.mg-root{position:fixed;inset:0;z-index:150;display:flex;flex-direction:column;align-items:center;background:linear-gradient(180deg,#FFF3F8,#F1EBFF);color:#3A2F4F;font-family:inherit;padding:calc(10px + env(safe-area-inset-top,0px)) 16px calc(16px + env(safe-area-inset-bottom,0px));box-sizing:border-box;overflow-y:auto;animation:mg-in .28s ease-out}
html[data-theme="dark"] .mg-root{background:linear-gradient(180deg,#1E1A33,#2A1C36);color:#EEE8F6}
@keyframes mg-in{from{opacity:0;transform:translateY(14px)}}
.mg-col{width:100%;max-width:460px;display:flex;flex-direction:column;gap:12px;flex:1;min-height:0}
.mg-top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.mg-title{font-size:20px;font-weight:800;margin:0}
.mg-x{width:44px;height:44px;border-radius:50%;border:0;background:rgba(120,100,160,.14);color:inherit;font-size:18px;cursor:pointer}
.mg-how{font-size:14px;opacity:.78;margin:0;line-height:1.5}
.mg-coins{margin:0;padding:9px 12px;border-radius:12px;background:rgba(255,196,77,.18);color:inherit;font-size:14px;font-weight:700;line-height:1.45}
.mg-coins.mg-paid{opacity:.7}
.mg-pick{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:16px;border-radius:20px;border:1.5px solid rgba(160,130,200,.28);background:rgba(255,255,255,.82);color:inherit;font-family:inherit;cursor:pointer;box-shadow:0 10px 20px -14px rgba(90,60,150,.5)}
html[data-theme="dark"] .mg-pick{background:rgba(255,255,255,.07);border-color:rgba(200,180,255,.2)}
.mg-pick:active{transform:scale(.98)}
.mg-pick .mg-ic{min-width:52px;height:52px;border-radius:16px;display:grid;place-items:center;font-size:28px;background:linear-gradient(180deg,#FFE3EE,#FFD0E2);position:relative}
.mg-pick .mg-ic .mg-anv{position:absolute;right:-6px;top:-6px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font:900 13px/1 system-ui,sans-serif;color:#6A4208;background:radial-gradient(circle at 35% 30%,#FFF4C2,#F7C24E 55%,#C98A1E);box-shadow:0 2px 6px rgba(160,100,20,.45),inset 0 -1px 0 rgba(0,0,0,.15);pointer-events:none}
html[data-theme="dark"] .mg-pick .mg-ic{background:linear-gradient(180deg,#4A2A52,#3B2248)}
.mg-pick b{display:block;font-size:16.5px;margin-bottom:2px}
.mg-pick span{font-size:13px;line-height:1.45;display:block}
.mg-pick span span:not([class]){opacity:.78}
.mg-pick .mg-pay{margin-top:5px;font-weight:700;opacity:1;color:#B23A72}
html[data-theme="dark"] .mg-pick .mg-pay{color:#FF9CC4}
.mg-pick .mg-pay.mg-paid{color:#5E7A68}
html[data-theme="dark"] .mg-pick .mg-pay.mg-paid{color:#8FD0A8}
.mg-hud{display:flex;justify-content:space-between;font-weight:800;font-size:16px;font-variant-numeric:tabular-nums}
.mg-field{position:relative;flex:1;min-height:260px;max-height:68vh;border-radius:22px;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;background:radial-gradient(circle at 84% 13%,#FFF6C8 0 5.5%,rgba(255,236,160,.45) 6% 11%,rgba(255,236,160,0) 16%),radial-gradient(ellipse 15% 4.5% at 22% 17%,rgba(255,255,255,.95) 60%,rgba(255,255,255,0) 100%),radial-gradient(ellipse 10% 3.6% at 31% 15%,rgba(255,255,255,.95) 60%,rgba(255,255,255,0) 100%),radial-gradient(ellipse 12% 3.6% at 64% 30%,rgba(255,255,255,.8) 60%,rgba(255,255,255,0) 100%),radial-gradient(circle at 12% 88%,#FFF 0 .9%,transparent 1.1%),radial-gradient(circle at 38% 93%,#FFD1E3 0 1%,transparent 1.2%),radial-gradient(circle at 71% 90%,#FFF3A8 0 .9%,transparent 1.1%),radial-gradient(circle at 90% 95%,#FFD1E3 0 1%,transparent 1.2%),radial-gradient(130% 22% at 30% 84%,#A6DE8F 49%,transparent 50%),radial-gradient(120% 20% at 85% 86%,#98D683 49%,transparent 50%),linear-gradient(180deg,#BFE6FF 0%,#E6F4FF 48%,#FFEAF3 78%,#8FCF7B 78.2%,#77BD68 100%)}
html[data-theme="dark"] .mg-field{background:radial-gradient(circle at 82% 14%,#FFF2C6 0 5%,rgba(255,240,200,.16) 5.5% 12%,rgba(255,240,200,0) 16%),radial-gradient(circle at 15% 12%,#FFF8DC 0 .5%,transparent .7%),radial-gradient(circle at 34% 24%,#FFF8DC 0 .4%,transparent .6%),radial-gradient(circle at 58% 9%,#FFF8DC 0 .5%,transparent .7%),radial-gradient(circle at 67% 36%,#FFF8DC 0 .35%,transparent .55%),radial-gradient(circle at 26% 44%,#FFF8DC 0 .35%,transparent .55%),radial-gradient(circle at 91% 40%,#FFF8DC 0 .4%,transparent .6%),radial-gradient(130% 22% at 30% 84%,#3F3A7E 49%,transparent 50%),radial-gradient(120% 20% at 85% 86%,#38346F 49%,transparent 50%),linear-gradient(180deg,#1C2150 0%,#2C2860 50%,#3E2F6E 78%,#2F2B63 78.2%,#262256 100%)}
.mg-field canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.mg-pet{position:absolute;bottom:4%;left:0;width:24%;max-width:120px;pointer-events:none;will-change:transform}
.mg-pet-in{transform-origin:50% 100%;filter:drop-shadow(0 6px 5px rgba(60,30,20,.28))}
.mg-pet svg{width:100%;height:auto;display:block}
.mg-pet-in.mg-ouch{animation:mg-ouch .35s}
@keyframes mg-ouch{25%{transform:rotate(-9deg)}75%{transform:rotate(9deg)}}
.mg-pet-in.mg-yum{animation:mg-yum .26s ease-out}
@keyframes mg-yum{35%{transform:scale(1.12,.86)}70%{transform:scale(.95,1.07)}}
.mg-tbar{height:7px;margin-top:-4px;border-radius:99px;background:rgba(150,120,190,.18);overflow:hidden}
.mg-tbar i{display:block;height:100%;border-radius:inherit;transform-origin:0 50%;background:linear-gradient(90deg,#7FD0A0,#5BB8E8)}
.mg-tbar i.mg-low{background:linear-gradient(90deg,#FF8A7A,#F2557A)}
.mg-cover{position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,246,250,.72);text-align:center;padding:18px}
html[data-theme="dark"] .mg-cover{background:rgba(24,20,40,.74)}
.mg-cover>div{display:flex;flex-direction:column;gap:10px;align-items:center;max-width:300px}
.mg-big{font-size:24px;font-weight:800;margin:0}
.mg-line{font-size:14.5px;margin:0;line-height:1.5}
.mg-line.mg-win{font-weight:800;color:#B23A72}
html[data-theme="dark"] .mg-line.mg-win{color:#FF9CC4}
.mg-btn{min-height:50px;padding:0 26px;border:0;border-radius:17px;cursor:pointer;color:#fff;font-weight:800;font-size:16px;line-height:1;font-family:inherit;background:linear-gradient(180deg,#F57FB0,#E0508F);box-shadow:inset 0 2px 0 rgba(255,255,255,.4),0 10px 18px -10px rgba(220,70,140,.8)}
.mg-btn:active{transform:scale(.97)}
.mg-btn.mg-ghost{background:transparent;box-shadow:none;color:inherit;border:1.5px solid rgba(150,120,190,.4)}
.mg-cards{display:grid;grid-template-columns:repeat(var(--mg-cols,3),minmax(0,1fr));gap:8px;perspective:900px;width:100%;max-width:calc(var(--mg-cols,3) * 112px);margin:0 auto}
.mg-hearts{letter-spacing:1px}
.mg-hud span{white-space:nowrap}
.mg-banner{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);padding:12px 22px;border-radius:18px;background:rgba(255,255,255,.92);color:#3A2F4F;font-weight:800;font-size:19px;text-align:center;pointer-events:none;box-shadow:0 12px 24px -12px rgba(90,60,150,.6);animation:mg-in .25s ease-out;white-space:nowrap}
html[data-theme="dark"] .mg-banner{background:rgba(44,38,70,.94);color:#EEE8F6}
.mg-best{font-size:12.5px;opacity:.8;margin:0}
.mg-card{position:relative;aspect-ratio:1;border:0;padding:0;background:transparent;cursor:pointer;border-radius:16px}
.mg-card i{position:absolute;inset:0;border-radius:16px;backface-visibility:hidden;-webkit-backface-visibility:hidden;transition:transform .42s cubic-bezier(.3,.8,.3,1);display:grid;place-items:center;overflow:hidden;font-style:normal;pointer-events:none}
.mg-card .mg-back{background:linear-gradient(145deg,#F9A8C9,#C9A2F5);box-shadow:inset 0 2px 0 rgba(255,255,255,.5),0 8px 14px -10px rgba(120,60,160,.7);font-size:24px;color:#fff}
.mg-card .mg-face{background:#fff;transform:rotateY(180deg);font-size:38px;box-shadow:0 8px 14px -10px rgba(120,60,160,.7)}
html[data-theme="dark"] .mg-card .mg-face{background:#352E52}
.mg-card .mg-face img{width:100%;height:100%;object-fit:cover;display:block}
.mg-card.mg-up .mg-back{transform:rotateY(180deg)}
.mg-card.mg-up .mg-face{transform:rotateY(360deg)}
.mg-card.mg-ok .mg-face{outline:3px solid #5BC08A;outline-offset:-3px}
.mg-card.mg-ok{animation:mg-pair .5s .3s cubic-bezier(.3,1.6,.5,1) both}
@keyframes mg-pair{0%{transform:scale(1)}40%{transform:scale(1.09)}100%{transform:scale(1)}}
.mg-card.mg-ok::after{content:'💗';position:absolute;left:50%;top:42%;font-size:26px;line-height:1;pointer-events:none;opacity:0;animation:mg-float .9s .35s ease-out both}
@keyframes mg-float{0%{opacity:0;transform:translate(-50%,0) scale(.5)}25%{opacity:1;transform:translate(-50%,-14px) scale(1.15)}100%{opacity:0;transform:translate(-50%,-56px) scale(1)}}
.mg-card.mg-no{animation:mg-shake .32s}
@keyframes mg-shake{25%{transform:translateX(-5px) rotate(-2deg)}75%{transform:translateX(5px) rotate(2deg)}}
.mg-card:focus-visible{outline:3px solid #3F7FC4;outline-offset:2px}
.mg-result{display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center;padding:6px 0 4px}
.mg-open{margin-top:10px}
.pz-sizes{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.pz-size{min-height:48px;border-radius:15px;border:1.5px solid rgba(160,130,200,.3);background:rgba(255,255,255,.82);font-weight:800;font-size:15px;line-height:1.1;font-family:inherit;color:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
.pz-size small{font-size:11px;font-weight:700;opacity:.72}
.pz-size[aria-pressed="true"]{color:#fff;border-color:transparent;background:linear-gradient(180deg,#F57FB0,#E0508F);box-shadow:0 8px 16px -8px rgba(220,70,140,.8)}
html[data-theme="dark"] .pz-size{background:rgba(255,255,255,.07);border-color:rgba(200,180,255,.2)}
html[data-theme="dark"] .pz-size[aria-pressed="true"]{background:linear-gradient(180deg,#F57FB0,#E0508F)}
.pz-board{position:relative;width:min(100%,440px);aspect-ratio:1;margin:0 auto;border-radius:18px;background:rgba(120,100,160,.16);box-shadow:inset 0 2px 8px rgba(60,40,100,.2);overflow:hidden;touch-action:manipulation;flex:none}
.pz-tile{position:absolute;left:0;top:0;border:0;padding:0;border-radius:9px;cursor:pointer;background-color:#E8DFF0;background-repeat:no-repeat;box-shadow:inset 0 0 0 1px rgba(255,255,255,.4),0 2px 6px rgba(40,20,80,.22);transition:transform .14s ease}
.pz-tile:focus-visible{outline:3px solid #3F7FC4;outline-offset:-3px;z-index:2}
.pz-board.pz-won .pz-tile{box-shadow:none;border-radius:2px}
.pz-board.pz-instant .pz-tile{transition:none}
.pz-full{position:absolute;inset:0;z-index:5;background-repeat:no-repeat;pointer-events:none;border-radius:18px}
.pz-board.pz-won::after{content:"";position:absolute;inset:0;border-radius:18px;box-shadow:inset 0 0 0 4px rgba(255,255,255,.85);pointer-events:none;animation:pz-glow 1.2s ease-out}
@keyframes pz-glow{from{box-shadow:inset 0 0 0 10px rgba(255,200,230,.95)}}
.pz-peek{border:0;border-radius:99px;padding:0 14px;min-height:36px;font-weight:700;font-size:13.5px;line-height:1;font-family:inherit;color:inherit;background:rgba(120,100,160,.16);cursor:pointer}
.pz-caption{margin:0;font-size:13px;opacity:.78;text-align:center;line-height:1.5}
.pz-again{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
@media (prefers-reduced-motion:reduce){.pz-tile{transition:none}.pz-board.pz-won::after{animation:none}}
@media (prefers-reduced-motion:reduce){.mg-root{animation:none}.mg-card i{transition:none}.mg-pet-in.mg-ouch,.mg-pet-in.mg-yum,.mg-card.mg-ok,.mg-card.mg-no{animation:none}.mg-card.mg-ok::after{display:none}}`;
    document.head.appendChild(st);
  }

  // The home card. Reported the same day the games shipped: 「why can't I see
  // the mini game」 — the only door was inside 小窝. It wears 每日签到's own
  // classes, so it cannot drift from the home stack's width, inset and gap (§7.255).
  // The door on 一起 (and 首页's 今天 nudges until the day's first points). Reported
  // the day the games shipped: 「why can't I see the mini game」 — a door two
  // screens deep does not exist.
  function _mgHomeCard() {
    const sub = document.getElementById('mg-home-sub');
    if (sub) {
      const leftToday = Object.keys(GAMES).concat(Object.keys(TOGETHER)).filter(g => gamePaidToday(g) < _gameDef(g).max).length;
      sub.innerHTML = leftToday ? `<b>今天还能拿分</b> · ${Object.keys(GAMES).length + Object.keys(TOGETHER).length} 个游戏` : '今天的分拿满啦 · 还能随便玩';
    }
    renderToday();
  }

  let _mg = null;   // the game in play; read (and nudged) by the tests
  function closeGames() {
    // Leaving mid-run still banks the levels already cleared.
    if (_mg && _mg.bank && !_mg.settled) { try { _mg.bank(); } catch (e) {} }
    if (_mg) { _mg.over = true; if (_mg.stop) try { _mg.stop(); } catch (e) {} }
    _mg = null;
    document.removeEventListener('keydown', _mgKey);
    document.querySelector('.mg-root')?.remove();
    _gameCover();
  }
  function _mgKey(e) {
    if (e.key === 'Escape') return closeGames();
    if (_mg && _mg.key && !e.ctrlKey && !e.metaKey && !e.altKey && _mg.key(e)) return;   // 照片拼图: the arrow keys slide a piece
    if (_mg && _mg.game === 'catch' && !_mg.over && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      _mg.x = Math.max(.08, Math.min(.92, _mg.x + (e.key === 'ArrowLeft' ? -.07 : .07)));
      e.preventDefault();
    }
  }
  function _mgShell(title, inner) {
    _mgStyle();
    closeGames();
    const root = document.createElement('div');
    root.className = 'mg-root';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', title);
    root.innerHTML = `<div class="mg-col"><div class="mg-top"><h3 class="mg-title">${title}</h3>`
      + `<button type="button" class="mg-x" aria-label="关闭" onclick="App.closeGames()">✕</button></div>${inner}</div>`;
    document.body.appendChild(root);
    document.addEventListener('keydown', _mgKey);
    _gameCover();
    return root;
  }
  const _mgPayLine = (g) => {
    const paid = gamePaidToday(g), max = GAMES[g].max, b = gameBest(g);
    const best = !(b && b.lv > 0) ? '' : g === 'puzzle'
      ? `<span class="mg-best">🏆 最高纪录：拼好 ${PUZZLE_N[b.lv - 1]}×${PUZZLE_N[b.lv - 1]} · 用了 ${b.n} 步</span>`
      : `<span class="mg-best">🏆 最高纪录：过了 ${b.lv} 关${g === 'catch' ? ` · 接到 ${b.n} 个` : ` · 用了 ${b.n} 步`}</span>`;
    return (paid >= max ? `<span class="mg-pay mg-paid">今天的 +${max} 分拿满啦 · 还可以随便玩</span>`
      : paid ? `<span class="mg-pay">今天已拿 +${paid} 分 · 玩得更好还能再拿 +${max - paid}</span>`
      : `<span class="mg-pay">今天最多 +${max} 分</span>`) + best;
  };

  function openGames() {
    const together = Object.keys(TOGETHER).map(g => {
      const paid = gamePaidToday(g), max = TOGETHER[g].max;
      return `<button type="button" class="mg-pick" data-g="${g}" onclick="${TOGETHER[g].open}">`
        + `<span class="mg-ic">${TOGETHER[g].icon}${_anvHas(g) ? '<span class="mg-anv" aria-label="两周年纪念">2</span>' : ''}</span><span><b>${TOGETHER[g].name}</b><span>${TOGETHER[g].how}</span>`
        + `<span class="mg-pay${paid >= max ? ' mg-paid' : ''}">${paid >= max ? `今天的 +${max} 分拿满啦 · 还可以随便玩` : `${TOGETHER[g].payHow} · 今天最多 +${max}${paid ? ` · 已拿 +${paid}` : ''}`}</span>`
        + `<span class="mg-best">${TOGETHER[g].note}</span></span></button>`;
    }).join('');
    const gcNow = gcToday(_gcMap());
    _mgShell('🎮 小游戏', `<p class="mg-coins${gcNow >= GC_DAY ? ' mg-paid' : ''}">🪙 每过一关 +${GC_PER} 小窝币，买小窝和我们的家的东西 · 今天 ${gcNow}/${GC_DAY}</p>` + together + Object.keys(GAMES).map(g =>
      `<button type="button" class="mg-pick" data-g="${g}" onclick="App.playGame('${g}')">`
      + `<span class="mg-ic">${GAMES[g].icon}</span><span><b>${GAMES[g].name}</b><span>${GAMES[g].how}</span>${_mgPayLine(g)}</span></button>`
    ).join('') + `<p class="mg-how">每个游戏每人每天最多 +3 分，会出现在「本月记录」里，两个人都看得到。每过一关还有 +${GC_PER} 🪙 小窝币（重玩也算，每人每天最多 ${GC_DAY} 个），在小窝和我们的家买东西。最高纪录和过了哪些关存在你的账号里，换手机也都在。</p>`);
    // another phone may have played since: what it saved comes in, and the list redraws if it changed
    if (!_mgListSyncing) {
      _mgListSyncing = true;
      Prog.sync().then((learned) => { _mgListSyncing = false; if (learned && !_mg && document.querySelector('.mg-root .mg-pick')) openGames(); }, () => { _mgListSyncing = false; });
    }
  }
  var _mgListSyncing = false;

  /* ── 一起回家 and 默契拍拍 live in coop.js, fetched the first time either opens ── */
  let _coopP = null;
  function _coopLoad() {
    if (window.CoopGames) return Promise.resolve();
    if (_coopP) return _coopP;
    const load = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src + '?v=' + encodeURIComponent(APP_VERSION); s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    // CS and YY in 3D come from hero3d.js (shared with 烟花炸弹 and 卡丁车); if it doesn't load, 一起回家 draws them flat
    _coopP = (window.Hero3D ? Promise.resolve() : load('hero3d.js').catch(() => {}))
      .then(() => load('coop.js'))
      .then(() => { if (!window.CoopGames) throw new Error('coop.js'); })
      .catch((e) => { _coopP = null; throw new Error('coop.js'); });
    return _coopP;
  }
  /* ── Your progress in the games follows you to every phone (game-save 'play', one slot each) ──
     一起回家's levels, stars and times, the levels that have already paid their first-clear point, and
     接零食 / 翻牌 records lived only on the phone that played them: a new phone started over, and could
     pay a level a second time. Each phone now merges what it has with what is saved — more levels, every
     star, the fastest time, every level paid, the better record — writes the result back to itself, and
     saves it. The merge never loses anything, so a write refused because another phone saved first just
     merges again. Only the owner writes their slot (the function refuses the partner). */
  const Prog = (() => {
    let busy = null, again = false, doneAt = 0;
    const who = () => _me(), ck = () => (_me() === 'char2' ? 'yy' : 'cs');
    const J = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
    const W = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    const K = { coop: () => `cg_save3_${ck()}`, paid: (g) => `cg_paid_${g}_${who()}`, best: (g) => `mg_best_${g}_${who()}`,
      // 🛠️ 关卡编辑: the levels you made, the ones you deleted (so another phone doesn't bring them back), how you did on your partner's
      lv: () => `cg_lv_${ck()}`, lvdel: () => `cg_lvdel_${ck()}`, pl: () => `cg_pl_${ck()}`,
      // 🏎️ 卡丁车 / 💣 烟花炸弹: the best place and time on each track, the stars and time of each maze, the cups
      kb: () => `kb_prog_${ck()}`,
      // 🪙 the coins won in the games, one counter per device
      gc: () => `gc_${ck()}`,
      // 💞 the gold 「2」: the day each game's two-year piece was cleared in its first week, kept for ever
      anv: () => `anv_keep_${ck()}` };
    const local = () => ({ v: 1, coop: J(K.coop(), null),
      paid: Object.fromEntries(Object.keys(TOGETHER).map(g => [g, J(K.paid(g), [])])),
      mg: Object.fromEntries(Object.keys(GAMES).map(g => [g, J(K.best(g), null)])),
      lv: J(K.lv(), []), lvdel: J(K.lvdel(), []), pl: J(K.pl(), {}), kb: J(K.kb(), null), gc: J(K.gc(), {}), anv: J(K.anv(), {}) });
    function mergeGc(a, b) {   // one counter per device, each only grows: the bigger of each (the later day on a tie)
      const out = {};
      for (const src of [a, b]) if (src && typeof src === 'object' && !Array.isArray(src)) for (const [k, e] of Object.entries(src)) {
        if (!/^[a-z0-9]{1,12}$/.test(k) || !e || typeof e !== 'object' || !Number.isInteger(e.t) || e.t < 0) continue;
        const q = out[k], d = String(e.d || '').slice(0, 10);
        if (!q || e.t > q.t || (e.t === q.t && d > q.d)) out[k] = { t: e.t, d, n: Number.isInteger(e.n) && e.n >= 0 ? e.n : 0 };
      }
      return out;
    }
    function mergeAnv(a, b) {   // 💞 keepsakes: every game either device has, each on the earlier day
      const out = {};
      for (const src of [a, b]) if (src && typeof src === 'object' && !Array.isArray(src)) for (const [g, d] of Object.entries(src)) {
        if (!['kart', 'bomb', 'coop'].includes(g) || !/^\d{4}-\d{2}-\d{2}$/.test(String(d))) continue;
        if (!out[g] || d < out[g]) out[g] = d;
      }
      return out;
    }
    function mergeKb(a, b) {   // the better of each: a lower place, a shorter time, more stars, a cup won anywhere
      const src = [a, b].filter((x) => x && typeof x === 'object');
      if (!src.length) return null;
      const out = { kart: {}, bomb: {} };
      for (const s2 of src) {
        for (const [id, r] of Object.entries(s2.kart && typeof s2.kart === 'object' ? s2.kart : {})) {
          if (id === 'cup') { out.kart.cup = Math.max(out.kart.cup || 0, Number(r) || 0); continue; }
          if (!r || typeof r !== 'object') continue;
          const q = out.kart[id] || {}, place = Math.min(q.place || 9, r.place || 9), time = Math.min(q.time || 1e9, r.time || 1e9);
          out.kart[id] = {}; if (place < 9) out.kart[id].place = place; if (time < 1e9) out.kart[id].time = time;
        }
        for (const [id, r] of Object.entries(s2.bomb && typeof s2.bomb === 'object' ? s2.bomb : {})) {
          if (!r || typeof r !== 'object') continue;
          const q = out.bomb[id] || {}, time = Math.min(q.time || 1e9, r.time || 1e9);
          out.bomb[id] = { stars: Math.max(q.stars || 0, r.stars || 0) }; if (time < 1e9) out.bomb[id].time = time;
        }
      }
      return out;
    }
    const okMg = (b) => b && typeof b === 'object' && b.lv >= 0;
    const betterMg = (g, a, b) => !okMg(a) ? (okMg(b) ? b : null) : !okMg(b) ? a : a.lv !== b.lv ? (a.lv > b.lv ? a : b) : ((g === 'catch' ? a.n >= b.n : a.n <= b.n) ? a : b);
    function merge(a, b) {
      a = a && typeof a === 'object' ? a : {}; b = b && typeof b === 'object' ? b : {};
      const ca = a.coop && typeof a.coop === 'object' ? a.coop : null, cb = b.coop && typeof b.coop === 'object' ? b.coop : null;
      let coop = ca || cb;
      if (ca && cb) {
        const best = { ...(ca.best || {}) };
        for (const [id, r] of Object.entries(cb.best || {})) {
          const q = best[id];
          if (!q) { best[id] = r; continue; }
          const ts = [q.t, r.t].filter(x => typeof x === 'number' && x > 0);
          best[id] = { t: ts.length ? Math.min(...ts) : (q.t || r.t), sm: [0, 1, 2].map(k => !!((q.sm || [])[k] || (r.sm || [])[k])), h: Math.max(q.h || 0, r.h || 0) };
        }
        coop = { ...ca, ...cb, unlocked: Math.max(ca.unlocked || 1, cb.unlocked || 1), best };
        // 📖 the story's comics seen on either phone (a phone that saw the opening shouldn't make the other one see it as new)
        const seen = Object.assign({}, ca.seen && typeof ca.seen === 'object' ? ca.seen : {}, cb.seen && typeof cb.seen === 'object' ? cb.seen : {});
        if (Object.keys(seen).length) coop.seen = seen; else delete coop.seen;
        // 📅 今日之路: the farther walk of the same day (a newer day replaces an older one)
        const da = ca.day && ca.day.date ? ca.day : null, db = cb.day && cb.day.date ? cb.day : null;
        const dd = !da ? db : !db ? da : da.date !== db.date ? (da.date > db.date ? da : db) : (db.d > da.d ? db : da);
        if (dd) coop.day = dd; else delete coop.day;
        // ♾️ 一直走下去: the farther run (more 段, then more 💗) — whichever phone walked it
        const ea = ca.endless && ca.endless.d > 0 ? ca.endless : null, eb = cb.endless && cb.endless.d > 0 ? cb.endless : null;
        const ee = !ea ? eb : !eb ? ea : (eb.d > ea.d || (eb.d === ea.d && (eb.h || 0) > (ea.h || 0))) ? eb : ea;
        if (ee) coop.endless = ee; else delete coop.endless;
      }
      const paid = {}, mg = {};
      for (const g of new Set([...Object.keys(a.paid || {}), ...Object.keys(b.paid || {})])) paid[g] = [...new Set([...((a.paid || {})[g] || []), ...((b.paid || {})[g] || [])])].filter(x => typeof x === 'string').sort();
      for (const g of new Set([...Object.keys(a.mg || {}), ...Object.keys(b.mg || {})])) mg[g] = betterMg(g, (a.mg || {})[g], (b.mg || {})[g]);
      // made levels: every one either phone has, the newer edit of each, never one deleted on either; results: the best of both
      const lvdel = [...new Set([...(Array.isArray(a.lvdel) ? a.lvdel : []), ...(Array.isArray(b.lvdel) ? b.lvdel : [])].filter(x => typeof x === 'string'))].slice(-40);
      const byId = new Map();
      for (const l of [...(Array.isArray(a.lv) ? a.lv : []), ...(Array.isArray(b.lv) ? b.lv : [])]) {
        if (!l || typeof l !== 'object' || typeof l.id !== 'string' || typeof l.r !== 'string' || lvdel.includes(l.id)) continue;
        const q = byId.get(l.id); if (!q || (l.at || 0) > (q.at || 0)) byId.set(l.id, l);
      }
      const lv = [...byId.values()].sort((p, q) => (q.at || 0) - (p.at || 0) || (p.id < q.id ? -1 : 1)).slice(0, 6);
      const pl = {};
      for (const src of [a.pl, b.pl]) if (src && typeof src === 'object') for (const [id, r] of Object.entries(src)) {
        if (!r || typeof r !== 'object') continue;
        const q = pl[id];
        pl[id] = !q ? { t: r.t, sm: [0, 1, 2].map(k => !!(r.sm || [])[k]), at: r.at || 0 }
          : { t: Math.min(q.t || 1e9, r.t || 1e9), sm: [0, 1, 2].map(k => !!(q.sm[k] || (r.sm || [])[k])), at: Math.max(q.at || 0, r.at || 0) };
      }
      // (no 一起回家 save yet: leave it out — \`coop: null\` made the server refuse the whole write, so someone who had only
      // played the mini games or made a level never had any of it saved; found by coop-editor-live-test)
      const out = { v: 1 };
      if (coop) out.coop = coop;
      const kb = mergeKb(a.kb, b.kb); if (kb) out.kb = kb;
      const gc = mergeGc(a.gc, b.gc); if (Object.keys(gc).length) out.gc = gc;
      const anv = mergeAnv(a.anv, b.anv); if (Object.keys(anv).length) out.anv = anv;
      return Object.assign(out, { paid, mg, lv, lvdel, pl });
    }
    function writeLocal(m) {
      if (m.coop) W(K.coop(), m.coop);
      for (const [g, list] of Object.entries(m.paid)) W(K.paid(g), list);
      for (const [g, b] of Object.entries(m.mg)) if (b) W(K.best(g), b);
      W(K.lv(), m.lv); W(K.lvdel(), m.lvdel); W(K.pl(), m.pl);
      if (m.kb) W(K.kb(), m.kb);
      if (m.gc) W(K.gc(), m.gc);
      if (m.anv) W(K.anv(), m.anv);
    }
    // → true when this phone learned something from another one
    async function run() {
      if (!S.usingSN || !S.matchId || !S.apiKey) return false;   // demo: there is only this phone
      const slot = who();
      let srv = await Data.getGameSave('play', slot), learned = false;
      for (let tries = 0; tries < 4; tries++) {
        // What this phone has is read AFTER the wait, and written back in the same breath: a level cleared
        // while the save was on its way must not be overwritten by the older copy read before it.
        const mine = local(), merged = merge(mine, srv.data);
        if (JSON.stringify(merge(mine, {})) !== JSON.stringify(merged)) learned = true;
        writeLocal(merged);
        if (JSON.stringify(merge(srv.data, {})) === JSON.stringify(merged)) { doneAt = Date.now(); return learned; }   // the save already has it all
        try { await Data.putGameSave('play', merged, srv.rev, slot); doneAt = Date.now(); return learned; }
        catch (e) { if (e && e.stale) { srv = { data: e.data, rev: e.rev }; continue; } throw e; }
      }
      return learned;
    }
    // one at a time; a change made while one is running gets a run of its own straight after
    function sync() {
      if (busy) { again = true; return busy; }
      busy = run().catch(() => false).finally(() => { busy = null; if (again) { again = false; sync(); } });
      return busy;
    }
    return { sync, merge, local, idle: () => busy || Promise.resolve(false), age: () => (doneAt ? Date.now() - doneAt : Infinity) };
  })();
  const _cgKey = (g, who) => `cg_paid_${g}_${who}`;
  function _cgPaidKeys(g, who = _me()) { try { return JSON.parse(localStorage.getItem(_cgKey(g, who)) || '[]'); } catch (e) { return []; } }
  // +1 for the FIRST clear of a level, for the person holding this phone (§6),
  // at most +3 a day. Remembered before the request, like _mgAward, so two
  // finishes in flight can't both pay.
  async function _cgPay(g, key, detail) {
    const who = _me(), keys = _cgPaidKeys(g, who);
    if (keys.includes(key)) return { pts: 0, why: 'again' };
    const paid = gamePaidToday(g, who);
    if (paid >= TOGETHER[g].max) return { pts: 0, why: 'cap' };
    try { localStorage.setItem(_cgKey(g, who), JSON.stringify(keys.concat(key))); localStorage.setItem(_mgFlag(g, who), String(paid + 1)); } catch (e) {}
    try {
      const date = todayStr();
      await Data.addEntry({ id: 'e' + Date.now(), catId: '', catName: GAME_CAT, icon: '🎮', pts: 1,
        desc: `${TOGETHER[g].name} · ${detail}`, charId: who, month: date.slice(0, 7), date });
      refresh().catch(() => {});
      Prog.sync();   // the level has paid: every phone of yours should know
      return { pts: 1 };
    } catch (err) {
      try { localStorage.setItem(_cgKey(g, who), JSON.stringify(keys)); paid ? localStorage.setItem(_mgFlag(g, who), String(paid)) : localStorage.removeItem(_mgFlag(g, who)); } catch (e) {}
      showToast('分数没记上: ' + err.message);
      return { pts: 0, why: 'error' };
    }
  }
  function _coopApi() {
    let pet = null;
    try { if (S.petSpecies) pet = { svg: petSvg(petStageInfo().idx), name: S.petName || '' }; } catch (e) {}
    return {
      me: _me() === 'char2' ? 'yy' : 'cs',
      names: { cs: charDisplayName('char1'), yy: charDisplayName('char2') },
      online: !!(S.usingSN && S.matchId && S.apiKey),
      pet,
      // 💞 两年的路: open from the couple's second anniversary (and it stays); counted from their start date; the gold 「2」
      annivOpen: () => _annivTwoOpen(), startDate: () => String(S.startDate || ''), keep: (g) => _anvKeep(g),
      live: { want: (on) => Live.want('coop', on), send: (e, p) => Live.send(e, p), on: (e, f) => Live.on(e, f), state: () => Live.state() },
      pay: _cgPay,
      coins: (n, label) => gameCoins(n, label),   // 🪙 every level cleared, replays too
      payInfo: (g) => ({ paid: gamePaidToday(g), max: TOGETHER[g].max, done: _cgPaidKeys(g) }),
      toast: showToast,
      onClose: () => { try { Live.want('coop', false); _mgHomeCard(); } catch (e) {} _gameCover(); Prog.sync(); },
      // 🛠️ 关卡编辑: your partner's progress save (they write it, you read it) — the levels they sent, and how they did on yours
      partnerPlay: async () => { const r = await Data.getGameSave('play', _me() === 'char2' ? 'char1' : 'char2'); const d = (r && r.data) || {}; return { lv: Array.isArray(d.lv) ? d.lv : [], pl: d.pl && typeof d.pl === 'object' ? d.pl : {} }; },
      saveProg: () => Prog.sync(),
      // 📖 故事模式: each chapter's ending finds one of your own photos (as loaded — never a refetch, §5)
      photos: () => (S.photos || []).filter(p => p && p.image && p.id).map(p => ({ id: p.id, src: p.image, date: p.date || '' })),
      startDate: () => S.startDate || '',
    };
  }
  async function openCoop(kind = 'home') {
    try {
      const slow = window.CoopGames ? 0 : setTimeout(() => showToast(kind === 'beat' ? '💓 打开默契拍拍…' : '🏠 打开一起回家…'), 350);
      // 一起回家 opens on your levels, stars and times from your other phones — waiting at most a second for
      // them, and not at all when they were fetched a moment ago (the 小游戏 list does that). 默契拍拍 keeps
      // nothing to show, so it opens at once and syncs behind.
      const wait = kind === 'home' && Prog.age() > 20000 ? Promise.race([Prog.sync(), new Promise(r => setTimeout(r, 1000))]) : (Prog.sync(), null);
      await Promise.all([_coopLoad(), wait]);
      clearTimeout(slow);
      closeGames();
      await window.CoopGames.open(kind, _coopApi());
      _gameCover();
    } catch (e) { showToast('游戏没打开，网络好像不太好，再试一次'); }
  }
  /* ── 🏎️ 卡丁车 and 💣 烟花炸弹 live in kartbomb.html, opened full screen in a frame of the app's own (CLAUDE.md §7.37) ──
     A frame keeps the game's ~340 KB, its class names and its code entirely apart from the app's (§1.1). It is the same
     site, so the page reads who holds the phone, your names and the way to pay through window.__kbHost — and may read
     the phone's motion for 倾斜, which a frame from another site (the Claude app's viewer) is refused. */
  function openKB(kind) {
    closeGames();
    { const old = document.querySelector('body > .kb-root'); if (old) { try { old._kbOff && old._kbOff(); } catch (e) {} old.remove(); } }
    window.__kbHost = {
      me: _me() === 'char2' ? 'yy' : 'cs',
      names: { cs: charDisplayName('char1'), yy: charDisplayName('char2') },
      pay: (g, key, detail) => (TOGETHER[g] ? _cgPay(g, key, detail) : Promise.resolve({ pts: 0, why: 'game' })),
      coins: (n, label) => gameCoins(n, label),   // 🪙 every race won, every maze cleared
      // 💞 两周年 (2026-12-01): the night city and the heart island open on the couple's second anniversary and stay; the
      // billboards show the couple's own photos, oldest first — read here at runtime, never written into the game's file
      annivOpen: () => _annivTwoOpen(),
      keep: (game) => _anvKeep(game),   // a two-year piece cleared: the gold 「2」 if it's the first week
      photos: async () => { if (!S.photos || !S.photos.length) { try { S.photos = await Data.getPhotos(); } catch (e) {} } return (S.photos || []).filter(p => p && p.image).map(p => ({ id: p.id, image: p.image, date: p.date || '' })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); },
      sync: () => { Prog.sync(); },
      close: () => closeKB(),
      // 🤝 各用自己的手机: the couple's live channel (§7.235), kept up only while the game page is open (event 'kb')
      online: () => !!(S.usingSN && S.matchId && S.apiKey),
      live: { want: (on) => Live.want('kb', on), send: (e, p) => Live.send(e, p), on: (e, f) => Live.on(e, f), state: () => Live.state() },
    };
    if (!document.getElementById('kb-css')) {
      const st = document.createElement('style'); st.id = 'kb-css';
      // the frame fills the screen to its edges (2026-11-29: held sideways, the bands left round it for the notch and the
      // home bar read as 「the screen not full」). Inside a frame an iPhone reports no safe areas, so the app measures
      // them here and hands them to the game page (--sat --sar --sab --sal), which keeps only its buttons and words clear
      st.textContent = '.kb-root{position:fixed;inset:0;z-index:150;background:#FBF5FA}html[data-theme="dark"] .kb-root{background:#16132A}'
        + '.kb-root iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block}'
        + '.kb-safe{position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}';
      document.head.appendChild(st);
    }
    const root = document.createElement('div'); root.className = 'kb-root';
    const fr = document.createElement('iframe'); fr.title = kind === 'kart' ? '卡丁车' : '烟花炸弹';
    fr.allow = 'accelerometer; gyroscope; autoplay';
    fr.src = `kartbomb.html?v=${encodeURIComponent(APP_VERSION)}&game=${kind === 'bomb' ? 'bomb' : 'kart'}`;
    const probe = document.createElement('div'); probe.className = 'kb-safe';
    const feedSafe = () => {   // the phone's safe areas, as the game page's own CSS variables (and a resize, so it lays out again)
      try {
        const cs = getComputedStyle(probe), d = fr.contentDocument && fr.contentDocument.documentElement; if (!d) return;
        const v = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((x) => Math.round(parseFloat(x) || 0) + 'px');
        if (d.dataset.safe === v.join(' ')) return;
        d.dataset.safe = v.join(' '); ['--sat', '--sar', '--sab', '--sal'].forEach((k, i) => d.style.setProperty(k, v[i]));
        fr.contentWindow.dispatchEvent(new Event('resize'));
      } catch (e) {}
    };
    const onTurn = () => { feedSafe(); setTimeout(feedSafe, 250); };   // a turned phone settles its insets a moment later
    addEventListener('resize', onTurn); addEventListener('orientationchange', onTurn);
    root._kbOff = () => { removeEventListener('resize', onTurn); removeEventListener('orientationchange', onTurn); };
    fr.addEventListener('load', () => { feedSafe(); try { fr.contentWindow.focus(); } catch (e) {} });
    root.appendChild(probe); root.appendChild(fr); document.body.appendChild(root);
    // the games have their own music: the app's song waits rather than playing underneath (the 🎵 setting is untouched)
    const bg = document.getElementById('bg-audio');
    _kbSong = !!(bg && !bg.paused); if (_kbSong) bg.pause();
    _gameCover();
    Prog.sync();
  }
  let _kbSong = false;
  // 我们的家 🔊: while the house plays a song, the app's own one waits (like a game's) and comes back after
  let _homeSong = false;
  function _homeSongHold() { const bg = document.getElementById('bg-audio'); if (bg && !bg.paused) { bg.pause(); _homeSong = true; } }
  function _homeSongFree() { if (!_homeSong) return; _homeSong = false; const bg = document.getElementById('bg-audio'); if (bg) bg.play().catch(() => {}); }
  /* 我们的家 🔊: your own songs (the songs function, a private bucket). Each phone downloads a song once and keeps it
     (Cache Storage, keyed by the song), so a song costs its size once per phone. Demo mode keeps them in memory. Until
     the function exists (a 404) the house hides ＋ 加一首. */
  let _songsOk, _songsMiss = 0;
  const _demoSongs = [];
  const _songKey = (id) => new Request(location.origin + '/__hm-songs/' + encodeURIComponent(id));
  const _homeSongs = {
    // ＋ only once the server has really answered with the list. Before the function is deployed the browser's
    // preflight gets a 404, which fetch reports as a network error, not as a 404: "not known yet" must not read as yes.
    ok: () => (S.usingSN ? _songsOk === true : true),
    maybe: () => (S.usingSN ? _songsOk !== false : true),   // worth asking the server
    async list() {
      if (!S.usingSN) return _demoSongs.map(({ blob, ...r }) => r);
      try { const r = await snFetch('/songs'); _songsOk = true; _songsMiss = 0; return Array.isArray(r) ? r : []; }
      catch (e) { if (/SN 404/.test(e.message || '') || (!_songsOk && ++_songsMiss >= 2)) _songsOk = false; throw e; }
    },
    async add(file, title, duration, onPct) {
      if (!S.usingSN) { _demoSongs.push({ id: 'd' + Date.now(), char: _me(), title, duration, size: file.size, at: new Date().toISOString(), blob: file }); return true; }
      const type = (file.type || '').toLowerCase() || (/\.m4a$/i.test(file.name) ? 'audio/mp4' : /\.wav$/i.test(file.name) ? 'audio/wav' : 'audio/mpeg');
      const st = await snFetch('/songs', { method: 'POST', body: JSON.stringify({ action: 'start', title, duration, size: file.size, type }) });
      await new Promise((res, rej) => {
        const x = new XMLHttpRequest(); x.open('PUT', st.url); x.setRequestHeader('content-type', type); x.setRequestHeader('x-upsert', 'false');
        x.upload.onprogress = (e) => { if (e.lengthComputable && onPct) onPct(Math.round(e.loaded / e.total * 100)); };
        x.onload = () => (x.status < 300 ? res() : rej(new Error('upload ' + x.status))); x.onerror = () => rej(new Error('upload')); x.send(file);
      });
      return snFetch('/songs', { method: 'POST', body: JSON.stringify({ action: 'done', path: st.path, title, duration }) });
    },
    async blob(id) {
      if (!S.usingSN) { const q = _demoSongs.find(x => x.id === id); return q ? q.blob : null; }
      try { const c = await caches.open('hm-songs-v1'), hit = await c.match(_songKey(id)); if (hit) return await hit.blob(); } catch (e) {}
      const { url } = await snFetch('/songs?id=' + encodeURIComponent(id) + '&url=1');
      const r = await fetch(url); if (!r.ok) throw new Error('song ' + r.status);
      const b = await r.blob();
      try { const c = await caches.open('hm-songs-v1'); await c.put(_songKey(id), new Response(b, { headers: { 'content-type': b.type || 'audio/mpeg' } })); } catch (e) {}
      return b;
    },
    async remove(id) {
      if (!S.usingSN) { const i = _demoSongs.findIndex(x => x.id === id); if (i >= 0) _demoSongs.splice(i, 1); return true; }
      await snFetch('/songs?id=' + encodeURIComponent(id), { method: 'DELETE' });
      try { const c = await caches.open('hm-songs-v1'); await c.delete(_songKey(id)); } catch (e) {}
      return true;
    },
  };
  // 我们的家 💻 🎬: the films you have opened before (the latest 周年 film, the 生日 surprises you received), and the next
  // 周年 still locked; and playing one over the house
  // 🎬 小电影 holds ONE 周年 film, from 两周年 on (asked 2026-11-30: 「skip 一周年 only show 二周年 and future … lock until
  // 24-12-2026 only can auto unlock」): the latest occasion whose day has come, to replay — or before that, the next one,
  // locked with a countdown until its day, when it unlocks by itself. The device's date decides, like the film itself
  // (§7.257); the 悄悄话 inside is the server's to release (§7.258), so a moved phone date opens no secret.
  const ANV_FIRST = 2;
  const _anvListed = (o) => !!o && (o.kind !== 'year' || o.n >= ANV_FIRST);
  function _anvFilmOcc() {
    if (!S.startDate) return null;
    const t = now(), start = String(S.startDate).slice(0, 10);
    for (let back = 0; back < 1200; back++) {
      const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - back);
      if (todayStr(d) < start) break;
      const o = annivOccasion(d); if (_anvListed(o)) return { occ: o, ok: true };
    }
    for (let i = 1; i <= 1200; i++) {
      const o = annivOccasion(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i)); if (_anvListed(o)) return { occ: o, ok: false, days: i };
    }
    return null;
  }
  async function _homeFilms() {
    const out = [], f = _anvFilmOcc();
    if (f) out.push(f.ok ? { k: 'anniv', id: f.occ.key || '', n: `${f.occ.label} · 小电影`, sub: `${f.occ.key || ''} · 那一年的照片和 TA 写的话`, ok: true }
                         : { k: 'anniv', id: '', n: `${f.occ.label} · 小电影`, sub: '那天会自己打开', ok: false, lock: `还有 ${f.days} 天` });
    let list = []; try { list = (await Data.listSurprises()) || []; } catch (e) {}
    for (const r of list) if (r && /^\d{4}-\d{2}-\d{2}$/.test(r.openOn || '')) out.push({ k: 'bday', id: r.openOn, n: `${+r.openOn.slice(0, 4)} 年 · 收到的生日惊喜`, sub: r.openOn, ok: true });
    return out;
  }
  async function _homePlayFilm(k, id) {
    if (k === 'anniv') { const f = _anvFilmOcc(); if (!f || !f.ok) return false; openAnniversary(f.occ); return true; }
    if (k === 'bday' && /^\d{4}-\d{2}-\d{2}$/.test(id || '')) {
      let data = null; try { data = await Data.getSurprise(id); } catch (e) {}
      if (!data || !data.theirs) return false;
      const y = _bdayParse(_bdayOf(_me()))?.y || 0;
      openBirthdayFilm({ who: charDisplayName(_me()), from: charDisplayName(_otherOf(_me())), age: y ? +id.slice(0, 4) - y : 0, data: data.theirs, real: false, openOn: id });
      return true;
    }
    return false;
  }
  function closeKB() {
    const root = document.querySelector('body > .kb-root');
    if (root) { try { root._kbOff && root._kbOff(); } catch (e) {} root.remove(); }
    window.__kbHost = null;
    try { Live.want('kb', false); } catch (e) {}
    if (_kbSong) { _kbSong = false; const bg = document.getElementById('bg-audio'); if (bg) bg.play().catch(() => {}); }   // ✕ / Esc is a tap, so the song may start again
    _gameCover(); _mgHomeCard(); Prog.sync();
  }
  /* ── 🧩 照片拼图 (picked from the try-out on 2026-11-24, built 2026-11-25; CLAUDE.md §7.32) ──
     Slide the pieces of one of your own photos back into place. 「今日拼图」 is one photo a day, the same
     on both phones (picked from the date and the couple, so nobody has to choose), in 3×3, 4×4 or 5×5:
     solved → +1 / +2 / +3, the day's best, paid like the other games. A solved 今日拼图 hangs on the
     photo wall in 我们的家's 客厅 (the house save's `wall`, shared). No photos yet → a drawn picture of
     the two of you; a signed URL that has died (4 h) → the same drawing, never a broken image. */
  const PUZZLE_N = [3, 4, 5];
  function _puzzlePhoto(day = todayStr()) {
    const list = (S.photos || []).filter(p => p && p.image && p.id);
    if (!list.length) return null;
    let h = 7;
    for (const ch of day + '|' + (S.matchId || 'demo')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return list[h % list.length];
  }
  // a square picture of the two of them when there is no photo to use (or it will not load)
  function _puzzleDrawn() {
    return new Promise((done) => {
      const S2 = 600, c = document.createElement('canvas'); c.width = c.height = S2; const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, S2); g.addColorStop(0, '#9AD6FF'); g.addColorStop(.62, '#FFE3F0'); g.addColorStop(1, '#FFD0E2');
      x.fillStyle = g; x.fillRect(0, 0, S2, S2);
      x.fillStyle = '#FFF3B8'; x.beginPath(); x.arc(492, 96, 46, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,243,184,.35)'; x.beginPath(); x.arc(492, 96, 70, 0, 7); x.fill();
      x.fillStyle = 'rgba(255,255,255,.9)';
      for (const [cx, cy, s] of [[110, 90, 1], [300, 60, .8]]) for (const [dx, dy, r] of [[0, 0, 30], [-30, 8, 22], [32, 6, 24]]) { x.beginPath(); x.arc(cx + dx * s, cy + dy * s, r * s, 0, 7); x.fill(); }
      const hx = 300, hy = 200, hs = 84;
      x.fillStyle = '#FF6F9F'; x.beginPath();
      x.moveTo(hx, hy + hs * .95); x.bezierCurveTo(hx - hs * 1.25, hy + hs * .15, hx - hs * .95, hy - hs * .95, hx, hy - hs * .35);
      x.bezierCurveTo(hx + hs * .95, hy - hs * .95, hx + hs * 1.25, hy + hs * .15, hx, hy + hs * .95); x.fill();
      x.fillStyle = '#8FD27C'; x.beginPath(); x.ellipse(300, 650, 420, 210, 0, 0, 7); x.fill();
      x.fillStyle = '#76C066'; x.beginPath(); x.ellipse(80, 640, 220, 140, 0, 0, 7); x.fill();
      for (const [fx, fy, col] of [[70, 520, '#FFFFFF'], [520, 540, '#FFE27A'], [150, 560, '#FF9CC4'], [460, 500, '#FFFFFF'], [560, 470, '#FF9CC4']]) {
        x.fillStyle = col; for (let k = 0; k < 5; k++) { const a = k * 1.256; x.beginPath(); x.arc(fx + Math.cos(a) * 9, fy + Math.sin(a) * 9, 7, 0, 7); x.fill(); }
        x.fillStyle = '#FFC24D'; x.beginPath(); x.arc(fx, fy, 5, 0, 7); x.fill();
      }
      const svgImg = (svg) => { const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')); return im; };
      const a = svgImg(POCHACCO_SVG), b = svgImg(ADAI_SVG);
      let n = 0;
      const both = () => { if (++n < 2) return; try { x.drawImage(a, 120, 300, 180, 216); x.drawImage(b, 300, 300, 180, 216); } catch (e) {} done(c.toDataURL('image/png')); };
      a.onload = a.onerror = both; b.onload = b.onerror = both;
    });
  }
  function _puzzleImage(photo) {
    return new Promise((done) => {
      if (!photo) { _puzzleDrawn().then(src => done({ src, w: 600, h: 600, photo: null })); return; }
      const im = new Image();
      im.onload = () => done({ src: photo.image, w: im.naturalWidth || 600, h: im.naturalHeight || 600, photo });
      im.onerror = () => _puzzleDrawn().then(src => done({ src, w: 600, h: 600, photo: null }));
      im.src = photo.image;
    });
  }
  async function _mgPuzzle(n0) {
    const root = _mgShell('🧩 照片拼图', `<p class="mg-how">${GAMES.puzzle.how}。拼好 3×3 / 4×4 / 5×5：+1 / +2 / +3 分。</p>`
      + `<div class="pz-sizes" role="group" aria-label="大小">${PUZZLE_N.map((k, i) => `<button type="button" class="pz-size" data-n="${k}" aria-pressed="false">${k}×${k}<small>+${i + 1}</small></button>`).join('')}</div>`
      + `<div class="mg-hud"><span class="pz-moves">0 步</span><span class="pz-time">0 秒</span><button type="button" class="pz-peek" aria-pressed="false">👀 看原图</button></div>`
      + `<div class="pz-board" role="group" aria-label="拼图：点挨着空格的那一块"></div>`
      + `<p class="pz-caption"></p><div class="mg-result" aria-live="polite"></div>`);
    const g = _mg = { game: 'puzzle', n: n0 || +(localStorage.getItem('pz_n') || 3) || 3, order: [], moves: 0, t0: 0, over: false, settled: true, solved: false, img: null };
    if (!(S.photos || []).length) { try { await _loadStatsSources(); } catch (e) {} }   // the once-per-session load (§5)
    if (_mg !== g) return;
    const board = root.querySelector('.pz-board'), res = root.querySelector('.mg-result'), cap = root.querySelector('.pz-caption');
    const photo = _puzzlePhoto();
    g.img = await _puzzleImage(photo);
    if (_mg !== g) return;
    cap.textContent = g.img.photo ? `今日拼图 · ${g.img.photo.caption || g.img.photo.date || '你们的照片'} · 明天换一张` : '还没有照片，先拼这张画的 · 在「我们的时光」加照片，明天就拼你们的照片';
    let tick = 0;
    const pos = (i) => [i % g.n, Math.floor(i / g.n)];
    const sizes = () => root.querySelectorAll('.pz-size').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.n === g.n)));
    // the picture is cut as a centred square, whatever shape the photo is
    function slice(t, el, piece) {
      const B = t * g.n, sc = Math.max(B / g.img.w, B / g.img.h), W = g.img.w * sc, H = g.img.h * sc;
      const [cx, cy] = pos(piece);
      el.style.backgroundImage = `url("${String(g.img.src).replace(/"/g, '%22')}")`;
      el.style.backgroundSize = `${W.toFixed(1)}px ${H.toFixed(1)}px`;
      el.style.backgroundPosition = `${(-(W - B) / 2 - cx * t).toFixed(1)}px ${(-(H - B) / 2 - cy * t).toFixed(1)}px`;
    }
    function layout() {
      const t = board.clientWidth / g.n;
      board.querySelectorAll('.pz-tile').forEach((el) => {
        const piece = +el.dataset.p, [cx, cy] = pos(g.order.indexOf(piece));
        el.style.width = el.style.height = `${(t - 3).toFixed(1)}px`;
        el.style.transform = `translate(${(cx * t + 1.5).toFixed(1)}px, ${(cy * t + 1.5).toFixed(1)}px)`;
        slice(t, el, piece);
      });
      root.querySelector('.pz-moves').textContent = `${g.moves} 步`;
    }
    function build() {
      board.innerHTML = '';
      board.style.setProperty('--pz-n', g.n);
      for (let p = 0; p < g.n * g.n - 1; p++) board.insertAdjacentHTML('beforeend', `<button type="button" class="pz-tile" data-p="${p}" aria-label="第 ${p + 1} 块"></button>`);
    }
    function scramble() {
      const N2 = g.n * g.n;
      g.order = [...Array(N2).keys()];
      let empty = N2 - 1, prev = -1;
      for (let k = 0; k < 30 * N2; k++) {
        const [ex, ey] = pos(empty), nb = [];
        if (ex > 0) nb.push(empty - 1); if (ex < g.n - 1) nb.push(empty + 1); if (ey > 0) nb.push(empty - g.n); if (ey < g.n - 1) nb.push(empty + g.n);
        const opts = nb.filter(i => i !== prev), c = opts[(Math.random() * opts.length) | 0];
        [g.order[empty], g.order[c]] = [g.order[c], g.order[empty]]; prev = empty; empty = c;
      }
      if (g.order.every((v, i) => v === i)) return scramble();
      Object.assign(g, { moves: 0, t0: 0, over: false, solved: false, done: false, settled: true });
      clearInterval(tick); root.querySelector('.pz-time').textContent = '0 秒';
      res.innerHTML = ''; board.classList.remove('pz-won');
      // new pieces appear in place; only a move slides
      board.classList.add('pz-instant');
      build(); layout(); sizes();
      requestAnimationFrame(() => requestAnimationFrame(() => board.classList.remove('pz-instant')));
    }
    // the piece next to the empty square in a direction slides into it (arrow keys and taps)
    function slide(at) {
      if (g.solved || g.over) return false;
      const empty = g.order.indexOf(g.n * g.n - 1), [ax, ay] = pos(at), [ex, ey] = pos(empty);
      if (Math.abs(ax - ex) + Math.abs(ay - ey) !== 1) return false;
      [g.order[at], g.order[empty]] = [g.order[empty], g.order[at]];
      g.moves++;
      if (!g.t0) { g.t0 = performance.now(); g.settled = false; tick = setInterval(() => { if (!g.solved && _mg === g) root.querySelector('.pz-time').textContent = `${Math.floor((performance.now() - g.t0) / 1000)} 秒`; }, 250); }
      layout();
      if (g.order.every((v, i) => v === i)) won();
      return true;
    }
    g.bank = () => { g.settled = true; return Promise.resolve(''); };   // an unsolved puzzle pays nothing
    async function won() {
      g.solved = true; g.over = true; clearInterval(tick);
      const secs = Math.max(1, Math.round((performance.now() - g.t0) / 1000)), lv = PUZZLE_N.indexOf(g.n) + 1;
      board.classList.add('pz-won');
      if (!_u3dReduce()) spawnConfetti();
      const head = `<p class="mg-big">拼好啦！🎉</p><p class="mg-line">${g.n}×${g.n} · ${g.moves} 步 · ${secs} 秒</p>`;
      res.innerHTML = head + '<p class="mg-line">算分中…</p>';
      const line = await _mgSettle('puzzle', lv, g.moves, `${g.n}×${g.n} · ${g.moves} 步 · ${secs} 秒`);
      const hung = g.img.photo ? await _puzzleHang(g.img.photo, g.n) : false;
      if (_mg !== g) return;
      g.done = true;
      const next = PUZZLE_N[lv];
      res.innerHTML = head + line + (hung ? `<p class="mg-line">🖼️ 挂到「我们的家」客厅的照片墙上了</p>` : '')
        + `<div class="pz-again">${next ? `<button type="button" class="mg-btn" data-n="${next}">挑战 ${next}×${next}</button>` : ''}<button type="button" class="mg-btn mg-ghost" data-n="${g.n}">再拼一次</button></div>`;
      res.scrollIntoView({ block: 'nearest', behavior: _u3dReduce() ? 'auto' : 'smooth' });
    }
    board.addEventListener('click', (e) => { const t = e.target.closest('.pz-tile'); if (t) slide(g.order.indexOf(+t.dataset.p)); });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-n]');
      if (b && !b.classList.contains('pz-tile')) { g.n = +b.dataset.n; try { localStorage.setItem('pz_n', String(g.n)); } catch (err) {} scramble(); return; }
      const pk = e.target.closest('.pz-peek');
      if (pk) {
        const on = pk.getAttribute('aria-pressed') !== 'true';
        pk.setAttribute('aria-pressed', String(on)); pk.textContent = on ? '🙈 收起原图' : '👀 看原图';
        board.querySelector('.pz-full')?.remove();
        if (on) { board.insertAdjacentHTML('beforeend', '<div class="pz-full" aria-hidden="true"></div>'); const f = board.querySelector('.pz-full'); const B = board.clientWidth; slice(B, f, 0); f.style.backgroundSize = ((g.img.w * Math.max(B / g.img.w, B / g.img.h))).toFixed(1) + 'px ' + ((g.img.h * Math.max(B / g.img.w, B / g.img.h))).toFixed(1) + 'px'; }
      }
    });
    // a laptop: the arrow keys move the piece next to the gap into it
    g.key = (e) => {
      const k = e.key, empty = g.order.indexOf(g.n * g.n - 1), [ex, ey] = pos(empty);
      const from = k === 'ArrowLeft' ? (ex < g.n - 1 ? empty + 1 : -1) : k === 'ArrowRight' ? (ex > 0 ? empty - 1 : -1)
        : k === 'ArrowUp' ? (ey < g.n - 1 ? empty + g.n : -1) : k === 'ArrowDown' ? (ey > 0 ? empty - g.n : -1) : null;
      if (from === null) return false;
      e.preventDefault(); if (from >= 0) slide(from); return true;
    };
    const ro = new ResizeObserver(() => { if (_mg === g) layout(); }); ro.observe(board);
    g.stop = () => { clearInterval(tick); ro.disconnect(); };
    scramble();
  }
  // Hang a solved 今日拼图 in 我们的家's 客厅: the house save's `wall`, newest first, one per photo, at most
  // six. A compare-and-set like every house write; a stale answer is merged and tried again.
  async function _puzzleHang(photo, n) {
    try {
      for (let tries = 0; tries < 4; tries++) {
        const cur = await Data.getGameSave('home');
        const d = cur.data && typeof cur.data === 'object' ? cur.data : { v: 1, pots: [], picked: 0, album: {}, log: [], pos: {} };
        const wall = (Array.isArray(d.wall) ? d.wall : []).filter(w => w && w.p !== photo.id);
        const next = { ...d, wall: [{ p: photo.id, n, d: todayStr(), by: _me() }, ...wall].slice(0, 6) };
        try { await Data.putGameSave('home', next, cur.rev || 0); S.homeSave = next; return true; }
        catch (e) { if (!(e && e.stale)) return false; }
      }
    } catch (e) {}
    return false;
  }

  function playGame(g) { return g === 'cards' ? _mgCards() : g === 'puzzle' ? _mgPuzzle() : _mgCatch(); }

  /* ── 我们的家 lives in home.js, fetched the first time it opens (§7.34) ── */
  var _homeP = null;   // var: the home card can ask for it while the module is still loading (§7.27)
  function _homeLoad() {
    if (window.HomeGame) return Promise.resolve();
    if (_homeP) return _homeP;
    _homeP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'home.js?v=' + encodeURIComponent(APP_VERSION);
      // (opened in the frame after the one that ran the file: running ~400 KB and laying out the house in one frame was
      // the slowest frame of the whole opening on a slow phone — smooth-test, 2026-12-06)
      s.onload = () => { if (!window.HomeGame) return rej(new Error('home.js')); let done = 0; const go = () => { if (!done) { done = 1; res(); } }; requestAnimationFrame(go); setTimeout(go, 150); };
      s.onerror = () => { _homeP = null; rej(new Error('home.js')); };
      document.head.appendChild(s);
    });
    return _homeP;
  }
  // Every theme on a date — not only the winner: on 12-24 the 周年 takes the sky but the garden is
  // still in its 圣诞 snow. 'YYYY-MM-DD' at noon, so no time zone can tip it into the next day.
  const _ymdNoon = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  function _themesAt(ymd) {
    const d = _ymdNoon(ymd);
    return THEMES.filter(th => _themeActive(th, d)).map(th => th.anniv ? _annivTheme(th, d) : th).map(th => ({ id: th.id, name: th.name }));
  }
  function _homeApi() {
    let pet = null;
    try { if (S.petSpecies) pet = { svg: petSvg(petStageInfo().idx), name: S.petName || '' }; } catch (e) {}
    const online = !!(S.usingSN && S.matchId && S.apiKey);
    return {
      me: _me() === 'char2' ? 'yy' : 'cs',
      // the house says when what stands on its floors is in: the app behind goes still in the frame after that
      ready: () => requestAnimationFrame(_gameCover),
      names: { cs: charDisplayName('char1'), yy: charDisplayName('char2') },
      online, matchId: S.matchId || '',
      pet,
      initial: S.homeSave !== undefined ? { data: S.homeSave, rev: S.homeRev || 0 } : null,
      live: { want: (on) => Live.want('home', on), send: (e, p) => Live.send(e, p), on: (e, f) => Live.on(e, f), state: () => Live.state() },
      save: { get: () => Data.getGameSave('home'), put: (data, rev) => Data.putGameSave('home', data, rev) },
      // the garden's save just changed: its flower count is pet EXP, so the pet and the wallet follow
      onSave: (data, grew) => {
        S.homeSave = data; S.homeRev = S.homeRev || 0;
        if (grew) { _syncPetExp(); try { renderPetBanner(); } catch (e) {} }
      },
      // the 客厅 is the couple's own 小窝: its pieces in their order, its wallpaper and floor
      room: () => {
        const eq = S.equipped || defaultEquipped();
        const items = _stackOrder(eq.items).map(({ o }) => {
          const it = DECOR[o.i];
          if (!it || (!it.svg && !it.art) || (it.slot !== 'floor' && it.slot !== 'wall')) return null;
          return { svg: it.svg || '', art: it.art || '', x: +o.x, y: +o.y, s: +o.s || 1, ratio: it.ratio || .5, wall: it.slot === 'wall' };
        }).filter(Boolean);
        const paper = DECOR[eq.paper], mat = DECOR[eq.mat];
        return { items, paper: paper && paper.wall ? { wall: paper.wall, floorTone: paper.floorTone } : null, mat: mat && mat.tone ? mat.tone : null };
      },
      coins: () => nestCoins(),
      coinGuide: () => openCoinGuide(),
      photo: (id) => { const ph = (S.photos || []).find(x => x && x.id === id); return ph && ph.image ? ph.image : ''; },
      owns: (id) => (S.decorOwned || []).some(r => r.itemId === id),
      buy: async (id, it) => {
        if ((S.decorOwned || []).some(r => r.itemId === id)) return true;
        // the wallet as it is now (the partner may have spent in the 小窝 since): see buyDecor
        try { S.decorOwned = await Data.getDecorOwned(); } catch (e) { return false; }
        if ((S.decorOwned || []).some(r => r.itemId === id)) return true;
        if (nestCoins() < it.price) return false;
        try { await Data.buyHouse(id, it); }
        catch (e) { if (!/already_owned/.test(e.message || '')) return false; }
        try { S.decorOwned = await Data.getDecorOwned(); } catch (e) {}
        return (S.decorOwned || []).some(r => r.itemId === id);
      },
      reloadOwned: async () => { S.decorOwned = await Data.getDecorOwned(); },
      themesAt: _themesAt,
      themeAt: (ymd) => { const th = currentTheme(_ymdNoon(ymd)); return th ? { id: th.id, name: th.name } : null; },
      today: () => todayStr(),
      // tonight's moon as it really is (§7.15): the house draws the same one the home sky does
      moon: () => ({ svg: moonSvg(), ...moonInfo() }),
      // 🔊 💻 🎹 (2026-11-30): the app's song waits while the house plays; your photos (loaded once, §5); the films;
      // your own songs
      song: { hold: _homeSongHold, free: _homeSongFree },
      photos: async () => { if (!S.photos || !S.photos.length) { try { S.photos = await Data.getPhotos(); } catch (e) {} } return (S.photos || []).filter(p => p && p.image).map(p => ({ id: p.id, image: p.image, date: p.date || '', caption: p.caption || '' })); },
      films: _homeFilms, playFilm: _homePlayFilm, filmOpen: () => !!(document.getElementById('anv-root') || document.querySelector('.bdf-root')),
      songs: _homeSongs,
      toast: showToast,
      openNest: () => { showPetHome(); },
      nestName: () => nestName(),
      petName: () => (S.petSpecies ? petName() : ''),
      onClose: () => { try { Live.want('home', false); _homeCard(); renderPetBanner(); } catch (e) {} _gameCover(); },
    };
  }
  async function openHome() {
    try {
      const slow = window.HomeGame ? 0 : setTimeout(() => showToast('🏡 正在回家…'), 350);
      // what the house needs: the furniture you own (the 客厅 and the upgrades), the EXP sources (the
      // wallet), and the code — all at once; the garden itself loads inside and redraws when it lands
      const [, owned] = await Promise.all([_homeLoad(), Data.getDecorOwned().catch(() => null), _loadStatsSources().catch(() => {})]);
      if (owned) S.decorOwned = owned;
      clearTimeout(slow);
      closeGames();
      if (document.getElementById('pet-page')?.classList.contains('open')) closePetHome();
      window.HomeGame.open(_homeApi());
      // the app behind goes still once the house is in (api.ready, a frame after its furniture): restyling the ~3000
      // elements behind it in the same frame as building the house made one 120–170 ms frame on a slowed phone.
      // (and in any case a moment later, should the house be closed before it got that far)
      setTimeout(_gameCover, 700);
    } catch (e) { showToast('家没打开，网络好像不太好，再试一次'); }
  }
  function closeHome() { if (window.HomeGame) window.HomeGame.close(); }
  // the home card: what is waiting in the garden today, from the save the app already has
  // 一起's 我们的家 tile says what is waiting in the garden, from the save the app already has
  function _homeCard() {
    const sub = document.getElementById('hm-home-sub');
    if (sub) sub.textContent = _homeLine();
    renderToday();
  }
  var _homeCardLoading = false;
  function _homeLine() {
    const d = S.homeSave;
    const g = _gardenToday();
    if (g && !g.pots) return d && d.picked ? `花园里收过 ${d.picked} 朵花 · 去种新的吧` : '一起走进家里，在花园种花';
    // how far a flower has got is home.js's rule (one copy of it); a couple with a garden fetches the
    // file in the background, from the cache after the first time, and the tile fills in
    if (!g) return `花园里有 ${(d.pots || []).filter(Boolean).length} 盆花 · 去看看`;
    return g.bloom ? `花开了 ${g.bloom} 盆，去收进图鉴 🌸` : g.thirsty ? `${g.thirsty} 盆花等你浇水 💧` : '今天的花都浇过了 ✓';
  }

  // What the result screen says about points and records — one place, so the two games agree.
  async function _mgSettle(g, lv, n, detail) {
    const record = _mgRecord(g, lv, n);
    const want = gamePoints(g, lv), paid = gamePaidToday(g), max = GAMES[g].max;
    let line;
    if (paid >= max) line = `<p class="mg-line">今天的分已经拿满了，这局是纯玩 😄</p>`;
    else if (!want) line = `<p class="mg-line">过了第 1 关才有分，再来一次？</p>`;
    else if (want <= paid) line = `<p class="mg-line">今天已经拿过 +${paid} 分，${g === 'puzzle' ? '拼更大的才会再加' : '要比上一局过更多关才会加'}</p>`;
    else {
      const got = await _mgAward(g, want, detail);
      line = got ? `<p class="mg-line mg-win">💙 +${got} 分，记给 ${_escHtml(charDisplayName(_me()))}</p>`
                 : `<p class="mg-line">这次没记上分，等下再试试</p>`;
    }
    // 🪙 every level cleared pays coins as well, whatever the points say
    const gc = lv > 0 ? gameCoins(lv, `${GAMES[g].name} 过了 ${lv} 关`, true) : null;
    const coin = !gc ? '' : gc.got ? `<p class="mg-line mg-win">🪙 +${gc.got} 小窝币（今天 ${gc.today}/${GC_DAY}）</p>` : `<p class="mg-line">🪙 今天玩游戏的 ${GC_DAY} 个小窝币拿满了</p>`;
    return (record ? `<p class="mg-line mg-win">🏆 新纪录！</p>` : '') + line + coin;
  }

  /* 接零食 — levels. Each one wants more treats in the same 15 seconds, falls
     faster, and from level 3 drops bombs that cost one of three hearts. Run out
     of time short of the target, or out of hearts, and the run is over. */
  function _mgCatch() {
    let art = '';
    try { art = S.petSpecies ? petSvg(petStageInfo().idx) : ''; } catch (e) {}
    const root = _mgShell('🦴 接零食',
      `<div class="mg-hud"><span class="mg-lv">第 1 关</span><span class="mg-score">0 / 8</span><span class="mg-hearts">❤️❤️❤️</span><span class="mg-time">15 秒</span></div>`
      + `<div class="mg-tbar" aria-hidden="true"><i></i></div>`
      + `<div class="mg-field" tabindex="0" aria-label="游戏区域，左右滑动或用方向键"><canvas></canvas>`
      + `<div class="mg-pet"><div class="mg-pet-in">${art || '<div style="font-size:52px;text-align:center">🐶</div>'}</div></div>`
      + `<div class="mg-cover"><div><p class="mg-big">准备好了吗？</p><p class="mg-line">${GAMES.catch.how}。⭐ 算 3 个，🌶️ 扣 2 个，💣 掉一颗心。过 1 / 3 / 5 关：+1 / +2 / +3 分。</p>`
      + `<button type="button" class="mg-btn mg-start">开始</button></div></div></div>`);
    const field = root.querySelector('.mg-field'), cv = field.querySelector('canvas'), ctx = cv.getContext('2d');
    const pet = field.querySelector('.mg-pet'), petIn = pet.firstElementChild, cover = field.querySelector('.mg-cover');
    const bar = root.querySelector('.mg-tbar i');
    const TREATS = ['🦴', '🍖', '🍪', '🧀', '🍓'];
    const TINT = { '🦴': '#F3E6D2', '🍖': '#E9865A', '🍪': '#D9A066', '🧀': '#FFD45E', '🍓': '#FF6F8A', '⭐': '#FFD75E', '🌶️': '#E8483F', '💣': '#6B6B7A' };
    const reduce = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
    const g = _mg = { game: 'catch', x: .5, lv: 1, got: 0, total: 0, hearts: 3, left: 15, over: true, pause: 0, items: [], pops: [], settled: true };
    let W = 0, H = 0, D = 1, last = 0, spawn = 0, L = catchLevel(1), clock = 0, combo = 0, sparks = [], puffs = [];
    // The field's size and the pet's place in it are measured when the field changes size — never in the
    // frame: reading them there, right after moving the pet, made the browser lay the page out 60 times a second.
    const geo = { top: 0, ph: 0, pw: 0, ground: 0 };
    const fit = () => {
      const w = field.clientWidth, h = field.clientHeight;
      if (!w || !h) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (w !== W || h !== H || d !== D) { W = w; H = h; D = d; cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0); sprites.clear(); }
      const pr = petIn.getBoundingClientRect(), fr = field.getBoundingClientRect();
      geo.pw = pr.width; geo.ph = pr.height; geo.top = pr.top - fr.top; geo.ground = geo.top + geo.ph * .94;
      placed = -1; place();
    };
    const ro = window.ResizeObserver ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(field); else window.addEventListener('resize', fit);
    // the pet moves by transform, which the GPU does, rather than by `left`, which lays the page out again
    let placed = -1;
    const place = () => { if (placed === g.x && W) return; placed = g.x; pet.style.transform = `translate3d(${(g.x * W - geo.pw / 2).toFixed(1)}px,0,0)`; };
    // each emoji (and each "+1") is drawn once into a little picture and stamped after that: text with a
    // colour emoji in it is one of the slowest things a canvas does, and a phone did it ~10 times a frame
    const sprites = new Map(), dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const INK = dark ? { good: '#FF9CC4', bad: '#FF8A80', combo: '#C9A8FF' } : { good: '#E0508F', bad: '#D9534F', combo: '#8A5BD6' };
    const sprite = (txt, px, col) => {
      const key = txt + px + (col || '');
      let c = sprites.get(key);
      if (!c) {
        const sz = Math.ceil(px * 1.6);
        c = document.createElement('canvas'); c.width = c.height = Math.ceil(sz * D);
        const x = c.getContext('2d'); x.scale(D, D); x.textAlign = 'center'; x.textBaseline = 'middle';
        if (col) { x.font = `900 ${px}px ${getComputedStyle(root).fontFamily || 'sans-serif'}`; x.lineWidth = px * .22; x.lineJoin = 'round'; x.strokeStyle = dark ? 'rgba(28,22,52,.95)' : 'rgba(255,255,255,.95)'; x.strokeText(txt, sz / 2, sz / 2); x.fillStyle = col; }
        else x.font = `${px}px serif`;
        x.fillText(txt, sz / 2, sz / 2 + (col ? 0 : px * .04));
        c.sz = sz; sprites.set(key, c);
      }
      return c;
    };
    const stamp = (c, x, y, scale = 1, rot = 0, a = 1) => {
      const s = c.sz * scale;
      ctx.globalAlpha = a;
      if (rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(c, -s / 2, -s / 2, s, s); ctx.restore(); }
      else ctx.drawImage(c, x - s / 2, y - s / 2, s, s);
      ctx.globalAlpha = 1;
    };
    // the HUD is written only when what it says changes
    const R = { lv: root.querySelector('.mg-lv'), score: root.querySelector('.mg-score'), hearts: root.querySelector('.mg-hearts'), time: root.querySelector('.mg-time') };
    const said = {};
    const say = (k, v) => { if (said[k] !== v) { said[k] = v; R[k].textContent = v; } };
    let barK = -1, barLow = null;
    const hud = () => {
      say('lv', `第 ${g.lv} 关`);
      say('score', `${Math.min(g.got, L.need)} / ${L.need}`);
      say('hearts', '❤️'.repeat(Math.max(0, g.hearts)) + '🤍'.repeat(Math.max(0, 3 - g.hearts)));
      say('time', `${Math.max(0, Math.ceil(g.left))} 秒`);
      const k = Math.round(Math.max(0, Math.min(1, g.left / L.time)) * 200) / 200;
      if (k !== barK) { barK = k; bar.style.transform = `scaleX(${k})`; }
      const low = g.left < 4;
      if (low !== barLow) { barLow = low; bar.classList.toggle('mg-low', low); }
    };
    const banner = (t) => {
      field.querySelector('.mg-banner')?.remove();
      const b = document.createElement('div'); b.className = 'mg-banner'; b.textContent = t; field.appendChild(b);
      setTimeout(() => b.remove(), 1200);
    };
    const bounce = (cls) => { if (reduce) return; petIn.classList.remove('mg-ouch', 'mg-yum'); void petIn.offsetWidth; petIn.classList.add(cls); };
    const move = (e) => { const r = field.getBoundingClientRect(); g.x = Math.max(.08, Math.min(.92, (e.clientX - r.left) / r.width)); place(); };
    field.addEventListener('pointerdown', move); field.addEventListener('pointermove', move);
    const cleared = () => g.lv - 1;
    // Banks the run: record + points. Also called by closeGames() for a run left half way.
    g.bank = () => { g.settled = true; return _mgSettle('catch', cleared(), g.total, `过了 ${cleared()} 关 · 接到 ${g.total} 个`); };
    const finish = async (why) => {
      g.over = true;
      const head = `<p class="mg-big">过了 ${cleared()} 关</p><p class="mg-line">${why} · 一共接到 ${g.total} 个</p>`;
      cover.style.display = '';
      cover.innerHTML = `<div>${head}<p class="mg-line">算分中…</p></div>`;
      const line = await g.bank();
      if (_mg !== g) return;   // closed while the entry was saving
      g.done = true;
      cover.innerHTML = `<div>${head}${line}`
        + `<button type="button" class="mg-btn mg-start">再玩一次</button>`
        + `<button type="button" class="mg-btn mg-ghost" onclick="App.closeGames()">不玩了</button></div>`;
    };
    const nextLevel = () => {
      g.lv++; L = catchLevel(g.lv);
      Object.assign(g, { got: 0, left: L.time, items: [], pause: 1.2 });
      spawn = .2; combo = 0;
      banner(`🎉 过关！第 ${g.lv} 关 · 要接 ${L.need} 个`);
    };
    const burst = (x, y, col, n) => {
      if (reduce) return;
      for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 120; sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, t: 0, max: .45 + Math.random() * .3, r: 2 + Math.random() * 2.6, col: Math.random() < .35 ? '#FFFFFF' : col }); }
    };
    const draw = (dt) => {
      ctx.clearRect(0, 0, W, H);
      // a soft shadow on the grass under each thing that falls, growing as it comes down: where it will land
      for (const o of g.items) {
        const k = Math.max(0, Math.min(1, o.y / geo.ground));
        ctx.fillStyle = `rgba(60,40,30,${(.05 + .16 * k).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(o.x * W, geo.ground, 6 + 10 * k, 2 + 3 * k, 0, 0, Math.PI * 2); ctx.fill();
      }
      for (const o of g.items) {
        let sc = 1, rot = 0;
        if (!reduce) {
          if (o.e === '⭐') { rot = clock * 2.4 + o.s; sc = 1.05 + .08 * Math.sin(clock * 9 + o.s); }
          else if (o.e === '💣') { sc = 1 + .1 * Math.max(0, Math.sin(clock * 12 + o.s)); rot = Math.sin(clock * 3 + o.s) * .15; }
          else rot = Math.sin(clock * 3 + o.s) * .28;
        }
        if (o.e === '⭐' && !reduce) { ctx.fillStyle = 'rgba(255,220,110,.35)'; ctx.beginPath(); ctx.arc(o.x * W, o.y, 22, 0, Math.PI * 2); ctx.fill(); }
        stamp(sprite(o.e, 30), o.x * W, o.y, sc, rot);
      }
      puffs = puffs.filter(p => { p.t += dt; const k = p.t / .4; ctx.fillStyle = `rgba(255,255,255,${(.7 * (1 - k)).toFixed(3)})`; for (let j = -1; j <= 1; j++) { ctx.beginPath(); ctx.arc(p.x + j * (6 + 10 * k), geo.ground - 4 - 6 * k + Math.abs(j) * 3, 4 + 5 * k, 0, Math.PI * 2); ctx.fill(); } return k < 1; });
      sparks = sparks.filter(p => { p.t += dt; p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = p.t / p.max; ctx.globalAlpha = Math.max(0, 1 - k); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - k * .5), 0, Math.PI * 2); ctx.fill(); return k < 1; });
      ctx.globalAlpha = 1;
      g.pops = g.pops.filter(p => {
        p.t += dt; const k = p.t / .7;
        const sc = reduce ? 1 : Math.min(1.25, .6 + k * 4) - Math.max(0, k - .2) * .3;
        stamp(sprite(p.s, p.big ? 26 : 20, p.bad ? INK.bad : INK.good), p.x, p.y - p.t * 60, sc, 0, Math.max(0, 1 - Math.max(0, k - .45) / .55));
        return k < 1;
      });
      if (combo >= 3) stamp(sprite(`连击 ×${combo}`, 15, INK.combo), g.x * W, geo.top - 16 + (reduce ? 0 : Math.sin(clock * 6) * 2), 1, 0, .95);
    };
    const tick = (t) => {
      if (_mg !== g || g.over) return;
      const dt = last ? Math.min(.05, (t - last) / 1000) : .016; last = t;
      if (!W) fit();
      place();
      clock += dt;
      if (g.pause > 0) { g.pause -= dt; draw(dt); hud(); requestAnimationFrame(tick); return; }
      g.left -= dt; spawn -= dt;
      if (spawn <= 0) {
        const r = Math.random();
        const e = r < L.bomb ? '💣' : r < L.bomb + L.chilli ? '🌶️' : r < L.bomb + L.chilli + L.star ? '⭐' : TREATS[(Math.random() * TREATS.length) | 0];
        g.items.push({ x: .08 + Math.random() * .84, y: -18, v: (L.speed + Math.random() * 70) * (e === '⭐' ? 1.35 : 1), e, s: Math.random() * 6 });
        spawn = L.gap + Math.random() * .2;
      }
      const top = geo.top, reach = geo.pw * .5;
      g.items = g.items.filter(o => {
        o.y += o.v * dt;
        if (o.y > top + 6 && o.y < top + geo.ph * .6 && Math.abs(o.x - g.x) * W < reach) {
          const bad = o.e === '🌶️' || o.e === '💣';
          let s;
          if (o.e === '💣') { g.hearts--; s = '💔'; }
          else if (o.e === '🌶️') { g.got = Math.max(0, g.got - 2); s = '−2'; }
          else { const n = o.e === '⭐' ? 3 : 1; g.got += n; g.total += n; s = '+' + n; }
          g.pops.push({ x: o.x * W, y: top, t: 0, s, bad, big: o.e === '⭐' });
          if (bad) { combo = 0; bounce('mg-ouch'); burst(o.x * W, top + 10, TINT[o.e], 6); }
          else { combo++; bounce('mg-yum'); burst(o.x * W, top + 8, TINT[o.e] || '#FF9EC0', o.e === '⭐' ? 14 : 8); }
          return false;
        }
        if (o.y >= geo.ground) {   // it lands: a puff, and a missed treat breaks the combo
          if (!reduce) puffs.push({ x: o.x * W, t: 0 });
          if (o.e !== '🌶️' && o.e !== '💣') combo = 0;
          return false;
        }
        return true;
      });
      draw(dt);
      hud();
      if (g.hearts <= 0) { ctx.clearRect(0, 0, W, H); finish('三颗心都没了'); return; }
      if (g.got >= L.need) nextLevel();
      else if (g.left <= 0) { ctx.clearRect(0, 0, W, H); finish(`第 ${g.lv} 关差 ${L.need - g.got} 个`); return; }
      requestAnimationFrame(tick);
    };
    cover.addEventListener('click', (e) => {
      if (!e.target.closest('.mg-start')) return;
      L = catchLevel(1);
      Object.assign(g, { lv: 1, got: 0, total: 0, hearts: 3, left: L.time, over: false, done: false, settled: false, pause: 0, items: [], pops: [] });
      last = 0; spawn = .3; combo = 0; sparks = []; puffs = [];
      cover.style.display = 'none';
      field.focus({ preventScroll: true });
      fit(); hud();
      requestAnimationFrame(tick);
    });
    g.stop = () => { if (ro) ro.disconnect(); else window.removeEventListener('resize', fit); };
    requestAnimationFrame(fit);
    // draw every treat once while 「准备好了吗？」 is up, so the first second of a run doesn't pay for it
    setTimeout(() => { if (_mg === g && W) for (const e of [...TREATS, '⭐', '🌶️', '💣']) sprite(e, 30); }, 300);
  }

  /* 记忆翻牌 — four levels: 6, 8, then 10 pairs, each with a limit on moves; the
     last asks for the same 10 pairs with fewer moves to spare. Out of moves with
     pairs still hidden and the run is over. */
  async function _mgCards() {
    const root = _mgShell('🃏 记忆翻牌', `<p class="mg-how">${GAMES.cards.how}。过 1 / 2 / 3 关：+1 / +2 / +3 分。</p>`
      + `<div class="mg-hud"><span class="mg-lv">第 1 关</span><span class="mg-moves">0 / 14 步</span><span class="mg-found">0 / 6 对</span></div>`
      + `<div class="mg-cards"></div><div class="mg-result" aria-live="polite"></div>`);
    const g = _mg = { game: 'cards', lv: 1, moves: 0, total: 0, found: 0, over: false, settled: true, photos: 0 };
    // The couple's own photos when there are any (§5: only the once-per-session load, never a refetch).
    if (!(S.photos || []).length) { try { await _loadStatsSources(); } catch (e) {} }
    if (_mg !== g) return;
    const FALLBACK = ['🌅', '🎡', '🍰', '🏖️', '🎄', '🌸', '🎈', '🍦', '🌙', '🎁'];
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const grid = root.querySelector('.mg-cards'), res = root.querySelector('.mg-result');
    let open = [], lock = false, L = CARD_LEVELS[0];
    const cleared = () => g.lv - 1 + (g.found === L.pairs ? 1 : 0);
    g.bank = () => { g.settled = true; const lv = cleared(); return _mgSettle('cards', lv, g.total, `过了 ${lv} 关 · 用了 ${g.total} 步`); };
    const paint = () => {
      root.querySelector('.mg-lv').textContent = `第 ${g.lv} 关`;
      root.querySelector('.mg-moves').textContent = `${g.moves} / ${L.limit} 步`;
      root.querySelector('.mg-found').textContent = `${g.found} / ${L.pairs} 对`;
    };
    const deal = (lv) => {
      L = CARD_LEVELS[lv - 1];
      const pics = shuffle((S.photos || []).filter(p => p && p.image).slice()).slice(0, L.pairs);
      g.photos = pics.length;
      const faces = FALLBACK.slice(0, L.pairs).map((e, i) => ({ k: i, e, img: pics[i] ? pics[i].image : '' }));
      const deck = shuffle([...faces, ...faces]);
      Object.assign(g, { lv, moves: 0, found: 0, over: false, done: false, pairs: L.pairs, limit: L.limit });
      open = []; lock = false;
      grid.style.setProperty('--mg-cols', L.cols);
      grid.setAttribute('aria-label', `${deck.length} 张牌`);
      grid.innerHTML = deck.map((f, i) =>
        `<button type="button" class="mg-card" data-k="${f.k}" aria-label="第 ${i + 1} 张牌"><i class="mg-back">💗</i>`
        + `<i class="mg-face">${f.img ? `<img src="${_escHtml(f.img)}" alt="" data-e="${f.e}">` : f.e}</i></button>`).join('');
      // A signed photo URL can have expired (4h): that pair falls back to its emoji, on both cards.
      grid.querySelectorAll('img').forEach(im => im.addEventListener('error', () => {
        grid.querySelectorAll(`.mg-card[data-k="${im.closest('.mg-card').dataset.k}"] .mg-face`).forEach(f => { f.textContent = im.dataset.e; });
      }));
      res.innerHTML = '';
      paint();
    };
    const end = async (head) => {
      g.over = true;
      res.innerHTML = `${head}<p class="mg-line">算分中…</p>`;
      const line = await g.bank();
      if (_mg !== g) return;
      g.done = true;
      res.innerHTML = `${head}${line}<button type="button" class="mg-btn mg-again">从第 1 关再来</button>`;
      res.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('.mg-card');
      if (!b || lock || g.over || g.waiting || b.classList.contains('mg-up')) return;
      b.classList.add('mg-up'); open.push(b);
      if (open.length < 2) return;
      const [a, c] = open; open = []; g.moves++; g.total++;
      if (a.dataset.k === c.dataset.k) {
        a.classList.add('mg-ok'); c.classList.add('mg-ok'); g.found++;
      } else {
        lock = true;
        setTimeout(() => { a.classList.add('mg-no'); c.classList.add('mg-no'); }, 430);   // once both have turned: a little shake
        setTimeout(() => { a.classList.remove('mg-up', 'mg-no'); c.classList.remove('mg-up', 'mg-no'); lock = false; }, 800);
      }
      paint();
      if (g.found === L.pairs) {
        if (g.lv === CARD_LEVELS.length) return end(`<p class="mg-big">🎉 4 关全部通关！</p><p class="mg-line">一共用了 ${g.total} 步</p>`);
        g.waiting = true;   // the level is cleared; the next one starts when they are ready
        const nx = CARD_LEVELS[g.lv];
        res.innerHTML = `<p class="mg-big">🎉 第 ${g.lv} 关过了！</p><p class="mg-line">下一关：${nx.pairs} 对，${nx.limit} 步以内</p>`
          + `<button type="button" class="mg-btn mg-next">下一关</button>`;
        res.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (g.moves >= L.limit) {
        end(`<p class="mg-big">步数用完了</p><p class="mg-line">第 ${g.lv} 关还差 ${L.pairs - g.found} 对 · 过了 ${g.lv - 1} 关</p>`);
      }
    });
    res.addEventListener('click', (e) => {
      if (e.target.closest('.mg-next')) { g.waiting = false; deal(g.lv + 1); grid.scrollIntoView({ block: 'nearest' }); }
      if (e.target.closest('.mg-again')) { g.total = 0; g.settled = false; g.waiting = false; deal(1); }
    });
    g.total = 0; g.settled = false;
    deal(1);
  }

  // The doors: one in 小窝's panel, one beside 播放回忆. Added from JS so a
  // stale cached page still gets them (§7.27).
  function _mgDoors() {
    _mgStyle();
    const decor = document.querySelector('.pet-panel .pet-decor-open:not(.mg-open)');
    if (decor && !document.querySelector('.pet-panel .mg-open')) {
      decor.insertAdjacentHTML('afterend', `<button type="button" class="pet-decor-open mg-open" onclick="App.openGames()">🎮 和它玩小游戏</button>`);
    }
    const games = document.querySelector('.pet-panel .mg-open');
    if (games && !document.querySelector('.pet-panel .hm-open')) {
      games.insertAdjacentHTML('afterend', `<button type="button" class="pet-decor-open hm-open" onclick="App.openHome()">🏡 回我们的家</button>`);
    }
    const play = document.getElementById('lp-mem-play');
    if (play && !document.getElementById('mg-cards-open')) {
      play.insertAdjacentHTML('afterend', `<button type="button" class="lp-mem-play" id="mg-cards-open" style="margin-top:8px" onclick="App.playGame('cards')">🃏 用照片玩翻牌</button>`);
    }
  }

  /* ── Public API ── */
  async function connect() {
    const username = document.getElementById('sn-username').value.trim();
    const password = document.getElementById('sn-password').value;

    if (!username) { _loginErr('请输入账号'); return; }
    if (!password) { _loginErr('请输入密码'); return; }

    const btn = document.getElementById('sn-connect-btn');
    if (btn) { btn.disabled = true; btn.textContent = '验证中…'; }
    _loginErr('');
    S.snInstance = SN_INSTANCE;

    try {
      const result = await snPublicFetch('/auth/login', {
        method: 'POST', retry: true,   // signing in twice is harmless
        body: JSON.stringify({ username, password }),
      });

      S.apiKey     = result.apiKey;
      S.matchId    = result.matchId   || '';
      S.activeChar = result.charId    || 'char1';
      S.usingSN    = true;
      _logins++;

      if (S.activeChar === 'char1') {
        S.charName1 = username;
        if (result.partnerName) S.charName2 = result.partnerName;
      } else {
        S.charName2 = username;
        if (result.partnerName) S.charName1 = result.partnerName;
      }

      localStorage.setItem('sn_api_key',   S.apiKey);
      // access tokens expire; without the refresh token a resumed
      // session would be dead on arrival an hour later
      if (result.refreshToken) localStorage.setItem('sn_refresh', result.refreshToken);
      localStorage.setItem('sn_username',  username);
      localStorage.setItem('sn_char',      S.activeChar);
      localStorage.setItem('sn_match',     S.matchId);
      localStorage.setItem('sn_charname1', S.charName1);
      localStorage.setItem('sn_charname2', S.charName2);

      if (!S.matchId) {
        // Registered but partner hasn't paired yet — show pair code screen
        _showWaitingForPair(result.pairCode || '');
        if (btn) { btn.disabled = false; btn.textContent = '登录'; }
        return;
      }

      // Behind the splash, boot() already loaded this couple with the saved
      // session. Loading it all again was ~1.5 s of 「验证中…」 on every open,
      // for data that had arrived seconds before: use it, and catch up behind
      // the open home page instead.
      const warm = _bootWarm && _bootWarm.match === S.matchId && _bootWarm.char === S.activeChar ? _bootWarm : null;
      _bootWarm = null;
      const reused = warm ? await warm.ready.then(() => true, () => false) : false;
      if (reused) refresh().catch(() => {});
      else { await Data.init(); await refresh(); }
      document.getElementById('setup-overlay').classList.add('hidden');
      // The session is up. This path never called the hook — register and a
      // resumed session did — so after a fresh sign-in the weather held back
      // at module load (§7.215) was not sent until the next 20-minute refresh,
      // and the live channel had nothing to open it.
      setTimeout(flushWeather, 0);
      if (S.needsSetup) {
        showSettings();
        showToast('欢迎！请先设置游戏规则 ⚙️');
      } else {
        showToast('✅ 欢迎回来，' + username + '！');
        maybeShowAnniversary();
      }
    } catch (err) {
      S.usingSN = false;
      S.apiKey  = '';
      _loginErr(_loginErrText(err));
      if (btn) { btn.disabled = false; btn.textContent = '登录'; }
    }
  }

  async function register() {
    const username = document.getElementById('reg-username').value.trim();
    const password = document.getElementById('reg-password').value;
    const charId   = document.querySelector('input[name="reg-char"]:checked')?.value || 'char1';
    const pairCode = charId === 'char2'
      ? (document.getElementById('reg-pair-code')?.value.trim() || '')
      : '';

    if (!username) { _regErr('请输入账号名'); return; }
    if (!password) { _regErr('请输入密码'); return; }
    if (charId === 'char2' && !pairCode) { _regErr('请输入伴侣的配对码'); return; }

    const btn = document.getElementById('reg-submit-btn');
    if (btn) { btn.disabled = true; btn.textContent = '注册中…'; }
    _regErr('');
    S.snInstance = SN_INSTANCE;

    try {
      const result = await snPublicFetch('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username, password, charId, pairCode }),
      });

      S.apiKey     = result.apiKey;
      S.matchId    = result.matchId   || '';
      S.activeChar = charId;
      S.usingSN    = true;
      setTimeout(flushWeather, 0);        // after Data.init has the config

      if (charId === 'char1') {
        S.charName1 = username;
      } else {
        S.charName2 = username;
        if (result.partnerName) S.charName1 = result.partnerName;
      }

      localStorage.setItem('sn_api_key',   S.apiKey);
      // access tokens expire; without the refresh token a resumed
      // session would be dead on arrival an hour later
      if (result.refreshToken) localStorage.setItem('sn_refresh', result.refreshToken);
      localStorage.setItem('sn_username',  username);
      localStorage.setItem('sn_char',      S.activeChar);
      localStorage.setItem('sn_match',     S.matchId);
      localStorage.setItem('sn_charname1', S.charName1);
      localStorage.setItem('sn_charname2', S.charName2);

      if (charId === 'char1') {
        // Show pair code for partner to use
        document.getElementById('reg-step-1').classList.add('hidden');
        document.getElementById('reg-step-2').classList.remove('hidden');
        document.getElementById('display-pair-code').textContent = result.pairCode || '------';
      } else {
        // char2 paired → enter app
        await Data.init();
        await refresh();
        document.getElementById('setup-overlay').classList.add('hidden');
        if (S.needsSetup) {
          showSettings();
          showToast('欢迎！请先设置游戏规则 ⚙️');
        } else {
          showToast('🎉 配对成功！欢迎，' + username + '！');
        }
      }
    } catch (err) {
      const msg = err.message.includes('409') ? (err.message.includes('配对码') ? '这个配对码已经用过了，请向 TA 确认' : '账号已存在，请直接登录')
                : err.message.includes('404') ? '配对码无效，请重新确认'
                : err.message.includes('400') ? '请填写完整信息'
                : '注册失败，请稍后再试';
      _regErr(msg);
      if (btn) { btn.disabled = false; btn.textContent = '注册'; }
    }
  }

  function switchTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('panel-login').classList.toggle('hidden', !isLogin);
    document.getElementById('panel-register').classList.toggle('hidden', isLogin);
    const tLogin = document.getElementById('tab-login');
    const tReg   = document.getElementById('tab-register');
    if (tLogin) tLogin.classList.toggle('on', isLogin);
    if (tReg)   tReg.classList.toggle('on', !isLogin);
    document.getElementById('login-tabs')?.classList.toggle('on-reg', !isLogin);   // the new look's sliding pill
    _loginErr('');
    _regErr('');
  }

  function onRegCharChange() {
    const isChar2 = document.querySelector('input[name="reg-char"]:checked')?.value === 'char2';
    document.getElementById('reg-pair-wrap').classList.toggle('hidden', !isChar2);
  }

  function _showWaitingForPair(pairCode) {
    switchTab('register');
    document.getElementById('reg-step-1').classList.add('hidden');
    document.getElementById('reg-step-2').classList.remove('hidden');
    document.getElementById('display-pair-code').textContent = pairCode || '------';
  }

  // Split out so the wording can be tested without a round trip.
  function _loginErrText(err) {
    const m = err && err.message || '';
    if (m.includes('401')) return '账号或密码错误';
    if (m.includes('404')) return '账号不存在，请先注册';
    if (_isNetworkError(err)) {
      return navigator.onLine === false
        ? '手机好像没有网络，连上 wifi 或数据再试一次 📶'
        : '连不上服务器，可能是信号不稳。已自动重试过，请再点一次登录 🔄';
    }
    return `登录失败：${m.slice(0, 80)}`;
  }

  function _loginErr(msg) {
    const el = document.getElementById('sn-login-err');
    if (el) el.textContent = msg;
  }

  function _regErr(msg) {
    const el = document.getElementById('reg-err');
    if (el) el.textContent = msg;
  }

  async function demoMode() {
    S.usingSN     = false;
    S.snInstance  = 'localhost (Demo)';
    document.getElementById('setup-overlay').classList.add('hidden');
    await Data.init();
    await refresh();
    showToast('📱 本地 Demo 模式');
    maybeShowAnniversary();
  }

  function selectChar(charId) {
    S.activeChar = charId;
    S.score = activeScore();
    renderCharSelector();
    renderScore(S.score);
    renderProgress(S.score);
    renderEntryCounts();
    renderCharacterMood(progressInfo(S.score, S.mode, activeNegPts()).pct);
    renderMonthMini();
    renderQuickTop();
    renderToday();
  }

  async function toggleMode() {
    const mode = S.mode === 'reward' ? 'punishment' : 'reward';
    // one tap in the middle of 首页's card changed the rules for BOTH phones (12-05): ask first
    if (!(await showConfirm(mode === 'punishment'
      ? '切换到惩罚模式？\n两个人这个月都按惩罚表算，对方的手机也会变'
      : '切换到奖励模式？\n两个人这个月都按奖励表算，对方的手机也会变', false))) return;
    try { await Data.saveConfig({ mode }); }
    catch (e) { showToast(_isNetworkError(e) ? '📶 网络断了一下，模式没切换，再点一次' : '😥 模式没切换成功，再试一次'); return; }
    S.mode = mode;
    renderMode();
    S.score = activeScore();
    renderProgress(S.score);
    renderCharacterMood(progressInfo(S.score, S.mode, activeNegPts()).pct);
    renderMonthMini();
    if (_ptPane === 'rules') _renderTables();
    showToast(S.mode === 'reward' ? '🏆 切换为奖励模式' : '😈 切换为惩罚模式');
  }

  let _qeSeq = 0;
  async function quickEntry(catId) { return quickEntries([catId]); }

  // One tap on a tile, or several picked in the ＋ sheet: the same row either
  // way, so the month and date rules (§3.1) live in one place.
  async function quickEntries(catIds) {
    const cats = catIds.map(id => S.categories.find(c => c.id === id)).filter(Boolean);
    if (!cats.length) return;
    const total = cats.reduce((n, c) => n + c.pts, 0);

    spawnParticles(total >= 0);

    const date = todayStr(), stamp = Date.now();
    const rows = cats.map((cat, i) => ({
      id: 'e' + stamp + '_' + (++_qeSeq),   // several in one millisecond still get their own id
      catId: cat.id,
      catName: cat.name,
      icon: cat.icon,
      pts: cat.pts,
      desc: '',
      charId: S.activeChar,
      month: date.slice(0, 7),   // always the month OF the date (see submitEntry)
      date,
    }));

    // Said at once — the score has already moved (_saveRows). Only a failure
    // speaks again, once the server has answered.
    if (cats.length === 1) {
      const cat = cats[0];
      showToast(`${cat.icon || '📌'} ${cat.name} ${cat.pts >= 0 ? '+' : ''}${cat.pts} 分！`);
    } else {
      showToast(`记了 ${cats.length} 项 ${total >= 0 ? '+' : ''}${total} 分！`);
    }
    // Every one is tried: a failure in the middle must not hide the ones that saved.
    const done = await _saveRows(rows);
    const bad = done.filter(d => d.status === 'rejected');
    if (bad.length === rows.length) {
      showToast('记录失败: ' + ((bad[0].reason && bad[0].reason.message) || bad[0].reason));
    } else if (bad.length) {
      showToast(`${bad.length} 项没记上，已经撤回`);
    }
    if (bad.length < rows.length) checkThreshold();
  }

  // Backdating is how a 9/30 说晚安 gets logged on 10/1, and it is fine — as
  // long as the couple can see which month the entry will count in. Once that
  // month has been settled, the entry can only join a later round of it, so
  // say so rather than let it quietly miss the result they already saw.
  // Built from JS (not index.html) so a stale cached page still gets it.
  function _wireAddDate() {
    const input = document.getElementById('add-date');
    if (!input) return;
    input.max = todayStr();                 // a future date would sit outside every settle
    input.oninput = _renderAddDateHint;
    _renderAddDateHint();
  }
  function _renderAddDateHint() {
    const input = document.getElementById('add-date');
    if (!input) return;
    let hint = document.getElementById('add-date-hint');
    if (!hint) {
      hint = document.createElement('div');
      hint.id = 'add-date-hint';
      hint.style.cssText = 'font-size:12px;line-height:1.5;color:var(--sub-ink);margin-top:6px';
      input.insertAdjacentElement('afterend', hint);
    }
    const m = (input.value || todayStr()).slice(0, 7);
    const label = m.slice(0, 4) === String(now().getFullYear()) ? `${parseInt(m.slice(5))} 月` : monthLabel(m);
    let text = '';
    if (m < monthKey()) {
      const settled = (S.historyRecords || []).some(r => r.month === m);
      text = settled
        ? `📌 ${label}已经结算过了，这条会作为 ${label}的补记，下次结算时单独算一笔`
        : `📌 这条算在 ${label}，结算 ${label}时一起算`;
    }
    hint.textContent = text;
    hint.style.display = text ? '' : 'none';
  }

  function openAddModal() {
    document.getElementById('add-entry-id').value = '';
    document.getElementById('modal-add-title').textContent = '✏️ 自定义记分';
    document.getElementById('modal-add-btn').textContent = '记录 ✨';
    document.getElementById('add-date').value = todayStr();
    _wireAddDate();
    document.getElementById('add-desc').value = '';
    const sel = document.getElementById('add-cat-select');
    sel.innerHTML = S.categories.filter(c=>c.active!==false).map(c =>
      `<option value="${c.id}" data-pts="${c.pts}">${_escHtml(c.icon || '📌')} ${_escHtml(c.name)} (${c.pts>=0?'+':''}${c.pts})</option>`
    ).join('');
    sel.onchange = () => {
      const opt = sel.selectedOptions[0];
      document.getElementById('add-pts').value = opt?.dataset.pts || '10';
    };
    if (sel.selectedOptions[0]) document.getElementById('add-pts').value = sel.selectedOptions[0].dataset.pts;
    _u3dAddForm();
    openModal('modal-add');
  }

  function openEditEntryModal(id) {
    if (_stillSaving(id)) return;
    const entry = S.entries.find(e => e.id === id);
    if (!entry) return;
    document.getElementById('add-entry-id').value = id;
    document.getElementById('modal-add-title').textContent = '📝 编辑记录';
    document.getElementById('modal-add-btn').textContent = '保存 ✅';
    document.getElementById('add-date').value = entry.date || todayStr();
    _wireAddDate();
    document.getElementById('add-pts').value = entry.pts || 0;
    document.getElementById('add-desc').value = entry.desc || '';
    const sel = document.getElementById('add-cat-select');
    const activeCats = S.categories.filter(c=>c.active!==false);
    // System entries (商店兑换, 每日签到) and entries whose category was later
    // deleted have no matching option — without a placeholder the browser
    // auto-selects the first category and saving would silently rewrite the
    // entry's name/icon.
    const inList = activeCats.some(c => c.id === entry.catId);
    // System catNames (每日签到/商店兑换) already embed their emoji — don't
    // prepend the icon again or the option shows it twice.
    const keepName = (entry.catName && entry.catName !== 'undefined') ? entry.catName : '自定义';
    const keepIcon = entry.icon && !keepName.includes(entry.icon) ? entry.icon + ' ' : (entry.icon ? '' : '📌 ');
    const keepOpt = inList ? '' :
      `<option value="__original__" data-pts="${entry.pts || 0}" selected>${_escHtml(keepIcon)}${_escHtml(keepName)}（原分类）</option>`;
    sel.innerHTML = keepOpt + activeCats.map(c =>
      `<option value="${c.id}" data-pts="${c.pts}" ${c.id === entry.catId ? 'selected' : ''}>${_escHtml(c.icon || '📌')} ${_escHtml(c.name)} (${c.pts>=0?'+':''}${c.pts})</option>`
    ).join('');
    sel.onchange = () => {
      const opt = sel.selectedOptions[0];
      document.getElementById('add-pts').value = opt?.dataset.pts || '10';
    };
    _u3dAddForm();
    openModal('modal-add');
  }

  async function submitEntry() {
    const editId = document.getElementById('add-entry-id').value;
    const catId  = document.getElementById('add-cat-select').value;
    const pts    = parseInt(document.getElementById('add-pts').value) || 0;
    const desc   = document.getElementById('add-desc').value.trim();
    const date   = document.getElementById('add-date').value || todayStr();
    const cat    = S.categories.find(c => c.id === catId) || {};
    // The entry's month is the month OF ITS DATE, never "the month right now".
    // Using S.month here is what put four 9/30 entries logged on 10/1 into
    // October, so September's 月末结算 left them out. 月末结算 archives by
    // this label, so it has to agree with the date the couple picked.
    const month  = date.slice(0, 7);
    if (date > todayStr()) { showToast('📅 日期不能选未来哦'); return; }

    try {
      if (editId) {
        const existing = S.entries.find(e => e.id === editId);
        // "__original__" = system/deleted category kept as-is: only update
        // the editable fields, never rewrite the entry's identity.
        const keep = catId === '__original__';
        await Data.updateEntry(editId, {
          catId:   keep ? (existing?.catId || '') : catId,
          catName: keep ? (existing?.catName || '自定义') : (cat.name || existing?.catName || '自定义'),
          icon:    keep ? (existing?.icon || '📌')       : (cat.icon || existing?.icon || '📌'),
          pts, desc, date, month,
        });
        closeModal('modal-add');
        showToast('已更新 ✅');
      } else {
        const entry = {
          id: 'e' + Date.now() + '_' + (++_qeSeq),
          catId, catName: cat.name || '自定义',
          icon: cat.icon || '📌',
          pts, desc, date,
          charId: S.activeChar,
          month,
        };
        spawnParticles(pts >= 0);
        closeModal('modal-add');
        document.getElementById('add-desc').value = '';
        showToast(`已记录 ${pts>=0?'+':''}${pts} 分 ✅`);
        const [res] = await _saveRows([entry]);
        if (res.status === 'rejected') {
          // the sheet closed on the tap; put it back with the note they wrote
          document.getElementById('add-desc').value = desc;
          openModal('modal-add');
          throw res.reason;
        }
        checkThreshold();
        return;
      }
      await refresh();
    } catch (err) {
      if (_isSettledErr(err)) { closeModal('modal-add'); return _settledUnderYou(); }
      showToast('操作失败: ' + err.message);
    }
  }

  async function deleteEntry(id) {
    if (_stillSaving(id)) return;
    if (!(await showConfirm('确认删除这条记录？'))) return;
    const gone = S.entries.find(e => String(e.id) === String(id));
    try {
      await Data.deleteEntry(id);
      if (gone && gone.catName === CHECKIN_CAT) forgetCheckin(gone.charId || 'char1', gone.date);
      showToast('已删除 🗑️');
      await refresh();
    } catch (err) {
      if (_isSettledErr(err)) return _settledUnderYou();
      showToast('删除失败: ' + err.message);
    }
  }

  // The server refuses to change an entry that a 月末结算 already counted
  // (its history row was computed from it). That only happens when the other
  // phone settled a moment ago and this screen hasn't caught up.
  const _isSettledErr = (err) => /SN 409/.test(err?.message || '') && /settled/.test(err.message);
  async function _settledUnderYou() {
    showToast('🔒 这条已经被结算进历史了，不能再改');
    await refresh().catch(() => {});
  }

  // Group entries by the calendar month they were actually logged in. Needed
  // because GET /entries returns every UNSETTLED entry regardless of month
  // (see Data.getEntries) — if a 月末结算 gets missed, older months' entries
  // stay visible instead of silently disappearing, and each one still needs
  // its own accurate history record rather than being lumped together.
  function _groupEntriesByMonth(entries) {
    const map = new Map();
    entries.forEach(e => {
      const m = e.month || (e.date ? e.date.slice(0, 7) : S.month);
      if (!map.has(m)) map.set(m, []);
      map.get(m).push(e);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));  // oldest first
  }

  // Same score/outcome logic as outcomeScoreFor()/getOutcome(), scoped to an
  // arbitrary entries subset instead of the couple's all-time S.char*Score.
  function _monthOutcomes(entries) {
    const { char1, char2, neg1, neg2 } = calcCharScores(entries);
    const s1 = S.mode === 'reward' ? char1 : -neg1;
    const s2 = S.mode === 'reward' ? char2 : -neg2;
    return {
      s1, s2,
      o1: getOutcome(s1, S.mode), o2: getOutcome(s2, S.mode),
      i1: progressInfo(char1, S.mode, neg1), i2: progressInfo(char2, S.mode, neg2),
    };
  }

  let _pendingSettleGroups  = [];  // [[month, entries], ...] chosen at confirm time
  let _settlePastGroups     = [];  // months that are definitely over
  let _settleCurrentGroups  = [];  // the still-running month (and any later label)
  let _settling = false;           // a double tap must not send two settles

  function openSettleModal() {
    // Nothing logged → settling would just create an empty record.
    // Give clear feedback instead of opening a modal that appears to do nothing.
    if (!S.entries.length) {
      showToast('📭 还没有任何记分，先记录一下再结算吧！');
      return;
    }
    // The current month is still being lived in — closing it early would wipe
    // a half-finished month's points. Past months are over and safe to sweep;
    // the current one is only settled if the user explicitly ticks the box.
    // Every group at or after this month goes behind that box — `find` used to
    // keep only the first, so anything labelled later was never offered at all.
    const groups   = _groupEntriesByMonth(S.entries);
    const thisMonth = monthKey();
    _settlePastGroups    = groups.filter(([m]) => m < thisMonth);
    _settleCurrentGroups = groups.filter(([m]) => m >= thisMonth);
    const settledBefore  = new Set((S.historyRecords || []).map(r => r.month));

    const prev = document.getElementById('settle-preview');
    const fmtScore = s => (s > 0 ? '+' : '') + s;

    const charCard = (charId, score, info, outcome) => {
      const name   = charDisplayName(charId);
      const result = outcome
        ? (S.mode === 'reward' ? `🎊 ${_escHtml(outcome.icon || '🎁')} ${_escHtml(outcome.name || '')}` : `⚠️ ${_escHtml(outcome.icon || '⚠️')} ${_escHtml(outcome.name || '')}`)
        : (S.mode === 'reward' ? '这个月没到奖励' : '没有惩罚 🎉');
      return `<div class="settle-char-card ${charId}">
        <div class="sc-name">${_escHtml(name)}</div>
        <div class="sc-score">${fmtScore(score)}</div>
        <div class="sc-pct">${info.pct}% 完成</div>
        <div class="sc-result">${result}</div>
      </div>`;
    };

    const monthBlock = ([month, monthEntries]) => {
      const r = _monthOutcomes(monthEntries);
      const anyReward = S.mode === 'reward' && (r.o1 || r.o2);
      const anyPunish = S.mode === 'punishment' && (r.o1 || r.o2);
      // A month that already has a history row is being settled AGAIN — the
      // entries were added after its first 结算 — so say what this round is.
      // (settle-*: these were .sp-icon/.sp-title, the start page's raised 40px title — §1.1 — which broke 「结算」 in two)
      const tag = month === thisMonth ? '本月 · 进行中'
                : settledBefore.has(month) ? `补记 ${monthEntries.length} 条` : '';
      return `<div class="settle-month-block">
        <div class="settle-icon">${anyReward ? '🎊' : anyPunish ? '😱' : '📊'}</div>
        <div class="settle-title"><b>${monthLabel(month)}</b> 结算</div>${tag ? `<span class="settle-tag">${tag}</span>` : ''}
        <div class="settle-char-row">
          ${charCard('char1', r.s1, r.i1, r.o1)}
          ${charCard('char2', r.s2, r.i2, r.o2)}
        </div>
      </div>`;
    };

    let html = '';
    if (_settlePastGroups.length) {
      html += `<div class="settle-multi-note">⚠️ 有 ${_settlePastGroups.length} 个已过去的月份尚未结算，将分别存入历史记录</div>`;
      html += _settlePastGroups.map(g => monthBlock(g)).join('<div class="settle-month-sep"></div>');
    }
    if (_settleCurrentGroups.length) {
      if (_settlePastGroups.length) html += '<div class="settle-month-sep"></div>';
      // Default: OFF when there are past months to clean up (the common
      // "I forgot to settle" case — don't also close the month they're in),
      // ON when the current month is all there is (the normal month-end flow).
      // Unticked, this month folds to one dim line: shown full size it looked as
      // if it would be settled too, and a settle can't be undone (12-05).
      const defaultOn = _settlePastGroups.length === 0;
      const m = Number(_settleCurrentGroups[0][0].slice(5, 7));
      html += `<div id="settle-cur" class="settle-cur${defaultOn ? ' on' : ''}">
        <div class="settle-cur-off">${m} 月还在进行 · 这次不结算</div>
        <div class="settle-cur-full">${_settleCurrentGroups.map(g => monthBlock(g)).join('<div class="settle-month-sep"></div>')}</div>
      </div>`;
      html += `<label class="settle-current-opt">
        <input type="checkbox" id="settle-include-current" ${defaultOn ? 'checked' : ''} onchange="document.getElementById('settle-cur').classList.toggle('on', this.checked)"/>
        <span>同时结算本月（${m} 月）——本月还没结束，通常等月底再结算</span>
      </label>`;
    }
    html += `<div style="font-size:12px;color:var(--sub);margin-top:4px">结算后这个月的分数存进历史，下个月从 0 开始</div>`;

    prev.innerHTML = html;
    openModal('modal-settle');
  }

  async function confirmSettle() {
    if (_settling) return;
    // Read the opt-in at confirm time, so the user can tick/untick freely
    // before committing.
    const includeCurrent = !!document.getElementById('settle-include-current')?.checked;
    _pendingSettleGroups = [
      ..._settlePastGroups,
      ...(includeCurrent ? _settleCurrentGroups : []),
    ];
    if (!_pendingSettleGroups.length) {
      closeModal('modal-settle');
      showToast('ℹ️ 没有选择要结算的月份');
      return;
    }
    _settling = true;
    const btn = document.querySelector('#modal-settle .btn-primary');
    const btnText = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '结算中…'; }
    let done = 0;
    try {
      let res, r;
      // Settle oldest → newest so history stays in the order it happened.
      for (const [month, monthEntries] of _pendingSettleGroups) {
        r = _monthOutcomes(monthEntries);
        res = await Data.settleMonth(
          month, r.s1, r.s2, S.mode,
          r.o1 ? r.o1.name : '无结果',
          r.o2 ? r.o2.name : '无结果',
          monthEntries.map(e => [e.id, parseInt(e.pts) || 0, e.charId || 'char1'])
        );
        done++;
      }
      closeModal('modal-settle');

      const multi = _pendingSettleGroups.length > 1;
      if (res && res.alreadySettled) {
        showToast('✅ 已由对方结算，同步中…');
      } else if (multi) {
        showToast(`✅ 已补齐结算 ${_pendingSettleGroups.length} 个月份！`);
      } else if (S.mode === 'reward' && (r.o1 || r.o2))    { spawnConfetti(); showToast('🎊 恭喜！奖励达成！'); }
      else if (S.mode === 'punishment' && (r.o1 || r.o2)) { spawnFlash();   showToast('😱 惩罚触发！'); }
      else                                                { showToast('✅ 已结算，新的一轮开始！'); }

      _pendingSettleGroups = [];
      _settlePastGroups = []; _settleCurrentGroups = [];
      S.month = monthKey();
      try { await Data.reloadTiers(); } catch {}
      await refresh();
    } catch (err) {
      if (/SN 409/.test(err.message || '')) {
        // The entries moved under the preview: the partner logged, edited or
        // deleted something for that month after this screen last loaded.
        // The server wrote nothing for that month, so show the real numbers
        // and let them confirm again rather than archive what nobody saw.
        closeModal('modal-settle');
        try { await Data.reloadTiers(); } catch {}
        await refresh().catch(() => {});
        _settling = false;
        if (!S.entries.length) { showToast('✅ 已由对方结算，同步好了'); return; }
        openSettleModal();
        showToast(done ? `✅ 已结算 ${done} 个月；刚刚有新的记录，请再确认一次`
                       : '🔄 刚刚有新的记录，已更新数字，请再确认一次');
      } else {
        showToast('结算失败: ' + err.message);
      }
    } finally {
      _settling = false;
      if (btn) { btn.disabled = false; btn.textContent = btnText || '确认结算 🎊'; }
    }
  }

  // 首页 · 积分 · ＋ · 一起 · 商店 (CLAUDE.md §7.36). The old names still work:
  // 'tables' and 'history' are panes of 积分 now, 'settings' is the ⚙️.
  async function nav(page) {
    if (page === 'tables' || page === 'rules') return showTables();
    if (page === 'history') return showHistory();
    if (page === 'settings') { showSettings(); return; }
    if (page === 'shop') {
      _setTab(document.documentElement.dataset.tab || 'home', 'shop', true);
      await showShop();
      return;
    }
    if (!['home', 'points', 'together'].includes(page)) return;
    _leaveShop();
    _setTab(page);
    if (page === 'home') {
      // Pull latest — the partner may have logged entries or settled the month
      await refresh();
    } else if (page === 'points') {
      pointsPane(_ptPane);
    } else if (page === 'together') {
      renderTogetherTiles();
      renderLetterBanner();
      renderPetBanner();
      renderSharedGoal();
      // letters, photos and the garden may not have arrived yet; the tiles fill in when they do
      _loadStatsSources().then(() => { renderTogetherTiles(); renderPetBanner(); renderSharedGoal(); }).catch(() => {});
    }
  }
  function _leaveShop() {
    const pg = document.getElementById('shop-page');
    if (pg && pg.classList.contains('open')) pg.classList.remove('open');
    document.documentElement.classList.remove('shop-on');
  }

  // Opens on what this phone already has, then asks the server for the claim
  // states (the partner may have claimed or settled) and redraws only if
  // something changed — waiting first left the pane dead for a second.
  async function showTables() {
    _leaveShop();
    _setTab('points');
    pointsPane('rules');
  }
  async function _loadRulesPane() {
    const sig = () => JSON.stringify([S.rewards, S.punishments]);
    _renderTables();
    const before = sig();
    try { await Data.reloadTiers(); } catch {}
    if (sig() !== before && _ptPane === 'rules') _renderTables();
  }

  function _renderTables() {
    const content = document.getElementById('modal-tables-content');
    const title   = document.getElementById('modal-tables-title');
    const outcome = getOutcome(outcomeScoreFor(S.activeChar), S.mode);

    const note = document.getElementById('rules-note');
    if (note) note.textContent = S.mode === 'reward'
      ? `${charDisplayName(S.activeChar)} 本月到了几分，就能领对应的奖励（每个奖励每人每月一次）。`
      : `本月扣分到了门槛，就要接受对应的惩罚。`;
    if (S.mode === 'reward') {
      title.textContent = '🏆 奖励表';
      const myScore = activeScore();
      const sorted = [...S.rewards].sort((a,b) => a.minPts - b.minPts);
      content.innerHTML = `<div class="tier-table">${
        sorted.map(r => {
          // Claim → bag needs SN; button only when reached and not yet claimed.
          // Claims are per character: the table reflects the ACTIVE character's
          // own claim state, so each partner can claim every reward once.
          let claimHtml = '';
          if (S.usingSN) {
            const myClaimed = S.activeChar === 'char2' ? r.claimed2 : r.claimed1;
            if (myClaimed) {
              claimHtml = `<div class="tier-claimed">✅ 已领取</div>`;
            } else if (myScore >= r.minPts) {
              claimHtml = `<button class="tier-claim-btn" onclick="App.claimReward('${r.id}')">🎁 领取</button>`;
            }
          }
          return `
          <div class="tier-row ${outcome && outcome.id === r.id ? 'current-tier' : ''}">
            <div class="tier-icon">${_escHtml(r.icon || '🎁')}</div>
            <div class="tier-info">
              <div class="tier-name">${_escHtml(r.name || '')}</div>
              <div class="tier-desc">${_escHtml(r.desc || '')}</div>
            </div>
            <div class="tier-pts-label tier-pts-reward">≥ ${r.minPts} 分</div>
            ${claimHtml}
          </div>`;
        }).join('')
      }</div>`;
    } else {
      title.textContent = '😈 惩罚表';
      const sorted = [...S.punishments].sort((a,b) => a.minPts - b.minPts);
      content.innerHTML = `<div class="tier-table">${
        sorted.map(p => `
          <div class="tier-row ${outcome && outcome.id === p.id ? 'current-tier' : ''}">
            <div class="tier-icon">${_escHtml(p.icon || '⚠️')}</div>
            <div class="tier-info">
              <div class="tier-name">${_escHtml(p.name || '')}</div>
              <div class="tier-desc">${_escHtml(p.desc || '')}</div>
            </div>
            <div class="tier-pts-label tier-pts-punish">≥ ${p.minPts} 分</div>
          </div>`).join('')
      }</div>`;
    }
  }

  async function claimReward(rewardId) {
    const r = S.rewards.find(x => x.id === rewardId);
    if (!r) return;
    const who = charDisplayName(S.activeChar);
    if (!(await showConfirm(`以「${who}」的身份领取奖励「${r.icon || '🎁'} ${r.name}」？将放入 TA 的背包 🎒`))) return;
    try {
      await ShopData.claimReward(rewardId);
      spawnConfetti();
      showToast(`🎉 ${who} 已领取「${r.name}」，快去背包看看！`);
      if (S.activeChar === 'char2') r.claimed2 = true; else r.claimed1 = true;
      await showTables();
    } catch (err) {
      if (_isNetworkError(err)) {   // not resent (a claim is not harmless twice): look again instead of guessing
        showToast('📶 网络断了一下 · 已重新查看，没领到的话再点一次');
        Data.init().then(() => showTables()).catch(() => {});
        return;
      }
      const msg = err.message.includes('already_claimed')   ? '这个奖励已经领取过了'
                : err.message.includes('score_not_reached') ? '积分还没达到这个奖励的门槛哦'
                : '领取失败: ' + err.message;
      showToast('⚠️ ' + msg);
    }
  }

  async function showHistory() {
    _leaveShop();
    _setTab('points');
    pointsPane('history');
  }
  async function _loadHistoryPane() {
    const content = document.getElementById('history-content');
    const known = _historyFetched ? S.historyRecords : null;
    if (known) _renderHistory(known);
    else content.innerHTML = `<div class="empty-state"><div class="es-icon">⏳</div>加载中…</div>`;
    let records;
    try { records = await Data.getHistory(); } catch (err) { if (!known) content.innerHTML = `<div class="empty-state"><div class="es-icon">📅</div>历史加载失败</div>`; return; }
    const changed = !known || JSON.stringify(records) !== JSON.stringify(known);
    S.historyRecords = records;
    _historyFetched = true;
    if (changed && _ptPane === 'history') _renderHistory(records);
  }

  function _renderHistory(records) {
    const content = document.getElementById('history-content');

    if (!records.length) {
      content.innerHTML = `<div class="empty-state"><div class="es-icon">📅</div>还没有历史记录</div>`;
    } else {
      const fmtS = s => (s > 0 ? '+' : '') + s;
      // A month can be settled in more than one round (entries added after
      // its first 结算). Number the rounds so two 「2026-09」 rows read as
      // what they are rather than as a duplicate.
      const rounds = {};
      records.forEach(r => (rounds[r.month] ||= []).push(r.settledAt || ''));
      Object.values(rounds).forEach(a => a.sort());
      content.innerHTML = records.map(r => {
        const c1 = r.char1Pts !== undefined ? r.char1Pts : (r.totalPts || 0);
        const c2 = r.char2Pts !== undefined ? r.char2Pts : 0;
        const all = rounds[r.month];
        const round = all.length > 1
          ? `<div style="font-size:11px;font-weight:600;color:var(--sub-ink);margin-top:2px">第 ${all.indexOf(r.settledAt || '') + 1} 轮</div>` : '';
        return `<div class="history-item">
          <div class="history-month">${r.month}${round}</div>
          <div class="history-info">
            <div class="history-result" style="font-size:13px">
              <span class="entry-char-badge char1" style="margin-right:4px">${_escHtml(S.charName1 || '')}</span>${fmtS(c1)} → ${_escHtml(r.result1 || r.resultName || '无')}
            </div>
            <div class="history-result" style="font-size:13px;margin-top:3px">
              <span class="entry-char-badge char2" style="margin-right:4px">${_escHtml(S.charName2 || '')}</span>${fmtS(c2)} → ${_escHtml(r.result2 || '无')}
            </div>
            <div class="history-score">${r.mode==='reward'?'🏆 奖励':'😈 惩罚'}模式</div>
          </div>
          <div class="history-badge ${r.mode === 'reward' ? 'reward' : 'punishment'}">${r.mode==='reward'?'🏆':'😈'}</div>
        </div>`;
      }).join('');
    }
  }

  async function setCharImg(n, input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    showToast('正在处理图片…');
    const data = await compressImage(file, 150, 0.6);
    if (!data) { showToast('图片读取失败'); return; }
    if (n === 1) S.charImg1 = data;
    else         S.charImg2 = data;
    if (S.usingSN) {
      try {
        // charId targets the slot being edited, so either partner can set both
        await snFetch('/auth/charimg', { method: 'PUT', body: JSON.stringify({ charImg: data, charId: n === 1 ? 'char1' : 'char2' }) });
        showToast('📷 头像换好了');
      } catch (err) {
        const msg = err.message.includes('partner_not_found') ? '对方还没注册，暂时无法设置 TA 的头像' : '图片同步失败: ' + err.message.slice(0, 60);
        showToast(msg);
      }
    } else {
      await Data.saveConfig({ charImg1: S.charImg1, charImg2: S.charImg2 });
      showToast('📷 图片已更新！');
    }
    renderCharacters();
    _refreshSettingsPreview();
  }

  async function resetCharImg(n) {
    if (S.usingSN) {   // the server first: a failed reset said 「已重置」 and the picture came back on the next open
      try { await snFetch('/auth/charimg', { method: 'PUT', body: JSON.stringify({ charImg: '', charId: n === 1 ? 'char1' : 'char2' }) }); }
      catch (e) { showToast(_isNetworkError(e) ? '📶 网络断了一下，没重置成功，再试一次' : '😥 没重置成功，再试一次'); return; }
    }
    if (n === 1) S.charImg1 = '';
    else         S.charImg2 = '';
    if (!S.usingSN) {
      await Data.saveConfig({ charImg1: S.charImg1, charImg2: S.charImg2 });
    }
    renderCharacters();
    _refreshSettingsPreview();
    showToast('已重置为默认图片');
  }

  function _refreshSettingsPreview() {
    for (const n of [1, 2]) {
      const img    = n === 1 ? S.charImg1 : S.charImg2;
      const svg    = n === 1 ? POCHACCO_SVG : ADAI_SVG;
      const wrap   = document.getElementById(`img${n}-preview-wrap`);
      const reset  = document.getElementById(`img${n}-reset`);
      const label  = document.getElementById(`img${n}-name`);
      if (!wrap) continue;
      if (img) {
        wrap.innerHTML = `<img src="${img}" class="char-picker-preview" style="border-radius:50% 50% 40% 40%"/>`;
        if (reset) reset.style.display = 'flex';
      } else {
        // Show mini SVG
        const miniSvg = svg.replace('class="char-svg"', 'class="char-picker-preview svg-preview"');
        wrap.innerHTML = miniSvg;
        if (reset) reset.style.display = 'none';
      }
      if (label) label.textContent = n === 1 ? (S.charName1 || 'Pochacco') : (S.charName2 || '阿呆');
    }
  }

  /* ── Settings: reset actions ── */

  // Wipes ONLY this device's local試玩 data. Deliberately hidden while signed
  // in to ServiceNow so it can never be mistaken for "delete our real data".
  async function clearDemoData() {
    if (S.usingSN) { showToast('云端账号不需要清除本地数据'); return; }
    if (!(await showConfirm('清除这台设备上的本地 Demo 数据？\n所有试玩的记录、情书、回忆、宠物都会消失，且无法恢复。'))) return;
    localStorage.removeItem(LS.KEY);
    showToast('🧹 已清除，正在重新开始…');
    setTimeout(() => location.reload(), 700);
  }

  // Re-adopting is the one legitimate way to reset EXP: a fresh petBase is
  // sent alongside petExp 0, which is the only case r02 allows the stored
  // high-water mark to drop (see the pet notes in CLAUDE.md).
  async function resetPet() {
    if (!S.petSpecies) { openPetAdopt(); return; }
    if (!(await showConfirm(`确定让「${petName()}」重新开始吗？\n等级、经验和小窝币都会清零，可以重新选一只从 0 养起。\n（已买的家具会保留）`))) return;
    try {
      if (!(await _loadStatsSources(true))) { showToast('网络不太好，等一下再试'); return; }
      // Need the bag loaded to know what the outgoing pet actually spent —
      // 重置 is reachable from 设置, which never opens the room. Without it the new pet owed every coin already spent.
      try { S.decorOwned = await Data.getDecorOwned(); } catch { showToast('网络不太好，等一下再试'); return; }
      // the room as it is now, not as this phone loaded it at start-up (it would put back the partner's changes)
      if (S.usingSN) { try { S.equipped = parseEquipped((await snFetch('/config?room=1')).petEquipped); } catch { showToast('网络不太好，等一下再试'); return; } }
      const base = petExpDerived();
      const eq = S.equipped || (S.equipped = defaultEquipped());
      eq.sf = decorSpentTotal();
      S.petSpecies = ''; S.petName = ''; S.petBase = base; S.petExpStored = 0;
      await Data.saveConfig({ petSpecies: '', petName: '', petBase: base, petExp: 0,
                              petEquipped: encodeEquipped(eq) });   // the long JSON shape dropped every 置前/置后
      closeModal('modal-settings');
      renderPetBanner();
      showToast('🥚 可以重新领养啦');
      openPetAdopt();
    } catch (err) {
      showToast('重置失败: ' + err.message);
    }
  }

  function showSettings() {
    const themeSel = document.getElementById('cfg-theme');
    if (themeSel) themeSel.value = themeMode();
    const wxSel = document.getElementById('cfg-weather');
    if (wxSel) wxSel.value = wxMode();
    const lookSel = document.getElementById('cfg-look');
    if (lookSel) lookSel.value = lookMode();
    const demoBtn = document.getElementById('cfg-clear-demo');
    if (demoBtn) demoBtn.style.display = S.usingSN ? 'none' : 'flex';
    // demo mode has no account, so nothing to change a password on
    const acctZone = document.getElementById('cfg-account-zone');
    if (acctZone) acctZone.style.display = S.usingSN ? 'flex' : 'none';
    const pwMsg = document.getElementById('cfg-pw-msg');
    if (pwMsg) { pwMsg.textContent = ''; pwMsg.className = 'cfg-pw-msg'; }
    ['cfg-pw-current','cfg-pw-new','cfg-pw-confirm'].forEach(id => {
      const el = document.getElementById(id); if (el) el.value = '';
    });
    document.getElementById('cfg-reward-target').value    = S.rewardTarget;
    document.getElementById('cfg-punish-threshold').value = S.punishThreshold;
    document.getElementById('cfg-name1').value = S.charName1 || 'Pochacco';
    document.getElementById('cfg-name2').value = S.charName2 || '阿呆';
    document.getElementById('cfg-start-date').value = S.startDate || '';
    _fillBirthdayFields();
    _refreshSettingsPreview();
    openModal('modal-settings');
  }

  /* ServiceNow had no way to change a password — accounts were created once
     and the value in u_love_auth never moved. Supabase Auth does, and the
     migration hands out temporary passwords, so this is the screen that lets
     them actually be replaced. */
  async function changePassword() {
    const elCur = document.getElementById('cfg-pw-current');
    const elNew = document.getElementById('cfg-pw-new');
    const elCfm = document.getElementById('cfg-pw-confirm');
    const msg   = document.getElementById('cfg-pw-msg');
    const btn   = document.getElementById('cfg-pw-btn');
    const say = (text, cls) => { msg.textContent = text; msg.className = 'cfg-pw-msg ' + (cls || ''); };

    const cur = elCur.value, next = elNew.value, confirm = elCfm.value;
    if (!cur || !next)       return say('请输入当前密码和新密码', 'err');
    if (next.length < 6)     return say('新密码至少 6 位', 'err');
    if (next !== confirm)    return say('两次输入的新密码不一样', 'err');
    if (next === cur)        return say('新密码和当前密码一样', 'err');

    say('');
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '修改中…';
    try {
      let res;
      try {
        res = await snFetch('/auth/password', {
          method: 'PUT', retry: false,   // never twice: the first one revokes the session the second is sent with
          body: JSON.stringify({ currentPassword: cur, newPassword: next }),
        });
      } catch (e) {
        if (!_isNetworkError(e)) throw e;
        // the answer was lost: did it change? signing in with the new one tells us, and gives the fresh session
        const username = localStorage.getItem('sn_username') || '';
        const r = username ? await snPublicFetch('/auth/login', { method: 'POST', retry: true, body: JSON.stringify({ username, password: next }) }).catch(() => null) : null;
        if (!r || !r.apiKey) throw e;
        res = { accessToken: r.apiKey, refreshToken: r.refreshToken };
      }
      /* Changing the password revokes the session this request was made with,
         so adopt the fresh one the server hands back — otherwise the very
         next request 401s and the app looks broken right after succeeding. */
      if (res && res.accessToken) {
        S.apiKey = res.accessToken;
        localStorage.setItem('sn_api_key', res.accessToken);
        if (res.refreshToken) localStorage.setItem('sn_refresh', res.refreshToken);
      }
      elCur.value = elNew.value = elCfm.value = '';
      say('');
      closeModal('modal-settings');
      showToast('密码已更新 ✅');
    } catch (err) {
      // 403 = wrong current password; 401 = the session itself is no longer valid
      if (_isNetworkError(err))             say('网络断了一下，不确定改好了没有。下次登录先试新密码', 'err');
      else if (/\b403\b/.test(err.message)) say('当前密码不对', 'err');
      else if (/\b401\b/.test(err.message)) say('登录已过期，请重新登录', 'err');
      else                                  say('修改失败，请再试一次', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  async function saveConfig() {
    const rewardTarget    = parseInt(document.getElementById('cfg-reward-target').value)    || 100;
    const punishThreshold = parseInt(document.getElementById('cfg-punish-threshold').value) || -80;
    const charName1   = document.getElementById('cfg-name1').value.trim() || 'Pochacco';
    const charName2   = document.getElementById('cfg-name2').value.trim() || '阿呆';
    const startDate   = document.getElementById('cfg-start-date').value  || '';
    const birthday1   = _readBirthdayField(1), birthday2 = _readBirthdayField(2);
    if (birthday1 === null || birthday2 === null) { showToast('📅 生日选了一个不存在的日子，再看一下'); return; }
    /* Only what was CHANGED goes to the server (found 12-05). A phone resumed
       days ago fills this form from its old copy, and sending every field put
       the partner's newer mode, targets, start date and birthdays back without
       a word. The mode has its own switch and is never sent from here. And
       nothing changes on screen until the server has it: a failed save used to
       show the new names until the next open, then quietly bring the old ones back. */
    const next = { rewardTarget, punishThreshold, charName1, charName2, startDate, birthday1, birthday2 };
    const patch = {};
    for (const k of Object.keys(next)) if (String(next[k] ?? '') !== String(S[k] ?? '')) patch[k] = next[k];
    if (Object.keys(patch).length) {
      try { await Data.saveConfig(patch); }
      catch (e) {
        showToast(_isNetworkError(e) ? '📶 网络断了一下，设置还没保存，再点一次保存' : '😥 设置没保存成功，再试一次');
        return;
      }
      Object.assign(S, patch);
    }
    closeModal('modal-settings');
    await refresh();
    renderTogetherBanner();
    showToast('设置已保存 ✅');
  }

  /* Milestones worth looking forward to. Every 100 days, every anniversary,
     plus 520 (我爱你) and 1314 (一生一世) — the ones that actually mean
     something to a couple rather than just round numbers. */
  function nextMilestone(days) {
    const marks = new Set([520, 1314, 3141]);
    for (let i = 1; i <= 40; i++) marks.add(i * 100);      // 100, 200, 300…
    for (let y = 1; y <= 20; y++) marks.add(Math.round(y * 365.25));   // 周年
    const next = [...marks].sort((a, b) => a - b).find(m => m > days);
    if (!next) return null;
    const left = next - days;
    const label = Math.abs(next - Math.round(next / 365.25) * 365.25) < 2
      ? `${Math.round(next / 365.25)} 周年` : `${next} 天`;
    return { at: next, left, label };
  }

  /* Days together, counted the way a person counts them.
     Two bugs lived in the old one-liner:
       1. It was EXCLUSIVE, so the day you got together showed "0 天".
          The first day is day 1.
       2. `new Date('2024-12-24')` parses as UTC midnight, then got compared
          against a local `Date.now()`. At UTC+8 that put the rollover at
          08:00 local instead of midnight — the number changed over breakfast.
     Compare whole LOCAL calendar days, and count inclusively.               */
  function daysTogether(startStr, ref) {
    if (!startStr) return null;
    const [y, m, d] = String(startStr).slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return null;
    const start = new Date(y, m - 1, d);                       // local midnight
    const t0    = ref || now();
    const today = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate());
    const diff  = Math.round((today - start) / 86400000);
    return diff < 0 ? null : diff + 1;                         // day one is 1
  }

  function renderTogetherBanner() {
    const el = document.getElementById('together-days');
    if (!el) return;
    const tip = document.getElementById('together-next');
    if (!S.startDate) {
      el.textContent = '--';
      if (tip) tip.textContent = '';
      return;
    }
    const days = daysTogether(S.startDate);
    el.textContent = days === null ? '--' : String(days);   // hero shows the bare number
    _u3dDays(el);
    // Fill the empty right-hand side of the row with something to look
    // forward to, instead of 283px of nothing and a chevron.
    // On the day itself the tip becomes the way back into the film — after
    // 「稍后再看」, or for watching it again.
    const occ = annivOccasion();
    if (tip && occ) {
      _anvStyle();
      tip.innerHTML = `<span class="th-anniv" role="button" tabindex="0"
        onclick="event.stopPropagation();App.playAnniversary()">🎬 今天${_escHtml(occ.label)} · 看小电影 ›</span>`;
      return;
    }
    const bt = birthdaysToday(), bme = bt.find(b => b.mine), bthem = bt.find(b => !b.mine);
    if (tip && (bme || bthem)) {
      _anvStyle();
      tip.innerHTML = bme
        ? `<span class="th-anniv" role="button" tabindex="0" onclick="event.stopPropagation();App.openBirthdayFromTab()">🎂 今天是你的生日 · 看惊喜 ›</span>`
        : `<span class="th-anniv">🎂 今天是 ${_escHtml(bthem.name)} 的生日</span>`;
      return;
    }
    if (tip) {
      const m = days === null ? null : nextMilestone(days);
      // two halves that each stay whole, so a narrow card breaks the line between them, never inside one
      tip.innerHTML = m
        ? (m.left === 0 ? `🎉 今天就是 ${m.label}`
                        : `<span class="th-part">${m.label} ·</span> <span class="th-part">还有 ${m.left} 天</span>`)
        : '';
    }
  }

  function showLovePage() {
    const pg = document.getElementById('love-page');
    if (!pg) return;
    const n1 = document.getElementById('love-name1');
    const n2 = document.getElementById('love-name2');
    const dn = document.getElementById('love-days-num');
    const sd = document.getElementById('love-since-date');
    const ly = document.getElementById('lp-years');
    const lm = document.getElementById('lp-months');
    const lw = document.getElementById('lp-weeks');
    if (n1) n1.textContent = S.charName1 || '--';
    if (n2) n2.textContent = S.charName2 || '--';
    const lbl = pg.querySelector('.love-days-label'), card = pg.querySelector('.love-since-card'), stats = pg.querySelector('.lp-stats');
    if (S.startDate) {
      const days = daysTogether(S.startDate);
      if (dn) dn.textContent = days === null ? '--' : days;
      // 1 年 11 个月, not 1 年 · 23 个月: the months are the ones after the whole years (calendar months, local)
      const [sy, sm, sdd] = S.startDate.split('-').map(Number), t = now();
      let mAll = (t.getFullYear() - sy) * 12 + (t.getMonth() + 1 - sm) - (t.getDate() < sdd ? 1 : 0);
      mAll = Math.max(0, mAll);
      if (ly) ly.textContent = days === null ? '--' : Math.floor(mAll / 12);
      if (lm) lm.textContent = days === null ? '--' : mAll % 12;
      if (lw) lw.textContent = days >= 0 ? Math.floor(days / 7) : '--';
      if (sd) sd.textContent = S.startDate;
      if (lbl) lbl.textContent = '天在一起';
      if (stats) stats.hidden = false;
      if (card) { card.classList.remove('lp-set'); card.onclick = null; }
    } else {
      // no date yet: say what's missing and take them to it, instead of -- everywhere
      if (dn) dn.textContent = '💞';
      if (lbl) lbl.textContent = '从哪天开始的？';
      if (stats) stats.hidden = true;
      if (sd) sd.textContent = '点这里设置在一起的日子 →';
      if (card) { card.classList.add('lp-set'); card.onclick = () => { closeLovePage(); showSettings(); setTimeout(() => document.getElementById('cfg-start-date')?.focus(), 350); }; }
    }
    pg.classList.add('open');
    loadMemories(false);   // async fill of the 回忆相册 strip (reused while its links are fresh)
    renderWhisperCard();
    renderBdayMemories();
  }

  function closeLovePage() {
    closePhotoView();
    document.getElementById('love-page')?.classList.remove('open');
  }

  /* ── 情书 page (private letters between the couple only) ── */
  async function showLetters() {
    const pg = document.getElementById('letter-page');
    if (!pg) return;
    // Home already loaded them (_loadStatsSources): show those at once and
    // redraw only if the server's list differs (§7.41).
    const had = _lettersFresh ? JSON.stringify(S.letters) : null;
    if (had) renderLetters();
    pg.classList.add('open');
    await loadLetters(had);
  }

  function closeLetters() {
    document.getElementById('letter-page')?.classList.remove('open');
    // Belt and braces: anything that changed in there (opened, deleted, sent)
    // has to be reflected on the card you land back on.
    renderLetterBanner();
  }

  async function loadLetters(had = null) {
    try {
      S.letters = await Data.getLetters();
      _lettersFresh = true;
    } catch (err) {
      if (had) return;                 // what is on screen is still right enough
      showToast('情书加载失败: ' + err.message);
    }
    if (JSON.stringify(S.letters) !== had) renderLetters();
  }

  function _letterTimeLabel(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const hm = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
    const dateStr = todayStr(d);
    if (dateStr === todayStr()) return `今天 ${hm}`;
    if (dateStr === todayStr(new Date(now().getTime() - 86400000))) return `昨天 ${hm}`;
    return `${d.getMonth()+1}月${d.getDate()}日 ${hm}`;
  }

  function renderLetters() {
    const list = document.getElementById('letter-list');
    if (!list) return;
    const letters = S.letters || [];
    if (!letters.length) {
      list.innerHTML = `<div class="empty-state"><div class="es-icon">💌</div>还没有情书<br>写第一封给对方吧</div>`;
      return;
    }
    list.innerHTML = letters.map(l => {
      const mine    = (l.charId || 'char1') === _me();   // the login, not the whose-points switch
      const sealed  = !mine && !l.opened;
      const sender  = charDisplayName(l.charId || 'char1');
      const text    = l.text || '';
      const preview = sealed
        ? '一封悄悄话，点击拆开 💌'
        : _escHtml(text.length > 40 ? text.slice(0, 40) + '…' : text);
      const delBtn = mine ? `<div class="letter-card-delete" onclick="event.stopPropagation();App.deleteLetter('${l.id}')">🗑</div>` : '';
      return `<div class="letter-card ${mine ? 'mine' : 'theirs'} ${sealed ? 'sealed' : ''}" onclick="App.openLetterReader('${l.id}')">
        <div class="letter-card-icon">${sealed ? '💌' : '📖'}</div>
        <div class="letter-card-info">
          <div class="letter-card-top">
            <span class="letter-card-sender">${sender}</span>
            <span class="letter-card-time">${_letterTimeLabel(l.date)}</span>
          </div>
          <div class="letter-card-preview ${sealed ? 'sealed' : ''}">${preview}</div>
        </div>
        ${delBtn}
      </div>`;
    }).join('');
  }

  function openComposeLetter() {
    document.getElementById('letter-compose-text').value = '';
    openModal('modal-letter-compose');
  }

  async function sendLetter() {
    const ta = document.getElementById('letter-compose-text');
    const text = (ta?.value || '').trim();
    if (!text) return;
    if (_letterSending) return;
    _letterSending = true;
    try {
      await Data.addLetter({ charId: _me(), text, date: new Date().toISOString(), opened: false });
      renderLetterBanner();
      closeModal('modal-letter-compose');
      showToast('💌 信已封好送出');
      await loadLetters();
    } catch (err) {
      showToast('发送失败: ' + err.message);
    } finally { _letterSending = false; }
  }

  async function openLetterReader(id) {
    const letter = (S.letters || []).find(l => l.id === id);
    if (!letter) return;
    S.letterReaderId = id;

    const mine   = (letter.charId || 'char1') === _me();
    const sealed = !mine && !letter.opened;

    document.getElementById('letter-paper-sender').textContent = charDisplayName(letter.charId || 'char1');
    document.getElementById('letter-paper-time').textContent   = _letterTimeLabel(letter.date);
    document.getElementById('letter-paper-text').textContent   = letter.text || '';

    const overlay  = document.getElementById('letter-reader-overlay');
    const envelope = document.getElementById('envelope-big');
    const paper    = document.getElementById('letter-paper');
    if (!overlay || !envelope || !paper) return;

    overlay.classList.add('open');
    envelope.classList.remove('unsealed');
    paper.classList.remove('show');

    if (sealed) {
      envelope.style.display = 'flex';
      paper.style.display = 'none';
      setTimeout(() => {
        envelope.classList.add('unsealed');
        setTimeout(async () => {
          envelope.style.display = 'none';
          paper.style.display = 'flex';
          requestAnimationFrame(() => paper.classList.add('show'));
          letter.opened = true;
          renderLetters();
          renderLetterBanner();   // the home card counts unread — keep it honest
          try { await Data.markLetterOpened(id); } catch (e) { /* best-effort */ }
        }, 650);
      }, 300);
    } else {
      envelope.style.display = 'none';
      paper.style.display = 'flex';
      requestAnimationFrame(() => paper.classList.add('show'));
    }
  }

  function closeLetterReader() {
    document.getElementById('letter-reader-overlay')?.classList.remove('open');
    S.letterReaderId = null;
  }

  async function deleteLetter(id) {
    if (!(await showConfirm('删除这封情书？'))) return;
    try {
      await Data.deleteLetter(id);
      if (S.letterReaderId === id) closeLetterReader();
      await loadLetters();
      renderLetterBanner();
      showToast('🗑️ 已删除');
    } catch (err) {
      showToast('删除失败: ' + err.message);
    }
  }

  /* ── 回忆相册 + Ken Burns 放映 (memory photos & slideshow) ── */
  let _pendingPhotoData = '';   // compressed image awaiting caption/date
  const _show = { idx: 0, timer: null, playing: false, layerFlip: false };
  const SHOW_INTERVAL = 6000;   // ms per photo — keep in sync with the kb-* CSS animations

  // A failed load keeps the photos we had and says so (it used to empty the album). Opening 我们的时光 again within
  // 3.5 h reuses the list: each load signs new links, so the browser downloaded every photo again (§5).
  async function loadMemories(force = true) {
    if (!force && S.photosAt && Date.now() - S.photosAt < 3.5 * 3600e3) { renderMemoryStrip(); return; }
    try {
      S.photos = await Data.getPhotos();
      S.photosAt = Date.now(); S.photosErr = false;
    } catch (err) {
      S.photosErr = true;
    }
    renderMemoryStrip();
  }

  function renderMemoryStrip() {
    const strip = document.getElementById('lp-mem-strip');
    if (!strip) return;
    // a tap opens the photo big (📷 viewer); deleting is in there — a ✕ on every thumbnail was a mis-tap away
    const thumbs = (S.photos || []).map((p, i) =>
      `<button type="button" class="lp-mem-thumb" onclick="App.viewPhoto(${i})" aria-label="看照片 ${_escHtml(p.date || '')}">
        <img src="${p.image}" alt="" loading="lazy" decoding="async"/>
      </button>`
    ).join('');
    // ＋ first: on a full album it was forty photos away. A failed load says so (and keeps what is on screen) —
    // it used to look like an album with nothing in it.
    const err = S.photosErr && !(S.photos || []).length
      ? `<button type="button" class="lp-mem-err" onclick="App._memRetry()">照片没加载出来 · 重试</button>` : '';
    strip.innerHTML = `<label class="lp-mem-add">＋
        <input type="file" accept="image/*" style="display:none" onchange="App.pickMemoryPhoto(this)"/>
      </label>` + err + thumbs;
    const play = document.getElementById('lp-mem-play');
    if (play) play.style.display = (S.photos || []).length ? '' : 'none';
    _mgDoors();
  }

  // 📷 one photo big: ‹ › / swipe / arrow keys, the date and caption, 🗑 for it. Above 我们的时光 (z 90).
  let _pv = null;
  function viewPhoto(i) {
    const list = (S.photos || []).filter(p => p && p.image);
    if (!list.length) return;
    if (!document.getElementById('lpv-style')) {
      const st = document.createElement('style'); st.id = 'lpv-style';
      st.textContent = `.lpv-root{position:fixed;inset:0;z-index:118;background:rgba(12,8,16,.94);display:flex;flex-direction:column;
        align-items:center;justify-content:center;padding:calc(56px + env(safe-area-inset-top)) 12px calc(86px + env(safe-area-inset-bottom));animation:lpvIn .2s ease}
        @keyframes lpvIn{from{opacity:0}}
        .lpv-img{max-width:100%;max-height:100%;object-fit:contain;border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,.5);touch-action:pan-y;user-select:none;-webkit-user-drag:none}
        .lpv-top{position:absolute;top:calc(10px + env(safe-area-inset-top));left:12px;right:12px;display:flex;align-items:center;gap:10px;color:#fff}
        .lpv-n{flex:1;text-align:center;font-weight:800;font-size:14px;opacity:.85}
        .lpv-btn{min-width:44px;height:44px;border:none;border-radius:22px;background:rgba(255,255,255,.16);color:#fff;font-size:18px;font-weight:800;cursor:pointer}
        .lpv-cap{position:absolute;left:16px;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));text-align:center;color:#fff;font-size:15px;line-height:1.45}
        .lpv-cap small{display:block;opacity:.7;font-size:12.5px;margin-top:2px}
        .lpv-prev,.lpv-next{position:absolute;top:50%;translate:0 -50%;width:44px;height:64px;border:none;border-radius:14px;
        background:rgba(255,255,255,.14);color:#fff;font-size:28px;cursor:pointer}
        .lpv-prev{left:8px}.lpv-next{right:8px}
        @media (hover:none){.lpv-prev,.lpv-next{background:rgba(255,255,255,.08)}}
        @media (prefers-reduced-motion:reduce){.lpv-root{animation:none}}`;
      document.head.appendChild(st);
    }
    closePhotoView();
    const root = document.createElement('div');
    root.className = 'lpv-root'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '照片');
    document.body.appendChild(root);
    _pv = { root, i: Math.max(0, Math.min(list.length - 1, i | 0)), x0: null };
    const draw = () => {
      const L = (S.photos || []).filter(p => p && p.image);
      if (!L.length) { closePhotoView(); return; }
      _pv.i = Math.max(0, Math.min(L.length - 1, _pv.i));
      const p = L[_pv.i], many = L.length > 1;
      root.innerHTML = `<div class="lpv-top"><button type="button" class="lpv-btn" data-a="x" aria-label="关闭">✕</button>
          <div class="lpv-n">${many ? (_pv.i + 1) + ' / ' + L.length : ''}</div>
          <button type="button" class="lpv-btn" data-a="del" aria-label="删除这张">🗑</button></div>
        <img class="lpv-img" src="${p.image}" alt="${_escHtml(p.caption || '')}" draggable="false"/>
        ${many ? '<button type="button" class="lpv-prev" data-a="p" aria-label="上一张">‹</button><button type="button" class="lpv-next" data-a="n" aria-label="下一张">›</button>' : ''}
        <div class="lpv-cap">${_escHtml(p.caption || '')}<small>${_escHtml(p.date || '')}</small></div>`;
      const img = root.querySelector('.lpv-img');
      img.onerror = () => { img.replaceWith(Object.assign(document.createElement('div'), { className: 'lpv-cap', style: 'position:static', textContent: '这张照片没加载出来' })); };
    };
    _pv.draw = draw;
    _pv.step = d => { const n = (S.photos || []).filter(p => p && p.image).length; _pv.i = (_pv.i + d + n) % n; draw(); };
    root.addEventListener('click', e => {
      if (_pv.swiped) { _pv.swiped = false; return; }   // the click that ends a swipe is not a tap
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'x' || (!a && e.target === root)) closePhotoView();
      else if (a === 'p') _pv.step(-1);
      else if (a === 'n') _pv.step(1);
      else if (a === 'del') { const p = (S.photos || []).filter(q => q && q.image)[_pv.i]; closePhotoView(); if (p) deleteMemoryPhoto(p.id); }
    });
    root.addEventListener('pointerdown', e => { _pv.x0 = e.clientX; });
    root.addEventListener('pointerup', e => {
      if (_pv && _pv.x0 != null && Math.abs(e.clientX - _pv.x0) > 50 && !e.target.closest('[data-a]')) { _pv.step(e.clientX < _pv.x0 ? 1 : -1); _pv.swiped = true; setTimeout(() => { if (_pv) _pv.swiped = false; }, 400); }
      if (_pv) _pv.x0 = null;
    });
    _pv.key = e => {
      if (e.key === 'Escape') { e.stopPropagation(); closePhotoView(); }
      else if (e.key === 'ArrowLeft') _pv.step(-1);
      else if (e.key === 'ArrowRight') _pv.step(1);
    };
    document.addEventListener('keydown', _pv.key, true);
    draw();
    root.querySelector('[data-a="x"]')?.focus();
  }
  function closePhotoView() {
    if (!_pv) return;
    document.removeEventListener('keydown', _pv.key, true);
    _pv.root.remove(); _pv = null;
  }

  async function pickMemoryPhoto(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = '';
    showToast('正在处理图片…');
    // ~900px / q0.55 keeps the base64 under SN's u_image field limit (200k chars)
    const data = await compressImage(file, 900, 0.55);
    if (!data) { showToast('图片读取失败'); return; }
    if (data.length > 190000) { showToast('⚠️ 图片太大，请换一张试试'); return; }
    _pendingPhotoData = data;
    document.getElementById('memory-caption').value = '';
    document.getElementById('memory-date').value = todayStr();
    document.getElementById('memory-preview').src = data;
    openModal('modal-memory');
  }

  let _photoSaving = false, _letterSending = false;   // a second tap while the first is on its way saved it twice
  async function saveMemoryPhoto() {
    if (!_pendingPhotoData) return;
    if (_photoSaving) { showToast('正在上传…'); return; }
    _photoSaving = true;
    const caption = document.getElementById('memory-caption').value.trim();
    const date    = document.getElementById('memory-date').value || todayStr();
    try {
      await Data.addPhoto({ charId: _me(), image: _pendingPhotoData, caption, date });
      _pendingPhotoData = '';
      closeModal('modal-memory');
      showToast('📷 回忆已收藏！');
      await loadMemories();
    } catch (err) {
      showToast('保存失败: ' + err.message.slice(0, 80));
    } finally { _photoSaving = false; }
  }

  async function deleteMemoryPhoto(id) {
    if (!(await showConfirm('删除这张回忆照片？'))) return;
    try {
      await Data.deletePhoto(id);
      await loadMemories();
      showToast('🗑️ 已删除');
    } catch (err) {
      showToast('删除失败: ' + err.message);
    }
  }

  /* Slideshow engine: two stacked layers crossfade; the incoming layer gets
     an alternating Ken Burns zoom/pan animation. */
  function playMemories() {
    if (!(S.photos || []).length) { showToast('还没有回忆照片，先添加一张吧 📷'); return; }
    _show.idx = 0;
    _show.playing = true;
    document.getElementById('memory-show')?.classList.add('open');
    _showPhoto(0, true);
    _scheduleNext();
    _updatePlayBtn();
  }

  function _scheduleNext() {
    clearTimeout(_show.timer);
    _show.timer = setTimeout(() => { if (_show.playing) _advance(1); }, SHOW_INTERVAL);
  }

  function _advance(dir) {
    const n = S.photos.length;
    _show.idx = (_show.idx + dir + n) % n;
    _showPhoto(_show.idx, false);
    if (_show.playing) _scheduleNext();
  }

  function _showPhoto(i, first) {
    const p = S.photos[i];
    if (!p) return;
    const incoming = document.getElementById(_show.layerFlip ? 'mem-layer-a' : 'mem-layer-b');
    const outgoing = document.getElementById(_show.layerFlip ? 'mem-layer-b' : 'mem-layer-a');
    _show.layerFlip = !_show.layerFlip;
    if (!incoming || !outgoing) return;

    incoming.querySelector('.mem-fg').src = p.image;
    incoming.querySelector('.mem-bg').src = p.image;
    incoming.classList.remove('kb-a', 'kb-b');
    void incoming.offsetWidth;                       // restart the CSS animation
    incoming.classList.add(i % 2 === 0 ? 'kb-a' : 'kb-b');
    incoming.classList.add('show');
    outgoing.classList.remove('show');

    const cap = document.getElementById('mem-caption');
    if (cap) {
      const d = p.date ? p.date.replaceAll('-', ' · ') : '';
      cap.innerHTML = `<div class="mem-cap-date">${d}</div>` +
                      (p.caption ? `<div class="mem-cap-text">${_escHtml(p.caption)}</div>` : '');
      cap.classList.remove('show');
      void cap.offsetWidth;
      cap.classList.add('show');
    }
    const dots = document.getElementById('mem-dots');
    if (dots) dots.innerHTML = S.photos.map((_, k) =>
      `<span class="mem-dot ${k === i ? 'on' : ''}"></span>`).join('');
  }

  function memoryPrev() { _advance(-1); }
  function memoryNext() { _advance(1); }

  function toggleMemoryPlay() {
    _show.playing = !_show.playing;
    if (_show.playing) _scheduleNext(); else clearTimeout(_show.timer);
    _updatePlayBtn();
  }

  function _updatePlayBtn() {
    const b = document.getElementById('mem-play-btn');
    if (b) b.textContent = _show.playing ? '⏸' : '▶';
  }

  function closeMemories() {
    _show.playing = false;
    clearTimeout(_show.timer);
    document.getElementById('memory-show')?.classList.remove('open');
  }

  /* ══════════════ 共同目标 · 成就徽章 · 年度回顾 ══════════════
     All three read from data the app already has — the only backend touch is
     three u_goal_* fields on the existing u_love_config row (shared goal). */

  // Lifetime points the couple has banked together: every settled month's
  // positive totals plus whatever is currently unsettled. Punishment-mode
  // months store negative "bad behaviour" totals — those aren't contributions,
  // so they're floored at 0 rather than eating into the shared pool.
  // Points EARNED, month by month, floored per person per month (§9.0): the goal, the pet, the badges and 年度回顾 all
  // read this one. A 兑换 never lowers it (decided 2026-12-06): a settled month adds back what it spent (history's
  // charNSpent), a live one leaves its 兑换 out.
  function earnedByMonth(hist, live) {
    const per = {};
    const add = (m, who, p) => { const o = (per[m] ||= { char1: 0, char2: 0 }); o[who] += p; };
    for (const r of hist || []) {
      add(r.month, 'char1', (parseInt(r.char1Pts) || 0) + (parseInt(r.char1Spent) || 0));
      add(r.month, 'char2', (parseInt(r.char2Pts) || 0) + (parseInt(r.char2Spent) || 0));
    }
    for (const e of live || []) if (!isPurchaseEntry(e)) add(e.month || String(e.date || '').slice(0, 7), e.charId === 'char2' ? 'char2' : 'char1', parseInt(e.pts) || 0);
    const out = {};
    for (const [m, o] of Object.entries(per)) out[m] = Math.max(0, o.char1) + Math.max(0, o.char2);
    return out;
  }
  function lifetimeEarned() { return Object.values(earnedByMonth(S.historyRecords, S.entries)).reduce((a, b) => a + b, 0); }
  // the pet's points: earned, less the gap stored the first time a phone switched over (net until then)
  function petPoints() { return S.petSpendBase == null ? lifetimeCombinedPoints() : lifetimeEarned() - S.petSpendBase; }
  // NET points, the old figure: only the switch-over above still needs it
  function lifetimeCombinedPoints() {
    const settled = (S.historyRecords || []).reduce((sum, r) =>
      sum + Math.max(0, parseInt(r.char1Pts) || 0) + Math.max(0, parseInt(r.char2Pts) || 0), 0);
    const current = Math.max(0, S.char1Score) + Math.max(0, S.char2Score);
    return settled + current;
  }

  function renderSharedGoal() {
    const card = document.getElementById('goal-card');
    if (!card) return;
    if (!S.goalTarget) {
      card.innerHTML = `<div class="goal-empty" onclick="App.openGoalModal()">
        <span class="goal-empty-icon">🤝</span>
        <div>
          <div class="goal-empty-title">设定共同目标</div>
          <div class="goal-empty-sub">一起攒积分，换一件大的 →</div>
        </div>
      </div>`;
      return;
    }
    const have = Math.max(0, lifetimeEarned() - (S.goalBase || 0));   // from when this goal was set
    const pct  = Math.min(100, Math.round((have / S.goalTarget) * 100));
    const done = have >= S.goalTarget;
    card.innerHTML = `<div class="goal-box ${done ? 'done' : ''}" onclick="App.openGoalModal()">
      <div class="goal-head">
        <span class="goal-icon">${S.goalIcon || '🎯'}</span>
        <div class="goal-title">${_escHtml(S.goalName || '共同目标')}</div>
        <span class="goal-pct">${pct}%</span>
      </div>
      <div class="goal-track"><div class="goal-fill" style="width:${pct}%"></div></div>
      <div class="goal-foot">${done ? '🎉 目标达成！一起去兑现吧' : `两人共攒 ${have} / ${S.goalTarget} 分`}</div>
    </div>`;
  }

  function openGoalModal() {
    document.getElementById('goal-name').value   = S.goalName || '';
    document.getElementById('goal-icon').value   = S.goalIcon || '🎯';
    document.getElementById('goal-target').value = S.goalTarget || '';
    document.getElementById('goal-delete-btn').style.display = S.goalTarget ? '' : 'none';
    openModal('modal-goal');
  }

  async function saveGoal() {
    const name   = document.getElementById('goal-name').value.trim();
    const icon   = document.getElementById('goal-icon').value.trim() || '🎯';
    const target = parseInt(document.getElementById('goal-target').value) || 0;
    if (!name || target <= 0) { showToast('请填写目标名称和分数'); return; }
    // a NEW goal counts from the points you have now (it used to be done the moment it was set); renaming one doesn't
    const fresh = !S.goalTarget;
    if (fresh && !(await _loadStatsSources(true))) { showToast('网络不太好，等一下再试'); return; }
    const base = fresh ? lifetimeEarned() : (S.goalBase || 0);
    S.goalName = name; S.goalIcon = icon; S.goalTarget = target; S.goalBase = base;
    try {
      await Data.saveConfig({ goalName: name, goalIcon: icon, goalTarget: target, goalBase: base });
      closeModal('modal-goal');
      renderSharedGoal();
      showToast('🤝 共同目标已设定！');
    } catch (err) {
      showToast('保存失败: ' + err.message);
    }
  }

  async function clearGoal() {
    if (!(await showConfirm('取消这个共同目标？'))) return;
    S.goalName = ''; S.goalTarget = 0;
    try {
      await Data.saveConfig({ goalName: '', goalIcon: '🎯', goalTarget: 0 });
      closeModal('modal-goal');
      renderSharedGoal();
      showToast('已取消共同目标');
    } catch (err) {
      showToast('保存失败: ' + err.message);
    }
  }

  /* ── 成就徽章 ── */
  // Every badge is derived on the fly, so they stay correct even if data is
  // edited or deleted later — nothing to store, nothing to migrate.
  function computeAchievements() {
    const hist     = S.historyRecords || [];
    const letters  = (S.letters || []).length;
    const photos   = (S.photos  || []).length;
    const entries  = S.entries || [];
    const streak   = Math.max(_streakFor('char1'), _streakFor('char2'));
    const lifetime = lifetimeEarned();
    const purchases = entries.filter(isPurchaseEntry).length;
    const badMarks  = entries.filter(e => (parseInt(e.pts) || 0) < 0 && !isPurchaseEntry(e)).length;
    const wonReward = hist.some(r => r.mode === 'reward' &&
      ((r.result1 && r.result1 !== '无结果') || (r.result2 && r.result2 !== '无结果')));
    const bothCheckedToday = checkinDatesFor('char1').has(todayStr()) &&
                             checkinDatesFor('char2').has(todayStr());

    const A = (id, icon, name, desc, ok, cur, target) =>
      ({ id, icon, name, desc, unlocked: !!ok, cur, target });
    // Months, not history rows: a month settled in two rounds is one month.
    const settledN = new Set(hist.map(r => r.month)).size;

    return [
      A('first_entry', '🌱', '第一笔记录', '记下第一条积分',
        entries.length > 0 || hist.length > 0),
      A('streak3',  '📅', '签到新手',   '连续签到 3 天',   streak >= 3,  streak, 3),
      A('streak7',  '🔥', '签到达人',   '连续签到 7 天',   streak >= 7,  streak, 7),
      A('streak30', '💪', '签到王者',   '连续签到 30 天',  streak >= 30, streak, 30),
      A('both_today', '💞', '心有灵犀', '两个人同一天都签到', bothCheckedToday),
      A('letter1',  '💌', '第一封情书', '写下第一封情书',  letters >= 1),
      A('letter10', '💝', '情书收藏家', '累计 10 封情书',  letters >= 10, letters, 10),
      A('photo1',   '📷', '第一张回忆', '收藏第一张照片',  photos >= 1),
      A('photo20',  '🎞', '回忆满满',   '收藏 20 张回忆',  photos >= 20, photos, 20),
      A('shop1',    '🛒', '首次兑换',   '在商店兑换一次',  purchases >= 1),
      A('reward1',  '🏆', '首次达成奖励', '结算时拿到奖励', wonReward),
      A('clean',    '✨', '零扣分',     '本轮一次扣分都没有', entries.length > 0 && badMarks === 0),
      A('season',   '📆', '坚持一季',   '结算过 3 个月',   settledN >= 3,  settledN, 3),
      A('year',     '🎊', '坚持一年',   '结算过 12 个月',  settledN >= 12, settledN, 12),
      A('pts500',   '💰', '积分 500',   '两人共攒 500 分', lifetime >= 500,  lifetime, 500),
      A('pts2000',  '👑', '积分 2000',  '两人共攒 2000 分', lifetime >= 2000, lifetime, 2000),
    ];
  }

  // Streak for either character (checkinStreak() is hardcoded to the active one)
  function _streakFor(charId) {
    const set = checkinDatesFor(charId);
    const fmt = (dt) => `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
    const d = now();
    if (!set.has(fmt(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (set.has(fmt(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  async function showAchievements() {
    await _loadStatsSources(true);   // exact counts matter here
    const list = computeAchievements();
    S.achievements = list;
    const got = list.filter(a => a.unlocked).length;
    document.getElementById('ach-summary').innerHTML =
      `已解锁 <b>${got}</b> / ${list.length} 枚徽章`;
    document.getElementById('ach-grid').innerHTML = list.map(a => {
      const prog = (!a.unlocked && a.target)
        ? `<div class="ach-prog"><div class="ach-prog-fill" style="width:${Math.min(100, Math.round((a.cur / a.target) * 100))}%"></div></div>
           <div class="ach-prog-txt">${a.cur} / ${a.target}</div>`
        : '';
      return `<div class="ach-card ${a.unlocked ? 'on' : 'off'}">
        <div class="ach-icon">${a.icon}</div>
        <div class="ach-name">${a.name}</div>
        <div class="ach-desc">${a.desc}</div>
        ${prog}
      </div>`;
    }).join('');
    openModal('modal-achievements');
  }

  // History/letters/photos aren't kept fresh by refresh() — pull them once
  // before anything that reports across all of them.
  async function _loadStatsSources(force = false) {
    try {
      const heavy = force || !_heavyStatsLoaded;
      // A failed load is NOT an empty list (Part 2, 2026-12-06): one 504 used to show 「还没有历史记录」 for the whole
      // session, drop the goal to 0, and hatch a re-adopted egg at Lv.5. A failure keeps what we had, marks nothing
      // loaded, and is tried again on the next refresh.
      const FAIL = _LOAD_FAIL, f = (p) => p.catch(() => FAIL);
      const [history, letters, photos, home, ps] = await Promise.all([
        f(Data.getHistory()),
        heavy ? f(Data.getLetters()) : null,
        heavy ? f(Data.getPhotos()) : null,
        // the garden's flower count is pet EXP too, so it loads with the other EXP sources
        heavy ? f(Data.getGameSave('home')) : null,
        // 🪙 the partner's coins from the games (their progress save; yours is on this phone, kept by Prog). With the
        // others, not after them: v-110 asked for it once they had all answered — a round trip more on every stats load
        // (§7.41), and late enough at start-up to go out after 继续 (instant-test §8)
        heavy && S.usingSN ? f(Data.getGameSave('play', _me() === 'char2' ? 'char1' : 'char2')) : null,
      ]);
      let ok = true;
      if (ps === FAIL) ok = false;
      else if (ps && ps.data) { S.gcPartner = gcTotal(ps.data.gc); S.gcPartnerToday = gcToday(ps.data.gc); S.anvPartner = ps.data.anv && typeof ps.data.anv === 'object' ? ps.data.anv : null; }
      if (history === FAIL) ok = false;
      else { S.historyRecords = history || []; _historyFetched = true; }
      if (heavy) {
        if (home === FAIL) ok = false; else if (home) { S.homeSave = home.data || null; S.homeRev = home.rev || 0; }
        if (letters === FAIL) ok = false; else S.letters = letters || [];
        if (photos === FAIL) ok = false; else { S.photos = photos || []; S.photosAt = Date.now(); }
        if (ok) { _heavyStatsLoaded = true; _lettersFresh = true; }
      }
      _statsOk = ok && _heavyStatsLoaded;
      if (_statsOk) _petSpendBaseOnce();
      renderLetterBanner();
      return _statsOk;
    } catch (e) { _statsOk = false; return false; }
  }
  // the pet counts points EARNED from 2026-12-06 (a 兑换 never pauses it): the first phone with everything loaded
  // stores how far earned and net points are apart right now, so the switch moves nobody's pet by a single point
  function _petSpendBaseOnce() {
    if (S.petSpendBase != null) return;
    const d = Math.max(0, lifetimeEarned() - lifetimeCombinedPoints());
    S.petSpendBase = d;
    Data.saveConfig({ petSpendBase: d }).catch(() => { S.petSpendBase = null; });
  }

  // Right-hand side of the 情书 row: how many letters, and whether one of them
  // is still sealed for you. Letters are already cached in S, so this is free.
  function renderLetterBanner() {
    const el = document.getElementById('letter-count');
    renderToday();
    renderTogetherTiles();
    if (!el) return;
    const all = S.letters || [];
    const tile = document.getElementById('letter-banner');
    const mine = _me() === 'char2' ? 'char1' : 'char2';   // written BY them
    const unread = all.filter(l => l.charId === mine && !l.opened).length;
    el.innerHTML = !all.length ? '写一封信给对方'
      : unread ? `<b>${unread} 封还没拆</b> · 共 ${all.length} 封`
      : `共 ${all.length} 封 · 都读过啦`;
    if (tile) {
      tile.querySelector('.tg-badge')?.remove();
      if (unread) tile.insertAdjacentHTML('beforeend', `<span class="tg-badge" aria-label="${unread} 封还没拆">${unread}</span>`);
    }
  }

  /* ── 年度回顾 ── */
  // `yearEntries` should be the FULL year (settled entries included) from
  // Data.getEntriesOfYear. Counting from S.entries alone was the bug behind
  // "5 次签到" for a whole year: settling archives entries out of /entries,
  // so every month before the current one silently disappeared from the tally.
  function computeYearReview(year, yearEntries) {
    const yr = String(year);
    const hist    = (S.historyRecords || []).filter(r => (r.month || '').startsWith(yr));
    // a letter's date is an instant (ISO, UTC): its LOCAL year, or a letter written on 1 Jan before 08:00 counted last year
    const letters = (S.letters || []).filter(l => l.date && new Date(l.date).getFullYear() === +yr);
    const photos  = (S.photos  || []).filter(p => (p.date || '').startsWith(yr));

    const entries = (yearEntries && yearEntries.length)
      ? yearEntries
      : (S.entries || []).filter(e => (e.date || '').startsWith(yr));

    const monthOf = (e) => e.month || (e.date || '').slice(0, 7);
    const monthsWithEntries = new Set(entries.map(monthOf));

    // Points use the SAME net basis as the shared goal and the home-page score.
    // They used to count only positive entries here, which made 年度回顾 report
    // a bigger number than 共同目标 for what looks like the same thing (977 vs
    // 792) — confusing, and there is no good reason for two definitions.
    // A settled month is authoritative from its archived total; an unsettled
    // month is summed from its entries, penalties and shop spending included.
    const settledMonths = new Set(hist.map(r => r.month));
    let settledPts = 0, livePts = 0;
    // Is this entry still live, or already inside a history row? The backend
    // says so per entry. "Its month has a history row" was the old guess, and
    // once a month can be settled in more than one round it is wrong: entries
    // added after a month's first 结算 vanished from the year's total.
    const isLive = (e) => e.settled !== undefined ? !e.settled : !settledMonths.has(monthOf(e));
    // Floor PER PERSON, exactly like lifetimeCombinedPoints and the archived
    // history rows above. Summing the month into one lump and flooring that
    // once looks equivalent but is not: with char1 +200 and char2 -40, a lump
    // gives 160 while the goal card gives 200, and the two figures drift apart
    // again the moment one partner goes negative — which is the whole bug this
    // was supposed to have fixed.
    // The same per-person, per-month figure as the goal and the pet (earnedByMonth): a month settled in two rounds
    // is one month, and a 兑换 doesn't count against it.
    const monthTotals = earnedByMonth(hist, entries.filter(isLive));
    settledPts = Object.values(earnedByMonth(hist, [])).reduce((a, b) => a + b, 0);
    livePts = Math.max(0, Object.values(monthTotals).reduce((a, b) => a + b, 0) - settledPts);

    let bestMonth = '', bestPts = 0, totalPts = 0;
    Object.entries(monthTotals).forEach(([m, p]) => {
      totalPts += p;
      if (p > bestPts) { bestMonth = m; bestPts = p; }
    });

    const catCount = {};
    entries.forEach(e => {
      if (isPurchaseEntry(e)) return;
      const n = e.catName && e.catName !== 'undefined' ? e.catName : '自定义';
      catCount[n] = (catCount[n] || 0) + 1;
    });
    let topCat = '', topCatN = 0;
    Object.entries(catCount).forEach(([n, c]) => { if (c > topCatN) { topCat = n; topCatN = c; } });

    return {
      year: yr,
      totalPts, settledPts, livePts,
      bestMonth, bestPts,
      topCat, topCatN,
      checkins: entries.filter(e => e.catName === CHECKIN_CAT).length,
      letters: letters.length,
      photos: photos.length,
      settledMonths: settledMonths.size,   // months, not rounds
      yearPhotos: photos,
    };
  }

  let _yearEntriesCache = { year: null, list: [] };

  async function showYearReview() {
    // exact counts matter here: a failed load shows nothing rather than a year of zeros
    const y = now().getFullYear();
    const list = (await _loadStatsSources(true)) ? await Data.getEntriesOfYear(y).catch(() => null) : null;
    if (!list) { showToast('网络不太好，等一下再试'); return; }
    // Includes settled entries, which /entries hides — see computeYearReview
    _yearEntriesCache = { year: y, list };
    const r = computeYearReview(y, _yearEntriesCache.list);
    const dTog = S.startDate ? daysTogether(S.startDate) : null;   // the same count as 首页 (§7.256)

    const stat = (icon, num, label) =>
      `<div class="yr-stat"><div class="yr-stat-ico">${icon}</div>
        <div class="yr-stat-num">${num}</div><div class="yr-stat-lab">${label}</div></div>`;

    document.getElementById('yr-title').textContent = `${r.year} 年度回顾`;
    document.getElementById('yr-body').innerHTML = `
      <div class="yr-hero">
        <div class="yr-hero-num">${r.totalPts}</div>
        <div class="yr-hero-lab">今年一起累积的爱心积分</div>
        <div class="yr-hero-note">已结算 ${r.settledPts} + 本轮 ${r.livePts}（已扣除扣分，商店兑换不算）</div>
      </div>
      <div class="yr-grid">
        ${stat('📅', r.checkins, '次签到')}
        ${stat('💌', r.letters, '封情书')}
        ${stat('📷', r.photos, '张回忆')}
        ${stat('🎯', r.settledMonths, '个月结算')}
      </div>
      ${r.bestMonth ? `<div class="yr-line"><span>🏅 最高分月份</span><b>${monthLabel(r.bestMonth)} · ${r.bestPts} 分</b></div>` : ''}
      ${r.topCat ? `<div class="yr-line"><span>💖 最常做的事</span><b>${_escHtml(r.topCat)} · ${r.topCatN} 次</b></div>` : ''}
      ${dTog != null ? `<div class="yr-line"><span>💑 在一起</span><b>${dTog} 天</b></div>` : ''}
      ${r.yearPhotos.length
        ? `<button class="yr-play" onclick="App.playYearMemories()">▶️ 播放 ${r.year} 年的回忆（${r.yearPhotos.length} 张）</button>`
        : `<div class="yr-empty">今年还没有回忆照片，去「在一起的时光」添加吧 📷</div>`}
    `;
    document.getElementById('year-review-page')?.classList.add('open');
  }

  function closeYearReview() {
    document.getElementById('year-review-page')?.classList.remove('open');
  }

  // Reuse the Ken Burns player, but scoped to this year's photos only
  function playYearMemories() {
    const y = now().getFullYear();
    const r = computeYearReview(y, _yearEntriesCache.year === y ? _yearEntriesCache.list : null);
    if (!r.yearPhotos.length) { showToast('今年还没有回忆照片'); return; }
    const all = S.photos;
    S.photos = r.yearPhotos;
    playMemories();
    // Restore the full album once the player closes so the album strip and
    // badge counts don't silently shrink to just this year.
    const restore = () => {
      if (document.getElementById('memory-show')?.classList.contains('open')) {
        return setTimeout(restore, 500);
      }
      S.photos = all;
    };
    setTimeout(restore, 500);
  }

  /* ══════════════ 周年小电影 ══════════════
     On each anniversary of start_date (and every 1000th day together) the
     first open on each phone shows a sealed envelope; opening it plays a
     one-minute film built from the couple's own photos, counts and letters.

     - The date is the DEVICE's (§2). Nothing is computed or stored server-side.
     - "Seen" is per device and deliberately not synced, like decor_seen
       (§7.16): each partner gets their own first viewing, and whoever opens
       the app first can't use it up for the other.
     - Raised only once a session exists, from BOTH login paths (§7.215), and
       again on coming back to the app or at midnight for a phone left open.
     - All DOM is built on open and removed on close (§7.4 DOM plateau), and
       the styles are injected from here so a cached index.html can't leave
       the film unstyled (§7.27). Class names are anv-* scoped (§1.1). */

  const _ANV_CARD = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
  const _ANV_ORD  = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一'];
  const _anvLeap  = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const _anvLabel = (n) => _ANV_CARD[n] ? `${_ANV_CARD[n]}周年` : `${n} 周年`;

  // What today is, if anything. Takes the date so it is testable without
  // touching the clock, the same way currentTheme()/periodOf() are.
  // 💞 the two-year pieces in the games (卡丁车 两周年夜城, 烟花炸弹's heart island, 一起回家 两年的路) open on the couple's own
  // second anniversary — from start_date, the 2/29 rule as below — and stay (the user's picks, 2026-11-29 and 12-01).
  // No start date known: they stay closed rather than guess.
  function _annivTwoOpen(d = now()) {
    if (!S.startDate) return false;
    const [y, m, dd] = String(S.startDate).slice(0, 10).split('-').map(Number);
    if (!y || !m || !dd) return false;
    const yr = y + 2, day = (m === 2 && dd === 29 && !_anvLeap(yr)) ? 28 : dd;
    return todayStr(d) >= `${yr}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  // 💞 the gold 「2」: a game's two-year piece cleared in its first week (the second anniversary and the 7 days after) is kept
  // on that game's card for ever — yours (Prog, every device) or your partner's (their progress save, S.anvPartner)
  function _anvWeek(d = now()) {
    if (!_annivTwoOpen(d)) return false;
    const end = new Date(d); end.setDate(end.getDate() - 8);
    return !_annivTwoOpen(end);   // eight days ago it wasn't open yet: we are in its first eight days (12-24 → 12-31)
  }
  function _anvKeep(game) {
    if (!['kart', 'bomb', 'coop'].includes(game) || !_anvWeek()) return false;
    const k = `anv_keep_${_me() === 'char2' ? 'yy' : 'cs'}`; let m = {};
    try { m = JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) {}
    if (m[game]) return false;
    m[game] = todayStr(); try { localStorage.setItem(k, JSON.stringify(m)); } catch (e) {}
    try { Prog.sync(); } catch (e) {}
    showToast('💞 拿到两周年的金色「2」，会一直留在游戏卡上');
    return true;
  }
  function _anvHas(game) {
    let m = {}; try { m = JSON.parse(localStorage.getItem(`anv_keep_${_me() === 'char2' ? 'yy' : 'cs'}`) || '{}') || {}; } catch (e) {}
    return !!(m[game] || (S.anvPartner && S.anvPartner[game]));
  }
  function annivOccasion(d = now()) {
    if (!S.startDate) return null;
    const [y, m, dd] = String(S.startDate).slice(0, 10).split('-').map(Number);
    if (!y || !m || !dd) return null;
    const days = daysTogether(S.startDate, d);
    if (!days) return null;
    const yrs = d.getFullYear() - y;
    // A 2/29 couple celebrates on 2/28 in the three years that have no 2/29.
    const annDay = (m === 2 && dd === 29 && !_anvLeap(d.getFullYear())) ? 28 : dd;
    const key = todayStr(d);
    if (yrs >= 1 && d.getMonth() + 1 === m && d.getDate() === annDay) {
      return { kind: 'year', n: yrs, days, key,
               label: _anvLabel(yrs),
               next:  _ANV_ORD[yrs + 1] ? `第${_ANV_ORD[yrs + 1]}年` : `第 ${yrs + 1} 年` };
    }
    if (days % 1000 === 0) {
      return { kind: 'days', n: days, days, key, label: `第 ${days} 天`, next: '下一个一千天' };
    }
    return null;
  }

  // The most recent occasion, for replaying on an ordinary day.
  function _annivLatest() {
    if (!S.startDate) return null;
    const [y] = String(S.startDate).slice(0, 10).split('-').map(Number);
    const t = now();
    for (let back = 0; back < 400; back++) {
      const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - back);
      const o = annivOccasion(d);
      if (o) return o;
      if (d.getFullYear() < y) break;
    }
    return null;
  }

  const _anvSeenKey = (occ) => 'anniv_seen_' + occ.key;
  function _anvSeen(occ) { try { return !!localStorage.getItem(_anvSeenKey(occ)); } catch (e) { return false; } }
  function _anvMarkSeen(occ) { try { localStorage.setItem(_anvSeenKey(occ), '1'); } catch (e) {} }

  let _anvSnoozed = '';     // 「稍后再看」 — don't re-raise it for the rest of this session

  function maybeShowAnniversary() {
    setTimeout(maybeShowBirthday, 0);   // it waits for the anniversary film if that opens now
    try {
      if (document.getElementById('anv-root')) return;
      // Never over the splash or the login / pairing / maintenance card:
      // only once a couple is actually in the app. A resumed session boots
      // behind the splash, so its call lands here and the real showing comes
      // from connect() after 「继续」.
      if (document.getElementById('start-page')) return;
      if (!document.getElementById('setup-overlay')?.classList.contains('hidden')) return;
      if (S.needsSetup) return;
      const occ = annivOccasion();
      if (!occ || _anvSnoozed === occ.key || _anvSeen(occ)) return;
      openAnniversary(occ, true);
    } catch (e) { /* a decoration must never break the app */ }
  }

  function _anvStyle() {
    if (document.getElementById('anv-style')) return;
    const st = document.createElement('style');
    st.id = 'anv-style';
    st.textContent = `
.th-anniv{display:inline-block;margin-top:2px;padding:3px 11px;border-radius:99px;background:linear-gradient(135deg,#F6D98E,#E9B04B);color:#5A3A08;font-weight:700;cursor:pointer}
.anv-root{position:fixed;inset:0;z-index:300;background:radial-gradient(120% 80% at 50% 0%,#2A1D3A 0%,#120D1A 60%,#0B0810 100%);color:#F6EEF4;font-family:'Songti SC','Noto Serif SC','STSong',serif;overflow:hidden;animation:anv-in .6s ease;-webkit-user-select:none;user-select:none}
@keyframes anv-in{from{opacity:0}}
.anv-root.anv-out{opacity:0;transition:opacity .5s ease}
.anv-snow{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.anv-scene{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:calc(48px + env(safe-area-inset-top,0px)) 28px calc(48px + env(safe-area-inset-bottom,0px));gap:14px;opacity:0;transition:opacity .45s ease;pointer-events:none}
.anv-scene.anv-on{opacity:1;pointer-events:auto;transition:opacity .9s ease .4s}
.anv-paused *{animation-play-state:paused!important}
.anv-fu{opacity:0;transform:translateY(10px);animation:anv-fu 1.2s ease forwards}
@keyframes anv-fu{to{opacity:1;transform:none}}
.anv-d1{animation-delay:.5s}.anv-d2{animation-delay:1.6s}.anv-d3{animation-delay:2.8s}.anv-d4{animation-delay:3.8s}
.anv-env{width:190px;height:128px;position:relative;margin-bottom:10px;border:0;padding:0;background:none;cursor:pointer;animation:anv-pl 2.2s ease-in-out infinite}
@keyframes anv-pl{50%{transform:scale(1.06)}}
.anv-env-body{position:absolute;inset:0;background:linear-gradient(160deg,#F7D9E2,#EDB8C8);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.anv-env-flap{position:absolute;left:0;right:0;top:0;height:74px;background:linear-gradient(180deg,#F3C6D4,#E7A9BD);clip-path:polygon(0 0,100% 0,50% 100%);border-radius:8px 8px 0 0}
.anv-env-seal{position:absolute;left:50%;top:56px;width:40px;height:40px;margin-left:-20px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#E0536F,#A8263F);display:grid;place-items:center;color:#FFE3EA;font-size:18px;box-shadow:0 3px 8px rgba(0,0,0,.35)}
.anv-hand{font-family:'Ma Shan Zheng','Kaiti SC','STKaiti','KaiTi',cursive}
.anv-env-to{font-size:28px;color:#FBE3EA}
.anv-cap{font:500 13px/1.6 -apple-system,'PingFang SC',sans-serif;letter-spacing:.3em;color:rgba(255,255,255,.62)}
.anv-hint{font:500 12px -apple-system,'PingFang SC',sans-serif;letter-spacing:.1em;color:rgba(255,255,255,.62)}
.anv-later{margin-top:18px;font:500 13px -apple-system,'PingFang SC',sans-serif;color:rgba(255,255,255,.55);background:none;border:0;padding:10px 16px;cursor:pointer}
.anv-date{font-size:40px;font-weight:900;letter-spacing:.06em;font-variant-numeric:tabular-nums;overflow:hidden;white-space:nowrap;border-right:2px solid rgba(255,255,255,.7);width:0;animation:anv-typ 1.6s steps(10) .3s forwards,anv-car .8s step-end infinite}
@keyframes anv-typ{to{width:10ch}} @keyframes anv-car{50%{border-color:transparent}}
.anv-line{font-size:20px;font-weight:500;line-height:1.5}
.anv-count{font-size:88px;font-weight:900;line-height:1;background:linear-gradient(180deg,#FFF3F7,#F29BB5);-webkit-background-clip:text;background-clip:text;color:transparent;font-variant-numeric:tabular-nums}
.anv-pol{position:absolute;left:50%;top:46%;width:min(66vw,280px);background:#FDFBF7;padding:10px 10px 50px;border-radius:3px;box-shadow:0 18px 40px rgba(0,0,0,.5);transform:translate(-50%,-50%) rotate(var(--r,0deg));opacity:0;transition:opacity .8s ease}
.anv-pol.anv-on{opacity:1}
.anv-ph{aspect-ratio:4/5;overflow:hidden;position:relative;background:linear-gradient(160deg,#F7D9E2,#C9B1FF)}
.anv-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.anv-pol.anv-on img{animation:anv-kb 3.6s ease-out forwards}
@keyframes anv-kb{from{transform:scale(1.02)}to{transform:scale(1.14) translate(var(--kx,2%),var(--ky,-2%))}}
.anv-pcap{position:absolute;left:8px;right:8px;bottom:6px;text-align:center;color:#4B3A44;line-height:1.15}
.anv-pcap b{display:block;font-size:22px;font-weight:400}
.anv-pcap small{display:block;font:12px -apple-system,'PingFang SC',sans-serif;color:#8A7A84;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.anv-dots{position:absolute;bottom:calc(64px + env(safe-area-inset-bottom,0px));left:0;right:0;display:flex;justify-content:center;gap:5px}
.anv-dots i{width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,.25)}
.anv-dots i.anv-on{background:#F29BB5}
.anv-yr{position:absolute;top:calc(56px + env(safe-area-inset-top,0px));left:0;right:0}
.anv-stat{display:flex;align-items:baseline;gap:8px;justify-content:center;font-size:17px}
.anv-stat b{font-size:34px;font-weight:900;color:#F7C0D0;font-variant-numeric:tabular-nums}
.anv-quote{font-size:28px;line-height:1.5;color:#FFEAF0;max-width:11em}
.anv-whisper{display:flex;flex-direction:column;gap:4px;line-height:1.55;color:#FFEAF0;max-width:15em}
.anv-whisper span{text-wrap:balance}
.anw-card{margin:0 0 12px;width:100%;max-width:310px;box-sizing:border-box;padding:14px 20px;border-radius:22px;position:relative;z-index:1;background:linear-gradient(135deg,rgba(255,214,228,.26),rgba(255,156,178,.18));border:1px solid rgba(255,190,210,.55);color:#fff;font-family:-apple-system,'PingFang SC',sans-serif}
.anw-card.anw-glow{animation:anw-glow 2.6s ease-in-out infinite}
@keyframes anw-glow{50%{box-shadow:0 0 18px 2px rgba(255,156,178,.35)}}
.anw-top{display:flex;gap:10px;align-items:flex-start}
.anw-ic{font-size:22px;line-height:1;min-width:24px}
.anw-top b{display:block;font-size:14px}
.anw-top small{display:block;font-size:11.5px;line-height:1.5;color:rgba(255,255,255,.82)}
.anw-foot{display:flex;justify-content:space-between;align-items:center;margin-top:9px;gap:8px}
.anw-chip{font-size:11px;padding:2px 9px;border-radius:99px;background:rgba(255,255,255,.16);white-space:nowrap}
.anw-btn{font:700 12.5px -apple-system,'PingFang SC',sans-serif;border:0;border-radius:99px;padding:7px 15px;background:linear-gradient(135deg,#FF9CB2,#EC5C8D);color:#fff;cursor:pointer}
.anw-veil{position:fixed;inset:0;z-index:120;background:rgba(10,0,20,.55);display:flex;align-items:flex-end;justify-content:center;animation:anv-in .25s ease}
.anw-sheet{width:100%;max-width:480px;box-sizing:border-box;background:#FFF8FB;color:#3A2A33;border-radius:22px 22px 0 0;padding:10px 18px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:9px;font-family:-apple-system,'PingFang SC',sans-serif;animation:anw-up .3s cubic-bezier(.22,1,.36,1)}
@keyframes anw-up{from{transform:translateY(40px);opacity:0}}
.anw-bar{width:36px;height:4px;border-radius:4px;background:#E8D5DD;align-self:center}
.anw-title{font:700 16px 'Songti SC','Noto Serif SC',serif;text-align:center}
.anw-sub{font-size:12px;color:#7A5E6C;text-align:center;line-height:1.5}
.anw-ta{width:100%;box-sizing:border-box;min-height:150px;resize:none;border:1.5px solid #F2C6D4;border-radius:14px;padding:10px 12px;font:19px/1.55 'Ma Shan Zheng','Kaiti SC','STKaiti',cursive;color:#4B2E3C;background:#fff}
.anw-ta:focus{outline:2px solid #EC5C8D;outline-offset:1px}
.anw-count{font-size:11px;color:#7A5E6C;text-align:right;font-variant-numeric:tabular-nums}
.anw-seal{border:0;border-radius:99px;padding:12px;font:700 14px -apple-system,'PingFang SC',sans-serif;background:linear-gradient(135deg,#FF9CB2,#EC5C8D);color:#fff;cursor:pointer}
.anw-seal:disabled{opacity:.6}
.anw-cancel{border:0;background:none;font:500 13px -apple-system,'PingFang SC',sans-serif;color:#7A5E6C;cursor:pointer;padding:6px}
html[data-theme="dark"] .anw-sheet{background:#241B28;color:#F3E6EC}
html[data-theme="dark"] .anw-sub,html[data-theme="dark"] .anw-count,html[data-theme="dark"] .anw-cancel{color:#C9B3BF}
html[data-theme="dark"] .anw-ta{background:#1A1420;color:#FFE3EC;border-color:#5A3A4A}
@media (prefers-reduced-motion:reduce){.anw-card.anw-glow{animation:none}}
.anv-pet{width:150px}
.anv-pet svg{width:100%;height:auto;display:block}
.anv-hop{animation:anv-hop 1.1s ease-in-out infinite}
@keyframes anv-hop{50%{transform:translateY(-10px)}}
.anv-sign{position:relative;z-index:1;font-size:30px;color:#3A2A30;background:#FFF4E6;padding:4px 18px;border-radius:10px;box-shadow:0 6px 16px rgba(0,0,0,.35);transform:rotate(-3deg)}
.anv-float{position:absolute;bottom:18%;font-size:18px;animation:anv-up 3.2s ease-in infinite;opacity:0;pointer-events:none}
@keyframes anv-up{0%{opacity:0;transform:translateY(0)}15%{opacity:1}100%{opacity:0;transform:translateY(-240px)}}
.anv-names{font-size:34px;font-weight:900;letter-spacing:.08em}
.anv-names span{color:#F29BB5;margin:0 10px}
.anv-btns{display:flex;flex-direction:column;gap:10px;width:100%;max-width:230px;margin-top:10px}
.anv-btns button{font:600 14px -apple-system,'PingFang SC',sans-serif;padding:12px;border-radius:99px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);color:#F6EEF4;cursor:pointer}
.anv-btns button.anv-primary{background:#E0667F;border-color:#E0667F}
.anv-skip{position:absolute;top:calc(12px + env(safe-area-inset-top,0px));right:12px;z-index:3;font:600 12px -apple-system,'PingFang SC',sans-serif;color:rgba(255,255,255,.62);background:none;border:0;cursor:pointer;padding:10px}
.anv-pausemark{position:absolute;top:calc(20px + env(safe-area-inset-top,0px));left:18px;z-index:3;font:600 12px -apple-system,sans-serif;color:rgba(255,255,255,.62);pointer-events:none}
.anv-prog{position:absolute;left:22px;right:22px;bottom:calc(22px + env(safe-area-inset-bottom,0px));height:3px;background:rgba(255,255,255,.15);border-radius:3px;overflow:hidden;pointer-events:none}
.anv-prog i{display:block;height:100%;width:0;background:#F29BB5}
.anv-root button:focus-visible{outline:2px solid #F29BB5;outline-offset:3px}
.anv-env-glow{position:absolute;inset:-40px -50px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,170,200,.32),transparent);animation:anv-glow 3s ease-in-out infinite;pointer-events:none}
@keyframes anv-glow{50%{opacity:.55;transform:scale(1.08)}}
.anv-env-body{z-index:0}
.anv-env-letter{position:absolute;left:12px;right:12px;top:10px;height:104px;z-index:1;background:linear-gradient(#FFFDF8,#FFF3E4);border-radius:4px;box-shadow:0 2px 6px rgba(0,0,0,.18);display:grid;place-items:center;transition:transform 1.1s cubic-bezier(.2,.8,.2,1) .35s}
.anv-env-letter i{width:30px;opacity:.9}
.anv-env-front{position:absolute;inset:0;z-index:2;border-radius:8px;background:linear-gradient(160deg,#F7D2DD,#EAB1C4);clip-path:polygon(0 34%,50% 70%,100% 34%,100% 100%,0 100%)}
.anv-env-flap{z-index:3;transform-origin:50% 0;transition:transform .6s ease,z-index 0s linear .3s}
.anv-env-seal{z-index:4;transition:transform .45s ease,opacity .45s ease}
.anv-env-seal svg{width:18px}
.anv-opening .anv-env{animation:none}
.anv-opening .anv-env-flap{transform:perspective(400px) rotateX(180deg);z-index:0}
.anv-opening .anv-env-seal{transform:scale(1.6);opacity:0}
.anv-opening .anv-env-letter{transform:translateY(-78px)}
.anv-opening .anv-env-glow{animation:anv-glow 1s ease-in-out infinite}
.anv-cons{width:min(68vw,270px);height:auto;overflow:visible;margin-bottom:6px}
.anv-cons-line{fill:none;stroke:rgba(255,206,222,.85);stroke-width:1.5;stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;animation:anv-draw 2.6s ease-in-out 1s forwards;filter:drop-shadow(0 0 3px rgba(255,160,195,.9))}
@keyframes anv-draw{to{stroke-dashoffset:0}}
.anv-cons-dot{fill:#fff;animation:anv-tw 2.6s ease-in-out infinite}
@keyframes anv-tw{0%,100%{opacity:.2}50%{opacity:1}}
.anv-cons-a{animation:anv-meetA 1.8s cubic-bezier(.2,.8,.2,1) .2s both}
.anv-cons-b{animation:anv-meetB 1.8s cubic-bezier(.2,.8,.2,1) .2s both}
@keyframes anv-meetA{from{transform:translate(-46px,14px);opacity:0}}
@keyframes anv-meetB{from{transform:translate(46px,14px);opacity:0}}
.anv-cons-n{font:600 12px -apple-system,'PingFang SC',sans-serif;fill:rgba(255,236,244,.85);text-anchor:middle;opacity:0;animation:anv-show .9s ease 3s forwards}
@keyframes anv-show{to{opacity:1}}
.anv-beat{position:relative;display:grid;place-items:center}
.anv-beat::before{content:'';position:absolute;inset:-34px -50px;border-radius:50%;background:radial-gradient(closest-side,rgba(242,155,181,.38),transparent);animation:anv-hb 1.5s ease-in-out infinite;pointer-events:none}
@keyframes anv-hb{0%,100%{transform:scale(.88);opacity:.55}14%{transform:scale(1.08);opacity:1}28%{transform:scale(.94)}42%{transform:scale(1.04);opacity:.9}}
.anv-soft{font-size:16px;opacity:.78}
.anv-pol{transform:translate(-50%,-50%);background:none;padding:0;box-shadow:none;border-radius:0}
.anv-pol::before{content:'';position:absolute;left:-70vw;right:-70vw;top:-23px;height:1.5px;background:rgba(255,232,206,.55)}
.anv-pol::after{content:'';position:absolute;left:-70vw;right:-70vw;top:-31px;height:16px;background:radial-gradient(circle at 50% 68%,#FFE6A6 0 2.6px,rgba(255,226,150,.38) 3.6px 6px,transparent 7px) 0 0/38px 16px repeat-x;animation:anv-bulb 2.4s ease-in-out infinite}
@keyframes anv-bulb{50%{opacity:.5}}
.anv-pol-in{position:relative;background:#FDFBF7;padding:10px 10px 50px;border-radius:3px;box-shadow:0 18px 40px rgba(0,0,0,.5);transform-origin:50% -20px;transform:rotate(var(--r,0deg))}
.anv-pol.anv-on .anv-pol-in{animation:anv-swing 2.3s cubic-bezier(.25,1.3,.5,1) both}
@keyframes anv-swing{0%{transform:rotate(calc(var(--r,0deg) - 11deg)) translateY(-30px);opacity:0}22%{opacity:1}58%{transform:rotate(calc(var(--r,0deg) + 3deg))}100%{transform:rotate(var(--r,0deg))}}
.anv-pin{position:absolute;left:50%;top:-24px;width:12px;height:32px;margin-left:-6px;z-index:2;border-radius:3px;background:linear-gradient(90deg,#C99158,#F0C996 45%,#C18A55);box-shadow:0 2px 4px rgba(0,0,0,.35)}
.anv-paper{position:relative;width:min(84vw,330px);box-sizing:border-box;background:linear-gradient(#FFFAF2,#FFF2E2);color:#5B3A47;border-radius:6px;padding:24px 22px 26px 34px;box-shadow:0 22px 50px rgba(0,0,0,.55);text-align:left;transform:rotate(-1.4deg)}
.anv-paper::before{content:'';position:absolute;inset:0;border-radius:6px;background:repeating-linear-gradient(transparent 0 33px,rgba(214,168,182,.33) 33px 34px);pointer-events:none}
.anv-paper::after{content:'';position:absolute;top:0;bottom:0;left:24px;width:1.5px;background:rgba(236,111,146,.35);pointer-events:none}
.anv-paper.anv-rs{animation:anv-paperin 1.1s cubic-bezier(.2,.9,.3,1) both}
@keyframes anv-paperin{from{opacity:0;transform:translateY(34px) rotate(-6deg)}}
.anv-ptitle{position:relative;font-size:24px;color:#B4466A;margin-bottom:6px}
.anv-list ul{position:relative;list-style:none;margin:0;padding:0;display:grid;gap:6px}
.anv-list li{display:flex;align-items:center;gap:10px;font:19px/1.75 'Ma Shan Zheng','Kaiti SC','STKaiti','KaiTi',cursive}
.anv-list li b{font:900 25px/1 'Songti SC','Noto Serif SC',serif;color:#D9557A;font-variant-numeric:tabular-nums;margin:0 2px}
.anv-ck{width:20px;flex:none;display:block;animation:anv-pop .6s cubic-bezier(.3,1.7,.6,1) both;animation-delay:inherit}
@keyframes anv-pop{from{transform:scale(0) rotate(-30deg)}}
.anv-letterp{text-align:center;padding:26px 24px 30px 36px}
.anv-letterp .anv-hint{position:relative;color:#9A7684;margin-bottom:8px}
.anv-paper .anv-whisper,.anv-paper .anv-quote{position:relative;color:#5B3A47;margin:0 auto;max-width:none}
.anv-paper .anv-quote{font-size:24px}
.anv-sig{position:relative;text-align:right;font-size:20px;color:#B4466A;margin-top:10px}
.anv-wax{position:absolute;right:-14px;bottom:-16px;width:48px;height:48px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#E0536F,#A8263F);display:grid;place-items:center;box-shadow:0 4px 12px rgba(0,0,0,.45);animation:anv-stamp .7s cubic-bezier(.3,1.6,.5,1) both}
.anv-wax svg{width:22px}
@keyframes anv-stamp{from{transform:scale(2.4) rotate(-24deg);opacity:0}}
.anv-float svg{display:block;width:100%;height:auto}
.anv-conf{position:absolute;top:-24px;width:7px;height:12px;border-radius:2px;opacity:.9;animation:anv-confall 3.6s linear infinite;pointer-events:none}
@keyframes anv-confall{to{transform:translateY(112vh) rotate(var(--rot,360deg))}}
.anv-pheart{position:relative;width:min(84vw,340px);aspect-ratio:1/1;animation:anv-hb2 1.6s ease-in-out infinite}
@keyframes anv-hb2{0%,100%{transform:scale(1)}14%{transform:scale(1.04)}28%{transform:scale(.99)}42%{transform:scale(1.025)}}
.anv-tile{position:absolute;aspect-ratio:1/1;transform:translate(-50%,-50%) rotate(var(--tr,0deg));border-radius:10px;overflow:hidden;border:2.5px solid #FDFBF7;box-shadow:0 6px 16px rgba(0,0,0,.45);background:linear-gradient(160deg,#F7D9E2,#C9B1FF);animation:anv-fly 1s cubic-bezier(.2,.9,.3,1.2) both}
.anv-tile img{width:100%;height:100%;object-fit:cover;display:block}
.anv-tile{border-radius:8px;border-width:2px}
.anv-pheart-c{position:absolute;left:50%;top:50%;width:30%;transform:translate(-50%,-50%);filter:drop-shadow(0 0 14px rgba(242,155,181,.75));animation:anv-cin 1s cubic-bezier(.3,1.6,.5,1) both}
.anv-pheart-c svg{display:block;width:100%;height:auto}
@keyframes anv-cin{from{transform:translate(-50%,-50%) scale(0);opacity:0}}
@keyframes anv-fly{from{left:50%;top:50%;transform:translate(-50%,-50%) scale(.15) rotate(-40deg);opacity:0}}
.anv-hrt{display:inline-block;width:.86em;margin:0 12px;vertical-align:-.06em;animation:anv-hb3 1.3s ease-in-out infinite}
.anv-hrt svg{display:block;width:100%;height:auto}
@keyframes anv-hb3{0%,100%{transform:scale(1)}15%{transform:scale(1.22)}30%{transform:scale(.96)}45%{transform:scale(1.12)}}
.anv-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.anv-names{text-shadow:0 0 26px rgba(242,155,181,.5)}
@media (prefers-reduced-motion:reduce){
  .anv-root *{animation-duration:.01ms!important;animation-iteration-count:1!important}
  .anv-date{width:10ch;border:0}.anv-fu{opacity:1;transform:none}.anv-float,.anv-conf{display:none}
  .anv-cons-line{stroke-dashoffset:0}
}`;
    document.head.appendChild(st);
  }

  // First real sentence of a letter: skip salutations like 「亲爱的YY：」 and
  // anything too short to carry meaning, and keep it to one line on a phone.
  function _anvQuote(text) {
    const parts = String(text || '').match(/[^。！？!?\n]+[。！？!?]?/g) || [];
    for (const raw of parts) {
      const s = raw.trim();
      if (!s || /[：:，,]$/.test(s)) continue;
      const bare = s.replace(/[。！？!?]+$/, '');
      if ([...bare].length < 5) continue;
      const chars = [...s];
      return chars.length > 30 ? chars.slice(0, 29).join('') + '…' : s.replace(/。$/, '');
    }
    return '';
  }

  // Everything the film shows after the first ten seconds. Fetched while the
  // date and day-count scenes play, so nobody waits on a spinner (§5: the
  // photo/letter caches are reused, never force-refetched).
  async function _anvGather(occ) {
    await _loadStatsSources().catch(() => {});
    // Photos are signed Storage URLs that die after 4h, and a phone can have
    // had S.photos cached since the morning. Re-sign them for the film: the
    // list is small JSON now, and this runs a few times a year (§5).
    if (S.usingSN) {
      try { const fresh = await Data.getPhotos(); if (fresh) S.photos = fresh; } catch (e) {}
    }
    // the year that ends on the occasion's own day — a replay of 一周年 shows that year, not the last twelve months
    const k = String(occ.key || ''), t = /^\d{4}-\d{2}-\d{2}$/.test(k) ? (() => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); })() : now();
    const since = occ.kind === 'year'
      ? new Date(t.getFullYear() - 1, t.getMonth(), t.getDate())
      : (() => { const [y, m, d] = String(S.startDate).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d - 1); })();
    const sinceStr = todayStr(since), todayS = todayStr(t);
    const inWin = (s) => { const x = String(s || '').slice(0, 10); return x > sinceStr && x <= todayS; };

    let photos = (S.photos || []).filter(p => p.image && inWin(p.date));
    if (photos.length < 3) photos = (S.photos || []).filter(p => p.image);
    photos = photos.slice(-12);

    const years = [];
    for (let y = since.getFullYear(); y <= t.getFullYear(); y++) years.push(y);
    const lists = await Promise.all(years.map(y => Data.getEntriesOfYear(y).catch(() => [])));
    const things = lists.flat().filter(e => inWin(e.date) && e.catName !== CHECKIN_CAT).length;
    const letters = (S.letters || []).filter(l => inWin(todayStr(new Date(l.date)))).length;

    const other = _anvMe() === 'char2' ? 'char1' : 'char2';
    const theirs = (S.letters || [])
      .filter(l => (l.charId || 'char1') === other && l.text)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    let quote = '';
    for (const l of theirs) { quote = _anvQuote(l.text); if (quote) break; }

    // A 悄悄话 the partner sealed for today beats a line lifted from a letter.
    let whisper = '';
    // (played as the other phone, its 悄悄话 is the one this login wrote: `mine`)
    try { const n = await Data.getAnnivNote(occ.key); whisper = String((_anvMe() !== _me() ? n?.mine : n?.theirs) || '').trim(); } catch (e) {}

    return { photos, things, letters, quote, whisper };
  }

  // Handwriting face, subset to exactly the characters on screen — a few KB,
  // fetched only on the day. Falls back to Kaiti where it can't load.
  // Handwriting face. Google serves CJK families in unicode-range slices, so
  // only the glyphs actually on screen download. (A text= subset looked
  // smaller but couldn't grow once the note arrived, and phones without
  // Kaiti then drew the note in plain type.)
  function _anvFont() {
    try {
      if (document.getElementById('anv-font')) return;
      const l = document.createElement('link');
      l.id = 'anv-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&display=swap';
      document.head.appendChild(l);
    } catch (e) {}
  }

  // The next day a note can be written for: today counts only until it has
  // begun (it can't — a note for today has already opened), so start at
  // tomorrow. 1100 days always reaches the next anniversary or 1000th day.
  function nextAnnivOccasion(from = now()) {
    for (let i = 1; i <= 1100; i++) {
      const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      const o = annivOccasion(d);
      if (o) return { ...o, date: d, inDays: i };
    }
    return null;
  }

  let _anwState = null;   // { occ, sealed, mine } for the card and sheet

  async function renderWhisperCard() {
    const esc = _escHtml;
    const pg = document.getElementById('love-page');
    if (!pg) return;
    let card = document.getElementById('anw-card');
    const today = annivOccasion();
    const occ = nextAnnivOccasion();
    if (!S.startDate || (!today && !occ)) { card?.remove(); return; }
    _anvStyle();
    if (!card) {
      card = document.createElement('div');
      card.id = 'anw-card';
      card.className = 'anw-card';
      const after = pg.querySelector('.love-since-card');
      if (after) after.after(card); else pg.appendChild(card);
    }
    const other = charDisplayName(_me() === 'char2' ? 'char1' : 'char2');
    let delivered = '';
    if (today) {
      // A note sealed for today has opened — it is being delivered, not
      // written. Only say so if one actually was; otherwise offer the next.
      let t = null;
      try { t = await Data.getAnnivNote(today.key); } catch (e) {}
      if (!document.getElementById('anw-card')) return;
      if (t && t.sealed) delivered = `今天${esc(today.label)}，你写的悄悄话已经送到 ${esc(other)} 的小电影里啦 💌`;
    }
    if (!occ) { card.remove(); return; }
    const when = `${occ.date.getMonth() + 1}月${occ.date.getDate()}日`;
    card.innerHTML = `<div class="anw-top"><span class="anw-ic">💌</span><div><b>周年悄悄话</b>
      <small>写一句话，${when} ${esc(occ.label)}那天送到 ${esc(other)} 的小电影里</small></div></div>
      <div class="anw-foot"><span class="anw-chip">还有 ${occ.inDays} 天</span></div>`;
    let note = null;
    try { note = await Data.getAnnivNote(occ.key); } catch (e) {}
    if (!document.getElementById('anw-card')) return;
    _anwState = { occ, sealed: !!note?.sealed, mine: note?.mine || '', when, other };
    card.classList.toggle('anw-glow', !note?.sealed && !delivered);
    card.innerHTML = (delivered ? `<div class="anw-top" style="margin-bottom:8px"><small>${delivered}</small></div>` : '') + `<div class="anw-top"><span class="anw-ic">${note?.sealed ? '🔒' : '💌'}</span><div><b>周年悄悄话</b>
      <small>${note?.sealed
        ? `已封好 · ${when} 送到 ${esc(other)} 的小电影里`
        : `写一句话，${when} ${esc(occ.label)}那天送到 ${esc(other)} 的小电影里`}</small></div></div>
      <div class="anw-foot"><span class="anw-chip">还有 ${occ.inDays} 天</span>
      <button type="button" class="anw-btn" onclick="App.openWhisper()">${note?.sealed ? '改一改' : '写一句'}</button></div>`;
    if (!note) card.querySelector('.anw-foot').insertAdjacentHTML('beforeend',
      `<small style="font-size:11px;opacity:.8">暂时连不上</small>`);
  }

  function openWhisper() {
    const esc = _escHtml;
    const st = _anwState;
    if (!st || document.getElementById('anw-veil')) return;
    _anvStyle(); _anvFont();
    const veil = document.createElement('div');
    veil.id = 'anw-veil';
    veil.className = 'anw-veil';
    veil.innerHTML = `<div class="anw-sheet" role="dialog" aria-label="周年悄悄话">
      <div class="anw-bar"></div>
      <div class="anw-title">写给 ${esc(st.other)} 的${esc(st.occ.label)}悄悄话</div>
      <div class="anw-sub">${st.when} ${esc(st.occ.label)}当天，出现在 ${esc(st.other)} 的小电影里。在那之前谁都看不到。</div>
      <textarea class="anw-ta" id="anw-ta" maxlength="200" placeholder="想对 ${esc(st.other)} 说的话…"></textarea>
      <div class="anw-count"><span id="anw-n">0</span>/200 · 当天之前随时可以改</div>
      <button type="button" class="anw-seal" id="anw-seal">${st.sealed ? '改好了，重新封好 💌' : '封好 💌'}</button>
      <button type="button" class="anw-cancel" id="anw-cancel">取消</button>
    </div>`;
    document.body.appendChild(veil);
    const ta = veil.querySelector('#anw-ta');
    ta.value = st.mine;
    const count = () => { veil.querySelector('#anw-n').textContent = [...ta.value.trim()].length; };
    ta.addEventListener('input', count); count();
    const close = () => veil.remove();
    veil.addEventListener('click', (e) => { if (e.target === veil) close(); });
    veil.querySelector('#anw-cancel').onclick = close;
    veil.querySelector('#anw-seal').onclick = async () => {
      const btn = veil.querySelector('#anw-seal');
      btn.disabled = true;
      try {
        const r = await Data.saveAnnivNote(st.occ.key, ta.value);
        close();
        showToast(r && r.text ? `💌 封好啦，${st.when}送到` : '已经拿掉了');
      } catch (err) {
        btn.disabled = false;
        showToast(/409/.test(String(err && err.message)) ? '已经送出了，不能再改啦 💌' : '没封上，再试一次？');
        return;
      }
      renderWhisperCard();
    };
    setTimeout(() => ta.focus(), 50);
  }

  let _anv = null;   // the running film, or null

  // The film says CS and YY, its own words included (「给 YY 的」, 「YY 想对你说」): 宝贝 lives only inside what CS wrote
  // himself (asked 2026-11-30, after a first cut that renamed YY to 宝贝: 「CS and YY … dun use 宝宝」, then 「给宝贝的 →
  // this update to YY」). Kept as a table so a nickname can come back in one line if it is ever asked for.
  const _ANV_CALL = {};
  const _anvCall = (c) => _ANV_CALL[c] || charDisplayName(c);
  const _anvHeart = (fill) => `<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5.5 15.6 1.5 12 1.5 7.4 1.5 4 4.1 1.5 7.3 1.5c2 0 3.7 1 4.7 2.6 1-1.6 2.7-2.6 4.7-2.6 3.2 0 5.8 2.5 5.8 5.9 0 4.6-4 8.2-10.5 13.6z" fill="${fill}"/></svg>`;
  // Whose phone the film is played as: the login, unless a local preview (?films on localhost) plays the other side.
  var _anvAs = null, _anvPreview = false;
  const _anvMe = () => _anvAs || _me();
  function openAnniversary(occ, auto) {
    occ = occ || annivOccasion() || _annivLatest();
    if (!occ || document.getElementById('anv-root')) return;
    _anvStyle();
    const me = _anvCall(_anvMe());
    const other = _anvCall(_anvMe() === 'char2' ? 'char1' : 'char2');
    const meName = charDisplayName(_anvMe()), otherName = charDisplayName(_anvMe() === 'char2' ? 'char1' : 'char2');
    const root = document.createElement('div');
    root.id = 'anv-root';
    root.className = 'anv-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', occ.label + '小电影');
    root.innerHTML = `
      <canvas class="anv-snow"></canvas>
      <button type="button" class="anv-skip" hidden>跳过 ›</button>
      <div class="anv-pausemark" hidden>❚❚ 已暂停</div>
      <div class="anv-scene anv-on" data-s="env">
        <button type="button" class="anv-env" aria-label="打开信封">
          <span class="anv-env-glow"></span><span class="anv-env-body"></span><span class="anv-env-letter"><i>${_anvHeart('#F29BB5')}</i></span><span class="anv-env-front"></span><span class="anv-env-flap"></span><span class="anv-env-seal">${_anvHeart('#FFE3EA')}</span>
        </button>
        <div class="anv-env-to anv-hand">给 ${_escHtml(me)} 的</div>
        <div class="anv-hint">${_escHtml(occ.label)}快乐 · 轻点打开</div>
        ${auto ? '<button type="button" class="anv-later">稍后再看</button>' : ''}
      </div>
      <div class="anv-prog" hidden><i></i></div>`;
    document.body.appendChild(root);
    _anvFont();
    try { if (typeof Music !== 'undefined') Music.prepareFilm(); } catch (e) {}

    const st = _anv = {
      occ, root, me, other, meName, otherName, auto, plan: [], t: 0, playing: false, started: false,
      cur: null, curPhoto: -1, last: 0, raf: 0, data: null, flakes: [],
      gather: _anvGather(occ).catch(() => ({ photos: [], things: 0, letters: 0, quote: '', whisper: '' })),
    };
    st.gather.then(d => {
      st.data = d;
      d.photos.forEach(p => { const im = new Image(); im.src = p.image; });   // warm the cache
    });

    root.querySelector('.anv-env').onclick = (e) => { e.stopPropagation(); _anvStart(); };
    const later = root.querySelector('.anv-later');
    if (later) later.onclick = (e) => { e.stopPropagation(); _anvSnoozed = occ.key; closeAnniversary(); };
    root.querySelector('.anv-skip').onclick = (e) => {
      e.stopPropagation();
      if (!st.data) return;                                   // nothing to skip to yet
      _anvSeek(st.plan[st.plan.length - 1].start);
      _anvPlay();
    };
    root.addEventListener('click', (e) => {
      if (!st.started || e.target.closest('button')) return;
      if (st.t >= st.total) return;
      st.playing ? _anvPause() : _anvPlay();
    });
    _anvSizeSnow();
    st.raf = requestAnimationFrame(_anvLoop);
  }

  function _anvStart() {
    const st = _anv;
    if (!st || st.started) return;
    if (!_anvPreview) _anvMarkSeen(st.occ);   // opening it counts, even if they skip (a local preview doesn't)
    try { if (typeof Music !== 'undefined') Music.startFilm(); } catch (e) {}
    const occ = st.occ;
    const [sy, sm, sd] = String(S.startDate).slice(0, 10).split('-');
    const esc = _escHtml;
    const root = st.root;
    const add = (id, html) => {
      const el = document.createElement('div');
      el.className = 'anv-scene'; el.dataset.s = id; el.innerHTML = html;
      root.insertBefore(el, root.querySelector('.anv-prog'));
      return el;
    };
    // the envelope opens where it is: the flap lifts, the seal breaks, the letter rises
    const env = root.querySelector('.anv-scene[data-s="env"]');
    if (env) { env.dataset.s = 'open'; env.classList.add('anv-opening'); env.querySelector('.anv-later')?.remove(); env.querySelector('.anv-hint')?.remove(); }
    // two stars, one each, come together and a line between them draws a heart
    const cA = esc(charDisplayName('char1')), cB = esc(charDisplayName('char2'));   // names, not sentences: CS and YY
    add('date', `
      <svg class="anv-cons" viewBox="0 0 240 160" aria-hidden="true">
        <path class="anv-cons-line anv-rs" pathLength="100" d="M120 148C72 114 30 86 38 52 46 22 92 14 120 46 148 14 194 22 202 52 210 86 168 114 120 148Z"/>
        ${[[120, 148], [62, 108], [37, 62], [120, 46], [203, 62], [178, 108], [88, 128], [152, 128]].map(([x, y], i) =>
          `<circle class="anv-cons-dot" cx="${x}" cy="${y}" r="2" style="animation-delay:${(i * 0.37).toFixed(2)}s"/>`).join('')}
        <g class="anv-cons-a anv-rs"><circle cx="76" cy="26" r="12" fill="#9CC8FF" opacity=".22"/><circle cx="76" cy="26" r="4.6" fill="#CFE4FF"/></g>
        <g class="anv-cons-b anv-rs"><circle cx="164" cy="26" r="12" fill="#FF9EC0" opacity=".22"/><circle cx="164" cy="26" r="4.6" fill="#FFD3E2"/></g>
        <text class="anv-cons-n anv-rs" x="78" y="76">${cA}</text><text class="anv-cons-n anv-rs" x="162" y="76">${cB}</text>
      </svg>
      <div class="anv-cap anv-fu">${occ.kind === 'year' ? esc(occ.label) : '那一天'}</div>
      <div class="anv-date">${sy}.${sm}.${sd}</div>
      <div class="anv-line anv-fu anv-d3">那天，两颗星星遇见了</div>`);
    add('count', `
      <div class="anv-cap anv-fu">从那天起</div>
      <div class="anv-beat"><div class="anv-count">1</div></div>
      <div class="anv-line anv-fu anv-d2">是我们在一起的第 ${occ.days} 天</div>
      <div class="anv-line anv-soft anv-fu anv-d4">每一天，都有你</div>`);
    st.plan = [{ id: 'open', d: 1.9 }, { id: 'date', d: 6 }, { id: 'count', d: 5.6 }];
    _anvReplan();
    root.querySelector('.anv-skip').hidden = false;
    root.querySelector('.anv-prog').hidden = false;
    st.started = true;
    _anvSeek(0);
    _anvPlay();
    st.gather.then(d => _anvBuildRest(d));
  }

  function _anvBuildRest(d) {
    const st = _anv;
    if (!st || st.built) return;
    st.built = true;
    const esc = _escHtml, occ = st.occ, root = st.root;
    const add = (id, html) => {
      const el = document.createElement('div');
      el.className = 'anv-scene'; el.dataset.s = id; el.innerHTML = html;
      root.insertBefore(el, root.querySelector('.anv-prog'));
      return el;
    };
    const plan = [];

    // Fewer than three photos is a slideshow of nothing; skip straight on.
    if (d.photos.length >= 3) {
      const cap = occ.kind === 'year'
        ? (_ANV_ORD[occ.n] ? `我们的第${_ANV_ORD[occ.n]}年` : `我们的第 ${occ.n} 年`)
        : `我们的 ${occ.n} 天`;
      add('photos', `<div class="anv-yr anv-cap">${esc(cap)}</div>` +
        d.photos.map((p, i) => {
          const [, pm, pd] = String(p.date || '').split('-').map(Number);
          const when = pm && pd ? `${pm}月${pd}日` : '';
          return `<div class="anv-pol" style="--r:${i % 2 ? 2.5 : -2.5}deg"><div class="anv-pol-in"><span class="anv-pin"></span>
            <div class="anv-ph"><img alt="" onerror="this.remove()" src="${esc(p.image)}" style="--kx:${i % 2 ? -3 : 3}%;--ky:${i % 3 ? -2 : 2}%"></div>
            <div class="anv-pcap"><b class="anv-hand">${esc(when)}</b>${p.caption ? `<small>${esc(p.caption)}</small>` : ''}</div>
          </div></div>`;
        }).join('') +
        `<div class="anv-dots">${d.photos.map(() => '<i></i>').join('')}</div>`);
      plan.push({ id: 'photos', d: d.photos.length * 3.2, n: d.photos.length });
    }

    const lead = occ.kind === 'year' ? '这一年，我们一起' : `这 ${occ.n} 天，我们一起`;
    const ck = `<span class="anv-ck">${_anvHeart('#EC6F92')}</span>`;
    const items = [
      d.things ? `记下 <b class="anv-num" data-to="${d.things}">0</b> 件小事` : '',
      d.letters ? `写了 <b class="anv-num" data-to="${d.letters}">0</b> 封信` : '',
      (S.photos || []).length ? `存下 <b class="anv-num" data-to="${S.photos.length}">0</b> 张照片` : '',
      S.petSpecies ? `还养大了一只${esc(petName())}` : '',
    ].filter(Boolean);
    if (items.length) {
      add('things', `<div class="anv-paper anv-list anv-rs"><div class="anv-ptitle anv-hand">${esc(lead)}</div>
        <ul>${items.map((t, i) => `<li class="anv-fu anv-d${i + 1}">${ck}<span>${t}</span></li>`).join('')}</ul></div>`);
      plan.push({ id: 'things', d: 7.6 });
    }

    if (d.whisper) {
      // One sentence at a time, sized so 200 characters still fit a phone,
      // and held long enough to actually be read.
      const len = [...d.whisper].length;
      const fs = len <= 24 ? 28 : len <= 60 ? 23 : len <= 110 ? 20 : 17;
      const lines = d.whisper.match(/[^。！？!?\n]+[。！？!?]*/g) || [d.whisper];
      const end = 0.6 + lines.length * 0.9;
      add('letter', `<div class="anv-paper anv-letterp anv-rs">
        <div class="anv-hint anv-fu">${esc(st.other)} 想对你说</div>
        <div class="anv-whisper anv-hand" style="font-size:${fs}px">${lines.map((l, i) =>
          `<span class="anv-fu" style="animation-delay:${(0.6 + i * 0.9).toFixed(1)}s">${esc(l.trim())}</span>`).join('')}</div>
        <div class="anv-sig anv-hand anv-fu" style="animation-delay:${(end + 0.4).toFixed(1)}s">—— ${esc(st.otherName)}</div>
        <span class="anv-wax anv-rs" style="animation-delay:${(end + 1.1).toFixed(1)}s">${_anvHeart('#FFD9E3')}</span></div>`);
      plan.push({ id: 'letter', d: Math.min(19, Math.max(7.5, 3 + lines.length * 0.9 + len * 0.08)) });
    } else if (d.quote) {
      add('letter', `<div class="anv-paper anv-letterp anv-rs">
        <div class="anv-hint anv-fu">${esc(st.other)} 写给你的第一封信里说</div>
        <div class="anv-quote anv-hand anv-fu anv-d1">「${esc(d.quote)}」</div>
        <span class="anv-wax anv-rs" style="animation-delay:2.4s">${_anvHeart('#FFD9E3')}</span></div>`);
      plan.push({ id: 'letter', d: 7 });
    }

    if (S.petSpecies) {
      let art = '';
      try { art = petSvg(petStageInfo().idx, petSpecies(), 'hat_party'); } catch (e) {}
      if (art) {
        add('pet', `
          <div class="anv-pet anv-hop">${art}</div>
          <div class="anv-sign anv-hand anv-fu anv-d1">${occ.kind === 'year' ? '周年快乐！' : esc(occ.label) + '快乐！'}</div>
          <div class="anv-line anv-fu anv-d2" style="font-size:15px;opacity:.85">${esc(petName())}说：${esc(occ.next)}也要一起养我哦</div>
          ${['#FF9EC0', '#F7C0D0', '#EC6F92', '#FFD3E2', '#FF9EC0', '#F29BB5', '#EC6F92'].map((c, i) => `<span class="anv-float" style="left:${8 + i * 13}%;width:${14 + (i % 3) * 7}px;animation-delay:${(i * .45).toFixed(2)}s">${_anvHeart(c)}</span>`).join('')}
          ${Array.from({ length: 16 }, (_, i) => `<i class="anv-conf" style="left:${(i * 6.4 + 2).toFixed(1)}%;background:${['#FF9EC0', '#FFE27A', '#9CC8FF', '#B9E4C9', '#FFFFFF'][i % 5]};animation-delay:${((i * 0.37) % 3).toFixed(2)}s;--rot:${(i % 2 ? 1 : -1) * (300 + i * 37)}deg"></i>`).join('')}`);
        plan.push({ id: 'pet', d: 6 });
      }
    }

    if (d.photos.length >= 3) {
      // enough slots for the outline to read as a heart (photos repeat when there are fewer), small tiles, a glowing heart inside
      const n = d.photos.length, slots = Math.max(16, Math.min(22, n)), size = slots > 18 ? 12 : 13, step = 0.09;
      // spaced evenly along the outline (by length, half a step off the top dip), not evenly in the curve's own parameter,
      // which bunches tiles at the dip and the point
      const pts = []; let len = 0;
      for (let k = 0; k <= 480; k++) {
        const t = Math.PI * 2 * k / 480, px = 16 * Math.pow(Math.sin(t), 3), py = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        if (pts.length) { const q = pts[pts.length - 1]; len += Math.hypot(px - q[0], py - q[1]); }
        pts.push([px, py, len]);
      }
      const along = (dist) => pts.find((q) => q[2] >= dist) || pts[pts.length - 1];
      const tiles = Array.from({ length: slots }, (_, i) => {
        const p = d.photos[i % n], [x, y] = along(len * (i + 0.5) / slots);
        return `<span class="anv-tile anv-rs" style="left:${(50 + x / 16 * 41).toFixed(1)}%;top:${((12.5 - y) / 30 * 80 + 10).toFixed(1)}%;width:${size}%;animation-delay:${(0.25 + i * step).toFixed(2)}s;--tr:${((i % 3) - 1) * 7}deg"><img alt="" onerror="this.remove()" src="${esc(p.image)}"></span>`;
      }).join('');
      const built = 0.25 + slots * step + 0.6;
      add('heart', `<div class="anv-cap anv-fu">${occ.kind === 'year' ? esc(`我们的第${_ANV_ORD[occ.n] || ' ' + occ.n + ' '}年`) : esc(occ.label)}</div>
        <div class="anv-pheart anv-rs" style="animation-delay:${built.toFixed(2)}s">${tiles}<span class="anv-pheart-c anv-rs" style="animation-delay:${built.toFixed(2)}s">${_anvHeart('#F29BB5')}</span></div>
        <div class="anv-line anv-fu" style="animation-delay:${(built + 0.4).toFixed(2)}s">每一张，都是我们</div>`);
      plan.push({ id: 'heart', d: Math.max(6, built + 3) });
    }

    add('end', `
      <div class="anv-cap anv-fu">${esc(occ.label)}</div>
      <div class="anv-names anv-fu anv-d1">${esc(st.meName)}<span class="anv-hrt"><i class="anv-sr">♥</i>${_anvHeart('#F29BB5')}</span>${esc(st.otherName)}</div>
      <div class="anv-line anv-fu anv-d2">${esc(occ.next)}，也请多多指教</div>
      <div class="anv-btns anv-fu anv-d3">
        <button type="button" class="anv-primary" data-a="write">写一封${occ.kind === 'year' ? '周年' : ''}情书</button>
        <button type="button" data-a="again">再看一次</button>
        <button type="button" data-a="close">进入小本子</button>
      </div>`).addEventListener('click', (e) => {
        const a = e.target.closest('button')?.dataset.a;
        if (a === 'again') { _anvSeek(0); _anvPlay(); }
        else if (a === 'close') closeAnniversary();
        else if (a === 'write') {
          closeAnniversary();
          showLetters().then(() => openComposeLetter()).catch(() => {});
        }
      });
    plan.push({ id: 'end', d: 6 });

    st.plan = st.plan.concat(plan);
    _anvReplan();
    _anvRender();
  }

  function _anvReplan() {
    const st = _anv;
    let acc = 0;
    st.plan.forEach(p => { p.start = acc; acc += p.d; });
    st.total = acc;
  }

  function _anvScene(x) {
    const plan = _anv.plan;
    for (let i = plan.length - 1; i >= 0; i--) if (x >= plan[i].start) return plan[i];
    return plan[0];
  }

  function _anvShow(id) {
    const root = _anv.root;
    root.querySelectorAll('.anv-scene').forEach(s => s.classList.remove('anv-on'));
    const el = root.querySelector(`.anv-scene[data-s="${id}"]`);
    if (!el) return;
    // Restart the scene's entrance animations every time it is shown.
    el.querySelectorAll('.anv-fu,.anv-date,.anv-rs').forEach(n => { n.style.animation = 'none'; void n.getBoundingClientRect(); n.style.animation = ''; });
    if (id === 'open') { el.classList.remove('anv-opening'); void el.getBoundingClientRect(); el.classList.add('anv-opening'); }   // 再看一次 opens it again
    el.classList.add('anv-on');
  }

  function _anvRender() {
    const st = _anv;
    if (!st || !st.started) return;
    const p = _anvScene(Math.min(st.t, st.total - 0.001));
    if (st.cur !== p) { st.cur = p; st.curPhoto = -1; _anvShow(p.id); }
    const local = st.t - p.start;
    if (p.id === 'count') {
      const k = Math.min(1, local / 3.4);
      const el = st.root.querySelector('.anv-count');
      if (el) el.textContent = Math.max(1, Math.round((1 - Math.pow(1 - k, 3)) * st.occ.days));
    }
    if (p.id === 'things') {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      st.root.querySelectorAll('.anv-scene[data-s="things"] .anv-num').forEach((el, i) => {
        const k = still ? 1 : Math.max(0, Math.min(1, (local - [0.5, 1.6, 2.8][i] - 0.4) / 1.7));
        el.textContent = String(Math.round((1 - Math.pow(1 - k, 3)) * (+el.dataset.to || 0)));
      });
    }
    if (p.id === 'photos') {
      const i = Math.min(p.n - 1, Math.floor(local / 3.2));
      if (i !== st.curPhoto) {
        st.curPhoto = i;
        const pols = st.root.querySelectorAll('.anv-pol');
        pols.forEach((e, j) => {
          if (j === i) { const im = e.querySelector('img'); if (im) { im.style.animation = 'none'; void im.offsetWidth; im.style.animation = ''; } }
          e.classList.toggle('anv-on', j === i);
        });
        st.root.querySelectorAll('.anv-dots i').forEach((e, j) => e.classList.toggle('anv-on', j === i));
      }
    }
    const bar = st.root.querySelector('.anv-prog i');
    // Until the rest has loaded the total is only 10s — don't let the bar
    // race to full and then jump back.
    if (bar) bar.style.width = st.built ? (Math.min(st.t, st.total) / st.total * 100) + '%' : '0%';
  }

  function _anvLoop(ts) {
    const st = _anv;
    if (!st) return;
    const dt = st.last ? Math.min(0.1, (ts - st.last) / 1000) : 0;
    st.last = ts;
    if (st.playing) {
      st.t += dt;
      // Data still on its way: hold on the day count rather than ending.
      if (!st.built && st.t > st.total - 0.05) st.t = st.total - 0.05;
      if (st.built && st.t >= st.total) { st.t = st.total; st.playing = false; _anvSyncPause(); }
      _anvRender();
    }
    _anvSnow(dt);
    st.raf = requestAnimationFrame(_anvLoop);
  }

  function _anvSyncPause() {
    const st = _anv;
    const paused = st.started && !st.playing && st.t < st.total;
    st.root.classList.toggle('anv-paused', paused);
    st.root.querySelector('.anv-pausemark').hidden = !paused;
  }
  function _anvPlay()  { const st = _anv; if (!st) return; if (st.built && st.t >= st.total) _anvSeek(0); st.playing = true; _anvSyncPause(); _anvRender(); }
  function _anvPause() { const st = _anv; if (!st) return; st.playing = false; _anvSyncPause(); }
  function _anvSeek(x) { const st = _anv; st.t = x; st.cur = null; _anvRender(); _anvSyncPause(); }

  function _anvSizeSnow() {
    const st = _anv, cv = st.root.querySelector('.anv-snow');
    const w = st.root.clientWidth, h = st.root.clientHeight, dpr = window.devicePixelRatio || 1;
    cv.width = w * dpr; cv.height = h * dpr;
    st.ctx = cv.getContext('2d');
    st.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    st.w = w; st.h = h;
    st.flakes = Array.from({ length: 46 }, (_, i) => ({ x: Math.random() * w, y: Math.random() * h,
      r: .6 + Math.random() * 1.8, v: 10 + Math.random() * 22, ph: Math.random() * 6.28, h: i % 5 === 0 }));
  }

  function _anvSnow(dt) {
    const st = _anv;
    if (!st.ctx) return;
    st.ctx.clearRect(0, 0, st.w, st.h);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = st.cur ? st.cur.id : 'env';
    if (!['env', 'open', 'date', 'count', 'things', 'heart', 'end'].includes(id)) return;
    const moving = st.playing || !st.started, c = st.ctx;
    for (const f of st.flakes) {
      if (moving) { f.y += f.v * dt; f.ph += dt; f.x += Math.sin(f.ph) * .25; }
      if (f.y > st.h) { f.y = -6; f.x = Math.random() * st.w; }
      if (f.h) {   // a little heart, tilting as it falls
        const s = 2.2 + f.r * 1.6;
        c.save(); c.translate(f.x, f.y); c.rotate(Math.sin(f.ph) * .4); c.fillStyle = 'rgba(255,168,196,.85)';
        c.beginPath(); c.moveTo(0, s * .9); c.bezierCurveTo(-s * 1.3, 0, -s * .7, -s, 0, -s * .35); c.bezierCurveTo(s * .7, -s, s * 1.3, 0, 0, s * .9); c.fill(); c.restore();
      } else { c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.arc(f.x, f.y, f.r, 0, 6.283); c.fill(); }
    }
  }

  function closeAnniversary() {
    const st = _anv;
    if (!st) return;
    _anv = null; _anvAs = null; _anvPreview = false;
    cancelAnimationFrame(st.raf);
    if (st.started) { try { if (typeof Music !== 'undefined') Music.endFilm(); } catch (e) {} }
    st.root.classList.add('anv-out');
    setTimeout(() => st.root.remove(), 500);
    setTimeout(maybeShowBirthday, 600);
    renderTogetherBanner();
  }

  window.addEventListener('resize', () => { if (_anv) _anvSizeSnow(); });
  // LOCAL PREVIEW ONLY (localhost + ?films, never the live site): play 一周年 / 两周年 with the couple's own data, as
  // either phone, without marking anything as seen. Built 2026-11-30 so the user could watch the 宝贝 cut first.
  (function _anvPreviewPanel() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || !new URLSearchParams(location.search).has('films')) return;
    const box = document.createElement('div');
    box.id = 'anvpv-box';
    box.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translateX(-50%);z-index:9000;background:#2A2540;color:#fff;border-radius:16px;padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.45);display:grid;gap:8px;font:14px/1.45 system-ui,sans-serif;width:min(92vw,380px)';
    const occOf = (n) => { const [y, m, d] = String(S.startDate || '').slice(0, 10).split('-').map(Number); return y ? annivOccasion(new Date(y + n, m - 1, d)) : null; };
    const show = (v) => { box.style.display = v ? 'grid' : 'none'; };   // its inline display would beat [hidden]
    const btn = 'border:0;border-radius:12px;padding:10px 8px;font:600 14px system-ui,sans-serif;background:#F19BB8;color:#2A1630;cursor:pointer';
    const paint = () => {
      if ((!S.usingSN && new URLSearchParams(location.search).get('films') !== 'demo') || !S.startDate) { box.innerHTML = '<b>🎬 小电影预览</b><span style="opacity:.8">先在下面登录（用 CS 的账号）。</span>'; return false; }
      box.innerHTML = `<b>🎬 小电影预览 · 只在这台电脑</b><span style="opacity:.8;font-size:12px">用你们真的照片和信；不会算看过，宝贝那边什么都看不到</span>`
        + `<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">${[1, 2].map(n => ['char1', 'char2'].map(c => `<button type="button" data-n="${n}" data-c="${c}" style="${btn}">${n === 1 ? '一周年' : '两周年'} · ${_escHtml(_anvCall(c))}的手机</button>`).join('')).join('')}</div>`
        + `<button type="button" data-x style="border:0;background:none;color:#fff;opacity:.6;font:12px system-ui;cursor:pointer">收起</button>`;
      box.querySelectorAll('[data-n]').forEach(b => b.onclick = () => {
        const o = occOf(+b.dataset.n); if (!o) return;
        if (_anv) { closeAnniversary(); }
        setTimeout(() => { _anvAs = b.dataset.c; _anvPreview = true; show(false); openAnniversary(o, false); const w = setInterval(() => { if (!_anv) { clearInterval(w); show(true); } }, 500); }, _anv ? 600 : 0);
      });
      box.querySelector('[data-x]').onclick = () => show(false);
      return true;
    };
    const go = () => { if (!document.body) { setTimeout(go, 200); return; } if (!box.isConnected) document.body.appendChild(box); if (!paint()) setTimeout(go, 1000); };
    go();
  })();
  // A phone left open overnight, or brought back from the background on the
  // day: raise it then too, not only at login.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') maybeShowAnniversary();
  });

  /* ══════════════ 生日惊喜 (CLAUDE.md §7.30) ══════════════
     On each partner's birthday the app celebrates them, and the other partner
     can have prepared a surprise — a letter, a coupon for the 背包, photos —
     sealed on the server until 00:00 that day (the surprise function; the same
     rule as 周年悄悄话 §7.258).

     - Two clocks. The phone's date drives decorations only: bunting, crown,
       the home card, the 14-day prep card. The FILM waits for the server to
       say the birthday has begun, so moving the phone's date forward can
       neither play it early nor use up its first showing.
     - The whole day. Once watched (or put off) it docks as a 🎂 tab on the
       screen edge: tap to watch again, drag to move it; it never settles on a
       button. Gone the next day; past ones replay from 「我们的时光」.
     - Who am I: the login (_me), never S.activeChar — that is also the home
       page's "whose points am I adding" switch and can be the partner.
     - Styles are injected from here (bdf-*), so a cached index.html can't
       leave any of it unstyled (§7.27). Class names are bdf-* scoped (§1.1). */

  const BDAY_PREP_DAYS = 14;
  // 「生日快乐歌」 as a music box, rendered by tools/make-birthday-song.js (the
  // melody is public domain; a downloaded recording would not be).
  const BDAY_SONG = 'happy-birthday-musicbox.m4a';
  const BDAY_ICONS = ['🌊', '🍲', '🎬', '🎡', '🏝️', '💐', '🍰', '🎁'];

  function _me() { return (S.usingSN && localStorage.getItem('sn_char')) || S.activeChar || 'char1'; }
  function _otherOf(c) { return c === 'char2' ? 'char1' : 'char2'; }
  function _bdayOf(c) { return (c === 'char1' ? S.birthday1 : S.birthday2) || ''; }
  function _bdayParse(b) {
    const m = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/.exec(String(b || ''));
    return m ? { y: m[1] ? +m[1] : 0, m: +m[2], d: +m[3] } : null;
  }
  // The local date a birthday falls on in year y. A 2/29 birthday is kept on
  // 2/28 in the three years without one — the anniversary's rule.
  function _bdayIn(b, y) {
    const p = _bdayParse(b);
    if (!p) return null;
    return new Date(y, p.m - 1, (p.m === 2 && p.d === 29 && !_anvLeap(y)) ? 28 : p.d);
  }
  // Whose birthday is today, by the phone's date — decorations only.
  function birthdaysToday(d = now()) {
    const out = [];
    for (const c of ['char1', 'char2']) {
      const b = _bdayIn(_bdayOf(c), d.getFullYear());
      if (!b || b.getMonth() !== d.getMonth() || b.getDate() !== d.getDate()) continue;
      const y = _bdayParse(_bdayOf(c)).y;
      out.push({ char: c, mine: c === _me(), name: charDisplayName(c), key: todayStr(d), age: y ? d.getFullYear() - y : 0 });
    }
    return out;
  }
  // The partner's next birthday while it is 1–14 days away: the time to prepare.
  function partnerBirthdaySoon(d = now()) {
    const c = _otherOf(_me()), t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    for (const y of [d.getFullYear(), d.getFullYear() + 1]) {
      const b = _bdayIn(_bdayOf(c), y);
      if (!b) return null;
      const inDays = Math.round((b - t0) / 86400000);
      if (inDays >= 1) {
        if (inDays > BDAY_PREP_DAYS) return null;
        const y0 = _bdayParse(_bdayOf(c)).y;
        return { char: c, name: charDisplayName(c), date: b, openOn: todayStr(b), inDays, age: y0 ? y - y0 : 0 };
      }
    }
    return null;
  }
  // 'YYYY-MM-DD' when tomorrow is my birthday (the optional teaser), else ''.
  function _myBirthdayTomorrow(d = now()) {
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const b = _bdayIn(_bdayOf(_me()), t.getFullYear());
    return b && b.getMonth() === t.getMonth() && b.getDate() === t.getDate() ? todayStr(t) : '';
  }
  // The theme says whose day it is, on each phone (§7.29's chip fits 3–4 glyphs).
  function _bdayTheme(th, d) {
    const list = birthdaysToday(d);
    if (!list.length) return th;
    const mine = list.find(b => b.mine), theirs = list.find(b => !b.mine);
    const nm = theirs ? theirs.name : '';
    const name = mine ? '生日' : ([...nm].length <= 3 ? `${nm}生日` : '生日');
    const speech = mine && theirs ? ['你们俩都生日快乐！🎂', '今天要吃两个蛋糕吗？']
      : mine ? ['生日快乐！🎂', '今天你最大', '许一个大大的愿望吧']
      : [`${nm}生日快乐！🎂`, `今天要对${nm}特别好哦`, '一起唱生日歌吧'];
    return { ...th, name, speech };
  }

  /* ── 设置: month, day and an optional year ── */
  function _fillBirthdayFields() {
    const opt = (v, t) => `<option value="${v}">${t}</option>`;
    const yNow = new Date().getFullYear();
    for (const n of [1, 2]) {
      const m = document.getElementById(`cfg-bday-m-${n}`), d = document.getElementById(`cfg-bday-d-${n}`), y = document.getElementById(`cfg-bday-y-${n}`);
      if (!m || !d || !y) continue;
      const lab = document.getElementById(`cfg-bday-label-${n}`);
      if (lab) lab.textContent = `🎂 ${charDisplayName('char' + n)} 的生日`;
      m.innerHTML = opt('', '月') + Array.from({ length: 12 }, (_, i) => opt(i + 1, `${i + 1} 月`)).join('');
      d.innerHTML = opt('', '日') + Array.from({ length: 31 }, (_, i) => opt(i + 1, `${i + 1} 日`)).join('');
      y.innerHTML = opt('', '出生年份（可不填）') + Array.from({ length: yNow - 1939 }, (_, i) => opt(yNow - i, `${yNow - i} 年`)).join('');
      const p = _bdayParse(n === 1 ? S.birthday1 : S.birthday2);
      m.value = p ? p.m : ''; d.value = p ? p.d : ''; y.value = p && p.y ? p.y : '';
    }
  }
  // '' = not set, null = a day that doesn't exist (2/30) — saving refuses that
  function _readBirthdayField(n) {
    const v = (k) => document.getElementById(`cfg-bday-${k}-${n}`)?.value || '';
    const m = +v('m'), d = +v('d'), y = +v('y');
    if (!m || !d) return '';
    const probe = new Date(y || 2000, m - 1, d);
    if (probe.getMonth() !== m - 1) return null;
    const md = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return y ? `${y}-${md}` : md;
  }

  /* ── server state, cached briefly (each call is ~1s, §7.4) ── */
  let _bdayCache = {};
  function _bdayReset() { _bdayCache = {}; }
  async function _bdayFetch(openOn, maxAge = 60000) {
    const c = _bdayCache[openOn];
    if (c && Date.now() - c.at < maxAge) return c.data;
    const data = await Data.getSurprise(openOn);
    _bdayCache[openOn] = { data, at: Date.now() };
    return data;
  }

  /* ── demo: the surprise function's rules, on the phone clock ── */
  const _bdayDemo = {
    _all() { return LS.load().surprises || []; },
    _save(list) { const d = LS.load(); d.surprises = list; LS.save(d); },
    _opens(r) { return Date.parse(`${r.openOn}T00:00:00Z`) - r.tz * 60000; },
    _isBday(openOn, c) { const b = _bdayIn(_bdayOf(c), +openOn.slice(0, 4)); return !!b && todayStr(b) === openOn; },
    _shape(r) {
      if (!r) return null;
      const ph = LS.load().photos || [];
      return { letter: r.letter || '', couponTitle: r.couponTitle || '', couponNote: r.couponNote || '', couponIcon: r.couponIcon || '',
               photoIds: r.photoIds || [], teaser: !!r.teaser, openedAt: r.openedAt || null,
               photos: (r.photoIds || []).map(id => ph.find(p => p.id === id)).filter(Boolean)
                 .map(p => ({ id: p.id, image: p.image, caption: p.caption || '', date: p.date || '' })) };
    },
    get(openOn, tz) {
      const me = _me(), other = _otherOf(me), list = this._all(), t = Date.now();
      const mine = list.find(r => r.from === me && r.openOn === openOn), their = list.find(r => r.from === other && r.openOn === openOn);
      const theirsOpen = !!their && t >= this._opens(their);
      const start = Date.parse(`${openOn}T00:00:00Z`) - (their ? their.tz : tz) * 60000;
      return {
        openOn, day: this._isBday(openOn, me) && t >= start && t < start + 86400000,
        teaser: !!their && !!their.teaser && !theirsOpen && t >= this._opens(their) - 86400000,
        moved: list.find(r => r.from === me && r.openOn !== openOn && !r.openedAt && t < this._opens(r) && !this._isBday(r.openOn, other))?.openOn || '',
        mine: this._shape(mine), theirs: theirsOpen ? this._shape(their) : null,
      };
    },
    put(b) {
      const me = _me(), list = this._all(), t = Date.now();
      if (!this._isBday(b.openOn, _otherOf(me))) throw new Error('SN 400: not their birthday');
      const mine = list.find(r => r.from === me && r.openOn === b.openOn);
      if (t >= Date.parse(`${b.openOn}T00:00:00Z`) - (mine ? mine.tz : b.tz) * 60000) throw new Error('SN 409: already delivered');
      const clip = (v, n) => [...String(v ?? '').trim()].slice(0, n).join('');
      const rec = { from: me, openOn: b.openOn, tz: b.tz, letter: clip(b.letter, 800), couponTitle: clip(b.couponTitle, 30),
                    couponNote: '', couponIcon: '', photoIds: (b.photoIds || []).slice(0, 12), teaser: !!b.teaser, openedAt: null };
      if (rec.couponTitle) { rec.couponNote = clip(b.couponNote, 80); rec.couponIcon = clip(b.couponIcon, 16); }
      let rest = list.filter(r => !(r.from === me && r.openOn === b.openOn));
      if (b.moveFrom) rest = rest.filter(r => !(r.from === me && r.openOn === b.moveFrom && !r.openedAt));
      if (rec.letter || rec.couponTitle || rec.photoIds.length) rest.push(rec);
      this._save(rest);
      return { success: true };
    },
    open(openOn) {
      const list = this._all(), r = list.find(x => x.from === _otherOf(_me()) && x.openOn === openOn);
      if (!r || Date.now() < this._opens(r)) return { opened: false };
      if (r.openedAt) return { opened: true, coupon: false };
      r.openedAt = new Date().toISOString();
      this._save(list);
      return { opened: true, coupon: !!r.couponTitle };
    },
    list() {
      const other = _otherOf(_me()), t = Date.now();
      return this._all().filter(r => r.from === other && t >= this._opens(r))
        .sort((a, b) => (a.openOn < b.openOn ? 1 : -1)).map(r => ({ openOn: r.openOn, opened: !!r.openedAt }));
    },
  };

  /* ── art ── */
  const _BDF_CROWN = `<svg viewBox="0 0 40 26" aria-hidden="true"><path d="M4 23L5 6l8 8 7-12 7 12 8-8 1 17z" fill="#FFD24A" stroke="#C8961C" stroke-width="1.8" stroke-linejoin="round"/>
    <circle cx="5" cy="5" r="2.4" fill="#FF7A9A"/><circle cx="20" cy="2.4" r="2.4" fill="#8FD6C2"/><circle cx="35" cy="5" r="2.4" fill="#FF7A9A"/><rect x="4" y="20" width="32" height="4" rx="2" fill="#F3B93A"/></svg>`;
  function _bdfCake() {
    return `<svg class="bdf-cake" viewBox="0 0 120 92" aria-hidden="true">
      <ellipse cx="60" cy="86" rx="46" ry="5.5" fill="#FFFFFF" opacity=".9" stroke="#E6D6DC" stroke-width="1.5"/>
      <rect x="22" y="54" width="76" height="30" rx="8" fill="#FFE1EA" stroke="#E596AD" stroke-width="2"/>
      <path d="M22 60q6 9 12 0q6 9 12 0q6 9 12 0q6 9 12 0q6 9 12 0q6 9 12 0q2 3 4 1V58a8 8 0 0 0-8-8H30a8 8 0 0 0-8 8z" fill="#FFFFFF"/>
      <rect x="34" y="34" width="52" height="22" rx="7" fill="#FFF4F7" stroke="#E596AD" stroke-width="2"/>
      <path d="M34 40q5 7 10 0q5 7 10 0q5 7 10 0q5 7 10 0q5 7 12 0V40a7 7 0 0 0-7-6H41a7 7 0 0 0-7 6z" fill="#F7A8BE"/>
      <circle cx="40" cy="34" r="3.6" fill="#E8556B"/><circle cx="80" cy="34" r="3.6" fill="#E8556B"/>
      <ellipse cx="30" cy="66" rx="4" ry="2.4" fill="#fff" opacity=".6"/>
      ${[48, 60, 72].map((x, i) => `<g class="bdf-cdl">
        <rect x="${x - 2.2}" y="16" width="4.4" height="18" rx="2" fill="${['#9ED1F0', '#FFD86B', '#F7A8BE'][i]}" stroke="rgba(0,0,0,.12)"/>
        <path class="bdf-smoke" d="M${x} 13q-3-5 0-9q3-4 0-8" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.6" stroke-linecap="round"/>
        <circle class="bdf-glow" cx="${x}" cy="10" r="9" fill="rgba(255,200,110,.35)"/>
        <path class="bdf-flame" d="M${x} 2c3.6 4 4 7.6 0 12c-4-4.4-3.6-8 0-12z" fill="#FFC56B"/>
        <path class="bdf-flame" d="M${x} 7c1.6 2 1.8 3.8 0 6c-1.8-2.2-1.6-4 0-6z" fill="#FFF3C4"/></g>`).join('')}
    </svg>`;
  }
  const _BDF_GIFT = `<svg viewBox="0 0 120 112" aria-hidden="true">
    <ellipse cx="60" cy="108" rx="40" ry="4" fill="rgba(0,0,0,.35)"/>
    <rect x="24" y="56" width="72" height="48" rx="6" fill="#FF93B0" stroke="#C4506F" stroke-width="2.5"/><rect x="54" y="56" width="12" height="48" fill="#FFD24A"/><ellipse cx="38" cy="66" rx="6" ry="3" fill="#fff" opacity=".3"/>
    <g class="bdf-lid"><rect x="18" y="38" width="84" height="20" rx="6" fill="#F07C98" stroke="#C4506F" stroke-width="2.5"/><rect x="54" y="38" width="12" height="20" fill="#FFD24A"/>
      <path d="M60 38C50 23 35 23 37 32C39 39 52 38 60 38ZM60 38C70 23 85 23 83 32C81 39 68 38 60 38Z" fill="#FFD24A" stroke="#C99A1E" stroke-width="2" stroke-linejoin="round"/></g></svg>`;
  function _bdfPet(crown) {
    if (!S.petSpecies) return '';
    try { return petSvg(petStageInfo().idx, petSpecies(), '', crown); } catch (e) { return ''; }
  }

  function _bdfStyle() {
    if (document.getElementById('bdf-style')) return;
    const st = document.createElement('style');
    st.id = 'bdf-style';
    st.textContent = `
.bdf-root{position:fixed;inset:0;z-index:300;height:100dvh;color:#FBEFF3;font-family:'Songti SC','Noto Serif SC','STSong',serif;overflow:hidden;-webkit-user-select:none;user-select:none;animation:bdf-in .5s ease;
  background:radial-gradient(120% 70% at 50% 105%,rgba(255,180,90,.30),transparent 62%),#160E1C;transition:background .9s ease}
@keyframes bdf-in{from{opacity:0}}
.bdf-root.bdf-lit{background:radial-gradient(130% 80% at 50% -10%,#8A4566 0%,#4A2A50 48%,#241631 100%)}
.bdf-root.bdf-out{opacity:0;transition:opacity .45s ease}
.bdf-x{position:absolute;top:calc(8px + env(safe-area-inset-top,0px));right:10px;z-index:6;width:44px;height:44px;border:0;border-radius:50%;background:rgba(255,255,255,.08);color:rgba(251,239,243,.8);font:600 17px system-ui,sans-serif;cursor:pointer}
.bdf-sc{position:absolute;inset:0;max-width:560px;margin:0 auto;display:flex;flex-direction:column;align-items:center;text-align:center;
  padding:calc(env(safe-area-inset-top,0px) + 60px) 26px calc(env(safe-area-inset-bottom,0px) + 22px);opacity:0;pointer-events:none;transition:opacity .5s ease}
.bdf-sc.bdf-on{opacity:1;pointer-events:auto}
.bdf-mid{flex:1;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;min-height:0}
.bdf-act{width:100%;display:flex;flex-direction:column;gap:10px;align-items:center}
.bdf-p{width:100%;max-width:330px;min-height:52px;border:0;border-radius:99px;background:linear-gradient(135deg,#FF9DB6,#E25C86);color:#fff;font:700 16px system-ui,-apple-system,'PingFang SC',sans-serif;letter-spacing:.04em;cursor:pointer;box-shadow:0 8px 22px rgba(226,92,134,.35)}
.bdf-g{width:100%;max-width:330px;min-height:48px;border:1px solid rgba(255,255,255,.28);border-radius:99px;background:rgba(255,255,255,.08);color:#FBEFF3;font:600 15px system-ui,'PingFang SC',sans-serif;cursor:pointer}
.bdf-l{min-height:44px;border:0;background:none;color:rgba(251,239,243,.66);font:500 14px system-ui,'PingFang SC',sans-serif;cursor:pointer;padding:0 16px}
.bdf-p:focus-visible,.bdf-g:focus-visible,.bdf-l:focus-visible,.bdf-x:focus-visible{outline:2px solid #FFD98A;outline-offset:3px}
.bdf-cap{font:500 13.5px system-ui,'PingFang SC',sans-serif;letter-spacing:.14em;color:rgba(251,239,243,.66);margin:0}
.bdf-line{font-size:18px;font-weight:600;line-height:1.6;margin:0}
.bdf-hint{font:500 13px system-ui,'PingFang SC',sans-serif;color:rgba(251,239,243,.66);margin:0}
.bdf-big{font-family:'Ma Shan Zheng','Kaiti SC','STKaiti',cursive;font-size:44px;line-height:1.2;color:#FFEAF0;margin:0}
.bdf-name{font-family:'Ma Shan Zheng','Kaiti SC','STKaiti',cursive;font-size:60px;line-height:1.1;color:#FFD98A;text-shadow:0 0 24px rgba(255,200,110,.45);margin:0;max-width:100%;overflow-wrap:anywhere}
.bdf-stage{position:relative;width:min(62%,250px)}
.bdf-stage .pet-svg{width:100%;height:auto;display:block}
.bdf-stage .bdf-cake{position:absolute;left:50%;bottom:-2%;width:78%;transform:translateX(-50%);display:block}
.bdf-cakeonly .bdf-cake{position:static;transform:none;width:100%}
.bdf-walk{animation:bdf-walk 1.5s ease-out both}
@keyframes bdf-walk{0%{transform:translateX(-140%)}70%{transform:translateX(4%)}100%{transform:none}}
.bdf-bob{animation:bdf-bob 2.4s ease-in-out infinite}
@keyframes bdf-bob{50%{transform:translateY(-6px)}}
.bdf-flame{transform-box:fill-box;transform-origin:50% 100%;animation:bdf-flick .9s ease-in-out infinite alternate}
@keyframes bdf-flick{0%{transform:scale(1,1) rotate(-3deg)}100%{transform:scale(.92,1.08) rotate(3deg)}}
.bdf-glow{animation:bdf-glw 1.8s ease-in-out infinite alternate}
@keyframes bdf-glw{to{opacity:.55}}
.bdf-cdl.bdf-blown .bdf-flame,.bdf-cdl.bdf-blown .bdf-glow{opacity:0;transition:opacity .35s ease}
.bdf-smoke{opacity:0}
.bdf-cdl.bdf-blown .bdf-smoke{animation:bdf-smk 1.6s ease-out forwards}
@keyframes bdf-smk{0%{opacity:.7;transform:translateY(0)}100%{opacity:0;transform:translateY(-22px)}}
.bdf-breath{width:150px;height:150px;border-radius:50%;border:1.5px solid rgba(255,214,150,.5);display:grid;place-items:center;animation:bdf-breath 4s ease-in-out infinite;font-size:34px}
@keyframes bdf-breath{50%{transform:scale(1.12);border-color:rgba(255,214,150,.9)}}
.bdf-chev{font-size:22px;color:#FFC56B;animation:bdf-chev 1.4s ease-in-out infinite}
@keyframes bdf-chev{50%{transform:translateY(-6px);opacity:.6}}
.bdf-confetti{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5}
.bdf-env{width:220px;height:146px;position:relative;cursor:pointer;border:0;background:none;padding:0;animation:bdf-bob 2.4s ease-in-out infinite}
.bdf-env-b{position:absolute;inset:0;border-radius:9px;background:linear-gradient(160deg,#F7D9E2,#EBB3C5);box-shadow:0 12px 30px rgba(0,0,0,.45)}
.bdf-env-f{position:absolute;left:0;right:0;top:0;height:84px;background:linear-gradient(180deg,#F3C6D4,#E4A4BA);clip-path:polygon(0 0,100% 0,50% 100%);border-radius:9px 9px 0 0;transform-origin:50% 0;transition:transform .6s ease}
.bdf-env.bdf-opened .bdf-env-f{transform:rotateX(180deg)}
.bdf-seal{position:absolute;left:50%;top:62px;width:46px;height:46px;margin-left:-23px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#E0536F,#A2223C);display:grid;place-items:center;color:#FFE3EA;font:20px/1 'Ma Shan Zheng','Kaiti SC',serif;box-shadow:0 3px 8px rgba(0,0,0,.35)}
.bdf-paper{width:100%;max-width:340px;background:#FFF8EC;color:#4A3540;border-radius:6px;padding:20px 20px 14px;text-align:left;box-shadow:0 18px 40px rgba(0,0,0,.45);
  background-image:repeating-linear-gradient(transparent 0 33px,rgba(180,140,120,.18) 33px 34px);animation:bdf-unfold .7s ease both}
@keyframes bdf-unfold{from{transform:translateY(40px) scaleY(.6);opacity:0}}
.bdf-txt{font:21px/34px 'Ma Shan Zheng','Kaiti SC','STKaiti',cursive;max-height:44dvh;overflow:auto;-webkit-mask:linear-gradient(#000 82%,transparent);mask:linear-gradient(#000 82%,transparent);padding-bottom:18px;white-space:pre-wrap;overflow-wrap:anywhere;-webkit-user-select:text;user-select:text}
.bdf-sig{font:22px 'Ma Shan Zheng','Kaiti SC',serif;text-align:right}
.bdf-gift{width:170px;cursor:pointer;border:0;background:none;padding:0}
.bdf-gift svg{width:100%;display:block;overflow:visible}
.bdf-gift.bdf-shake{animation:bdf-shake .45s ease}
@keyframes bdf-shake{20%{transform:rotate(-8deg)}40%{transform:rotate(7deg)}60%{transform:rotate(-5deg)}80%{transform:rotate(3deg)}}
.bdf-lid{transform-box:fill-box;transform-origin:50% 100%;transition:transform .7s cubic-bezier(.2,1.4,.5,1),opacity .7s .2s}
.bdf-gift.bdf-opened .bdf-lid{transform:translate(0,-60px) rotate(-18deg);opacity:0}
.bdf-ticket{width:100%;max-width:318px;color:#4B2E3A;border-radius:14px;padding:20px 26px;text-align:left;position:relative;
  background:radial-gradient(circle at 0 50%,transparent 12px,#FFF3DF 12.5px) left/51% 100% no-repeat,radial-gradient(circle at 100% 50%,transparent 12px,#FFF3DF 12.5px) right/51% 100% no-repeat;
  filter:drop-shadow(0 14px 28px rgba(0,0,0,.45));animation:bdf-pop .6s cubic-bezier(.2,1.5,.5,1) both}
@keyframes bdf-pop{from{transform:scale(.4) rotate(-8deg);opacity:0}}
.bdf-ticket .bdf-k{font:700 13px system-ui,'PingFang SC',sans-serif;letter-spacing:.3em;color:#C0486C}
.bdf-ticket .bdf-t{font:30px/1.35 'Ma Shan Zheng','Kaiti SC',serif;margin:6px 0 8px;overflow-wrap:anywhere}
.bdf-ticket .bdf-n{font:500 14px/1.6 system-ui,'PingFang SC',sans-serif;color:#7A5866;margin-bottom:10px;overflow-wrap:anywhere}
.bdf-ticket .bdf-m{display:flex;justify-content:space-between;gap:10px;border-top:1.5px dashed rgba(75,46,58,.3);padding-top:10px;font:500 13px system-ui,'PingFang SC',sans-serif;color:#7A5866}
.bdf-stamp{position:absolute;right:18px;top:14px;font:30px/1 system-ui}
.bdf-heart{position:relative;width:100%}
.bdf-tile{position:absolute;border-radius:6px;box-shadow:0 6px 14px rgba(0,0,0,.4);border:3px solid #FFFDF8;background:#6A4A78 center/cover no-repeat;opacity:0;animation:bdf-tin .5s ease forwards}
@keyframes bdf-tin{from{opacity:0;transform:scale(.6) rotate(var(--r))}to{opacity:1;transform:scale(1) rotate(var(--r))}}
.bdf-heart .bdf-mid-t{position:absolute;left:0;right:0;text-align:center;pointer-events:none}
@media (prefers-reduced-motion:reduce){.bdf-root,.bdf-root *,.bdf-tab{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.bdf-walk{animation:none!important}}
.bdf-tab{position:fixed;z-index:75;width:46px;height:58px;border:0;padding:0;border-radius:29px 0 0 29px;background:linear-gradient(135deg,#FFE29A,#FF9DB6);font-size:26px;line-height:58px;text-align:center;
  box-shadow:-3px 6px 16px rgba(226,92,134,.38);cursor:grab;touch-action:none;transition:left .28s cubic-bezier(.3,1.3,.6,1),top .2s ease,border-radius .2s}
.bdf-tab.bdf-left{border-radius:0 29px 29px 0;box-shadow:3px 6px 16px rgba(226,92,134,.38)}
.bdf-tab.bdf-drag{transition:none;border-radius:29px;cursor:grabbing;transform:scale(1.06)}
.bdf-tab.bdf-glowing{animation:bdf-pulse 1.6s ease-in-out infinite}
@keyframes bdf-pulse{50%{box-shadow:0 0 22px 4px rgba(255,170,90,.85)}}
.bdf-tip{position:fixed;z-index:75;background:rgba(40,28,50,.92);color:#fff;font:600 13px/1.5 system-ui,'PingFang SC',sans-serif;padding:8px 12px;border-radius:12px;white-space:nowrap;pointer-events:none;transition:opacity .3s}
.bdf-tip.bdf-gone{opacity:0}
#bday-card{margin:0 16px 12px;padding:13px 15px;border-radius:16px;background:linear-gradient(135deg,rgba(255,170,195,.26),rgba(185,160,240,.20));border:1.5px solid rgba(220,120,160,.42);
  box-shadow:0 3px 12px rgba(190,80,130,.14);display:flex;align-items:center;gap:11px}
#bday-card.hidden{display:none}
#bday-card.bdf-tap{cursor:pointer}
#bday-card.bdf-glowcard{animation:bdf-cardglow 2.4s ease-in-out infinite}
@keyframes bdf-cardglow{50%{box-shadow:0 0 18px 2px rgba(255,140,170,.45)}}
html[data-theme="dark"] #bday-card{background:linear-gradient(135deg,rgba(255,140,175,.16),rgba(150,120,220,.14));border-color:rgba(240,140,180,.34)}
#bday-card .bdf-go{font-size:20px;color:var(--sub);flex-shrink:0}
/* the portrait bobs (char-idle, index.html); the crown rides a layer the size of the portrait running the same bob, or it floats off the head */
.bdf-crown-l{position:absolute;inset:0;pointer-events:none;z-index:2;transform-origin:center bottom;animation:char-idle 2.8s cubic-bezier(0.45,0,0.55,1) infinite}
.char-wrap.adai .bdf-crown-l{animation-delay:.9s}
.bdf-crown{position:absolute;left:50%;bottom:64%;transform:translateX(-50%) rotate(-6deg);width:40%;max-width:46px;pointer-events:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.2))}
.bdf-crown-l.bdf-crown-photo .bdf-crown{bottom:88%}
.bdf-crown-l.bdf-crown-back{z-index:0}
.char-img-wrap:has(.bdf-crown-back) .char-svg{position:relative;z-index:1}
.bdf-crown svg{width:100%;display:block}
.sky-bg .bdf-bunting{position:absolute;top:8px;pointer-events:none;overflow:visible}
.bdf-veil{position:fixed;left:0;right:0;top:0;height:100dvh;z-index:310;background:rgba(20,14,30,.45);display:flex;align-items:flex-end;justify-content:center;animation:bdf-in .25s ease}
.bdf-sheet{--s-bg:#FFF9FB;--s-ink:#3B2A3A;--s-sub:#7E6472;--s-card:#FFFFFF;--s-line:#F1DDE6;--s-acc:#B93A62;--s-acc-soft:#FBE3EA;
  width:100%;max-width:560px;max-height:calc(100% - 24px);overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:var(--s-bg);color:var(--s-ink);border-radius:26px 26px 0 0;
  padding:10px 20px calc(env(safe-area-inset-bottom,0px) + 16px);display:flex;flex-direction:column;gap:12px;box-shadow:0 -10px 40px rgba(0,0,0,.25);font-family:system-ui,-apple-system,'PingFang SC',sans-serif}
html[data-theme="dark"] .bdf-sheet{--s-bg:#231B2B;--s-ink:#F3EAF3;--s-sub:#B8A6B8;--s-card:#2E2438;--s-line:#43354F;--s-acc:#F28CAB;--s-acc-soft:#3B2131}
.bdf-bar{width:40px;height:5px;border-radius:3px;background:var(--s-line);align-self:center;flex:none}
.bdf-h{margin:4px 0 0;font:900 20px 'Songti SC','Noto Serif SC',serif}
.bdf-sub{margin:0;font-size:14px;line-height:1.6;color:var(--s-sub)}
.bdf-chip{align-self:flex-start;background:var(--s-acc-soft);color:var(--s-acc);font-weight:700;font-size:13px;padding:3px 11px;border-radius:99px}
.bdf-warn{font-size:13.5px;line-height:1.6;background:#FFF0DB;color:#7A4600;border-radius:14px;padding:10px 12px}
html[data-theme="dark"] .bdf-warn{background:#33240F;color:#F3C27A}
.bdf-item{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;background:var(--s-card);border:1.5px solid var(--s-line);min-height:62px;width:100%;text-align:left;color:inherit;font:inherit;cursor:pointer}
.bdf-item .ic{font-size:24px;width:30px;text-align:center;flex:none}
.bdf-item .tx{flex:1;min-width:0}
.bdf-item b{display:block;font-size:15.5px}
.bdf-item small{display:block;font-size:13px;color:var(--s-sub);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bdf-done{font-weight:800;font-size:15px;color:#2E8A5E;flex:none}
.bdf-more{font-size:20px;color:var(--s-sub);flex:none}
.bdf-toggle{width:50px;height:30px;border-radius:99px;background:#D9CCD3;position:relative;flex:none;transition:background .2s}
.bdf-toggle::after{content:'';position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.bdf-toggle.on{background:#E25C86}.bdf-toggle.on::after{transform:translateX(20px)}
.bdf-sbtn{min-height:52px;border-radius:99px;font:700 16px system-ui,'PingFang SC',sans-serif;cursor:pointer;width:100%;border:0}
.bdf-sbtn.p{background:linear-gradient(135deg,#FF9DB6,#E25C86);color:#fff;box-shadow:0 8px 20px rgba(226,92,134,.3)}
.bdf-sbtn.s{background:var(--s-card);border:1.5px solid var(--s-line);color:var(--s-acc)}
.bdf-sbtn:disabled{opacity:.5;cursor:default}
.bdf-close{min-height:44px;border:0;background:none;color:var(--s-sub);font:500 14px system-ui,sans-serif;cursor:pointer}
.bdf-top{display:flex;align-items:center;gap:8px;min-height:44px}
.bdf-top b{flex:1;font-size:16px}
.bdf-back{width:44px;height:44px;border:0;background:none;color:var(--s-ink);font-size:26px;cursor:pointer;margin-left:-10px}
.bdf-saved{font-size:13px;color:#2E8A5E}
.bdf-ta{width:100%;min-height:180px;flex:1;box-sizing:border-box;resize:none;border:1.5px solid var(--s-line);border-radius:16px;padding:12px 14px;font:20px/1.7 'Ma Shan Zheng','Kaiti SC','STKaiti',serif;color:var(--s-ink);background:var(--s-card)}
.bdf-ta:focus,.bdf-in:focus{outline:2px solid #E25C86;outline-offset:1px}
.bdf-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:54px}
.bdf-foot .bdf-sbtn{width:auto;padding:0 26px;min-height:46px}
.bdf-count{font-size:13.5px;color:var(--s-sub);font-variant-numeric:tabular-nums}
.bdf-icons{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:6px}
.bdf-icon{min-height:44px;border-radius:12px;border:1.5px solid var(--s-line);background:var(--s-card);font-size:22px;cursor:pointer;padding:0}
.bdf-icon.on{border-color:#E25C86;background:var(--s-acc-soft)}
.bdf-lab{display:flex;flex-direction:column;gap:6px;font-size:13.5px;font-weight:700;color:var(--s-sub)}
.bdf-in{min-height:46px;border:1.5px solid var(--s-line);border-radius:14px;padding:0 14px;font:16px system-ui,'PingFang SC',sans-serif;color:var(--s-ink);background:var(--s-card)}
.bdf-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.bdf-ph{aspect-ratio:1;border-radius:12px;border:3px solid transparent;background:#E8DCE3 center/cover no-repeat;cursor:pointer;position:relative;padding:0}
.bdf-ph.on{border-color:#E25C86}
.bdf-ph span{position:absolute;top:6px;right:6px;min-width:24px;height:24px;border-radius:12px;background:#E25C86;color:#fff;font:800 13px/24px system-ui;text-align:center;padding:0 5px}
.bdf-ph:not(.on) span{display:none}
.bdf-mem{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.bdf-mem button{min-height:40px;border-radius:99px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.14);color:#fff;font:700 14px system-ui,'PingFang SC',sans-serif;padding:0 16px;cursor:pointer}
`;
    document.head.appendChild(st);
  }

  /* ── the film ── */
  let _bdf = null;          // { root, order, idx, real, openOn, opened, music, data }
  let _bdayPending = false; // it arrived while someone was typing — play when the sheet closes
  const _bdaySeenKey = (key) => `bday_seen_${key}_${_me()}`;
  function _bdaySeen(key) { try { return !!localStorage.getItem(_bdaySeenKey(key)); } catch (e) { return false; } }
  function _bdayMarkSeen(key) { try { localStorage.setItem(_bdaySeenKey(key), '1'); } catch (e) {} }

  // o: { who, from, age, data, real, openOn }
  //   real   — the birthday person's own showing: counts as seen, reports the opening
  //   data   — what was prepared (null → the app's own film only)
  function openBirthdayFilm(o) {
    if (_bdf || document.getElementById('bdf-root')) return;
    _bdfStyle(); _anvFont();
    try { if (typeof Music !== 'undefined') Music.prepareFilm(BDAY_SONG); } catch (e) {}
    document.getElementById('bdf-tab')?.remove(); document.getElementById('bdf-tip')?.remove();
    const esc = _escHtml, d = o.data || null;
    const letter = d ? String(d.letter || '').trim() : '';
    const coupon = d && d.couponTitle ? d : null;
    const photos = d ? (d.photos || []).filter(p => p && p.image).slice(0, 12) : [];
    const prepared = !!(letter || coupon || photos.length >= 3);
    const order = ['dark', 'wish', 'blow', 'name'];
    if (letter) order.push('letter');
    if (coupon) order.push('gift');
    if (photos.length >= 3) order.push('photos');
    order.push('end');
    const pet = _bdfPet(false), petC = _bdfPet(true);
    const stage = (cls) => pet ? `<div class="bdf-stage ${cls}">${pet}${_bdfCake()}</div>` : `<div class="bdf-stage bdf-cakeonly ${cls}">${_bdfCake()}</div>`;
    const petName = S.petSpecies ? (S.petName || '呆呆') : '';
    const root = document.createElement('div');
    root.id = 'bdf-root'; root.className = 'bdf-root';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '生日惊喜');
    root.innerHTML = `<canvas class="bdf-confetti"></canvas>
      <button type="button" class="bdf-x" data-dock aria-label="${o.real ? '收到旁边' : '关闭'}">✕</button>
      <section class="bdf-sc" data-s="dark"><div class="bdf-mid"><p class="bdf-cap">嘘……</p>${stage('bdf-walk')}</div>
        <div class="bdf-act"><p class="bdf-line">${prepared ? '有人偷偷给你准备了一点东西' : petName ? `${esc(petName)}给你端来了蛋糕` : '蜡烛已经点好了'}</p>
          <button type="button" class="bdf-p" data-go="wish">${prepared ? '看看是什么' : '许个愿吧'}</button>
          ${o.real ? '<button type="button" class="bdf-l" data-dock>稍后再看</button>' : ''}</div></section>
      <section class="bdf-sc" data-s="wish"><div class="bdf-mid"><div class="bdf-breath" aria-hidden="true">🙏</div><p class="bdf-big" style="font-size:38px">先闭上眼睛</p><p class="bdf-line" style="font-weight:500">许一个愿，不用说出来</p></div>
        <div class="bdf-act"><p class="bdf-hint">慢慢来，许好了再点</p><button type="button" class="bdf-p" data-go="blow">许好了</button></div></section>
      <section class="bdf-sc" data-s="blow"><div class="bdf-mid">${stage('')}</div>
        <div class="bdf-act"><div class="bdf-chev" aria-hidden="true">︿</div><p class="bdf-hint">往上滑，或者点下面，把蜡烛吹灭</p><button type="button" class="bdf-p" data-blow>吹蜡烛 🌬️</button></div></section>
      <section class="bdf-sc" data-s="name"><div class="bdf-mid"><p class="bdf-cap">今 天 的 主 角</p><p class="bdf-big">生日快乐</p><p class="bdf-name">${esc(o.who)}</p>
          <p class="bdf-line" style="font-weight:500;opacity:.85">${o.age > 0 ? `今天是你的第 ${o.age} 个生日 🎂` : '这一整天都是你的 🎂'}</p></div>
        <div class="bdf-act"><button type="button" class="bdf-p" data-next>继续</button></div></section>
      ${letter ? `<section class="bdf-sc" data-s="letter"><div class="bdf-mid" data-lettermid><p class="bdf-cap">${esc(o.from)} 写给你的信</p>
          <button type="button" class="bdf-env" data-env aria-label="拆开信"><div class="bdf-env-b"></div><div class="bdf-env-f"></div><div class="bdf-seal">${esc([...o.from][0] || '♥')}</div></button>
          <p class="bdf-hint" data-envhint>点信封拆开</p></div>
        <div class="bdf-act"><button type="button" class="bdf-p" data-next>收好了</button></div></section>` : ''}
      ${coupon ? `<section class="bdf-sc" data-s="gift"><div class="bdf-mid" data-giftmid><p class="bdf-cap">${esc(o.from)} 送你的</p>
          <button type="button" class="bdf-gift" data-gift aria-label="拆礼物">${_BDF_GIFT}</button><p class="bdf-hint" data-gifthint>点三下拆开</p></div>
        <div class="bdf-act"><button type="button" class="bdf-p" data-next>${o.real ? '收进背包' : '继续'}</button></div></section>` : ''}
      ${photos.length >= 3 ? `<section class="bdf-sc" data-s="photos"><div class="bdf-mid"><div class="bdf-heart" data-heart></div></div>
        <div class="bdf-act"><p class="bdf-hint">${esc(o.from)} 挑的 ${photos.length} 张</p><button type="button" class="bdf-p" data-next>继续</button></div></section>` : ''}
      <section class="bdf-sc" data-s="end"><div class="bdf-mid"><div class="bdf-stage bdf-bob${petC ? '' : ' bdf-cakeonly'}">${petC || _bdfCake()}</div><p class="bdf-big" style="font-size:38px">又长大一岁啦</p>
          <p class="bdf-line" style="font-weight:500;opacity:.85">${esc(o.from)}${petName ? ` 和${esc(petName)}` : ''}陪你过 💕</p></div>
        <div class="bdf-act">${o.real ? `<button type="button" class="bdf-p" data-reply>回一封信给 ${esc(o.from)}</button><button type="button" class="bdf-g" data-dock>收到旁边</button>`
                                       : '<button type="button" class="bdf-p" data-dock>关闭</button><button type="button" class="bdf-g" data-go="dark">再看一次</button>'}</div></section>`;
    document.body.appendChild(root);
    _bdf = { root, order, idx: 0, real: !!o.real, openOn: o.openOn || '', opened: false, music: false, letter, coupon, photos, o };
    if (o.real && o.openOn) _bdayMarkSeen(o.openOn);

    root.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || !_bdf) return;
      if (t.hasAttribute('data-dock')) return closeBirthdayFilm();
      if (t.hasAttribute('data-reply')) { closeBirthdayFilm(); return openComposeLetter(); }
      if (t.hasAttribute('data-blow')) return _bdfBlow();
      if (t.hasAttribute('data-env')) return _bdfOpenLetter(t);
      if (t.hasAttribute('data-gift')) return _bdfShakeGift(t);
      if (t.hasAttribute('data-next')) return _bdfGo(_bdf.order[_bdf.idx + 1]);
      if (t.dataset.go) return _bdfGo(t.dataset.go);
    });
    let y0 = null;
    const blowSc = root.querySelector('[data-s="blow"]');
    blowSc.addEventListener('pointerdown', (e) => { y0 = e.clientY; });
    blowSc.addEventListener('pointerup', (e) => { if (y0 != null && y0 - e.clientY > 30) _bdfBlow(); y0 = null; });
    _bdfGo('dark');
  }

  function _bdfGo(id) {
    const f = _bdf;
    if (!f || !f.order.includes(id)) return;
    f.idx = f.order.indexOf(id);
    f.root.classList.toggle('bdf-lit', f.idx >= 3);
    f.root.querySelectorAll('.bdf-sc').forEach(s => s.classList.toggle('bdf-on', s.dataset.s === id));
    if (id === 'dark') {
      const w = f.root.querySelector('.bdf-walk');
      if (w) { w.style.animation = 'none'; void w.offsetWidth; w.style.animation = ''; }
      f.root.querySelectorAll('.bdf-cdl').forEach(c => c.classList.remove('bdf-blown'));
      f.blown = false;
    }
    if (id === 'photos') _bdfHeart(f.root.querySelector('[data-heart]'), f.photos, f.o.who);
    // The opening is reported at the first thing the partner prepared — or at
    // the end when there was nothing — once, and only on the real showing.
    if (f.real && !f.opened && f.idx >= 4) {
      f.opened = true;
      Data.openSurprise(f.openOn).then(() => { delete _bdayCache[f.openOn]; renderBdayCard(); }).catch(() => {});
    }
  }

  function _bdfBlow() {
    const f = _bdf;
    if (!f || f.order[f.idx] !== 'blow' || f.blown) return;
    f.blown = true;
    // Sound has to start inside the tap itself (phones refuse it later).
    try { if (typeof Music !== 'undefined') { Music.startFilm(BDAY_SONG); f.music = true; } } catch (e) {}
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    f.root.querySelectorAll('[data-s="blow"] .bdf-cdl').forEach((c, i) => setTimeout(() => c.classList.add('bdf-blown'), reduce ? 0 : i * 260));
    setTimeout(() => {
      if (_bdf !== f) return;
      f.root.classList.add('bdf-lit');
      if (!reduce) _bdfConfetti(f.root.querySelector('.bdf-confetti'));
      try { navigator.vibrate && navigator.vibrate(30); } catch (e) {}
    }, reduce ? 0 : 900);
    setTimeout(() => { if (_bdf === f) _bdfGo('name'); }, reduce ? 400 : 2600);
  }

  function _bdfOpenLetter(btn) {
    const f = _bdf;
    if (!f || btn.classList.contains('bdf-opened')) return;
    btn.classList.add('bdf-opened');
    f.root.querySelector('[data-envhint]')?.remove();
    setTimeout(() => {
      if (_bdf !== f) return;
      btn.remove();
      const p = document.createElement('div');
      p.className = 'bdf-paper';
      p.innerHTML = `<div class="bdf-txt">${_escHtml(f.letter)}</div><div class="bdf-sig">—— ${_escHtml(f.o.from)}</div>`;
      f.root.querySelector('[data-lettermid]').appendChild(p);
    }, 650);
  }

  function _bdfShakeGift(btn) {
    const f = _bdf;
    if (!f || btn.classList.contains('bdf-opened')) return;
    const n = (+btn.dataset.n || 0) + 1;
    btn.dataset.n = n;
    const hint = f.root.querySelector('[data-gifthint]');
    if (n < 3) {
      btn.classList.remove('bdf-shake'); void btn.offsetWidth; btn.classList.add('bdf-shake');
      if (hint) hint.textContent = n === 1 ? '再点两下' : '最后一下';
      return;
    }
    btn.classList.add('bdf-opened');
    hint?.remove();
    setTimeout(() => {
      if (_bdf !== f) return;
      btn.remove();
      const c = f.coupon, t = document.createElement('div');
      t.className = 'bdf-ticket';
      t.innerHTML = `<span class="bdf-stamp">${_escHtml(c.couponIcon || '🎟️')}</span><div class="bdf-k">生 日 券</div><div class="bdf-t">${_escHtml(c.couponTitle)}</div>
        ${c.couponNote ? `<div class="bdf-n">${_escHtml(c.couponNote)}</div>` : ''}<div class="bdf-m"><span>${f.real ? '已放进你的背包' : '当天放进 TA 的背包'}</span><span>—— ${_escHtml(f.o.from)}</span></div>`;
      f.root.querySelector('[data-giftmid]').appendChild(t);
    }, 600);
  }

  // Photos around a heart, hand-placed and filled in order of what makes the
  // shape: the tip and both lobes first, then the sides, then the rest — so 3
  // photos already read as a heart and 12 close the outline. (Every k-th point
  // of a ring scattered 5 photos at random; evenly spaced points on the heart
  // curve crowd into its dip and cover the name in the middle.)
  const _BDF_HEART = [[.5, .99], [.27, .05], [.73, .05], [.05, .44], [.95, .44], [.5, .2], [.17, .66], [.83, .66], [.33, .84], [.67, .84], [.08, .2], [.92, .2]];
  function _bdfHeart(box, photos, who) {
    if (!box) return;
    const W = Math.min(box.parentElement.clientWidth || 320, 508), tile = Math.round(W * .165);
    const bh = Math.round(W * .9);
    box.style.height = bh + 'px';
    const n = photos.length;
    const spots = _BDF_HEART.slice(0, n);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.innerHTML = spots.map(([x, y], i) => {
      const url = String(photos[i].image).replace(/"/g, '%22');
      return `<div class="bdf-tile" style="width:${tile}px;height:${tile}px;left:${x * (W - tile)}px;top:${y * (bh - tile)}px;--r:${(i % 2 ? 1 : -1) * (3 + i % 3 * 2)}deg;background-image:url(&quot;${url}&quot;);animation-delay:${reduce ? 0 : i * .14}s"></div>`;
    }).join('') + `<div class="bdf-mid-t" style="top:${bh * .4}px"><p class="bdf-cap">这一年的</p><p class="bdf-name" style="font-size:44px">${_escHtml(who)}</p></div>`;
  }

  function _bdfConfetti(cv) {
    if (!cv) return;
    const W = cv.width = cv.clientWidth || innerWidth, H = cv.height = cv.clientHeight || innerHeight;
    const ctx = cv.getContext('2d'), cols = ['#FF9DB6', '#FFD36E', '#9FCFF2', '#B9A2F2', '#8FD6C2', '#FFFFFF'];
    const ps = Array.from({ length: 90 }, () => ({ x: W / 2 + (Math.random() - .5) * 70, y: H * .42, vx: (Math.random() - .5) * 10, vy: -Math.random() * 12 - 4,
      r: Math.random() * 6.28, vr: (Math.random() - .5) * .3, w: 5 + Math.random() * 5, h: 8 + Math.random() * 6, c: cols[Math.floor(Math.random() * cols.length)] }));
    const t0 = performance.now();
    (function frame(t) {
      const k = (t - t0) / 2600;
      ctx.clearRect(0, 0, W, H);
      if (k >= 1 || !document.body.contains(cv)) return;
      ps.forEach(p => { p.vy += .28; p.vx *= .992; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.globalAlpha = 1 - Math.max(0, k - .6) / .4; ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      requestAnimationFrame(frame);
    })(t0);
  }

  function closeBirthdayFilm() {
    const f = _bdf;
    if (!f) return;
    _bdf = null;
    if (f.music) { try { Music.endFilm(); } catch (e) {} }
    f.root.classList.add('bdf-out');
    setTimeout(() => f.root.remove(), 450);
    if (f.real) setTimeout(() => renderBdayTab(false, true), 480);
  }

  /* ── when it comes out ── */
  // Typing in a sheet or a modal must not be covered: wait, and glow the tab.
  function _bdayBusy() {
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    return !!document.querySelector('.modal-overlay.open, #anw-veil, #bdf-veil');
  }
  let _bdayRetry = null;
  async function maybeShowBirthday() {
    try {
      renderBdayTab();
      const mine = birthdaysToday().find(b => b.mine);
      if (!mine || _bdf) return;
      if (document.getElementById('anv-root')) return;          // the anniversary film first
      if (document.getElementById('start-page')) return;
      if (!document.getElementById('setup-overlay')?.classList.contains('hidden')) return;
      if (S.needsSetup || _bdaySeen(mine.key)) return;
      const data = await _bdayFetch(mine.key, 0).catch(() => null);
      if (!data || !data.day) {
        // A phone clock a few seconds ahead of the server asks just before
        // 00:00 there: try again shortly, for the first minute.
        const t = now(), sinceMidnight = t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds();
        clearTimeout(_bdayRetry);
        if (data && sinceMidnight < 60) _bdayRetry = setTimeout(maybeShowBirthday, 4000);
        return;
      }
      if (_bdf || _bdaySeen(mine.key)) return;
      if (_bdayBusy()) { _bdayPending = true; renderBdayTab(true); return; }
      _bdayPending = false;
      openBirthdayFilm({ who: mine.name, from: charDisplayName(_otherOf(mine.char)), age: mine.age, data: data.theirs, real: true, openOn: mine.key });
    } catch (e) { /* a decoration must never break the app */ }
  }
  // The tab, or the home tip: replay — after asking the server it is the day.
  async function openBirthdayFromTab() {
    const mine = birthdaysToday().find(b => b.mine);
    if (!mine || _bdf) return;
    const data = await _bdayFetch(mine.key, 0).catch(() => null);
    if (!data) { showToast('🎂 连上网络就能看'); return; }
    if (!data.day) { showToast('🎂 还没到哦，00:00 才开始'); return; }
    _bdayPending = false;
    openBirthdayFilm({ who: mine.name, from: charDisplayName(_otherOf(mine.char)), age: mine.age, data: data.theirs, real: true, openOn: mine.key });
  }
  // The partner watching what they prepared (before, or on the day).
  async function _bdfPreview(openOn, draft) {
    const soon = partnerBirthdaySoon(), today = birthdaysToday().find(b => !b.mine);
    const who = (today || soon) ? charDisplayName(_otherOf(_me())) : '';
    let data = draft || null;
    if (!data) { try { data = (await _bdayFetch(openOn)).mine; } catch (e) {} }
    if (!who || !data) return;
    const age = today ? today.age : soon ? soon.age : 0;
    openBirthdayFilm({ who, from: charDisplayName(_me()), age, data, real: false, openOn });
  }
  // A precise wake-up at 00:00 when tomorrow is my birthday (the minute tick
  // alone can be up to a minute late).
  let _bdayMidnight = null;
  function _bdayArmMidnight() {
    clearTimeout(_bdayMidnight);
    if (!_myBirthdayTomorrow()) return;
    const t = now(), mid = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0, 1);
    const ms = mid - t;
    if (ms > 0 && ms < 2 * 3600000) _bdayMidnight = setTimeout(() => { try { _clockTick(); } catch (e) {} }, ms);
  }

  /* ── the 🎂 tab on the screen edge ── */
  function _bdfTabPos() { try { return JSON.parse(localStorage.getItem('bdf_tab') || 'null') || { side: 'r', top: .5 }; } catch (e) { return { side: 'r', top: .5 }; } }
  // The nearest height to the one asked for that covers no SMALL control (a
  // button, a link, the nav, 月末结算). Big tappable cards are fine to overlap
  // by their edge — the tab only reaches 46px in, into their padding.
  function _bdfTabPlace(tab, wantTop) {
    const H = window.innerHeight, W = window.innerWidth, pos = _bdfTabPos();
    if (wantTop != null) pos.top = wantTop / H;
    const x0 = pos.side === 'r' ? W - 46 : 0, lo = 64, hi = Math.max(lo, H - 70 - 58);
    tab.style.pointerEvents = 'none';
    const blocks = [...document.querySelectorAll('button, a[href], input, select, textarea, [onclick], [role="button"], .bottom-nav')]
      .filter(el => el !== tab).map(el => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ el, r }) => r.width && r.height && r.right > x0 && r.left < x0 + 46 && (r.width < W * .6 || el.classList.contains('bottom-nav'))
        && (() => { const c = document.elementFromPoint(Math.min(W - 1, Math.max(0, r.left + r.width / 2)), Math.min(H - 1, Math.max(0, r.top + r.height / 2))); return c && (c === el || el.contains(c)); })())
      .map(b => b.r);
    tab.style.pointerEvents = '';
    const ok = (t) => !blocks.some(r => t < r.bottom + 6 && r.top - 6 < t + 58);
    const want = Math.min(hi, Math.max(lo, Math.round(pos.top * H)));
    let top = want;
    for (let dd = 0; dd <= hi - lo; dd += 4) {
      if (want + dd <= hi && ok(want + dd)) { top = want + dd; break; }
      if (want - dd >= lo && ok(want - dd)) { top = want - dd; break; }
    }
    tab.style.top = top + 'px';
    tab.style.left = x0 + 'px';
    tab.classList.toggle('bdf-left', pos.side === 'l');
    pos.top = top / H;
    try { localStorage.setItem('bdf_tab', JSON.stringify(pos)); } catch (e) {}
    return { top, side: pos.side };
  }
  function renderBdayTab(glow, tip) {
    const mine = birthdaysToday().find(b => b.mine);
    let tab = document.getElementById('bdf-tab');
    if (!mine || _bdf || !document.getElementById('setup-overlay')?.classList.contains('hidden') || document.getElementById('start-page')) {
      tab?.remove(); document.getElementById('bdf-tip')?.remove(); return;
    }
    _bdfStyle();
    if (!tab) {
      tab = document.createElement('button');
      tab.id = 'bdf-tab'; tab.type = 'button'; tab.className = 'bdf-tab';
      tab.setAttribute('aria-label', '生日惊喜，点一下再看一次');
      tab.textContent = '🎂';
      document.body.appendChild(tab);
      _bdfTabWire(tab);
    }
    if (glow !== undefined) tab.classList.toggle('bdf-glowing', !!glow || _bdayPending);
    const at = _bdfTabPlace(tab);
    if (tip) {
      let t = document.getElementById('bdf-tip');
      if (!t) { t = document.createElement('div'); t.id = 'bdf-tip'; t.className = 'bdf-tip'; document.body.appendChild(t); }
      t.textContent = '想再看就点我，挡到了就拖走';
      t.classList.remove('bdf-gone');
      t.style.top = (at.top + 12) + 'px';
      if (at.side === 'r') { t.style.left = ''; t.style.right = '56px'; } else { t.style.right = ''; t.style.left = '56px'; }
      setTimeout(() => t.classList.add('bdf-gone'), 4000);
    }
  }
  function _bdfTabWire(tab) {
    let drag = null;
    tab.addEventListener('pointerdown', (e) => {
      drag = { x0: e.clientX, y0: e.clientY, top: parseFloat(tab.style.top) || 0, moved: false };
      try { tab.setPointerCapture(e.pointerId); } catch (er) {}
    });
    tab.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      if (!drag.moved) { drag.moved = true; tab.classList.add('bdf-drag'); document.getElementById('bdf-tip')?.classList.add('bdf-gone'); }
      tab.style.left = Math.min(innerWidth - 46, Math.max(0, e.clientX - 23)) + 'px';
      tab.style.top = Math.min(innerHeight - 64, Math.max(8, drag.top + dy)) + 'px';
    });
    const up = (e) => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      tab.classList.remove('bdf-drag');
      if (!moved) { openBirthdayFromTab(); return; }
      const pos = _bdfTabPos();
      pos.side = e.clientX < innerWidth / 2 ? 'l' : 'r';
      try { localStorage.setItem('bdf_tab', JSON.stringify(pos)); } catch (er) {}
      _bdfTabPlace(tab, parseFloat(tab.style.top) || 0);
    };
    tab.addEventListener('pointerup', up);
    tab.addEventListener('pointercancel', up);
  }

  /* ── the home card ── */
  function _openBag() { showShop().then(() => { try { shopTabSwitch('bag'); } catch (e) {} }).catch(() => {}); }
  async function renderBdayCard() {
    try {
      let card = document.getElementById('bday-card');
      const anchor = document.getElementById('season-card');
      if (!card && anchor) { card = document.createElement('div'); card.id = 'bday-card'; card.className = 'hidden'; anchor.after(card); }
      if (!card) return;
      _bdfStyle();
      const esc = _escHtml;
      const show = (emoji, title, sub, onclick, glow) => {
        card.className = (onclick ? 'bdf-tap' : '') + (glow ? ' bdf-glowcard' : '');
        card.onclick = onclick || null;
        card.setAttribute('role', onclick ? 'button' : 'note');
        card.innerHTML = `<span class="sc-emoji">${emoji}</span><div class="sc-body"><div class="sc-title">${title}</div>${sub ? `<div class="sc-sub">${sub}</div>` : ''}</div>${onclick ? '<span class="bdf-go">›</span>' : ''}`;
      };
      const hide = () => { card.className = 'hidden'; card.onclick = null; };
      const today = birthdaysToday(), mine = today.find(b => b.mine), theirs = today.find(b => !b.mine);
      if (theirs) {
        const data = await _bdayFetch(theirs.key).catch(() => null);
        const m = data && data.mine;
        if (m && m.openedAt) {
          const t = new Date(m.openedAt);
          show('✉️', `${esc(theirs.name)} 拆开了你准备的惊喜 ✓`, `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')} 拆开的 · 点这里看 TA 看到的`, () => _bdfPreview(theirs.key), false);
        } else if (m) {
          show('✉️', '你准备的惊喜已经送到了', `${esc(theirs.name)} 还没拆开 · 点这里看 TA 会看到的`, () => _bdfPreview(theirs.key), false);
        } else {
          show('🎂', `今天是 ${esc(theirs.name)} 的生日`, '记得跟 TA 说生日快乐', null, false);
        }
        return;
      }
      if (mine) {
        const data = await _bdayFetch(mine.key).catch(() => null);
        const t = data && data.theirs;
        if (t && t.openedAt && t.couponTitle) show(esc(t.couponIcon || '🎟️'), `你有一张生日券：${esc(t.couponTitle)}`, '在背包里，随时可以用', _openBag, false);
        else hide();
        return;
      }
      const soon = partnerBirthdaySoon();
      if (soon) {
        const data = await _bdayFetch(soon.openOn).catch(() => null);
        const sealed = !!(data && data.mine);
        show('🎂', `${esc(soon.name)} 的生日还有 ${soon.inDays} 天`, sealed ? '惊喜已经封好 ✓ · 生日前都还能改' : '准备一个惊喜，只有你看得到这张卡片',
          () => openBirthdayPrep(), !sealed && soon.inDays <= 3);
        return;
      }
      const eve = _myBirthdayTomorrow();
      if (eve) {
        const data = await _bdayFetch(eve).catch(() => null);
        if (data && data.teaser) {
          const mins = Math.ceil((new Date(+eve.slice(0, 4), +eve.slice(5, 7) - 1, +eve.slice(8, 10)) - now()) / 60000);
          show('🎁', mins <= 60 ? `还有 ${mins} 分钟就能拆开` : '明天 00:00 拆开', '有人给你准备了一点东西', null, false);
          return;
        }
      }
      hide();
    } catch (e) { /* never break home */ }
  }

  /* ── 「我们的时光」: the ones you received, to watch again ── */
  async function renderBdayMemories() {
    try {
      const pg = document.getElementById('love-page');
      if (!pg) return;
      let card = document.getElementById('bdf-mem');
      let list = [];
      try { list = await Data.listSurprises(); } catch (e) {}
      if (!list || !list.length) { card?.remove(); return; }
      _bdfStyle();
      if (!card) {
        card = document.createElement('div');
        card.id = 'bdf-mem'; card.className = 'anw-card';
        const after = document.getElementById('anw-card') || pg.querySelector('.love-since-card');
        if (after) after.after(card); else pg.appendChild(card);
      }
      card.innerHTML = `<div class="anw-top"><span class="anw-ic">🎂</span><div><b>收到过的生日惊喜</b><small>点一下再看一次</small></div></div>
        <div class="bdf-mem">${list.map(r => `<button type="button" data-open="${r.openOn}">${+r.openOn.slice(0, 4)} 年 ▶</button>`).join('')}</div>`;
      card.onclick = async (e) => {
        const b = e.target.closest('[data-open]');
        if (!b) return;
        const openOn = b.dataset.open;
        let data = null;
        try { data = await Data.getSurprise(openOn); } catch (er) {}
        if (!data || !data.theirs) { showToast('暂时连不上，等会儿再试'); return; }
        const y = _bdayParse(_bdayOf(_me()))?.y || 0;
        openBirthdayFilm({ who: charDisplayName(_me()), from: charDisplayName(_otherOf(_me())), age: y ? +openOn.slice(0, 4) - y : 0, data: data.theirs, real: false, openOn });
      };
    } catch (e) {}
  }

  /* ── preparing: a sheet only the partner ever sees ── */
  let _prep = null;   // { soon, draft, sealed, moved, view, offline }
  function _prepDraftKey() { return 'bdf_draft_' + (_prep ? _prep.soon.openOn : ''); }
  function _prepKeepLocal() { try { localStorage.setItem(_prepDraftKey(), JSON.stringify(_prep.draft)); } catch (e) {} }
  // Keep the sheet above the on-screen keyboard: size the veil to the visual viewport.
  function _prepViewport() {
    const veil = document.getElementById('bdf-veil'), vv = window.visualViewport;
    if (!veil || !vv) return;
    veil.style.top = vv.offsetTop + 'px';
    veil.style.height = vv.height + 'px';
  }
  async function openBirthdayPrep() {
    const soon = partnerBirthdaySoon();
    if (!soon || document.getElementById('bdf-veil')) return;
    _bdfStyle(); _anvFont();
    const veil = document.createElement('div');
    veil.id = 'bdf-veil'; veil.className = 'bdf-veil';
    veil.innerHTML = `<div class="bdf-sheet" role="dialog" aria-modal="true" aria-label="准备生日惊喜"><div class="bdf-bar"></div><p class="bdf-sub">加载中…</p></div>`;
    veil.addEventListener('click', (e) => { if (e.target === veil) closeBirthdayPrep(); });
    document.body.appendChild(veil);
    if (window.visualViewport) { visualViewport.addEventListener('resize', _prepViewport); visualViewport.addEventListener('scroll', _prepViewport); }
    let data = null;
    try { data = await _bdayFetch(soon.openOn, 0); } catch (e) {}
    await _loadStatsSources().catch(() => {});
    if (!document.getElementById('bdf-veil')) return;
    const m = data && data.mine;
    let local = null;
    try { local = JSON.parse(localStorage.getItem('bdf_draft_' + soon.openOn) || 'null'); } catch (e) {}
    const blank = { letter: '', couponTitle: '', couponNote: '', couponIcon: BDAY_ICONS[0], photoIds: [], teaser: false };
    _prep = {
      soon, moved: (data && data.moved) || '', sealed: !!m, offline: !data, view: 'main',
      draft: m ? { letter: m.letter || '', couponTitle: m.couponTitle || '', couponNote: m.couponNote || '', couponIcon: m.couponIcon || BDAY_ICONS[0], photoIds: m.photoIds || [], teaser: !!m.teaser }
               : { ...blank, ...(local || {}) },
    };
    _prepRender();
  }
  function closeBirthdayPrep() {
    if (window.visualViewport) { visualViewport.removeEventListener('resize', _prepViewport); visualViewport.removeEventListener('scroll', _prepViewport); }
    document.getElementById('bdf-veil')?.remove();
    _prep = null;
    renderBdayCard();
    if (_bdayPending) setTimeout(maybeShowBirthday, 300);
  }
  const _prepHas = (d) => !!(String(d.letter || '').trim() || String(d.couponTitle || '').trim() || (d.photoIds || []).length);
  async function _prepSave(seal) {
    const p = _prep;
    if (!p) return false;
    _prepKeepLocal();
    try {
      await Data.saveSurprise({ openOn: p.soon.openOn, ...p.draft, moveFrom: p.moved || undefined });
      p.sealed = _prepHas(p.draft); p.moved = ''; p.offline = false;
      delete _bdayCache[p.soon.openOn];
      return true;
    } catch (e) {
      const msg = String(e && e.message || '');
      if (/409/.test(msg)) showToast('🎂 已经送出去了，改不了啦');
      else if (/400/.test(msg)) showToast('🎂 生日日期变了，关掉再打开一下');
      else showToast(seal ? '📶 没连上，内容先存在这台手机上，连上网再点一次「封好」' : '📶 没连上，先存在这台手机上');
      return false;
    }
  }
  function _prepRender() {
    const p = _prep, sheet = document.querySelector('#bdf-veil .bdf-sheet');
    if (!p || !sheet) return;
    const esc = _escHtml, d = p.draft, name = esc(p.soon.name);
    const md = `${p.soon.date.getMonth() + 1}月${p.soon.date.getDate()}日`;
    if (p.view === 'main') {
      const len = [...d.letter].length, n = d.photoIds.length;
      const mv = p.moved ? `${+p.moved.slice(5, 7)}月${+p.moved.slice(8, 10)}日` : '';
      sheet.innerHTML = `<div class="bdf-bar"></div>
        <h3 class="bdf-h">给 ${name} 的生日惊喜</h3>
        <p class="bdf-sub">${md} 00:00 一起打开。在那之前 ${name} 看不到任何东西，连你有没有准备都不知道。</p>
        <span class="bdf-chip">还有 ${p.soon.inDays} 天${p.sealed ? ' · 已封好 ✓' : ''}</span>
        ${p.moved ? `<div class="bdf-warn">⚠️ ${name} 的生日改过了。你给 ${mv} 封好的惊喜，下次「封好」时会挪到 ${md}。</div>` : ''}
        ${p.offline ? '<div class="bdf-warn">📶 现在连不上服务器，改动先存在这台手机上。</div>' : ''}
        <button type="button" class="bdf-item" data-view="letter"><span class="ic">✉️</span><span class="tx"><b>生日信</b><small>${len ? `已写 ${len} 字` : '写几句平时没说出口的话'}</small></span><span class="${len ? 'bdf-done' : 'bdf-more'}">${len ? '✓' : '›'}</span></button>
        <button type="button" class="bdf-item" data-view="coupon"><span class="ic">${esc(d.couponTitle ? (d.couponIcon || '🎟️') : '🎟️')}</span><span class="tx"><b>生日券</b><small>${d.couponTitle ? esc(d.couponTitle) : '一句承诺，生日当天放进 TA 的背包'}</small></span><span class="${d.couponTitle ? 'bdf-done' : 'bdf-more'}">${d.couponTitle ? '✓' : '›'}</span></button>
        <button type="button" class="bdf-item" data-view="photos"><span class="ic">📷</span><span class="tx"><b>这一年的照片</b><small>${n ? `已选 ${n} 张${n < 3 ? '，至少 3 张才会放' : ''}` : '挑 6–12 张，拼成一颗心'}</small></span><span class="${n >= 3 ? 'bdf-done' : 'bdf-more'}">${n >= 3 ? '✓' : '›'}</span></button>
        <button type="button" class="bdf-item" data-teaser role="switch" aria-checked="${d.teaser}"><span class="ic">🎁</span><span class="tx"><b>前一晚给 TA 一点期待</b><small>只露出一个盒子，看不到里面</small></span><span class="bdf-toggle${d.teaser ? ' on' : ''}"></span></button>
        <button type="button" class="bdf-sbtn s" data-preview ${_prepHas(d) ? '' : 'disabled'}>预览 ${name} 会看到的</button>
        <button type="button" class="bdf-sbtn p" data-seal ${_prepHas(d) ? '' : 'disabled'}>${p.sealed ? '改好了，重新封好 💌' : '封好 💌'}</button>
        <button type="button" class="bdf-close" data-close>关闭</button>`;
    } else if (p.view === 'letter') {
      sheet.innerHTML = `<div class="bdf-top"><button type="button" class="bdf-back" data-back aria-label="返回">‹</button><b>写给 ${name} 的信</b><span class="bdf-saved" data-saved></span></div>
        <textarea class="bdf-ta" data-letter maxlength="800" placeholder="${name}：\n生日快乐呀……">${esc(d.letter)}</textarea>
        <div class="bdf-foot"><span class="bdf-count" data-count>${[...d.letter].length} / 800</span><button type="button" class="bdf-sbtn p" data-done>完成</button></div>`;
    } else if (p.view === 'coupon') {
      sheet.innerHTML = `<div class="bdf-top"><button type="button" class="bdf-back" data-back aria-label="返回">‹</button><b>生日券</b></div>
        <p class="bdf-sub">写一句承诺。生日那天 ${name} 拆开礼物盒就会看到，券会自动放进 TA 的背包，跟别的奖励一样用。</p>
        <div class="bdf-icons">${BDAY_ICONS.map(i => `<button type="button" class="bdf-icon${i === d.couponIcon ? ' on' : ''}" data-icon="${i}" aria-label="图标 ${i}">${i}</button>`).join('')}</div>
        <label class="bdf-lab">写一句承诺<input class="bdf-in" data-ctitle maxlength="30" placeholder="例如：带你去看一次海" value="${esc(d.couponTitle)}"></label>
        <label class="bdf-lab">再补一句（可以不写）<input class="bdf-in" data-cnote maxlength="80" placeholder="例如：有效期：一辈子" value="${esc(d.couponNote)}"></label>
        <div class="bdf-foot">${d.couponTitle ? '<button type="button" class="bdf-sbtn s" data-cclear>不送券了</button>' : '<span></span>'}<button type="button" class="bdf-sbtn p" data-done>完成</button></div>`;
    } else if (p.view === 'photos') {
      const all = (S.photos || []).filter(x => x && x.image);
      sheet.innerHTML = `<div class="bdf-top"><button type="button" class="bdf-back" data-back aria-label="返回">‹</button><b>这一年的照片</b></div>
        ${all.length ? `<p class="bdf-sub">按点的顺序拼成一颗心，最多 12 张。</p>
          <div class="bdf-grid">${all.map(x => { const i = d.photoIds.indexOf(x.id);
            return `<button type="button" class="bdf-ph${i >= 0 ? ' on' : ''}" data-pid="${esc(String(x.id))}" aria-pressed="${i >= 0}" aria-label="${esc(x.caption || x.date || '照片')}" style="background-image:url(&quot;${String(x.image).replace(/"/g, '%22')}&quot;)"><span>${i >= 0 ? i + 1 : ''}</span></button>`; }).join('')}</div>`
          : '<p class="bdf-sub">相册里还没有照片。先去「我们的时光」加几张，再回来挑。</p>'}
        <div class="bdf-foot"><span class="bdf-count" data-count>已选 ${d.photoIds.length} / 12</span><button type="button" class="bdf-sbtn p" data-done>完成</button></div>`;
    }
    _prepWire(sheet);
  }
  // Rotating or resizing moves the title and the buttons: measure again.
  let _bdfResize = null;
  window.addEventListener('resize', () => {
    clearTimeout(_bdfResize);
    _bdfResize = setTimeout(() => {
      if (document.documentElement.dataset.festival === 'bday') {
        document.querySelector('.sky-bg .home-fest-layer')?.remove();
        try { applyTheme(); } catch (e) {}
      }
      const tab = document.getElementById('bdf-tab');
      if (tab) _bdfTabPlace(tab);
    }, 250);
  });
  function _prepWire(sheet) {
    const p = _prep, d = p.draft;
    sheet.onclick = async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.view) { p.view = t.dataset.view; _prepRender(); return; }
      if (t.hasAttribute('data-close')) return closeBirthdayPrep();
      if (t.hasAttribute('data-back')) { p.view = 'main'; _prepKeepLocal(); _prepRender(); return; }
      if (t.hasAttribute('data-teaser')) { d.teaser = !d.teaser; if (p.sealed) await _prepSave(false); else _prepKeepLocal(); _prepRender(); return; }
      if (t.hasAttribute('data-preview')) { _prepKeepLocal(); return _bdfPreview(p.soon.openOn, { ...d, photos: (S.photos || []).filter(x => d.photoIds.includes(x.id)).sort((a, b) => d.photoIds.indexOf(a.id) - d.photoIds.indexOf(b.id)) }); }
      if (t.hasAttribute('data-seal')) {
        t.disabled = true;
        const ok = await _prepSave(true);
        if (ok) { showToast(`💌 封好了，${p.soon.date.getMonth() + 1}月${p.soon.date.getDate()}日 00:00 送到 ${p.soon.name} 那里`); closeBirthdayPrep(); }
        else if (document.body.contains(t)) t.disabled = false;
        return;
      }
      if (t.dataset.icon) { d.couponIcon = t.dataset.icon; sheet.querySelectorAll('[data-icon]').forEach(b => b.classList.toggle('on', b === t)); return; }
      if (t.hasAttribute('data-cclear')) { d.couponTitle = ''; d.couponNote = ''; await _prepSave(false); p.view = 'main'; _prepRender(); return; }
      if (t.dataset.pid) {
        const id = t.dataset.pid, i = d.photoIds.indexOf(id);
        if (i >= 0) d.photoIds.splice(i, 1);
        else if (d.photoIds.length < 12) d.photoIds.push(id);
        else { showToast('最多 12 张'); return; }
        sheet.querySelectorAll('[data-pid]').forEach(b => { const k = d.photoIds.indexOf(b.dataset.pid); b.classList.toggle('on', k >= 0); b.setAttribute('aria-pressed', k >= 0); b.querySelector('span').textContent = k >= 0 ? k + 1 : ''; });
        const c = sheet.querySelector('[data-count]'); if (c) c.textContent = `已选 ${d.photoIds.length} / 12`;
        return;
      }
      if (t.hasAttribute('data-done')) {
        t.disabled = true;
        await _prepSave(false);
        p.view = 'main'; _prepRender();
      }
    };
    const ta = sheet.querySelector('[data-letter]');
    if (ta) {
      let timer = null;
      ta.addEventListener('input', () => {
        d.letter = ta.value;
        const c = sheet.querySelector('[data-count]'); if (c) c.textContent = `${[...ta.value].length} / 800`;
        clearTimeout(timer);
        timer = setTimeout(() => { _prepKeepLocal(); const s = sheet.querySelector('[data-saved]'); if (s) s.textContent = '草稿已保存'; }, 600);
      });
      setTimeout(() => { try { ta.focus({ preventScroll: true }); } catch (e) {} }, 60);
    }
    const ti = sheet.querySelector('[data-ctitle]'), no = sheet.querySelector('[data-cnote]');
    if (ti) ti.addEventListener('input', () => { d.couponTitle = ti.value; });
    if (no) no.addEventListener('input', () => { d.couponNote = no.value; });
  }

  /* ══════════════ 恋爱小窝 · 宠物养成 (Phase 1) ══════════════
     Level and mood are DERIVED from the couple's real activity, never stored
     — same approach as the badges, so they can't drift out of sync and there
     is nothing to migrate. Only the couple's own choices (name, species,
     future furniture) persist, and those ride along on the existing
     u_love_config row so this feature needs no new SN table. */

  const PET_SPECIES = {
    dog:   { key:'dog',   label:'小狗', emoji:'🐶', tone:'pet',
             body:'#FFFFFF', shade:'#DCDCDC', accent:'#5B9BD5', ear:'floppy' },
    cat:   { key:'cat',   label:'小猫', emoji:'🐱', tone:'pet',
             body:'#FFE2C4', shade:'#EFC7A2', accent:'#FF9A62', ear:'pointy' },
    bunny: { key:'bunny', label:'小兔', emoji:'🐰', tone:'pet',
             body:'#FFF2F6', shade:'#F2D6E1', accent:'#FF8FA0', ear:'long' },
    baby:  { key:'baby',  label:'宝宝', emoji:'👶', tone:'baby',
             body:'#FFE7D3', shade:'#F2CDB2', accent:'#C9B1FF', ear:'none' },
  };

  // EXP is expressed in the couple's own currency — points they've banked
  // together plus a bonus for the "slow" acts (letters, photos, settling).
  // Using banked POINTS (not entry counts) keeps it stable across settlement,
  // when entries are archived out of /entries into month totals.
  const PET_STAGES = [
    { lv:1, name:'蛋蛋期', min:0,    scale:0.74 },
    { lv:2, name:'幼崽期', min:300,  scale:0.82 },
    { lv:3, name:'成长期', min:1000, scale:0.92 },
    { lv:4, name:'活泼期', min:2500, scale:1.02 },
    { lv:5, name:'圆满期', min:6000, scale:1.12 },
  ];

  // Raw lifetime activity score for the couple. This counts everything they
  // have EVER done, so it is only meaningful to the pet as a difference
  // against the snapshot taken when the pet was adopted (see petExp).
  function petExpDerived() {
    const hist    = S.historyRecords || [];
    const letters = (S.letters || []).length;
    const photos  = (S.photos  || []).length;
    // 结算月数 ×100 (PET_GAME_DESIGN.md) — distinct months, so a small 补记
    // round for a month already settled doesn't mint another 100 EXP.
    const months  = new Set(hist.map(r => r.month)).size;
    // 我们的家: every flower the two of you have picked. It only grows (game-save refuses a save that
    // lowers it), and it is part of the number petBase snapshots, so re-adopting rebases it too (§4.5).
    const flowers = Math.max(0, +((S.homeSave && S.homeSave.picked) || 0));
    // 🪙 the coins the two of you won in the games: 2 EXP each, so the wallet (EXP / 2) gets every one; they only grow too
    const games = gameCoinsAll();
    return petPoints() + letters * EXP_W.letter + photos * EXP_W.photo + months * EXP_W.month + flowers * EXP_W.flower + games * EXP_W.game;
  }
  // what each thing is worth in pet EXP (a 小窝币 is 2 EXP; a point earned is 1) — the coin guide reads these too, so its
  // numbers can never say something the wallet doesn't do
  const EXP_W = { letter: 30, photo: 20, month: 100, flower: 20, game: 2 };

  // The pet always starts at 0 and grows only from what you do AFTER adopting
  // it — otherwise a couple with months of history would adopt an egg that
  // instantly hatched to max level, skipping the whole point of raising it.
  // petBase is the raw score snapshotted at adoption; EXP is the growth since.
  //
  // A pet must also NEVER shrink, hence the stored high-water floor. Two things
  // could otherwise pull the raw score down:
  //   1. Punishment-mode months archive a NEGATIVE total, so that month's
  //      positive earnings aren't recoverable from history.
  //   2. Deleting an old letter/photo would claw back its EXP.
  // The stored value only ever moves up, so neither can un-grow the pet.
  function petExpSinceAdoption() {
    return Math.max(0, petExpDerived() - (S.petBase || 0));
  }

  function petExp() {
    return Math.max(petExpSinceAdoption(), S.petExpStored || 0);
  }

  // Persist a new high-water mark in the background; never blocks the UI and
  // a failed write just means we recompute the same number next time.
  function _syncPetExp() {
    if (!S.petSpecies) return;              // nothing adopted yet
    const d = petExpSinceAdoption();
    if (d > (S.petExpStored || 0)) {
      S.petExpStored = d;
      // with the base it was counted from: a phone still holding the pet from before a re-adoption is ignored
      Data.saveConfig({ petExp: d, expBase: S.petBase || 0 }).catch(() => {});
    }
  }

  // Takes the EXP as an argument (defaulting to the live value) so stage
  // boundaries can be exercised directly instead of by seeding a whole couple.
  // Outfit geometry is shared between the pet and the shop tile: the shop used
  // to render outfits as a blank grey box (they have no `art` emoji and no
  // colour swatch), so you could not tell 派对帽 from 小红围巾 except by name.
  function outfitArtFor(draw, headTop, headY, headR) {
    return {
      // 生日 crown — worn ON TOP of whatever the couple dressed the pet in
      crown: `<path d="M ${60-15} ${headTop+5} L ${60-13} ${headTop-12} L ${60-5.5} ${headTop-3} L 60 ${headTop-16} L ${60+5.5} ${headTop-3} L ${60+13} ${headTop-12} L ${60+15} ${headTop+5} Z"
                    fill="#FFD24A" stroke="#C8961C" stroke-width="1.6" stroke-linejoin="round"/>
              <circle cx="${60-13}" cy="${headTop-13}" r="2.2" fill="#FF7A9A"/><circle cx="60" cy="${headTop-17}" r="2.4" fill="#8FD6C2"/>
              <circle cx="${60+13}" cy="${headTop-13}" r="2.2" fill="#FF7A9A"/>
              <rect x="${60-14}" y="${headTop+1.5}" width="28" height="3.6" rx="1.8" fill="#F3B93A"/>`,
      partyHat: `<path d="M ${60-13} ${headTop+4} L 60 ${headTop-26} L ${60+13} ${headTop+4} Z"
                       fill="#FF8FA0" stroke="#E0687E" stroke-width="1.5" stroke-linejoin="round"/>
                 <circle cx="60" cy="${headTop-28}" r="4.5" fill="#FFD24A"/>`,
      redScarf: `<path d="M ${60-16} ${headY+headR*0.74} q 16 11 32 0 l 4 9 q -20 12 -40 0 z" fill="#E8556B"/>
                 <path d="M ${60+11} ${headY+headR*0.82+6} l 10 15 l -9 3 l -6 -14 z" fill="#E8556B"/>`,
      // 万圣节: a soft purple hat whose tip flops over — a stiff cone read as
      // a dunce cap. Brim drawn last so it sits ON the head, not behind it.
      witchHat: `<path d="M ${60-12} ${headTop+3} Q ${60-7} ${headTop-13} ${60+1} ${headTop-22}
                       Q ${60+7} ${headTop-29} ${60+15} ${headTop-24} Q ${60+8} ${headTop-21} ${60+6} ${headTop-13}
                       L ${60+12} ${headTop+3} Z" fill="#7B5DB4" stroke="#4A3478" stroke-width="1.5" stroke-linejoin="round"/>
                 <path d="M ${60-11} ${headTop-1} Q 60 ${headTop+2.5} ${60+11} ${headTop-1}" stroke="#F5A23C" stroke-width="3.4" fill="none"/>
                 <path d="M ${60-2} ${headTop-12} l 1.4 2.8 3 .4 -2.2 2.1 .5 3 -2.7-1.4 -2.7 1.4 .5-3 -2.2-2.1 3-.4z" fill="#FFD24A"/>
                 <ellipse cx="60" cy="${headTop+4}" rx="21" ry="4.6" fill="#6B4FA0" stroke="#4A3478" stroke-width="1.5"/>`,
    }[draw] || '';
  }

  // What a shop tile shows. Every category must preview something real:
  // an emoji for furniture, the actual gradient for wallpaper, an opaque
  // sample for floors (their tones are semi-transparent and washed out when
  // painted straight onto the card), and a little head modelling the outfit.
  function decorArtHtml(it) {
    if (it.svg) return `<div class="decor-art">${it.svg}</div>`;
    if (it.art) return `<div class="decor-art">${it.art}</div>`;

    if (it.draw) {                                   // 穿戴 — model it on a head
      const headY = 46, headR = 22, headTop = headY - headR * 0.92;
      return `<div class="decor-art"><svg class="decor-model" viewBox="0 8 120 92">
        <ellipse cx="60" cy="${headY}" rx="${headR}" ry="${headR*0.92}"
                 fill="#FFF3E4" stroke="#D9B48F" stroke-width="2"/>
        <ellipse cx="${60-8}" cy="${headY+1}" rx="2.6" ry="2.9" fill="#2A2A2A"/>
        <ellipse cx="${60+8}" cy="${headY+1}" rx="2.6" ry="2.9" fill="#2A2A2A"/>
        <path d="M ${60-4} ${headY+9} q 4 3.5 8 0" stroke="#2A2A2A" stroke-width="1.6"
              fill="none" stroke-linecap="round"/>
        ${outfitArtFor(it.draw, headTop, headY, headR)}
      </svg></div>`;
    }

    if (it.wall) return `<div class="decor-swatch"
      style="background:linear-gradient(160deg, ${it.wall[0]}, ${it.wall[1]})"></div>`;

    if (it.tone) return `<div class="decor-swatch"
      style="background:linear-gradient(160deg, ${it.tone[0]}, ${it.tone[1]}), #E7D9C6"></div>`;

    return `<div class="decor-swatch" style="background:#DDD"></div>`;
  }

  function petStageInfo(expIn) {
    const exp = (expIn === undefined) ? petExp() : expIn;
    let idx = 0;
    for (let i = 0; i < PET_STAGES.length; i++) if (exp >= PET_STAGES[i].min) idx = i;
    const cur  = PET_STAGES[idx];
    const next = PET_STAGES[idx + 1] || null;
    // Grow smoothly inside a stage, then pop to the next artwork at the
    // boundary — "a little bigger every day" without needing new art per day.
    const spanFrom = cur.min;
    const spanTo   = next ? next.min : cur.min + 1;
    const prog     = next ? Math.min(1, (exp - spanFrom) / (spanTo - spanFrom)) : 1;
    const scale    = next ? cur.scale + (next.scale - cur.scale) * prog : cur.scale;
    return {
      exp, idx, stage: cur, next,
      pct: next ? Math.round(prog * 100) : 100,
      toNext: next ? Math.max(0, next.min - exp) : 0,
      scale,
    };
  }

  // Mood reflects the last few days only, so it naturally decays when you go
  // quiet and recovers the moment you come back — no stored counter, no
  // nightly job, and it can never get stuck.
  function petMood() {
    const since = new Date(now().getTime() - 3 * 86400000);
    const sinceStr = todayStr(since);
    const recent = (S.entries || []).filter(e => (e.date || '') >= sinceStr);
    const recentLetters = (S.letters || []).filter(l => (l.date || '').slice(0,10) >= sinceStr).length;
    const recentPhotos  = (S.photos  || []).filter(p => (p.date  || '') >= sinceStr).length;

    // Low baseline on purpose: with no activity at all the pet must fall into
    // 🥺 想你们了, because that sad state IS the come-back-and-open-the-app
    // nudge. A higher floor made it unreachable and killed the mechanic.
    let m = 15;
    recent.forEach(e => {
      const pts = parseInt(e.pts) || 0;
      if (e.catName === CHECKIN_CAT)      m += 12;
      else if (isPurchaseEntry(e))        m += 0;
      else if (pts > 0)                   m += 6;
      else                                m -= 10;
    });
    m += recentLetters * 18 + recentPhotos * 12;

    // A 月末结算 archives every entry out of /entries, so without this the pet
    // would turn sad the instant a month is settled — even though the couple
    // had just been active. A recent settlement is itself activity.
    const lastSettle = (S.historyRecords || [])
      .map(r => r.settledAt).filter(Boolean).sort().pop();
    if (lastSettle && String(lastSettle).slice(0, 10) >= sinceStr) m += 30;

    return Math.max(0, Math.min(100, Math.round(m)));
  }

  function petMoodFace(m) {
    if (m >= 80) return { emoji:'🤩', label:'超开心', cls:'happy' };
    if (m >= 50) return { emoji:'🙂', label:'开心',   cls:'good'  };
    if (m >= 20) return { emoji:'😐', label:'一般',   cls:'meh'   };
    return           { emoji:'🥺', label:'想你们了', cls:'sad'   };
  }

  const petSpecies = () => PET_SPECIES[S.petSpecies] || PET_SPECIES.dog;
  const petName    = () => S.petName || petSpecies().label;
  // the pet's room is the pet's: 「呆呆的小窝」 (2026-11-30: 「need to be more indicate specific like that is the room for 呆呆」)
  const nestName   = () => S.petSpecies ? `${petName()}的小窝` : '小窝';

  function petSpeech() {
    const sp = petSpecies();
    const who = sp.tone === 'baby' ? '爸爸妈妈' : '主人';
    const st = petStageInfo();
    const m  = petMood();
    const pool = [];
    if (m >= 80) pool.push(`今天也好幸福呀～`, `${who}最好了！`, `我最喜欢你们两个 💕`);
    else if (m >= 50) pool.push(`今天过得怎么样？`, `${who}回来啦～`, `陪我玩一会儿好不好`);
    else if (m >= 20) pool.push(`有点无聊…`, `${who}最近好忙哦`, `想要抱抱`);
    else pool.push(`好久没人陪我了…`, `${who}去哪了呀 🥺`, `我一个人有点孤单`);
    if (st.next && st.pct >= 80) pool.push(`我感觉…我快要长大了！`);
    if (st.idx === 0) pool.push(`（蛋壳里传来动静…）`);
    if (checkinDatesFor('char1').has(todayStr()) && checkinDatesFor('char2').has(todayStr()))
      pool.push(`今天你们都来看我了，好开心！`);
    // Festival lines are the cheapest way to make the pet feel like it lives
    // in the same world you do — but only half the time, or they get stale.
    const th = currentTheme();
    if (th && th.speech && th.speech.length && Math.random() < 0.5) {
      return th.speech[Math.floor(Math.random() * th.speech.length)];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ══════════════ 恋爱小窝 · 装修 (Phase 2) ══════════════
     Catalog lives in code, not the database: prices and seasonal stock then
     change with a git push instead of a ServiceNow edit. `ratio` is size
     relative to the pet's height (see CLAUDE.md §7) — never hardcode px.
     `free: true` items are the room you already had, so nothing disappears
     the day decorating ships. */
  // ── furniture art ────────────────────────────────────────────────────
  // Hand-drawn SVG rather than emoji. Emoji render differently on every
  // platform, can't follow the theme, and sat next to the pet's own vector
  // art looking like a sticker sheet. Every piece shares one language: a soft
  // fill, a darker outline of the same hue, one white highlight, and a
  // 0 0 100 100 viewBox so the existing `ratio` sizing keeps working. `art`
  // stays on each item as the fallback if an SVG is ever missing.
  const _ds = (inner) => `<svg class="decor-svg" viewBox="0 0 100 100">${inner}</svg>`;
  const _hi = (x, y, rx, ry) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" opacity="0.28"/>`;
  // A small bat, drawn once and reused (garland, keepsake). Wings spread,
  // scalloped trailing edge, two amber eyes so it reads cute, not creepy.
  // Dusky purple rather than black: a near-black bat vanished on the night
  // room (checked on the art sheet), and this one reads on both themes.
  const _bat = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M0 -1C-3 -6 -9 -8 -15 -5C-13 -2 -12.5 1 -11 3.5C-9 2 -7 2 -6 4.5C-4.5 2.5 -2 2.5 0 4.5C2 2.5 4.5 2.5 6 4.5C7 2 9 2 11 3.5C12.5 1 13 -2 15 -5C9 -8 3 -6 0 -1Z" fill="#6A5A86" stroke="#382C4C" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M-2.8 -2.2L-2.3 -6.4L-0.5 -3.3ZM2.8 -2.2L2.3 -6.4L0.5 -3.3Z" fill="#6A5A86" stroke="#382C4C" stroke-width="1" stroke-linejoin="round"/>
    <ellipse cx="0" cy="0.6" rx="3.4" ry="4.4" fill="#7A6A96" stroke="#382C4C" stroke-width="1.2"/>
    <circle cx="-1.3" cy="-0.3" r="0.85" fill="#FFD24A"/><circle cx="1.3" cy="-0.3" r="0.85" fill="#FFD24A"/></g>`;
  // 周年相框 — one a year, drawn by one function so the row on the wall stays
  // one family: the same gold frame and heart, a new ribbon colour and the
  // number. The digits are stroked paths, not <text>: a font is whatever the
  // phone has, and a path is the same everywhere (§7.1).
  const _ANNIV_DIGIT = {
    2: 'M-5.6 -4.4C-5.6 -7.5 -3.2 -9.2 0 -9.2C3.3 -9.2 5.7 -7.2 5.7 -4.3C5.7 -1.5 3.6 0.5 0.8 2.9L-6 8.8H6.2',
    3: 'M-5.6 -6.9C-4.2 -8.5 -2.3 -9.2 0 -9.2C3.4 -9.2 5.5 -7.4 5.5 -4.9C5.5 -2.3 3.3 -0.7 0 -0.7C3.7 -0.7 6.1 1.2 6.1 4.3C6.1 7.3 3.5 9.2 0 9.2C-2.5 9.2 -4.5 8.4 -5.9 6.6',
    4: 'M3.4 9.2V-9.2L-6.4 3.8H6.8',
  };
  const _ANNIV_TINT = {          // ribbon · its outline · the mat behind the heart
    2: ['#FF93B4', '#C85C82', '#FFF0F4'],
    3: ['#B9A0F2', '#7D61C4', '#F5F0FF'],
    4: ['#86D5BF', '#409B82', '#EEFAF6'],
  };
  const _annivFrame = (n) => { const [rb, ri, mat] = _ANNIV_TINT[n]; return _ds(`
    <rect x="14" y="17" width="72" height="73" rx="9" fill="#E9BE5A" stroke="#A8781F" stroke-width="3"/>
    <rect x="21" y="24" width="58" height="59" rx="4" fill="${mat}" stroke="#C9963A" stroke-width="1.8"/>
    <path d="M27 31l1.3 3 3 1.3-3 1.3-1.3 3-1.3-3-3-1.3 3-1.3z" fill="#F2C14E"/>
    <path d="M73 70l1.1 2.5 2.5 1.1-2.5 1.1-1.1 2.5-1.1-2.5-2.5-1.1 2.5-1.1z" fill="#F2C14E"/>
    <path d="M50 76C38 68 29.5 60 29.5 50.5C29.5 44 34.5 39.5 40.5 39.5C45 39.5 48.2 42 50 45.5C51.8 42 55 39.5 59.5 39.5C65.5 39.5 70.5 44 70.5 50.5C70.5 60 62 68 50 76Z" fill="#FF7A9A" stroke="#D34F73" stroke-width="2.4" stroke-linejoin="round"/>
    ${_hi(38.5, 46, 4.5, 2.6)}
    <path d="${_ANNIV_DIGIT[n]}" transform="translate(50 57)" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M50 18C45 10 36 9.5 37 16.5C38 22 45.5 21 50 18ZM50 18C55 10 64 9.5 63 16.5C62 22 54.5 21 50 18Z" fill="${rb}" stroke="${ri}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M48.5 20L44 28.5L47.5 27.6L48.8 30.6ZM51.5 20L56 28.5L52.5 27.6L51.2 30.6Z" fill="${rb}" stroke="${ri}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="50" cy="18.5" r="3.6" fill="${rb}" stroke="${ri}" stroke-width="2"/>`); };

  const DECOR = {
    // ── floor furniture ──
    plant_pot:  { k:'aa', name:'绿植',       art:'🪴', slot:'floor', ratio:0.66, price:0,  free:true,
                   svg:_ds(`<path d="M32 60h36l-4 29a5 5 0 0 1-5 4H41a5 5 0 0 1-5-4z" fill="#CE8355" stroke="#96562F" stroke-width="2.6" stroke-linejoin="round"/> <rect x="28" y="52" width="44" height="11" rx="4.5" fill="#E09765" stroke="#96562F" stroke-width="2.6"/> <ellipse cx="38" cy="38" rx="12" ry="16" transform="rotate(-24 38 38)" fill="#72C176" stroke="#3C8354" stroke-width="2.4"/> <ellipse cx="62" cy="36" rx="11" ry="15" transform="rotate(22 62 36)" fill="#86D08A" stroke="#3C8354" stroke-width="2.4"/> <ellipse cx="50" cy="26" rx="10" ry="14" fill="#7ECA82" stroke="#3C8354" stroke-width="2.4"/> <path d="M50 52V30" stroke="#3C8354" stroke-width="2.4" stroke-linecap="round"/>${_hi(40,68,7,4)}`) },
    sofa_blue:  { k:'ab', name:'蓝色沙发',   art:'🛋️', slot:'floor', ratio:0.82, price:0,  free:true,
                   svg:_ds(`<rect x="14" y="46" width="72" height="30" rx="10" fill="#7FB3DC" stroke="#4B7EA8" stroke-width="2.6"/> <rect x="10" y="52" width="16" height="26" rx="7" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="2.6"/> <rect x="74" y="52" width="16" height="26" rx="7" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="2.6"/> <rect x="26" y="56" width="24" height="16" rx="5" fill="#B3D8F2" stroke="#4B7EA8" stroke-width="2.2"/> <rect x="52" y="56" width="24" height="16" rx="5" fill="#B3D8F2" stroke="#4B7EA8" stroke-width="2.2"/> <path d="M20 78v8M80 78v8" stroke="#4B7EA8" stroke-width="4" stroke-linecap="round"/>${_hi(36,52,12,3.5)}`) },
    bed_pink:   { k:'ac', name:'粉色小床',   art:'🛏️', slot:'floor', ratio:0.90, price:80,
                   svg:_ds(`<rect x="9" y="32" width="17" height="50" rx="7" fill="#F2B9CC" stroke="#C4738F" stroke-width="2.6"/> <rect x="26" y="76" width="9" height="12" rx="3" fill="#E3A3BA" stroke="#C4738F" stroke-width="2.2"/> <rect x="14" y="58" width="76" height="20" rx="7" fill="#FFF3F7" stroke="#C4738F" stroke-width="2.6"/> <path d="M48 56h36a7 7 0 0 1 7 7v9a6 6 0 0 1-6 6H48z" fill="#F5A9C4" stroke="#C4738F" stroke-width="2.6" stroke-linejoin="round"/> <path d="M48 62h43" stroke="#DE8DAE" stroke-width="2.2" stroke-linecap="round"/> <rect x="21" y="49" width="25" height="14" rx="6" fill="#fff" stroke="#C4738F" stroke-width="2.4"/> <path d="M20 78v9M85 78v9" stroke="#C4738F" stroke-width="4.5" stroke-linecap="round"/>`) },
    table_wood: { k:'ad', name:'木餐桌',     art:'🪑', slot:'floor', ratio:0.62, price:45,
                   svg:_ds(`<ellipse cx="50" cy="46" rx="38" ry="10" fill="#D2A06B" stroke="#94663A" stroke-width="2.6"/> <path d="M12 46v4a38 10 0 0 0 76 0v-4" fill="#B8854F" stroke="#94663A" stroke-width="2.6" stroke-linejoin="round"/> <path d="M50 56v22" stroke="#94663A" stroke-width="6" stroke-linecap="round"/> <path d="M32 88h36" stroke="#94663A" stroke-width="6" stroke-linecap="round"/>${_hi(40,43,14,3.5)}`) },
    lamp_floor: { k:'ae', name:'落地灯',     art:'🕯️', slot:'floor', ratio:0.70, price:40,
                   svg:_ds(`<path d="M34 20h32l8 26H26z" fill="#F6D98E" stroke="#C29A45" stroke-width="2.6" stroke-linejoin="round"/> <ellipse cx="50" cy="52" rx="16" ry="5" fill="#FFF0BF" opacity="0.75"/> <path d="M50 46v36" stroke="#8A7B6B" stroke-width="4.5" stroke-linecap="round"/> <ellipse cx="50" cy="86" rx="17" ry="6" fill="#A99684" stroke="#7B6957" stroke-width="2.4"/>${_hi(44,30,6,7)}`) },
    fishtank:   { k:'af', name:'小鱼缸',     art:'🐠', slot:'floor', ratio:0.55, price:55,
                   svg:_ds(`<rect x="16" y="34" width="68" height="48" rx="8" fill="#BFE6F2" stroke="#5C93A8" stroke-width="2.8"/> <path d="M18 52h64v26a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6z" fill="#7FCBE3" opacity="0.85"/> <ellipse cx="42" cy="64" rx="9" ry="6" fill="#FF9F5B" stroke="#D2703A" stroke-width="1.8"/> <path d="M51 64l8-5v10z" fill="#FF9F5B" stroke="#D2703A" stroke-width="1.8" stroke-linejoin="round"/> <circle cx="39" cy="62" r="1.6" fill="#3A2A22"/> <circle cx="64" cy="46" r="3" fill="#fff" opacity="0.7"/> <circle cx="70" cy="56" r="2" fill="#fff" opacity="0.55"/>${_hi(28,42,7,4)}`) },
    // ── 呆呆's own things (2026-11-30, the 小窝 / 我们的家 split): the 小窝 is the pet's room, so its shop sells what a pet
    //    would have; the house sells what the two of you would. Never sold in both (CLAUDE.md §7.34). ──
    pet_bed:     { k:'bl', name:'宠物软窝',   art:'🛏️', slot:'floor', ratio:0.62, price:60,
                   svg:_ds(`<ellipse cx="50" cy="72" rx="43" ry="19" fill="#F2A7BE" stroke="#C4738F" stroke-width="3"/><ellipse cx="50" cy="68" rx="31" ry="11" fill="#FFE6EE" stroke="#C4738F" stroke-width="2.4"/><path d="M14 66q36-20 72 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/><g fill="#F2A7BE"><circle cx="40" cy="69" r="3.4"/><circle cx="35" cy="65" r="1.7"/><circle cx="38.5" cy="63.2" r="1.7"/><circle cx="42.5" cy="63.2" r="1.7"/><circle cx="45.5" cy="65" r="1.7"/></g><g transform="rotate(-10 64 66)"><g stroke="#C9A98A" stroke-width="1.6" fill="#FFF6EC"><circle cx="55" cy="63.5" r="3"/><circle cx="55" cy="68.5" r="3"/><circle cx="73" cy="63.5" r="3"/><circle cx="73" cy="68.5" r="3"/><rect x="55" y="63" width="18" height="6" rx="2.5"/></g><g fill="#FFF6EC"><circle cx="55" cy="63.5" r="2.2"/><circle cx="55" cy="68.5" r="2.2"/><circle cx="73" cy="63.5" r="2.2"/><circle cx="73" cy="68.5" r="2.2"/><rect x="55.5" y="63.8" width="17" height="4.4" rx="2"/></g></g>`) },
    pet_bowls:   { k:'bm', name:'食盆水盆',   art:'🥣', slot:'floor', ratio:0.44, price:30,
                   svg:_ds(`<path d="M8 66h38l-5 20a5 5 0 0 1-5 4H18a5 5 0 0 1-5-4z" fill="#7FB2EC" stroke="#4E83C4" stroke-width="3" stroke-linejoin="round"/><ellipse cx="27" cy="66" rx="19" ry="5" fill="#5F93D6" stroke="#4E83C4" stroke-width="2.4"/><g fill="#C68A52" stroke="#9A6233" stroke-width="1"><circle cx="20" cy="64" r="3"/><circle cx="26" cy="62.6" r="3"/><circle cx="32" cy="64" r="3"/><circle cx="23" cy="59.8" r="2.6"/><circle cx="29.5" cy="59.6" r="2.6"/></g><path d="M15 74h8" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".7"/><path d="M54 66h38l-5 20a5 5 0 0 1-5 4H64a5 5 0 0 1-5-4z" fill="#F6B7C8" stroke="#C4738F" stroke-width="3" stroke-linejoin="round"/><ellipse cx="73" cy="66" rx="19" ry="5" fill="#BFE6F2" stroke="#C4738F" stroke-width="2.4"/><path d="M66 65.2q4-2 8 0" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/><g fill="#fff" opacity=".9"><circle cx="73" cy="80.5" r="3"/><circle cx="69" cy="76.4" r="1.4"/><circle cx="72" cy="75.2" r="1.4"/><circle cx="75" cy="75.2" r="1.4"/><circle cx="78" cy="76.4" r="1.4"/></g>`) },
    toy_basket:  { k:'bn', name:'玩具篮',     art:'🧺', slot:'floor', ratio:0.48, price:40,
                   svg:_ds(`<circle cx="38" cy="47" r="13" fill="#FF8FA3" stroke="#D9586F" stroke-width="3"/><path d="M27 43q11 6 22 0" fill="none" stroke="#fff" stroke-width="2.4" opacity=".85"/><g transform="rotate(-28 67 42)"><g stroke="#C9A98A" stroke-width="2" fill="#FFF6EC"><circle cx="56" cy="39" r="4"/><circle cx="56" cy="46" r="4"/><circle cx="78" cy="39" r="4"/><circle cx="78" cy="46" r="4"/><rect x="56" y="38.5" width="22" height="8" rx="3"/></g><g fill="#FFF6EC"><circle cx="56" cy="39" r="3"/><circle cx="56" cy="46" r="3"/><circle cx="78" cy="39" r="3"/><circle cx="78" cy="46" r="3"/><rect x="56.5" y="39.6" width="21" height="5.8" rx="2.5"/></g></g><path d="M18 56h64l-7 30a6 6 0 0 1-6 5H31a6 6 0 0 1-6-5z" fill="#E9C08B" stroke="#A9825C" stroke-width="3" stroke-linejoin="round"/><path d="M23 67h54M25 78h50M37 59v32M50 59v33M63 59v32" stroke="#C9A06B" stroke-width="2"/><rect x="15" y="52" width="70" height="8" rx="4" fill="#F2CF9E" stroke="#A9825C" stroke-width="3"/><path d="M22 55.5h20" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>`) },
    pet_tent:    { k:'bo', name:'小帐篷',     art:'⛺', slot:'floor', ratio:0.82, price:70,
                   svg:_ds(`<path d="M43 5l14 18M57 5L43 23" stroke="#8A6A55" stroke-width="3" stroke-linecap="round"/><path d="M50 14L88 90H12Z" fill="#F7E3C4" stroke="#B99467" stroke-width="3" stroke-linejoin="round"/><path d="M50 44L64 90H36Z" fill="#6E5242"/><path d="M50 44L36 90H27Z" fill="#FFF3E0" stroke="#B99467" stroke-width="2" stroke-linejoin="round"/><path d="M50 44L64 90H73Z" fill="#FFF3E0" stroke="#B99467" stroke-width="2" stroke-linejoin="round"/><ellipse cx="50" cy="88" rx="11" ry="3.4" fill="#F6B7C8"/><path d="M38 34l3 5 3-5z" fill="#FF8FB3"/><path d="M44.5 32.6l3 5 3-5z" fill="#7FB2EC"/><path d="M51 32.6l3 5 3-5z" fill="#FFD75E"/><path d="M57 34l3 5 3-5z" fill="#8FD093"/><path d="M38 34q12-3 25 0" stroke="#B99467" stroke-width="1.2" fill="none"/><path d="M25 78L46 25" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".5"/>`) },
    bone_pillow: { k:'bp', name:'骨头抱枕',   art:'🦴', slot:'floor', ratio:0.5, price:35,
                   svg:_ds(`<g stroke="#D9B48A" stroke-width="3" fill="#FFF6EC"><circle cx="21" cy="59" r="13"/><circle cx="21" cy="79" r="13"/><circle cx="79" cy="59" r="13"/><circle cx="79" cy="79" r="13"/><rect x="19" y="55" width="62" height="28" rx="12"/></g><g fill="#FFF6EC"><circle cx="21" cy="59" r="11.5"/><circle cx="21" cy="79" r="11.5"/><circle cx="79" cy="59" r="11.5"/><circle cx="79" cy="79" r="11.5"/><rect x="20.5" y="56.5" width="59" height="25" rx="11"/></g><path d="M50 77c-6-4-9-7-7.5-10.5 1.4-3 5-2.6 7.5.4 2.5-3 6.1-3.4 7.5-.4 1.5 3.5-1.5 6.5-7.5 10.5z" fill="#FF8FB3" stroke="#E0508F" stroke-width="1.6"/><path d="M28 61q22-7 44 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".75"/><path d="M30 70h5M65 70h5" stroke="#E7CBA6" stroke-width="2" stroke-linecap="round" stroke-dasharray="1 3"/>`) },
    cat_tree:    { k:'bq', name:'猫爬架',     art:'🐈', slot:'floor', ratio:0.96, price:70,
                   svg:_ds(`<rect x="22" y="82" width="56" height="10" rx="3" fill="#EADBC8" stroke="#C9A98A" stroke-width="2.6"/><rect x="30" y="40" width="9" height="42" fill="#D9B98C" stroke="#B5925F" stroke-width="2"/><rect x="60" y="56" width="9" height="26" fill="#D9B98C" stroke="#B5925F" stroke-width="2"/><path d="M30 44H39M30 50H39M30 56H39M30 62H39M30 68H39M30 74H39" stroke="#B5925F" stroke-width="1.2"/><rect x="50" y="50" width="30" height="7" rx="3" fill="#EADBC8" stroke="#C9A98A" stroke-width="2.4"/><rect x="18" y="32" width="34" height="9" rx="4" fill="#EADBC8" stroke="#C9A98A" stroke-width="2.6"/><path d="M22 32Q22 16 35 16Q48 16 48 32Z" fill="#F8B7CC" stroke="#E58AAB" stroke-width="2.6"/><ellipse cx="35" cy="30" rx="9" ry="4" fill="#FFE3EC"/><path d="M74 57V70" stroke="#9A6F4A" stroke-width="1.2"/><circle cx="74" cy="72" r="3.4" fill="#FF8FB3" stroke="#E0508F" stroke-width="1.4"/>`) },
    // ── wall ──
    pic_couple: { k:'ag', name:'全家福',     art:'🖼️', slot:'wall',  ratio:0.42, price:0,  free:true,
                   svg:_ds(`<rect x="16" y="22" width="68" height="56" rx="6" fill="#C9A227" stroke="#8E7015" stroke-width="3"/> <rect x="24" y="30" width="52" height="40" rx="3" fill="#DFF1FB"/> <path d="M24 58l14-13 10 9 12-14 16 18v-4H24z" fill="#8FCB9B"/> <circle cx="63" cy="40" r="6" fill="#FFD86B"/> <circle cx="41" cy="58" r="6.5" fill="#F5A9C4" stroke="#C4738F" stroke-width="1.6"/> <circle cx="55" cy="58" r="6.5" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="1.6"/>`) },
    clock_wall: { k:'ah', name:'挂钟',       art:'🕰️', slot:'wall',  ratio:0.34, price:25,
                   svg:_ds(`<circle cx="50" cy="50" r="32" fill="#F5EFE3" stroke="#8B6F52" stroke-width="3.2"/> <circle cx="50" cy="50" r="25" fill="#fff" stroke="#C8B79A" stroke-width="1.8"/> <path d="M50 32v18l12 8" stroke="#5A4632" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/> <circle cx="50" cy="50" r="3" fill="#5A4632"/> <circle cx="50" cy="24" r="1.8" fill="#8B6F52"/><circle cx="76" cy="50" r="1.8" fill="#8B6F52"/> <circle cx="50" cy="76" r="1.8" fill="#8B6F52"/><circle cx="24" cy="50" r="1.8" fill="#8B6F52"/>`) },
    shelf_books:{ k:'ai', name:'书架',       art:'📚', slot:'wall',  ratio:0.48, price:45,
                   svg:_ds(`<rect x="12" y="60" width="76" height="9" rx="3" fill="#C08E5C" stroke="#8A6137" stroke-width="2.6"/> <rect x="22" y="30" width="12" height="30" rx="2.5" fill="#E2707E" stroke="#AE4655" stroke-width="2.2"/> <rect x="36" y="24" width="11" height="36" rx="2.5" fill="#7FB3DC" stroke="#4B7EA8" stroke-width="2.2"/> <rect x="49" y="34" width="12" height="26" rx="2.5" fill="#F0C24B" stroke="#BE9022" stroke-width="2.2"/> <rect x="63" y="28" width="11" height="32" rx="2.5" fill="#8FCB9B" stroke="#4E8D62" stroke-width="2.2"/> <path d="M20 69v8M80 69v8" stroke="#8A6137" stroke-width="3.4" stroke-linecap="round"/>`) },
    neon_heart: { k:'aj', name:'爱心霓虹灯', art:'💗', slot:'wall',  ratio:0.38, price:60,
                   svg:_ds(`<path d="M50 78S16 58 16 38a18 18 0 0 1 34-8 18 18 0 0 1 34 8c0 20-34 40-34 40z" fill="#FF6F91" opacity="0.28"/> <path d="M50 74S22 56 22 39a15 15 0 0 1 28-7 15 15 0 0 1 28 7c0 17-28 35-28 35z" fill="none" stroke="#FF4D7E" stroke-width="6" stroke-linejoin="round"/> <path d="M50 74S22 56 22 39a15 15 0 0 1 28-7 15 15 0 0 1 28 7c0 17-28 35-28 35z" fill="none" stroke="#FFD3E0" stroke-width="2" stroke-linejoin="round"/>`) },
    // ── wallpaper (drawn, not emoji) ──
    wp_cream:   { name:'奶油白墙', slot:'paper', price:35, wall:['#F3ECE2','#E8DED0'], floorTone:'#C4A484' },
    wp_sakura:  { name:'樱花粉墙', slot:'paper', price:35, wall:['#FBE4EC','#F3D2DF'], floorTone:'#C9A08F' },
    wp_night:   { name:'星空蓝墙', slot:'paper', price:45, wall:['#2E3A63','#263154'], floorTone:'#4A4266' },
    // ── flooring ──
    fl_wood:    { name:'木地板', slot:'mat', price:35, tone:['rgba(180,140,100,0.34)','rgba(150,110,75,0.5)'] },
    fl_carpet:  { name:'毛毯',   slot:'mat', price:35, tone:['rgba(200,160,180,0.34)','rgba(170,125,150,0.5)'] },
    fl_tile:    { name:'瓷砖',   slot:'mat', price:30, tone:['rgba(170,185,200,0.34)','rgba(135,155,175,0.5)'] },
    // ── pet outfits (drawn into the pet SVG so they scale with it) ──
    hat_party:  { name:'派对帽',   slot:'outfit', price:20, draw:'partyHat' },
    scarf_red:  { name:'小红围巾', slot:'outfit', price:25, draw:'redScarf' },

    // ── 季节限定 ──
    // Windows are fixed MM-DD and deliberately generous, because lunar
    // festivals drift by weeks year to year. Out of season these vanish from
    // the shop, but anything already bought stays usable forever — never
    // confiscate what someone paid for.
    lantern_pair:{ k:'ak', name:'兔子灯笼', art:'🏮', slot:'floor', ratio:0.52, price:65,
                   from:'01-20', to:'02-25', season:'新年',
                   svg:_ds(`<path d="M50 14v8M50 78v10" stroke="#9C5F3A" stroke-width="3" stroke-linecap="round"/> <ellipse cx="50" cy="50" rx="28" ry="28" fill="#E24B4B" stroke="#A82B2B" stroke-width="2.8"/> <path d="M30 30q20 12 40 0M30 70q20-12 40 0" stroke="#F5B54A" stroke-width="2.2" fill="none"/> <rect x="34" y="20" width="32" height="7" rx="3" fill="#F5B54A" stroke="#B9832A" stroke-width="2"/> <rect x="34" y="73" width="32" height="7" rx="3" fill="#F5B54A" stroke="#B9832A" stroke-width="2"/> <path d="M44 88v8M50 88v10M56 88v8" stroke="#F5B54A" stroke-width="2.6" stroke-linecap="round"/>${_hi(40,38,6,9)}`) },
    fu_scroll:   { k:'al', name:'福字挂轴', art:'🧧', slot:'wall',  ratio:0.40, price:50,
                   from:'01-20', to:'02-25', season:'新年',
                   svg:_ds(`<rect x="26" y="16" width="48" height="68" rx="4" fill="#D8443F" stroke="#9B2A26" stroke-width="2.8"/> <rect x="20" y="12" width="60" height="8" rx="4" fill="#C79A3E" stroke="#8E6B1F" stroke-width="2.2"/> <rect x="20" y="80" width="60" height="8" rx="4" fill="#C79A3E" stroke="#8E6B1F" stroke-width="2.2"/> <path d="M50 30l16 20-16 20-16-20z" fill="#F2D68A" stroke="#B08D2C" stroke-width="2.2" stroke-linejoin="round"/> <path d="M43 44h14M50 40v18M45 52h10" stroke="#9B2A26" stroke-width="2.6" stroke-linecap="round"/>`) },
    rose_vase:   { k:'am', name:'玫瑰花瓶', art:'🌹', slot:'floor', ratio:0.48, price:55,
                   from:'02-08', to:'02-20', season:'情人节',
                   svg:_ds(`<path d="M39 56h22l-3 30a5 5 0 0 1-5 4h-6a5 5 0 0 1-5-4z" fill="#CFE3EE" stroke="#7397AC" stroke-width="2.6" stroke-linejoin="round"/> <path d="M37 56h26" stroke="#7397AC" stroke-width="2.6" stroke-linecap="round"/> <path d="M50 56V30M50 44l-13-7M50 40l14-9" stroke="#4E8D62" stroke-width="2.4" stroke-linecap="round"/> <ellipse cx="33" cy="45" rx="7.5" ry="4.5" transform="rotate(-24 33 45)" fill="#63AE76" stroke="#3F7A54" stroke-width="1.8"/> <ellipse cx="67" cy="41" rx="7.5" ry="4.5" transform="rotate(22 67 41)" fill="#63AE76" stroke="#3F7A54" stroke-width="1.8"/> <circle cx="34" cy="30" r="9" fill="#E8556B" stroke="#AE3349" stroke-width="2.2"/> <path d="M34 30a4 4 0 1 0 3-3" fill="none" stroke="#FBAFBE" stroke-width="2"/> <circle cx="66" cy="26" r="9" fill="#F0728A" stroke="#AE3349" stroke-width="2.2"/> <path d="M66 26a4 4 0 1 0 3-3" fill="none" stroke="#FBAFBE" stroke-width="2"/> <circle cx="50" cy="18" r="10.5" fill="#E8556B" stroke="#AE3349" stroke-width="2.4"/> <path d="M50 18a5 5 0 1 0 4-4" fill="none" stroke="#FBAFBE" stroke-width="2.2"/>`) },
    zongzi_tray: { k:'an', name:'粽子小桌', art:'🍡', slot:'floor', ratio:0.50, price:55,
                   from:'05-25', to:'06-25', season:'端午',
                   svg:_ds(`<ellipse cx="50" cy="74" rx="34" ry="10" fill="#D7A97A" stroke="#8A6137" stroke-width="2.6"/> <ellipse cx="50" cy="71" rx="27" ry="7" fill="#EBD3B4" opacity="0.7"/> <path d="M72 56c3 0 5 3 4 6-1 4-6 7-11 7l-3-9z" fill="#8CBF6E" stroke="#3F7038" stroke-width="2.2" stroke-linejoin="round"/> <path d="M50 34c3 0 5 2 6 4l14 22c2 3 0 7-4 7H34c-4 0-6-4-4-7l14-22c1-2 3-4 6-4z" fill="#7FB863" stroke="#3F7038" stroke-width="2.8" stroke-linejoin="round"/> <path d="M50 34c-3 0-5 2-6 4L30 60c-2 3 0 7 4 7h16z" fill="#9AD183" opacity="0.55"/> <path d="M50 38v29" stroke="#3F7038" stroke-width="2" opacity="0.5"/> <path d="M32 58h36" stroke="#C9302C" stroke-width="3.4" stroke-linecap="round"/> <path d="M50 45l-11 22M50 45l11 22" stroke="#C9302C" stroke-width="2.6" stroke-linecap="round"/> <path d="M50 34c-3-5-1-9 0-11 2 2 3 6 0 11z" fill="#5F9A48" stroke="#3F7038" stroke-width="2" stroke-linejoin="round"/>`) },
    mooncake_set:{ k:'ao', name:'月饼茶席', art:'🥮', slot:'floor', ratio:0.54, price:70,
                   from:'09-05', to:'10-05', season:'中秋',
                   svg:_ds(`<ellipse cx="50" cy="78" rx="38" ry="9" fill="#B9855A" stroke="#8A6137" stroke-width="2.6"/> <rect x="24" y="56" width="30" height="18" rx="6" fill="#E8B96F" stroke="#A87A33" stroke-width="2.6"/> <path d="M29 62h20M29 68h20" stroke="#A87A33" stroke-width="1.8" opacity="0.7"/> <rect x="31" y="50" width="16" height="8" rx="3" fill="#F0CB8C" stroke="#A87A33" stroke-width="2.2"/> <path d="M62 56h18a4 4 0 0 1 4 4v8a6 6 0 0 1-6 6H62z" fill="#EFE6D8" stroke="#9C8B72" stroke-width="2.4" stroke-linejoin="round"/> <path d="M84 62c6 0 6 8 0 8" fill="none" stroke="#9C8B72" stroke-width="2.4"/> <path d="M68 56l2-8" stroke="#9C8B72" stroke-width="2.4" stroke-linecap="round"/>${_hi(34,60,7,3)}`) },
    moon_window: { k:'ap', name:'满月挂画', art:'🌕', slot:'wall',  ratio:0.46, price:55,
                   from:'09-05', to:'10-05', season:'中秋',
                   svg:_ds(`<circle cx="50" cy="50" r="34" fill="#1E2A4A" stroke="#5A6B93" stroke-width="3"/> <circle cx="52" cy="46" r="20" fill="#FBF3D0" stroke="#DCC98A" stroke-width="2"/> <circle cx="45" cy="41" r="4" fill="#EADFB4" opacity="0.85"/> <circle cx="58" cy="52" r="3" fill="#EADFB4" opacity="0.7"/> <circle cx="54" cy="38" r="2.2" fill="#EADFB4" opacity="0.6"/> <path d="M22 66q12-7 24 0t24-4" fill="none" stroke="#8894BC" stroke-width="2.4" stroke-linecap="round" opacity="0.75"/> <circle cx="28" cy="30" r="2" fill="#FFF6CF"/><circle cx="74" cy="66" r="1.8" fill="#FFF6CF"/>`) },
    rabbit_lamp: { k:'aq', name:'玉兔灯',   art:'🐰', slot:'floor', ratio:0.58, price:60,
                   from:'09-05', to:'10-05', season:'中秋',
                   svg:_ds(`<ellipse cx="50" cy="86" rx="22" ry="6" fill="#C8B79A" stroke="#9C8B72" stroke-width="2.2"/> <ellipse cx="50" cy="58" rx="24" ry="24" fill="#FDF4E3" stroke="#D9C49B" stroke-width="2.8"/> <ellipse cx="40" cy="26" rx="6.5" ry="16" transform="rotate(-13 40 26)" fill="#FDF4E3" stroke="#D9C49B" stroke-width="2.6"/> <ellipse cx="60" cy="26" rx="6.5" ry="16" transform="rotate(13 60 26)" fill="#FDF4E3" stroke="#D9C49B" stroke-width="2.6"/> <ellipse cx="40" cy="26" rx="3" ry="10" transform="rotate(-13 40 26)" fill="#F7C9D8"/> <ellipse cx="60" cy="26" rx="3" ry="10" transform="rotate(13 60 26)" fill="#F7C9D8"/> <circle cx="42" cy="54" r="2.8" fill="#3A2A22"/><circle cx="58" cy="54" r="2.8" fill="#3A2A22"/> <path d="M47 62q3 3 6 0" stroke="#3A2A22" stroke-width="2" fill="none" stroke-linecap="round"/> <circle cx="34" cy="62" r="4" fill="#F7C9D8" opacity="0.8"/><circle cx="66" cy="62" r="4" fill="#F7C9D8" opacity="0.8"/>${_hi(40,46,7,5)}`) },
    osmanthus:   { k:'ar', name:'桂花树',   art:'🌼', slot:'floor', ratio:0.74, price:65,
                   from:'09-05', to:'10-05', season:'中秋',
                   svg:_ds(`<path d="M42 60h16l-2 28a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z" fill="#B98A5E" stroke="#8A6137" stroke-width="2.6" stroke-linejoin="round"/> <ellipse cx="50" cy="38" rx="30" ry="24" fill="#5FA873" stroke="#3F7A54" stroke-width="2.8"/> <ellipse cx="38" cy="32" rx="11" ry="9" fill="#72C176" opacity="0.9"/> <g fill="#F7B733" stroke="#D18E14" stroke-width="1.4"> <circle cx="34" cy="42" r="3.4"/><circle cx="50" cy="26" r="3.4"/><circle cx="62" cy="40" r="3.4"/> <circle cx="44" cy="52" r="3"/><circle cx="66" cy="26" r="3"/><circle cx="26" cy="30" r="3"/> <circle cx="56" cy="50" r="3"/> </g> <path d="M50 62V48" stroke="#8A6137" stroke-width="2.4" stroke-linecap="round"/>${_hi(46,72,4,8)}`) },
    xmas_tree:   { k:'as', name:'圣诞树',   art:'🎄', slot:'floor', ratio:0.88, price:90,
                   from:'12-10', to:'12-28', season:'圣诞',
                   svg:_ds(`<path d="M50 12l16 24H34z" fill="#4E9A5B" stroke="#2F6B3C" stroke-width="2.6" stroke-linejoin="round"/> <path d="M50 28l21 28H29z" fill="#57A867" stroke="#2F6B3C" stroke-width="2.6" stroke-linejoin="round"/> <path d="M50 46l26 32H24z" fill="#63B573" stroke="#2F6B3C" stroke-width="2.6" stroke-linejoin="round"/> <rect x="43" y="78" width="14" height="12" rx="3" fill="#96683C" stroke="#6B4726" stroke-width="2.4"/> <path d="M50 4l3 6 6 1-5 4 2 6-6-3-6 3 2-6-5-4 6-1z" fill="#FFD24A" stroke="#C79A1E" stroke-width="1.8" stroke-linejoin="round"/> <circle cx="42" cy="40" r="3.4" fill="#E8556B"/><circle cx="60" cy="50" r="3.4" fill="#7FB3DC"/> <circle cx="46" cy="64" r="3.4" fill="#F0C24B"/><circle cx="60" cy="30" r="3" fill="#F5A9C4"/>`) },
    fireplace:   { k:'at', name:'小壁炉',   art:'🔥', slot:'floor', ratio:0.72, price:85, retired:true,   // the house sells the 壁炉; 圣诞小窝垫 here
                   from:'12-05', to:'12-31', season:'圣诞',
                   svg:_ds(`<rect x="14" y="40" width="72" height="46" rx="5" fill="#C08A6A" stroke="#8A5B40" stroke-width="2.8"/> <rect x="10" y="32" width="80" height="11" rx="4" fill="#D9A481" stroke="#8A5B40" stroke-width="2.6"/> <path d="M28 56h44v30H28z" fill="#3A2B24" stroke="#8A5B40" stroke-width="2.4" stroke-linejoin="round"/> <path d="M50 84c-7 0-12-5-12-11 0-5 4-8 5-12 2 3 4 4 5 7 1-5 4-8 8-11 0 5 2 7 4 10 1 2 2 4 2 6 0 6-5 11-12 11z" fill="#FF9A3C" stroke="#E0661E" stroke-width="2" stroke-linejoin="round"/> <path d="M50 84c-4 0-6-3-6-6 0-3 3-5 3-8 2 2 3 3 4 6 1-3 2-4 3-6 1 3 2 5 2 8 0 3-2 6-6 6z" fill="#FFD84A"/> <circle cx="24" cy="47" r="2.4" fill="#F2E4D4"/><circle cx="76" cy="47" r="2.4" fill="#F2E4D4"/>`) },
    xmas_socks:  { k:'au', name:'圣诞袜',   art:'🧦', slot:'wall',  ratio:0.42, price:40,
                   from:'12-05', to:'12-31', season:'圣诞',
                   svg:_ds(`<path d="M14 22h72" stroke="#8A6137" stroke-width="3.4" stroke-linecap="round"/> <path d="M30 26h15v22c0 8 11 6 11 15 0 6-5 10-11 10s-11-4-11-10V26z" fill="#E24B4B" stroke="#A82B2B" stroke-width="2.6" stroke-linejoin="round"/> <rect x="28" y="22" width="19" height="9" rx="3.5" fill="#FDF6EC" stroke="#C9B79E" stroke-width="2.2"/> <path d="M56 26h15v22c0 8 11 6 11 15 0 6-5 10-11 10s-11-4-11-10V26z" fill="#4E9A5B" stroke="#2F6B3C" stroke-width="2.6" stroke-linejoin="round"/> <rect x="54" y="22" width="19" height="9" rx="3.5" fill="#FDF6EC" stroke="#C9B79E" stroke-width="2.2"/> <circle cx="38" cy="58" r="3.2" fill="#FFD24A"/><circle cx="66" cy="58" r="3.2" fill="#FFD24A"/>`) },
    gingerbread: { k:'av', name:'姜饼屋',   art:'🍪', slot:'floor', ratio:0.58, price:70,
                   from:'12-05', to:'12-31', season:'圣诞',
                   svg:_ds(`<path d="M22 52l28-22 28 22v30a5 5 0 0 1-5 5H27a5 5 0 0 1-5-5z" fill="#C98A4B" stroke="#8E5A26" stroke-width="2.8" stroke-linejoin="round"/> <path d="M22 52l28-22 28 22" fill="none" stroke="#FDF6EC" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/> <path d="M27 58q6-5 12 0t12 0 12 0 10 0" fill="none" stroke="#FDF6EC" stroke-width="2.6" stroke-linecap="round"/> <rect x="42" y="66" width="16" height="21" rx="3" fill="#8E5A26" stroke="#6B421A" stroke-width="2.2"/> <circle cx="54" cy="77" r="1.8" fill="#FFD24A"/> <circle cx="32" cy="70" r="4" fill="#FF7FA8" stroke="#D9527F" stroke-width="1.8"/> <circle cx="68" cy="70" r="4" fill="#6FC97E" stroke="#3F8B57" stroke-width="1.8"/> <circle cx="50" cy="40" r="3.4" fill="#FFD24A" stroke="#C79A1E" stroke-width="1.6"/>`) },
    moon_rabbit_26:{ k:'aw', name:'2026 月兔摆件', art:'🐇', slot:'floor', ratio:0.56, price:75,
                   from:'09-05', to:'10-05', season:'中秋', year:2026,
                   svg:_ds(`<ellipse cx="50" cy="88" rx="25" ry="6" fill="#C9B79A" stroke="#9C8B72" stroke-width="2.2"/> <circle cx="50" cy="44" r="28" fill="#FBF3D0" stroke="#DCC98A" stroke-width="2.8"/> <circle cx="38" cy="32" r="5.5" fill="#EADFB4" opacity="0.75"/> <circle cx="62" cy="52" r="4" fill="#EADFB4" opacity="0.6"/> <ellipse cx="41" cy="40" rx="5" ry="14" transform="rotate(-13 41 40)" fill="#FFFCF5" stroke="#C9A88B" stroke-width="2.2"/> <ellipse cx="59" cy="39" rx="5" ry="14" transform="rotate(13 59 39)" fill="#FFFCF5" stroke="#C9A88B" stroke-width="2.2"/> <ellipse cx="41" cy="41" rx="2.2" ry="8.5" transform="rotate(-13 41 41)" fill="#F7C9D8"/> <ellipse cx="59" cy="40" rx="2.2" ry="8.5" transform="rotate(13 59 40)" fill="#F7C9D8"/> <ellipse cx="50" cy="66" rx="19" ry="17" fill="#FFFCF5" stroke="#C9A88B" stroke-width="2.6"/> <ellipse cx="50" cy="56" rx="14" ry="12" fill="#FFFCF5" stroke="#C9A88B" stroke-width="2.4"/> <circle cx="44" cy="55" r="2.6" fill="#3A2A22"/><circle cx="56" cy="55" r="2.6" fill="#3A2A22"/> <circle cx="37" cy="60" r="3.4" fill="#F7C9D8" opacity="0.85"/> <circle cx="63" cy="60" r="3.4" fill="#F7C9D8" opacity="0.85"/> <path d="M47 61q3 2.6 6 0" stroke="#3A2A22" stroke-width="2" fill="none" stroke-linecap="round"/>`) },
    snow_globe_26:{ k:'ax', name:'2026 雪花球', art:'🔮', slot:'floor', ratio:0.54, price:80,
                   from:'12-05', to:'12-31', season:'圣诞', year:2026,
                   svg:_ds(`<ellipse cx="50" cy="86" rx="24" ry="6" fill="#8A6137" stroke="#6B4726" stroke-width="2.2"/> <path d="M28 70h44l-3 12a4 4 0 0 1-4 3H35a4 4 0 0 1-4-3z" fill="#B9855A" stroke="#8A6137" stroke-width="2.6" stroke-linejoin="round"/> <circle cx="50" cy="46" r="26" fill="#CFE6F5" stroke="#7FA8C4" stroke-width="2.8" opacity="0.92"/> <path d="M50 32l11 18H39z" fill="#4E9A5B" stroke="#2F6B3C" stroke-width="2.2" stroke-linejoin="round"/> <path d="M50 42l14 22H36z" fill="#57A867" stroke="#2F6B3C" stroke-width="2.2" stroke-linejoin="round"/> <circle cx="36" cy="34" r="2.2" fill="#FFF"/><circle cx="64" cy="40" r="2" fill="#FFF"/> <circle cx="42" cy="56" r="1.8" fill="#FFF"/><circle cx="60" cy="58" r="2.2" fill="#FFF"/> <ellipse cx="40" cy="36" rx="8" ry="6" fill="#FFF" opacity="0.3"/>`) },
    mooncake_box_27:{ k:'ay', name:'2027 月饼礼盒', art:'🎁', slot:'floor', ratio:0.58, price:80,
                   from:'09-05', to:'10-05', season:'中秋', year:2027,
                   svg:_ds(`<path d="M18 52h64v30a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5z" fill="#C9453F" stroke="#8E2A26" stroke-width="2.8" stroke-linejoin="round"/> <path d="M14 42h72v12H14z" fill="#E05B52" stroke="#8E2A26" stroke-width="2.8" stroke-linejoin="round"/> <path d="M50 42V87" stroke="#F2D68A" stroke-width="3.4"/> <path d="M14 48h72" stroke="#F2D68A" stroke-width="3.4"/> <circle cx="50" cy="48" r="9" fill="#F2D68A" stroke="#B08D2C" stroke-width="2.4"/> <circle cx="50" cy="48" r="4" fill="#C9453F"/> <path d="M32 30q18-14 36 0" fill="none" stroke="#F2D68A" stroke-width="3" stroke-linecap="round"/> <circle cx="32" cy="30" r="3" fill="#F2D68A"/><circle cx="68" cy="30" r="3" fill="#F2D68A"/>`) },
    xmas_wreath_27:{ k:'az', name:'2027 圣诞花环', art:'🎄', slot:'wall',  ratio:0.46, price:55,
                   from:'12-05', to:'12-31', season:'圣诞', year:2027,
                   svg:_ds(`<circle cx="50" cy="52" r="30" fill="none" stroke="#3F7A3F" stroke-width="13"/> <circle cx="50" cy="52" r="30" fill="none" stroke="#57A867" stroke-width="8"/> <circle cx="30" cy="38" r="4" fill="#E24B4B" stroke="#A82B2B" stroke-width="1.6"/> <circle cx="70" cy="40" r="4" fill="#E24B4B" stroke="#A82B2B" stroke-width="1.6"/> <circle cx="66" cy="70" r="4" fill="#E24B4B" stroke="#A82B2B" stroke-width="1.6"/> <circle cx="32" cy="68" r="3.4" fill="#FFD24A" stroke="#C79A1E" stroke-width="1.4"/> <circle cx="50" cy="24" r="3.4" fill="#FFD24A" stroke="#C79A1E" stroke-width="1.4"/> <path d="M40 84l10-10 10 10-10 5z" fill="#E24B4B" stroke="#A82B2B" stroke-width="2.2" stroke-linejoin="round"/> <path d="M50 74l-9-6 9-4 9 4z" fill="#F0726A" stroke="#A82B2B" stroke-width="2" stroke-linejoin="round"/>`) },
    lion_dance_27:{ k:'a0', name:'2027 舞狮摆件', art:'🦁', slot:'floor', ratio:0.62, price:85,
                   from:'01-20', to:'02-25', season:'新年', year:2027,
                   svg:_ds(`<ellipse cx="50" cy="86" rx="24" ry="6" fill="#C9B79A" stroke="#9C8B72" stroke-width="2.2"/> <path d="M26 56c0-14 11-24 24-24s24 10 24 24v14a6 6 0 0 1-6 6H32a6 6 0 0 1-6-6z" fill="#E24B4B" stroke="#A82B2B" stroke-width="2.8" stroke-linejoin="round"/> <path d="M30 46q20-12 40 0" fill="none" stroke="#F2D68A" stroke-width="3" stroke-linecap="round"/> <circle cx="50" cy="32" r="7" fill="#F2D68A" stroke="#B08D2C" stroke-width="2.4"/> <circle cx="38" cy="58" r="6" fill="#FDF6EC" stroke="#A82B2B" stroke-width="2.2"/> <circle cx="62" cy="58" r="6" fill="#FDF6EC" stroke="#A82B2B" stroke-width="2.2"/> <circle cx="38" cy="58" r="2.8" fill="#2A2A2A"/><circle cx="62" cy="58" r="2.8" fill="#2A2A2A"/> <path d="M40 72q10 7 20 0" fill="none" stroke="#8E2A26" stroke-width="2.6" stroke-linecap="round"/> <circle cx="26" cy="42" r="5" fill="#6FC97E" stroke="#3F8B57" stroke-width="2"/> <circle cx="74" cy="42" r="5" fill="#6FC97E" stroke="#3F8B57" stroke-width="2"/>`) },
    star_lantern_28:{ k:'a1', name:'2028 星空灯笼', art:'🏮', slot:'wall',  ratio:0.48, price:60,
                   from:'09-05', to:'10-05', season:'中秋', year:2028,
                   svg:_ds(`<path d="M50 12v10M50 78v10" stroke="#9C6B3A" stroke-width="2.6" stroke-linecap="round"/> <path d="M50 20l9 19 21 3-15 15 4 21-19-10-19 10 4-21-15-15 21-3z" fill="#F2C14E" stroke="#B58724" stroke-width="2.8" stroke-linejoin="round"/> <path d="M50 32l5 11 12 2-9 8 2 12-10-6-10 6 2-12-9-8 12-2z" fill="#FBE7A8" opacity="0.9"/> <circle cx="50" cy="52" r="5" fill="#FFF6D0"/> <path d="M42 88v6M50 88v9M58 88v6" stroke="#E05B52" stroke-width="2.4" stroke-linecap="round"/>`) },
    reindeer_28: { k:'a2', name:'2028 小麋鹿',   art:'🦌', slot:'floor', ratio:0.60, price:80,
                   from:'12-05', to:'12-31', season:'圣诞', year:2028,
                   svg:_ds(`<ellipse cx="50" cy="88" rx="24" ry="6" fill="#C9B79A" stroke="#9C8B72" stroke-width="2.2"/> <path d="M33 26q-4-9-1-13 5 2 6 8M67 26q4-9 1-13-5 2-6 8" fill="none" stroke="#8A5B34" stroke-width="3" stroke-linecap="round"/> <path d="M34 22q-7-3-9-8M66 22q7-3 9-8" fill="none" stroke="#8A5B34" stroke-width="2.6" stroke-linecap="round"/> <ellipse cx="50" cy="66" rx="20" ry="19" fill="#B98A5E" stroke="#835A32" stroke-width="2.8"/> <ellipse cx="50" cy="46" rx="16" ry="15" fill="#C99C6E" stroke="#835A32" stroke-width="2.8"/> <ellipse cx="34" cy="40" rx="6" ry="8" transform="rotate(-22 34 40)" fill="#B98A5E" stroke="#835A32" stroke-width="2.2"/> <ellipse cx="66" cy="40" rx="6" ry="8" transform="rotate(22 66 40)" fill="#B98A5E" stroke="#835A32" stroke-width="2.2"/> <circle cx="44" cy="45" r="2.6" fill="#2A2A2A"/><circle cx="56" cy="45" r="2.6" fill="#2A2A2A"/> <circle cx="50" cy="53" r="4.5" fill="#E24B4B" stroke="#A82B2B" stroke-width="1.8"/> <path d="M38 70h24" stroke="#E24B4B" stroke-width="3.4" stroke-linecap="round"/> <circle cx="50" cy="70" r="3.4" fill="#FFD24A" stroke="#C79A1E" stroke-width="1.6"/>`) },
    firecracker_28:{ k:'a3', name:'2028 鞭炮串',  art:'🧨', slot:'wall',  ratio:0.44, price:50,
                   from:'01-20', to:'02-25', season:'新年', year:2028,
                   svg:_ds(`<path d="M12 20q22 12 44 0t32 4" fill="none" stroke="#8A6137" stroke-width="2.6" stroke-linecap="round"/> <g stroke="#8E2A26" stroke-width="2.4" stroke-linejoin="round"> <rect x="20" y="26" width="12" height="26" rx="4" fill="#E24B4B"/> <rect x="38" y="30" width="12" height="30" rx="4" fill="#F0726A"/> <rect x="56" y="26" width="12" height="26" rx="4" fill="#E24B4B"/> <rect x="72" y="32" width="12" height="24" rx="4" fill="#F0726A"/> </g> <path d="M20 36h12M38 40h12M56 36h12M72 42h12" stroke="#F2D68A" stroke-width="2.6"/> <path d="M26 52v9M44 60v9M62 52v9M78 56v9" stroke="#C79A1E" stroke-width="2" stroke-linecap="round"/> <path d="M26 66l3 6-6 0zM44 74l3 6-6 0zM62 66l3 6-6 0z" fill="#FFD24A"/>`) },
    star_string: { k:'a4', name:'星星彩灯', art:'✨', slot:'wall',  ratio:0.36, price:45, retired:true,   // the house sells 星星串灯; 骨头彩旗 here
                   from:'12-10', to:'01-05', season:'节日',
                   svg:_ds(`<path d="M6 26q22 22 44 0t44 0" fill="none" stroke="#8A7B6B" stroke-width="2.6" stroke-linecap="round"/> <g stroke-linejoin="round" stroke-width="2"> <path d="M22 40l3.5 7 7.5 1-5.5 5 1.5 8-6.5-4-6.5 4 1.5-8-5.5-5 7.5-1z" fill="#FFD24A" stroke="#C79A1E"/> <path d="M50 52l3.5 7 7.5 1-5.5 5 1.5 8-6.5-4-6.5 4 1.5-8-5.5-5 7.5-1z" fill="#FFE9A6" stroke="#C79A1E"/> <path d="M78 40l3.5 7 7.5 1-5.5 5 1.5 8-6.5-4-6.5 4 1.5-8-5.5-5 7.5-1z" fill="#FFD24A" stroke="#C79A1E"/> </g>`) },
    sakura_vase: { k:'a5', name:'樱花瓶',   art:'🌸', slot:'floor', ratio:0.46, price:50,
                   from:'03-01', to:'04-30', season:'春',
                   svg:_ds(`<path d="M40 54h20l-3 32a4 4 0 0 1-4 4h-6a4 4 0 0 1-4-4z" fill="#E4EEF5" stroke="#8FA9BA" stroke-width="2.6" stroke-linejoin="round"/> <path d="M50 54V34M50 42l-12-8M50 40l13-10" stroke="#8A6B5C" stroke-width="2.4" stroke-linecap="round"/> <g fill="#FBC6DA" stroke="#DE8DAE" stroke-width="1.8"> <circle cx="36" cy="31" r="7"/><circle cx="64" cy="27" r="7.5"/><circle cx="50" cy="20" r="8"/> </g> <circle cx="36" cy="31" r="2.2" fill="#F390B4"/><circle cx="64" cy="27" r="2.2" fill="#F390B4"/> <circle cx="50" cy="20" r="2.4" fill="#F390B4"/>${_hi(44,64,5,9)}`) },
    // Each sparse season below had exactly 1 piece — season-check.js flags
    // any festival under 2 as feeling empty on arrival (§7.2) and literally
    // says "ask Claude to design some". One more per season, matching the
    // existing hand-drawn language (soft fill, darker outline, one highlight).
    choco_box:  { k:'a6', name:'巧克力礼盒', art:'🍫', slot:'floor', ratio:0.44, price:50,
                   from:'02-08', to:'02-20', season:'情人节',
                   svg:_ds(`<path d="M16 50h68v28a5 5 0 0 1-5 5H21a5 5 0 0 1-5-5z" fill="#8A5A34" stroke="#5C3A1F" stroke-width="2.8" stroke-linejoin="round"/> <rect x="22" y="54" width="56" height="20" rx="3" fill="#4A2E1B"/> <circle cx="33" cy="64" r="6" fill="#B5794A" stroke="#7A4E2C" stroke-width="1.8"/> <circle cx="50" cy="64" r="6" fill="#E896B4" stroke="#B4577C" stroke-width="1.8"/> <circle cx="67" cy="64" r="6" fill="#F0CE84" stroke="#B99231" stroke-width="1.8"/> <path d="M12 50h76l-5-11a5 5 0 0 0-5-3H22a5 5 0 0 0-5 3z" fill="#D6524B" stroke="#93302A" stroke-width="2.8" stroke-linejoin="round"/> <path d="M50 36c-6-8-16-6-16 1 0 5 8 6 16-1z" fill="#F2D68A" stroke="#B08D2C" stroke-width="2.2" stroke-linejoin="round"/> <path d="M50 36c6-8 16-6 16 1 0 5-8 6-16-1z" fill="#F2D68A" stroke="#B08D2C" stroke-width="2.2" stroke-linejoin="round"/> <circle cx="50" cy="37" r="4" fill="#E8A339" stroke="#B08D2C" stroke-width="1.6"/>${_hi(30,58,6,4)}`) },
    sachet_charm:{ k:'a7', name:'端午香囊', art:'🧵', slot:'wall', ratio:0.34, price:45,
                   from:'05-25', to:'06-25', season:'端午',
                   svg:_ds(`<circle cx="50" cy="16" r="5" fill="none" stroke="#8A6137" stroke-width="2.4"/> <path d="M50 21v5" stroke="#8A6137" stroke-width="2.2" stroke-linecap="round"/> <path d="M50 26L74 50L50 80L26 50Z" fill="#E24B4B" stroke="#A82B2B" stroke-width="2.8" stroke-linejoin="round"/> <path d="M50 36L64 50L50 68L36 50Z" fill="none" stroke="#F2D68A" stroke-width="2"/> <circle cx="50" cy="50" r="4" fill="#F2D68A" stroke="#B08D2C" stroke-width="1.4"/> <path d="M42 80l-4 13M50 80v15M58 80l4 13" stroke="#A82B2B" stroke-width="2.2" stroke-linecap="round"/> <circle cx="38" cy="94" r="2.2" fill="#F2D68A"/><circle cx="50" cy="96" r="2.2" fill="#F2D68A"/><circle cx="62" cy="94" r="2.2" fill="#F2D68A"/>${_hi(42,42,6,4)}`) },
    champagne_tower:{ k:'a8', name:'香槟塔', art:'🥂', slot:'floor', ratio:0.50, price:50,
                   from:'12-10', to:'01-05', season:'节日',
                   svg:_ds(`<ellipse cx="50" cy="86" rx="26" ry="6" fill="#C9B79A" stroke="#9C8B72" stroke-width="2.2"/> <path d="M20 64L40 64 33 82 27 82Z" fill="#EAF6FB" stroke="#9CC4D8" stroke-width="2" stroke-linejoin="round"/> <path d="M40 64L60 64 53 82 47 82Z" fill="#EAF6FB" stroke="#9CC4D8" stroke-width="2" stroke-linejoin="round"/> <path d="M60 64L80 64 73 82 67 82Z" fill="#EAF6FB" stroke="#9CC4D8" stroke-width="2" stroke-linejoin="round"/> <path d="M42 46L58 46 52 64 48 64Z" fill="#EAF6FB" stroke="#9CC4D8" stroke-width="2" stroke-linejoin="round"/> <path d="M23 74L37 74 33 82 27 82Z" fill="#F2D68A"/> <path d="M43 74L57 74 53 82 47 82Z" fill="#F2D68A"/> <path d="M63 74L77 74 73 82 67 82Z" fill="#F2D68A"/> <path d="M45 56L55 56 52 64 48 64Z" fill="#F2D68A"/> <circle cx="30" cy="70" r="1.6" fill="#fff" opacity="0.8"/><circle cx="70" cy="70" r="1.4" fill="#fff" opacity="0.7"/><circle cx="50" cy="52" r="1.3" fill="#fff" opacity="0.8"/>`) },
    butterfly_chime:{ k:'a9', name:'蝴蝶风铃', art:'🦋', slot:'wall', ratio:0.42, price:50,
                   from:'03-01', to:'04-30', season:'春',
                   svg:_ds(`<path d="M18 16h64" stroke="#8A6137" stroke-width="3.2" stroke-linecap="round"/> <line x1="32" y1="32" x2="32" y2="48" stroke="#6B4A2A" stroke-width="1.6" stroke-linecap="round"/> <ellipse cx="26" cy="36" rx="6" ry="7" transform="rotate(-25 26 36)" fill="#F5A9C4" stroke="#C4738F" stroke-width="1.4"/> <ellipse cx="28" cy="45" rx="4" ry="4.5" transform="rotate(-15 28 45)" fill="#F5A9C4" stroke="#C4738F" stroke-width="1.3"/> <ellipse cx="38" cy="36" rx="6" ry="7" transform="rotate(25 38 36)" fill="#F5A9C4" stroke="#C4738F" stroke-width="1.4"/> <ellipse cx="36" cy="45" rx="4" ry="4.5" transform="rotate(15 36 45)" fill="#F5A9C4" stroke="#C4738F" stroke-width="1.3"/> <path d="M30 32q-2-3-4-3M34 32q2-3 4-3" stroke="#6B4A2A" stroke-width="1.1" fill="none" stroke-linecap="round"/> <line x1="50" y1="26.6" x2="50" y2="39.4" stroke="#6B4A2A" stroke-width="1.3" stroke-linecap="round"/> <ellipse cx="45.2" cy="29.8" rx="4.8" ry="5.8" transform="rotate(-25 45.2 29.8)" fill="#F2D68A" stroke="#B08D2C" stroke-width="1.4"/> <ellipse cx="46.8" cy="37" rx="3.2" ry="3.7" transform="rotate(-15 46.8 37)" fill="#F2D68A" stroke="#B08D2C" stroke-width="1.3"/> <ellipse cx="54.8" cy="29.8" rx="4.8" ry="5.8" transform="rotate(25 54.8 29.8)" fill="#F2D68A" stroke="#B08D2C" stroke-width="1.4"/> <ellipse cx="53.2" cy="37" rx="3.2" ry="3.7" transform="rotate(15 53.2 37)" fill="#F2D68A" stroke="#B08D2C" stroke-width="1.3"/> <path d="M48 26.6q-2-3-4-3M52 26.6q2-3 4-3" stroke="#6B4A2A" stroke-width="1.1" fill="none" stroke-linecap="round"/> <line x1="68" y1="37.2" x2="68" y2="54.8" stroke="#6B4A2A" stroke-width="1.8" stroke-linecap="round"/> <ellipse cx="61.4" cy="41.6" rx="6.6" ry="7.6" transform="rotate(-25 61.4 41.6)" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="1.4"/> <ellipse cx="63.6" cy="51.5" rx="4.4" ry="4.9" transform="rotate(-15 63.6 51.5)" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="1.3"/> <ellipse cx="74.6" cy="41.6" rx="6.6" ry="7.6" transform="rotate(25 74.6 41.6)" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="1.4"/> <ellipse cx="72.4" cy="51.5" rx="4.4" ry="4.9" transform="rotate(15 72.4 51.5)" fill="#9AC6E8" stroke="#4B7EA8" stroke-width="1.3"/> <path d="M66 37.2q-2-3-4-3M70 37.2q2-3 4-3" stroke="#6B4A2A" stroke-width="1.1" fill="none" stroke-linecap="round"/>${_hi(45,30,10,6)}`) },
    // ── 秋 · 万圣节 (added 2026-10) ──
    // The shop had nothing new between 中秋 closing (10-05) and 圣诞 opening
    // (12-05) — two months of the same stock. 秋 opens the day 中秋 closes;
    // 万圣节 a week later, so October gets two "new drop" moments, and both
    // are named after their own season on the home card (§7.16).
    persimmon_basket:{ k:'ba', name:'柿柿如意篮', art:'🧺', slot:'floor', ratio:0.42, price:45,
                   from:'10-06', to:'11-30', season:'秋',
                   svg:_ds(`<path d="M24 58Q50 6 76 58" fill="none" stroke="#9A6A3A" stroke-width="4" stroke-linecap="round"/> <ellipse cx="36" cy="48" rx="13" ry="10.5" fill="#EE8A2E" stroke="#B85E17" stroke-width="2.4"/> <ellipse cx="64" cy="48" rx="13" ry="10.5" fill="#F09535" stroke="#B85E17" stroke-width="2.4"/> <path d="M36 38.5l-4-3.5 4 1 1-3.5 1.5 3.5 4-1-3.5 3.5z M64 38.5l-4-3.5 4 1 1-3.5 1.5 3.5 4-1-3.5 3.5z" fill="#6E9B45" stroke="#4C7230" stroke-width="1.2" stroke-linejoin="round"/> <ellipse cx="50" cy="53" rx="15" ry="12" fill="#F49A3A" stroke="#B85E17" stroke-width="2.6"/> <path d="M50 42l-5-4.5 5 1.4 1.4-4.4 1.8 4.4 5-1.4-4.5 4.5z" fill="#79A84E" stroke="#4C7230" stroke-width="1.3" stroke-linejoin="round"/> <path d="M18 60h64l-6 24a6 6 0 0 1-6 5H30a6 6 0 0 1-6-5z" fill="#D9A066" stroke="#9A6A3A" stroke-width="2.6" stroke-linejoin="round"/> <path d="M22 70h56M24 79h52" stroke="#B8834C" stroke-width="2" opacity="0.8"/> <path d="M34 61v26M50 61v27M66 61v26" stroke="#B8834C" stroke-width="2" opacity="0.6"/> <rect x="14" y="55" width="72" height="9" rx="4.5" fill="#E6B37A" stroke="#9A6A3A" stroke-width="2.4"/>${_hi(44,49,5,3)}`) },
    maple_frame: { k:'bb', name:'枫叶挂画', art:'🍁', slot:'wall', ratio:0.44, price:50,
                   from:'10-06', to:'11-30', season:'秋',
                   svg:_ds(`<rect x="16" y="16" width="68" height="68" rx="6" fill="#B9824F" stroke="#7E5530" stroke-width="3"/> <rect x="23" y="23" width="54" height="54" rx="3" fill="#FBF3E4"/> <path d="M48 52v17" stroke="#A83A22" stroke-width="2.4" stroke-linecap="round"/> <path d="M48.0 23.0L50.6 30.4L52.5 28.8L52.9 38.8L60.8 35.5L60.3 37.7L67.5 36.6L62.6 42.0L64.7 42.8L55.2 47.3L58.3 50.4L57.0 50.8L59.8 54.4L55.4 53.4L55.5 54.8L48.0 53.2L40.5 54.8L40.6 53.4L36.2 54.4L39.0 50.8L37.7 50.4L40.8 47.3L31.3 42.8L33.4 42.0L28.5 36.6L35.7 37.7L35.2 35.5L43.1 38.8L43.5 28.8L45.4 30.4Z" fill="#E0583A" stroke="#A83A22" stroke-width="2" stroke-linejoin="round"/> <path d="M48 52V28M48 46L64 38M48 46L32 38M48 50L58 54M48 50L38 54" stroke="#B5432A" stroke-width="1.2" opacity="0.55"/> <g transform="translate(66 64) rotate(28)"><path d="M0.0 -12.0L1.3 -8.3L2.3 -9.1L2.5 -4.1L6.4 -5.8L6.2 -4.7L9.7 -5.2L7.3 -2.5L8.4 -2.1L3.6 0.1L5.2 1.7L4.5 1.9L5.9 3.7L3.7 3.2L3.8 3.9L0.0 3.1L-3.8 3.9L-3.7 3.2L-5.9 3.7L-4.5 1.9L-5.2 1.7L-3.6 0.1L-8.4 -2.1L-7.3 -2.5L-9.7 -5.2L-6.2 -4.7L-6.4 -5.8L-2.5 -4.1L-2.3 -9.1L-1.3 -8.3Z" fill="#F2A03D" stroke="#B9701E" stroke-width="1.4" stroke-linejoin="round"/></g>${_hi(40,36,5,3)}`) },
    knit_basket: { k:'bc', name:'毛线篮',   art:'🧶', slot:'floor', ratio:0.38, price:40,
                   from:'10-06', to:'11-30', season:'秋',
                   svg:_ds(`<path d="M30 60L20 24M44 58L58 22" stroke="#8A7B6B" stroke-width="2.6" stroke-linecap="round"/> <circle cx="20" cy="23" r="3" fill="#E8758A" stroke="#B44A62" stroke-width="1.4"/><circle cx="58.5" cy="21" r="3" fill="#F2C14E" stroke="#BE9022" stroke-width="1.4"/> <circle cx="38" cy="50" r="15" fill="#E8758A" stroke="#B44A62" stroke-width="2.4"/> <path d="M26 44q12 6 24 0M24 52q14 8 28 0M30 39q8 14 4 25" fill="none" stroke="#C85A72" stroke-width="1.6" opacity="0.8"/> <circle cx="63" cy="53" r="12" fill="#F2C14E" stroke="#BE9022" stroke-width="2.4"/> <path d="M53 50q10 5 20 0M55 57q8 4 16 0M60 42q-4 10 2 22" fill="none" stroke="#D2A12E" stroke-width="1.5" opacity="0.85"/> <path d="M16 62h68l-5 22a6 6 0 0 1-6 5H27a6 6 0 0 1-6-5z" fill="#C99A6B" stroke="#8A6137" stroke-width="2.6" stroke-linejoin="round"/> <path d="M20 72h60M22 80h56" stroke="#A97B4C" stroke-width="2" opacity="0.8"/> <rect x="13" y="57" width="74" height="9" rx="4.5" fill="#DDB083" stroke="#8A6137" stroke-width="2.4"/> <path d="M70 61q8 8 3 22" fill="none" stroke="#F2C14E" stroke-width="2.4" stroke-linecap="round"/>${_hi(32,44,5,3.5)}`) },
    jack_lantern:{ k:'bd', name:'南瓜灯',   art:'🎃', slot:'floor', ratio:0.46, price:55,
                   from:'10-12', to:'11-02', season:'万圣节',
                   svg:_ds(`<path d="M47 41q0-10 6-15l4 3q-4 4-4 12z" fill="#6E8B3D" stroke="#4C6528" stroke-width="2" stroke-linejoin="round"/> <path d="M57 32q10-7 15 1" fill="none" stroke="#6E8B3D" stroke-width="2.2" stroke-linecap="round"/> <ellipse cx="34" cy="64" rx="18" ry="22" fill="#EE8A2E" stroke="#B85E17" stroke-width="2.6"/> <ellipse cx="66" cy="64" rx="18" ry="22" fill="#EE8A2E" stroke="#B85E17" stroke-width="2.6"/> <ellipse cx="50" cy="63" rx="18" ry="24" fill="#F49A3A" stroke="#B85E17" stroke-width="2.6"/> <ellipse cx="50" cy="66" rx="17" ry="12" fill="#FFE9A6" opacity="0.28"/> <path d="M37 59l6-9 6 9zM51 59l6-9 6 9z" fill="#FFD84A" stroke="#B85E17" stroke-width="1.6" stroke-linejoin="round"/> <path d="M47.5 66l2.5-4 2.5 4z" fill="#FFD84A" stroke="#B85E17" stroke-width="1.3" stroke-linejoin="round"/> <path d="M34 70q16 13 32 0l-3.5 4.5-3.5-2.5-3.5 4.5-5.5-3-5.5 3-3.5-4.5-3.5 2.5z" fill="#FFD84A" stroke="#B85E17" stroke-width="1.6" stroke-linejoin="round"/>${_hi(29,54,4,7)}`) },
    ghost_plush: { k:'be', name:'小幽灵',   art:'👻', slot:'floor', ratio:0.50, price:60,
                   from:'10-12', to:'11-02', season:'万圣节',
                   svg:_ds(`<ellipse cx="22" cy="57" rx="7" ry="4.5" transform="rotate(-35 22 57)" fill="#FBFAFF" stroke="#ABA3CF" stroke-width="2.4"/> <ellipse cx="78" cy="57" rx="7" ry="4.5" transform="rotate(35 78 57)" fill="#FBFAFF" stroke="#ABA3CF" stroke-width="2.4"/> <path d="M26 56C26 33 36 18 50 18S74 33 74 56V80Q68 74 62 80T50 80T38 80T26 80Z" fill="#FBFAFF" stroke="#ABA3CF" stroke-width="2.6" stroke-linejoin="round"/> <ellipse cx="42" cy="44" rx="3.3" ry="4.2" fill="#3A2A3A"/><ellipse cx="58" cy="44" rx="3.3" ry="4.2" fill="#3A2A3A"/> <circle cx="43.2" cy="42.4" r="1.1" fill="#fff"/><circle cx="59.2" cy="42.4" r="1.1" fill="#fff"/> <ellipse cx="50" cy="54" rx="3.2" ry="3.8" fill="#6B3E52"/> <circle cx="35" cy="51" r="4.2" fill="#F7C9D8" opacity="0.85"/><circle cx="65" cy="51" r="4.2" fill="#F7C9D8" opacity="0.85"/>${_hi(40,29,7,4)}`) },
    // First drawing was a thin strip with tiny near-black bats — a smudge at
    // its real 62px. Wider (0.5), a deeper sag, and three big bats.
    bat_garland: { k:'bf', name:'蝙蝠彩旗', art:'🦇', slot:'wall', ratio:0.50, price:40,
                   from:'10-12', to:'11-02', season:'万圣节',
                   svg:_ds(`<path d="M4 22Q50 58 96 22" fill="none" stroke="#6B5A4A" stroke-width="2.6" stroke-linecap="round"/> <path d="M6 23.5L19 30.5 10 45Z" fill="#8A6BC2" stroke="#5E4594" stroke-width="1.8" stroke-linejoin="round"/> <path d="M37 37.5L49 40 43 55Z" fill="#F28C28" stroke="#B85E17" stroke-width="1.8" stroke-linejoin="round"/> <path d="M51 40L63 37.5 57 55Z" fill="#F28C28" stroke="#B85E17" stroke-width="1.8" stroke-linejoin="round"/> <path d="M81 30.5L94 23.5 90 45Z" fill="#8A6BC2" stroke="#5E4594" stroke-width="1.8" stroke-linejoin="round"/> <path d="M26 33v5M74 33v5" stroke="#6B5A4A" stroke-width="1.8"/> ${_bat(26, 46, 1.05)} ${_bat(74, 46, 1.05)} ${_bat(50, 66, 1.25)} <path d="M50 40v19" stroke="#6B5A4A" stroke-width="1.8"/>`) },
    cauldron:    { k:'bg', name:'魔法小锅', art:'🧪', slot:'floor', ratio:0.48, price:60,
                   from:'10-12', to:'11-02', season:'万圣节',
                   svg:_ds(`<path d="M30 80l-5 10M70 80l5 10" stroke="#2C2836" stroke-width="4.5" stroke-linecap="round"/> <circle cx="17" cy="57" r="4.5" fill="none" stroke="#2C2836" stroke-width="2.8"/><circle cx="83" cy="57" r="4.5" fill="none" stroke="#2C2836" stroke-width="2.8"/> <path d="M19 50h62c0 23-12 37-31 37S19 73 19 50z" fill="#4A4458" stroke="#2C2836" stroke-width="2.8" stroke-linejoin="round"/> <ellipse cx="50" cy="50" rx="33" ry="7.5" fill="#5C566C" stroke="#2C2836" stroke-width="2.6"/> <ellipse cx="50" cy="50" rx="27" ry="4.8" fill="#7FD66B"/> <ellipse cx="50" cy="45" rx="22" ry="8" fill="#A6E58F" opacity="0.25"/> <path d="M66 52q2.5 8-0.5 10.5q-3-2-1.5-10.5z" fill="#7FD66B" stroke="#5FA84E" stroke-width="1.2"/> <circle cx="41" cy="39" r="5" fill="#A6E58F" stroke="#5FA84E" stroke-width="1.6"/> <circle cx="56" cy="32" r="4" fill="#A6E58F" stroke="#5FA84E" stroke-width="1.6"/> <circle cx="47" cy="23" r="2.8" fill="#A6E58F" stroke="#5FA84E" stroke-width="1.4"/> <circle cx="60" cy="19" r="2" fill="none" stroke="#5FA84E" stroke-width="1.2"/>${_hi(31,62,4.5,8)}`) },
    pumpkin_cottage_26:{ k:'bh', name:'2026 南瓜小屋', art:'🏠', slot:'floor', ratio:0.58, price:75,
                   from:'10-12', to:'11-02', season:'万圣节', year:2026,
                   svg:_ds(`<ellipse cx="50" cy="89" rx="27" ry="5.5" fill="#C9B79A" stroke="#9C8B72" stroke-width="2.2"/> <ellipse cx="32" cy="62" rx="19" ry="25" fill="#EE8A2E" stroke="#B85E17" stroke-width="2.6"/> <ellipse cx="68" cy="62" rx="19" ry="25" fill="#EE8A2E" stroke="#B85E17" stroke-width="2.6"/> <ellipse cx="50" cy="61" rx="20" ry="27" fill="#F49A3A" stroke="#B85E17" stroke-width="2.6"/> <path d="M48 35q0-9 4-14l3.5 2q-3 4-3 12z" fill="#6E8B3D" stroke="#4C6528" stroke-width="1.8" stroke-linejoin="round"/> <path d="M27 38Q50 20 74 35Q52 44 27 38Z" fill="#7FB863" stroke="#3F7038" stroke-width="2.4" stroke-linejoin="round"/> <path d="M31 37.5Q50 30 70 35" fill="none" stroke="#3F7038" stroke-width="1.4" opacity="0.6"/> <circle cx="32" cy="60" r="6" fill="#FFE08A" stroke="#B85E17" stroke-width="2"/> <path d="M32 54v12M26 60h12" stroke="#B85E17" stroke-width="1.5"/> <circle cx="68" cy="60" r="6" fill="#FFE08A" stroke="#B85E17" stroke-width="2"/> <path d="M68 54v12M62 60h12" stroke="#B85E17" stroke-width="1.5"/> <path d="M42 87V73a8 8 0 0 1 16 0V87Z" fill="#8A5A34" stroke="#5E3A1E" stroke-width="2.2" stroke-linejoin="round"/> <circle cx="54" cy="80" r="1.6" fill="#FFD24A"/>${_bat(74, 24, 0.85)}${_hi(26,52,3.5,7)}`) },
    hat_witch:   { name:'小巫师帽', slot:'outfit', price:25, draw:'witchHat',
                   from:'10-12', to:'11-02', season:'万圣节' },
    // ── 周年礼物 (added 2026-10) ──
    // Free, on the shelf for the eight days from that anniversary only — the
    // date is derived from start_date (_annivGiftWindow), never a MM-DD here.
    // Drawn ahead like the keepsakes (§4.4); season-check counts the runway.
    // `spot` hangs each one centred on the wall above the pet, in a row that
    // grows outward year by year (two years' frames are ~20% of the room wide).
    xmas_cushion:{ k:'br', name:'圣诞小窝垫', art:'🎁', slot:'floor', ratio:0.64, price:70,
                   from:'12-05', to:'12-31', season:'圣诞',
                   svg:_ds(`<ellipse cx="50" cy="73" rx="43" ry="18" fill="#D9445A" stroke="#9E2A3C" stroke-width="3"/><ellipse cx="50" cy="69" rx="31" ry="10" fill="#F05D73" stroke="#9E2A3C" stroke-width="2.2"/><path d="M9 72q6 6 12 1t12 2 12-1 12 2 12-1 12 1 12-3" fill="none" stroke="#FFF7F2" stroke-width="6" stroke-linecap="round"/><path d="M60 52q9-9 17-2-8 3-17 2z" fill="#3F9A5A" stroke="#2C6E40" stroke-width="1.6" stroke-linejoin="round"/><path d="M60 52q-1-11 9-13-2 8-9 13z" fill="#4FAE68" stroke="#2C6E40" stroke-width="1.6" stroke-linejoin="round"/><circle cx="59" cy="54" r="3" fill="#E23B4E" stroke="#A82233" stroke-width="1"/><circle cx="64" cy="56" r="2.6" fill="#E23B4E" stroke="#A82233" stroke-width="1"/><path d="M22 64q24-12 52-5" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".55"/>`) },
    bone_bunting:{ k:'bs', name:'骨头彩旗',   art:'🦴', slot:'wall',  ratio:0.5, price:45,
                   from:'12-10', to:'01-05', season:'节日',
                   svg:_ds(`<path d="M4 26q46 30 92 0" fill="none" stroke="#8A7B6B" stroke-width="2.4" stroke-linecap="round"/><path d="M12 33.7l6 15 6-15z" fill="#FF9EC0" stroke="#D9558C" stroke-width="1.8" stroke-linejoin="round"/><path d="M44 41l6 15 6-15z" fill="#7FB2EC" stroke="#4E83C4" stroke-width="1.8" stroke-linejoin="round"/><path d="M76 33.7l6 15 6-15z" fill="#FFD75E" stroke="#C9A02E" stroke-width="1.8" stroke-linejoin="round"/><path d="M34 39v6M66 39v6" stroke="#8A7B6B" stroke-width="1.4"/><g stroke="#C9A98A" stroke-width="1.8" fill="#FFF6EC"><circle cx="26" cy="47" r="3.4"/><circle cx="26" cy="53" r="3.4"/><circle cx="42" cy="47" r="3.4"/><circle cx="42" cy="53" r="3.4"/><rect x="26" y="47" width="16" height="6" rx="2"/></g><g fill="#FFF6EC"><circle cx="26" cy="47" r="2.5"/><circle cx="26" cy="53" r="2.5"/><circle cx="42" cy="47" r="2.5"/><circle cx="42" cy="53" r="2.5"/><rect x="26" y="47.9" width="16" height="4.2" rx="1.6"/></g><path d="M29 48.4h7" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/><g stroke="#C9A98A" stroke-width="1.8" fill="#FFF6EC"><circle cx="58" cy="47" r="3.4"/><circle cx="58" cy="53" r="3.4"/><circle cx="74" cy="47" r="3.4"/><circle cx="74" cy="53" r="3.4"/><rect x="58" y="47" width="16" height="6" rx="2"/></g><g fill="#FFF6EC"><circle cx="58" cy="47" r="2.5"/><circle cx="58" cy="53" r="2.5"/><circle cx="74" cy="47" r="2.5"/><circle cx="74" cy="53" r="2.5"/><rect x="58" y="47.9" width="16" height="4.2" rx="1.6"/></g><path d="M61 48.4h7" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>`) },
    anniv_frame_2:{ k:'bi', name:'两周年相框', art:'🖼️', slot:'wall', ratio:0.46, price:0, anniv:2, season:'周年',
                   spot:[50, 44], svg:_annivFrame(2) },
    anniv_frame_3:{ k:'bj', name:'三周年相框', art:'🖼️', slot:'wall', ratio:0.46, price:0, anniv:3, season:'周年',
                   spot:[28, 44], svg:_annivFrame(3) },
    anniv_frame_4:{ k:'bk', name:'四周年相框', art:'🖼️', slot:'wall', ratio:0.46, price:0, anniv:4, season:'周年',
                   spot:[72, 44], svg:_annivFrame(4) },
  };

  // No placement cap: the couple can put out everything they own.
  const DECOR_MAX_SCALE = 1.8, DECOR_MIN_SCALE = 0.5;

  /* ══════════════ 恋爱小窝 · 季节 / 节日主题 (Phase 3) ══════════════
     Entirely date-driven in the frontend — no scheduled job, no backend, no
     stored state. A ServiceNow job would only add something that can fail to
     fire (dev instances hibernate); a date comparison cannot.

     currentTheme() takes the date as an ARGUMENT so seasons are testable
     without touching the system clock. */

  // Lunar festivals move every year, so a small lookup beats pulling in a
  // whole calendar library. ⚠️ Extend this table before it runs out (see the
  // maintenance checklist in docs/PET_GAME_DESIGN.md §7).
  const LUNAR = {
    cny:       { 2026:'02-17', 2027:'02-06', 2028:'01-26', 2029:'02-13', 2030:'02-03' },
    midautumn: { 2026:'09-25', 2027:'09-15', 2028:'10-03', 2029:'09-22', 2030:'09-12' },
    dragon:    { 2026:'06-19', 2027:'06-09', 2028:'05-28', 2029:'06-16', 2030:'06-05' },
  };

  // 生肖 — a clean 12-year cycle, so unlike LUNAR it never runs out and needs
  // no maintenance. Anchored on 2020 = 鼠 (Rat); verified against three known
  // years: 2024 = 龙, 2025 = 蛇, 2026 = 马. Deliberately NOT used for 端午
  // (`dragon` theme) — 龙舟 (dragon boats) are shaped like dragons every
  // single year regardless of the zodiac (dragons were water deities in the
  // legend, nothing to do with which year it is). The zodiac genuinely
  // rolls over at 春节, so that's the only festival it belongs to.
  const ZODIAC = ['🐭', '🐮', '🐯', '🐰', '🐲', '🐍', '🐴', '🐐', '🐵', '🐔', '🐶', '🐷'];
  function zodiacEmoji(year) { return ZODIAC[((year - 2020) % 12 + 12) % 12]; }

  // priority 10 = festival (overrides), 1 = ambient season.
  // Written for a tropical climate: the four seasons are mood only, festivals
  // are what actually feels real here.
  const THEMES = [
    // 生日 — per VIEWER (§7.30): the birthday person's phone says 「生日」, the
    // partner's says whose. Above the anniversary's 15: on a birthday that is
    // also a festival or the anniversary, the room is about that person. The
    // pet keeps its own outfit and gets a crown on top (_bdayCrown in petSvg).
    { id:'bday', name:'生日', priority:16, bday:true, emoji:'🎂',
      window:'bday', effect:'bunting', particle:'✨', outfit:'',
      wall:['#2F3762','#28305A'], floorTone:'#5E5279', speech:[] },
    // 周年纪念日 — the couple's OWN day, not a calendar date: annivOccasion()
    // (the film's single source of "is today the day", §7.257) decides, so it
    // follows start_date and covers every 1000th day too. Priority 15 beats
    // every festival: this couple's anniversary IS 12-24, 圣诞's busiest day,
    // and for that one day the room is about the two of them, not Santa.
    // The name, the number in the sky and the first speech line are filled
    // in per occasion by currentTheme() — 「两周年」, 「2」.
    { id:'anniv', name:'周年', priority:15, anniv:true, emoji:'💞',
      window:'anniv', effect:'balloons', particle:'💞', outfit:'hat_party',
      wall:['#5B3A4E','#4B3041'], floorTone:'#6F4A5E',
      speech:['谢谢你们一直在一起', '今天要多抱抱哦'] },
    { id:'cny', name:'新年', priority:10, lunar:'cny', span:[-2, 12], emoji:'🧧',
      window:'fireworks', effect:'fireworks', particle:'🧧', outfit:'scarf_red',
      wall:['#5B2230','#4A1B27'], floorTone:'#6B2A2A',
      speech:['新年快乐呀！🧧', '今年也要一直在一起哦', '有红包吗…我也想要'] },
    // Priority 12, above 新年's 10: the CNY window runs 15 days and swallowed
    // 2/14 in 3 of the next 5 years (2027/2029/2030). For a couples app the
    // narrow, specific day has to win over the broad season.
    { id:'vday', name:'情人节', priority:12, from:'02-13', to:'02-15', emoji:'💐',
      window:'hearts', effect:'hearts', particle:'💗', outfit:'',
      wall:['#5A2740','#4B1F35'], floorTone:'#6E3350',
      speech:['今天是属于你们的日子 💕', '要好好说喜欢哦', '我也想要一朵花'] },
    { id:'dragon', name:'端午', priority:10, lunar:'dragon', span:[-1, 3], emoji:'🐲',
      window:'day', effect:'boat', particle:'🍃', outfit:'',
      wall:['#24463A','#1E3B31'], floorTone:'#3A5140',
      speech:['粽子好香呀～', '要一起看龙舟吗？', '我也想吃一口粽子'] },
    { id:'midautumn', name:'中秋', priority:10, lunar:'midautumn', span:[-3, 3], emoji:'🥮',
      window:'fullmoon', effect:'lanterns', particle:'🌾', outfit:'',
      wall:['#4A3320','#3D2A1B'], floorTone:'#5C4028',
      speech:['今晚月亮好圆呀，一起看嘛？', '月饼…我也想吃一口 🥮', '团团圆圆最好了'] },
    { id:'xmas', name:'圣诞', priority:10, from:'12-18', to:'12-27', emoji:'🎄',
      window:'lights', effect:'lights', particle:'❄️', outfit:'hat_party',
      wall:['#1F3A34','#18302B'], floorTone:'#2E4A40',
      speech:['圣诞快乐！🎄', '有礼物吗？我很乖的', '一起听圣诞歌吧'] },
    { id:'nye', name:'跨年', priority:10, from:'12-29', to:'01-02', emoji:'🎆',
      window:'fireworks', effect:'fireworks', particle:'✨', outfit:'hat_party',
      wall:['#232A55','#1C2246'], floorTone:'#333A66',
      speech:['新的一年也请多指教！', '一起倒数好不好 🎆', '今年过得开心吗？'] },
    // 万圣节 — a week, not a day: the parties happen the weekend before, and
    // a one-day theme is easy to miss entirely. Nothing else is near it (the
    // latest 中秋 window in the table ends 10-06). Candy falls rather than
    // bats: a bat tumbling and spinning down the room reads as a dead bat,
    // so the bats fly across the home sky instead, and only after dusk.
    { id:'halloween', name:'万圣节', priority:10, from:'10-26', to:'11-01', emoji:'🎃',
      window:'spooky', effect:'pumpkins', particle:'🍬', outfit:'hat_witch',
      wall:['#3B2A4C','#30223F'], floorTone:'#4A3552',
      speech:['不给糖就捣蛋！🍬', '我是最可爱的小南瓜 🎃', '有小幽灵的话…要抱紧我哦'] },
    // Ambient seasons — subtle, no auto outfit
    { id:'spring', name:'春', priority:1, from:'03-01', to:'05-31', emoji:'🌸',
      window:'day', particle:'🌸', speech:['风好舒服呀～', '想出去走走'] },
    { id:'summer', name:'夏', priority:1, from:'06-01', to:'08-31', emoji:'🌞',
      // A sun still drifting through a pitch-dark room at 9pm looked broken.
      // Summer nights get fireflies instead; every other season's particle
      // (leaves, snow, hearts, lanterns) reads fine after dark.
      window:'day', particle:'☀️', nightParticle:'✨', speech:['好热…想吃冰', '开空调好不好'] },
    { id:'autumn', name:'秋', priority:1, from:'09-01', to:'11-30', emoji:'🍂',
      window:'dusk', particle:'🍂', speech:['天黑得好早哦', '有点想窝着不动'] },
    { id:'winter', name:'冬', priority:1, from:'12-01', to:'02-28', emoji:'⛄',
      window:'snow', particle:'❄️', speech:['有点冷…抱抱', '想喝热的东西'] },
  ];

  const _md = (d) => `${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

  function _themeActive(th, d) {
    if (th.anniv) return !!annivOccasion(d);       // needs start_date: off before login
    if (th.bday) return birthdaysToday(d).length > 0;
    if (th.lunar) {
      const iso = LUNAR[th.lunar]?.[d.getFullYear()];
      if (!iso) return false;                       // table ran out — fail quiet
      // Compare CALENDAR days, not timestamps: diffing raw times let a 12:00
      // "today" round half a day into the window, so 2/14 came back as 新年
      // instead of 情人节.
      const day  = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const fest = new Date(`${d.getFullYear()}-${iso}T00:00:00`);
      const days = Math.round((day - fest) / 86400000);
      return days >= th.span[0] && days <= th.span[1];
    }
    const md = _md(d);
    return th.from <= th.to ? (md >= th.from && md <= th.to)
                            : (md >= th.from || md <= th.to);   // wraps new year
  }

  // Some particles only make sense in daylight. Takes the date so it is
  // testable without waiting for nightfall. `i` is which particle span this
  // is (0, 1, 2…) — 春节 alternates red packets with that year's zodiac
  // animal so the same falling-particle mechanism every festival already
  // uses quietly reflects which year it actually is, with zero extra UI.
  function themeParticle(th, d, i = 0) {
    if (!th) return '';
    if (th.id === 'cny' && i % 2 === 1) return zodiacEmoji((d || now()).getFullYear());
    return (periodOf(d).id === 'night' && th.nightParticle) ? th.nightParticle : th.particle;
  }

  // Highest-priority matching theme wins; festivals therefore override seasons.
  function currentTheme(d = now()) {
    let best = null;
    for (const th of THEMES) {
      if (!_themeActive(th, d)) continue;
      if (!best || th.priority > best.priority) best = th;   // ties: first listed wins
    }
    return best && best.anniv ? _annivTheme(best, d) : best && best.bday ? _bdayTheme(best, d) : best;
  }

  // The 周年 entry has no name of its own: the chip says 「两周年」 (or
  // 「一千天」), the sky carries the number, and the pet says which one —
  // plus a nudge toward the shop when that anniversary has a gift in it.
  function _annivTheme(th, d) {
    const occ = annivOccasion(d);
    if (!occ) return th;
    const yearly = occ.kind === 'year';
    const name = yearly ? occ.label : `${_ANV_CARD[occ.n / 1000] || occ.n / 1000}千天`;
    const gift = yearly && Object.values(DECOR).some(it => it.anniv === occ.n);
    return { ...th, name, num: String(occ.n), speech: [
      yearly ? `${name}快乐！💞` : `在一起${occ.n}天啦！💞`,
      ...th.speech, ...(gift ? ['小窝里有份礼物哦 🎁'] : [])] };
  }

  // 小窝币: earned from the pet's growth, NOT from love points — furniture must
  // never compete with real rewards (奶茶/约会). Uses the pet's EXP high-water
  // (base + stored) so the balance can't dip on a punishment settle, a deleted
  // photo, or re-adopting the pet.
  function nestCoinsEarned() {
    // Derive from the PET's EXP, not the couple's raw lifetime score. Basing
    // it on the raw score meant a couple with months of history adopted an egg
    // at 0 EXP but instantly held 691 coins — coins must start from zero for
    // the same reason the pet does. petExp() already carries the stored
    // high-water mark, so this stays monotonic between adoptions.
    return Math.floor(petExp() / 2);
  }
  function decorSpentTotal() {
    return (S.decorOwned || []).reduce((s, r) => s + (parseInt(r.ptsSpent) || 0), 0);
  }

  // Furniture is permanent and belongs to the ROOM, not to the pet — but the
  // coins that bought it were the pet's. Re-adopting resets EXP to 0, so
  // without forgiving the past spend the couple would silently owe it: a room
  // furnished for 300 coins meant re-earning 600 EXP before a single coin
  // reappeared, with nothing on screen explaining the wait. resetPet() banks
  // the running total into eq.sf so the new pet opens with an empty wallet
  // instead of a hidden debt, and later purchases still deduct normally.
  function nestCoinsSpent() {
    const forgiven = (S.equipped && +S.equipped.sf) || 0;
    return Math.max(0, decorSpentTotal() - forgiven);
  }
  function nestCoins() { return Math.max(0, nestCoinsEarned() - nestCoinsSpent()); }

  // ── 🪙 怎么赚小窝币 ─────────────────────────────────────────────
  // Tap any coin counter — the 小窝's, its shop's, 我们的家's — and this opens: what you can spend, what has been earned and
  // spent, today's game coins for each of you, and every way to earn, each with a button that goes there (asked 2026-12-06:
  // 「can show the guide how to earn coin?」). Amounts come from EXP_W and GC_PER / GC_DAY, the numbers the wallet is summed from.
  function coinWays() {
    const c = (w) => w / 2;   // a coin is 2 EXP
    return [
      { k: 'game', ic: '🎮', t: '小游戏每过一关', v: GC_PER, sub: `重玩也算 · 每人每天最多 ${GC_DAY}`, go: '去玩' },
      { k: 'settle', ic: '📅', t: '月末结算', v: c(EXP_W.month), sub: '每个月一次', go: '去积分' },
      { k: 'letter', ic: '💌', t: '写一封情书', v: c(EXP_W.letter), sub: '写给对方', go: '去写' },
      { k: 'photo', ic: '📷', t: '加一张照片', v: c(EXP_W.photo), sub: '在我们的时光', go: '去加' },
      { k: 'flower', ic: '🌸', t: '花园里摘一朵花', v: c(EXP_W.flower), sub: '我们的家 · 浇几天水就开花', go: '去花园' },
      { k: 'points', ic: '⭐', t: '每赚 2 分', v: 1, sub: '加分就算 · 兑换奖励不扣', go: '去记分' },
    ];
  }
  function _coinTap(el) {
    if (!el || el.dataset.cng) return;
    _coinCss(); el.dataset.cng = '1'; el.setAttribute('role', 'button'); el.tabIndex = 0; el.title = '怎么赚小窝币';
    const go = (e) => { e.stopPropagation(); e.preventDefault(); openCoinGuide(); };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') go(e); });
  }
  function _coinCss() {
    if (document.getElementById('cng-css')) return;
    const st = document.createElement('style'); st.id = 'cng-css';
    st.textContent = `
.cng-root{position:fixed;inset:0;z-index:175;display:flex;align-items:flex-end;justify-content:center}
.cng-veil{position:absolute;inset:0;background:rgba(20,16,40,.42)}
.cng-card{position:relative;width:min(440px,100%);max-height:min(92vh,760px);overflow:auto;overscroll-behavior:contain;box-sizing:border-box;padding:20px 18px calc(18px + env(safe-area-inset-bottom,0px));border-radius:24px 24px 0 0;background:var(--card,#fff);color:var(--text,#2D2A3E);box-shadow:0 -10px 40px rgba(30,20,60,.25)}
@media (min-width:600px){.cng-root{align-items:center}.cng-card{border-radius:24px}}
@media (prefers-reduced-motion:no-preference){.cng-card{animation:cng-up .26s ease-out}@keyframes cng-up{from{transform:translateY(24px);opacity:0}}}
.cng-x{position:absolute;top:10px;right:10px;width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:20px;cursor:pointer}
.cng-card h2{margin:2px 44px 14px 2px;font-size:20px;font-weight:900}
.cng-wallet{padding:14px 16px;border-radius:18px;background:linear-gradient(135deg,#FFF3C4,#FFD98A);color:#5A3B00;box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 6px 16px rgba(214,150,30,.22)}
.cng-now{display:flex;align-items:baseline;gap:8px}.cng-now b{font-size:32px;font-weight:900;font-variant-numeric:tabular-nums}.cng-now span{font-size:14px;font-weight:700}
.cng-sum{margin-top:2px;font-size:13px;font-weight:600;opacity:.85}
.cng-pet{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;font-weight:700}
.cng-pet button,.cng-row button{flex:none;min-width:64px;min-height:40px;padding:0 12px;border:0;border-radius:99px;background:#FF8FB1;color:#fff;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
.cng-today{margin:14px 2px 4px;display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:6px 10px;font-size:13px;font-weight:700}
.cng-bar{height:8px;border-radius:99px;background:rgba(127,127,160,.2);overflow:hidden}.cng-bar i{display:block;height:100%;width:calc(var(--p) * 100%);border-radius:inherit;background:linear-gradient(90deg,#FFC94D,#FF9F43)}
.cng-today b{font-variant-numeric:tabular-nums}
.cng-list{list-style:none;margin:10px 0 0;padding:0}
.cng-row{display:flex;align-items:center;gap:10px;padding:10px 2px;border-top:1px solid rgba(127,127,160,.16)}
.cng-ic{flex:none;width:40px;height:40px;display:grid;place-items:center;border-radius:12px;background:rgba(127,127,160,.12);font-size:21px}
.cng-tx{flex:1;min-width:0;display:flex;flex-direction:column}.cng-tx b{font-size:15px;font-weight:800}.cng-tx small{font-size:12px;color:var(--sub-ink,#6E6A85)}
.cng-v{flex:none;font-weight:900;font-size:16px;color:#C98500;font-variant-numeric:tabular-nums}
.cng-foot{margin:12px 2px 0;font-size:12px;line-height:1.6;color:var(--sub-ink,#6E6A85)}
.cng-how{display:inline-grid;place-items:center;width:17px;height:17px;margin-left:6px;border-radius:50%;background:#E0A21B;color:#fff;font-size:11px;font-weight:900;line-height:1;vertical-align:1px}
#decor-coins{white-space:nowrap}
html[data-theme="dark"] .cng-wallet{background:linear-gradient(135deg,#5B4610,#7A5A12);color:#FFE9A8}
html[data-theme="dark"] .cng-v{color:#FFD15C}
html[data-theme="dark"] .cng-pet button,html[data-theme="dark"] .cng-row button{background:#E2648C}
[data-cng]{cursor:pointer}`;
    document.head.appendChild(st);
  }
  function openCoinGuide() {
    _coinCss(); closeCoinGuide();
    const me = _me(), other = me === 'char2' ? 'char1' : 'char2', nm = (c) => _escHtml(c === 'char2' ? (S.charName2 || 'YY') : (S.charName1 || 'CS'));
    const fmt = (n) => Math.max(0, Math.round(n)).toLocaleString('en-US');
    const mine = gcToday(_gcMap()), theirs = S.usingSN ? Math.max(0, S.gcPartnerToday || 0) : null;
    const bar = (who, n) => `<span>${who}</span><span class="cng-bar"><i style="--p:${Math.min(1, n / GC_DAY).toFixed(3)}"></i></span><b>${n}/${GC_DAY}</b>`;
    const wallet = S.petSpecies
      ? `<div class="cng-wallet"><div class="cng-now"><b>🪙 ${fmt(nestCoins())}</b><span>现在可以花</span></div><div class="cng-sum">一共赚过 ${fmt(nestCoinsEarned())} · 花掉 ${fmt(nestCoinsSpent())}</div></div>`
      : `<div class="cng-wallet cng-pet"><span>还没有小宠物 · 小窝币从领养那天开始算</span><button data-go="adopt">去领养</button></div>`;
    const root = document.createElement('div'); root.className = 'cng-root';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'cng-t');
    root.innerHTML = `<div class="cng-veil" data-go="x"></div><div class="cng-card">
<button class="cng-x" data-go="x" aria-label="关闭">✕</button>
<h2 id="cng-t">🪙 怎么赚小窝币</h2>${wallet}
<div class="cng-today">${bar('今天小游戏 · ' + nm(me), mine)}${theirs != null ? bar(nm(other), theirs) : ''}</div>
<ul class="cng-list">${coinWays().map(w => `<li class="cng-row" data-k="${w.k}"><span class="cng-ic">${w.ic}</span><span class="cng-tx"><b>${w.t}</b><small>${w.sub}</small></span><span class="cng-v">+${w.v}</span><button data-go="${w.k}">${w.go}</button></li>`).join('')}</ul>
<p class="cng-foot">两个人一个钱包，从领养${S.petSpecies ? _escHtml(petName()) : '小宠物'}那天开始算；花掉的、删掉的照片都不会扣回。<br>能买：${S.petSpecies ? _escHtml(petName()) + '的小窝' : '小窝'}和我们的家的家具、房子升级。</p></div>`;
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) coinGo(b.dataset.go); });
    root._key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeCoinGuide(); } };
    document.addEventListener('keydown', root._key, true);
    document.body.appendChild(root);
    root.querySelector('.cng-x').focus({ preventScroll: true });
  }
  function closeCoinGuide() {
    const r = document.querySelector('.cng-root'); if (!r) return;
    document.removeEventListener('keydown', r._key, true); r.remove();
  }
  function coinGo(k) {
    closeCoinGuide();
    if (k === 'x') return;
    const H = window.HomeGame;
    // already in 我们的家: the garden is right there
    if (k === 'flower' && H && H.isOpen && H.isOpen()) { H.sheet('garden'); return; }
    closeHome();
    if (document.getElementById('pet-page')?.classList.contains('open')) closePetHome();
    if (k === 'game') return openGames();
    if (k === 'settle') return _setTab('points');
    if (k === 'letter') return showLetters();
    if (k === 'photo') return showLovePage();
    if (k === 'flower') return openHome();
    if (k === 'points') return openAdd();
    if (k === 'adopt') return openPetAdopt();
  }

  const decorOwns = (id) => !!DECOR[id]?.free ||
    (S.decorOwned || []).some(r => r.itemId === id);

  // Seasonal stock: an item with a date window is only BUYABLE in season, but
  // once owned it stays usable forever — never confiscate what they paid for.
  /* A piece is on sale when today falls in its MM-DD window — and, if it
     carries a `year`, only during THAT year.

     Year-locked pieces are the point of the whole thing: the room is a memory
     box, so 2026's 中秋 lantern should mean "our first 中秋", not "a lantern".
     Miss a year and it is gone; buy it and you keep it forever, out of season
     and out of year, because taking back something someone paid for would be
     indefensible (see decorOwns in the shop filter).                        */
  function decorInSeason(item, d = now()) {
    if (item.retired) return false;   // not sold any more; an owned one stays and works
    if (item.anniv) {
      const w = _annivGiftWindow(item.anniv);
      return !!w && d >= w.start && d <= w.end;
    }
    if (!item.from || !item.to) return true;
    if (item.year && item.year !== d.getFullYear()) return false;
    const md = `${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const inWindow = item.from <= item.to
      ? (md >= item.from && md <= item.to)
      : (md >= item.from || md <= item.to);   // window wrapping new year
    return inWindow;
  }

  /* 周年礼物 — free, and on the shelf for the eight days from THAT
     anniversary. The date comes from start_date (2/29 couples get 2/28, the
     same rule as annivOccasion), never from a MM-DD table: a second copy of
     the date is exactly the drift §3.1 was about. Each anniversary happens
     once, so these are one-time pieces without needing a `year`. */
  const ANNIV_GIFT_DAYS = 8;
  function _annivGiftWindow(n, start = S.startDate) {
    if (!start) return null;
    const [y, m, dd] = String(start).slice(0, 10).split('-').map(Number);
    if (!y || !m || !dd) return null;
    const yy = y + n;
    const day = (m === 2 && dd === 29 && !_anvLeap(yy)) ? 28 : dd;
    return { start: new Date(yy, m - 1, day),
             end:   new Date(yy, m - 1, day + ANNIV_GIFT_DAYS - 1, 23, 59, 59) };
  }

  // Label for the shop badge: 「2026 中秋限定」 for a one-year piece,
  // 「中秋限定」 for one that comes back every year, 「两周年限定」 for a gift.
  function decorSeasonLabel(item) {
    if (item.anniv) return `${_anvLabel(item.anniv)}限定`;
    if (!item.season) return '';
    return item.year ? `${item.year} ${item.season}限定` : `${item.season}限定`;
  }

  /* Equipped state — one small JSON blob on u_love_config. Bounded by design
     (8 keys), so it can never outgrow the field the way an owned-list would. */
  /* Placement model: a FLAT LIST, not fixed slots — the couple asked to place
     as many pieces as they own and resize each one. Each entry is kept short
     ({i,x,y,s}) and rounded to 1dp because the whole layout has to fit in the
     u_pet_equipped string field.
       i = catalog id · x,y = % of the room (anchored bottom-centre)
       s = size multiplier applied on top of the catalog's ratio */
  function defaultEquipped() {
    return { paper:'', mat:'', outfit:'', sf:0, items:[
      { i:'pic_couple', x:16, y:30, s:1 },
      { i:'plant_pot',  x:16, y:87, s:1 },
      // 78, not 84: the sofa is the widest starter (~38% of a 390px room), so
      // at 84 its right arm was clipped by the room's overflow:hidden. Wider
      // screens were fine, which is exactly why it went unnoticed.
      { i:'sofa_blue',  x:78, y:87, s:1 },
    ]};
  }
  const _r1 = (n) => Math.round(n * 10) / 10;

  // u_pet_equipped is String(1000) in ServiceNow. The old verbose encoding
  // cost ~45 chars per piece, so a room hit the ceiling at 21 items — and
  // ServiceNow truncates silently, which fed parseEquipped invalid JSON and
  // reset the whole room to the 3 starter pieces. With seasonal furniture
  // added every season the catalog only grows, so the layout is stored
  // compactly instead: "id,x,y" (plus ",scale" only when it isn't 1), which
  // is ~21 chars a piece and leaves room for the catalog to keep growing.
  const EQ_MAX = 1000;

  /* The saved room stores a two-letter CODE per piece, not its id.
     Ids are readable (`mooncake_box_27`) but average 11 characters, and with
     32 pieces they alone ate 349 of the 1000 the field allows — a fully
     furnished room was at 939/1000 with only 6% spare, which would have
     started truncating rooms within two more years of keepsakes.
     `k` is explicit in the catalog and must NEVER be reassigned: it is the
     only thing linking a saved room to its furniture. Ids stay as they are,
     because the ServiceNow bag rows reference them.                         */
  const _codeOf = {}, _byCode = {};
  for (const [id, it] of Object.entries(DECOR)) {
    if (!it.k) continue;
    if (_byCode[it.k]) console.error('DUPLICATE decor code', it.k, id, _byCode[it.k]);
    _codeOf[id] = it.k; _byCode[it.k] = id;
  }

  function encodeEquipped(eq) {
    const it = (eq.items || []).map(o => {
      const sc = _r1(o.s);
      const z  = Math.round(+o.z || 0);          // depth override, usually 0
      const base = `${_codeOf[o.i] || o.i},${_r1(o.x)},${_r1(o.y)}`;
      // Only pieces the couple actually re-stacked pay for the extra field.
      if (z) return `${base},${sc},${z}`;
      return sc === 1 ? base : `${base},${sc}`;
    });
    const out = { p: eq.paper || '', m: eq.mat || '', o: eq.outfit || '', it };
    if (+eq.sf > 0) out.sf = +eq.sf;
    return JSON.stringify(out);
  }

  // Last line of defence: if a blob was truncated anyway (an older oversized
  // row, a hand-edited field), rescue every COMPLETE record rather than
  // throwing the couple's whole room away.
  function salvageEquipped(raw) {
    if (!raw || raw.length < 20) return null;
    const items = [];
    // The optional 5th field is the manual layer (§7.245) and can be negative
    // — a pattern without it silently dropped every piece the couple had
    // re-stacked, which is exactly the rescue this exists to perform.
    const re = /"([a-z0-9_]+),([\d.]+),([\d.]+)(?:,([\d.]+)(?:,(-?\d+))?)?"/g;
    let m;
    while ((m = re.exec(raw))) items.push({ i: _byCode[m[1]] || m[1], x:+m[2], y:+m[3], s:m[4] ? +m[4] : 1, z:m[5] ? +m[5] : 0 });
    if (!items.length) return null;
    const g = (k) => (new RegExp(`"${k}":"([^"]*)"`).exec(raw) || ['', ''])[1];
    return { paper: g('p') || g('paper'), mat: g('m') || g('mat'),
             outfit: g('o') || g('outfit'),
             sf: +((/"sf":(\d+)/.exec(raw) || ['', 0])[1]) || 0, items };
  }

  function parseEquipped(raw) {
    try {
      const e = JSON.parse(raw || '{}');
      let items = [];
      if (Array.isArray(e.it)) {                    // compact format
        items = e.it.map(str => {
          const [i, x, y, sc, z] = String(str).split(',');
          // Accept a code OR a bare id: rooms saved before codes existed still
          // carry full ids, and must keep loading exactly as they did.
          return { i: _byCode[i] || i || '',
                   x: Number.isFinite(+x)  ? +x  : 50,
                   y: Number.isFinite(+y)  ? +y  : 80,
                   s: Number.isFinite(+sc) ? +sc : 1,
                   z: Number.isFinite(+z)  ? +z  : 0 };
        }).filter(o => o.i);
        return { paper: e.p || '', mat: e.m || '', outfit: e.o || '',
                 sf: (+e.sf > 0) ? +e.sf : 0, items };
      }
      if (Array.isArray(e.items)) {
        items = e.items.map(o => ({
          i: o.i || o.id || '',
          x: Number.isFinite(+o.x) ? +o.x : 50,
          y: Number.isFinite(+o.y) ? +o.y : 80,
          s: Number.isFinite(+o.s) ? +o.s : 1,
        })).filter(o => o.i);
      } else if (Array.isArray(e.wall) || Array.isArray(e.floor)) {
        // Migrate the old fixed-slot layout so nothing is lost
        const home = { wall:[{x:16,y:30},{x:45,y:32}], floor:[{x:16,y:87},{x:84,y:87},{x:34,y:70}] };
        ['wall','floor'].forEach(kind => (e[kind] || []).forEach((v, idx) => {
          const id = typeof v === 'string' ? v : (v && v.id) || '';
          if (!id) return;
          const h = home[kind][idx] || { x:50, y:80 };
          items.push({ i:id,
            x: (v && Number.isFinite(+v.x)) ? +v.x : h.x,
            y: (v && Number.isFinite(+v.y)) ? +v.y : h.y, s:1 });
        }));
      } else {
        const def = defaultEquipped();
        def.sf = (+e.sf > 0) ? +e.sf : 0;
        return def;
      }
      // sf = 小窝币 already spent that has been forgiven (see nestCoinsSpent)
      return { paper: e.paper || '', mat: e.mat || '', outfit: e.outfit || '',
               sf: (+e.sf > 0) ? +e.sf : 0, items };
    } catch { return salvageEquipped(raw) || defaultEquipped(); }
  }

  async function saveEquipped() {
    // Round before saving: the whole layout must fit in u_pet_equipped
    (S.equipped.items || []).forEach(o => { o.x = _r1(o.x); o.y = _r1(o.y); o.s = _r1(o.s); });
    const blob = encodeEquipped(S.equipped);
    if (blob.length > EQ_MAX) {          // never let the field truncate silently
      showToast('小窝摆太满啦，先收起一件再摆 🧺');
      return false;
    }
    try {
      await Data.saveConfig({ petEquipped: blob });
      _markRoomSynced();          // our own change is not "someone else edited"
      return true;
    } catch (err) { showToast('保存失败: ' + err.message); return false; }
  }

  /* ── Pet artwork ──
     One parametric SVG per species. Soft radial shading, real paws and tails,
     and — importantly — ears drawn OUTSIDE the head silhouette: an earlier
     version tucked them behind the head ellipse, which made every species
     render as the same featureless snowman. */
  let _svgUid = 0;

  function petSvg(stageIdx, sp = petSpecies(), outfitOverride = '', forceCrown = false) {
    const uid = 'pg' + (++_svgUid);
    const grad = `
      <defs>
        <radialGradient id="${uid}" cx="34%" cy="26%" r="82%">
          <stop offset="0%"   stop-color="#FFFFFF" stop-opacity="0.96"/>
          <stop offset="52%"  stop-color="${sp.body}"/>
          <stop offset="100%" stop-color="${sp.shade}"/>
        </radialGradient>
      </defs>`;
    const FILL = `url(#${uid})`;
    const LINE = sp.shade;

    if (stageIdx === 0) {   // 🥚 egg — species reads only through its colour
      return `<svg class="pet-svg" viewBox="0 -26 120 176">${grad}
        <ellipse cx="60" cy="139" rx="27" ry="5.5" fill="rgba(0,0,0,0.14)"/>
        <path d="M 60 50 C 88 50 96 92 96 104 C 96 124 80 136 60 136
                 C 40 136 24 124 24 104 C 24 92 32 50 60 50 Z"
              fill="${FILL}" stroke="${LINE}" stroke-width="1.8"/>
        <ellipse cx="47" cy="82"  rx="8"  ry="10" fill="${sp.accent}" opacity="0.26"/>
        <ellipse cx="74" cy="104" rx="6.5" ry="8" fill="${sp.accent}" opacity="0.22"/>
        <ellipse cx="63" cy="68"  rx="4.5" ry="6" fill="${sp.accent}" opacity="0.2"/>
        <path d="M 42 96 L 52 90 L 48 102 L 60 96 L 56 108 L 68 102"
              stroke="${LINE}" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.7"/>
      </svg>`;
    }

    // Head shrinks relative to the body as it matures — that proportion shift
    // is what actually reads as "growing up", more than raw size does.
    const headR = [0, 31, 29, 27, 26][stageIdx];
    const bodyW = [0, 25, 31, 35, 38][stageIdx];
    const bodyH = [0, 24, 29, 33, 35][stageIdx];
    const headY = [0, 56, 54, 52, 50][stageIdx];
    const bodyY = [0, 102, 100, 98, 97][stageIdx];
    const headTop = headY - headR * 0.92;

    // Tails sit behind the body and give each species a distinct silhouette
    const tail = {
      floppy: `<path d="M ${60+bodyW*0.82} ${bodyY+4} q 20 -4 16 -22 q -1 -6 -6 -5 q -4 1 -3 6 q 2 12 -12 15 z"
                     fill="${FILL}" stroke="${LINE}" stroke-width="1.5" stroke-linejoin="round"/>`,
      pointy: `<path d="M ${60+bodyW*0.8} ${bodyY+6} q 26 2 26 -22 q 0 -8 -7 -8 q -6 0 -5 7 q 1 14 -15 15 z"
                     fill="${FILL}" stroke="${LINE}" stroke-width="1.5" stroke-linejoin="round"/>`,
      long:   `<circle cx="${60+bodyW*0.92}" cy="${bodyY+6}" r="9" fill="${FILL}" stroke="${LINE}" stroke-width="1.5"/>`,
      none:   '',
    }[sp.ear] || '';

    // Ears are positioned to clear the head outline so the species is legible
    const ears = {
      floppy: `<ellipse cx="${60-headR*1.02}" cy="${headY+7}" rx="10.5" ry="19"
                        fill="${FILL}" stroke="${LINE}" stroke-width="1.6"
                        transform="rotate(-16 ${60-headR*1.02} ${headY+7})"/>
               <ellipse cx="${60+headR*1.02}" cy="${headY+7}" rx="10.5" ry="19"
                        fill="${FILL}" stroke="${LINE}" stroke-width="1.6"
                        transform="rotate(16 ${60+headR*1.02} ${headY+7})"/>`,
      pointy: `<path d="M ${60-headR*0.74} ${headTop+9} L ${60-headR*0.96} ${headTop-19} L ${60-headR*0.16} ${headTop+2} Z"
                     fill="${FILL}" stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"/>
               <path d="M ${60-headR*0.7} ${headTop+6} L ${60-headR*0.84} ${headTop-11} L ${60-headR*0.3} ${headTop+1} Z"
                     fill="${sp.accent}" opacity="0.4"/>
               <path d="M ${60+headR*0.74} ${headTop+9} L ${60+headR*0.96} ${headTop-19} L ${60+headR*0.16} ${headTop+2} Z"
                     fill="${FILL}" stroke="${LINE}" stroke-width="1.6" stroke-linejoin="round"/>
               <path d="M ${60+headR*0.7} ${headTop+6} L ${60+headR*0.84} ${headTop-11} L ${60+headR*0.3} ${headTop+1} Z"
                     fill="${sp.accent}" opacity="0.4"/>`,
      long:   `<ellipse cx="${60-13}" cy="${headTop-16}" rx="7.5" ry="24" fill="${FILL}" stroke="${LINE}" stroke-width="1.6"
                        transform="rotate(-10 ${60-13} ${headTop-16})"/>
               <ellipse cx="${60-13}" cy="${headTop-16}" rx="3.4" ry="16" fill="${sp.accent}" opacity="0.35"
                        transform="rotate(-10 ${60-13} ${headTop-16})"/>
               <ellipse cx="${60+13}" cy="${headTop-16}" rx="7.5" ry="24" fill="${FILL}" stroke="${LINE}" stroke-width="1.6"
                        transform="rotate(10 ${60+13} ${headTop-16})"/>
               <ellipse cx="${60+13}" cy="${headTop-16}" rx="3.4" ry="16" fill="${sp.accent}" opacity="0.35"
                        transform="rotate(10 ${60+13} ${headTop-16})"/>`,
      none:   `<path d="M ${60-4} ${headTop+3} q 3 -13 11 -8 q 6 4 1 9"
                     stroke="${sp.accent}" stroke-width="3.4" fill="none" stroke-linecap="round"/>`,
    }[sp.ear] || '';

    const eyeY  = headY + 3;
    const eyeDX = headR * 0.4;
    const eyeR  = stageIdx <= 2 ? 5.6 : 5;

    const shellHat = stageIdx === 1
      ? `<path d="M ${60-21} ${headTop+7} q 21 -17 42 0 l -7 6 l -8 -6 l -7 7 l -8 -6 z"
               fill="#FFFDF6" stroke="${LINE}" stroke-width="1.5" stroke-linejoin="round"/>` : '';
    // Final stage floats a halo instead of a crown: a crown occupies exactly
    // the pointy/long ear zone and hid them entirely.
    const halo = stageIdx === 4
      ? `<ellipse cx="60" cy="${headTop-26}" rx="20" ry="5.6" fill="none" stroke="#FFD24A" stroke-width="4.2"/>
         <ellipse cx="60" cy="${headTop-26}" rx="20" ry="5.6" fill="none" stroke="#FFF3B0" stroke-width="1.4"/>` : '';
    const scarf = stageIdx >= 2
      ? `<path d="M ${60-14} ${headY+headR*0.78} q 14 9 28 0 l 3 7 q -17 10 -34 0 z"
               fill="${sp.accent}"/>
         <path d="M ${60+9} ${headY+headR*0.86+4} l 9 12 l -8 2 l -5 -11 z" fill="${sp.accent}"/>` : '';

    const nose = sp.ear === 'none'
      ? `<ellipse cx="60" cy="${eyeY+10}" rx="3" ry="2.2" fill="${sp.shade}"/>`
      : `<path d="M ${60-5} ${eyeY+8} q 5 6 10 0 q -5 4 -10 0 z" fill="#2A2A2A"/>
         <ellipse cx="60" cy="${eyeY+8}" rx="4.6" ry="3.2" fill="#2A2A2A"/>`;
    const whiskers = sp.ear === 'pointy'
      ? `<g stroke="${LINE}" stroke-width="1.3" stroke-linecap="round" opacity="0.8">
           <path d="M ${60-13} ${eyeY+9} L ${60-30} ${eyeY+6}"/>
           <path d="M ${60-13} ${eyeY+12} L ${60-30} ${eyeY+14}"/>
           <path d="M ${60+13} ${eyeY+9} L ${60+30} ${eyeY+6}"/>
           <path d="M ${60+13} ${eyeY+12} L ${60+30} ${eyeY+14}"/>
         </g>` : '';

    // Outfits are drawn into the SVG, never overlaid with absolute positioning
    // — the pet scales with its level and an overlay would drift off it.
    // Player choice wins; the theme only dresses the pet if they haven't.
    const _th = currentTheme();
    const outfitId = outfitOverride || (S.equipped && S.equipped.outfit) || (_th && _th.outfit) || '';
    const outfitArt = outfitArtFor(DECOR[outfitId]?.draw, headTop, headY, headR)
      // a birthday crown on top — unless the outfit is itself a hat
      + (((forceCrown || (_th && _th.bday)) && !/Hat$/.test(DECOR[outfitId]?.draw || '')) ? outfitArtFor('crown', headTop, headY, headR) : '');

    return `<svg class="pet-svg" viewBox="0 -26 120 176">${grad}
      <ellipse cx="60" cy="139" rx="${bodyW*0.86}" ry="5.5" fill="rgba(0,0,0,0.14)"/>
      ${tail}
      <ellipse cx="${60-bodyW*0.52}" cy="134" rx="9.5" ry="6" fill="${FILL}" stroke="${LINE}" stroke-width="1.5"/>
      <ellipse cx="${60+bodyW*0.52}" cy="134" rx="9.5" ry="6" fill="${FILL}" stroke="${LINE}" stroke-width="1.5"/>
      <ellipse class="pet-body" cx="60" cy="${bodyY}" rx="${bodyW}" ry="${bodyH}" fill="${FILL}" stroke="${LINE}" stroke-width="1.8"/>
      <ellipse cx="60" cy="${bodyY+bodyH*0.24}" rx="${bodyW*0.56}" ry="${bodyH*0.5}" fill="#FFFFFF" opacity="0.4"/>
      <ellipse cx="${60-bodyW*0.86}" cy="${bodyY+bodyH*0.3}" rx="7.5" ry="10" fill="${FILL}" stroke="${LINE}" stroke-width="1.5"
               transform="rotate(-12 ${60-bodyW*0.86} ${bodyY+bodyH*0.3})"/>
      <ellipse cx="${60+bodyW*0.86}" cy="${bodyY+bodyH*0.3}" rx="7.5" ry="10" fill="${FILL}" stroke="${LINE}" stroke-width="1.5"
               transform="rotate(12 ${60+bodyW*0.86} ${bodyY+bodyH*0.3})"/>
      ${ears}
      <ellipse class="pet-head" cx="60" cy="${headY}" rx="${headR}" ry="${headR*0.92}" fill="${FILL}" stroke="${LINE}" stroke-width="1.8"/>
      ${scarf}${shellHat}${halo}${outfitArt}
      <ellipse cx="${60-eyeDX}" cy="${eyeY}" rx="${eyeR}" ry="${eyeR*1.06}" fill="#2A2A2A"/>
      <ellipse cx="${60+eyeDX}" cy="${eyeY}" rx="${eyeR}" ry="${eyeR*1.06}" fill="#2A2A2A"/>
      <circle cx="${60-eyeDX+2}" cy="${eyeY-2}" r="1.9" fill="#fff" opacity="0.95"/>
      <circle cx="${60+eyeDX+2}" cy="${eyeY-2}" r="1.9" fill="#fff" opacity="0.95"/>
      <ellipse cx="${60-headR*0.68}" cy="${eyeY+9}" rx="6.2" ry="3.8" fill="${sp.accent}" opacity="0.34"/>
      <ellipse cx="${60+headR*0.68}" cy="${eyeY+9}" rx="6.2" ry="3.8" fill="${sp.accent}" opacity="0.34"/>
      ${whiskers}${nose}
      <path d="M ${60-7} ${eyeY+13} q 7 7 14 0" stroke="#2A2A2A" stroke-width="2" fill="none" stroke-linecap="round"/>
    </svg>`;
  }

  /* ── Home banner ── */
  function renderPetBanner() {
    try { _mgHomeCard(); } catch (e) {}
    try { _homeCard(); } catch (e) {}
    const el = document.getElementById('pet-banner');
    if (!el) return;
    if (!S.petSpecies) {
      el.innerHTML = `<div class="pet-adopt" onclick="App.openPetAdopt()">
        <span class="pet-adopt-ico">🥚</span>
        <div>
          <div class="pet-adopt-title">领养你们的小家伙</div>
          <div class="pet-adopt-sub">一起养大它，看着它慢慢长大 →</div>
        </div>
      </div>`;
      return;
    }
    const st = petStageInfo();
    const mood = petMood();
    const face = petMoodFace(mood);
    el.innerHTML = `<div class="pet-banner-box ${face.cls}" onclick="App.showPetHome()">
      <div class="pet-banner-avatar">${petSvg(st.idx)}</div>
      <div class="pet-banner-info">
        <div class="pet-banner-top">
          <span class="pet-banner-name">${_escHtml(nestName())}</span>
          <span class="pet-banner-lv">Lv.${st.stage.lv} ${st.stage.name}</span>
          <span class="pet-banner-mood">${face.emoji}</span>
          <span class="pet-banner-moodtxt">${face.label}</span>
        </div>
        <div class="pet-exp-track"><div class="pet-exp-fill" style="width:${st.pct}%"></div></div>
        <div class="pet-banner-say">「${_escHtml(petSpeech())}」</div>
      </div>
      <div class="tb-right">
        <div class="tb-next">EXP ${st.exp} <span class="tb-left">${
          st.next ? `还差 ${st.toNext}` : '已圆满 👑'}</span></div>
        <div class="pet-banner-arrow">›</div>
      </div>
    </div>`;
  }

  /* ── Adoption ── */
  function openPetAdopt() {
    const grid = document.getElementById('pet-species-grid');
    grid.innerHTML = Object.values(PET_SPECIES).map(sp =>
      `<div class="pet-pick ${S.petPick === sp.key ? 'on' : ''}" onclick="App.pickPetSpecies('${sp.key}')">
        <div class="pet-pick-art">${petSvg(2, sp)}</div>
        <div class="pet-pick-name">${sp.emoji} ${sp.label}</div>
        <div class="pet-pick-tone">${sp.tone === 'baby' ? '会叫你们爸爸妈妈' : '会叫你们主人'}</div>
      </div>`).join('');
    openModal('modal-pet-adopt');
  }

  function pickPetSpecies(key) {
    S.petPick = key;
    document.querySelectorAll('.pet-pick').forEach((el, i) => {
      el.classList.toggle('on', Object.keys(PET_SPECIES)[i] === key);
    });
  }

  async function confirmAdopt() {
    const key  = S.petPick;
    const name = document.getElementById('pet-name-input').value.trim();
    if (!key)  { showToast('先选一个小家伙吧 🥚'); return; }
    if (!name) { showToast('给它取个名字吧'); return; }
    // Everything earned before this moment belongs to the couple's past, not
    // to the pet — snapshot it so the pet genuinely hatches at 0 EXP.
    // and only with ALL of it: a history that failed to load once made the new egg Lv.5 (Part 2)
    if (!(await _loadStatsSources(true))) { showToast('网络不太好，等一下再试'); return; }
    const base = petExpDerived();
    S.petSpecies = key; S.petName = name; S.petBase = base; S.petExpStored = 0;
    try {
      await Data.saveConfig({ petSpecies: key, petName: name, petBase: base, petExp: 0 });
      closeModal('modal-pet-adopt');
      spawnConfetti();
      showToast(`🎉 ${name} 加入了你们的小窝！`);
      renderPetBanner();
    } catch (err) {
      showToast('保存失败: ' + err.message);
    }
  }

  /* ── Pet home (小窝) ── */
  let _petTaps = 0;

  async function showPetHome() {
    if (!S.petSpecies) { openPetAdopt(); return; }
    document.getElementById('pet-page')?.classList.add('open');
    // Both before the room can be drawn; neither waits for the other.
    // …and the room as it is NOW: drawing the one loaded at start-up and calling it synced let the first edit save the
    // old room over the partner's newer piece (Part 2: YY's 落地灯 vanished from both rooms). Same round trip.
    const [, owned, room] = await Promise.all([_loadStatsSources(), Data.getDecorOwned().catch(() => null),
      S.usingSN ? snFetch('/config?room=1').catch(() => null) : null]);
    if (owned) S.decorOwned = owned;                 // a failed load keeps what we had (it emptied the wallet's spend)
    if (room && room.petSpecies) {
      S.equipped = parseEquipped(room.petEquipped);
      S.petName = decodeFromSN(room.petName || '') || S.petName;
      S.petSpecies = room.petSpecies;
    }
    renderPetHome();
    _mgDoors();
    _markRoomSynced();
    startPetSync();
    _u3dRoom();
  }

  function closePetHome() {
    stopPetSync();
    document.getElementById('room-sync-banner')?.classList.remove('show');
    document.getElementById('pet-page')?.classList.remove('open');
    renderPetBanner();
  }

  /* ── Room rendering from equipped state ── */
  // The view out of the window is the actual view out of your window: same
  // weather, and at night the same moon phase as the sky outside.
  function renderRoomWeather() {
    const room = document.getElementById('pet-room');
    if (!room) return;
    room.classList.remove('wx-rain', 'wx-thunder', 'wx-snow', 'wx-fog', 'wx-cloudy', 'wx-clear');
    if (_wxKind) room.classList.add('wx-' + _wxKind);

    const win = room.querySelector('.pet-window');
    if (!win) return;
    win.querySelectorAll('.pet-win-drop').forEach(e => e.remove());
    const wet = _wxKind === 'rain' || _wxKind === 'thunder' || _wxKind === 'snow';
    if (wet) {
      const snow = _wxKind === 'snow';
      let h = '';
      for (let i = 0; i < 9; i++) {
        h += `<span class="pet-win-drop${snow ? ' snow' : ''}" style="--x:${6 + i * 10}%;` +
             `--d:${((i * 31) % 20) / 10};--t:${(snow ? 3.2 : 0.75) + ((i * 17) % 5) / 10}s"></span>`;
      }
      win.insertAdjacentHTML('beforeend', h);
    }

    const orb = win.querySelector('.pet-window-orb');
    if (!orb) return;
    const night = room.classList.contains('sky-night');
    orb.innerHTML = night ? moonSvg() : '';
    orb.classList.toggle('is-moon', night);
  }

  function renderRoomItems() {
    const layer = document.getElementById('pet-decor-layer');
    if (!layer) return;
    const eq = S.equipped || (S.equipped = defaultEquipped());

    /* Depth comes from POSITION, the way it does in a real room: the further
       down the screen a piece sits, the nearer it is, so it paints in front.
       A table pushed up against the back wall therefore falls behind a fish
       tank standing higher up, with nobody touching a layer control.

       Two supporting rules:
         · wall pieces are always behind every floor piece — furniture cannot
           be behind the wall it stands against;
         · ties fall back to the order in eq.items, so ⬆️⬇️ still settles two
           pieces at the same height.
       Costs nothing to store: y is already in the blob, and the array order
       is already the array order. z-index carries the result so the DOM order
       never shuffles under the drag handlers (they key off data-i).        */
    const order = _stackOrder(eq.items).map((x, seq) => ({ ...x, z: seq + 1 }));

    layer.innerHTML = order.map(({ o, i, z }) => {
      const it = DECOR[o.i];
      if (!it || (!it.svg && !it.art)) return '';
      const shadow = it.slot === 'wall' ? 'pet-wall-item' : 'pet-floor-item';
      const sel = (S.decorSel === i) ? ' selected' : '';
      return `<div class="decor-piece ${shadow}${sel}" data-i="${i}"
                   style="left:${o.x}%;top:${o.y}%;z-index:${z};font-size:calc(var(--pet-h) * ${it.ratio * (o.s || 1)})"
                   title="${_escHtml(it.name)}">${it.svg || it.art}</div>`;
    }).join('');
    layer.querySelectorAll('.decor-piece').forEach(attachDecorDrag);
    renderDecorHandle();

    // Wallpaper / flooring tint the room itself.
    // CONFLICT RULE: anything the couple BOUGHT always beats the seasonal
    // theme — a season must never paint over wallpaper they spent coins on.
    const room = document.getElementById('pet-room');
    const paper = DECOR[eq.paper], mat = DECOR[eq.mat];
    const th = currentTheme();
    if (room) {
      const skin = paper || (th && th.wall ? { wall: th.wall, floorTone: th.floorTone } : null);
      room.style.background = skin
        ? `linear-gradient(180deg, ${skin.wall[0]} 0%, ${skin.wall[1]} 58%, ${skin.floorTone} 58.2%, ${skin.floorTone} 100%)`
        : '';
      room.style.setProperty('--floor-a', mat ? mat.tone[0] : '');
      room.style.setProperty('--floor-b', mat ? mat.tone[1] : '');
      room.dataset.theme = th ? th.id : '';
      room.dataset.window = th ? (th.window || '') : '';
    }
    renderThemeParticles(th);
  }

  /* ── Keeping the two phones in sync ──
     The room is shared, so a partner rearranging it should show up on your
     screen. We poll rather than push (no websockets available), and we do NOT
     silently re-render: yanking the room out from under someone mid-drag is
     worse than a stale view. Instead a banner offers a refresh, which reloads
     the room only — never a logout. */
  /* Sync cadence. The instance answers a /config poll in ~1.1s (worst seen
     3.5s), so "instant" is not on the table — but 20s felt dead when both of
     you are decorating together. Poll fast in a burst after anything happens,
     then decay, so the average stays close to the old cost:
        active   4s   for 90s after a change or an edit
        settled 12s   for the next 3 min
        idle    30s   thereafter
     Backgrounded tabs poll not at all (checked in checkRoomRemote). */
  const SYNC_FAST = 4000, SYNC_CALM = 12000, SYNC_IDLE = 30000;
  const SYNC_FAST_FOR = 60000, SYNC_CALM_FOR = 180000;
  let _petSyncTimer = null, _petSyncBusy = false, _petSyncAt = 0, _lastLively = 0;

  function _syncGap() {
    const quiet = Date.now() - _lastLively;
    return quiet < SYNC_FAST_FOR ? SYNC_FAST
         : quiet < SYNC_CALM_FOR ? SYNC_CALM : SYNC_IDLE;
  }
  // Anything that suggests the two of you are in there together right now.
  function markLively() { _lastLively = Date.now(); }

  // Order-independent fingerprint of the shared room state
  function _roomSig(eq, name, species) {
    if (!eq) return '';
    const items = (eq.items || []).map(o =>
      `${o.i}:${_r1(o.x)},${_r1(o.y)},${_r1(o.s)},${Math.round(+o.z || 0)}`).sort().join('|');
    return [name || '', species || '', eq.paper || '', eq.mat || '', eq.outfit || '', items].join('~');
  }
  function _markRoomSynced() {
    S.roomSig = _roomSig(S.equipped, S.petName, S.petSpecies);
  }

  // A self-rescheduling timeout rather than setInterval, so the gap can change
  // between ticks without tearing the timer down.
  function startPetSync() {
    stopPetSync();
    if (!S.usingSN) return;          // demo mode has no partner to sync with
    markLively();                    // opening the room counts as activity
    const tick = async () => {
      await checkRoomRemote();
      if (_petSyncTimer !== null) _petSyncTimer = setTimeout(tick, _syncGap());
    };
    _petSyncTimer = setTimeout(tick, _syncGap());
  }
  function stopPetSync() { clearTimeout(_petSyncTimer); _petSyncTimer = null; }

  async function checkRoomRemote() {
    if (document.hidden || _petSyncBusy) return;      // don't poll a background tab
    if (!document.getElementById('pet-page')?.classList.contains('open')) return;
    _petSyncBusy = true;
    try {
      _petSyncAt = Date.now();
      const cfg = await snFetch('/config?room=1');   // just the room: the full answer carries both avatars, every 4–30 s
      const sig = _roomSig(parseEquipped(cfg.petEquipped),
                           decodeFromSN(cfg.petName || ''), cfg.petSpecies || '');
      if (S.roomSig && sig !== S.roomSig) {
        markLively();                       // they're clearly in there too
        // Apply it silently if you're only looking. If you're mid-arrangement
        // — a piece selected, the shop open — pulling the room out from under
        // you would be hostile, so ask instead.
        if (_roomBusyEditing()) showRoomUpdateBanner();
        else await refreshRoom(true);
      }
    } catch { /* offline or hiccup — just try again next tick */ }
    finally { _petSyncBusy = false; }
  }

  function showRoomUpdateBanner() {
    const el = document.getElementById('room-sync-banner');
    if (el) el.classList.add('show');
  }

  // Pulls the shared room again in place. Deliberately does not touch the
  // session — the partner changing the sofa must never log you out.
  // True while the couple could lose work to an auto-refresh.
  function _roomBusyEditing() {
    if (S.decorSel !== null && S.decorSel !== undefined) return true;
    const shop = document.getElementById('modal-decor');
    if (shop && shop.classList.contains('open')) return true;   // modals use .open
    return false;
  }

  async function refreshRoom(quiet) {
    const el = document.getElementById('room-sync-banner');
    try {
      await Data.init({ entries: false });     // re-reads config → equipped/pet
      S.decorOwned = await Data.getDecorOwned();
      S.decorSel = null;
      renderPetHome();
      _markRoomSynced();
      el?.classList.remove('show');
      showToast(quiet ? '✨ 对方刚刚动了小窝' : '🔄 小窝已更新');
    } catch (err) {
      showToast('刷新失败: ' + err.message);
    }
  }

  /* ── Select a piece to resize / remove it ──
     Tap (a press that didn't turn into a drag) selects; the bar then edits
     that one piece. Buttons rather than pinch: pinch fights the page zoom on
     iOS and is far harder to hit accurately with furniture this small. */
  /* Toolbar glyphs are SVG, never emoji.
     ➖ and ➕ (U+2796/U+2795) are *emoji*: the platform paints them in its own
     dark grey and ignores `color`, so on this near-black bar they were all but
     invisible on iOS — reported as "the left and right are very hard to see".
     Stroked SVG inherits currentColor and looks identical everywhere.
     The depth pair used ⬇️⬆️, which read as "move the furniture down/up" —
     the very thing that button must NOT do (§7.245). Two overlapping cards say
     "stacking" instead. `_DH_FILL` is the button's own background, so the near
     card genuinely occludes the far one.                                    */
  /* Back-to-front order of the room. One comparator, shared by the renderer,
     the 置前/置后 action and the buttons' disabled state — three copies of this
     rule would eventually disagree, and a greyed-out button that still works
     (or a live one that does nothing) is worse than either behaviour alone. */
  function _stackOrder(items) {
    return (items || [])
      .map((o, i) => ({ o, i, wall: DECOR[o.i]?.slot === 'wall' }))
      .sort((a, b) =>
        (a.wall !== b.wall) ? (a.wall ? -1 : 1)      // walls to the back
        : ((+a.o.z || 0) - (+b.o.z || 0))            // explicit 置前/置后 wins
        || ((+a.o.y || 0) - (+b.o.y || 0))           // higher up = further away
        || (a.i - b.i));                             // tie → placement order
  }

  // Where the selected piece sits within its own wall/floor group.
  function _stackRank(idx) {
    const items = S.equipped?.items || [];
    const me = items[idx];
    if (!me) return null;
    const wall = DECOR[me.i]?.slot === 'wall';
    const group = _stackOrder(items).filter(x => x.wall === wall);
    return { pos: group.findIndex(x => x.i === idx), size: group.length };
  }

  const _DH_FILL = '#48454F';
  function _dhIcon(k) {
    const s = (d, extra = '') => `<svg class="dh-i" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
      stroke-linejoin="round" aria-hidden="true">${extra}${d}</svg>`;
    switch (k) {
      case 'minus': return s('<path d="M5 12h14"/>');
      case 'plus':  return s('<path d="M12 5v14M5 12h14"/>');
      // Filled card = the piece you are moving. The other card is dimmed, so at
      // 15px you read "which one is solid" instantly instead of comparing two
      // near-identical outlines.
      // The dimming is on the STROKE only: the near card's fill has to stay
      // opaque or the solid card behind it bleeds through and the overlap reads
      // as a smudge instead of one card in front of the other.
      case 'back':  return s('<rect x="9.5" y="9.5" width="11" height="11" rx="2.5" fill="' + _DH_FILL + '" stroke-opacity=".62"/>',
                             '<rect x="3.5" y="3.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none"/>');
      case 'front': return s('<rect x="9.5" y="9.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none"/>',
                             '<rect x="3.5" y="3.5" width="11" height="11" rx="2.5" fill="' + _DH_FILL + '" stroke-opacity=".62"/>');
      case 'trash': return s('<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5 7.6 20h8.8l1.1-13.5M10 10.5v6M14 10.5v6"/>');
      case 'check': return s('<path d="M4.5 12.5 9.5 18 19.5 6.5"/>');
      default: return '';
    }
  }

  function renderDecorHandle() {
    const bar = document.getElementById('decor-handle');
    if (!bar) return;
    const o = (S.equipped?.items || [])[S.decorSel];
    if (!o) { bar.classList.remove('show'); return; }
    const it = DECOR[o.i];
    // A lone piece — or one already at the front/back of its group — has
    // nowhere to go, so those buttons are greyed rather than silently inert.
    const rank = _stackRank(S.decorSel);
    bar.classList.add('show');
    bar.innerHTML = `
      <span class="dh-name">${it ? _escHtml(it.name) : ''}</span>
      <span class="dh-grp">
        <button class="dh-btn" onclick="App.resizeDecor(-1)" aria-label="缩小"
          ${o.s <= DECOR_MIN_SCALE ? 'disabled' : ''}>${_dhIcon('minus')}</button>
        <span class="dh-size">${Math.round((o.s || 1) * 100)}%</span>
        <button class="dh-btn" onclick="App.resizeDecor(1)" aria-label="放大"
          ${o.s >= DECOR_MAX_SCALE ? 'disabled' : ''}>${_dhIcon('plus')}</button>
      </span>
      <span class="dh-grp">
        <button class="dh-btn" onclick="App.layerDecor(-1)" aria-label="放到最后面"
          title="放到最后面" ${rank && rank.pos > 0 ? '' : 'disabled'}>${_dhIcon('back')}</button>
        <button class="dh-btn" onclick="App.layerDecor(1)" aria-label="放到最前面"
          title="放到最前面" ${rank && rank.pos < rank.size - 1 ? '' : 'disabled'}>${_dhIcon('front')}</button>
      </span>
      <button class="dh-btn del" onclick="App.removeSelectedDecor()" aria-label="删除这件">${_dhIcon('trash')}</button>
      <button class="dh-done" onclick="App.finishDecorEdit()">${_dhIcon('check')}完成</button>`;
  }

  /* 完成 — an explicit end to editing, rather than a bare ✕ that reads as
     "dismiss". It also tells the SYNC you are finished: a partner's change is
     held back behind a banner while a piece is selected (§7.24), so the moment
     you are done it can simply land. */
  async function finishDecorEdit() {
    selectDecor(null);
    const banner = document.getElementById('room-sync-banner');
    if (banner?.classList.contains('show')) await refreshRoom(true);
  }

  function selectDecor(i) {
    S.decorSel = (i === null || S.decorSel === i) ? null : i;
    renderRoomItems();
  }

  /* 置于最前 / 置于最后.
     An earlier version did this by editing y, on the theory that depth should
     have one source of truth. It made the button MOVE the furniture across the
     room — press ⬇️ and the table jumped four percent up the floor. A control
     labelled "send backward" must never relocate anything, so depth carries a
     small explicit override instead. It costs two or three characters in the
     blob and only for pieces that were actually re-stacked.                 */
  async function layerDecor(dir) {
    const items = S.equipped?.items || [];
    const me = items[S.decorSel];
    if (!me) return;
    const mine = DECOR[me.i]?.slot === 'wall';
    const peers = items.filter((o, i) =>
      i !== S.decorSel && (DECOR[o.i]?.slot === 'wall') === mine);
    if (!peers.length) return;
    // Already at that end? Bumping z again would look like nothing happened
    // while quietly inflating the number — and every digit costs blob budget
    // (§4.5). The buttons are disabled in this state; this is the backstop.
    const rank = _stackRank(S.decorSel);
    if (rank && (dir > 0 ? rank.pos === rank.size - 1 : rank.pos === 0)) return;
    const zs = peers.map(o => +o.z || 0);
    me.z = dir > 0 ? Math.max(0, ...zs) + 1 : Math.min(0, ...zs) - 1;
    markLively();
    renderRoomItems();
    await saveEquipped();
  }

  async function resizeDecor(dir) {
    const o = (S.equipped?.items || [])[S.decorSel];
    if (!o) return;
    o.s = Math.min(DECOR_MAX_SCALE, Math.max(DECOR_MIN_SCALE, _r1((o.s || 1) + dir * 0.1)));
    renderRoomItems();
    // Growing a piece can push it through the wall, so re-clamp AFTER the
    // render — the new bounds depend on the size it just became.
    if (_clampToRoom(S.decorSel)) renderRoomItems();
    await saveEquipped();
  }

  async function removeSelectedDecor() {
    const o = (S.equipped?.items || [])[S.decorSel];
    if (!o) return;
    await unplaceDecor(o.i);
  }

  /* ── Dragging furniture ──
     Pointer Events (not mouse/touch separately) so one code path covers
     finger and trackpad. Positions are stored as % of the room, so a layout
     arranged on a phone still looks right on an iPad. */
  const DRAG_BOUNDS = {
    floor: { minX: 8, maxX: 92, minY: 62, maxY: 92 },   // must stay on the floor
    wall:  { minX: 8, maxX: 92, minY: 10, maxY: 48 },   // must stay on the wall
  };
  let _dragSaveTimer = null;

  /* The flat 8–92 above clamps the ANCHOR, and the anchor is the bottom-centre
     (`translate(-50%,-100%)`) — so it says nothing about where the piece's
     edges land. A bed dragged to the right and then grown to 180% hung 9px
     out of the room, and further at the true limit. Measuring the rendered
     element gives exact per-piece bounds, which is also more generous: a small
     lamp may now sit closer to the wall than the fixed margin allowed. */
  function _pieceBounds(idx) {
    const items = S.equipped?.items || [];
    const o = items[idx];
    if (!o) return DRAG_BOUNDS.floor;
    const kind = DECOR[o.i]?.slot === 'wall' ? 'wall' : 'floor';
    const b = { ...DRAG_BOUNDS[kind] };
    const room = document.getElementById('pet-room');
    const el = document.querySelector(`#pet-decor-layer .decor-piece[data-i="${idx}"]`);
    if (!room || !el) return b;
    const rr = room.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (!rr.width || !rr.height) return b;
    const halfW = (er.width / rr.width) * 50;          // % of room, either side
    const tall  = (er.height / rr.height) * 100;       // grows upward from y
    b.minX = Math.max(b.minX, halfW);
    b.maxX = Math.min(b.maxX, 100 - halfW);
    b.minY = Math.max(b.minY, tall);                   // keep the top in view
    // A piece wider or taller than its own strip: centre it rather than
    // inverting the range and flinging it to a corner.
    if (b.minX > b.maxX) b.minX = b.maxX = 50;
    if (b.minY > b.maxY) b.minY = b.maxY;
    return b;
  }

  // Nudge a piece back inside after something changed its size. Returns true
  // if it actually moved, so the caller can avoid a pointless re-render.
  function _clampToRoom(idx) {
    const o = (S.equipped?.items || [])[idx];
    if (!o) return false;
    const b = _pieceBounds(idx);
    const x = _r1(Math.min(b.maxX, Math.max(b.minX, +o.x || 50)));
    const y = _r1(Math.min(b.maxY, Math.max(b.minY, +o.y || 80)));
    if (x === _r1(+o.x) && y === _r1(+o.y)) return false;
    o.x = x; o.y = y;
    return true;
  }

  function attachDecorDrag(el) {
    el.addEventListener('pointerdown', (ev) => {
      const room = document.getElementById('pet-room');
      if (!room) return;
      const idx = +el.dataset.i;
      const slot = (S.equipped?.items || [])[idx];
      if (!slot) return;

      ev.preventDefault();
      el.setPointerCapture(ev.pointerId);
      el.classList.add('dragging');
      const rect = room.getBoundingClientRect();
      const b = _pieceBounds(idx);
      let moved = false;
      const startX = ev.clientX, startY = ev.clientY;

      const move = (e) => {
        const x = ((e.clientX - rect.left) / rect.width)  * 100;
        const y = ((e.clientY - rect.top)  / rect.height) * 100;
        slot.x = Math.min(b.maxX, Math.max(b.minX, x));
        slot.y = Math.min(b.maxY, Math.max(b.minY, y));
        el.style.left = slot.x + '%';
        el.style.top  = slot.y + '%';
        // A few px of finger wobble shouldn't count as a drag, or tapping to
        // select would almost never work on a phone.
        if (Math.abs(e.clientX - startX) > 4 || Math.abs(e.clientY - startY) > 4) moved = true;
      };
      const up = () => {
        el.classList.remove('dragging');
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        if (!moved) { selectDecor(+el.dataset.i); return; }
        // Debounced: dragging fires constantly, and each save is a PUT
        clearTimeout(_dragSaveTimer);
        _dragSaveTimer = setTimeout(() => saveEquipped(), 500);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

  // Falling petals / snow / lanterns — purely decorative, click-through.
  function renderThemeParticles(th) {
    const room = document.getElementById('pet-room');
    if (!room) return;
    let layer = room.querySelector('.pet-season-layer');
    if (!th || !th.particle) { layer?.remove(); return; }
    // Keyed on year too, not just th.id: 春节's particle mix depends on the
    // year (生肖), so "still cny" isn't enough to know the layer is still
    // correct — without this, a couple who leave the app open across a
    // Chinese New Year rollover would keep seeing last year's zodiac animal.
    const key = `${th.id}:${now().getFullYear()}`;
    if (layer && layer.dataset.for === key) return;   // already correct
    layer?.remove();
    layer = document.createElement('div');
    layer.className = 'pet-season-layer';
    layer.dataset.for = key;
    layer.innerHTML = Array.from({ length: 7 }, (_, i) =>
      `<span class="pet-season-p" style="--x:${8 + i * 13}%;--d:${(i * 1.7).toFixed(1)}s;--r:${9 + (i % 4) * 3}s">${themeParticle(th, undefined, i)}</span>`
    ).join('');
    room.appendChild(layer);
  }

  /* Home-screen festival ambiance — fireworks / hearts / lanterns / lights /
     boat, layered into .sky-bg. Same dynamic build/teardown pattern as
     renderThemeParticles() above: only priority-10+ festivals with a defined
     `effect` get a layer, torn down the instant the festival ends, so the
     home page's DOM stays exactly as light as it is the other 11 months.
     Ambient seasons (priority 1) deliberately get nothing here — the point
     is that this signals "special day", not year-round decoration. */
  function renderHomeFestival(th, d) {
    const sky = document.querySelector('.sky-bg');
    if (!sky) return;
    let layer = sky.querySelector('.home-fest-layer');
    const active = (th && th.priority >= 10 && th.effect) ? th : null;
    if (!active) { layer?.remove(); return; }
    // Keyed on year too — see the matching note in renderThemeParticles() —
    // and on the name, which is what changes between one 周年 and the next.
    const key = `${active.id}:${active.name}:${(d || now()).getFullYear()}`;
    if (layer && layer.dataset.for === key) return;   // already correct
    layer?.remove();
    layer = document.createElement('div');
    layer.className = 'home-fest-layer';
    layer.dataset.for = key;
    layer.setAttribute('aria-hidden', 'true');

    const particles = Array.from({ length: 6 }, (_, i) =>
      `<span class="fest-p" style="--x:${6 + i * 16}%;--d:${(i * 2.1).toFixed(1)}s;--r:${11 + (i % 4) * 3}s">${themeParticle(active, d, i)}</span>`
    ).join('');

    // Every festival gets an actual centerpiece here, not just a recolored
    // particle — matched in ambition to the fireworks rather than an
    // afterthought next to them. Positions/colors are inline (not CSS
    // nth-of-type — see the lantern note below for why that bit us once
    // already), kept to the top ~20% of the screen: the home page's cards
    // start below that and are opaque, so anything placed lower renders
    // invisibly behind one (found by actually looking at it, §7.1's rule).
    let hero = '';
    if (active.effect === 'fireworks') {
      // Real fireworks only at night (§7.15: gate sky art on data-period,
      // never data-theme) — CSS shows/hides .firework by data-period, so
      // this keeps updating live as the clock crosses into/out of night.
      // Daytime is not left bare, though: confetti is genuinely visible in
      // daylight, so it becomes the day-side hero, the same way summer's
      // particle is a sun by day and fireflies by night (themeParticle).
      // The five dots are now only the still picture for reduced motion; with
      // motion allowed, _fireworksStart() draws real shells on a canvas.
      const fireworks = !_fwReduce() ? '' : Array.from({ length: 5 }, (_, i) =>
        `<span class="firework" style="--x:${14 + i * 18}%;--y:${5 + (i % 3) * 7}%;--fd:${(i * 0.7).toFixed(1)}s"></span>`
      ).join('');
      const palette = active.id === 'cny'
        ? ['#FFD75E', '#FF6B6B', '#FFB25E']
        : ['#FFD75E', '#FF7BA8', '#7EC8FF', '#B18CFF', '#6BE0A6'];
      const confetti = Array.from({ length: 9 }, (_, i) =>
        `<span class="confetti" style="--x:${4 + i * 11}%;--fd:${(i * 0.9).toFixed(1)}s;background:${palette[i % palette.length]}"></span>`
      ).join('');
      hero = fireworks + confetti;
    } else if (active.effect === 'hearts') {
      // A single large glowing heart earns its place next to the fireworks
      // — pulsing rather than bursting, since romance and New Year should
      // not share the same energy, but both need to actually be noticed.
      hero = `<span class="hero-heart">💖</span>`;
    } else if (active.effect === 'lanterns') {
      // A full garland across the top, not two lonely lanterns — same
      // silhouette as the fairy-light string below, different festival.
      // --y sags toward the middle two lanterns (a real string hangs lower
      // at its center under its own weight) rather than sitting dead level —
      // a perfectly straight row read as rigid, not a garland.
      const sag = [0, 12, 20, 20, 12, 0];
      hero = Array.from({ length: 6 }, (_, i) =>
        `<span class="lantern-accent" style="--x:${8 + i * 16}%;--y:${8 + sag[i]}px;--fd:${(i * 0.5).toFixed(1)}s">🏮</span>`
      ).join('');
    } else if (active.effect === 'lights') {
      const lights = Array.from({ length: 8 }, (_, i) =>
        `<span class="fairy-light" style="--x:${4 + i * 12}%;--fd:${(i * 0.3).toFixed(1)}s"></span>`
      ).join('');
      // One Santa silhouette actually crossing the sky reads as an event;
      // eight static twinkling dots alone did not.
      hero = lights + `<span class="sleigh">🎅🛷</span>`;
    } else if (active.effect === 'pumpkins') {
      // A pumpkin garland in daylight (same sagging string as the 中秋
      // lanterns), and after dusk two bats crossing the sky — bats imply
      // night, so CSS only shows them in the dusk/night period (§7.23).
      const sag = [0, 10, 16, 16, 10, 0];
      hero = Array.from({ length: 6 }, (_, i) =>
        `<span class="pumpkin-accent" style="--x:${8 + i * 16}%;--y:${8 + sag[i]}px;--fd:${(i * 0.6).toFixed(1)}s">🎃</span>`
      ).join('') + [0, 1].map(i =>
        `<span class="night-bat" style="--b:${12 + i * 7}%;--bd:${14 + i * 5}s;--fd:${i * 6}s">🦇</span>`
      ).join('');
    } else if (active.effect === 'balloons') {
      // 周年 — the number itself as a gold foil balloon (「2」 on 两周年,
      // 「1000」 on the thousandth day) with a small bunch tied beside it,
      // bobbing in the open band above the cards. Day and night alike: a
      // balloon means a party, not a time of day (§7.23). Placed in px from
      // the CENTRE, not % of the width: spread across the width they sat on
      // the title and behind the ♫/⚙️ buttons, and the gap between those is
      // a fixed ~110px on every phone.
      const tints = ['#FF9DBB', '#F6C760', '#B9A2F2', '#8FD6C2'];
      const spots = [[-20, 40], [14, 26], [30, 46], [45, 18]];   // tucked behind the 2: at 360px it is 18px from the title
      hero = spots.map(([dx, y], i) =>
        `<span class="anniv-balloon" style="--dx:${dx}px;--y:${y}px;--c:${tints[i]};--bd:${(4.2 + i * 0.6).toFixed(1)}s;--fd:${(i * 0.7).toFixed(1)}s"></span>`
      ).join('') + `<span class="anniv-num">${_escHtml(active.num || '')}</span>`;
    } else if (active.effect === 'bunting') {
      // 生日 — a short 生日快乐 garland hung in the gap between the title and
      // the ♫/⚙️ buttons, MEASURED: placed by %, the 「2」 balloons' first try
      // sat on the title (§7.29). Too narrow a gap, and only the sparkles fall.
      const tEl = document.querySelector('.app-title'), hr = document.querySelector('.header-right');
      if (tEl && hr) {
        const rg = document.createRange(); rg.selectNodeContents(tEl);
        const a = rg.getBoundingClientRect().right, b = hr.getBoundingClientRect().left, gap = b - a;
        if (a > 0 && gap > 100) {
          const w = Math.min(176, gap - 14), x = a + (gap - w) / 2, cols = ['#FF9DB6', '#FFD36E', '#9FCFF2', '#B9A2F2'];
          const flags = [14, 38, 62, 86].map((fx, i) => {
            const fy = 4 + 14 * (1 - ((fx - 50) / 48) ** 2);
            return `<path d="M${fx - 10} ${fy - 1}L${fx + 10} ${fy - 1}L${fx} ${fy + 16}z" fill="${cols[i]}" stroke="rgba(0,0,0,.12)" stroke-width=".5"/>`
              + `<text x="${fx}" y="${fy + 8}" text-anchor="middle" font-size="10.5" font-family="Ma Shan Zheng, Kaiti SC, STKaiti, serif" fill="#4B2E3A">${'生日快乐'[i]}</text>`;
          }).join('');
          _bdfStyle();
          hero = `<svg class="bdf-bunting" style="left:${x}px;width:${w}px;height:${(w * .34).toFixed(1)}px" viewBox="0 0 100 34" aria-hidden="true">`
            + `<path d="M2 4Q50 32 98 4" fill="none" stroke="#B49AA8" stroke-width=".8"/>${flags}</svg>`;
        }
      }
    } else if (active.effect === 'boat') {
      // Three boats at different lanes/speeds/delays read as a race —
      // one lone boat drifting by read as a stray decoration. Lanes are
      // --b (a `top` offset, see the CSS) kept inside the same open header
      // band as the fireworks, not spread toward the bottom of the screen —
      // the sky-bg sits behind the WHOLE scrollable home page, so "near the
      // bottom" is behind the card stack for most of a boat's crossing.
      hero = [0, 1, 2].map(i =>
        `<span class="boat" style="--b:${8 + i * 6}%;--bd:${20 + i * 5}s;--fd:${i * 4}s">${active.emoji}</span>`
      ).join('');
    }

    layer.innerHTML = particles + hero;
    sky.appendChild(layer);
    // 跨年, 春节 and the couple's own 周年 get the full show — 周年 in pink and gold
    // with hearts in it; 情人节 a slower one, since it already has its big heart.
    const show = { nye: 'nye', cny: 'cny', anniv: 'anniv', vday: 'love' }[active.id];
    if (show && !_fwReduce()) _fireworksStart(layer, show);
  }

  /* 烟花 — drawn on a canvas, because six box-shadow dots never read as a
     firework. A shell climbs on a spark trail and bursts into stars that are
     thrown out as a SPHERE (so the rim is denser than the middle, like the
     real thing), slow in the air, sag under gravity, twinkle and die. Five
     kinds: peony, a two-colour peony, a ring, a gold willow that hangs and
     drips, a crackling one, and — on the couple's own days — a heart.

     Night only, as before (§7.15, gate on data-period): after dark the loop
     launches; by day it idles on a 1s timer and the confetti is the hero.
     It lives and dies with .home-fest-layer: no canvas, no loop, the other
     eleven months. Nothing here takes a tap (the sky is pointer-events:none)
     and nothing runs under reduced motion — that keeps the still dots. */
  const _fwReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const FW_PALETTE = {
    nye:  ['#FFD75E', '#FF7BA8', '#7EC8FF', '#B18CFF', '#6BE0A6', '#FF9E6B', '#FFFFFF'],
    cny:  ['#FF4A3D', '#FFC94A', '#FF3B30', '#FF8A3D', '#FF5E7A'],
    love: ['#FF8FB8', '#FFD08F', '#FF6FA0', '#F6C760', '#FFC2DA'],
    anniv: ['#FF8FB8', '#FFD75E', '#FF6FA0', '#F6C760', '#FFC2DA', '#C9A2F5', '#FFFFFF'],
  };
  let _fwStat = null;   // read by the tests: what has flown so far
  let _fw = null;       // the running show, if any: { canvas, tap(), remote() }
  const _seeded = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  /* The couple's live channel — Supabase Realtime Broadcast on a PRIVATE
     channel, "couple:<match id>". Policies on realtime.messages (supabase/sql/
     2026-11-17-live-channel.sql) let a session join, hear and send only on its
     own couple's channel; supabase/test-live.mjs attacks that. Nothing is
     stored: a message exists only for whoever is listening at that moment.

     No library: it is a WebSocket speaking Phoenix's little JSON protocol.
     It is open ONLY while something on screen needs it (today: a firework
     show), closed when the app is in the background, and every failure is
     silent — without it the app is exactly what it was. Access tokens last
     an hour (§0.0): a refused join refreshes the token once and tries again. */
  const Live = (() => {
    let ws = null, joined = false, hb = null, timer = null, tries = 0, ref = 0, refreshed = false;
    const on = {}, want = new Set();   // reasons besides a firework show: 'coop' (一起回家 / 默契拍拍 open)
    const wanted = () => !!((_fw || want.size) && S.usingSN && S.matchId && S.apiKey && !document.hidden && typeof WebSocket !== 'undefined');
    const drop = () => { clearInterval(hb); hb = null; joined = false; const w = ws; ws = null; if (w) { w.onclose = w.onerror = w.onmessage = null; try { w.close(); } catch (e) {} } };
    const later = () => { clearTimeout(timer); if (wanted()) timer = setTimeout(sync, Math.min(60000, 2000 * Math.pow(2, tries++))); };
    function open() {
      const topic = `realtime:couple:${S.matchId}`;
      let sock;
      try { sock = ws = new WebSocket(`${SB_URL.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${SB_KEY}&vsn=1.0.0`); } catch (e) { return later(); }
      sock.onopen = () => sock.send(JSON.stringify({ topic, event: 'phx_join', ref: 'join', join_ref: 'join',
        payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: true }, access_token: S.apiKey } }));
      sock.onmessage = (m) => {
        let d; try { d = JSON.parse(m.data); } catch (e) { return; }
        if (d.event === 'phx_reply' && d.ref === 'join') {
          if (d.payload && d.payload.status === 'ok') {
            joined = true; tries = 0; refreshed = false; sentToken = S.apiKey;
            hb = setInterval(() => { try { sock.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) })); } catch (e) {} keepToken(sock, topic); }, 25000);
          } else {
            // Most often an access token past its hour. Refresh once, then back off.
            drop();
            if (!refreshed) { refreshed = true; _sbRefresh().then(ok => { ok ? sync() : later(); }); } else later();
          }
        } else if (d.event === 'broadcast' && d.payload && d.topic === topic) {
          const h = on[d.payload.event];
          if (h) { try { h(d.payload.payload || {}); } catch (e) {} }
        } else if (d.event === 'phx_error' || d.event === 'phx_close') { drop(); later(); }
      };
      sock.onclose = sock.onerror = () => { if (ws === sock) { drop(); later(); } };
    }
    // The server closes a channel whose token has expired (they last an hour,
    // §0.0), which mid-game is a few seconds of silence. So a token close to
    // its end is refreshed while the channel is up, and any new token is
    // handed to the channel (\`access_token\`, as supabase-js does).
    let sentToken = '';
    const tokenLeft = () => { try { return JSON.parse(atob(S.apiKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 - Date.now(); } catch (e) { return Infinity; } };
    function keepToken(sock, topic) {
      const hand = () => { if (ws !== sock || !joined || S.apiKey === sentToken) return; sentToken = S.apiKey; try { sock.send(JSON.stringify({ topic, event: 'access_token', payload: { access_token: S.apiKey }, ref: String(++ref), join_ref: 'join' })); } catch (e) {} };
      if (tokenLeft() < 180000) _sbRefresh().then(ok => { if (ok) hand(); }); else hand();
    }
    // Bring the socket in line with what the screen needs right now.
    function sync() {
      clearTimeout(timer);
      if (!wanted()) { tries = 0; return drop(); }
      if (!ws) open();
    }
    function send(event, payload) {
      if (!joined || !ws) return false;
      try { ws.send(JSON.stringify({ topic: `realtime:couple:${S.matchId}`, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: String(++ref), join_ref: 'join' })); return true; } catch (e) { return false; }
    }
    // Going to the background closes the socket, but not before the page has had
    // its say: a game pauses itself on hide and must be able to tell the partner.
    // (Closing at once, this listener ran first and the 「暂停」 never left.)
    document.addEventListener('visibilitychange', () => { if (document.hidden) setTimeout(sync, 400); else sync(); });
    return { sync, send, on: (event, fn) => { on[event] = fn; }, state: () => ({ open: !!ws, joined }),
      want: (why, yes) => { if (yes) want.add(why); else want.delete(why); sync(); },
      _test: { drop: () => { const w = ws; if (w) try { w.close(); } catch (e) {} }, tokenLeft, keep: () => ws && joined && keepToken(ws, `realtime:couple:${S.matchId}`), setToken: (t) => { S.apiKey = t; } } };
  })();

  // The partner's firework arriving. Named once a minute at most, so a volley is not a wall of toasts.
  let _fwToastAt = 0;
  Live.on('fw', (ev) => {
    if (!_fw || !_fw.remote(ev)) return;
    if (Date.now() - _fwToastAt > 60000) {
      _fwToastAt = Date.now();
      const who = _me() === 'char1' ? 'char2' : 'char1';
      showToast(`🎆 ${charDisplayName(who)} 给你放了烟花`);
    }
  });

  // A tap on the open sky sends one up where the finger was, and tells the partner.
  // Only empty sky: the header and the open part of 首页's couple card (§7.36). Anything that does
  // something already (the portraits, the days, the mode switch, ♫, ⚙️, other cards) keeps its tap.
  let _fwTapAt = 0;
  document.addEventListener('click', (e) => {
    if (!_fw || e.defaultPrevented) return;
    const t = e.target;
    if (!t || !t.closest || !(t === document.body || t.id === 'app' || (t.classList && t.classList.contains('app-tab')) || t.closest('.header, .duo-card'))) return;
    if (t.closest('button, a, input, select, textarea, label, [onclick], [role="button"], .char-wrap, .mode-row, .modal-overlay')) return;
    if (document.querySelector('.modal-overlay.open, .u3d-sheet, .mg-root, #anv-root, .bdf-root')) return;
    const nowMs = performance.now();
    if (nowMs - _fwTapAt < 180) return;
    const ev = _fw.tap(e.clientX, e.clientY);
    if (!ev) return;
    _fwTapAt = nowMs;
    Live.send('fw', ev);
  });

  function _fireworksStart(layer, show) {
    const cv = document.createElement('canvas');
    cv.className = 'fw-canvas';
    // Only the top half of the screen: below that the sky is behind the cards.
    cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:52%;pointer-events:none';
    layer.appendChild(cv);
    const ctx = cv.getContext('2d');
    if (!ctx) { cv.remove(); return; }
    const pal = FW_PALETTE[show], gentle = show === 'love', hearts = gentle || show === 'anniv';
    const shells = [], stars = [], flashes = [];
    const stat = _fwStat = { show, launched: 0, burst: 0, kinds: {}, stars: 0 };
    let W = 0, H = 0, dpr = 1, last = 0, nextAt = 0, opening = gentle ? 1 : 3, dirty = false;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = (a) => a[(Math.random() * a.length) | 0];
    const fit = () => {
      const w = cv.clientWidth, h = cv.clientHeight;
      if (w === W && h === H) return;
      W = w; H = h; dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    };
    const kindOf = (r) => (hearts && r < (gentle ? .4 : .3)) ? 'heart' : r < .34 ? 'peony' : r < .54 ? 'duo' : r < .7 ? 'willow' : r < .85 ? 'ring' : 'crackle';
    // ev: a SHARED shell (a tap here, or the partner's tap arriving) — where,
    // which colour and kind, and a seed. Both phones draw it from those few
    // numbers, so it is the same firework in the same place on both. Positions
    // are fractions of the canvas, since the two screens differ in size.
    const launch = (ev) => {
      if (ev) {
        fit();
        const ty = ev.y * H;
        shells.push({ x: ev.x * W, y: H + 6, ty, vx: 0, vy: -2.1 * (H - ty), col: pal[ev.c % pal.length], kind: ev.k, R: _seeded(ev.s) });
        stat.launched++; stat.shared = (stat.shared || 0) + 1; stat.last = ev;
        return;
      }
      // Wide screens get the show across the middle, not one shell lost at an edge.
      const span = Math.min(W, 720), x0 = (W - span) / 2;
      const ty = rnd(.14, .5) * H;
      shells.push({ x: x0 + rnd(.12, .88) * span, y: H + 6, ty, vx: rnd(-14, 14), vy: -rnd(1.9, 2.3) * (H - ty), col: pick(pal) });
      stat.launched++;
    };
    const burst = (sh) => {
      // A shared shell takes every random choice from its seed; the rest of
      // this function reads rnd/pick, so they are swapped for the seeded pair.
      const R_ = sh.R || Math.random;
      const rnd = (a, b) => a + R_() * (b - a), pick = (a) => a[(R_() * a.length) | 0];
      const R = Math.min(W, 520) * rnd(.23, .34) * (gentle ? .85 : 1);   // how far the stars get, in px
      const kind = sh.kind || kindOf(R_());
      stat.burst++; stat.kinds[kind] = (stat.kinds[kind] || 0) + 1;
      const c1 = sh.col, c2 = pick(pal.filter(c => c !== c1));
      const willow = kind === 'willow';
      const drag = willow ? 1.5 : 2.3, n = kind === 'ring' ? 46 : kind === 'heart' ? 60 : willow ? 64 : 96;
      const tilt = rnd(-.5, .5), squash = rnd(.35, .9);
      for (let i = 0; i < n; i++) {
        let ux, uy;
        if (kind === 'ring') {
          const a = (i / n) * Math.PI * 2, ex = Math.cos(a), ey = Math.sin(a) * squash;
          ux = ex * Math.cos(tilt) - ey * Math.sin(tilt); uy = ex * Math.sin(tilt) + ey * Math.cos(tilt);
        } else if (kind === 'heart') {
          const a = (i / n) * Math.PI * 2;
          ux = Math.pow(Math.sin(a), 3);
          uy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16;
        } else {
          // a point on a sphere, seen from the side
          const z = rnd(-1, 1), a = rnd(0, Math.PI * 2), k = Math.sqrt(1 - z * z) * rnd(.93, 1.05);
          ux = Math.cos(a) * k; uy = Math.sin(a) * k;
        }
        const v = R * drag;
        stars.push({
          x: sh.x, y: sh.y, px: sh.x, py: sh.y, vx: ux * v + sh.vx * .3, vy: uy * v,
          drag, g: willow ? 95 : 55, age: 0, life: willow ? rnd(2, 2.7) : rnd(1.15, 1.7),
          col: willow ? '#FFD98A' : (kind === 'duo' && i % 2) ? c2 : c1,
          w: willow ? 1.4 : 1.8, tw: rnd(0, 6.3), crackle: kind === 'crackle',
        });
      }
      flashes.push({ x: sh.x, y: sh.y, age: 0, r: R * .55, col: c1 });
    };
    // The doors for shared shells. Tapping needs night like the show itself; a
    // partner's shell is drawn whenever this phone has the canvas at all.
    const me = _fw = {
      canvas: cv,
      tap(clientX, clientY) {
        if (document.documentElement.dataset.period !== 'night' || stars.length > 420) return null;
        const r = cv.getBoundingClientRect();
        if (!r.width || clientY > r.bottom) return null;
        const ev = { x: +Math.max(.06, Math.min(.94, (clientX - r.left) / r.width)).toFixed(3), y: +Math.max(.1, Math.min(.82, (clientY - r.top) / r.height)).toFixed(3),
          c: (Math.random() * pal.length) | 0, k: kindOf(Math.random()), s: (Math.random() * 2147483647) | 0 };
        launch(ev); stat.tapped = (stat.tapped || 0) + 1;
        return ev;
      },
      remote(ev) {
        if (!ev || shells.length > 8 || stars.length > 420) return false;
        const x = +ev.x, y = +ev.y, okKind = ['heart', 'peony', 'duo', 'willow', 'ring', 'crackle'].includes(ev.k);
        if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1) || !okKind) return false;   // never trust the wire
        launch({ x, y, c: Math.abs(ev.c | 0), k: ev.k, s: ev.s | 0 }); stat.heard = (stat.heard || 0) + 1;
        return true;
      },
    };
    Live.sync();
    const frame = (t) => {
      if (!cv.isConnected) { if (_fwStat === stat) _fwStat = null; if (_fw === me) { _fw = null; Live.sync(); } return; }
      const night = document.documentElement.dataset.period === 'night';
      const busy = shells.length || stars.length || flashes.length;
      if ((document.hidden || !night) && !busy) {
        if (dirty) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); dirty = false; }
        last = 0; setTimeout(() => requestAnimationFrame(frame), 1000);
        return;
      }
      const dt = last ? Math.min(.05, (t - last) / 1000) : .016;
      last = t;
      fit();
      if (night && !document.hidden && t >= nextAt && stars.length < 420 && W > 0) {
        launch();
        if (opening > 1) { opening--; nextAt = t + rnd(260, 520); }
        else if (!gentle && Math.random() < .25) nextAt = t + rnd(180, 380);   // a pair
        else nextAt = t + (gentle ? rnd(2200, 4200) : rnd(900, 2400));
      }
      // Fade what is there instead of clearing it: that is the trail. The
      // canvas stays transparent, so the sky, moon and stars show through.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = `rgba(0,0,0,${(1 - Math.pow(.87, dt * 60)).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      // Light adds up on a dark sky; on a forced-light night it would wash out to white.
      ctx.globalCompositeOperation = document.documentElement.dataset.theme === 'dark' ? 'lighter' : 'source-over';
      ctx.lineCap = 'round';
      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i]; f.age += dt;
        if (f.age > .22) { flashes.splice(i, 1); continue; }
        const a = (1 - f.age / .22) * .34, g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        g.addColorStop(0, `rgba(255,250,235,${a.toFixed(3)})`); g.addColorStop(.35, `rgba(255,240,210,${(a * .25).toFixed(3)})`); g.addColorStop(1, 'rgba(255,240,210,0)');
        ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.3); ctx.fill();
      }
      for (let i = shells.length - 1; i >= 0; i--) {
        const sh = shells[i], px = sh.x, py = sh.y;
        sh.vy += 2.1 * (-sh.vy) * dt * .5 + 30 * dt;   // slows as it climbs
        sh.x += sh.vx * dt + Math.sin(t / 60 + i) * .25; sh.y += sh.vy * dt;
        ctx.globalAlpha = .9; ctx.strokeStyle = '#FFE2A8'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(sh.x, sh.y); ctx.stroke();
        if (Math.random() < .5) stars.push({ x: sh.x, y: sh.y, px: sh.x, py: sh.y, vx: rnd(-12, 12), vy: rnd(10, 40), drag: 2, g: 60, age: 0, life: rnd(.2, .45), col: '#FFC97A', w: 1, tw: 0, spark: true });
        if (sh.y <= sh.ty || sh.vy > -40) { shells.splice(i, 1); burst(sh); }
      }
      for (let i = stars.length - 1; i >= 0; i--) {
        const s = stars[i]; s.age += dt;
        if (s.age >= s.life) {
          if (s.crackle) for (let k = 0; k < 3; k++) stars.push({ x: s.x, y: s.y, px: s.x, py: s.y, vx: rnd(-60, 60), vy: rnd(-60, 60), drag: 4, g: 40, age: 0, life: rnd(.15, .35), col: '#FFF3C4', w: 1.1, tw: 0, spark: true });
          stars.splice(i, 1); continue;
        }
        const k = Math.exp(-s.drag * dt);
        s.px = s.x; s.py = s.y;
        s.vx *= k; s.vy = s.vy * k + s.g * dt;
        s.x += s.vx * dt; s.y += s.vy * dt;
        const left = 1 - s.age / s.life;
        let a = Math.min(1, left * 2.4);
        if (!s.spark && left < .3) a *= .5 + .5 * Math.sin(s.age * 38 + s.tw);   // the dying twinkle
        a = Math.max(0, a);
        ctx.globalAlpha = a;
        ctx.strokeStyle = ctx.fillStyle = s.col;
        ctx.lineWidth = s.w * (.7 + .5 * left);
        ctx.beginPath(); ctx.moveTo(s.px, s.py); ctx.lineTo(s.x, s.y); ctx.stroke();
        if (!s.spark) {
          // the burning head: a soft halo, and a pale core while it is still hot
          ctx.globalAlpha = a * .09; ctx.beginPath(); ctx.arc(s.x, s.y, s.w * 2.2, 0, 6.3); ctx.fill();
          if (left > .7) { ctx.globalAlpha = a * .5; ctx.fillStyle = '#FFF8E8'; ctx.beginPath(); ctx.arc(s.x, s.y, s.w * .45, 0, 6.3); ctx.fill(); }
        }
      }
      ctx.globalAlpha = 1;
      stat.stars = stars.length; dirty = true;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function renderPetHome() {
    const st   = petStageInfo();
    const mood = petMood();
    const face = petMoodFace(mood);
    const sp   = petSpecies();

    document.getElementById('pet-page-name').textContent = nestName();
    for (const el of document.querySelectorAll('.pet-decor-name')) el.textContent = `装扮${nestName()}`;
    document.getElementById('pet-page-lv').textContent   = `Lv.${st.stage.lv} · ${st.stage.name}`;

    // Window art follows the real clock, tying the room to the day/night theme
    const hr = now().getHours();
    const sky = hr >= 6 && hr < 17 ? 'day' : (hr >= 17 && hr < 19 ? 'dusk' : 'night');
    document.getElementById('pet-room').className =
      'pet-room sky-' + sky + (_wxKind ? ' wx-' + _wxKind : '');
    renderRoomWeather();

    renderRoomItems();

    const stage = document.getElementById('pet-stage');
    stage.style.setProperty('--pet-scale', st.scale);
    stage.innerHTML = petSvg(st.idx);

    const pill = document.getElementById('pet-coin-pill');
    if (pill) { pill.textContent = `🪙 ${nestCoins()}`; _coinTap(pill); }

    document.getElementById('pet-speech').textContent = petSpeech();
    const th = currentTheme();
    document.getElementById('pet-mood-chip').innerHTML =
      (th ? `<span class="pet-season-chip">${th.emoji} ${th.name}</span>` : '') +
      `<span class="pet-mood-txt">${face.emoji} ${face.label} · ${mood}</span>`;

    document.getElementById('pet-exp-bar').innerHTML =
      `<div class="pet-exp-track big"><div class="pet-exp-fill" style="width:${st.pct}%"></div></div>
       <div class="pet-exp-txt">${st.next
         ? `EXP ${st.exp} · 还差 ${st.toNext} 升到「${st.next.name}」`
         : `EXP ${st.exp} · 已经养到圆满啦 👑`}</div>`;

    // Contribution split — shown because you asked to see it, but it feeds
    // nothing: the pet belongs to both of you equally.
    const c1 = Math.max(0, S.char1Score), c2 = Math.max(0, S.char2Score);
    const tot = c1 + c2;
    const p1 = tot ? Math.round((c1 / tot) * 100) : 50;
    document.getElementById('pet-contrib').innerHTML = `
      <div class="pet-contrib-head">本轮一起投喂</div>
      <div class="pet-contrib-bar">
        <div class="pcb-1" style="width:${p1}%"></div>
        <div class="pcb-2" style="width:${100 - p1}%"></div>
      </div>
      <div class="pet-contrib-legend">
        <span><i class="dot c1"></i>${_escHtml(charDisplayName('char1'))} ${c1}</span>
        <span><i class="dot c2"></i>${_escHtml(charDisplayName('char2'))} ${c2}</span>
      </div>`;
  }

  /* ── 装修面板 ── */
  function openDecor() {
    if (!S.petSpecies) { showToast('先领养一只小家伙吧 🥚'); return; }
    renderDecor();
    openModal('modal-decor');
  }

  function decorTab(tab) {
    S.decorTab = tab;
    renderDecor();
  }

  // Mark on the way OUT, not on render — marking during render would clear the
  // badge in the same frame it appeared and the couple would never see it.
  function closeDecor() {
    markSeen(Object.keys(DECOR).filter(id => decorInSeason(DECOR[id])));
    _stampSeasonSeen();
    closeModal('modal-decor');
    renderSeasonCard();
  }

  // Is this item currently placed? Slot items live in arrays, the rest are scalars.
  function decorPlaced(id, slot) {
    const eq = S.equipped || defaultEquipped();
    if (slot === 'floor' || slot === 'wall') return (eq.items || []).some(o => o.i === id);
    return eq[slot] === id;
  }

  /* ── "something new is in the shop" ─────────────────────────────────────
     Seasonal stock appears and disappears on its own, so without a nudge a
     couple can miss a whole festival. Two device-local markers (never synced
     — each partner should get their own heads-up):
       decor_seen   ids already shown in the shop → anything else is 🆕
       season_seen  the last festival we announced → announce each one once   */
  const SEEN_KEY   = 'decor_seen';
  const SEASON_KEY = 'season_seen';

  // First run after this update: treat everything already on the shelf as
  // seen. Otherwise a couple who has been playing for months opens the shop
  // to 18 NEW badges, and the marker means nothing. From then on, only stock
  // that appears later — a new season, a new drop — is genuinely new.
  function seenIds() {
    try {
      const raw = localStorage.getItem(SEEN_KEY);
      if (raw === null) {
        // …except a 周年 gift: a present is announced even on a phone that
        // happens to be set up on the day (one 🆕, not the 18 this prevents).
        const baseline = Object.keys(DECOR).filter(id => decorInSeason(DECOR[id]) && !DECOR[id].anniv);
        localStorage.setItem(SEEN_KEY, JSON.stringify(baseline));
        return baseline;
      }
      return JSON.parse(raw) || [];
    } catch { return []; }
  }
  function markSeen(ids) {
    const set = new Set(seenIds());
    ids.forEach(i => set.add(i));
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...set])); } catch {}
  }
  // In stock, not owned, and never displayed to this person before.
  function isNewDecor(id) {
    return decorInSeason(DECOR[id]) && !decorOwns(id) && !seenIds().includes(id);
  }
  function inSeasonIds() {
    return Object.keys(DECOR).filter(id => DECOR[id].season && decorInSeason(DECOR[id]));
  }
  // Days since a limited piece's window last opened (0 = it opened today).
  function _daysSinceOpen(it, d) {
    if (it && it.anniv) {
      const w = _annivGiftWindow(it.anniv);
      return w ? Math.floor(((d || now()) - w.start) / 86400000) : 9999;
    }
    if (!it || !it.from) return 9999;
    const now0 = d || now();
    const [fm, fd] = it.from.split('-').map(Number);
    let start = new Date(now0.getFullYear(), fm - 1, fd);
    if (start > now0) start = new Date(now0.getFullYear() - 1, fm - 1, fd);
    return Math.floor((now0 - start) / 86400000);
  }
  // Days until a limited piece leaves the shop (null = not limited).
  function decorDaysLeft(it, d) {
    if (it && it.anniv) {
      const w = _annivGiftWindow(it.anniv);
      return w ? Math.ceil((w.end - (d || now())) / 86400000) : null;
    }
    if (!it || !it.to) return null;
    const now0 = d || now();
    const [em, ed] = it.to.split('-').map(Number);
    let end = new Date(now0.getFullYear(), em - 1, ed, 23, 59, 59);
    if (end < now0) end = new Date(now0.getFullYear() + 1, em - 1, ed, 23, 59, 59);
    return Math.ceil((end - now0) / 86400000);
  }

  let _seasonLead = null;   // the piece the card is about — see openDecorFromSeason
  function renderSeasonCard() {
    const card = document.getElementById('season-card');
    if (!card) return;
    // Seed the seen baseline on the FIRST open, not on the first day that
    // happens to have limited stock: a phone first opened on 12-03 (nothing
    // seasonal on sale) seeded it on 12-24 — with that day's arrivals in it.
    seenIds();
    const th    = currentTheme();
    const stock = inSeasonIds();
    const fresh = stock.filter(isNewDecor);
    let seen = ''; try { seen = localStorage.getItem(SEASON_KEY) || ''; } catch {}
    const tag = (th ? th.id : 'plain') + ':' + stock.sort().join(',');
    // Nothing new to say, or already said it for this exact stock list.
    if (!stock.length || !fresh.length || seen === tag) { card.classList.add('hidden'); return; }

    // Lead with the NEWEST drop. 秋 opens 10-06 and 万圣节 10-12; if the shop
    // wasn't opened in between, both are still new on the 12th, and naming
    // the card after whichever came first in the catalog announced the
    // Halloween drop as 「秋限定上架」. Count and list only that drop.
    const since = (id) => _daysSinceOpen(DECOR[id]);
    const lead  = fresh.slice().sort((a, b) => since(a) - since(b))[0];
    const drop  = fresh.filter(id => DECOR[id].season === DECOR[lead].season);
    const it   = DECOR[lead] || DECOR[stock[0]];
    _seasonLead = DECOR[lead] ? lead : stock[0];
    const left = decorDaysLeft(it);
    // Name the card after the FURNITURE's season, not the current theme:
    // 中秋 stock opens 09-05 but the 中秋 theme only starts 09-21, so for two
    // weeks the card would have announced "秋来啦" over a tray of mooncakes.
    // A 周年 gift is not stock at all — it says what it is: a present.
    const gift  = it.anniv ? _anvLabel(it.anniv) : '';
    const label = gift || it.season || (th ? th.name : '');
    const emoji = gift ? '💞'
                : (it.season && th && th.name === it.season) ? th.emoji
                : it.season === '中秋' ? '🥮' : it.season === '圣诞' ? '🎄'
                : it.season === '新年' ? '🧧' : it.season === '端午' ? '🐲'
                : it.season === '情人节' ? '💐' : it.season === '万圣节' ? '🎃'
                : it.season === '秋' ? '🍂' : th ? th.emoji : '🎁';
    card.classList.remove('hidden');
    card.innerHTML = `
      <span class="sc-emoji">${emoji}</span>
      <div class="sc-body" onclick="App.openDecorFromSeason()">
        <div class="sc-title">${gift ? `${gift}礼物 · 免费收下` : `${label ? label + '限定上架' : '新家具上架'} · ${drop.length} 件`}</div>
        <div class="sc-sub">${drop.slice(0,3).map(i => DECOR[i].name).join('、')}${
          drop.length > 3 ? ' 等' : ''}${left != null ? ` · 还有 ${left} 天下架` : ''}</div>
      </div>
      <button class="sc-close" onclick="event.stopPropagation();App.dismissSeasonCard()"
              aria-label="知道了">✕</button>`;
  }

  function _stampSeasonSeen() {
    const th = currentTheme(), stock = inSeasonIds();
    try { localStorage.setItem(SEASON_KEY, (th ? th.id : 'plain') + ':' + stock.sort().join(',')); } catch {}
  }
  function dismissSeasonCard() {
    _stampSeasonSeen();
    document.getElementById('season-card')?.classList.add('hidden');
  }
  // Open the shop on the card's own tab: the shop remembers the last tab, so
  // a wall-only gift announced on the card could land on 家具 and look missing.
  function openDecorFromSeason() {
    dismissSeasonCard();
    const slot = DECOR[_seasonLead]?.slot;
    if (slot) S.decorTab = slot;
    showPetHome().then(() => openDecor()).catch(() => {});
  }

  function renderDecor() {
    const coins = nestCoins();
    const pill = document.getElementById('pet-coin-pill');
    if (pill) pill.textContent = `🪙 ${coins}`;
    const badge = document.getElementById('decor-coins');
    if (badge) { badge.innerHTML = `🪙 ${coins} 小窝币<span class="cng-how" aria-hidden="true">?</span>`; badge.setAttribute('aria-label', `${coins} 小窝币 · 怎么赚`); _coinTap(badge); }

    ['floor','wall','paper','mat','outfit'].forEach(t =>
      document.getElementById('dtab-' + t)?.classList.toggle('active', t === S.decorTab));

    const items = Object.entries(DECOR)
      .filter(([, it]) => it.slot === S.decorTab)
      // Out-of-season stock hides from the shop, but anything already owned
      // stays visible so it can still be placed.
      .filter(([id, it]) => decorInSeason(it) || decorOwns(id));
    // What just arrived goes first, newest drop first: the 🆕 tiles are why
    // someone came in from the card, and catalog order put the newest piece
    // last, below the fold — behind 圣诞's, if the shop wasn't opened since
    // that drop. Seen is only marked on the way out (closeDecor), so nothing
    // reshuffles while the shop is open.
    const fresh = new Set(items.filter(([id]) => isNewDecor(id)).map(([id]) => id));
    const age = (id) => fresh.has(id) ? _daysSinceOpen(DECOR[id]) : 1e9;
    items.sort(([a], [b]) => age(a) - age(b));

    const grid = document.getElementById('decor-grid');
    if (!items.length) { grid.innerHTML = `<div class="decor-empty">这一类还没有东西</div>`; return; }

    grid.innerHTML = items.map(([id, it]) => {
      const owned  = decorOwns(id);
      const placed = decorPlaced(id, it.slot);
      const afford = coins >= it.price;
      const art = decorArtHtml(it);
      let btn;
      if (!owned && !it.price) {
        // a 周年 gift: no coins involved, so no price on the button either
        btn = `<button class="decor-btn" onclick="App.buyDecor('${id}')">🎁 免费收下</button>`;
      } else if (!owned) {
        btn = `<button class="decor-btn" ${afford ? '' : 'disabled'} onclick="App.buyDecor('${id}')">
                 ${afford ? `🪙 ${it.price} 购买` : `🪙 ${it.price} 不够`}</button>`;
      } else if (placed) {
        btn = `<button class="decor-btn placed" onclick="App.unplaceDecor('${id}')">✓ 已摆放</button>`;
      } else {
        btn = `<button class="decor-btn own" onclick="App.placeDecor('${id}')">摆进小窝</button>`;
      }
      const left = decorDaysLeft(it);
      return `<div class="decor-card ${placed ? 'placed' : ''}">
        ${isNewDecor(id) ? `<span class="decor-new">🆕 NEW</span>` : ''}
        ${it.season ? `<span class="decor-limited${(it.year || it.anniv) ? ' oneyear' : ''}">${decorSeasonLabel(it)}</span>` : ''}
        ${art}
        <div class="decor-name">${_escHtml(it.name)}</div>
        <div class="decor-price">${it.free ? '初始赠送' : owned ? '已拥有' : it.price ? `售价 ${it.price}` : '周年礼物 · 免费'}</div>
        ${(left != null && !owned) ? `<div class="decor-ends">⏳ 还有 ${left} 天下架</div>` : ''}
        ${btn}
      </div>`;
    }).join('');
  }

  async function buyDecor(id) {
    const it = DECOR[id];
    if (!it || decorOwns(id)) return;
    // the wallet as it is NOW: the partner may have spent in 我们的家 since this phone loaded the bag, and two phones
    // could spend the same coins (Part 2). One small GET before a purchase.
    if (it.price) { try { S.decorOwned = await Data.getDecorOwned(); } catch (e) { showToast('网络不太好，等一下再试'); return; } }
    if (decorOwns(id)) { showToast('已经拥有了'); return; }
    if (nestCoins() < it.price) { showToast('🪙 小窝币不够，再攒攒'); return; }
    try {
      await Data.buyDecor(id);
      S.decorOwned = await Data.getDecorOwned();
      spawnPetHearts();
      showToast(it.price ? `🎉 买下了「${it.name}」` : `🎁 收下了「${it.name}」`);
      await placeDecor(id);          // place it immediately — that's the payoff
    } catch (err) {
      showToast(err.message === 'already_owned' ? '已经拥有了' : '购买失败: ' + err.message);
    }
  }

  /* Where a newly placed piece lands. The old fixed grid sent every fifth
     floor piece to x=50 — straight behind the pet, which sits above the
     furniture: a 毛线篮 vanished behind 呆呆 with only its needles showing,
     and could not be picked up (reported 2026-10-07). It also knew nothing
     about the window. So measure: try a short list of spots and take the
     first that clears the pet (floor), the window and the speech bubble
     (wall) and everything already placed — or failing that, the least
     covered one. Off screen there is nothing to measure, and the grid it
     falls back to skips the pet's column. */
  function _freeSpot(it, n) {
    const wall = it.slot === 'wall';
    const grid = wall ? { x: [16, 36, 64, 84][n % 4], y: 22 + (n % 3) * 8 }
                      : { x: [14, 30, 70, 86][n % 4], y: 70 + (n % 3) * 8 };
    const room = document.getElementById('pet-room');
    const rr = room && room.getBoundingClientRect();
    if (!rr || !rr.width || !rr.height) return grid;
    const pct = (r) => ({ l: (r.left - rr.left) / rr.width * 100, r: (r.right - rr.left) / rr.width * 100,
                          t: (r.top - rr.top) / rr.height * 100,  b: (r.bottom - rr.top) / rr.height * 100 });
    // What would HIDE the new piece costs most — it is the one the couple
    // just got and wants to see. The pet and the bubble paint above all
    // furniture; among furniture, a piece is in front by the room's own
    // stacking rule (_stackOrder: floor over wall, then the explicit 置前/
    // 置后 z, then y). Covering a piece behind costs a little, the window a
    // bit more. The pet is measured by its drawn body and head, not its box:
    // the box is mostly air, and counting it pushed a 兔子灯 behind a table.
    const box = (el) => { const r = el && el.getBoundingClientRect(); return r && r.width ? pct(r) : null; };
    const hide = [], cover = [];
    const body = [...room.querySelectorAll('#pet-stage .pet-body, #pet-stage .pet-head')].map(box).filter(Boolean);
    const pet = body.length ? { l: Math.min(...body.map(b => b.l)), r: Math.max(...body.map(b => b.r)),
                                t: Math.min(...body.map(b => b.t)), b: Math.max(...body.map(b => b.b)) }
                            : box(document.getElementById('pet-stage'));       // the egg has no body yet
    if (pet) hide.push([pet, 10]);
    if (wall) {
      const bubble = box(document.getElementById('pet-speech')), win = box(room.querySelector('.pet-window'));
      if (bubble) hide.push([bubble, 10]);
      if (win) cover.push([win, 3]);
    }
    const items = S.equipped?.items || [];
    const pieces = [...room.querySelectorAll('#pet-decor-layer .decor-piece')]
      .map(el => ({ o: items[+el.dataset.i], b: box(el) })).filter(x => x.o && x.b);
    const inFront = (o, y) => {
      const oWall = DECOR[o.i]?.slot === 'wall';
      if (oWall !== wall) return !oWall;               // the floor is always in front of the wall
      const z = +o.z || 0;                             // the new piece has z 0 and is placed last
      return z > 0 || (z === 0 && (+o.y || 0) > y);
    };
    const side = (parseFloat(getComputedStyle(room).getPropertyValue('--pet-h')) || 154) * (it.ratio || 0.5);
    const w = side / rr.width * 100, h = side / rr.height * 100;   // the art is a 1em square
    const lim = DRAG_BOUNDS[wall ? 'wall' : 'floor'];
    const xs = [14, 86, 30, 70, 22, 78, 40, 60];
    const ys = wall ? [30, 40, 22, 46] : [80, 88, 72, 92];
    let best = null;
    for (const y of ys) for (const x of xs) {
      const p = { l: x - w / 2, r: x + w / 2, t: y - h, b: y };
      if (p.l < 0 || p.r > 100 || p.t < 0 || y < lim.minY || y > lim.maxY) continue;
      const ov = (k) => Math.max(0, Math.min(p.r, k.r) - Math.max(p.l, k.l)) * Math.max(0, Math.min(p.b, k.b) - Math.max(p.t, k.t));
      let cost = 0;
      for (const [k, wt] of hide)  cost += wt * ov(k);
      for (const [k, wt] of cover) cost += wt * ov(k);
      for (const { o, b } of pieces) cost += (inFront(o, y) ? 4 : 1) * ov(b);
      if (!cost) return { x, y };
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    return best ? { x: best.x, y: best.y } : grid;
  }

  async function placeDecor(id) {
    const it = DECOR[id];
    if (!it || !decorOwns(id)) return;
    const eq = S.equipped || (S.equipped = defaultEquipped());
    if (it.slot === 'floor' || it.slot === 'wall') {
      eq.items = eq.items || [];
      if (!eq.items.some(o => o.i === id)) {
        // Stagger new pieces so they never land exactly on top of each other
        const n = eq.items.length;
        // A piece with its own `spot` goes there (the 周年 frames); anything
        // else to the first measured spot that is actually free.
        const at = it.spot ? { x: it.spot[0], y: it.spot[1] } : _freeSpot(it, n);
        const piece = { i:id, x: at.x, y: at.y, s:1 };
        // Refuse BEFORE the room changes: a piece that can't be saved would
        // otherwise show up now and vanish on the partner's next refresh.
        if (encodeEquipped({ ...eq, items: [...eq.items, piece] }).length > EQ_MAX) {
          showToast('小窝摆太满啦，先收起一件再摆 🧺');
          return;
        }
        eq.items.push(piece);
      }
    } else {
      eq[it.slot] = id;
    }
    renderRoomItems();
    // The stagger above is a fixed grid, so it has no idea how wide the piece
    // is: a sofa landing on the x=14 slot started 5% off the left edge and the
    // room's `overflow:hidden` simply sliced it. Clamp once it has been
    // measured, then repaint if it actually moved.
    const placed = eq.items ? eq.items.findIndex(o => o.i === id) : -1;
    if (placed >= 0 && _clampToRoom(placed)) renderRoomItems();
    if (it.slot === 'outfit') renderPetHome();
    renderDecor();
    markLively();
    await saveEquipped();
  }

  async function unplaceDecor(id) {
    const it = DECOR[id];
    const eq = S.equipped || (S.equipped = defaultEquipped());
    if (!it) return;
    if (it.slot === 'floor' || it.slot === 'wall') {
      eq.items = (eq.items || []).filter(o => o.i !== id);
      S.decorSel = null;
    } else if (eq[it.slot] === id) {
      eq[it.slot] = '';
    }
    renderRoomItems();
    if (it.slot === 'outfit') renderPetHome();
    renderDecor();
    await saveEquipped();
  }

  function pokePet() {
    const stage = document.getElementById('pet-stage');
    if (!stage) return;
    stage.classList.remove('poke');
    void stage.offsetWidth;
    stage.classList.add('poke');
    _petTaps++;
    const sp = petSpecies();
    const who = sp.tone === 'baby' ? '爸爸妈妈' : '主人';
    const lines = _petTaps > 3
      ? [`好痒呀～`, `再摸就要生气咯 😖`, `${who}调皮！`]
      : [`嘿嘿～`, `${who}摸摸我 💕`, `我在这儿呢！`, `喜欢你们 🥰`];
    document.getElementById('pet-speech').textContent =
      lines[Math.floor(Math.random() * lines.length)];
    spawnPetHearts();
  }

  function spawnPetHearts() {
    const room = document.getElementById('pet-room');
    if (!room) return;
    for (let i = 0; i < 4; i++) {
      const h = document.createElement('span');
      h.className = 'pet-heart';
      h.textContent = ['💕','💖','✨','💗'][i % 4];
      h.style.left = (42 + Math.random() * 16) + '%';
      h.style.animationDelay = (i * 0.09) + 's';
      room.appendChild(h);
      setTimeout(() => h.remove(), 1500);
    }
  }

  async function renamePet() {
    const name = document.getElementById('pet-rename-input').value.trim();
    if (!name) { showToast('名字不能为空'); return; }
    S.petName = name;
    try {
      await Data.saveConfig({ petName: name });
      closeModal('modal-pet-rename');
      renderPetHome();
      showToast('✅ 改名成功');
    } catch (err) { showToast('保存失败: ' + err.message); }
  }

  function openPetRename() {
    document.getElementById('pet-rename-input').value = S.petName || '';
    openModal('modal-pet-rename');
  }

  function logout() {
    localStorage.removeItem('sn_api_key');
    localStorage.removeItem('sn_refresh');
    localStorage.removeItem('sn_username');
    localStorage.removeItem('sn_char');
    localStorage.removeItem('sn_match');
    localStorage.removeItem('sn_charname1');
    localStorage.removeItem('sn_charname2');
    location.reload();
  }

  /* ── Modal helpers ── */
  function openModal(id) {
    const el = document.getElementById(id);
    el.classList.add('open');
    el.onclick = e => { if (e.target === el) closeModal(id); };
  }
  function closeModal(id) {
    document.getElementById(id).classList.remove('open');
    if (_bdayPending) setTimeout(maybeShowBirthday, 400);   // it waited while a sheet was open
  }

  /* ── Custom confirm dialog (replaces native confirm()) ── */
  let _confirmResolve = null;
  function showConfirm(message, danger = true) {
    document.getElementById('confirm-message').textContent = message;
    const ok = document.getElementById('confirm-ok-btn');
    ok.className = danger ? 'btn-danger' : 'btn-primary';
    ok.style.flex = '1';   // .btn-primary is width:100% with no flex — beside 取消 it squeezed it to 「取 / 消」 (背包's 确认使用 since forever)
    const el = document.getElementById('modal-confirm');
    el.classList.add('open');
    el.onclick = e => { if (e.target === el) resolveConfirm(false); };
    return new Promise(resolve => { _confirmResolve = resolve; });
  }
  function resolveConfirm(result) {
    closeModal('modal-confirm');
    if (_confirmResolve) { _confirmResolve(result); _confirmResolve = null; }
  }

  /* ── Animations ── */
  function spawnParticles(positive) {
    const icons = positive
      ? ['⭐','🌟','✨','💙','💫','🐾','🎀','💝']
      : ['💔','😿','🌧️','💧','😢','❄️'];
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight * 0.45;

    for (let i = 0; i < 7; i++) {
      const el = document.createElement('div');
      el.className = 'particle';
      el.textContent = icons[Math.floor(Math.random() * icons.length)];
      const dx = (Math.random() - 0.5) * 180;
      const dy = -(Math.random() * 200 + 80);
      el.style.cssText = `left:${cx + (Math.random()-0.5)*60}px;top:${cy}px;--dx:${dx}px;--dy:${dy}px;animation-delay:${i*0.05}s`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1100 + i * 50);
    }
  }

  function spawnConfetti() {
    const colors = ['#FFD700','#FF6B9D','#5B9BD5','#6BCB77','#C9B1FF','#FF6B6B'];
    for (let i = 0; i < 50; i++) {
      const el = document.createElement('div');
      el.className = 'confetti-piece';
      el.style.cssText = `
        left:${Math.random()*100}vw;
        top:${Math.random()*30}vh;
        background:${colors[Math.floor(Math.random()*colors.length)]};
        --dx:${(Math.random()-0.5)*200}px;
        --dy:${Math.random()*400+200}px;
        --rot:${Math.random()*720}deg;
        animation-delay:${Math.random()*0.5}s;
      `;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 2200);
    }
  }

  function spawnFlash() {
    const el = document.createElement('div');
    el.className = 'flash-overlay';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 700);
  }

  function checkThreshold() {
    const info = progressInfo(S.score, S.mode, activeNegPts());
    if (info.reached) {
      if (S.mode === 'reward') {
        setTimeout(() => { spawnConfetti(); showToast('🎊 达到奖励线！快去结算！'); }, 300);
      } else {
        setTimeout(() => { spawnFlash(); showToast('⚠️ 已触发惩罚！快去结算！'); }, 300);
      }
    }
  }

  function showToast(msg, ms) {
    if (_goneShown && !/另一台设备/.test(String(msg))) return;   // signed out by another device: that is the only news now
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    if (ms) el.style.animationDuration = (ms / 1000) + 's';   // a note to be read, not glanced at
    document.body.appendChild(el);
    setTimeout(() => el.remove(), (ms || 2500) + 100);
  }

  /* ── Manage: edit context ── */
  let editCtx = { type: null, id: null };

  function openManage(type) {
    editCtx.type = type;
    const titleMap = { category: '✏️ 管理分类', reward: '🏆 管理奖励', punishment: '😈 管理惩罚' };
    document.getElementById('manage-modal-title').textContent = titleMap[type];
    const badge = document.getElementById('manage-sn-badge');
    badge.textContent = S.usingSN ? '☁️ 已连上' : '📱 本地模式';
    badge.style.color = S.usingSN ? 'var(--blue)' : 'var(--sub)';
    renderManageList(type);
    openModal('modal-manage');
  }

  function openManageFromTable() {
    openManage(S.mode === 'reward' ? 'reward' : 'punishment');
  }

  function renderManageList(type) {
    const list = document.getElementById('manage-list');
    const items = type === 'category' ? S.categories : type === 'reward' ? S.rewards : S.punishments;

    if (!items || !items.length) {
      list.innerHTML = `<div class="empty-state"><div class="es-icon">📝</div>还没有项目，点上方按钮添加</div>`;
      return;
    }

    list.innerHTML = items.map(item => {
      const inactive = type === 'category' && item.active === false;
      let ptsHtml = '';
      if (type === 'category') {
        ptsHtml = item.pts >= 0
          ? `<span class="manage-pts-pos">+${item.pts}</span>`
          : `<span class="manage-pts-neg">${item.pts}</span>`;
      } else {
        ptsHtml = `<span class="manage-pts-thr">≥ ${item.minPts}</span>`;
      }
      const dotClass = (!inactive) ? 'active-dot' : 'active-dot off';
      const activeDot = type === 'category'
        ? `<span class="${dotClass}" title="${inactive?'已隐藏':'显示中'}" onclick="App.toggleCategoryActive('${item.id}')" style="cursor:pointer"></span>`
        : '';

      return `<div class="manage-row ${inactive ? 'manage-inactive' : ''}">
        <span class="manage-icon">${_escHtml(item.icon || '📌')}</span>
        <div class="manage-info">
          <div class="manage-name">${_escHtml(item.name || '(未命名)')}</div>
          ${item.desc ? `<div class="manage-sub">${_escHtml(item.desc)}</div>` : ''}
        </div>
        ${ptsHtml}
        ${activeDot}
        <button class="manage-action-btn" onclick="App.openEditForm('${item.id}')" title="编辑">✏️</button>
        <button class="manage-action-btn del" onclick="App.confirmDeleteItem('${item.id}')" title="删除">🗑️</button>
      </div>`;
    }).join('');
  }

  function openEditForm(id) {
    const type = editCtx.type;
    editCtx.id = id || null;
    const isNew = !id;

    let item = {};
    if (!isNew) {
      const arr = type === 'category' ? S.categories : type === 'reward' ? S.rewards : S.punishments;
      item = arr.find(x => x.id === id) || {};
    }

    const typeLabel = { category: '分类', reward: '奖励', punishment: '惩罚' }[type];
    document.getElementById('edit-form-title').textContent = (isNew ? '➕ 添加' : '✏️ 编辑') + typeLabel;

    document.getElementById('ef-icon').value = item.icon  || '';
    document.getElementById('ef-name').value = item.name  || '';
    document.getElementById('ef-pts').value  = type === 'category' ? (item.pts ?? 10) : (item.minPts ?? 30);
    document.getElementById('ef-desc').value = item.desc  || '';

    const ptsLabelEl = document.getElementById('ef-pts-label');
    const ptsSubEl   = document.getElementById('ef-pts-sub');
    const descField  = document.getElementById('ef-desc-field');
    const activeRow  = document.getElementById('ef-active-row');

    if (type === 'category') {
      ptsLabelEl.textContent = '分数';
      ptsSubEl.textContent   = '正数加分，负数扣分';
      descField.style.display  = 'none';
      activeRow.style.display  = 'flex';
      document.getElementById('ef-active').checked = item.active !== false;
    } else {
      ptsLabelEl.textContent = '最低分数';
      ptsSubEl.textContent   = type === 'punishment' ? '负分的绝对值' : '累计分数门槛';
      descField.style.display  = 'block';
      activeRow.style.display  = 'none';
    }

    openModal('modal-edit-form');
  }

  async function saveEditForm() {
    const { type, id } = editCtx;
    const icon   = S.usingSN
      ? encodeForSN(document.getElementById('ef-icon').value.trim() || '📌')
      : (document.getElementById('ef-icon').value.trim() || '📌');
    const name   = document.getElementById('ef-name').value.trim();
    const pts    = parseInt(document.getElementById('ef-pts').value)  || 0;
    const desc   = document.getElementById('ef-desc').value.trim();
    const active = document.getElementById('ef-active').checked;

    if (!name) { showToast('请填写名称 ⚠️'); return; }

    const data = type === 'category'
      ? { icon, name, pts, active }
      : { icon, name, minPts: pts, desc };

    try {
      if (id) {
        await Data.updateItem(type, id, data);
        // update in-memory state
        const arr = type === 'category' ? S.categories : type === 'reward' ? S.rewards : S.punishments;
        const idx = arr.findIndex(x => x.id === id);
        if (idx >= 0) arr[idx] = { ...arr[idx], ...data, icon: decodeFromSN(data.icon || '') || '' };
        showToast(S.usingSN ? '✅ 已保存' : '✅ 已保存在这台手机');
      } else {
        const created = await Data.addItem(type, data);
        if (type === 'category')   S.categories.push(created);
        else if (type === 'reward') S.rewards.push(created);
        else                        S.punishments.push(created);
        showToast(S.usingSN ? '✅ 已添加' : '✅ 已添加在这台手机');
      }
      closeModal('modal-edit-form');
      renderManageList(type);
      if (type === 'category') renderCategories();
    } catch (err) {
      showToast('保存失败: ' + err.message);
    }
  }

  async function toggleCategoryActive(id) {
    const cat = S.categories.find(c => c.id === id);
    if (!cat) return;
    cat.active = cat.active === false ? true : false;
    try {
      await Data.updateItem('category', id, { active: cat.active });
      renderManageList('category');
      renderCategories();
    } catch (err) {
      showToast('更新失败: ' + err.message);
    }
  }

  async function confirmDeleteItem(id) {
    const type = editCtx.type;
    const arr  = type === 'category' ? S.categories : type === 'reward' ? S.rewards : S.punishments;
    const item = arr.find(x => x.id === id);
    if (!item) return;
    if (!(await showConfirm(`确认删除「${item.name}」？\n${S.usingSN ? '删除后你们俩都看不到了' : '将从本地删除'}`))) return;
    try {
      await Data.deleteItem(type, id);
      if (type === 'category')    S.categories  = S.categories.filter(x => x.id !== id);
      else if (type === 'reward') S.rewards     = S.rewards.filter(x => x.id !== id);
      else                        S.punishments = S.punishments.filter(x => x.id !== id);
      renderManageList(type);
      if (type === 'category') renderCategories();
      showToast('🗑️ 已删除');
    } catch (err) {
      showToast('删除失败: ' + err.message);
    }
  }

  /* ── Shop page ── */
  let _pendingBuyId = null;

  async function showShop() {
    const pg = document.getElementById('shop-page');
    if (!pg) return;
    // Update score display for the logged-in char
    const scoreEl = document.getElementById('shop-score-num');
    if (scoreEl) {
      // the buyer is the login (§6), never the whose-points switch: the server charges caller.charId
      const myScore = _me() === 'char2' ? S.char2Score : S.char1Score;
      scoreEl.textContent = myScore;
      const lab = document.getElementById('shop-score-label');   // whose points: the shop spends the login's own
      if (lab) lab.textContent = `${charDisplayName(_me())} 的本月积分`;
    }
    pg.classList.add('open');
    document.documentElement.classList.add('shop-on');
    // Always reload shop tab on open
    S.shopTab = 'shop';
    _shopTabUI('shop');
    await renderShopContent();
  }

  // ‹ 返回 goes back to the page you came from, and the bar says so
  function closeShop() {
    _leaveShop();
    _setTab(document.documentElement.dataset.tab || 'home', undefined, true);
  }

  function shopTabSwitch(tab) {
    S.shopTab = tab;
    _shopTabUI(tab);
    renderShopContent();
  }

  function _shopTabUI(tab) {
    ['shop','bag','bag-history'].forEach(t => {
      document.getElementById('shop-tab-'+t)?.classList.toggle('active', t === tab);
      const c = document.getElementById('shop-content-'+t);
      if (c) c.classList.toggle('hidden', t !== tab);
    });
  }

  async function renderShopContent() {
    const tab = S.shopTab;
    if (tab === 'shop')        await _renderShopItems();
    else if (tab === 'bag')    await _renderBagItems();
    else                       await _renderBagHistory();
  }

  async function _renderShopItems() {
    const el = document.getElementById('shop-content-shop');
    if (!el) return;
    if (!S.usingSN) {
      el.innerHTML = '<div class="shop-empty"><div class="shop-empty-icon">🔌</div><div class="shop-empty-text">本地演示模式没有积分商店 · 登录后就能用</div></div>';
      return;
    }
    // What this phone already has, at once (§7.41); the spinner is only for
    // the first open, and an unchanged answer doesn't redraw.
    const had = _shopFetched ? JSON.stringify(S.shopItems) : null;
    if (had) _drawShopItems(el);
    else el.innerHTML = '<div class="loading"><div class="spinner"></div> 加载中…</div>';
    try {
      S.shopItems = await ShopData.getItems();
      _shopFetched = true;
    } catch(e) {
      if (had) return;                       // keep showing what we had
      const isNetErr = /fetch|network|load failed/i.test(e.message);
      el.innerHTML = `<div class="shop-empty">
        <div class="shop-empty-icon">${isNetErr ? '📶' : '😕'}</div>
        <div class="shop-empty-text">${isNetErr ? '网络不太好，商品没加载出来' : '加载失败: ' + _escHtml(e.message)}</div>
        <div style="margin-top:12px"><button class="btn-primary" style="font-size:13px;padding:10px 20px" onclick="App.shopTabSwitch('shop')">🔄 再试一次</button></div>
      </div>`;
      return;
    }
    if (JSON.stringify(S.shopItems) !== had) _drawShopItems(el);
  }

  let _shopFetched = false;
  function _drawShopItems(el) {
    const myScore = _me() === 'char2' ? S.char2Score : S.char1Score;   // the login, like the server (§6)
    const active  = S.shopItems.filter(i => i.active !== false);
    if (!active.length) {
      el.innerHTML = '<div class="shop-empty"><div class="shop-empty-icon">🛍️</div><div class="shop-empty-text">暂无商品，点右上角"管理"添加</div></div>';
      return;
    }
    el.innerHTML = `<div class="shop-items-grid">${active.map(item => `
      <div class="shop-item-card${item.active === false ? ' inactive' : ''}">
        <div class="shop-item-icon">${_escHtml(item.icon || '🎁')}</div>
        <div class="shop-item-name">${_escHtml(item.name || '')}</div>
        <div class="shop-item-desc">${_escHtml(item.desc || '')}</div>
        <div class="shop-item-cost">${item.ptsCost} 分</div>
        <button class="shop-item-buy"
          onclick="App.openBuySheet('${item.id}')"
          ${myScore < item.ptsCost ? 'disabled' : ''}>
          ${myScore >= item.ptsCost ? '兑换' : `还差 ${item.ptsCost - myScore} 分`}
        </button>
      </div>`).join('')}</div>`;
  }

  async function _renderBagItems() {
    const el = document.getElementById('shop-content-bag');
    if (!el) return;
    if (!S.usingSN) {
      el.innerHTML = '<div class="shop-empty"><div class="shop-empty-icon">🔌</div><div class="shop-empty-text">本地演示模式没有背包 · 登录后就能用</div></div>';
      return;
    }
    el.innerHTML = '<div class="loading"><div class="spinner"></div> 加载中…</div>';
    try {
      S.bagItems = await ShopData.getBag();
    } catch(e) {
      el.innerHTML = `<div class="shop-empty"><div class="shop-empty-icon">😕</div><div class="shop-empty-text">加载失败: ${e.message}</div></div>`;
      return;
    }
    if (!S.bagItems.length) {
      el.innerHTML = '<div class="shop-empty"><div class="shop-empty-icon">🎒</div><div class="shop-empty-text">背包是空的，去商店兑换吧！</div></div>';
      return;
    }
    el.innerHTML = S.bagItems.map(item => `
      <div class="bag-item">
        <div class="bag-item-icon">${_escHtml(item.itemIcon || '🎁')}</div>
        <div class="bag-item-info">
          <div class="bag-item-name">${_escHtml(item.itemName || '')}</div>
          <div class="bag-item-meta">${item.acquiredDate} · ${item.sourceType === 'gift' ? '🎂 生日礼物' : `花费 ${item.ptsSpent} 分`}</div>
        </div>
        <button class="bag-item-use" onclick="App.confirmUseItem('${_escHtml(String(item.id))}')">使用</button>
      </div>`).join('');
  }

  async function _renderBagHistory() {
    const el = document.getElementById('shop-content-bag-history');
    if (!el) return;
    if (!S.usingSN) {
      el.innerHTML = '<div class="shop-empty"><div class="shop-empty-icon">🔌</div><div class="shop-empty-text">本地演示模式没有兑换记录 · 登录后就能用</div></div>';
      return;
    }
    el.innerHTML = '<div class="loading"><div class="spinner"></div> 加载中…</div>';
    try {
      S.bagHistory = await ShopData.getBagHistory();
    } catch(e) {
      el.innerHTML = `<div class="shop-empty"><div class="shop-empty-icon">😕</div><div class="shop-empty-text">加载失败: ${e.message}</div></div>`;
      return;
    }
    if (!S.bagHistory.length) {
      el.innerHTML = '<div class="shop-empty"><div class="shop-empty-icon">📜</div><div class="shop-empty-text">还没有使用过任何道具</div></div>';
      return;
    }
    el.innerHTML = S.bagHistory.map(item => `
      <div class="bag-history-item">
        <div class="bag-history-icon">${_escHtml(item.itemIcon || '🎁')}</div>
        <div class="bag-history-info">
          <div class="bag-history-name">${_escHtml(item.itemName || '')}</div>
          <div class="bag-history-meta">兑换: ${item.acquiredDate}  ·  使用: ${item.usedDate}</div>
        </div>
        <div class="bag-history-badge">✅ 已用</div>
      </div>`).join('');
  }

  function openBuySheet(id) {
    const item = S.shopItems.find(i => i.id === id);
    if (!item) return;
    _pendingBuyId = id;
    document.getElementById('buy-sheet-icon').textContent = item.icon || '🎁';
    document.getElementById('buy-sheet-name').textContent = item.name;
    document.getElementById('buy-sheet-desc').textContent = item.desc || '';
    document.getElementById('buy-sheet-cost').textContent = item.ptsCost;
    document.getElementById('buy-sheet-overlay').classList.add('open');
    document.getElementById('buy-confirm-sheet').classList.add('open');
  }

  function closeBuySheet() {
    _pendingBuyId = null;
    document.getElementById('buy-sheet-overlay').classList.remove('open');
    document.getElementById('buy-confirm-sheet').classList.remove('open');
  }

  async function confirmBuy() {
    if (!_pendingBuyId) return;
    const btn = document.getElementById('buy-sheet-ok-btn');
    if (btn) { btn.disabled = true; btn.textContent = '处理中…'; }
    try {
      const result = await ShopData.buyItem(_pendingBuyId);
      closeBuySheet();
      showToast('🎁 兑换成功！');
      // Update score display
      if (result.newScore !== undefined) {
        if (_me() === 'char2') S.char2Score = result.newScore;
        else S.char1Score = result.newScore;
        S.score = activeScore();
        const scoreEl = document.getElementById('shop-score-num');
        if (scoreEl) scoreEl.textContent = result.newScore;
      }
      // Switch to bag tab to show the new item
      shopTabSwitch('bag');
      // the purchase is a 🛒 row in the ledger: read it now, so 首页's badges and 本月 agree with the shop
      refresh().catch(() => {});
    } catch(e) {
      closeBuySheet();
      const msg = e.message || '';
      if (_isNetworkError(e)) {   // not resent (a purchase is not harmless twice): show the bag, so nobody buys it again blind
        showToast('📶 网络断了一下 · 先看看背包里有没有，再决定要不要重新兑换', 5000);
        shopTabSwitch('bag'); refresh().catch(() => {});
      } else if (msg.includes('insufficient_points')) showToast('😅 积分不足，继续加油！');
      else showToast('兑换失败: ' + msg);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '确认兑换 🎁'; }
    }
  }

  async function confirmUseItem(id, name) {
    if (name === undefined) name = (S.bagItems || []).find(b => String(b.id) === String(id))?.itemName || '';
    if (!(await showConfirm(`确认使用「${name}」？\n使用后将移入历史记录`, false))) return;
    try {
      await ShopData.useItem(id);
      showToast('✅ 已使用！');
      await _renderBagItems();
    } catch(e) {
      showToast('操作失败: ' + e.message);
    }
  }

  function _shopManageSetView(view) {
    document.getElementById('shop-manage-view-list').style.display = view === 'list' ? '' : 'none';
    document.getElementById('shop-manage-view-form').style.display = view === 'form' ? '' : 'none';
  }

  function shopManageBack() {
    _shopManageSetView('list');
  }

  async function openShopManage() {
    if (!S.usingSN) { showToast('登录以后才能管理商店'); return; }
    _shopManageSetView('list');
    openModal('modal-shop-manage');
    await _renderShopManageList();
  }

  async function _renderShopManageList() {
    const el = document.getElementById('shop-manage-list');
    if (!el) return;
    el.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
    try {
      S.shopItems = await ShopData.getItems();
    } catch(e) {
      const isNetErr = e.message.includes('fetch') || e.message.includes('network');
      el.innerHTML = `
        <div style="text-align:center;padding:20px 0;color:var(--sub)">
          <div style="font-size:32px;margin-bottom:8px">${isNetErr ? '🔌' : '⚠️'}</div>
          <div style="font-size:13px;font-weight:700;margin-bottom:4px">
            ${isNetErr ? 'SN 商品表尚未创建' : '加载失败'}
          </div>
          <div style="font-size:11px">
            ${isNetErr ? '请先在 ServiceNow Studio 创建 u_love_shop 表和相关资源' : e.message}
          </div>
        </div>`;
      return;
    }
    if (!S.shopItems.length) {
      el.innerHTML = '<div style="color:var(--sub);font-size:13px;text-align:center;padding:20px 0">暂无商品，点上方按钮添加</div>';
      return;
    }
    el.innerHTML = S.shopItems.map(item => `
      <div class="shop-manage-item">
        <div class="shop-manage-icon">${_escHtml(item.icon || '🎁')}</div>
        <div class="shop-manage-info">
          <div class="shop-manage-name">${_escHtml(item.name || '')}${item.active === false ? ' <span style="opacity:0.5;font-size:11px">(已下架)</span>' : ''}</div>
          <div class="shop-manage-pts">${item.ptsCost} 积分${item.desc ? ' · ' + _escHtml(item.desc) : ''}</div>
        </div>
        <div class="shop-manage-actions">
          <button class="shop-manage-edit" onclick="App.openShopItemForm('${item.id}')">编辑</button>
          <button class="shop-manage-del"  onclick="App.deleteShopItem('${item.id}')">删除</button>
        </div>
      </div>`).join('');
  }

  function openShopItemForm(id) {
    S.shopEditId = id;
    const titleEl = document.getElementById('shop-item-form-title');
    if (titleEl) titleEl.textContent = id ? '编辑商品' : '添加商品';
    const item = id ? S.shopItems.find(i => i.id === id) : null;
    document.getElementById('sif-icon').value = item ? (decodeFromSN(item.icon) || '') : '';
    document.getElementById('sif-name').value = item?.name || '';
    document.getElementById('sif-desc').value = item?.desc || '';
    document.getElementById('sif-pts').value  = item?.ptsCost || '';
    _shopManageSetView('form');
  }

  async function saveShopItem() {
    const icon    = document.getElementById('sif-icon').value.trim() || '🎁';
    const name    = document.getElementById('sif-name').value.trim();
    const desc    = document.getElementById('sif-desc').value.trim();
    const ptsCost = parseInt(document.getElementById('sif-pts').value) || 0;
    if (!name)       { showToast('请填写商品名称 ⚠️'); return; }
    if (ptsCost < 1) { showToast('积分价格至少 1 分 ⚠️'); return; }
    const saveBtn = document.getElementById('sif-save-btn');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中…'; }
    const data = { icon: encodeForSN(icon), name, desc, ptsCost, active: true };
    try {
      if (S.shopEditId) {
        await ShopData.updateItem(S.shopEditId, data);
        showToast('✅ 商品已更新');
      } else {
        await ShopData.addItem(data);
        showToast('✅ 商品已添加');
      }
      _shopManageSetView('list');
      await _renderShopManageList();
      if (S.shopTab === 'shop') await _renderShopItems();
    } catch(e) {
      const isNetErr = e.message.includes('fetch') || e.message.includes('network');
      showToast(isNetErr ? '📶 保存失败，网络不太好，再试一次' : '保存失败: ' + e.message);
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '保存 ✅'; }
    }
  }

  async function deleteShopItem(id) {
    const item = S.shopItems.find(i => i.id === id);
    if (!(await showConfirm(`确认删除「${item?.name || '此商品'}」？`))) return;
    try {
      await ShopData.deleteItem(id);
      showToast('🗑️ 已删除');
      await _renderShopManageList();
      if (S.shopTab === 'shop') await _renderShopItems();
    } catch(e) {
      showToast('删除失败: ' + e.message);
    }
  }

  /* ── Boot ── */
  // The saved session's load behind the splash: { match, char, ready }. 继续
  // waits on it instead of loading the same couple a second time.
  let _bootWarm = null;
  let _logins = 0;          // fresh sign-ins (继续) since the page opened

  async function boot() {
    _lastDay = todayStr();
    console.log('%c恋爱积分簿 ' + APP_VERSION, 'color:#5B9BD5;font-weight:bold');
    const vTag = document.getElementById('app-version-tag');
    if (vTag) {   // which version this phone runs and when it went live, readable at a glance (the full name under it)
      vTag.textContent = '';
      const a = document.createElement('div'), b = document.createElement('div');
      const v = appVer(); a.textContent = `版本 ${v.n}${v.when ? ` · ${v.when} 更新` : ''}`; b.textContent = APP_VERSION;
      a.style.cssText = 'font-size:13px;font-weight:700;color:var(--sub-ink, var(--sub))'; b.style.cssText = 'font-size:11px;margin-top:2px;color:var(--sub-ink, var(--sub))';
      vTag.style.opacity = '1'; vTag.append(a, b);
    }
    const savedKey = localStorage.getItem('sn_api_key');

    if (MAINTENANCE.on && !_maintBypass) {
      // Show the notice INSTEAD of the login form, and skip auto-resume so an
      // existing session can't slip past the gate.
      const card = document.getElementById('maint-card');
      const form = document.querySelector('#setup-overlay .setup-card');
      if (card) {
        card.style.display = '';
        document.getElementById('maint-title').textContent = MAINTENANCE.title;
        document.getElementById('maint-msg').innerHTML     = MAINTENANCE.message;
        document.getElementById('maint-sub').textContent   = MAINTENANCE.sub;
      }
      if (form) form.style.display = 'none';
      S.usingSN = false;
      await Data.init();
      return;
    }

    if (savedKey) {
      S.snInstance = SN_INSTANCE;
      S.apiKey     = savedKey;
      S.activeChar = localStorage.getItem('sn_char')      || 'char1';
      S.matchId    = localStorage.getItem('sn_match')     || '';
      S.charName1  = localStorage.getItem('sn_charname1') || S.charName1;
      S.charName2  = localStorage.getItem('sn_charname2') || S.charName2;
      S.usingSN    = true;
      const ready = (async () => { await Data.init(); await refresh(); })();
      _bootWarm = { match: S.matchId, char: S.activeChar, ready };
      const logins = _logins;
      try {
        await ready;
        Upd.resume();   // back from an update this tab reloaded for: straight in, no start page or 继续
        flushWeather();
        maybeShowAnniversary();
      } catch (err) {
        // 继续 may have signed in afresh while this was failing; that session
        // is good and is not this one to throw away.
        if (_logins === logins) {
          _bootWarm = null;
          S.usingSN = false;
          Upd.resume();   // a reload for an update can't go back in without the session: the start page returns
          /* Only a session the server refused is thrown away. Opening the app with
             no signal (the MRT, a plane) used to sign you out as well, username and
             all, so the next open with signal asked for everything again (found 12-05). */
          if (!_isNetworkError(err)) {
            localStorage.removeItem('sn_api_key');
            localStorage.removeItem('sn_refresh');
            localStorage.removeItem('sn_username');
            localStorage.removeItem('sn_char');
            localStorage.removeItem('sn_match');
          }
          await Data.init();
          await refresh();
        }
      }
    } else {
      S.usingSN    = false;
      S.snInstance = SN_INSTANCE;
      try { if (sessionStorage.getItem('sn_gone')) { sessionStorage.removeItem('sn_gone'); _loginErr('密码在另一台设备上改过了，请用新密码登录'); } } catch {}
      await Data.init();
      await refresh();
      if (Upd.resume()) { S.snInstance = 'localhost (Demo)'; maybeShowAnniversary(); }   // demo, reloaded for an update
    }
    Upd.start();

    /* update start page names (SVGs are embedded directly in HTML) */
    const sn1 = document.getElementById('sp-name-1');
    const sn2 = document.getElementById('sp-name-2');
    if (sn1) sn1.textContent = S.charName1 || '线条小狗·他';
    if (sn2) sn2.textContent = S.charName2 || '线条小狗·她';
  }

  /* ── 新外观 · 立体 (ui3d) — CLAUDE.md §7.31 ───────────────────────────────
     A soft-3D and motion layer over the same screens. The default look; each
     phone can go back to 经典 in 设置 › 外观风格, and that choice stays on that
     phone only (never synced). ui3d.css holds every rule, all scoped under html.ui3d; this
     block adds only what CSS cannot: the ＋ button and its sheet, the 月末结算
     chip, the nav pill, tilt toward the finger, the room's window light, and
     numbers that count up. Everything it inserts carries data-u3d, so turning it
     off takes it all back out.
     - The ＋ sheet saves through quickEntry(), the tiles' own path, so a quick
       entry is exactly the entry a tile would have made (who = S.activeChar).
     - Parallax moves the window, the pet and the light — never a decor piece:
       the drag, clamp and placement code measure pieces (§7.247, §7.249).
     - One set of document listeners, idle while the look is off. */
  const U3D_TILT = '.together-hero, .score-card, .month-mini, .tg-tile, #partner-wx, .entry-day-items, .home-duo .pet-banner-box, .home-duo .goal-box, .home-duo .goal-empty, .categories-grid .cat-card';
  const U3D_CLAY = `<svg data-u3d width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="u3d-clay" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="2.6" result="b"/>
    <feSpecularLighting in="b" surfaceScale="2.4" specularConstant=".7" specularExponent="16" lighting-color="#fff" result="s"><feDistantLight azimuth="235" elevation="50"/></feSpecularLighting>
    <feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
    <feDiffuseLighting in="b" surfaceScale="2.4" diffuseConstant="1.18" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="66"/></feDiffuseLighting>
    <feComposite in="d" in2="SourceAlpha" operator="in" result="d2"/>
    <feBlend in="SourceGraphic" in2="d2" mode="multiply" result="lit"/>
    <feComposite in="s2" in2="lit" operator="arithmetic" k1="0" k2=".5" k3="1" k4="0"/></filter></svg>`;
  const _u3dReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  // The default since 2026-11-15 (the user asked for it to need no switching); a
  // phone stays classic only once someone picks 经典 on it.
  function lookMode() { try { return localStorage.getItem(LOOK_KEY) === 'classic' ? 'classic' : 'ui3d'; } catch (e) { return 'ui3d'; } }

  function setLook(mode) {
    const on = mode === 'ui3d';
    try { localStorage.setItem(LOOK_KEY, on ? 'ui3d' : 'classic'); } catch (e) {}
    _u3dSet(on);
    showToast(on ? '✨ 新外观已打开 · 只在这台手机上' : '已换回经典外观 · 只在这台手机上');
  }

  function _u3dSet(on) {
    if (on === _u3d.on) return;
    _u3d.on = on;
    const root = document.documentElement;
    if (!on) {
      root.classList.remove('ui3d');
      document.querySelectorAll('[data-u3d]').forEach(n => n.remove());
      document.querySelectorAll('.u3d-tilt, .u3d-open, .u3d-hop').forEach(n => n.classList.remove('u3d-tilt', 'u3d-open', 'u3d-hop'));
      _u3dAddForm();                                   // unwraps the stepper, shows the <select> again
      return;
    }
    if (!document.getElementById('ui3d-css')) {
      const l = document.createElement('link');
      l.id = 'ui3d-css'; l.rel = 'stylesheet'; l.href = 'ui3d.css?v=' + encodeURIComponent(APP_VERSION);
      document.head.appendChild(l);
    }
    root.classList.add('ui3d');
    if (!document.getElementById('u3d-clay')) document.body.insertAdjacentHTML('beforeend', U3D_CLAY);   // index.html carries it; a stale copy may not
    const nav = document.querySelector('.bottom-nav'), tables = document.getElementById('nav-points');
    if (nav && tables) {
      nav.insertAdjacentHTML('afterbegin', '<span class="u3d-nav-ind" data-u3d></span>');
      tables.insertAdjacentHTML('afterend', '<button type="button" class="u3d-add" data-u3d aria-label="记一笔">＋</button>');
      const plus = tables.nextElementSibling;
      plus.addEventListener('click', () => openQuickAdd(plus));
      requestAnimationFrame(_u3dNavPlace);
    }
    const head = document.querySelector('.score-card-header');
    if (head) {
      head.insertAdjacentHTML('beforeend', '<button type="button" class="u3d-settle-chip" data-u3d>🎯 月末结算</button>');
      head.lastElementChild.addEventListener('click', (e) => { e.stopPropagation(); openSettleModal(); });
      _u3dSettleDue();
    }
    const days = document.getElementById('together-days');
    if (days) _u3dDays(days);
    _u3dRoom();
  }

  // Render hooks — cheap no-ops while the look is off.
  function _u3dPop(el, v, k) {
    const was = _u3d.last[k];
    _u3d.last[k] = v;
    if (!_u3d.on || !el || was === undefined || was === v || _u3dReduce()) return;
    el.classList.remove('u3d-pop'); void el.offsetWidth; el.classList.add('u3d-pop');
  }
  function _u3dDays(el) {
    _u3d.daysTarget = el.textContent;
    if (!_u3d.on || _u3d.counted) return;
    const to = parseInt(_u3d.daysTarget, 10);
    if (!Number.isFinite(to)) return;                    // '--' until a start date is known
    _u3d.counted = true;
    if (_u3dReduce()) return;
    const t0 = performance.now(), ms = 1300;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      if (!_u3d.on || k >= 1) { el.textContent = _u3d.daysTarget; return; }   // always lands on the real number
      el.textContent = String(Math.round((parseInt(_u3d.daysTarget, 10) || to) * (1 - Math.pow(1 - k, 3))));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function _u3dNavPlace() {
    if (!_u3d.on) return;
    const nav = document.querySelector('.bottom-nav'), ind = nav && nav.querySelector('.u3d-nav-ind');
    if (!ind) return;
    const it = nav.querySelector('.nav-item.active'), r = it && it.getBoundingClientRect();
    if (!r || !r.width) { ind.style.opacity = '0'; return; }   // 设置 is hidden under this look
    const nr = nav.getBoundingClientRect();
    ind.style.opacity = '1'; ind.style.left = (r.left - nr.left + 4) + 'px'; ind.style.width = (r.width - 8) + 'px';
  }
  // Due when an older month is still open, or in the month's last three days.
  function _u3dSettleDue() {
    const chip = document.querySelector('.u3d-settle-chip');
    if (!chip) return;
    const mk = monthKey(), t = new Date(), last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    const older = (S.entries || []).some(e => { const m = e.month || String(e.date || '').slice(0, 7); return m && m < mk; });
    chip.classList.toggle('due', older || t.getDate() >= last - 2);
  }

  /* ＋ 记一笔 — who, plus or minus, then tick as many as happened and save once */
  function openQuickAdd(fromBtn) {
    if (document.querySelector('.u3d-sheet')) return;
    let who = S.activeChar === 'char2' ? 'char2' : 'char1', sign = 1;
    const picked = new Set();   // category ids, kept across 加分/扣分
    const all = () => (S.categories || []).filter(c => c.active !== false);
    const cats = () => all().filter(c => (sign > 0 ? c.pts >= 0 : c.pts < 0));
    const chosen = () => all().filter(c => picked.has(c.id));
    document.body.insertAdjacentHTML('beforeend', `<div class="u3d-sheet-veil" data-u3d></div>
      <div class="u3d-sheet" data-u3d role="dialog" aria-modal="true" aria-label="记一笔">
        <div class="u3d-grab"></div><h3>记一笔 <small>可以多选</small></h3>
        <div class="u3d-seg"><button type="button" data-c="char1">给 ${_escHtml(charDisplayName('char1'))}</button><button type="button" data-c="char2">给 ${_escHtml(charDisplayName('char2'))}</button></div>
        <div class="u3d-seg"><button type="button" data-s="1">💙 加分</button><button type="button" data-s="-1">💔 扣分</button></div>
        <div class="u3d-cats"></div>
        <button type="button" class="u3d-go"></button>
        <button type="button" class="u3d-more">写备注或换日期 ›</button>
      </div>`);
    const veil = document.querySelector('.u3d-sheet-veil'), sheet = document.querySelector('.u3d-sheet');
    const grid = sheet.querySelector('.u3d-cats'), go = sheet.querySelector('.u3d-go');
    const render = () => {
      sheet.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === who));
      const sel = chosen();
      sheet.querySelectorAll('[data-s]').forEach(b => {
        b.classList.toggle('on', +b.dataset.s === sign);
        // picks on the tab you are not looking at would otherwise be invisible
        const n = sel.filter(c => (+b.dataset.s > 0 ? c.pts >= 0 : c.pts < 0)).length;
        b.querySelector('i') && b.querySelector('i').remove();
        if (n) b.insertAdjacentHTML('beforeend', `<i>${n}</i>`);
      });
      const list = cats();
      grid.innerHTML = list.length
        ? list.map(c => `<button type="button" class="u3d-cat${c.pts < 0 ? ' neg' : ''}${picked.has(c.id) ? ' on' : ''}" data-id="${_escHtml(c.id)}" aria-pressed="${picked.has(c.id)}"><span class="ic">${_escHtml(c.icon || '📌')}</span>${_escHtml(c.name)}<b>${c.pts > 0 ? '+' : ''}${c.pts}</b></button>`).join('')
        : `<div class="u3d-empty">还没有${sign > 0 ? '加分' : '扣分'}项目 · 去「积分 › 记分 › ⚙️ 管理」加</div>`;
      const sum = sel.reduce((n, c) => n + c.pts, 0), pts = `${sum > 0 ? '+' : ''}${sum} 分`;
      go.disabled = !sel.length;
      go.textContent = !sel.length ? '点一下选项目，可以多选'
        : sel.length === 1 ? `记给 ${charDisplayName(who)} · ${pts}`
        : `记给 ${charDisplayName(who)} · ${sel.length} 项 · ${pts}`;
    };
    render();
    requestAnimationFrame(() => { veil.classList.add('on'); sheet.classList.add('on'); });
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const close = () => {
      document.removeEventListener('keydown', onKey);
      sheet.classList.remove('on'); veil.classList.remove('on');
      setTimeout(() => { sheet.remove(); veil.remove(); }, 420);
    };
    document.addEventListener('keydown', onKey);
    veil.addEventListener('click', close);
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.c) { who = b.dataset.c; render(); return; }
      if (b.dataset.s) { sign = +b.dataset.s; render(); return; }
      if (b.dataset.id !== undefined) {
        picked.has(b.dataset.id) ? picked.delete(b.dataset.id) : picked.add(b.dataset.id);
        const top = grid.scrollTop; render(); grid.scrollTop = top;
        return;
      }
      if (b.classList.contains('u3d-more')) { close(); if (S.activeChar !== who) selectChar(who); openAddModal(); return; }
      if (b === go && !go.disabled) {
        const sel = chosen();
        if (!sel.length) return;
        go.disabled = true;
        close();
        if (S.activeChar !== who) selectChar(who);
        _u3dFly(fromBtn, who, sel.reduce((n, c) => n + c.pts, 0));
        await quickEntries(sel.map(c => c.id));
      }
    });
  }
  function _u3dFly(fromBtn, who, pts) {
    const pill = document.getElementById(`${who}-score-badge`);
    if (!pill || !fromBtn) return;
    const a = fromBtn.getBoundingClientRect(), b = pill.getBoundingClientRect();
    const land = () => {
      if (pts > 0 && !_u3dReduce()) _u3dConfetti(b.left + b.width / 2, b.top + b.height / 2);
      const wrap = document.getElementById(`char-img-wrap-${who === 'char1' ? 1 : 2}`);
      if (wrap) _u3dHop(wrap);
      try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
    };
    if (_u3dReduce()) return land();
    const fly = document.createElement('div');
    fly.className = 'u3d-fly'; fly.dataset.u3d = ''; fly.textContent = (pts > 0 ? '+' : '') + pts;
    if (pts < 0) fly.style.color = '#D9534F';
    fly.style.left = (a.left + a.width / 2) + 'px'; fly.style.top = a.top + 'px';
    document.body.appendChild(fly);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - a.top;
    fly.animate([
      { transform: 'translate(-50%,0) scale(.6)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * .4}px), ${Math.min(dy * .5, -120)}px) scale(1.3)`, opacity: 1, offset: .45 },
      { transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(.7)`, opacity: .9 },
    ], { duration: 900, easing: 'cubic-bezier(.3,.1,.3,1)' }).onfinish = () => { fly.remove(); land(); };
  }
  function _u3dConfetti(x, y) {
    const C = ['#FF8FC0', '#C69CFF', '#8FC4FF', '#FFD08F', '#7FD6A8'];
    for (let i = 0; i < 22; i++) {
      const c = document.createElement('div');
      c.className = 'u3d-confetti'; c.dataset.u3d = ''; c.style.left = x + 'px'; c.style.top = y + 'px'; c.style.background = C[i % C.length];
      document.body.appendChild(c);
      const ang = Math.random() * Math.PI * 2, d = 50 + Math.random() * 70;
      c.animate([
        { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * d}px), calc(-50% + ${Math.sin(ang) * d - 30}px)) rotate(${Math.random() * 540}deg)`, opacity: 1, offset: .6 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * d * 1.2}px), calc(-50% + ${Math.sin(ang) * d + 60}px)) rotate(${Math.random() * 720}deg)`, opacity: 0 },
      ], { duration: 1100 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => c.remove();
    }
  }
  // The art and the birthday crown layer hop together, so the crown stays on the head (§7.30).
  function _u3dHop(wrap) {
    if (_u3dReduce()) return;
    wrap.querySelectorAll('.char-svg, .char-img-custom, .bdf-crown-l').forEach(el => {
      el.classList.remove('u3d-hop'); void el.getBoundingClientRect(); el.classList.add('u3d-hop');
      el.addEventListener('animationend', () => el.classList.remove('u3d-hop'), { once: true });
    });
  }
  function _u3dHeart(x, y, glyph) {
    if (_u3dReduce()) return;
    const h = document.createElement('div');
    h.className = 'u3d-heart'; h.dataset.u3d = ''; h.textContent = glyph;
    h.style.left = x + 'px'; h.style.top = y + 'px'; h.style.setProperty('--dx', (Math.random() * 40 - 20) + 'px');
    document.body.appendChild(h); setTimeout(() => h.remove(), 1200);
  }

  /* 自定义记分 under the new look: the <select>, number box and date input stay
     the source of truth (submitEntry reads them); chips, a stepper and 今天/昨天
     just drive them. Rebuilt on every open, removed with everything data-u3d. */
  function _u3dAddForm() {
    const sheet = document.querySelector('#modal-add .modal-sheet'), sel = document.getElementById('add-cat-select');
    const pts = document.getElementById('add-pts'), date = document.getElementById('add-date');
    if (!sheet || !sel || !pts || !date) return;
    sheet.querySelectorAll('[data-u3d]').forEach(n => n.remove());
    const stepWrap = pts.parentElement.classList.contains('u3d-stepper') ? pts.parentElement : null;
    if (stepWrap) stepWrap.replaceWith(pts);
    sel.classList.remove('u3d-has-chips');
    if (!_u3d.on) return;
    // category chips
    const chips = document.createElement('div');
    chips.className = 'u3d-chips'; chips.dataset.u3d = '';
    const paint = () => chips.querySelectorAll('.u3d-chip').forEach(c => c.classList.toggle('on', c.dataset.v === sel.value));
    [...sel.options].forEach(o => {
      const b = document.createElement('button'), p = +o.dataset.pts || 0;
      b.type = 'button'; b.className = 'u3d-chip' + (p < 0 ? ' neg' : ''); b.dataset.v = o.value;
      b.textContent = o.textContent.replace(/\s*\([+\-−]?\d+\)\s*$/, '') + ' ';
      const n = document.createElement('b'); n.textContent = (p > 0 ? '+' : '') + p; b.appendChild(n);
      b.addEventListener('click', () => { sel.value = o.value; sel.onchange && sel.onchange(); paint(); });
      chips.appendChild(b);
    });
    sel.classList.add('u3d-has-chips'); sel.after(chips); paint();
    chips.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    // points stepper
    const wrap = document.createElement('div'); wrap.className = 'u3d-stepper';
    const mk = (t, d, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'u3d-step'; b.dataset.u3d = ''; b.textContent = t; b.setAttribute('aria-label', label);
      b.addEventListener('click', () => { pts.value = String((parseInt(pts.value, 10) || 0) + d); }); return b; };
    pts.replaceWith(wrap); wrap.append(mk('−', -1, '减一分'), pts, mk('＋', 1, '加一分'));
    // 今天 / 昨天
    const days = document.createElement('div'); days.className = 'u3d-days'; days.dataset.u3d = '';
    const y = new Date(); y.setDate(y.getDate() - 1);
    const paintDays = () => days.querySelectorAll('.u3d-chip').forEach(c => c.classList.toggle('on', c.dataset.v === date.value));
    [['今天', todayStr()], ['昨天', todayStr(y)]].forEach(([t, v]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'u3d-chip'; b.dataset.v = v; b.textContent = t;
      b.addEventListener('click', () => { date.value = v; date.oninput && date.oninput(); });
      days.appendChild(b);
    });
    date.before(days); paintDays();
    date.oninput = () => { _renderAddDateHint(); paintDays(); };   // _wireAddDate resets this on every open
  }

  /* 小窝: light falls from the window, down and away from it, onto the floor */
  function _u3dRoom() {
    if (!_u3d.on) return;
    const r = document.getElementById('pet-room');
    const rr = r && r.getBoundingClientRect();
    if (!rr || !rr.width) return;                      // closed — laid on the next open
    r.querySelectorAll(':scope > [data-u3d]').forEach(n => n.remove());
    const w = r.querySelector('.pet-window');
    const wr = w ? w.getBoundingClientRect() : { left: rr.left + rr.width * .68, right: rr.left + rr.width * .88, top: rr.top + rr.height * .12, bottom: rr.top + rr.height * .28 };
    const X = (x) => ((x - rr.left) / rr.width) * 100, Y = (y) => ((y - rr.top) / rr.height) * 100;
    const wl = X(wr.left), wrt = X(wr.right), wt = Y(wr.top), wb = Y(wr.bottom), wc = (wl + wrt) / 2, wm = (wt + wb) / 2;
    const fx = wc > 50 ? wc - 24 : wc + 24, fy = 86, fw = (wrt - wl) * 1.8;
    r.insertAdjacentHTML('beforeend', `<div class="u3d-room-light" data-u3d>
      <div class="u3d-glow" style="left:${wl - 6}%;top:${wt - 8}%;width:${wrt - wl + 12}%;height:${wb - wt + 16}%"></div>
      <div class="u3d-shaft" style="clip-path:polygon(${wl}% ${wm}%, ${wrt}% ${wm}%, ${fx + fw / 2}% ${fy}%, ${fx - fw / 2}% ${fy}%)"></div>
      <div class="u3d-patch" style="left:${fx - fw * .65}%;top:${fy - 6}%;width:${fw * 1.3}%;height:12%"></div></div>
      <div class="u3d-room-haze" data-u3d></div>`);
    const haze = r.lastElementChild;
    for (let i = 0; i < 8; i++) {
      const m = document.createElement('span'), t = Math.random();
      m.className = 'u3d-mote';
      m.style.left = (wc + (fx - wc) * t + (Math.random() - .5) * fw * .6) + '%';
      m.style.top = (wm + (fy - 10 - wm) * t) + '%';
      m.style.setProperty('--d', (7 + Math.random() * 6).toFixed(1) + 's');
      m.style.setProperty('--delay', (-Math.random() * 8).toFixed(1) + 's');
      m.style.setProperty('--mx', (-20 - Math.random() * 40) + 'px');
      m.style.setProperty('--my', (40 + Math.random() * 60) + 'px');
      haze.appendChild(m);
    }
  }
  function _u3dParallax(room, e) {
    if (!e || _u3dReduce() || _u3d.held || _roomBusyEditing()) { room.style.removeProperty('--u-px'); room.style.removeProperty('--u-py'); return; }
    const b = room.getBoundingClientRect();
    room.style.setProperty('--u-px', (((e.clientX - b.left) / b.width) * 2 - 1).toFixed(3));
    room.style.setProperty('--u-py', (((e.clientY - b.top) / b.height) * 2 - 1).toFixed(3));
  }
  function _u3dTiltAt(el, e) {
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--u-rx', ((.5 - y) * 9).toFixed(2) + 'deg');
    el.style.setProperty('--u-ry', ((x - .5) * 11).toFixed(2) + 'deg');
    el.style.setProperty('--u-mx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--u-my', (y * 100 - 30).toFixed(1) + '%');
  }

  document.addEventListener('pointerdown', (e) => {
    if (!_u3d.on) return;
    if (e.target.closest('.decor-piece')) _u3d.held = true;
    const el = e.target.closest(U3D_TILT);
    if (el && !_u3dReduce()) { _u3dTiltAt(el, e); el.classList.add('u3d-tilt'); _u3d.tilting = el; }
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    if (!_u3d.on) return;
    if (_u3d.tilting) _u3dTiltAt(_u3d.tilting, e);
    const room = e.target.closest && e.target.closest('#pet-room');
    if (room) _u3dParallax(room, e);
  }, { passive: true });
  const _u3dRelease = () => {
    _u3d.held = false;
    if (_u3d.tilting) { _u3d.tilting.classList.remove('u3d-tilt'); _u3d.tilting = null; }
    const room = document.getElementById('pet-room');
    if (room && _u3d.on) _u3dParallax(room, null);
  };
  document.addEventListener('pointerup', _u3dRelease, { passive: true });
  document.addEventListener('pointercancel', _u3dRelease, { passive: true });
  document.addEventListener('click', (e) => {
    if (!_u3d.on) return;
    const t = e.target;
    const row = t.closest('.entries-list .entry-item');
    if (row && !t.closest('.entry-edit, .entry-delete')) {
      const was = row.classList.contains('u3d-open');
      document.querySelectorAll('.entry-item.u3d-open').forEach(x => x.classList.remove('u3d-open'));
      if (!was) row.classList.add('u3d-open');
    }
    const wrap = t.closest('.char-img-wrap');
    if (wrap) { _u3dHop(wrap); _u3dHeart(e.clientX, e.clientY - 24, wrap.id.endsWith('2') ? '💗' : '💙'); }
  });
  window.addEventListener('resize', () => { _u3dNavPlace(); if (document.getElementById('pet-page')?.classList.contains('open')) _u3dRoom(); });
  // ?look=ui3d (or classic) in the address sets it for this phone, like ?dev=1 (§8.5) —
  // a link to try it, and how the browser suites run themselves in either look.
  try { const q = new URLSearchParams(location.search).get('look'); if (q === 'ui3d' || q === 'classic') localStorage.setItem(LOOK_KEY, q); } catch (e) {}
  if (lookMode() === 'ui3d') _u3dSet(true);

  // Run boot even if the DOM is already parsed — app.js is loaded via a
  // cache-busting async <script>, so DOMContentLoaded may have already fired
  // by the time this runs (which would otherwise leave the app un-booted).
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  // Coming back to the app (tab switch, phone unlock): sync with SN so a
  // settle or new entries from the partner's device show up without a manual reload
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !S.usingSN || !S.apiKey) return;
    refresh().catch(() => {});
    // Coming back to the app is the moment you most want the room to be right,
    // so check it now rather than waiting out the current gap.
    markLively();
    if (document.getElementById('pet-page')?.classList.contains('open')) {
      checkRoomRemote().catch(() => {});
    }
  });

  /* Close modals on overlay click (already set in openModal) */
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (document.getElementById('modal-confirm')?.classList.contains('open')) resolveConfirm(false);
      document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
    }
  });

  return {
    connect, register, switchTab, onRegCharChange, demoMode,
    playAnniversary: () => openAnniversary(null, false), closeAnniversary, openWhisper,
    toggleMode, selectChar,
    quickEntry, quickEntries, switchCatTab, openCheckin, doCheckin, doCheckinPartner, openAddModal, openEditEntryModal, submitEntry, deleteEntry,
    openSettleModal, confirmSettle,
    nav, showTables, showHistory, showSettings, saveConfig, changePassword, logout,
    pointsPane, openAdd, _tabTest: () => ({ tab: document.documentElement.dataset.tab || 'home', pane: _ptPane }),
    clearDemoData, resetPet,
    setTheme, setLook,
    claimReward,
    setCharImg, resetCharImg,
    openManage, openManageFromTable, openEditForm, saveEditForm,
    toggleCategoryActive, confirmDeleteItem,
    openModal, closeModal, resolveConfirm,
    showLovePage, closeLovePage,
    showLetters, closeLetters, openComposeLetter, sendLetter,
    openLetterReader, closeLetterReader, deleteLetter,
    pickMemoryPhoto, saveMemoryPhoto, deleteMemoryPhoto,
    playMemories, closeMemories, memoryPrev, memoryNext, toggleMemoryPlay,
    openGoalModal, saveGoal, clearGoal,
    openPetAdopt, pickPetSpecies, confirmAdopt,
    _petSvgTest: (st, sp) => petSvg(st, PET_SPECIES[sp]),   // art-review helper
    _petStatTest: () => {                                   // test helper
      const st = petStageInfo();
      return { exp: st.exp, lv: st.stage.lv, scale: st.scale, mood: petMood() };
    },
    openGames, closeGames, playGame, openCoop, openKB, closeKB, openHome, closeHome, _progTest: { sync: async () => { await Prog.idle(); const r = await Prog.sync(); await Prog.idle(); return r; }, merge: (a, b) => Prog.merge(a, b), local: () => Prog.local() }, _homeApiTest: () => _homeApi(), _themesAtTest: (d) => _themesAt(d), _coopApiTest: () => _coopApi(), _cgPayTest: (g, k, d) => _cgPay(g, k, d), _cgPaidKeysTest: (g) => _cgPaidKeys(g), _mgTest: () => _mg, _gamePointsTest: gamePoints, _gameBestTest: gameBest, _puzzlePhotoTest: (d) => _puzzlePhoto(d), _catchLevelTest: catchLevel,
    showPetHome, closePetHome, pokePet, openPetRename, renamePet,
    openDecor, closeDecor, decorTab, buyDecor, placeDecor, unplaceDecor, layerDecor,
    dismissSeasonCard, openDecorFromSeason,
    selectDecor, resizeDecor, removeSelectedDecor, refreshRoom, finishDecorEdit,
    _seasonStockTest: (d) => Object.entries(DECOR).filter(([,i]) => i.season && decorInSeason(i, d)).map(([k]) => k),
    // The same two questions for another couple's start_date ('' = not set yet).
    _seasonAtTest: (d, start) => { const keep = S.startDate; S.startDate = start;
      try { const th = currentTheme(d);
        return { id: th && th.id, name: th && th.name, num: th && th.num, speech: th && th.speech,
                 stock: Object.entries(DECOR).filter(([,i]) => i.season && decorInSeason(i, d)).map(([k]) => k),
                 left: Object.entries(DECOR).filter(([,i]) => i.anniv && decorInSeason(i, d)).map(([,i]) => decorDaysLeft(i, d)) };
      } finally { S.startDate = keep; } },
    _forceRoomBanner: () => showRoomUpdateBanner(),
    openCoinGuide, closeCoinGuide,
    _coinTest: () => ({ exp: petExp(), earned: nestCoinsEarned(), spent: nestCoinsSpent(), balance: nestCoins() }),
    _gcTest: () => ({ map: _gcMap(), today: gcToday(_gcMap()), mine: gcTotal(_gcMap()), partner: S.gcPartner || 0, all: gameCoinsAll(), per: GC_PER, day: GC_DAY }),
    _gcAward: (n, label) => gameCoins(n, label || '测试'),
    _scoreTest: () => ({ c1: S.char1Score, c2: S.char2Score }),
    _decorTest: () => DECOR,
    _lifetimeTest: () => lifetimeCombinedPoints(),
    _petRawTest: () => petExpDerived(),      // pre-baseline, before u_pet_base
    _stageTest: (v) => { const st = petStageInfo(v); return { lv: st.stage.lv, name: st.stage.name, pct: st.pct, next: st.next ? st.next.name : null, toNext: st.toNext, scale: st.scale }; },
    _roomSigTest: () => _roomSig(S.equipped, S.petName, S.petSpecies),
    _renderRoomTest: () => renderRoomItems(),
    _stackTest: () => [...document.querySelectorAll('#pet-decor-layer .decor-piece')]
      .map(e => ({ name: e.title, z: +getComputedStyle(e).zIndex })),
    _setChar: (w) => { S.activeChar = w; },
    openBirthdayPrep, closeBirthdayPrep, openBirthdayFromTab, closeBirthdayFilm, maybeShowBirthday, renderBdayCard,
    _bdayTest: (d) => ({ today: birthdaysToday(d), soon: partnerBirthdaySoon(d), tomorrow: _myBirthdayTomorrow(d), me: _me() }),
    _bdfState: () => _bdf && { scene: _bdf.order[_bdf.idx], order: _bdf.order.slice(), real: _bdf.real, opened: _bdf.opened },
    _bdayReset: () => _bdayReset(),
    _moodTest: () => petMood(),
    _moodFaceTest: () => petMoodFace(petMood()).label,
    _eqTest: () => S.equipped,
    _parseEqTest: (raw) => parseEquipped(raw),
    _encodeEqTest: (eq) => encodeEquipped(eq),
    _codesTest: () => ({ byId: _codeOf, byCode: _byCode }),
    _saveEqTest: () => saveEquipped(),
    _maintTest: () => MAINTENANCE,
    _annivTest: (d, start) => { const keep = S.startDate; if (start !== undefined) S.startDate = start;
      try { return annivOccasion(d); } finally { S.startDate = keep; } },
    _annivQuoteTest: (t) => _anvQuote(t),
    _annivMaybeTest: () => maybeShowAnniversary(),
    _annivNoteTest: (k) => Data.getAnnivNote(k),
    _annivNextTest: (d) => { const o = nextAnnivOccasion(d); return o && { key: o.key, label: o.label, inDays: o.inDays }; },
    _annivStateTest: () => _anv && { t: _anv.t, total: _anv.total, built: !!_anv.built, playing: _anv.playing,
      scene: _anv.cur && _anv.cur.id, plan: _anv.plan.map(p => p.id), data: _anv.data,
      letterSecs: (_anv.plan.find(p => p.id === 'letter') || {}).d },
    _bootTest: () => boot(),
    _setMode: (m) => { S.mode = m; },
    _yearReviewTest: (y) => computeYearReview(y, (S.entries||[]).filter(e => (e.date||'').startsWith(String(y)))),
    _yearReviewFullTest: async (y) => { S.historyRecords = await Data.getHistory();
      return computeYearReview(y, await Data.getEntriesOfYear(y)); },
    _themeTest: (d) => currentTheme(d),
    _particleTest: (d, i) => themeParticle(currentTheme(d), d, i),
    _zodiacTest: (y) => zodiacEmoji(y),
    _periodTest: (d) => { const p = periodOf(d); return { id: p.id, name: p.name, hi: p.hi }; },
    _moonTest: (d) => moonInfo(d),
    _wxIconTest: (k, day) => wxIcon(k, day),
    _wxDayTest: () => _wxDay,
    _weatherKindTest: (c, mm) => weatherKind(c, mm),
    _applyWeatherTest: (k) => applyWeather(k),
    _roomWeatherTest: () => _wxKind,
    _partnerWxTest: () => partnerWeather(),
    _publishWeatherTest: (k) => publishWeather(k), _fwTest: () => _fwStat, _liveTest: () => Live.state(), _liveCtl: () => Live._test, _fwRemoteTest: (ev) => !!(_fw && _fw.remote(ev)),
    // init() asks for /entries early; a write after that must make getEntries ask again
    _entriesAheadTest: async (row) => { await Data.init(); await Data.addEntry(row); return (await Data.getEntries()).some(e => e.desc === row.desc); },
    _inFlightTest: () => [..._inFlight.keys()],
    // lets a test put a partner's reading in the other slot and re-render
    _setPartnerWxTest: (raw) => { if (_me() === 'char2') S.wx1 = raw; else S.wx2 = raw;
      renderPartnerWeather(); },
    _isNewDecorTest: (id) => isNewDecor(id),
    _daysLeftTest: (id, d) => decorDaysLeft(DECOR[id], d),
    _renderSeasonTest: () => renderSeasonCard(),
    _tickTest: () => _clockTick(),
    _syncGapTest: () => _syncGap(),
    _markLivelyTest: () => markLively(),
    _setLivelyTest: (ms) => { _lastLively = Date.now() - ms; },
    _busyEditTest: () => _roomBusyEditing(),
    _nextMilestoneTest: (d) => nextMilestone(d),
    _memRetry: () => loadMemories(true),
    viewPhoto, closePhotoView,
    _daysTogetherTest: (s, ref) => daysTogether(s, ref ? new Date(ref) : undefined),
    _isNetErrTest: (m) => _isNetworkError(new TypeError(m)),
    _retriesTest: () => NET_RETRIES,
    _snFetchTest: (p) => snFetch(p),
    _loginErrTest: (e) => _loginErr(_loginErrText(e)),
    _inSeasonTest: (id, d) => decorInSeason(DECOR[id], d),
    _seasonLabelTest: (id) => decorSeasonLabel(DECOR[id]),
    _renderLetterBannerTest: () => renderLetterBanner(),
    _refreshWeatherTest: () => refreshWeather(),
    _coordsTest: () => guessCoords(),
    _wxModeTest: () => wxMode(),
    _flushWeatherTest: () => flushWeather(),
    _noteUpdateTest: () => noteUpdate(),
    _anvTest: {   // 两周年 (tools/anniv2-test.js): the gate on a given day (and start date), its first week, the gold 「2」
      open: (iso, start) => { const s0 = S.startDate; if (start !== undefined) S.startDate = start; try { return _annivTwoOpen(new Date(iso)); } finally { S.startDate = s0; } },
      week: (iso) => _anvWeek(new Date(iso)), keep: (g) => _anvKeep(g), has: (g) => _anvHas(g), partner: (m) => { S.anvPartner = m; },
    },
    _updTest: () => Upd.state(), _updCheck: () => Upd.check(),   // (tools/update-test.js)   // (tools/version-test.js: the 「已更新到」 note without signing in)
    // host lets a test point snFetch at a mockable origin — demo mode leaves
    // snInstance as 'localhost (Demo)', which makes an unparseable URL, so
    // fetch throws before the request is ever interceptable.
    _fakeSessionTest: (host) => { S.usingSN = true; S.apiKey = 'test';
      if (host) S.snInstance = host; flushWeather(); },
    _pendingWxTest: () => _wxPending,
    _lastPublishedTest: () => _lastPublished,
    _htmlVTest: () => HTML_V,
    setWeatherMode,
    _moonSvgTest: (d) => moonSvg(d),
    _applyThemeTest: (d) => applyTheme(d),   // seasons take a date so they're testable
    _festivalTest: (d) => currentTheme(d)?.effect,
    showAchievements, showYearReview, closeYearReview, playYearMemories,
    showShop, closeShop, shopTabSwitch,
    openBuySheet, closeBuySheet, confirmBuy,
    confirmUseItem,
    openShopManage, openShopItemForm, shopManageBack, saveShopItem, deleteShopItem,
  };
})();

/* ── Start page transition ── */
function startApp() {
  Music.toggle();
  const sp = document.getElementById('start-page');
  if (!sp) return;
  sp.classList.add('sp-exiting');

  function showLogin() {
    const el = document.getElementById('start-page');
    if (el) el.remove();

    const savedName = localStorage.getItem('sn_username');
    const nameEl = document.getElementById('sn-username');
    const btn    = document.getElementById('sn-connect-btn');
    if (savedName && nameEl) nameEl.value = savedName;
    // 「继续 (name) →」 only for the account this phone already knows; a phone
    // that has never logged in used to read 「继续 (…) →」.
    const updateBtn = () => {
      const typed = nameEl?.value?.trim() || '';
      if (btn) btn.textContent = savedName && (!typed || typed === savedName) ? `继续 (${savedName}) →` : '登录';
    };
    updateBtn();
    nameEl?.addEventListener('input', updateBtn);

    document.getElementById('setup-overlay').classList.remove('hidden');
  }

  sp.addEventListener('animationend', showLogin, { once: true });
  setTimeout(showLogin, 800); // fallback if animationend doesn't fire
}

/* ── Background music (local MP3) ── */
const Music = (() => {
  // Festival id -> filename in the repo root. Empty for now — fill in as
  // tracks are added. Any festival with no entry here (or whose file 404s)
  // just keeps playing DEFAULT_SRC; a missing/unlicensed track degrades to
  // "plays the normal track", never to silence or a broken player.
  const FESTIVAL_TRACKS = {
    // nye: 'countdown.mp3', cny: 'cny.mp3', vday: 'vday.mp3', ...
  };
  const DEFAULT_SRC = 'Right Here Waiting (Piano Version).mp3';
  // The anniversary film's own song. Until this file is in the repo root the
  // error handler below falls straight back to DEFAULT_SRC — never silence.
  const FILM_SRC = 'A Thousand Years (Piano).mp3';

  let audio        = null;
  let playing      = false;
  let baseVolume   = 0.35;
  let currentTrack = 'default';   // 'default' or a FESTIVAL_TRACKS key

  function _initAudio() {
    audio = document.getElementById('bg-audio');
    if (audio) {
      audio.volume = baseVolume;
      audio.addEventListener('error', _onTrackError);
    }
    syncFestivalTrack();
    if (localStorage.getItem('music_on') === 'true') _play();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _initAudio);
  } else {
    _initAudio();
  }

  function _play() {
    if (!audio) return;
    audio.play().then(() => {
      playing = true;
      _updateBtn();
      localStorage.setItem('music_on', 'true');
    }).catch(() => {});
  }

  function _pause() {
    if (!audio) return;
    audio.pause();
    playing = false;
    _updateBtn();
    localStorage.setItem('music_on', 'false');
  }

  function _updateBtn() {
    const btn  = document.getElementById('music-btn');
    const icon = document.getElementById('music-icon');
    if (!btn || !icon) return;
    if (playing) { btn.classList.add('playing');    icon.textContent = '🎵'; }
    else         { btn.classList.remove('playing'); icon.textContent = '🔇'; }
  }

  // A track that hasn't been added to the repo yet (or any other load
  // failure) falls back to the always-present default rather than leaving
  // the player silently broken.
  function _onTrackError() {
    if (currentTrack === 'default') return;   // default itself is broken — nothing left to fall back to
    currentTrack = 'default';
    audio.src = DEFAULT_SRC;
    if (playing) audio.play().catch(() => {});
  }

  // Short volume dip across the swap so a festival boundary crossed while
  // the app sits open doesn't hard-cut the audio.
  function _fadeToSrc(src) {
    const steps = 8, stepMs = 60;
    let i = 0;
    const fadeOut = setInterval(() => {
      i++;
      audio.volume = Math.max(0, baseVolume * (1 - i / steps));
      if (i < steps) return;
      clearInterval(fadeOut);
      audio.src = src;
      audio.currentTime = 0;
      audio.play().catch(() => {});
      let j = 0;
      const fadeIn = setInterval(() => {
        j++;
        audio.volume = Math.min(baseVolume, baseVolume * (j / steps));
        if (j >= steps) clearInterval(fadeIn);
      }, stepMs);
    }, stepMs);
  }

  // Called from App's applyTheme() — same live-update hook that keeps
  // data-theme/data-period/data-festival current. `fest` is the theme object
  // from currentTheme(); omit it to ask App for the current one directly
  // (used on boot, before applyTheme has run once).
  function syncFestivalTrack(fest) {
    if (!audio) return;
    if (fest === undefined) { try { fest = App._themeTest(); } catch (e) { fest = null; } }
    const id  = (fest && fest.priority >= 10) ? fest.id : null;
    const has = id && FESTIVAL_TRACKS[id];
    const key = has ? id : 'default';
    if (key === currentTrack) return;
    currentTrack = key;
    const src = has ? FESTIVAL_TRACKS[id] : DEFAULT_SRC;
    if (playing) _fadeToSrc(src); else audio.src = src;
  }

  // The anniversary film plays its own song from the top, then
  // leaves the player as it found it. It never touches the saved music_on
  // preference: watching a film is not a vote to have music on every day.
  let _filmWasPlaying = false;
  const _filmSrcOk = {};              // src → true/false once checked (absent = not yet)
  // Asked while the envelope is showing. Phones only allow sound inside the
  // tap itself, and a missing file only reports its error AFTER play() — by
  // then the tap is spent and the fallback would be silent. So decide the
  // song before the tap, not after it.
  function prepareFilm(src = FILM_SRC) {
    if (src in _filmSrcOk) return;
    _filmSrcOk[src] = null;
    fetch(encodeURI(src), { method: 'HEAD', cache: 'no-store' })
      .then(r => { _filmSrcOk[src] = r.ok && /audio|mpeg|octet/.test(r.headers.get('content-type') || 'audio'); })
      .catch(() => { _filmSrcOk[src] = false; });
  }
  function startFilm(src = FILM_SRC) {
    if (!audio) return;
    _filmWasPlaying = playing;
    const own = _filmSrcOk[src] === true;
    currentTrack = own ? 'film' : 'default';   // 'film' ≠ default, so a late error still falls back
    audio.src = own ? src : DEFAULT_SRC;
    audio.volume = Math.max(baseVolume, 0.5);
    audio.play().then(() => { playing = true; _updateBtn(); }).catch(() => {});
  }
  function endFilm() {
    if (!audio) return;
    audio.volume = baseVolume;
    if (!_filmWasPlaying) { audio.pause(); playing = false; _updateBtn(); }
    syncFestivalTrack();
  }

  return {
    startFilm, endFilm, prepareFilm,
    toggle() { playing ? _pause() : _play(); },
    kick() { if (!playing && localStorage.getItem('music_on') === 'true') _play(); },   // back on after an update's reload
    setVolume(v) { baseVolume = v / 100; if (audio) audio.volume = baseVolume; },
    syncFestivalTrack,
  };
})();
