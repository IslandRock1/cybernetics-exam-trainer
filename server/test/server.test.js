'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server.js');
const S = require('../../trainer/scoring.js');

function makeAppFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cybernetics-arena-'));
  const file = path.join(dir, 'Cybernetics_Exam_Trainer.html');
  fs.writeFileSync(file, '<!doctype html><title>test</title><h1>trainer</h1>', 'utf8');
  return { dir, file };
}

async function startServer() {
  const { dir, file } = makeAppFile();
  const app = createApp({
    dbPath: ':memory:',
    appPath: file,
    log: false,
    rateLimit: false,
    adminKey: 'test-admin',
  });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return {
    base,
    app,
    async cleanup() {
      await app.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

async function request(base, method, pathname, body, headers = {}) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function register(base, name) {
  const r = await request(base, 'POST', '/api/players', { name });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
}

function auth(token) {
  return { Authorization: 'Bearer ' + token };
}

function event(id, xp, extra = {}) {
  return { id, type: 'review', xp, ts: Date.now(), ...extra };
}

test('health, static app and CORS', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());

  let r = await request(s.base, 'GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.appBuilt, true);
  assert.equal(typeof r.data.weekStart, 'number');

  r = await request(s.base, 'GET', '/');
  assert.equal(r.status, 200);
  assert.match(String(r.data), /trainer/);

  r = await request(s.base, 'OPTIONS', '/api/events');
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.match(r.headers.get('access-control-allow-headers'), /Authorization/);

  r = await request(s.base, 'GET', '/server.js');
  assert.equal(r.status, 404);
});

test('register, duplicate nickname, claim and token rotation', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());

  const first = await register(s.base, 'Ada');
  assert.ok(first.token.length > 20);
  assert.match(first.recoveryCode, /^CYBE-/);
  assert.equal(first.player.name, 'Ada');
  assert.equal(first.player.xp, 0);

  let r = await request(s.base, 'POST', '/api/players', { name: 'ada' });
  assert.equal(r.status, 409);

  r = await request(s.base, 'GET', '/api/me', undefined, auth(first.token));
  assert.equal(r.status, 200);

  const messyCode = first.recoveryCode.replace(/-/g, '').toLowerCase();
  r = await request(s.base, 'POST', '/api/claim', { name: 'ADA', recoveryCode: messyCode });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.notEqual(r.data.token, first.token);

  const oldToken = await request(s.base, 'GET', '/api/me', undefined, auth(first.token));
  assert.equal(oldToken.status, 401);
  const newToken = await request(s.base, 'GET', '/api/me', undefined, auth(r.data.token));
  assert.equal(newToken.status, 200);
});

test('event sync is idempotent and profile fields merge', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const p = await register(s.base, 'Grace');

  const events = [
    event('review-0001', 10, { lecture: 'L1', grade: 2 }),
    event('review-0002', 6, { lecture: 'L2', grade: 1 }),
  ];
  let r = await request(s.base, 'POST', '/api/events', {
    events,
    profile: { streakCurrent: 3, streakBest: 3, badges: ['first_steps'], title: 'Initiate' },
  }, auth(p.token));
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.accepted.sort(), ['review-0001', 'review-0002']);
  assert.equal(r.data.gainedXp, 16);

  r = await request(s.base, 'POST', '/api/events', { events }, auth(p.token));
  assert.equal(r.status, 200);
  assert.equal(r.data.accepted.length, 0);
  assert.equal(r.data.duplicates.length, 2);
  assert.equal(r.data.gainedXp, 0);

  r = await request(s.base, 'GET', '/api/me', undefined, auth(p.token));
  assert.equal(r.data.player.xp, 16);
  assert.equal(r.data.player.streak.current, 3);
  assert.ok(r.data.player.badges.includes('first_steps'));

  r = await request(s.base, 'POST', '/api/events', {
    events: [{ id: 'bad-0001', type: 'not-a-type', xp: 10 }],
  }, auth(p.token));
  assert.equal(r.status, 200);
  assert.equal(r.data.accepted.length, 0);
  assert.equal(r.data.rejected.length, 1);
});

test('leaderboard supports all-time, weekly and per-lecture XP', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const a = await register(s.base, 'Alpha');
  const b = await register(s.base, 'Beta');

  const old = Date.now() - 14 * 86400000;
  await request(s.base, 'POST', '/api/events', {
    events: [
      event('alpha-0001', 10, { lecture: 'L1' }),
      event('alpha-0002', 20, { lecture: 'L2' }),
      event('alpha-0003', 100, { lecture: 'L1', ts: old }),
    ],
  }, auth(a.token));
  await request(s.base, 'POST', '/api/events', {
    events: [event('beta-0001', 15, { lecture: 'L1' })],
  }, auth(b.token));

  let r = await request(s.base, 'GET', '/api/leaderboard?window=all&board=xp');
  assert.equal(r.status, 200);
  assert.equal(r.data.rows[0].name, 'Alpha');
  assert.equal(r.data.rows[0].xp, 130);
  assert.equal(r.data.rows[1].xp, 15);

  r = await request(s.base, 'GET', '/api/leaderboard?window=week&board=xp');
  assert.equal(r.data.rows[0].xp, 30);
  assert.equal(r.data.rows[1].xp, 15);

  r = await request(s.base, 'GET', '/api/leaderboard?window=all&board=xp&lecture=L1');
  assert.equal(r.data.rows[0].name, 'Alpha');
  assert.equal(r.data.rows[0].xp, 110);
  assert.equal(r.data.rows[1].xp, 15);

  r = await request(s.base, 'GET', '/api/leaderboard?window=week&board=xp&lecture=L1');
  assert.equal(r.data.rows[0].name, 'Beta');
  assert.equal(r.data.rows[0].xp, 15);
  assert.equal(r.data.rows[1].xp, 10);
});

test('accuracy board requires the minimum number of quiz answers', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const good = await register(s.base, 'Good');
  const few = await register(s.base, 'Few');

  const goodEvents = [];
  for (let i = 0; i < 20; i++) {
    goodEvents.push({
      id: 'good-' + String(i).padStart(4, '0'),
      type: 'quiz_answer',
      xp: i < 10 ? 10 : 0,
      lecture: 'L1',
      correct: i < 10 ? 1 : 0,
      total: 1,
    });
  }
  await request(s.base, 'POST', '/api/events', { events: goodEvents }, auth(good.token));

  const fewEvents = [];
  for (let i = 0; i < 19; i++) {
    fewEvents.push({
      id: 'few-' + String(i).padStart(4, '0'),
      type: 'quiz_answer',
      xp: 10,
      lecture: 'L1',
      correct: 1,
      total: 1,
    });
  }
  await request(s.base, 'POST', '/api/events', { events: fewEvents }, auth(few.token));

  let r = await request(s.base, 'GET', '/api/leaderboard?board=accuracy');
  assert.equal(r.status, 200);
  assert.equal(r.data.meta.minQuizAnswers, 20);
  assert.equal(r.data.rows.length, 1);
  assert.equal(r.data.rows[0].name, 'Good');
  assert.equal(r.data.rows[0].accuracy.pct, 50);

  r = await request(s.base, 'GET', '/api/leaderboard?board=accuracy', undefined, auth(few.token));
  assert.equal(r.data.you.accuracy.qualified, false);
  assert.equal(r.data.you.rank, null);
});

test('accuracy uses only the last 100 quiz answers', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const p = await register(s.base, 'Rolling');

  const events = [];
  for (let i = 0; i < 120; i++) {
    events.push({
      id: 'rolling-' + String(i).padStart(4, '0'),
      type: 'quiz_answer',
      xp: 10,
      lecture: 'L1',
      correct: i < 20 ? 0 : 1,
      total: 1,
    });
  }
  let r = await request(s.base, 'POST', '/api/events', { events }, auth(p.token));
  assert.equal(r.status, 200, JSON.stringify(r.data));

  r = await request(s.base, 'GET', '/api/leaderboard?board=accuracy');
  assert.equal(r.status, 200);
  assert.equal(r.data.rows[0].name, 'Rolling');
  assert.equal(r.data.rows[0].accuracy.total, S.ACCURACY_WINDOW);
  assert.equal(r.data.rows[0].accuracy.correct, S.ACCURACY_WINDOW);
  assert.equal(r.data.rows[0].accuracy.pct, 100);
});

test('streak board, titles and locked cosmetics', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const a = await register(s.base, 'Streaky');
  const b = await register(s.base, 'Casual');

  await request(s.base, 'POST', '/api/events', {
    events: [event('streaky-0001', 800, { lecture: 'L1' })],
  }, auth(a.token));
  await request(s.base, 'PATCH', '/api/me', {
    streakCurrent: 7,
    streakBest: 9,
    title: 'Loop Closer',
    avatar: 'blue',
    badges: ['first_steps', 'streak_7'],
  }, auth(a.token));
  await request(s.base, 'PATCH', '/api/me', {
    streakCurrent: 2,
    streakBest: 2,
  }, auth(b.token));

  let r = await request(s.base, 'GET', '/api/leaderboard?board=streak');
  assert.equal(r.status, 200);
  assert.equal(r.data.rows[0].name, 'Streaky');
  assert.equal(r.data.rows[0].streak.current, 7);

  r = await request(s.base, 'GET', '/api/me', undefined, auth(a.token));
  assert.equal(r.data.player.title, 'Loop Closer');
  assert.equal(r.data.player.avatar, 'blue');
  assert.ok(r.data.player.badges.includes('streak_7'));

  r = await request(s.base, 'PATCH', '/api/me', { banner: 'grid', frame: 'none', showcase: ['first_steps', 'not_a_badge'] }, auth(a.token));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.player.banner, 'grid');
  assert.equal(r.data.player.frame, 'none');
  assert.deepEqual(r.data.player.showcase, ['first_steps']);

  r = await request(s.base, 'GET', '/api/leaderboard?board=xp');
  const meRow = r.data.rows.find(x => x.name === 'Streaky');
  assert.ok(meRow, 'player should be on the board');
  assert.equal(meRow.banner, 'grid');
  assert.equal(meRow.frame, 'none');
  assert.deepEqual(meRow.showcase, ['first_steps']);

  r = await request(s.base, 'PATCH', '/api/me', { banner: 'aurora' }, auth(a.token));
  assert.equal(r.status, 400);
  r = await request(s.base, 'PATCH', '/api/me', { frame: 'gold' }, auth(a.token));
  assert.equal(r.status, 400);

  r = await request(s.base, 'PATCH', '/api/me', { title: 'Cybernetics Oracle' }, auth(a.token));
  assert.equal(r.status, 400);
  r = await request(s.base, 'PATCH', '/api/me', { avatar: 'gold' }, auth(a.token));
  assert.equal(r.status, 400);
});

test('accuracy-gated cosmetics unlock from quiz history', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const p = await register(s.base, 'Sharpshooter');

  let r = await request(s.base, 'PATCH', '/api/me', { banner: 'bullseye' }, auth(p.token));
  assert.equal(r.status, 400);

  const events = Array.from({ length: S.MIN_QUIZ_ANSWERS }, (_, i) => ({
    id: 'accuracy-' + String(i).padStart(4, '0'),
    type: 'quiz_answer',
    xp: 10,
    ts: Date.now(),
    lecture: 'L1',
    correct: 1,
    total: 1,
  }));
  r = await request(s.base, 'POST', '/api/events', { events }, auth(p.token));
  assert.equal(r.status, 200, JSON.stringify(r.data));

  r = await request(s.base, 'PATCH', '/api/me', { banner: 'bullseye', frame: 'sharpshooter' }, auth(p.token));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.player.banner, 'bullseye');
  assert.equal(r.data.player.frame, 'sharpshooter');
});

test('admin endpoints require the key and can rename/delete', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());
  const p = await register(s.base, 'Player One');

  let r = await request(s.base, 'GET', '/api/admin/players');
  assert.equal(r.status, 403);
  r = await request(s.base, 'GET', '/api/admin/players', undefined, { 'X-Admin-Key': 'wrong' });
  assert.equal(r.status, 403);

  r = await request(s.base, 'GET', '/api/admin/players', undefined, { 'X-Admin-Key': 'test-admin' });
  assert.equal(r.status, 200);
  assert.equal(r.data.players.length, 1);
  assert.equal(r.data.players[0].name, 'Player One');

  r = await request(s.base, 'PATCH', '/api/admin/players/' + p.player.id, { name: 'Renamed' }, { 'X-Admin-Key': 'test-admin' });
  assert.equal(r.status, 200);
  assert.equal(r.data.player.name, 'Renamed');

  r = await request(s.base, 'DELETE', '/api/admin/players/' + p.player.id, undefined, { 'X-Admin-Key': 'test-admin' });
  assert.equal(r.status, 200);
  r = await request(s.base, 'GET', '/api/leaderboard');
  assert.equal(r.data.rows.length, 0);
});

test('validation rejects bad names and bad payloads', async t => {
  const s = await startServer();
  t.after(() => s.cleanup());

  let r = await request(s.base, 'POST', '/api/players', { name: 'x' });
  assert.equal(r.status, 400);
  r = await request(s.base, 'POST', '/api/players', { name: '<script>' });
  assert.equal(r.status, 400);

  const p = await register(s.base, 'Valid');
  r = await request(s.base, 'POST', '/api/events', { events: 'nope' }, auth(p.token));
  assert.equal(r.status, 400);
  r = await request(s.base, 'POST', '/api/events', {
    events: [{ id: 'short', type: 'review', xp: 10 }],
  }, auth(p.token));
  assert.equal(r.status, 200);
  assert.equal(r.data.rejected.length, 1);
});
