/* ============================================================
   Cybernetics Arena — zero-dependency Node server
   Serves the built trainer and the leaderboard API.

   Run:   node server/server.js
   Port:  8086 by default
   ============================================================ */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('../trainer/scoring.js');
const { ArenaDB } = require('./db.js');

const VERSION = '1.0.0';
const MINUTE = 60000;
const DAY = 86400000;

/* ---------------- small helpers ---------------- */

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function randomToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function randomRecoveryCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let out = '';
  for (let i = 0; i < 16; i++) out += alphabet[bytes[i] % alphabet.length];
  return 'CYBE-' + out.match(/.{4}/g).join('-');
}

function normalizeRecoveryCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizeName(name) {
  const raw = String(name || '').normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (raw.length < 2) return { error: 'Nickname must be at least 2 characters.' };
  if (raw.length > 24) return { error: 'Nickname must be 24 characters or fewer.' };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'’-]*$/u.test(raw)) {
    return { error: 'Nickname can use letters, numbers, spaces, . _ - and apostrophes.' };
  }
  return { name: raw, key: raw.toLowerCase() };
}

function weekStart(ts) {
  const d = new Date(ts || Date.now());
  d.setHours(0, 0, 0, 0);
  const day = (d.getDay() + 6) % 7; /* Monday = 0 */
  d.setDate(d.getDate() - day);
  return d.getTime();
}

function parseBadges(row) {
  try {
    const list = JSON.parse(row.badges_json || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(id => !!S.BADGE_BY_ID[id]);
  } catch (e) {
    return [];
  }
}

function parseShowcase(row) {
  try {
    const list = JSON.parse(row.showcase_json || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(id => !!S.BADGE_BY_ID[id]).slice(0, 3);
  } catch (e) {
    return [];
  }
}

function sortBadges(ids) {
  const order = Object.fromEntries(S.BADGES.map((b, i) => [b.id, i]));
  return Array.from(new Set(ids)).filter(id => !!S.BADGE_BY_ID[id]).sort((a, b) => order[a] - order[b]);
}

/* ---------------- HTTP helpers ---------------- */

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Key');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(res, status, data) {
  if (res.headersSent) return;
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, text, type) {
  if (res.headersSent) return;
  const body = String(text);
  res.writeHead(status, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request body is too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (e) {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function bearerToken(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

function clientIp(req) {
  return req.socket.remoteAddress || 'unknown';
}

/* ---------------- app ---------------- */

function createApp(options = {}) {
  const opts = {
    port: Number(process.env.PORT) || 8086,
    host: process.env.HOST || '0.0.0.0',
    dbPath: process.env.DB_PATH || path.join(__dirname, 'data', 'trainer.db'),
    appPath: path.join(__dirname, '..', 'Cybernetics_Exam_Trainer.html'),
    adminKey: process.env.ADMIN_KEY || '',
    log: console.log,
    rateLimit: true,
    bodyLimit: 512 * 1024,
    ...options,
  };

  const db = new ArenaDB(opts.dbPath);
  const buckets = new Map();

  function rateAllowed(key, max, windowMs) {
    if (!opts.rateLimit) return true;
    const t = Date.now();
    const b = buckets.get(key);
    if (!b || t - b.start > windowMs) {
      buckets.set(key, { start: t, count: 1 });
      return true;
    }
    b.count++;
    return b.count <= max;
  }

  function playerFrom(req) {
    const token = bearerToken(req);
    if (!token) return null;
    return db.getPlayerByTokenHash(sha256(token));
  }

  function isAdmin(req) {
    if (!opts.adminKey) return false;
    return safeEqual(String(req.headers['x-admin-key'] || ''), opts.adminKey);
  }

  function requirePlayer(req, res) {
    const player = playerFrom(req);
    if (!player) {
      sendJson(res, 401, { error: 'Sign in with your player token first.' });
      return null;
    }
    db.touchPlayer(player.id, Date.now());
    return player;
  }

  function requireAdmin(req, res) {
    if (!opts.adminKey) {
      sendJson(res, 403, { error: 'Admin access is disabled. Set ADMIN_KEY on the server.' });
      return false;
    }
    if (!isAdmin(req)) {
      sendJson(res, 403, { error: 'Invalid admin key.' });
      return false;
    }
    return true;
  }

  /* ---------------- serialization ---------------- */

  function rowToPublic(r, rank) {
    const xp = Number(r.xp) || 0;
    const quizCorrect = Number(r.quiz_correct) || 0;
    const quizTotal = Number(r.quiz_total) || 0;
    const level = S.levelFromXp(xp);
    const accuracy = S.accuracyPct(quizCorrect, quizTotal, S.MIN_QUIZ_ANSWERS);
    const badges = parseBadges(r);
    return {
      id: r.id,
      name: r.name,
      title: r.title || S.titleForLevel(level).name,
      avatar: r.avatar || S.AVATARS[0].id,
      banner: r.banner || S.BANNERS[0].id,
      frame: r.frame || S.FRAMES[0].id,
      showcase: parseShowcase(r),
      level,
      xp,
      rank: rank == null ? null : rank,
      streak: {
        current: Number(r.streak_current) || 0,
        best: Number(r.streak_best) || 0,
      },
      accuracy: {
        pct: accuracy,
        correct: quizCorrect,
        total: quizTotal,
        qualified: accuracy !== null,
      },
      badges,
      badgeCount: badges.length,
      hidden: !!r.hidden,
      createdAt: r.created_at,
      lastSeen: r.last_seen,
    };
  }

  function rowFromPlayer(player, totals) {
    return {
      id: player.id,
      name: player.name,
      title: player.title,
      avatar: player.avatar,
      banner: player.banner,
      frame: player.frame,
      showcase_json: player.showcase_json,
      hidden: player.hidden,
      streak_current: player.streak_current,
      streak_best: player.streak_best,
      badges_json: player.badges_json,
      created_at: player.created_at,
      last_seen: player.last_seen,
      xp: Number(totals.xp) || 0,
      quiz_correct: Number(totals.quiz_correct) || 0,
      quiz_total: Number(totals.quiz_total) || 0,
      event_count: Number(totals.event_count) || 0,
    };
  }

  function xpRank(playerId) {
    const rows = db.leaderboardRows({});
    rows.sort((a, b) => (Number(b.xp) || 0) - (Number(a.xp) || 0) || String(a.name).localeCompare(String(b.name)));
    const i = rows.findIndex(r => r.id === playerId);
    return i >= 0 ? i + 1 : null;
  }

  function mePayload(player) {
    const all = db.totals(player.id);
    const week = db.totals(player.id, { since: weekStart() });
    const row = rowFromPlayer(player, all);
    const out = rowToPublic(row, xpRank(player.id));
    out.xpWeek = Number(week.xp) || 0;
    out.accuracyWeek = S.accuracyPct(week.quiz_correct, week.quiz_total, S.MIN_QUIZ_ANSWERS);
    return {
      player: out,
      stats: {
        xpTotal: Number(all.xp) || 0,
        xpWeek: Number(week.xp) || 0,
        quizCorrect: Number(all.quiz_correct) || 0,
        quizTotal: Number(all.quiz_total) || 0,
        events: Number(all.event_count) || 0,
      },
      serverTime: Date.now(),
      weekStart: weekStart(),
      version: VERSION,
    };
  }

  function sortLeaderboard(rows, board) {
    const list = rows.slice();
    if (board === 'accuracy') {
      return list
        .filter(r => r.accuracyPct !== null)
        .sort((a, b) => b.accuracyPct - a.accuracyPct || b.xp - a.xp || a.name.localeCompare(b.name));
    }
    if (board === 'streak') {
      return list.sort((a, b) => b.streakCurrent - a.streakCurrent || b.streakBest - a.streakBest || b.xp - a.xp);
    }
    return list.sort((a, b) => b.xp - a.xp || b.quizCorrect - a.quizCorrect || a.name.localeCompare(b.name));
  }

  function leaderboardPayload({ since, lecture, board, authPlayer, limit }) {
    const raw = db.leaderboardRows({ since, lecture });
    const decorated = raw.map(r => ({
      ...r,
      xp: Number(r.xp) || 0,
      quizCorrect: Number(r.quiz_correct) || 0,
      quizTotal: Number(r.quiz_total) || 0,
      accuracyPct: S.accuracyPct(Number(r.quiz_correct) || 0, Number(r.quiz_total) || 0, S.MIN_QUIZ_ANSWERS),
      streakCurrent: Number(r.streak_current) || 0,
      streakBest: Number(r.streak_best) || 0,
    }));
    const sorted = sortLeaderboard(decorated, board);
    const max = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const rows = sorted.slice(0, max).map((r, i) => rowToPublic(r, i + 1));

    let you = null;
    if (authPlayer) {
      const own = decorated.find(r => r.id === authPlayer.id);
      if (own) {
        const placed = sorted.findIndex(r => r.id === authPlayer.id);
        you = rowToPublic(own, placed >= 0 ? placed + 1 : null);
        if (board === 'accuracy' && own.accuracyPct === null) you.accuracy.qualified = false;
      }
    }

    return {
      rows,
      you,
      meta: {
        window: since ? 'week' : 'all',
        board,
        lecture: lecture || null,
        since: since || null,
        generatedAt: Date.now(),
        minQuizAnswers: S.MIN_QUIZ_ANSWERS,
        totalPlayers: decorated.length,
        shown: rows.length,
      },
    };
  }

  function applyProfile(player, profile, now) {
    if (!profile || typeof profile !== 'object') {
      db.touchPlayer(player.id, now);
      return player;
    }
    const level = S.levelFromXp(db.totalXp(player.id));
    const totals = db.totals(player.id);
    const accuracy = S.accuracyPct(totals.quiz_correct, totals.quiz_total, S.MIN_QUIZ_ANSWERS);
    const fields = { lastSeen: now };

    const badges = new Set(parseBadges(player));
    if (Array.isArray(profile.badges)) {
      for (const id of profile.badges.slice(0, 64)) {
        if (typeof id === 'string' && S.BADGE_BY_ID[id]) badges.add(id);
      }
    }
    fields.badgesJson = JSON.stringify(sortBadges(Array.from(badges)));

    if (typeof profile.title === 'string' || profile.title === null) {
      if (!profile.title) fields.title = null;
      else {
        const t = S.TITLES.find(x => x.name === profile.title);
        if (t && level >= t.level) fields.title = t.name;
      }
    }

    if (typeof profile.avatar === 'string' && S.avatarUnlocked(level, profile.avatar, accuracy)) {
      fields.avatar = profile.avatar;
    }

    if (typeof profile.banner === 'string' && S.bannerUnlocked(level, profile.banner, accuracy)) {
      fields.banner = profile.banner;
    }
    if (typeof profile.frame === 'string' && S.frameUnlocked(level, profile.frame, accuracy)) {
      fields.frame = profile.frame;
    }
    if (Array.isArray(profile.showcase)) {
      fields.showcaseJson = JSON.stringify(profile.showcase.filter(id => typeof id === 'string' && badges.has(id)).slice(0, 3));
    }

    if (Number.isFinite(Number(profile.streakCurrent))) {
      fields.streakCurrent = Math.max(0, Math.round(Number(profile.streakCurrent)));
    }
    if (Number.isFinite(Number(profile.streakBest))) {
      fields.streakBest = Math.max(0, Math.round(Number(profile.streakBest)));
    }
    if (fields.streakCurrent !== undefined || fields.streakBest !== undefined) {
      const current = fields.streakCurrent !== undefined ? fields.streakCurrent : player.streak_current;
      const best = fields.streakBest !== undefined ? fields.streakBest : player.streak_best;
      fields.streakCurrent = current;
      fields.streakBest = Math.max(best, current);
    }

    return db.updateProfile(player.id, fields);
  }

  function normalizeEvent(raw, now) {
    if (!raw || typeof raw !== 'object') return { error: 'Invalid event.' };
    const id = String(raw.id || '').trim();
    if (!/^[A-Za-z0-9_.:-]{6,120}$/.test(id)) return { error: 'Invalid event id.' };
    const type = String(raw.type || '');
    if (!S.EVENT_TYPES.includes(type)) return { error: 'Unknown event type.' };

    let xp = Number(raw.xp);
    if (!Number.isFinite(xp) || xp < 0 || xp > S.SANITY_MAX_EVENT_XP) return { error: 'Invalid XP value.' };
    xp = Math.round(xp);

    let ts = Number(raw.ts);
    if (!Number.isFinite(ts) || ts <= 0) ts = now;
    ts = Math.min(now + 5 * MINUTE, Math.max(now - 90 * DAY, Math.round(ts)));

    let lecture = null;
    if (raw.lecture !== undefined && raw.lecture !== null && raw.lecture !== '') {
      lecture = String(raw.lecture);
      if (!/^L[1-8]$/.test(lecture)) return { error: 'Invalid lecture.' };
    }

    let correct;
    if (raw.correct !== undefined && raw.correct !== null) correct = raw.correct ? 1 : 0;
    let total;
    if (raw.total !== undefined && raw.total !== null) {
      total = Number(raw.total);
      if (!Number.isFinite(total) || total < 0) return { error: 'Invalid total.' };
      total = Math.round(total);
    }
    let grade;
    if (raw.grade !== undefined && raw.grade !== null) {
      grade = Number(raw.grade);
      if (!Number.isFinite(grade)) return { error: 'Invalid grade.' };
      grade = Math.max(0, Math.min(3, Math.round(grade)));
    }

    let meta = null;
    if (raw.meta && typeof raw.meta === 'object') {
      const json = JSON.stringify(raw.meta);
      if (json.length <= 4000) meta = raw.meta;
    }

    return { event: { id, type, xp, ts, lecture, correct, total, grade, meta } };
  }

  /* ---------------- API routes ---------------- */

  async function handleApi(req, res, url) {
    const { pathname, searchParams } = url;

    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        version: VERSION,
        players: db.countPlayers(),
        appBuilt: fs.existsSync(opts.appPath),
        serverTime: Date.now(),
        weekStart: weekStart(),
      });
    }

    if (pathname === '/api/players' && req.method === 'POST') {
      if (!rateAllowed('register:' + clientIp(req), 100, 60 * MINUTE)) {
        return sendJson(res, 429, { error: 'Too many registrations. Try again later.' });
      }
      const body = await readJson(req, 16 * 1024);
      const normalized = normalizeName(body.name);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });
      if (db.getPlayerByNameKey(normalized.key)) {
        return sendJson(res, 409, { error: 'That nickname is already taken.' });
      }

      const now = Date.now();
      const token = randomToken();
      const recoveryCode = randomRecoveryCode();
      let player;
      try {
        player = db.createPlayer({
          id: crypto.randomUUID(),
          name: normalized.name,
          nameKey: normalized.key,
          tokenHash: sha256(token),
          recoveryHash: sha256(normalizeRecoveryCode(recoveryCode)),
          now,
        });
      } catch (err) {
        if (String(err.message || '').includes('UNIQUE')) {
          return sendJson(res, 409, { error: 'That nickname is already taken.' });
        }
        throw err;
      }

      const totals = db.totals(player.id);
      const pub = rowToPublic(rowFromPlayer(player, totals), xpRank(player.id));
      return sendJson(res, 201, { player: pub, token, recoveryCode });
    }

    if (pathname === '/api/claim' && req.method === 'POST') {
      if (!rateAllowed('claim:' + clientIp(req), 100, 60 * MINUTE)) {
        return sendJson(res, 429, { error: 'Too many attempts. Try again later.' });
      }
      const body = await readJson(req, 16 * 1024);
      const normalized = normalizeName(body.name);
      if (normalized.error) return sendJson(res, 400, { error: normalized.error });
      const player = db.getPlayerByNameKey(normalized.key);
      const code = normalizeRecoveryCode(body.recoveryCode);
      if (!player || !code || !safeEqual(sha256(code), player.recovery_hash)) {
        return sendJson(res, 401, { error: 'That nickname and recovery code do not match.' });
      }

      const token = randomToken();
      const recoveryCode = randomRecoveryCode();
      const updated = db.updateTokens(player.id, sha256(token), sha256(normalizeRecoveryCode(recoveryCode)));
      const totals = db.totals(updated.id);
      const pub = rowToPublic(rowFromPlayer(updated, totals), xpRank(updated.id));
      return sendJson(res, 200, { player: pub, token, recoveryCode });
    }

    if (pathname === '/api/me' && req.method === 'GET') {
      const player = requirePlayer(req, res);
      if (!player) return;
      return sendJson(res, 200, mePayload(player));
    }

    if (pathname === '/api/me' && req.method === 'PATCH') {
      const player = requirePlayer(req, res);
      if (!player) return;
      const body = await readJson(req, 32 * 1024);
      const now = Date.now();
      const level = S.levelFromXp(db.totalXp(player.id));
      const totals = db.totals(player.id);
      const accuracy = S.accuracyPct(totals.quiz_correct, totals.quiz_total, S.MIN_QUIZ_ANSWERS);
      const fields = { lastSeen: now };

      if (body.name !== undefined) {
        const normalized = normalizeName(body.name);
        if (normalized.error) return sendJson(res, 400, { error: normalized.error });
        const other = db.getPlayerByNameKey(normalized.key);
        if (other && other.id !== player.id) return sendJson(res, 409, { error: 'That nickname is already taken.' });
        fields.name = normalized.name;
        fields.nameKey = normalized.key;
      }

      if (body.hidden !== undefined) fields.hidden = body.hidden ? 1 : 0;

      if (body.title !== undefined) {
        if (!body.title) fields.title = null;
        else {
          const t = S.TITLES.find(x => x.name === body.title);
          if (!t) return sendJson(res, 400, { error: 'Unknown title.' });
          if (level < t.level) return sendJson(res, 400, { error: 'That title is still locked.' });
          fields.title = t.name;
        }
      }

      if (body.avatar !== undefined) {
        if (!S.AVATARS.some(a => a.id === body.avatar)) return sendJson(res, 400, { error: 'Unknown avatar.' });
        if (!S.avatarUnlocked(level, body.avatar, accuracy)) return sendJson(res, 400, { error: 'That avatar is still locked.' });
        fields.avatar = body.avatar;
      }

      if (body.banner !== undefined) {
        if (!S.BANNERS.some(b => b.id === body.banner)) return sendJson(res, 400, { error: 'Unknown banner.' });
        if (!S.bannerUnlocked(level, body.banner, accuracy)) return sendJson(res, 400, { error: 'That banner is still locked.' });
        fields.banner = body.banner;
      }

      if (body.frame !== undefined) {
        if (!S.FRAMES.some(f => f.id === body.frame)) return sendJson(res, 400, { error: 'Unknown frame.' });
        if (!S.frameUnlocked(level, body.frame, accuracy)) return sendJson(res, 400, { error: 'That frame is still locked.' });
        fields.frame = body.frame;
      }

      if (body.showcase !== undefined) {
        if (!Array.isArray(body.showcase)) return sendJson(res, 400, { error: 'showcase must be an array.' });
        const earned = new Set(parseBadges(player));
        if (Array.isArray(body.badges)) {
          for (const id of body.badges.slice(0, 64)) if (typeof id === 'string' && S.BADGE_BY_ID[id]) earned.add(id);
        }
        fields.showcaseJson = JSON.stringify(body.showcase.filter(id => typeof id === 'string' && earned.has(id)).slice(0, 3));
      }

      if (body.badges !== undefined) {
        if (!Array.isArray(body.badges)) return sendJson(res, 400, { error: 'badges must be an array.' });
        const badges = new Set(parseBadges(player));
        for (const id of body.badges.slice(0, 64)) {
          if (typeof id === 'string' && S.BADGE_BY_ID[id]) badges.add(id);
        }
        fields.badgesJson = JSON.stringify(sortBadges(Array.from(badges)));
      }

      if (body.streakCurrent !== undefined) {
        const n = Number(body.streakCurrent);
        if (!Number.isFinite(n) || n < 0) return sendJson(res, 400, { error: 'Invalid streak.' });
        fields.streakCurrent = Math.round(n);
      }
      if (body.streakBest !== undefined) {
        const n = Number(body.streakBest);
        if (!Number.isFinite(n) || n < 0) return sendJson(res, 400, { error: 'Invalid streak.' });
        fields.streakBest = Math.round(n);
      }
      if (fields.streakCurrent !== undefined || fields.streakBest !== undefined) {
        const current = fields.streakCurrent !== undefined ? fields.streakCurrent : player.streak_current;
        const best = fields.streakBest !== undefined ? fields.streakBest : player.streak_best;
        fields.streakCurrent = current;
        fields.streakBest = Math.max(best, current);
      }

      const updated = db.updateProfile(player.id, fields);
      return sendJson(res, 200, mePayload(updated));
    }

    if (pathname === '/api/me' && req.method === 'DELETE') {
      const player = requirePlayer(req, res);
      if (!player) return;
      db.deletePlayer(player.id);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/events' && req.method === 'POST') {
      const player = requirePlayer(req, res);
      if (!player) return;
      if (!rateAllowed('events:' + player.id, 240, MINUTE)) {
        return sendJson(res, 429, { error: 'Too many sync requests. Slow down a little.' });
      }
      const body = await readJson(req, opts.bodyLimit);
      const rawEvents = body.events === undefined ? [] : body.events;
      if (!Array.isArray(rawEvents)) return sendJson(res, 400, { error: 'events must be an array.' });
      if (rawEvents.length > 200) return sendJson(res, 400, { error: 'Send at most 200 events per request.' });

      const now = Date.now();
      const valid = [];
      const rejected = [];
      const xpById = new Map();
      for (let i = 0; i < rawEvents.length; i++) {
        const parsed = normalizeEvent(rawEvents[i], now);
        if (parsed.error) rejected.push({ id: rawEvents[i] && rawEvents[i].id, error: parsed.error, index: i });
        else {
          valid.push(parsed.event);
          xpById.set(parsed.event.id, parsed.event.xp);
        }
      }

      const beforeXp = db.totalXp(player.id);
      const inserted = db.insertEvents(player.id, valid, now);
      let updated = applyProfile(player, body.profile, now);
      updated = db.touchPlayer(updated.id, now) || db.getPlayerById(updated.id);

      const gainedXp = inserted.accepted.reduce((sum, id) => sum + (xpById.get(id) || 0), 0);
      const afterXp = db.totalXp(player.id);
      const payload = mePayload(updated);

      return sendJson(res, 200, {
        accepted: inserted.accepted,
        duplicates: inserted.duplicates,
        rejected,
        gainedXp,
        levelUp: S.levelFromXp(afterXp) > S.levelFromXp(beforeXp),
        player: payload.player,
      });
    }

    if (pathname === '/api/leaderboard' && req.method === 'GET') {
      const authPlayer = playerFrom(req);
      const win = searchParams.get('window') === 'week' ? 'week' : 'all';
      const board = ['xp', 'accuracy', 'streak'].includes(searchParams.get('board')) ? searchParams.get('board') : 'xp';
      let lecture = searchParams.get('lecture') || null;
      if (lecture && !/^L[1-8]$/.test(lecture)) return sendJson(res, 400, { error: 'Invalid lecture.' });
      const since = win === 'week' ? weekStart() : null;
      const limit = searchParams.get('limit') || 200;
      return sendJson(res, 200, leaderboardPayload({ since, lecture, board, authPlayer, limit }));
    }

    const profileMatch = /^\/api\/players\/([A-Za-z0-9-]+)$/.exec(pathname);
    if (profileMatch && req.method === 'GET') {
      const row = db.getPlayerById(profileMatch[1]);
      if (!row) return sendJson(res, 404, { error: 'Player not found.' });
      const authPlayer = playerFrom(req);
      if (row.hidden && (!authPlayer || authPlayer.id !== row.id)) {
        return sendJson(res, 404, { error: 'Player not found.' });
      }
      const totals = db.totals(row.id);
      const pub = rowToPublic(rowFromPlayer(row, totals), xpRank(row.id));
      return sendJson(res, 200, { player: pub });
    }

    /* ---------------- admin ---------------- */

    if (pathname === '/api/admin/players' && req.method === 'GET') {
      if (!requireAdmin(req, res)) return;
      const players = db.listPlayers().map(row => {
        const totals = db.totals(row.id);
        const pub = rowToPublic(rowFromPlayer(row, totals), null);
        pub.eventCount = Number(totals.event_count) || 0;
        return pub;
      });
      return sendJson(res, 200, { players });
    }

    const adminMatch = /^\/api\/admin\/players\/([A-Za-z0-9-]+)$/.exec(pathname);
    if (adminMatch && req.method === 'PATCH') {
      if (!requireAdmin(req, res)) return;
      const row = db.getPlayerById(adminMatch[1]);
      if (!row) return sendJson(res, 404, { error: 'Player not found.' });
      const body = await readJson(req, 16 * 1024);
      const fields = { lastSeen: Date.now() };
      if (body.name !== undefined) {
        const normalized = normalizeName(body.name);
        if (normalized.error) return sendJson(res, 400, { error: normalized.error });
        const other = db.getPlayerByNameKey(normalized.key);
        if (other && other.id !== row.id) return sendJson(res, 409, { error: 'That nickname is already taken.' });
        fields.name = normalized.name;
        fields.nameKey = normalized.key;
      }
      if (body.hidden !== undefined) fields.hidden = body.hidden ? 1 : 0;
      const updated = db.updateProfile(row.id, fields);
      const totals = db.totals(updated.id);
      return sendJson(res, 200, { player: rowToPublic(rowFromPlayer(updated, totals), null) });
    }

    if (adminMatch && req.method === 'DELETE') {
      if (!requireAdmin(req, res)) return;
      const ok = db.deletePlayer(adminMatch[1]);
      if (!ok) return sendJson(res, 404, { error: 'Player not found.' });
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'Unknown API endpoint.' });
  }

  /* ---------------- static app ---------------- */

  function serveApp(req, res, pathname, isHead) {
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }
    const allowed = pathname === '/' || pathname === '/index.html' || pathname === '/Cybernetics_Exam_Trainer.html';
    if (!allowed) return sendText(res, 404, 'Not found.');
    fs.readFile(opts.appPath, 'utf8', (err, html) => {
      if (err) {
        return sendText(res, 503,
          '<!doctype html><meta charset="utf-8"><title>Cybernetics Arena</title>' +
          '<body style="font-family:system-ui;background:#0a1120;color:#e9f0fb;padding:2rem">' +
          '<h1>App not built yet</h1><p>Run <code>python trainer/build.py</code> from the project root, then reload.</p></body>',
          'text/html; charset=utf-8');
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
        'Cache-Control': 'no-store',
      });
      res.end(isHead ? undefined : html);
    });
  }

  /* ---------------- request router ---------------- */

  async function handle(req, res) {
    cors(res);
    const started = Date.now();
    res.on('finish', () => {
      if (opts.log) opts.log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - started}ms`);
    });

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveApp(req, res, url.pathname, req.method === 'HEAD');
    }
    return sendText(res, 405, 'Method not allowed.');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(err => {
      const status = err && err.status ? err.status : 500;
      if (status >= 500 && opts.log) opts.log('ERROR', err && err.stack ? err.stack : err);
      if (!res.headersSent) sendJson(res, status, { error: status >= 500 ? 'Server error.' : err.message });
      else res.destroy();
    });
  });

  async function close() {
    if (server.listening) {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
    db.close();
  }

  return { server, db, opts, close };
}

/* ---------------- start ---------------- */

if (require.main === module) {
  const app = createApp();
  app.server.listen(app.opts.port, app.opts.host, () => {
    console.log('');
    console.log('  Cybernetics Arena server');
    console.log(`  Local:   http://localhost:${app.opts.port}`);
    console.log(`  Network: http://<this-machine-ip>:${app.opts.port}`);
    console.log(`  DB:      ${app.opts.dbPath}`);
    if (!app.opts.adminKey) {
      console.log('  Admin:   disabled (set ADMIN_KEY to enable admin tools)');
    } else {
      console.log('  Admin:   enabled');
    }
    console.log('');
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\nShutting down…');
    try { await app.close(); } catch (e) { /* ignore */ }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createApp, VERSION };
