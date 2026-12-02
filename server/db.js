/* ============================================================
   Cybernetics Arena — SQLite storage
   Uses Node's built-in node:sqlite (Node 24+). No npm deps.
   ============================================================ */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const S = require('../trainer/scoring.js');

const ACCURACY_WINDOW = S.ACCURACY_WINDOW;

class ArenaDB {
  constructor(dbPath) {
    this.dbPath = dbPath || path.join(__dirname, 'data', 'trainer.db');
    if (this.dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    }
    this.raw = new DatabaseSync(this.dbPath);
    this.raw.exec('PRAGMA journal_mode = WAL');
    this.raw.exec('PRAGMA foreign_keys = ON');
    this.raw.exec('PRAGMA busy_timeout = 5000');
    this.migrate();
    this.statements = {};
  }

  migrate() {
    this.raw.exec(`
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL UNIQUE,
        token_hash TEXT NOT NULL,
        recovery_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        hidden INTEGER NOT NULL DEFAULT 0,
        title TEXT,
        avatar TEXT,
        banner TEXT,
        frame TEXT,
        showcase_json TEXT NOT NULL DEFAULT '[]',
        streak_current INTEGER NOT NULL DEFAULT 0,
        streak_best INTEGER NOT NULL DEFAULT 0,
        badges_json TEXT NOT NULL DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL,
        type TEXT NOT NULL,
        lecture TEXT,
        xp INTEGER NOT NULL DEFAULT 0,
        correct INTEGER,
        total INTEGER,
        grade INTEGER,
        ts INTEGER NOT NULL,
        received_at INTEGER NOT NULL,
        meta_json TEXT,
        UNIQUE(player_id, event_id)
      );

      CREATE INDEX IF NOT EXISTS idx_events_player_ts ON events(player_id, ts);
      CREATE INDEX IF NOT EXISTS idx_events_player_type_ts ON events(player_id, type, ts);
      CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
      CREATE INDEX IF NOT EXISTS idx_events_lecture_ts ON events(lecture, ts);
    `);

    /* Lightweight migration for databases created before cosmetics. */
    const cols = new Set(this.raw.prepare('PRAGMA table_info(players)').all().map(c => c.name));
    if (!cols.has('banner')) this.raw.exec('ALTER TABLE players ADD COLUMN banner TEXT');
    if (!cols.has('frame')) this.raw.exec('ALTER TABLE players ADD COLUMN frame TEXT');
    if (!cols.has('showcase_json')) this.raw.exec("ALTER TABLE players ADD COLUMN showcase_json TEXT NOT NULL DEFAULT '[]'");
  }

  stmt(sql) {
    if (!this.statements[sql]) this.statements[sql] = this.raw.prepare(sql);
    return this.statements[sql];
  }

  close() {
    try { this.raw.close(); } catch (e) { /* already closed */ }
  }

  /* ---------------- players ---------------- */

  createPlayer({ id, name, nameKey, tokenHash, recoveryHash, now }) {
    this.stmt(`
      INSERT INTO players (id, name, name_key, token_hash, recovery_hash, created_at, last_seen)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, nameKey, tokenHash, recoveryHash, now, now);
    return this.getPlayerById(id);
  }

  getPlayerById(id) {
    return this.stmt('SELECT * FROM players WHERE id = ?').get(id) || null;
  }

  getPlayerByNameKey(nameKey) {
    return this.stmt('SELECT * FROM players WHERE name_key = ?').get(nameKey) || null;
  }

  getPlayerByTokenHash(tokenHash) {
    return this.stmt('SELECT * FROM players WHERE token_hash = ?').get(tokenHash) || null;
  }

  getPlayerByRecoveryHash(recoveryHash) {
    return this.stmt('SELECT * FROM players WHERE recovery_hash = ?').get(recoveryHash) || null;
  }

  updateTokens(id, tokenHash, recoveryHash) {
    this.stmt('UPDATE players SET token_hash = ?, recovery_hash = ? WHERE id = ?').run(tokenHash, recoveryHash, id);
    return this.getPlayerById(id);
  }

  updateProfile(id, fields) {
    const sets = [];
    const vals = [];
    const add = (col, val) => { if (val !== undefined) { sets.push(col + ' = ?'); vals.push(val); } };
    add('name', fields.name);
    add('name_key', fields.nameKey);
    add('hidden', fields.hidden === undefined ? undefined : (fields.hidden ? 1 : 0));
    add('title', fields.title);
    add('avatar', fields.avatar);
    add('banner', fields.banner);
    add('frame', fields.frame);
    add('showcase_json', fields.showcaseJson);
    add('streak_current', fields.streakCurrent);
    add('streak_best', fields.streakBest);
    add('badges_json', fields.badgesJson);
    add('last_seen', fields.lastSeen);
    if (!sets.length) return this.getPlayerById(id);
    vals.push(id);
    this.stmt('UPDATE players SET ' + sets.join(', ') + ' WHERE id = ?').run(...vals);
    return this.getPlayerById(id);
  }

  touchPlayer(id, now) {
    this.stmt('UPDATE players SET last_seen = ? WHERE id = ?').run(now, id);
  }

  deletePlayer(id) {
    const res = this.stmt('DELETE FROM players WHERE id = ?').run(id);
    return res.changes > 0;
  }

  listPlayers() {
    return this.stmt('SELECT * FROM players ORDER BY created_at ASC').all();
  }

  countPlayers() {
    return this.stmt('SELECT COUNT(*) AS c FROM players').get().c;
  }

  /* ---------------- events ---------------- */

  insertEvents(playerId, events, receivedAt) {
    const stmt = this.stmt(`
      INSERT OR IGNORE INTO events
        (player_id, event_id, type, lecture, xp, correct, total, grade, ts, received_at, meta_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const accepted = [];
    const duplicates = [];
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      for (const e of events) {
        const res = stmt.run(
          playerId,
          e.id,
          e.type,
          e.lecture || null,
          e.xp,
          e.correct === undefined ? null : e.correct,
          e.total === undefined ? null : e.total,
          e.grade === undefined ? null : e.grade,
          e.ts,
          receivedAt,
          e.meta ? JSON.stringify(e.meta) : null
        );
        if (res.changes) accepted.push(e.id);
        else duplicates.push(e.id);
      }
      this.raw.exec('COMMIT');
    } catch (err) {
      try { this.raw.exec('ROLLBACK'); } catch (e) { /* ignore */ }
      throw err;
    }
    return { accepted, duplicates };
  }

  totalXp(playerId) {
    return Number(this.stmt('SELECT COALESCE(SUM(xp), 0) AS xp FROM events WHERE player_id = ?').get(playerId).xp) || 0;
  }

  totals(playerId, { since, lecture } = {}) {
    const conds = ['player_id = ?'];
    const params = [playerId];
    if (since) { conds.push('ts >= ?'); params.push(since); }
    if (lecture) { conds.push('lecture = ?'); params.push(lecture); }
    const base = this.stmt(`
      SELECT
        COALESCE(SUM(xp), 0) AS xp,
        COUNT(*) AS event_count
      FROM events
      WHERE ${conds.join(' AND ')}
    `).get(...params);

    const quizConds = ['player_id = ?', "type = 'quiz_answer'"];
    const quizParams = [playerId];
    if (since) { quizConds.push('ts >= ?'); quizParams.push(since); }
    if (lecture) { quizConds.push('lecture = ?'); quizParams.push(lecture); }
    const quiz = this.stmt(`
      SELECT
        COALESCE(SUM(correct), 0) AS quiz_correct,
        COUNT(*) AS quiz_total
      FROM (
        SELECT correct
        FROM events
        WHERE ${quizConds.join(' AND ')}
        ORDER BY ts DESC, id DESC
        LIMIT ?
      )
    `).get(...quizParams, ACCURACY_WINDOW);

    return {
      xp: base.xp,
      event_count: base.event_count,
      quiz_correct: quiz.quiz_correct,
      quiz_total: quiz.quiz_total,
    };
  }

  leaderboardRows({ since, lecture } = {}) {
    const conds = [];
    const mainParams = [];
    if (since) { conds.push('e.ts >= ?'); mainParams.push(since); }
    if (lecture) { conds.push('e.lecture = ?'); mainParams.push(lecture); }
    const join = conds.length ? ' AND ' + conds.join(' AND ') : '';

    const quizConds = ["q.type = 'quiz_answer'"];
    const quizParams = [];
    if (since) { quizConds.push('q.ts >= ?'); quizParams.push(since); }
    if (lecture) { quizConds.push('q.lecture = ?'); quizParams.push(lecture); }

    return this.stmt(`
      WITH ranked_quiz AS (
        SELECT
          q.player_id,
          q.correct,
          ROW_NUMBER() OVER (PARTITION BY q.player_id ORDER BY q.ts DESC, q.id DESC) AS rn
        FROM events q
        WHERE ${quizConds.join(' AND ')}
      ),
      recent_quiz AS (
        SELECT
          player_id,
          COALESCE(SUM(correct), 0) AS quiz_correct,
          COUNT(*) AS quiz_total
        FROM ranked_quiz
        WHERE rn <= ?
        GROUP BY player_id
      )
      SELECT
        p.id, p.name, p.title, p.avatar, p.hidden,
        p.banner, p.frame, p.showcase_json,
        p.streak_current, p.streak_best, p.badges_json, p.created_at, p.last_seen,
        COALESCE(SUM(e.xp), 0) AS xp,
        COALESCE(r.quiz_correct, 0) AS quiz_correct,
        COALESCE(r.quiz_total, 0) AS quiz_total,
        COUNT(e.id) AS event_count
      FROM players p
      LEFT JOIN events e ON e.player_id = p.id${join}
      LEFT JOIN recent_quiz r ON r.player_id = p.id
      WHERE p.hidden = 0
      GROUP BY p.id
    `).all(...quizParams, ACCURACY_WINDOW, ...mainParams);
  }
}

module.exports = { ArenaDB };
