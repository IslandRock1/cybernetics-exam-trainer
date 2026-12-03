/* ============================================================
   Cybernetics Arena — client engine
   XP, levels, badges, daily quests, offline queue, leaderboard.
   Depends on window.SCORING (trainer/scoring.js).
   ============================================================ */
(function () {
  'use strict';

  const S = window.SCORING;
  if (!S) {
    console.error('Cybernetics Arena: scoring.js did not load.');
    return;
  }

  const CACHE_KEY = 'cybernetics_arena_cache_v1';
  const MAX_QUEUE = 1500;
  const CACHE_LIMIT = 6;

  let api = null;
  let state = null;
  let cache = {};
  let syncing = false;
  let flushTimer = null;
  let retryTimer = null;
  let profileTimer = null;
  let arenaTimer = null;
  let retryMs = 5000;
  let lastKnownLevel = 1;
  let lbError = '';
  let joinBusy = false;
  let claimBusy = false;
  let joinError = '';
  let claimError = '';
  let joinDraft = '';
  let claimDraft = { name: '', code: '' };
  let adminKey = '';
  let adminPlayers = null;
  let adminError = '';
  let currentLb = { win: 'all', board: 'xp', lecture: '' };

  /* ---------------- state ---------------- */

  function freshCounts() {
    return {
      reviews: 0,
      quizCorrect: 0,
      quizTotal: 0,
      perfectQuiz: 0,
      quiz80: 0,
      orals: 0,
      session15: 0,
    };
  }

  function defaultState() {
    return {
      version: 1,
      player: null,
      recovery: null,
      syncedXp: 0,
      server: {
        xp: 0,
        xpWeek: 0,
        level: 1,
        rank: null,
        accuracy: null,
        badges: [],
        title: null,
        avatar: null,
        hidden: false,
        lastSync: 0,
      },
      queue: [],
      today: { date: '', counts: freshCounts() },
      quests: { date: '', items: [], claimed: [] },
      badges: {},
      titles: { selected: 'Initiate' },
      avatar: 'teal',
      banner: 'grid',
      frame: 'none',
      showcase: [],
      streaks: { current: 0, best: 0 },
      settings: { apiBase: '', autoSync: true },
      meta: { created: 0, migratedLegacy: false, lastActiveDay: '', lastSync: 0, importedBadges: 0 },
      profileDirty: false,
      authError: false,
    };
  }

  function migrate(input) {
    const d = defaultState();
    const s = input && typeof input === 'object' ? input : d;
    const out = Object.assign({}, d, s);
    out.server = Object.assign({}, d.server, s.server || {});
    out.settings = Object.assign({}, d.settings, s.settings || {});
    out.meta = Object.assign({}, d.meta, s.meta || {});
    out.titles = Object.assign({}, d.titles, s.titles || {});
    out.streaks = Object.assign({}, d.streaks, s.streaks || {});
    out.today = Object.assign({}, d.today, s.today || {});
    out.today.counts = Object.assign(freshCounts(), (s.today && s.today.counts) || {});
    out.quests = Object.assign({}, d.quests, s.quests || {});
    if (!Array.isArray(out.queue)) out.queue = [];
    if (!Array.isArray(out.quests.items)) out.quests.items = [];
    if (!Array.isArray(out.quests.claimed)) out.quests.claimed = [];
    if (!Array.isArray(out.server.badges)) out.server.badges = [];
    if (!out.badges || typeof out.badges !== 'object' || Array.isArray(out.badges)) out.badges = {};
    for (const id of Object.keys(out.badges)) if (!S.BADGE_BY_ID[id]) delete out.badges[id];
    out.syncedXp = Number(out.syncedXp) || 0;
    if (typeof out.avatar !== 'string') out.avatar = 'teal';
    if (typeof out.banner !== 'string') out.banner = 'grid';
    if (typeof out.frame !== 'string') out.frame = 'none';
    if (!Array.isArray(out.showcase)) out.showcase = [];
    out.showcase = out.showcase.filter(id => typeof id === 'string' && S.BADGE_BY_ID[id]).slice(0, 3);
    if (typeof out.titles.selected !== 'string') out.titles.selected = 'Initiate';
    if (!out.meta.created) out.meta.created = now();
    return out;
  }

  function save() {
    if (api) api.save();
  }

  function toast(msg) {
    if (api) api.toast(msg);
  }

  function esc(value) {
    return api ? api.esc(value) : String(value);
  }

  function fmtXp(n) {
    return S.formatXp(n);
  }

  function now() {
    return api ? api.now() : Date.now();
  }

  function dayKey() {
    return api ? api.dayKey() : new Date().toISOString().slice(0, 10);
  }

  function getStore() {
    return api.getStore();
  }

  function xp() {
    if (!state) return 0;
    let total = Number(state.syncedXp) || 0;
    for (const e of state.queue) total += Number(e.xp) || 0;
    return total;
  }

  function level() {
    if (!state) return 1;
    return S.levelFromXp(xp());
  }

  /* Quiz accuracy used for accuracy-gated cosmetics. When the player has
     joined the Arena the server is the authority; otherwise use local history. */
  function localQuizAccuracy() {
    let correct = 0;
    let total = 0;
    try {
      const st = getStore();
      const stats = st && st.stats ? st.stats : {};
      const recent = Array.isArray(stats.quizRecent) ? stats.quizRecent.slice(-S.ACCURACY_WINDOW) : null;
      if (recent && recent.length >= S.MIN_QUIZ_ANSWERS) {
        total = recent.length;
        correct = recent.reduce((sum, value) => sum + (value ? 1 : 0), 0);
        return S.accuracyPct(correct, total, S.MIN_QUIZ_ANSWERS);
      }

      /* Older saves have no per-answer window; approximate from the most
         recent quiz sessions, taking at most the last ACCURACY_WINDOW answers. */
      const quizzes = Array.isArray(stats.quizzes) ? stats.quizzes : [];
      for (const q of quizzes) {
        const qTotal = Math.max(0, Math.floor(Number(q.total) || 0));
        if (!qTotal) continue;
        const take = Math.min(qTotal, S.ACCURACY_WINDOW - total);
        if (take <= 0) break;
        const qCorrect = Math.max(0, Math.min(qTotal, Number(q.correct) || 0));
        correct += take * (qCorrect / qTotal);
        total += take;
        if (total >= S.ACCURACY_WINDOW) break;
      }
    } catch (e) {
      return null;
    }
    return S.accuracyPct(correct, total, S.MIN_QUIZ_ANSWERS);
  }

  function cosmeticAccuracy() {
    if (state && state.player && state.server && state.server.accuracy) {
      return state.server.accuracy.qualified ? state.server.accuracy.pct : null;
    }
    return localQuizAccuracy();
  }

  function unlocked(kind, item) {
    const lv = level();
    const acc = cosmeticAccuracy();
    if (kind === 'avatar') return S.avatarUnlocked(lv, item.id, acc);
    if (kind === 'banner') return S.bannerUnlocked(lv, item.id, acc);
    if (kind === 'frame') return S.frameUnlocked(lv, item.id, acc);
    if (kind === 'theme') return S.themeUnlocked(lv, item.id, acc);
    return S.cosmeticUnlocked(item, lv, acc);
  }

  function reloadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      cache = raw ? JSON.parse(raw) : {};
      if (!cache || typeof cache !== 'object' || Array.isArray(cache)) cache = {};
    } catch (e) {
      cache = {};
    }
  }

  function saveCache() {
    try {
      const keys = Object.keys(cache);
      if (keys.length > CACHE_LIMIT) {
        keys.sort((a, b) => (cache[a].ts || 0) - (cache[b].ts || 0));
        while (keys.length > CACHE_LIMIT) delete cache[keys.shift()];
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (e) {
      /* cache is optional */
    }
  }

  /* ---------------- levels, badges, quests ---------------- */

  function normalizeCosmetics() {
    const lv = level();
    const acc = cosmeticAccuracy();
    if (!S.titlesUnlocked(lv).some(t => t.name === state.titles.selected)) {
      state.titles.selected = S.titleForLevel(lv).name;
    }
    if (!S.avatarUnlocked(lv, state.avatar, acc)) {
      const unlocked = S.AVATARS.filter(a => S.avatarUnlocked(lv, a.id, acc));
      state.avatar = (unlocked[unlocked.length - 1] || S.AVATARS[0]).id;
    }
    if (!S.bannerUnlocked(lv, state.banner, acc)) state.banner = S.BANNERS[0].id;
    if (!S.frameUnlocked(lv, state.frame, acc)) state.frame = S.FRAMES[0].id;
    state.showcase = (Array.isArray(state.showcase) ? state.showcase : [])
      .filter(id => S.BADGE_BY_ID[id] && state.badges[id])
      .slice(0, 3);
  }

  function maybeLevelUp() {
    const lv = level();
    if (lv > lastKnownLevel) {
      lastKnownLevel = lv;
      showLevelUp(lv);
      refreshTopbar();
      checkLevelBadges();
    }
  }

  function showLevelUp(lv) {
    if (!document || !document.body) return;
    const title = S.titleForLevel(lv).name;
    const colors = ['#4fd1c5', '#63b3ed', '#b794f4', '#f6e05e', '#68d391', '#fc8181'];
    let confetti = '';
    for (let i = 0; i < 26; i++) {
      const x = (Math.random() * 2 - 1).toFixed(2);
      const r = Math.round(Math.random() * 360);
      const d = Math.round(Math.random() * 420);
      confetti += '<span class="confetti" style="--x:' + x + ';--r:' + r + 'deg;--d:' + d + 'ms;background:' + colors[i % colors.length] + '"></span>';
    }
    const el = document.createElement('div');
    el.className = 'levelup-overlay';
    el.innerHTML = '<div class="levelup-card">' +
      '<div class="levelup-kicker">Level up</div>' +
      '<div class="levelup-big">' + lv + '</div>' +
      '<div class="levelup-title">' + esc(title) + '</div>' +
      '<div class="levelup-sub">Keep going — the next title is waiting.</div>' +
      confetti +
      '</div>';
    document.body.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 3400);
  }

  function showBadgeToast(id) {
    const b = S.BADGE_BY_ID[id];
    if (b) toast('Badge unlocked: ' + b.icon + ' ' + b.name);
  }

  function awardBadge(id, opts) {
    if (!state || !S.BADGE_BY_ID[id]) return false;
    if (state.badges[id]) return false;
    const options = opts || {};
    state.badges[id] = { earnedAt: now(), imported: !!options.imported };
    if (!options.silent && !options.imported) showBadgeToast(id);
    state.profileDirty = true;
    save();
    if (!options.noRefresh) refreshUI();
    if (!options.imported) scheduleProfile();
    return true;
  }

  function matureCount() {
    return (api.DB.cards || []).filter(c => (api.srsOf(c.id) || {}).reps >= 3).length;
  }

  function checkStreakBadges(opts) {
    const best = Math.max(Number(state.streaks.current) || 0, Number(state.streaks.best) || 0);
    if (best >= 3) awardBadge('streak_3', opts);
    if (best >= 7) awardBadge('streak_7', opts);
    if (best >= 14) awardBadge('streak_14', opts);
    if (best >= 30) awardBadge('streak_30', opts);
    if (best >= 50) awardBadge('streak_50', opts);
  }

  function checkMasteryBadges(opts) {
    let count = 0;
    let anyMaster = false;
    let anyExpert = false;
    for (const l of api.DB.lectures) {
      const m = api.lectureMastery(l.id);
      if (m >= 0.7) count++;
      if (m >= 0.8) anyMaster = true;
      if (m >= 0.9) anyExpert = true;
    }
    if (anyMaster) awardBadge('module_master', opts);
    if (anyExpert) awardBadge('module_expert', opts);
    if (count >= 4) awardBadge('halfway_there', opts);
    if (count >= api.DB.lectures.length && api.DB.lectures.length) awardBadge('full_circle', opts);
  }

  function checkLevelBadges(opts) {
    const lv = level();
    if (lv >= 10) awardBadge('level_10', opts);
    if (lv >= 25) awardBadge('level_25', opts);
  }

  function checkAccuracyBadge(opts) {
    const acc = localQuizAccuracy();
    if (acc != null && acc >= 90) awardBadge('accuracy_90', opts);
  }

  function checkMilestoneBadges(opts) {
    const st = getStore();
    const stats = st && st.stats ? st.stats : {};
    const quizzes = Array.isArray(stats.quizzes) ? stats.quizzes : [];
    const orals = Array.isArray(stats.orals) ? stats.orals : [];
    const defenses = Array.isArray(stats.defenses) ? stats.defenses : [];
    if ((stats.reviews || 0) >= 500) awardBadge('review_500', opts);
    if (quizzes.length >= 50) awardBadge('quiz_veteran', opts);
    const perfect = quizzes.filter(q => Number(q.total) >= 10 && Number(q.pct) === 100).length;
    if (perfect >= 25) awardBadge('perfect_25', opts);
    if (orals.length >= 10) awardBadge('oral_marathon', opts);
    if (defenses.length >= 1) awardBadge('defense_ready', opts);
    checkAccuracyBadge(opts);
    checkLevelBadges(opts);
  }

  function importLegacy() {
    const st = getStore();
    const stats = st.stats || {};
    const streak = stats.streak || {};
    state.streaks = {
      current: Math.max(0, Number(streak.current) || 0),
      best: Math.max(0, Number(streak.best) || 0),
    };

    const imported = [];
    const mark = id => {
      if (!state.badges[id]) {
        state.badges[id] = { earnedAt: now(), imported: true };
        imported.push(id);
      }
    };

    if ((stats.reviews || 0) >= 1) mark('first_steps');
    if ((stats.reviews || 0) >= 100) mark('century');

    const quizzes = Array.isArray(stats.quizzes) ? stats.quizzes : [];
    if (quizzes.length >= 10) mark('quiz_rookie');
    if (quizzes.some(q => Number(q.total) >= 10 && Number(q.pct) === 100)) mark('perfect_ten');

    const orals = Array.isArray(stats.orals) ? stats.orals : [];
    if (orals.some(o => Number(o.pct) >= 83)) mark('oral_ace');

    if (matureCount() >= 100) mark('deep_freeze');
    if ((api.DB.cards || []).some(c => {
      const s = api.srsOf(c.id);
      return s && Number(s.lapses) > 0 && Number(s.reps) >= 3;
    })) mark('comeback');

    let count = 0;
    let anyMaster = false;
    for (const l of api.DB.lectures) {
      const m = api.lectureMastery(l.id);
      if (m >= 0.7) count++;
      if (m >= 0.8) anyMaster = true;
    }
    if (anyMaster) mark('module_master');
    if (count >= 4) mark('halfway_there');
    if (count >= api.DB.lectures.length && api.DB.lectures.length) mark('full_circle');

    if (state.streaks.best >= 3) mark('streak_3');
    if (state.streaks.best >= 7) mark('streak_7');
    if (state.streaks.best >= 14) mark('streak_14');
    if (state.streaks.best >= 30) mark('streak_30');

    state.meta.migratedLegacy = true;
    if (imported.length) {
      state.meta.importedBadges = imported.length;
      state.profileDirty = true;
      save();
      setTimeout(() => {
        toast('Imported ' + imported.length + ' badge' + (imported.length === 1 ? '' : 's') + ' from your existing progress.');
      }, 700);
    }
    save();
  }

  function ensureToday() {
    const dk = dayKey();
    if (!state.today || state.today.date !== dk) {
      state.today = { date: dk, counts: freshCounts() };
      save();
    }
    if (!state.quests || state.quests.date !== dk || !Array.isArray(state.quests.items) || !state.quests.items.length) {
      state.quests = { date: dk, items: S.questsForDay(dk), claimed: [] };
      save();
    }
  }

  function touchDay() {
    ensureToday();
    if (state.meta.lastActiveDay !== state.today.date) {
      state.meta.lastActiveDay = state.today.date;
      enqueue({ type: 'session_bonus', xp: S.XP.firstSessionOfDay, meta: { kind: 'daily_first' } });
      toast('Daily session bonus +' + S.XP.firstSessionOfDay + ' XP');
      save();
    }
  }

  function bump(metric, n) {
    ensureToday();
    state.today.counts[metric] = (Number(state.today.counts[metric]) || 0) + (n == null ? 1 : n);
    checkQuests();
    save();
  }

  function checkQuests() {
    ensureToday();
    const counts = state.today.counts;
    for (const q of state.quests.items) {
      if (state.quests.claimed.includes(q.id)) continue;
      if ((Number(counts[q.metric]) || 0) >= q.target) {
        state.quests.claimed.push(q.id);
        enqueue({
          type: 'quest',
          xp: q.reward,
          meta: { questId: q.id, templateId: q.templateId, label: q.label },
        });
        toast('Quest complete: ' + q.label + ' +' + q.reward + ' XP');
      }
    }
    save();
  }

  /* ---------------- queue + sync ---------------- */

  function eventId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  function cleanEvent(e) {
    const out = {
      id: e.id,
      type: e.type,
      ts: e.ts,
      xp: Math.max(0, Math.round(Number(e.xp) || 0)),
    };
    if (e.lecture) out.lecture = e.lecture;
    if (e.correct !== undefined) out.correct = e.correct ? 1 : 0;
    if (e.total !== undefined) out.total = Math.max(0, Math.round(Number(e.total) || 0));
    if (e.grade !== undefined) out.grade = Math.max(0, Math.min(3, Math.round(Number(e.grade) || 0)));
    if (e.meta) out.meta = e.meta;
    return out;
  }

  function enqueue(evt) {
    if (!state) return null;
    const e = {
      id: eventId(),
      type: evt.type,
      ts: now(),
      xp: Math.max(0, Math.round(Number(evt.xp) || 0)),
    };
    if (evt.lecture) e.lecture = evt.lecture;
    if (evt.correct !== undefined) e.correct = evt.correct ? 1 : 0;
    if (evt.total !== undefined) e.total = Math.max(0, Math.round(Number(evt.total) || 0));
    if (evt.grade !== undefined) e.grade = Math.max(0, Math.min(3, Math.round(Number(evt.grade) || 0)));
    if (evt.meta) e.meta = evt.meta;

    state.queue.push(e);
    if (state.queue.length > MAX_QUEUE) {
      state.queue.splice(0, state.queue.length - MAX_QUEUE);
      toast('Offline queue was full; the oldest events were dropped.');
    }
    save();
    refreshTopbar();
    maybeLevelUp();
    scheduleFlush(1800);
    return e;
  }

  function profilePayload() {
    return {
      title: state.titles.selected,
      avatar: state.avatar,
      banner: state.banner,
      frame: state.frame,
      showcase: Array.isArray(state.showcase) ? state.showcase.slice(0, 3) : [],
      streakCurrent: Number(state.streaks.current) || 0,
      streakBest: Number(state.streaks.best) || 0,
      badges: Object.keys(state.badges),
    };
  }

  function apiBase() {
    if (!state) return '';
    const custom = String(state.settings.apiBase || '').trim().replace(/\/+$/, '');
    if (custom) return custom;
    const cfg = window.TRAINER_CONFIG && window.TRAINER_CONFIG.apiBase;
    if (cfg && String(cfg).trim()) return String(cfg).trim().replace(/\/+$/, '');
    if (location.protocol === 'http:' || location.protocol === 'https:') return location.origin;
    return '';
  }

  async function apiFetch(pathname, opts) {
    const base = apiBase();
    if (!base) throw new Error('Set the server URL in Settings first.');
    const options = opts || {};
    const headers = Object.assign({}, options.headers || {});
    if (state.player && state.player.token) headers.Authorization = 'Bearer ' + state.player.token;
    let body;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    let res;
    try {
      res = await fetch(base + pathname, {
        method: options.method || 'GET',
        headers,
        body,
      });
    } catch (e) {
      const err = new Error('Could not reach the server.');
      err.cause = e;
      throw err;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.error) || ('Server error ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function adoptPlayer(p) {
    if (!p) return;
    state.server = Object.assign({}, state.server, {
      xp: Number(p.xp) || 0,
      xpWeek: Number(p.xpWeek) || state.server.xpWeek || 0,
      level: Number(p.level) || S.levelFromXp(Number(p.xp) || 0),
      rank: p.rank == null ? null : Number(p.rank),
      accuracy: p.accuracy || null,
      badges: Array.isArray(p.badges) ? p.badges.slice() : [],
      title: p.title || null,
      avatar: p.avatar || null,
      banner: p.banner || null,
      frame: p.frame || null,
      showcase: Array.isArray(p.showcase) ? p.showcase.slice(0, 3) : [],
      hidden: !!p.hidden,
      lastSync: now(),
    });
    state.streaks = {
      current: Math.max(0, Number(p.streak && p.streak.current) || 0),
      best: Math.max(
        Number(p.streak && p.streak.best) || 0,
        Number(p.streak && p.streak.current) || 0
      ),
    };
    for (const id of state.server.badges) {
      if (S.BADGE_BY_ID[id] && !state.badges[id]) state.badges[id] = { earnedAt: now(), synced: true };
    }
    if (state.player && p.name) state.player.name = p.name;
    if (p.title && !state.profileDirty) state.titles.selected = p.title;
    if (p.avatar && (!state.profileDirty || !state.player)) state.avatar = p.avatar;
    if (p.banner && (!state.profileDirty || !state.player)) state.banner = p.banner;
    if (p.frame && (!state.profileDirty || !state.player)) state.frame = p.frame;
    if (Array.isArray(p.showcase) && (!state.profileDirty || !state.player)) state.showcase = p.showcase.slice(0, 3);
  }

  function scheduleFlush(ms) {
    if (!state || !state.settings.autoSync) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => { flushTimer = null; flush(); }, ms == null ? 1800 : ms);
  }

  function scheduleRetry() {
    if (retryTimer) clearTimeout(retryTimer);
    retryMs = Math.min(300000, Math.max(5000, retryMs * 2));
    retryTimer = setTimeout(() => { retryTimer = null; flush(); }, retryMs);
  }

  async function flush() {
    if (!state || syncing) return;
    if (!state.player || !state.player.token || !apiBase()) return;

    if (!state.queue.length) {
      if (state.profileDirty) await patchProfile();
      return;
    }

    syncing = true;
    const batch = state.queue.slice(0, 200);
    try {
      const data = await apiFetch('/api/events', {
        method: 'POST',
        body: { events: batch.map(cleanEvent), profile: profilePayload() },
      });
      const done = new Set([].concat(data.accepted || [], data.duplicates || []));
      const rejected = new Set((data.rejected || []).map(r => r.id));
      state.queue = state.queue.filter(e => !done.has(e.id) && !rejected.has(e.id));
      if (rejected.size) toast(rejected.size + ' queued event' + (rejected.size === 1 ? '' : 's') + ' could not sync and was skipped.');

      state.syncedXp = Number(data.player && data.player.xp) || 0;
      adoptPlayer(data.player);
      state.profileDirty = false;
      state.authError = false;
      state.server.lastSync = now();
      state.meta.lastSync = now();
      retryMs = 5000;
      normalizeCosmetics();
      cache = {};
      saveCache();
      save();
      maybeLevelUp();
      refreshUI();
      if (api.currentRoute() === 'arena') fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
      if (state.queue.length) scheduleFlush(400);
    } catch (err) {
      if (err.status === 401) {
        state.authError = true;
        if (state.player) state.player.token = '';
        save();
        toast('Session expired. Restore with your recovery code.');
        refreshUI();
      } else if (err.status >= 400 && err.status < 500) {
        toast(err.message || 'The server rejected the sync.');
        refreshUI();
      } else {
        scheduleRetry();
        refreshUI();
      }
    } finally {
      syncing = false;
    }
  }

  async function flushNow() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    await flush();
    if (state.profileDirty) await patchProfile();
  }

  function scheduleProfile() {
    if (!state || !state.player || !state.player.token) return;
    if (profileTimer) clearTimeout(profileTimer);
    profileTimer = setTimeout(() => { profileTimer = null; patchProfile(); }, 1500);
  }

  async function patchProfile() {
    if (!state || !state.player || !state.player.token || !apiBase()) return false;
    try {
      const data = await apiFetch('/api/me', { method: 'PATCH', body: profilePayload() });
      state.syncedXp = Number(data.player && data.player.xp) || 0;
      adoptPlayer(data.player);
      state.profileDirty = false;
      state.authError = false;
      normalizeCosmetics();
      cache = {};
      saveCache();
      save();
      maybeLevelUp();
      refreshUI();
      if (api.currentRoute() === 'arena') fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
      return true;
    } catch (err) {
      if (err.status === 401) {
        state.authError = true;
        if (state.player) state.player.token = '';
        save();
        refreshUI();
      } else if (err.status === 400) {
        normalizeCosmetics();
        save();
      }
      return false;
    }
  }

  async function fetchMe() {
    if (!state.player || !state.player.token || !apiBase()) return null;
    try {
      const data = await apiFetch('/api/me');
      state.syncedXp = Number(data.player && data.player.xp) || 0;
      adoptPlayer(data.player);
      state.authError = false;
      if (!state.profileDirty && data.player.title) state.titles.selected = data.player.title;
      if (data.player.avatar && !state.profileDirty) state.avatar = data.player.avatar;
      if (data.player.banner && !state.profileDirty) state.banner = data.player.banner;
      if (data.player.frame && !state.profileDirty) state.frame = data.player.frame;
      if (Array.isArray(data.player.showcase) && !state.profileDirty) state.showcase = data.player.showcase.slice(0, 3);
      normalizeCosmetics();
      save();
      maybeLevelUp();
      refreshUI();
      return data.player;
    } catch (err) {
      if (err.status === 401) {
        state.authError = true;
        if (state.player) state.player.token = '';
        save();
        refreshUI();
      }
      return null;
    }
  }

  function setApiBase(url) {
    const value = String(url || '').trim().replace(/\/+$/, '');
    if (value && !/^https?:\/\//i.test(value)) {
      toast('Server URL must start with http:// or https://');
      return false;
    }
    state.settings.apiBase = value;
    cache = {};
    saveCache();
    save();
    refreshUI();
    return true;
  }

  async function testConnection() {
    if (!apiBase()) {
      toast('Set the server URL first.');
      return false;
    }
    try {
      const data = await apiFetch('/api/health');
      toast('Connected · ' + data.players + ' player' + (data.players === 1 ? '' : 's') + ' on the board.');
      return true;
    } catch (e) {
      toast('Could not reach the server. Check the URL, port and firewall.');
      return false;
    }
  }

  async function register(name) {
    if (joinBusy) return;
    const trimmed = String(name || '').trim();
    joinDraft = trimmed;
    joinError = '';
    claimError = '';
    if (trimmed.length < 2) {
      joinError = 'Choose a nickname with at least 2 characters.';
      refreshUI();
      return;
    }
    if (!apiBase()) {
      joinError = 'Set the server URL in Settings first.';
      refreshUI();
      return;
    }
    joinBusy = true;
    try {
      const data = await apiFetch('/api/players', { method: 'POST', body: { name: trimmed } });
      state.player = { id: data.player.id, name: data.player.name, token: data.token };
      state.recovery = { name: data.player.name, code: data.recoveryCode };
      state.authError = false;
      state.syncedXp = Number(data.player.xp) || 0;
      adoptPlayer(data.player);
      awardBadge('arena_founder', { silent: false });
      state.profileDirty = true;
      save();
      lastKnownLevel = level();
      joinDraft = '';
      joinError = '';
      toast('Joined the Arena. Save your recovery code!');
      await flushNow();
      await fetchLeaderboard(true).catch(() => {});
      if (api.currentRoute() === 'arena' || api.currentRoute() === 'settings') api.render();
      else refreshUI();
    } catch (err) {
      joinError = err.message || 'Could not join.';
      refreshUI();
    } finally {
      joinBusy = false;
    }
  }

  async function claimProfile(name, code) {
    if (claimBusy) return;
    const trimmedName = String(name || '').trim();
    const trimmedCode = String(code || '').trim();
    claimDraft = { name: trimmedName, code: trimmedCode };
    joinError = '';
    claimError = '';
    if (!trimmedName || !trimmedCode) {
      claimError = 'Enter the nickname and the recovery code.';
      refreshUI();
      return;
    }
    if (!apiBase()) {
      claimError = 'Set the server URL in Settings first.';
      refreshUI();
      return;
    }
    claimBusy = true;
    try {
      const data = await apiFetch('/api/claim', {
        method: 'POST',
        body: { name: trimmedName, recoveryCode: trimmedCode },
      });
      state.player = { id: data.player.id, name: data.player.name, token: data.token };
      state.recovery = { name: data.player.name, code: data.recoveryCode };
      state.authError = false;
      state.syncedXp = Number(data.player.xp) || 0;
      adoptPlayer(data.player);
      awardBadge('arena_founder', { silent: true });
      state.profileDirty = true;
      save();
      lastKnownLevel = level();
      claimDraft = { name: '', code: '' };
      claimError = '';
      toast('Profile restored. This device now owns the nickname.');
      await fetchMe().catch(() => {});
      await flushNow();
      await fetchLeaderboard(true).catch(() => {});
      if (api.currentRoute() === 'arena' || api.currentRoute() === 'settings') api.render();
      else refreshUI();
    } catch (err) {
      claimError = err.message || 'Could not restore the profile.';
      refreshUI();
    } finally {
      claimBusy = false;
    }
  }

  async function syncNow() {
    if (!apiBase()) { toast('Set the server URL first.'); return; }
    if (!state.player || !state.player.token) { toast('Join the Arena first.'); return; }
    await flushNow();
    await fetchMe().catch(() => {});
    await fetchLeaderboard(true).catch(() => {});
    refreshUI();
    if (!state.authError && !state.queue.length) toast('Synced.');
  }

  async function setHidden(hidden) {
    if (!state.player || !state.player.token) return;
    try {
      const data = await apiFetch('/api/me', { method: 'PATCH', body: { hidden: !!hidden } });
      state.syncedXp = Number(data.player && data.player.xp) || 0;
      adoptPlayer(data.player);
      save();
      toast(hidden ? 'Hidden from the leaderboard.' : 'Visible on the leaderboard.');
      await fetchLeaderboard(true).catch(() => {});
      refreshUI();
    } catch (e) {
      toast(e.message || 'Could not update visibility.');
    }
  }

  async function deleteProfile() {
    if (!state.player || !state.player.token) return;
    if (!confirm('Delete your leaderboard profile and all server XP? Local study progress and cards are not affected.')) return;
    try {
      await apiFetch('/api/me', { method: 'DELETE' });
    } catch (e) {
      toast(e.message || 'Could not delete the profile.');
      return;
    }
    state.player = null;
    state.recovery = null;
    state.syncedXp = 0;
    state.queue = [];
    state.server = defaultState().server;
    state.banner = 'grid';
    state.frame = 'none';
    state.showcase = [];
    state.authError = false;
    state.profileDirty = false;
    delete state.badges.arena_founder;
    cache = {};
    saveCache();
    save();
    lastKnownLevel = 1;
    toast('Leaderboard profile deleted.');
    await fetchLeaderboard(true).catch(() => {});
    if (api.currentRoute() === 'arena' || api.currentRoute() === 'settings') api.render();
    else refreshUI();
  }

  async function saveProfileFromForm() {
    if (!state.player) return;
    const name = valueOf('profileName').trim();
    const title = valueOf('profileTitle');
    const avatar = valueOf('profileAvatar');
    const banner = valueOf('profileBanner');
    const frame = valueOf('profileFrame');
    const picked = Array.from(document.querySelectorAll('[data-showcase]:checked')).map(x => x.value);
    if (!name) { toast('Nickname cannot be empty.'); return; }
    state.titles.selected = title || state.titles.selected;
    state.avatar = avatar || state.avatar;
    state.banner = banner || state.banner;
    state.frame = frame || state.frame;
    state.showcase = picked.slice(0, 3);
    if (picked.length > 3) toast('Only 3 badges fit in the showcase; the first 3 were kept.');
    state.profileDirty = true;
    try {
      if (name !== state.player.name) {
        const data = await apiFetch('/api/me', { method: 'PATCH', body: { name } });
        state.syncedXp = Number(data.player && data.player.xp) || 0;
        adoptPlayer(data.player);
        if (state.recovery) state.recovery.name = data.player.name;
      }
      await patchProfile();
      save();
      toast('Profile updated. It will sync with the next XP sync if the server is offline.');
      api.render();
    } catch (e) {
      toast(e.message || 'Could not save the profile.');
    }
  }

  /* ---------------- leaderboard fetch + UI ---------------- */

  function lbKey() {
    return currentLb.win + '|' + currentLb.board + '|' + (currentLb.lecture || 'all');
  }

  function leaderboardData() {
    const cached = cache[lbKey()];
    return cached ? cached.data : null;
  }

  function cacheAge() {
    const cached = cache[lbKey()];
    return cached ? now() - cached.ts : null;
  }

  async function fetchLeaderboard(force) {
    if (!apiBase()) return null;
    const key = lbKey();
    const cached = cache[key];
    if (!force && cached && now() - cached.ts < 30000) return cached.data;
    try {
      const q = new URLSearchParams({ window: currentLb.win, board: currentLb.board });
      if (currentLb.lecture) q.set('lecture', currentLb.lecture);
      const data = await apiFetch('/api/leaderboard?' + q.toString());
      cache[key] = { ts: now(), data };
      saveCache();
      lbError = '';
      return data;
    } catch (e) {
      lbError = 'Could not reach the server. Check the URL and try again.';
      return cached ? cached.data : null;
    }
  }

  function valueOf(id) {
    const el = document.getElementById(id);
    return el ? el.value : '';
  }

  function timeAgo(ts) {
    const sec = Math.max(0, Math.floor((now() - ts) / 1000));
    if (sec < 10) return 'just now';
    if (sec < 60) return sec + 's ago';
    const min = Math.floor(sec / 60);
    if (min < 60) return min + 'm ago';
    const h = Math.floor(min / 60);
    if (h < 24) return h + 'h ago';
    return Math.floor(h / 24) + 'd ago';
  }

  function statusInfo() {
    if (!apiBase()) return { kind: 'local', text: 'Local mode — add the server URL in Settings to join the Arena.' };
    if (!state.player) return { kind: 'join', text: 'Server connected. Join with a nickname to appear on the board.' };
    if (state.authError) return { kind: 'bad', text: 'Session expired — restore this profile with your recovery code.' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { kind: 'offline', text: 'Offline — XP is queued and will sync when the server is reachable.' };
    if (lbError) return { kind: 'offline', text: 'Server unreachable — showing cached data if available.' };
    if (state.queue.length) return { kind: 'pending', text: state.queue.length + ' event' + (state.queue.length === 1 ? '' : 's') + ' queued for sync.' };
    if (state.server.lastSync) return { kind: 'online', text: 'Synced ' + timeAgo(state.server.lastSync) + '.' };
    return { kind: 'online', text: 'Ready to sync.' };
  }

  function statusHtml() {
    const st = statusInfo();
    const base = apiBase();
    return '<div class="arena-status">' +
      '<span class="status-dot ' + st.kind + '"></span>' +
      '<span class="arena-status-text">' + esc(st.text) + '</span>' +
      '<span class="spacer"></span>' +
      (base ? '<span class="badge">' + esc(base.replace(/^https?:\/\//, '')) + '</span>' : '') +
      (base && state.player && !state.authError ? '<button class="btn btn-sm" data-action="gamify-sync">Sync now</button>' : '') +
      '<button class="btn btn-sm" data-action="nav" data-route="settings">Settings</button>' +
      '</div>';
  }

  function avatarHtml(p, cls) {
    /* state.player only stores id/name/token on this device; the equipped
       avatar/frame live on state, so use them when rendering the owner. */
    const isSelf = !!(p && state && state.player && p === state.player);
    const av = S.avatarById((p && p.avatar) || (isSelf ? state.avatar : null));
    const name = (p && p.name) || '?';
    const initial = String(name).trim().charAt(0).toUpperCase() || '?';
    const rawFrame = p && p.frame ? p.frame : (isSelf ? state.frame : null);
    const frame = S.frameById(rawFrame);
    return '<div class="avatar av-' + esc(av.id) + ' frame-' + esc(frame.id) + (cls ? ' ' + cls : '') + '">' + esc(initial) + '</div>';
  }

  function bannerHtml(id) {
    const b = S.bannerById(id);
    return '<div class="profile-banner banner-' + esc(b.id) + '"><span class="pb-label">' + esc(b.name) + '</span></div>';
  }

  function bannerStrip(id) {
    const b = S.bannerById(id);
    return '<div class="profile-banner mini banner-' + esc(b.id) + '"></div>';
  }

  function showcaseHtml(ids) {
    const list = (Array.isArray(ids) ? ids : []).filter(id => S.BADGE_BY_ID[id]);
    if (!list.length) return '';
    return '<div class="showcase">' + list.map(id => {
      const b = S.BADGE_BY_ID[id];
      return '<span class="showcase-item" title="' + esc(b.desc) + '"><span class="si-ico">' + b.icon + '</span>' + esc(b.name) + '</span>';
    }).join('') + '</div>';
  }

  function showcaseIconsHtml(ids, cls) {
    const list = (Array.isArray(ids) ? ids : []).filter(id => S.BADGE_BY_ID[id]);
    if (!list.length) return '';
    return '<span class="showcase-icons ' + esc(cls || '') + '">' + list.map(id => {
      const b = S.BADGE_BY_ID[id];
      return '<span title="' + esc(b.name + ' — ' + b.desc) + '">' + b.icon + '</span>';
    }).join('') + '</span>';
  }

  function cosmeticSelectOptions(items, selected, kind) {
    return items.map(item => {
      const ok = unlocked(kind, item);
      const levelLabel = kind === 'avatar' ? ' · Level ' + item.level : '';
      const lockLabel = ok ? '' : (kind === 'avatar' ? ' — locked' : ' — 🔒 ' + esc(item.unlockHint || 'Locked'));
      return '<option value="' + esc(item.id) + '"' + (item.id === selected ? ' selected' : '') + (ok ? '' : ' disabled') + '>' +
        esc(item.name) + levelLabel + lockLabel + '</option>';
    }).join('');
  }

  function cosmeticRequirement(item) {
    if (item.accuracy != null) return 'Accuracy ' + item.accuracy + '%';
    return 'Level ' + (item.level || 1);
  }

  function cosmeticPreview(kind, item) {
    if (kind === 'banner') return bannerStrip(item.id);
    if (kind === 'frame') {
      const initial = String((state.player && state.player.name) || '?').trim().charAt(0).toUpperCase() || '?';
      return '<span class="avatar av-' + esc(state.avatar) + ' frame-' + esc(item.id) + ' cosmetic-avatar">' + esc(initial) + '</span>';
    }
    return '<span class="avatar av-' + esc(item.id) + ' cosmetic-avatar">' + esc(String(item.name).charAt(0)) + '</span>';
  }

  function cosmeticGallery(kind, label, items, selected) {
    return '<div class="cosmetic-section"><div class="cosmetic-label">' + esc(label) + '</div><div class="cosmetic-grid">' +
      items.map(item => {
        const ok = unlocked(kind, item);
        const isSelected = item.id === selected;
        return '<button type="button" class="cosmetic-option' + (ok ? '' : ' locked') + (isSelected ? ' selected' : '') + '"' +
          ' data-action="gamify-use-cosmetic" data-kind="' + esc(kind) + '" data-id="' + esc(item.id) + '"' +
          (ok ? '' : ' disabled aria-disabled="true"') + '>' +
          cosmeticPreview(kind, item) +
          '<span class="co-name">' + esc(item.name) + '</span>' +
          (kind === 'avatar' ? '<span class="co-level">' + esc(cosmeticRequirement(item)) + '</span>' : '') +
          '<span class="co-hint">' + (ok ? (isSelected ? 'Equipped' : 'Tap to equip') : '🔒 ' + esc(item.unlockHint || 'Locked')) + '</span>' +
          '</button>';
      }).join('') +
      '</div></div>';
  }

  function cosmeticsPanelHtml() {
    const acc = cosmeticAccuracy();
    const accText = acc == null ? 'not enough quiz answers yet' : acc + '%';
    return '<div class="panel-head"><div><h2>Cosmetics</h2><div class="panel-sub">Every cosmetic is shown. Locked items stay locked until you meet their requirement.</div></div><span class="badge">Quiz accuracy ' + esc(accText) + ' · last ' + S.ACCURACY_WINDOW + '</span></div>' +
      cosmeticGallery('avatar', 'Avatars', S.AVATARS, state.avatar) +
      cosmeticGallery('banner', 'Profile banners', S.BANNERS, state.banner) +
      cosmeticGallery('frame', 'Avatar frames', S.FRAMES, state.frame) +
      '<p class="hint">Accuracy cosmetics unlock at 90% across your last ' + S.ACCURACY_WINDOW + ' quiz answers (at least ' + S.MIN_QUIZ_ANSWERS + ' needed). Themes are in Settings → Appearance.</p>';
  }

  function useCosmetic(kind, id) {
    const lists = { avatar: S.AVATARS, banner: S.BANNERS, frame: S.FRAMES };
    const item = (lists[kind] || []).find(x => x.id === id);
    if (!item) return;
    if (!unlocked(kind, item)) {
      toast('Still locked — ' + (item.unlockHint || 'keep studying.'));
      return;
    }
    if (kind === 'avatar') state.avatar = item.id;
    else if (kind === 'banner') state.banner = item.id;
    else if (kind === 'frame') state.frame = item.id;
    if (state.player) {
      state.profileDirty = true;
      save();
      scheduleProfile();
    } else {
      save();
    }
    toast(item.name + ' equipped.');
    refreshUI();
  }

  function profileCardHtml() {
    if (!state.player) {
      if (!apiBase()) {
        return '<div class="panel-head"><div><h2>Join the Arena</h2><div class="panel-sub">The leaderboard needs a server URL before you can join.</div></div></div>' +
          '<div class="empty" style="padding:1.2rem"><div class="e-ico">🌐</div><p>Open Settings and enter the server URL, for example <code>https://cyberneticsleaderboard.oysteinmb.no</code>.</p><button class="btn btn-primary" data-action="nav" data-route="settings">Open Settings</button></div>';
      }
      return '<div class="panel-head"><div><h2>Join the Arena</h2><div class="panel-sub">Pick a nickname. No password — the server gives you a recovery code.</div></div><span class="badge gold">Honor-system board</span></div>' +
        (joinError ? '<div class="feedback no">' + esc(joinError) + '</div>' : '') +
        (state.authError ? '<div class="feedback no">Your session expired. Use the recovery code below to restore the profile.</div>' : '') +
        '<div class="arena-form">' +
        '<div class="field"><label for="joinName">Nickname</label><input id="joinName" maxlength="24" autocomplete="nickname" placeholder="e.g. KalmanKid" value="' + esc(joinDraft) + '"></div>' +
        '<button class="btn btn-primary" data-action="gamify-join"' + (joinBusy ? ' disabled' : '') + '>Join leaderboard</button>' +
        '</div>' +
        '<details class="gamify-details"><summary>Already joined? Restore this profile</summary>' +
        (claimError ? '<div class="feedback no">' + esc(claimError) + '</div>' : '') +
        '<div class="arena-form" style="margin-top:.6rem">' +
        '<div class="field"><label for="claimName">Nickname</label><input id="claimName" maxlength="24" placeholder="Your nickname" value="' + esc(claimDraft.name) + '"></div>' +
        '<div class="field"><label for="claimCode">Recovery code</label><input id="claimCode" placeholder="CYBE-XXXX-XXXX-XXXX-XXXX" value="' + esc(claimDraft.code) + '"></div>' +
        '<button class="btn" data-action="gamify-claim"' + (claimBusy ? ' disabled' : '') + '>Restore</button>' +
        '</div>' +
        '<p class="hint">Restoring rotates the token and recovery code. The previous device will need the new code to sync.</p>' +
        '</details>' +
        '<p class="hint">Your recovery code is shown after joining. Keep it safe; it is the only way to restore this profile on another device.</p>';
    }

    const p = S.levelProgress(xp());
    const s = state.server;
    const rank = s.rank ? '#' + s.rank : '—';
    const accuracy = s.accuracy && s.accuracy.pct != null ? s.accuracy.pct + '%' : '—';
    const recovery = state.recovery && state.recovery.code
      ? '<span class="recovery-code" id="recoveryCode">' + esc(state.recovery.code) + '</span><button class="btn btn-sm" data-action="gamify-copy-recovery" data-code="' + esc(state.recovery.code) + '">Copy</button>'
      : '<span class="muted">Not stored on this device. Use the code you saved when you joined.</span>';
    const restoreName = claimDraft.name || (state.player ? state.player.name : '');
    const restoreCode = claimDraft.code || (state.recovery ? state.recovery.code : '');

    return '<div class="panel-head"><div><h2>' + esc(state.player.name) + '</h2><div class="panel-sub">' + esc(p.title) + ' · Level ' + p.level + '</div></div>' +
      '<div class="row" style="gap:.4rem">' + (s.hidden ? '<span class="badge warn">Hidden</span>' : '<span class="badge good">On the board</span>') + '<span class="badge">' + esc(state.titles.selected) + '</span></div></div>' +
      bannerHtml(state.banner) +
      '<div class="profile-card">' +
      avatarHtml(state.player, 'avatar-lg') +
      '<div class="profile-main">' +
      '<div class="xp-bar"><span style="width:' + p.pct + '%"></span></div>' +
      '<div class="profile-stats">' +
      '<span><strong>' + fmtXp(p.xp) + '</strong><small>XP</small></span>' +
      '<span><strong>' + rank + '</strong><small>Rank</small></span>' +
      '<span><strong>' + (state.streaks.current || 0) + '</strong><small>Streak</small></span>' +
      '<span><strong>' + accuracy + '</strong><small>Accuracy</small></span>' +
      '<span><strong>' + Object.keys(state.badges).length + '</strong><small>Badges</small></span>' +
      '</div>' +
      '<div class="hint">' + p.into + ' / ' + (p.next - p.base) + ' XP to level ' + (p.level + 1) + (state.queue.length ? ' · ' + state.queue.length + ' queued' : '') + '</div>' +
      '</div></div>' +
      showcaseHtml(state.showcase) +
      (state.authError ? '<div class="feedback no">Session expired. Restore with your recovery code below.</div>' +
        '<details class="gamify-details" open><summary>Restore this profile</summary>' +
        (claimError ? '<div class="feedback no">' + esc(claimError) + '</div>' : '') +
        '<div class="arena-form" style="margin-top:.6rem">' +
        '<div class="field"><label for="claimName">Nickname</label><input id="claimName" maxlength="24" value="' + esc(restoreName) + '"></div>' +
        '<div class="field"><label for="claimCode">Recovery code</label><input id="claimCode" placeholder="CYBE-XXXX-XXXX-XXXX-XXXX" value="' + esc(restoreCode) + '"></div>' +
        '<button class="btn" data-action="gamify-claim"' + (claimBusy ? ' disabled' : '') + '>Restore</button>' +
        '</div></details>' : '') +
      '<div class="row" style="margin-top:.8rem">' +
      '<button class="btn btn-sm" data-action="gamify-sync">Sync now</button>' +
      '<button class="btn btn-sm" data-action="gamify-hide">' + (s.hidden ? 'Show me' : 'Hide me') + '</button>' +
      '<button class="btn btn-sm" data-action="nav" data-route="settings">Settings</button>' +
      '</div>' +
      '<details class="gamify-details"><summary>Edit profile</summary>' +
      '<div class="arena-form" style="margin-top:.6rem">' +
      '<div class="field"><label for="profileName">Nickname</label><input id="profileName" maxlength="24" value="' + esc(state.player.name) + '"></div>' +
      '<div class="field"><label for="profileTitle">Title</label><select id="profileTitle">' +
      S.titlesUnlocked(p.level).map(t => '<option value="' + esc(t.name) + '"' + (t.name === state.titles.selected ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label for="profileAvatar">Avatar</label><select id="profileAvatar">' +
      cosmeticSelectOptions(S.AVATARS, state.avatar, 'avatar') +
      '</select></div>' +
      '<div class="field"><label for="profileBanner">Banner</label><select id="profileBanner">' +
      cosmeticSelectOptions(S.BANNERS, state.banner, 'banner') +
      '</select></div>' +
      '<div class="field"><label for="profileFrame">Avatar frame</label><select id="profileFrame">' +
      cosmeticSelectOptions(S.FRAMES, state.frame, 'frame') +
      '</select></div>' +
      '<div class="field"><label>Badge showcase — pick up to 3 <span class="hint" id="showcaseCount">' + state.showcase.length + '/3 selected</span></label><div class="badge-pick">' +
      (S.BADGES.filter(b => state.badges[b.id]).map(b => '<label><input type="checkbox" data-showcase value="' + esc(b.id) + '"' + (state.showcase.includes(b.id) ? ' checked' : '') + '> <span>' + b.icon + ' ' + esc(b.name) + '</span></label>').join('') || '<span class="hint">Earn a badge to add it to your showcase.</span>') +
      '</div></div>' +
      '<button class="btn btn-primary" data-action="gamify-save-profile">Save profile</button>' +
      '</div></details>' +
      '<details class="gamify-details"><summary>Recovery code</summary><div class="row" style="margin-top:.5rem">' + recovery + '</div>' +
      '<p class="hint">Anyone with this code can take over the profile. Do not post it publicly.</p></details>' +
      '<details class="gamify-details"><summary>Leave or delete profile</summary>' +
      '<p class="hint" style="margin-top:.5rem">Hiding keeps your XP but removes you from the board. Deleting removes the leaderboard profile and server XP; local study progress stays.</p>' +
      '<div class="row"><button class="btn btn-sm" data-action="gamify-hide">' + (s.hidden ? 'Show me' : 'Hide me') + '</button><button class="btn btn-sm btn-danger" data-action="gamify-delete-profile">Delete leaderboard profile</button></div>' +
      '</details>';
  }

  function boardPanelHtml() {
    const data = leaderboardData();
    const cached = cache[lbKey()];
    const stale = cached && now() - cached.ts > 60000;
    const rows = data ? data.rows : [];
    const meta = data ? data.meta : null;
    const you = data ? data.you : null;

    let h = '<div class="panel-head"><div><h2>Leaderboard</h2><div class="panel-sub">All-time, weekly and per-lecture XP. Accuracy uses your last ' + S.ACCURACY_WINDOW + ' quiz answers (at least ' + S.MIN_QUIZ_ANSWERS + ' needed).</div></div>' +
      '<button class="btn btn-sm" data-action="gamify-refresh">Refresh</button></div>' +
      '<div class="lb-toolbar"><span class="tiny muted">Window</span>' +
      '<button class="chip ' + (currentLb.win === 'all' ? 'active' : '') + '" data-action="gamify-lb" data-window="all">All-time</button>' +
      '<button class="chip ' + (currentLb.win === 'week' ? 'active' : '') + '" data-action="gamify-lb" data-window="week">This week</button>' +
      '<span class="spacer"></span><span class="tiny muted">Board</span>' +
      ['xp', 'accuracy', 'streak'].map(b => '<button class="chip ' + (currentLb.board === b ? 'active' : '') + '" data-action="gamify-lb" data-board="' + b + '">' + (b === 'xp' ? 'XP' : b === 'accuracy' ? 'Accuracy' : 'Streak') + '</button>').join('') +
      '</div>' +
      '<div class="lb-toolbar" style="margin-top:.5rem"><span class="tiny muted">Lecture</span>' +
      '<button class="chip ' + (!currentLb.lecture ? 'active' : '') + '" data-action="gamify-lb-lecture" data-lecture="">All</button>' +
      api.DB.lectures.map(l => '<button class="chip ' + (currentLb.lecture === l.id ? 'active' : '') + '" data-action="gamify-lb-lecture" data-lecture="' + esc(l.id) + '">' + esc(l.id) + '</button>').join('') +
      '</div>';

    if (!apiBase()) {
      return h + '<div class="empty" style="padding:1.4rem"><div class="e-ico">🌐</div><p>Set the server URL in Settings to load the leaderboard.</p><button class="btn btn-primary" data-action="nav" data-route="settings">Open Settings</button></div>';
    }
    if (!data) {
      return h + '<div class="empty" style="padding:1.4rem"><div class="e-ico">' + (lbError ? '⚠️' : '⏳') + '</div><p>' + esc(lbError || 'Loading leaderboard…') + '</p>' + (lbError ? '<button class="btn btn-sm" data-action="gamify-refresh">Try again</button>' : '') + '</div>';
    }

    h += '<div class="row" style="margin:.7rem 0 .4rem"><span class="badge">' + (meta ? meta.totalPlayers : 0) + ' players</span><span class="badge">' + (currentLb.win === 'week' ? 'This week' : 'All-time') + '</span>' + (currentLb.lecture ? '<span class="badge accent">' + esc(currentLb.lecture) + '</span>' : '') + (stale ? '<span class="badge warn">Cached · ' + timeAgo(cached.ts) + '</span>' : '') + '</div>';

    if (!rows.length) {
      h += '<div class="empty" style="padding:1.4rem"><div class="e-ico">🏟️</div><p>' + (currentLb.board === 'accuracy' ? 'No one has enough quiz answers to qualify yet.' : 'No players yet. Be the first on the board.') + '</p></div>';
    } else {
      h += podiumHtml(rows);
      h += tableHtml(rows);
    }

    if (you && !rows.some(r => r.id === you.id)) {
      if (currentLb.board === 'accuracy' && you.accuracy && !you.accuracy.qualified) {
        const need = Math.max(0, S.MIN_QUIZ_ANSWERS - (you.accuracy.total || 0));
        h += '<div class="you-note">You need ' + need + ' more quiz answer' + (need === 1 ? '' : 's') + ' to qualify for the accuracy board.</div>';
      } else {
        h += '<div class="you-note">You are outside the visible part of this board.</div>';
      }
    }

    h += '<p class="hint">Scores are trusted by the server; this is an honor-system board. Snapshots are cached for offline viewing.</p>';
    return h;
  }

  function podiumHtml(rows) {
    const first = rows[0] || null;
    const second = rows[1] || null;
    const third = rows[2] || null;
    const card = (r, cls) => {
      if (!r) return '<div class="podium-card ' + cls + ' empty"></div>';
      return '<div class="podium-card ' + cls + '">' +
        bannerStrip(r.banner) +
        '<div class="podium-rank">#' + r.rank + '</div>' +
        avatarHtml(r, 'avatar-podium') +
        '<div class="podium-name">' + esc(r.name) + '</div>' +
        '<div class="podium-title">' + esc(r.title) + '</div>' +
        showcaseIconsHtml(r.showcase, 'podium-showcase') +
        '<div class="podium-value">' + valueHtml(r) + '</div>' +
        '</div>';
    };
    return '<div class="podium">' + card(second, 'second') + card(first, 'first') + card(third, 'third') + '</div>';
  }

  function valueHtml(r) {
    if (currentLb.board === 'accuracy') return r.accuracy.pct == null ? '—' : r.accuracy.pct + '%';
    if (currentLb.board === 'streak') return (r.streak.current || 0) + 'd';
    return fmtXp(r.xp) + ' XP';
  }

  function detailHtml(r) {
    const acc = r.accuracy && r.accuracy.pct != null ? r.accuracy.pct + '%' : '—';
    if (currentLb.board === 'accuracy') return fmtXp(r.xp) + ' XP · ' + (r.streak.current || 0) + 'd';
    if (currentLb.board === 'streak') return fmtXp(r.xp) + ' XP · ' + acc;
    return (r.streak.current || 0) + 'd · ' + acc;
  }

  function tableHtml(rows) {
    const label = currentLb.board === 'accuracy' ? 'Accuracy' : currentLb.board === 'streak' ? 'Streak' : 'XP';
    const youId = state.player ? state.player.id : null;
    return '<div class="lb-scroll"><table class="lb-table"><thead><tr><th>Rank</th><th>Player</th><th>Lv</th><th>' + label + '</th><th>Details</th><th>Badges</th></tr></thead><tbody>' +
      rows.map(r => {
        const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '#' + r.rank;
        return '<tr class="' + (youId && r.id === youId ? 'you' : '') + '">' +
          '<td class="lb-rank">' + medal + '</td>' +
          '<td><div class="lb-name">' + avatarHtml(r, 'avatar-sm') + '<span>' + esc(r.name) + '<small>' + esc(r.title) + '</small></span></div></td>' +
          '<td>' + r.level + '</td>' +
          '<td class="lb-value">' + valueHtml(r) + '</td>' +
          '<td class="muted tiny">' + detailHtml(r) + '</td>' +
          '<td><div class="lb-badge-cell"><span class="badge">' + (r.badgeCount || 0) + '</span>' + showcaseIconsHtml(r.showcase, 'lb-showcase') + '</div></td>' +
          '</tr>';
      }).join('') +
      '</tbody></table></div>';
  }

  function questsHtml() {
    ensureToday();
    const counts = state.today.counts;
    const claimed = state.quests.claimed.length;
    return '<div class="panel-head"><div><h2>Daily quests</h2><div class="panel-sub">' + esc(state.today.date) + ' · resets at local midnight</div></div><span class="badge gold">' + claimed + '/' + state.quests.items.length + '</span></div>' +
      state.quests.items.map(q => {
        const done = state.quests.claimed.includes(q.id);
        const cur = Math.min(Number(counts[q.metric]) || 0, q.target);
        const pct = Math.round(100 * cur / q.target);
        return '<div class="quest ' + (done ? 'done' : '') + '">' +
          '<div class="quest-head"><span>' + esc(q.label) + '</span><span class="badge ' + (done ? 'good' : '') + '">' + (done ? '✓ +' + q.reward + ' XP' : cur + '/' + q.target) + '</span></div>' +
          '<div class="progress"><span style="width:' + pct + '%"></span></div>' +
          '<div class="quest-foot">' + esc(q.tier) + ' quest · +' + q.reward + ' XP</div>' +
          '</div>';
      }).join('') +
      '<p class="hint">Quests count activity from this device today. They still count while offline.</p>';
  }

  function badgesHtml() {
    const earned = Object.keys(state.badges).filter(id => !!S.BADGE_BY_ID[id]).length;
    return '<div class="panel-head"><div><h2>Badges</h2><div class="panel-sub">Milestones from study, quizzes, orals and streaks.</div></div><span class="badge">' + earned + '/' + S.BADGES.length + '</span></div>' +
      '<div class="badge-grid">' +
      S.BADGES.map(b => {
        const got = state.badges[b.id];
        return '<div class="badge-tile ' + (got ? '' : 'locked') + '" title="' + esc(b.desc) + '">' +
          '<div class="badge-ico">' + b.icon + '</div>' +
          '<div><div class="badge-name">' + esc(b.name) + '</div><div class="badge-desc">' + esc(b.desc) + '</div>' +
          (got && got.imported ? '<div class="tiny muted">Imported</div>' : '') +
          '</div></div>';
      }).join('') +
      '</div>';
  }

  function howXpHtml() {
    return '<details class="gamify-details" open><summary>How XP works</summary>' +
      '<div class="xp-table">' +
      '<div><span>Study card: Again / Hard / Good / Easy</span><strong>2 / 6 / 10 / 8</strong></div>' +
      '<div><span>First-ever review of a card</span><strong>+5</strong></div>' +
      '<div><span>Quiz question correct</span><strong>10</strong></div>' +
      '<div><span>Perfect quiz (10+ questions)</span><strong>+25</strong></div>' +
      '<div><span>Oral: Missed / Weak / Good / Excellent</span><strong>2 / 8 / 15 / 20</strong></div>' +
      '<div><span>Oral average ≥ 2.5</span><strong>+20</strong></div>' +
      '<div><span>First session of the day</span><strong>+15</strong></div>' +
      '<div><span>Daily quest</span><strong>+20–50</strong></div>' +
      '</div>' +
      '<p class="hint">The server trusts the XP your client sends. It deduplicates events and sanitizes names, but it does not verify scores. Keep it friendly.</p></details>';
  }

  function dashboardPanel() {
    ensureToday();
    const p = S.levelProgress(xp());
    const s = state.server;
    const nextQuest = state.quests.items.find(q => !state.quests.claimed.includes(q.id));
    const status = statusInfo();
    return '<section class="panel arena-mini" id="dashArena">' +
      '<div class="panel-head"><div><h2>Arena</h2><div class="panel-sub">Level up, keep the streak, climb the board.</div></div><span class="badge ' + (status.kind === 'online' ? 'good' : status.kind === 'offline' || status.kind === 'bad' ? 'warn' : '') + '">' + (state.player ? (s.rank ? '#' + s.rank + ' all-time' : 'Joined') : 'Not joined') + '</span></div>' +
      '<div class="arena-mini-top">' +
      avatarHtml(state.player || { name: '?', avatar: state.avatar }, 'avatar-lg') +
      '<div class="arena-mini-main">' +
      '<div class="row-between"><strong>' + (state.player ? esc(state.player.name) : 'Your Arena profile') + '</strong><span class="badge accent">Lv ' + p.level + ' · ' + esc(p.title) + '</span></div>' +
      '<div class="xp-bar" style="margin:.45rem 0"><span style="width:' + p.pct + '%"></span></div>' +
      '<div class="row" style="gap:.5rem"><span class="badge">' + fmtXp(p.xp) + ' XP</span><span class="badge">🔥 ' + (state.streaks.current || 0) + 'd</span><span class="badge">🏅 ' + Object.keys(state.badges).length + '</span>' + (state.queue.length ? '<span class="badge warn">' + state.queue.length + ' queued</span>' : '') + '</div>' +
      '</div></div>' +
      (nextQuest
        ? '<div class="quest" style="margin-top:.7rem"><div class="quest-head"><span>Today: ' + esc(nextQuest.label) + '</span><span class="badge">' + Math.min(Number(state.today.counts[nextQuest.metric]) || 0, nextQuest.target) + '/' + nextQuest.target + '</span></div><div class="progress"><span style="width:' + Math.round(100 * Math.min(Number(state.today.counts[nextQuest.metric]) || 0, nextQuest.target) / nextQuest.target) + '%"></span></div></div>'
        : '<p class="hint" style="margin-top:.6rem">All daily quests complete. Nice.</p>') +
      '<div class="row" style="margin-top:.8rem"><button class="btn btn-primary" data-action="nav" data-route="arena">' + (state.player ? 'Open Arena' : 'Join the Arena') + '</button><span class="hint">' + esc(status.text) + '</span></div>' +
      '</section>';
  }

  function adminListHtml() {
    if (adminError) return '<div class="feedback no">' + esc(adminError) + '</div>';
    if (!adminPlayers) return '<p class="hint">Enter the admin key and load players.</p>';
    if (!adminPlayers.length) return '<div class="empty" style="padding:1rem">No players yet.</div>';
    return '<div class="lb-scroll"><table class="lb-table"><thead><tr><th>Player</th><th>XP</th><th>Lv</th><th>Badges</th><th>Hidden</th><th></th></tr></thead><tbody>' +
      adminPlayers.map(p => '<tr><td>' + esc(p.name) + '</td><td>' + fmtXp(p.xp) + '</td><td>' + p.level + '</td><td>' + p.badgeCount + '</td><td>' + (p.hidden ? 'yes' : 'no') + '</td>' +
        '<td><div class="row" style="gap:.3rem"><button class="btn btn-sm" data-action="gamify-admin-rename" data-id="' + esc(p.id) + '">Rename</button><button class="btn btn-sm btn-danger" data-action="gamify-admin-delete" data-id="' + esc(p.id) + '">Delete</button></div></td></tr>').join('') +
      '</tbody></table></div>';
  }

  function settingsPanel() {
    const base = state.settings.apiBase || '';
    const resolved = apiBase();
    return '<section class="panel">' +
      '<h2>Arena &amp; leaderboard</h2>' +
      '<div id="arenaSettingsStatus">' + statusHtml() + '</div>' +
      '<div class="field" style="margin-top:.8rem"><label for="apiBase">Server URL</label><input id="apiBase" type="url" placeholder="https://cyberneticsleaderboard.oysteinmb.no" value="' + esc(base) + '"><span class="hint">Leave blank to use the page origin automatically. If you open Cybernetics_Exam_Trainer.html as a local file, enter <code>https://cyberneticsleaderboard.oysteinmb.no</code>.</span></div>' +
      '<div class="row"><button class="btn btn-primary" data-action="gamify-save-api">Save URL</button><button class="btn" data-action="gamify-test-api">Test connection</button><button class="btn" data-action="gamify-sync">Sync now</button></div>' +
      '<p class="hint">Resolved API: <code>' + esc(resolved || 'not set') + '</code></p>' +
      (state.player
        ? '<div class="divider"></div><div class="row-between"><strong>' + esc(state.player.name) + '</strong><span class="badge">' + esc(state.titles.selected) + '</span></div>' +
          (state.recovery && state.recovery.code
            ? '<div class="row" style="margin-top:.4rem"><span class="recovery-code">' + esc(state.recovery.code) + '</span><button class="btn btn-sm" data-action="gamify-copy-recovery" data-code="' + esc(state.recovery.code) + '">Copy</button></div>'
            : '<p class="hint">Recovery code is not stored on this device.</p>') +
          '<div class="row" style="margin-top:.6rem"><button class="btn btn-sm" data-action="gamify-hide">' + (state.server.hidden ? 'Show me' : 'Hide me') + '</button><button class="btn btn-sm btn-danger" data-action="gamify-delete-profile">Delete leaderboard profile</button></div>'
        : '<p class="hint">You are not on the leaderboard yet. Open the Arena tab to join.</p>') +
      '<details class="gamify-details"><summary>Admin tools</summary>' +
      '<div class="field" style="margin-top:.5rem"><label for="adminKey">Admin key</label><input id="adminKey" type="password" autocomplete="off" placeholder="Set by ADMIN_KEY on the server" value="' + esc(adminKey) + '"></div>' +
      '<button class="btn btn-sm" data-action="gamify-admin-load">Load players</button>' +
      '<div id="adminList" style="margin-top:.7rem">' + adminListHtml() + '</div>' +
      '</details>' +
      '</section>';
  }

  function arenaView() {
    ensureToday();
    const p = S.levelProgress(xp());
    return '<div class="stack" style="gap:1rem">' +
      '<section class="hero arena-hero"><div class="row-between" style="align-items:flex-start">' +
      '<div><div class="row" style="gap:.4rem;margin-bottom:.5rem"><span class="badge accent">Arena</span><span class="badge">Level ' + p.level + '</span><span class="badge gold">' + esc(p.title) + '</span></div>' +
      '<h1>Arena</h1><p class="lead">Earn XP from the work you already do, keep the daily quests moving, and see how the class is doing.</p></div>' +
      '<div class="stack" style="min-width:190px"><div class="xp-bar"><span style="width:' + p.pct + '%"></span></div><div class="hint" style="text-align:right">' + fmtXp(p.xp) + ' XP · ' + p.into + '/' + (p.next - p.base) + ' to next level</div></div>' +
      '</div></section>' +
      '<div id="arenaStatus">' + statusHtml() + '</div>' +
      '<section class="panel pad-lg" id="arenaProfile">' + profileCardHtml() + '</section>' +
      '<section class="panel" id="arenaCosmetics">' + cosmeticsPanelHtml() + '</section>' +
      '<div class="arena-grid"><div class="stack">' +
      '<section class="panel" id="arenaBoardPanel">' + boardPanelHtml() + '</section>' +
      '<section class="panel" id="arenaBadges">' + badgesHtml() + '</section>' +
      '</div><div class="stack">' +
      '<section class="panel" id="arenaQuests">' + questsHtml() + '</section>' +
      '<section class="panel">' + howXpHtml() + '</section>' +
      '</div></div></div>';
  }

  /* ---------------- rendering ---------------- */

  function setHtml(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  function setProfileHtml(html) {
    const open = Array.from(document.querySelectorAll('#arenaProfile details[open]')).map(d => {
      const s = d.querySelector('summary');
      return s ? s.textContent.trim() : '';
    });
    setHtml('arenaProfile', html);
    if (open.length) {
      document.querySelectorAll('#arenaProfile details').forEach(d => {
        const s = d.querySelector('summary');
        if (s && open.includes(s.textContent.trim())) d.open = true;
      });
    }
  }

  function refreshTopbar() {
    if (!state) return;
    const el = document.getElementById('xpPill');
    if (!el) return;
    const p = S.levelProgress(xp());
    const rank = state.player && state.server.rank ? ' · #' + state.server.rank : '';
    el.innerHTML = '<span class="xp-lv">Lv ' + p.level + '</span><span class="xp-bar-mini"><i style="width:' + p.pct + '%"></i></span><span class="xp-num">' + fmtXp(p.xp) + ' XP' + rank + '</span>';
    el.title = p.title + ' · ' + p.into + ' / ' + (p.next - p.base) + ' XP to next level';
  }

  function refreshUI(opts) {
    if (!api || !state) return;
    const options = opts || {};
    refreshTopbar();
    if (options.full && api.currentRoute() === 'arena') {
      api.render();
      return;
    }
    const route = api.currentRoute();
    if (route === 'dashboard') {
      const el = document.getElementById('dashArena');
      if (el) el.outerHTML = dashboardPanel();
    }
    if (route === 'arena') {
      setHtml('arenaStatus', statusHtml());
      setHtml('arenaQuests', questsHtml());
      setHtml('arenaBadges', badgesHtml());
      setHtml('arenaCosmetics', cosmeticsPanelHtml());
      const active = document.activeElement;
      const typingProfile = active && active.matches && active.matches('input, textarea, select') && active.closest('#arenaProfile');
      if (!typingProfile) setProfileHtml(profileCardHtml());
      setHtml('arenaBoardPanel', boardPanelHtml());
      setHtml('arenaSettingsStatus', statusHtml());
    }
    if (route === 'settings') {
      setHtml('arenaSettingsStatus', statusHtml());
    }
  }

  function onRoute(route) {
    if (arenaTimer) { clearInterval(arenaTimer); arenaTimer = null; }
    if (!state) return;
    if (route !== 'arena') return;
    ensureToday();
    refreshUI();
    if (state.player && apiBase() && !state.authError) fetchMe().catch(() => {});
    if (apiBase()) fetchLeaderboard(false).then(() => refreshUI()).catch(() => {});
    arenaTimer = setInterval(() => {
      if (api.currentRoute() !== 'arena' || document.visibilityState === 'hidden' || !apiBase()) return;
      fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
    }, 30000);
  }

  /* ---------------- actions ---------------- */

  async function copyText(text) {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast('Recovery code copied.');
    } catch (e) {
      toast('Could not copy. Select the code manually.');
    }
  }

  async function loadAdmin(key) {
    adminKey = String(key || '').trim();
    adminError = '';
    adminPlayers = null;
    if (!adminKey) {
      adminError = 'Enter the admin key.';
      setHtml('adminList', adminListHtml());
      return;
    }
    try {
      const data = await apiFetch('/api/admin/players', { headers: { 'X-Admin-Key': adminKey } });
      adminPlayers = data.players || [];
    } catch (e) {
      adminError = e.message || 'Could not load players.';
    }
    setHtml('adminList', adminListHtml());
  }

  async function adminRename(id) {
    if (!adminPlayers) return;
    const current = adminPlayers.find(p => p.id === id);
    const name = prompt('New nickname', current ? current.name : '');
    if (name === null) return;
    try {
      await apiFetch('/api/admin/players/' + encodeURIComponent(id), {
        method: 'PATCH',
        headers: { 'X-Admin-Key': adminKey },
        body: { name },
      });
      toast('Player renamed.');
      await loadAdmin(adminKey);
      await fetchLeaderboard(true).catch(() => {});
      refreshUI();
    } catch (e) {
      toast(e.message || 'Could not rename the player.');
    }
  }

  async function adminDelete(id) {
    if (!adminPlayers) return;
    const current = adminPlayers.find(p => p.id === id);
    if (!confirm('Delete ' + (current ? current.name : 'this player') + ' and all of their leaderboard XP?')) return;
    try {
      await apiFetch('/api/admin/players/' + encodeURIComponent(id), {
        method: 'DELETE',
        headers: { 'X-Admin-Key': adminKey },
      });
      toast('Player deleted.');
      await loadAdmin(adminKey);
      await fetchLeaderboard(true).catch(() => {});
      refreshUI();
    } catch (e) {
      toast(e.message || 'Could not delete the player.');
    }
  }

  function handleAction(action, el) {
    switch (action) {
      case 'gamify-join':
        joinDraft = valueOf('joinName');
        register(joinDraft);
        break;
      case 'gamify-claim':
        claimDraft = { name: valueOf('claimName'), code: valueOf('claimCode') };
        claimProfile(claimDraft.name, claimDraft.code);
        break;
      case 'gamify-copy-recovery':
        copyText(el.dataset.code || '');
        break;
      case 'gamify-lb':
        if (el.dataset.window) currentLb.win = el.dataset.window;
        if (el.dataset.board) currentLb.board = el.dataset.board;
        refreshUI();
        fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
        break;
      case 'gamify-lb-lecture':
        currentLb.lecture = el.dataset.lecture || '';
        refreshUI();
        fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
        break;
      case 'gamify-refresh':
        fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
        break;
      case 'gamify-save-api':
        if (setApiBase(valueOf('apiBase'))) {
          toast('Server URL saved.');
          testConnection();
          if (api.currentRoute() === 'settings' || api.currentRoute() === 'arena') api.render();
        }
        break;
      case 'gamify-test-api':
        testConnection();
        break;
      case 'gamify-sync':
        syncNow();
        break;
      case 'gamify-save-profile':
        saveProfileFromForm();
        break;
      case 'gamify-use-cosmetic':
        useCosmetic(el.dataset.kind, el.dataset.id);
        break;
      case 'gamify-hide':
        setHidden(!state.server.hidden);
        break;
      case 'gamify-delete-profile':
        deleteProfile();
        break;
      case 'gamify-admin-load':
        loadAdmin(valueOf('adminKey'));
        break;
      case 'gamify-admin-rename':
        adminRename(el.dataset.id);
        break;
      case 'gamify-admin-delete':
        adminDelete(el.dataset.id);
        break;
      default:
        break;
    }
  }

  /* ---------------- hooks ---------------- */

  function onReview(card, grade, wasNew) {
    if (!state || !card) return;
    ensureToday();
    touchDay();
    enqueue({
      type: 'review',
      xp: S.reviewXp(grade, wasNew),
      lecture: card.lecture || null,
      grade: grade,
      meta: { cardId: card.id, wasNew: !!wasNew },
    });
    bump('reviews', 1);

    const st = getStore();
    if ((st.stats.reviews || 0) >= 1) awardBadge('first_steps');
    if ((st.stats.reviews || 0) >= 100) awardBadge('century');
    if ((st.stats.reviews || 0) >= 500) awardBadge('review_500');
    const srs = api.srsOf(card.id);
    if (srs && Number(srs.lapses) > 0 && Number(srs.reps) >= 3) awardBadge('comeback');
    if ((st.stats.reviews || 0) % 10 === 0 && matureCount() >= 100) awardBadge('deep_freeze');
    if ((st.stats.reviews || 0) % 25 === 0) checkMasteryBadges();
    save();
  }

  function onQuizAnswer(q, correct) {
    if (!state || !q) return;
    ensureToday();
    touchDay();
    enqueue({
      type: 'quiz_answer',
      xp: S.quizXp(correct),
      lecture: q.lecture || null,
      correct: correct ? 1 : 0,
      total: 1,
      meta: { questionId: q.id },
    });
    const st = getStore();
    if (!st.stats) st.stats = {};
    if (!Array.isArray(st.stats.quizRecent)) st.stats.quizRecent = [];
    st.stats.quizRecent.push(correct ? 1 : 0);
    if (st.stats.quizRecent.length > S.ACCURACY_WINDOW) {
      st.stats.quizRecent.splice(0, st.stats.quizRecent.length - S.ACCURACY_WINDOW);
    }
    bump('quizTotal', 1);
    if (correct) bump('quizCorrect', 1);
    checkAccuracyBadge();
    save();
  }

  function onQuizComplete(quiz) {
    if (!state || !quiz || quiz.gamifyRecorded) return;
    quiz.gamifyRecorded = true;
    const total = quiz.answers.length;
    const correct = quiz.answers.filter(a => a.correct).length;
    const pct = total ? Math.round(100 * correct / total) : 0;
    if (total >= 10 && pct === 100) {
      enqueue({ type: 'session_bonus', xp: S.XP.perfectQuizBonus, meta: { kind: 'perfect_quiz', correct, total } });
      awardBadge('perfect_ten');
      bump('perfectQuiz', 1);
    }
    if (total >= 10 && pct >= 80) bump('quiz80', 1);
    const st = getStore();
    if (Array.isArray(st.stats.quizzes) && st.stats.quizzes.length >= 10) awardBadge('quiz_rookie');
    checkMilestoneBadges();
    save();
  }

  function onOralAnswer(q, grade) {
    if (!state || !q) return;
    ensureToday();
    touchDay();
    enqueue({
      type: 'oral_answer',
      xp: S.oralXp(grade),
      lecture: q.lecture || null,
      grade: grade,
      meta: { questionId: q.id },
    });
    save();
  }

  function onOralComplete(oral) {
    if (!state || !oral || oral.gamifyRecorded) return;
    oral.gamifyRecorded = true;
    const total = oral.results.length;
    const avg = total ? oral.results.reduce((a, r) => a + r.grade, 0) / total : 0;
    if (total >= 1) bump('orals', 1);
    if (total >= 4 && avg >= 2.5) {
      enqueue({ type: 'session_bonus', xp: S.XP.oralStrongBonus, meta: { kind: 'oral_strong', avg } });
      awardBadge('oral_ace');
    }
    checkMilestoneBadges();
    save();
  }

  function onStudySession(session) {
    if (!state || !session || session.gamifyRecorded) return;
    session.gamifyRecorded = true;
    const total = session.results.length;
    if (total >= 30) awardBadge('marathon');
    if (total >= 15) bump('session15', 1);
    checkMasteryBadges();
    save();
  }

  function onStreak(streak) {
    if (!state || !streak) return;
    const current = Math.max(0, Number(streak.current) || 0);
    const best = Math.max(0, Number(streak.best) || 0, current);
    if (state.streaks.current === current && state.streaks.best === best) return;
    state.streaks = { current, best };
    checkStreakBadges();
    state.profileDirty = true;
    scheduleProfile();
    save();
    refreshUI();
  }

  /* ---------------- init ---------------- */

  function reinit(opts) {
    const options = opts || {};
    const st = getStore();
    st.gamify = migrate(st.gamify || defaultState());
    state = st.gamify;
    if (!state.meta.created) state.meta.created = now();
    if (!state.meta.migratedLegacy && options.importLegacy !== false) importLegacy();
    const streakStats = (getStore().stats || {}).streak || {};
    state.streaks = {
      current: Math.max(Number(state.streaks.current) || 0, Number(streakStats.current) || 0),
      best: Math.max(Number(state.streaks.best) || 0, Number(streakStats.best) || 0),
    };
    ensureToday();
    normalizeCosmetics();
    const backfillOpts = { silent: true, noRefresh: true };
    checkStreakBadges(backfillOpts);
    checkMasteryBadges(backfillOpts);
    checkMilestoneBadges(backfillOpts);
    save();
    lastKnownLevel = level();
    refreshTopbar();
    refreshUI();
  }

  function resetLocal() {
    const st = getStore();
    st.gamify = defaultState();
    st.gamify.meta.migratedLegacy = true;
    st.gamify.meta.created = now();
    state = st.gamify;
    cache = {};
    saveCache();
    joinError = '';
    claimError = '';
    joinDraft = '';
    claimDraft = { name: '', code: '' };
    adminPlayers = null;
    adminError = '';
    save();
    lastKnownLevel = 1;
    refreshTopbar();
    refreshUI({ full: true });
  }

  function init(injected) {
    api = injected;
    reloadCache();
    reinit({ importLegacy: true });
    lastKnownLevel = level();

    window.addEventListener('online', () => {
      retryMs = 5000;
      scheduleFlush(300);
      refreshUI();
    });
    window.addEventListener('offline', () => refreshUI());
    document.addEventListener('change', (e) => {
      const box = e.target && e.target.closest ? e.target.closest('[data-showcase]') : null;
      if (!box) return;
      const boxes = Array.from(document.querySelectorAll('[data-showcase]'));
      const checked = boxes.filter(b => b.checked);
      if (checked.length > 3) {
        box.checked = false;
        toast('Only 3 badges fit in the showcase; deselect one first.');
      }
      const count = document.getElementById('showcaseCount');
      if (count) count.textContent = boxes.filter(b => b.checked).length + '/3 selected';
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        scheduleFlush(500);
        if (api.currentRoute() === 'arena') fetchLeaderboard(true).then(() => refreshUI()).catch(() => {});
      }
    });

    scheduleFlush(1200);
    if (state.player && state.player.token && apiBase() && !state.authError) {
      fetchMe().catch(() => {});
    }
  }

  window.Gamify = {
    init,
    defaultState,
    reinit,
    resetLocal,
    refreshTopbar,
    refreshUI,
    onRoute,
    handleAction,
    dashboardPanel,
    arenaView,
    settingsPanel,
    level,
    onReview,
    onQuizAnswer,
    onQuizComplete,
    onOralAnswer,
    onOralComplete,
    onStudySession,
    onStreak,
    flushNow,
    fetchMe,
    fetchLeaderboard,
    statusHtml,
  };
})();
