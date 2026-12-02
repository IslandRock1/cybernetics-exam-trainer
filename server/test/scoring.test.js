'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../trainer/scoring.js');

test('level curve is monotonic and levelFromXp is consistent', () => {
  let last = -1;
  for (let level = 1; level <= 60; level++) {
    const xp = S.xpForLevel(level);
    assert.ok(xp > last, 'level ' + level + ' should cost more than ' + (level - 1));
    last = xp;
    assert.equal(S.levelFromXp(xp), level);
    if (level > 1) assert.equal(S.levelFromXp(xp - 1), level - 1);
  }
  assert.equal(S.levelFromXp(0), 1);
  assert.equal(S.xpForLevel(1), 0);
});

test('XP helpers follow the published table', () => {
  assert.equal(S.reviewXp(0, false), 2);
  assert.equal(S.reviewXp(1, false), 6);
  assert.equal(S.reviewXp(2, false), 10);
  assert.equal(S.reviewXp(3, false), 8);
  assert.equal(S.reviewXp(2, true), 15);
  assert.equal(S.quizXp(true), 10);
  assert.equal(S.quizXp(false), 0);
  assert.equal(S.oralXp(0), 2);
  assert.equal(S.oralXp(3), 20);
  assert.equal(S.accuracyPct(9, 10, 20), null);
  assert.equal(S.accuracyPct(10, 20, 20), 50);
  assert.equal(S.accuracyPct(0, 0, 0), null);
  assert.equal(S.ACCURACY_WINDOW, 100);
});

test('daily quests are stable, unique and tiered', () => {
  const a = S.questsForDay('2026-11-26');
  const b = S.questsForDay('2026-11-26');
  assert.deepEqual(a.map(q => q.id), b.map(q => q.id));
  assert.equal(a.length, 3);
  assert.deepEqual(a.map(q => q.tier), ['easy', 'medium', 'hard']);
  assert.equal(new Set(a.map(q => q.templateId)).size, 3);
  for (const q of a) {
    assert.ok(q.target > 0);
    assert.ok(q.reward > 0);
    assert.ok(q.id.startsWith('2026-11-26:'));
  }
  const c = S.questsForDay('2026-11-27');
  assert.notDeepEqual(a.map(q => q.templateId), c.map(q => q.templateId));
});

test('badges, titles and avatars are unique and ordered', () => {
  assert.equal(new Set(S.BADGES.map(b => b.id)).size, S.BADGES.length);
  assert.equal(new Set(S.TITLES.map(t => t.name)).size, S.TITLES.length);
  assert.equal(new Set(S.AVATARS.map(a => a.id)).size, S.AVATARS.length);
  assert.equal(new Set(S.THEMES.map(t => t.id)).size, S.THEMES.length);
  assert.equal(new Set(S.BANNERS.map(b => b.id)).size, S.BANNERS.length);
  assert.equal(new Set(S.FRAMES.map(f => f.id)).size, S.FRAMES.length);
  for (const id of ['review_500', 'streak_50', 'quiz_veteran', 'perfect_25', 'accuracy_90', 'module_expert', 'oral_marathon', 'defense_ready', 'level_10', 'level_25']) {
    assert.ok(S.BADGE_BY_ID[id], 'missing badge ' + id);
  }
  assert.equal(S.titleForLevel(1).name, 'Initiate');
  assert.equal(S.titleForLevel(3).name, 'Loop Closer');
  assert.equal(S.titleForLevel(99).name, 'Cybernetics Oracle');
  assert.ok(S.avatarUnlocked(1, 'teal'));
  assert.equal(S.avatarUnlocked(1, 'gold'), false);
  assert.equal(S.avatarUnlocked(20, 'rose'), true);
  assert.equal(S.avatarUnlocked(20, 'gold'), false);
  assert.ok(S.avatarUnlocked(30, 'gold'));
  assert.ok(S.themeUnlocked(1, 'dark'));
  assert.equal(S.themeUnlocked(1, 'nebula'), false);
  assert.ok(S.themeUnlocked(5, 'nebula'));
  assert.ok(S.bannerUnlocked(1, 'grid'));
  assert.equal(S.bannerUnlocked(1, 'aurora'), false);
  assert.equal(S.bannerUnlocked(1, 'pink'), false);
  assert.ok(S.bannerUnlocked(8, 'pink'));
  assert.equal(S.bannerUnlocked(1, 'bullseye'), false);
  assert.equal(S.bannerUnlocked(1, 'bullseye', 89), false);
  assert.ok(S.bannerUnlocked(1, 'bullseye', 90));
  assert.equal(S.frameUnlocked(1, 'sharpshooter'), false);
  assert.ok(S.frameUnlocked(1, 'sharpshooter', 95));
  assert.ok(S.frameUnlocked(12, 'signal'));
  assert.equal(S.levelProgress(0).level, 1);
  assert.equal(S.levelProgress(0).pct, 0);
  assert.equal(S.levelProgress(S.xpForLevel(5)).level, 5);
});
