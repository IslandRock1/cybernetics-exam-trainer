/* ============================================================
   Cybernetics Arena — shared scoring rules
   Loaded in the browser (window.SCORING) and required by the
   Node server so levels, titles, badges and quests stay in sync.
   ============================================================ */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SCORING = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const XP = Object.freeze({
    review: Object.freeze({ 0: 2, 1: 6, 2: 10, 3: 8 }),
    firstReviewBonus: 5,
    quizCorrect: 10,
    perfectQuizBonus: 25,
    oral: Object.freeze({ 0: 2, 1: 8, 2: 15, 3: 20 }),
    oralStrongBonus: 20,
    firstSessionOfDay: 15,
    quests: Object.freeze({ easy: 20, medium: 35, hard: 50 }),
  });

  /* Cumulative XP needed to reach a level. Level 1 starts at 0. */
  function xpForLevel(level) {
    const n = Math.max(1, Math.floor(Number(level) || 1));
    if (n <= 1) return 0;
    return Math.round(120 * Math.pow(n - 1, 1.28));
  }

  function levelFromXp(xp) {
    const value = Math.max(0, Math.floor(Number(xp) || 0));
    let level = 1;
    while (level < 99 && value >= xpForLevel(level + 1)) level++;
    return level;
  }

  const TITLES = Object.freeze([
    { level: 1, name: 'Initiate' },
    { level: 3, name: 'Loop Closer' },
    { level: 5, name: 'State-Space Apprentice' },
    { level: 8, name: 'Laplace Adept' },
    { level: 12, name: 'Kalman Keeper' },
    { level: 16, name: 'Controller Tactician' },
    { level: 20, name: 'Sensor Fusion Specialist' },
    { level: 25, name: 'Estimator Extraordinaire' },
    { level: 30, name: 'Cybernetics Scholar' },
    { level: 33, name: 'Adaptive Controller' },
    { level: 36, name: 'Feedback Virtuoso' },
    { level: 40, name: 'Cybernetics Oracle' },
  ]);

  const AVATARS = Object.freeze([
    { id: 'teal', name: 'Teal', level: 1, unlockHint: 'Level 1' },
    { id: 'blue', name: 'Blue', level: 5, unlockHint: 'Level 5' },
    { id: 'violet', name: 'Violet', level: 10, unlockHint: 'Level 10' },
    { id: 'rose', name: 'Rose', level: 20, unlockHint: 'Level 20' },
    { id: 'gold', name: 'Gold', level: 30, unlockHint: 'Level 30' },
    { id: 'green', name: 'Green', level: 40, unlockHint: 'Level 40' },
  ]);

  /* App-wide colour themes. The CSS lives in trainer/styles.css. */
  const THEMES = Object.freeze([
    { id: 'dark', name: 'Midnight', tone: 'dark', level: 1, unlockHint: 'Default' },
    { id: 'light', name: 'Paper', tone: 'light', level: 1, unlockHint: 'Default' },
    { id: 'nebula', name: 'Nebula', tone: 'dark', level: 5, unlockHint: 'Level 5' },
    { id: 'forest', name: 'Deep Forest', tone: 'dark', level: 12, unlockHint: 'Level 12' },
    { id: 'ember', name: 'Ember', tone: 'dark', level: 20, unlockHint: 'Level 20' },
    { id: 'solar', name: 'Solar', tone: 'light', level: 30, unlockHint: 'Level 30' },
  ]);

  /* Profile banners shown in the Arena. */
  const BANNERS = Object.freeze([
    { id: 'grid', name: 'Signal Grid', level: 1, unlockHint: 'Default' },
    { id: 'waves', name: 'Standing Wave', level: 5, unlockHint: 'Level 5' },
    { id: 'pink', name: 'Pink Glow', level: 8, unlockHint: 'Level 8' },
    { id: 'kalman', name: 'Kalman Flow', level: 12, unlockHint: 'Level 12' },
    { id: 'orbit', name: 'Phase Orbit', level: 20, unlockHint: 'Level 20' },
    { id: 'aurora', name: 'Aurora Loop', level: 30, unlockHint: 'Level 30' },
    { id: 'bullseye', name: 'Bullseye', level: 1, unlockHint: '90% quiz accuracy (20+ answers)', accuracy: 90 },
  ]);

  /* Avatar frames. */
  const FRAMES = Object.freeze([
    { id: 'none', name: 'No frame', level: 1, unlockHint: 'Default' },
    { id: 'copper', name: 'Copper Coil', level: 5, unlockHint: 'Level 5' },
    { id: 'signal', name: 'Signal Ring', level: 12, unlockHint: 'Level 12' },
    { id: 'quantum', name: 'Quantum Halo', level: 20, unlockHint: 'Level 20' },
    { id: 'gold', name: 'Gold Standard', level: 30, unlockHint: 'Level 30' },
    { id: 'sharpshooter', name: 'Sharpshooter', level: 1, unlockHint: '90% quiz accuracy (20+ answers)', accuracy: 90 },
  ]);


  function titleForLevel(level) {
    let out = TITLES[0];
    for (const t of TITLES) if (level >= t.level) out = t;
    return out;
  }

  function titlesUnlocked(level) {
    return TITLES.filter(t => level >= t.level);
  }

  function avatarById(id) {
    return AVATARS.find(a => a.id === id) || AVATARS[0];
  }

  /* A cosmetic can require a level, a quiz-accuracy score, or both. */
  function cosmeticUnlocked(item, level, accuracy) {
    if (!item) return false;
    if (level < item.level) return false;
    if (item.accuracy != null) {
      if (accuracy === null || accuracy === undefined) return false;
      const value = Number(accuracy);
      if (!Number.isFinite(value) || value < item.accuracy) return false;
    }
    return true;
  }

  function avatarUnlocked(level, id, accuracy) {
    const item = AVATARS.find(a => a.id === id);
    return !!item && cosmeticUnlocked(item, level, accuracy);
  }

  function themeById(id) {
    return THEMES.find(t => t.id === id) || THEMES[0];
  }

  function themeUnlocked(level, id, accuracy) {
    const item = THEMES.find(t => t.id === id);
    return !!item && cosmeticUnlocked(item, level, accuracy);
  }

  function bannerById(id) {
    return BANNERS.find(b => b.id === id) || BANNERS[0];
  }

  function bannerUnlocked(level, id, accuracy) {
    const item = BANNERS.find(b => b.id === id);
    return !!item && cosmeticUnlocked(item, level, accuracy);
  }

  function frameById(id) {
    return FRAMES.find(f => f.id === id) || FRAMES[0];
  }

  function frameUnlocked(level, id, accuracy) {
    const item = FRAMES.find(f => f.id === id);
    return !!item && cosmeticUnlocked(item, level, accuracy);
  }

  function levelProgress(xp) {
    const value = Math.max(0, Math.floor(Number(xp) || 0));
    const level = levelFromXp(value);
    const base = xpForLevel(level);
    const next = xpForLevel(level + 1);
    const span = Math.max(1, next - base);
    const into = Math.max(0, value - base);
    return {
      level,
      title: titleForLevel(level).name,
      xp: value,
      base,
      next,
      into,
      need: Math.max(0, next - value),
      pct: Math.min(100, Math.round(100 * into / span)),
    };
  }

  function clampGrade(grade) {
    const g = Math.floor(Number(grade));
    return g >= 0 && g <= 3 ? g : 0;
  }

  function reviewXp(grade, isNew) {
    const g = clampGrade(grade);
    return (XP.review[g] || 0) + (isNew ? XP.firstReviewBonus : 0);
  }

  function quizXp(correct) {
    return correct ? XP.quizCorrect : 0;
  }

  function oralXp(grade) {
    return XP.oral[clampGrade(grade)] || 0;
  }

  function accuracyPct(correct, total, min) {
    const c = Math.max(0, Math.floor(Number(correct) || 0));
    const t = Math.max(0, Math.floor(Number(total) || 0));
    const m = Math.max(0, Math.floor(Number(min) || 0));
    if (t < m || t === 0) return null;
    return Math.round(100 * c / t);
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  const QUEST_POOL = Object.freeze([
    { id: 'reviews10', tier: 'easy', label: 'Review 10 cards', metric: 'reviews', target: 10, reward: XP.quests.easy },
    { id: 'reviews20', tier: 'easy', label: 'Review 20 cards', metric: 'reviews', target: 20, reward: XP.quests.easy },
    { id: 'quiz8', tier: 'medium', label: 'Answer 8 quiz questions correctly', metric: 'quizCorrect', target: 8, reward: XP.quests.medium },
    { id: 'quiz20', tier: 'medium', label: 'Answer 20 quiz questions', metric: 'quizTotal', target: 20, reward: XP.quests.medium },
    { id: 'session15', tier: 'medium', label: 'Finish a 15-card study session', metric: 'session15', target: 1, reward: XP.quests.medium },
    { id: 'quiz80', tier: 'hard', label: 'Score 80% or better on a 10+ question quiz', metric: 'quiz80', target: 1, reward: XP.quests.hard },
    { id: 'perfectQuiz', tier: 'hard', label: 'Score 100% on a 10+ question quiz', metric: 'perfectQuiz', target: 1, reward: XP.quests.hard },
    { id: 'oral1', tier: 'hard', label: 'Complete one mock oral', metric: 'orals', target: 1, reward: XP.quests.hard },
  ]);

  const QUEST_TIERS = Object.freeze(['easy', 'medium', 'hard']);

  function questsForDay(day) {
    const key = String(day || '');
    const seed = hashString(key || 'day');
    return QUEST_TIERS.map((tier, i) => {
      const pool = QUEST_POOL.filter(q => q.tier === tier);
      const pick = pool[(seed + i * 7 + hashString(tier)) % pool.length];
      return {
        id: key + ':' + pick.id,
        templateId: pick.id,
        tier,
        label: pick.label,
        metric: pick.metric,
        target: pick.target,
        reward: pick.reward,
      };
    });
  }

  const BADGES = Object.freeze([
    { id: 'first_steps', name: 'First Steps', icon: '🃏', desc: 'Review your first card.', category: 'Study' },
    { id: 'century', name: 'Century', icon: '💯', desc: 'Review 100 cards.', category: 'Study' },
    { id: 'review_500', name: 'Five Hundred', icon: '🗂️', desc: 'Review 500 cards.', category: 'Study' },
    { id: 'deep_freeze', name: 'Deep Freeze', icon: '🧊', desc: 'Get 100 cards to mature.', category: 'Study' },
    { id: 'marathon', name: 'Marathon', icon: '🏃', desc: 'Complete a 30-card study session.', category: 'Study' },
    { id: 'comeback', name: 'Comeback', icon: '🔄', desc: 'Relearn a lapsed card until it is mature again.', category: 'Study' },
    { id: 'quiz_rookie', name: 'Quiz Rookie', icon: '📝', desc: 'Finish 10 quizzes.', category: 'Quiz' },
    { id: 'quiz_veteran', name: 'Quiz Veteran', icon: '🧩', desc: 'Finish 50 quizzes.', category: 'Quiz' },
    { id: 'perfect_ten', name: 'Perfect Ten', icon: '🎯', desc: 'Score 100% on a quiz of at least 10 questions.', category: 'Quiz' },
    { id: 'perfect_25', name: 'Perfect Twenty-Five', icon: '🏹', desc: 'Score 100% on 25 quizzes of at least 10 questions.', category: 'Quiz' },
    { id: 'accuracy_90', name: 'Calibrated', icon: '📐', desc: 'Reach 90% accuracy over your last 100 quiz answers (minimum 20 answers).', category: 'Accuracy' },
    { id: 'oral_ace', name: 'Oral Ace', icon: '🎤', desc: 'Average at least 2.5/3 in a mock oral.', category: 'Oral' },
    { id: 'oral_marathon', name: 'Oral Marathon', icon: '🗣️', desc: 'Complete 10 mock orals.', category: 'Oral' },
    { id: 'defense_ready', name: 'Defense Ready', icon: '🎓', desc: 'Complete a project defense.', category: 'Defense' },
    { id: 'module_master', name: 'Loop Master', icon: '🧠', desc: 'Reach 80% mastery in any lecture.', category: 'Mastery' },
    { id: 'module_expert', name: 'Module Expert', icon: '🏆', desc: 'Reach 90% mastery in any lecture.', category: 'Mastery' },
    { id: 'halfway_there', name: 'Halfway There', icon: '🌗', desc: 'Reach 70% mastery in four lectures.', category: 'Mastery' },
    { id: 'full_circle', name: 'Full Circle', icon: '🌕', desc: 'Reach 70% mastery in all eight lectures.', category: 'Mastery' },
    { id: 'streak_3', name: 'Warming Up', icon: '🔥', desc: 'Keep a 3-day study streak.', category: 'Streak' },
    { id: 'streak_7', name: 'Week Warrior', icon: '🗓️', desc: 'Keep a 7-day study streak.', category: 'Streak' },
    { id: 'streak_14', name: 'Fortnight', icon: '⚡', desc: 'Keep a 14-day study streak.', category: 'Streak' },
    { id: 'streak_30', name: 'Iron Discipline', icon: '🛡️', desc: 'Keep a 30-day study streak.', category: 'Streak' },
    { id: 'streak_50', name: 'Unbroken', icon: '🧱', desc: 'Keep a 50-day study streak.', category: 'Streak' },
    { id: 'level_10', name: 'Double Digits', icon: '🔟', desc: 'Reach Arena level 10.', category: 'Arena' },
    { id: 'level_25', name: 'High Voltage', icon: '🚀', desc: 'Reach Arena level 25.', category: 'Arena' },
    { id: 'arena_founder', name: 'Arena Founder', icon: '🏟️', desc: 'Join the leaderboard.', category: 'Arena' },
  ]);

  const BADGE_BY_ID = Object.freeze(Object.fromEntries(BADGES.map(b => [b.id, b])));

  const EVENT_TYPES = Object.freeze([
    'review',
    'quiz_answer',
    'oral_answer',
    'session_bonus',
    'quest',
  ]);

  const MIN_QUIZ_ANSWERS = 20;
  const ACCURACY_WINDOW = 100;
  const SANITY_MAX_EVENT_XP = 1000000;

  function formatXp(n) {
    return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
  }

  return {
    XP,
    TITLES,
    AVATARS,
    THEMES,
    BANNERS,
    FRAMES,
    BADGES,
    BADGE_BY_ID,
    QUEST_POOL,
    EVENT_TYPES,
    MIN_QUIZ_ANSWERS,
    ACCURACY_WINDOW,
    SANITY_MAX_EVENT_XP,
    xpForLevel,
    levelFromXp,
    titleForLevel,
    titlesUnlocked,
    cosmeticUnlocked,
    avatarById,
    avatarUnlocked,
    themeById,
    themeUnlocked,
    bannerById,
    bannerUnlocked,
    frameById,
    frameUnlocked,
    levelProgress,
    reviewXp,
    quizXp,
    oralXp,
    accuracyPct,
    questsForDay,
    formatXp,
  };
});
