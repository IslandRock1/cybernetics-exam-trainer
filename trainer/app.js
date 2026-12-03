/* ============================================================
   Cybernetics Exam Trainer — application logic
   Data is loaded from data/*.js before this file.
   ============================================================ */
'use strict';

/* ---------------- data & helpers ---------------- */

const DB = {
  lectures: window.LECTURES || [],
  cards: window.CARDS || [],
  quiz: window.QUIZ || [],
  oral: window.ORAL || [],
  defense: window.DEFENSE || [],
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const now = () => Date.now();
const DAY = 86400000;
const MIN = 60000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const lectureById = Object.fromEntries(DB.lectures.map(l => [l.id, l]));
const cardById = Object.fromEntries(DB.cards.map(c => [c.id, c]));
const quizById = Object.fromEntries(DB.quiz.map(q => [q.id, q]));
const oralById = Object.fromEntries(DB.oral.map(o => [o.id, o]));
const defenseById = Object.fromEntries(DB.defense.map(d => [d.id, d]));
const cardsByLecture = {};
DB.cards.forEach(c => { (cardsByLecture[c.lecture] = cardsByLecture[c.lecture] || []).push(c); });

function md(s) {
  if (s === null || s === undefined || s === '') return '';
  let t = String(s);
  t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  if (/^\s*</.test(t)) return t;
  t = t.replace(/\n\n+/g, '</p><p>');
  t = t.replace(/\n/g, '<br>');
  return '<p>' + t + '</p>';
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* Merge adjacent inline-math fragments (F helpers emit one per call). */
function mergeMath(html) {
  let out = String(html);
  const re = /\$([^$]+)\$\s+\$([^$]+)\$/;
  let previous;
  do {
    previous = out;
    out = out.replace(re, (m, a, b) => '$' + a + ' ' + b + '$');
  } while (out !== previous);
  return out;
}

/* Accept both $...$ LaTeX and legacy raw formula text. */
function looksLikeMath(value) {
  const s = String(value);
  return s.includes('$') ||
    /<(sub|sup|span)\b/i.test(s) ||
    /[=+^_×·√∫Σ≈≠≤≥⇒⇔→←∂∞±−]/.test(s) ||
    /[\u0370-\u03FF]/.test(s);
}

function formulaHtml(value) {
  if (value === null || value === undefined || value === '') return '';
  let html = String(value);
  if (!html.includes('$')) {
    if (!looksLikeMath(html)) return html;
    html = html.split(/<br\s*\/?>/i).map(part => {
      const body = window.F ? F.tex(part) : part;
      return body ? '$\\displaystyle ' + body + '$' : '';
    }).join('<br>');
  }
  return mergeMath(html);
}

/* Convert legacy span.math/div.formula markup and typeset everything. */
function prepareMath(root) {
  if (!root || !window.renderMathInElement) return;
  $$('span.math', root).forEach(el => {
    if (el.closest('.katex') || el.textContent.includes('$')) return;
    const body = window.F ? F.tex(el.innerHTML) : el.textContent;
    const span = document.createElement('span');
    span.textContent = '$' + body + '$';
    el.replaceWith(span);
  });
  $$('.formula', root).forEach(el => {
    if (el.querySelector('.katex')) return;
    if (el.innerHTML.includes('$')) {
      el.innerHTML = mergeMath(el.innerHTML);
    } else {
      el.innerHTML = formulaHtml(el.innerHTML);
    }
  });
  try {
    window.renderMathInElement(root, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
      strict: false,
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option'],
    });
  } catch (e) { /* KaTeX is optional; raw LaTeX stays readable. */ }
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function dayKey(t = now()) {
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(dateStr + 'T00:00:00');
  if (isNaN(target)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / DAY);
}

let toastTimer = null;
function toast(msg) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/* ---------------- storage ---------------- */

const STORE_KEY = 'cybernetics_trainer_v1';

function defaultStore() {
  return {
    version: 1,
    settings: {
      examDate: '',
      newPerDay: 20,
      reviewPerDay: 80,
      theme: 'dark',
      showSource: true,
    },
    srs: {},
    stats: {
      reviews: 0,
      correct: 0,
      byDay: {},
      quizzes: [],
      quizRecent: [],
      orals: [],
      defenses: [],
      streak: { current: 0, best: 0, last: '' },
    },
    mistakes: {},
    meta: { created: now() },
  };
}

function loadStore() {
  const d = defaultStore();
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    return {
      ...d, ...s,
      settings: { ...d.settings, ...(s.settings || {}) },
      stats: {
        ...d.stats, ...(s.stats || {}),
        quizzes: Array.isArray((s.stats || {}).quizzes) ? s.stats.quizzes : [],
        quizRecent: Array.isArray((s.stats || {}).quizRecent) ? s.stats.quizRecent : [],
        orals: Array.isArray((s.stats || {}).orals) ? s.stats.orals : [],
        defenses: Array.isArray((s.stats || {}).defenses) ? s.stats.defenses : [],
        streak: { ...d.stats.streak, ...((s.stats || {}).streak || {}) },
      },
      srs: s.srs || {},
      mistakes: s.mistakes && typeof s.mistakes === 'object' && !Array.isArray(s.mistakes) ? s.mistakes : {},
      meta: { ...d.meta, ...(s.meta || {}) },
    };
  } catch (e) {
    return d;
  }
}

let store = loadStore();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
  catch (e) { toast('Could not save progress (storage full or blocked).'); }
}

/* ---------------- SRS ---------------- */

function srsOf(id) { return store.srs[id] || null; }
function isNew(id) { return !store.srs[id]; }
function isDue(id) { const s = store.srs[id]; return !!s && s.due <= now(); }

function dueCards() { return DB.cards.filter(c => isDue(c.id)); }
function newCards() { return DB.cards.filter(c => isNew(c.id)); }
function dueCount() { return dueCards().length; }
function newCount() { return newCards().length; }

function computeNext(s, grade, t = now()) {
  const n = { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0, last: 0, ...s };
  if (grade === 0) {
    n.reps = 0;
    n.lapses = (n.lapses || 0) + 1;
    n.ease = Math.max(1.3, n.ease - 0.2);
    n.interval = 0;
    n.due = t + 10 * MIN;
  } else {
    if (n.reps === 0) n.interval = 1;
    else if (n.reps === 1) n.interval = 6;
    else {
      const factor = grade === 1 ? 0.8 : grade === 3 ? 1.3 : 1;
      n.interval = Math.max(1, Math.round(n.interval * n.ease * factor));
    }
    n.ease = clamp(n.ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0), 1.3, 3.0);
    n.reps = (n.reps || 0) + 1;
    n.due = t + n.interval * DAY;
  }
  n.last = t;
  n.lastGrade = grade;
  return n;
}

function gradeCard(id, grade) {
  const wasNew = !store.srs[id];
  const s = store.srs[id] || { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0, last: 0 };
  store.srs[id] = computeNext(s, grade);
  store.stats.reviews++;
  if (grade > 0) store.stats.correct++;
  const dk = dayKey();
  store.stats.byDay[dk] = (store.stats.byDay[dk] || 0) + 1;
  updateStreak();
  save();
  if (window.Gamify) {
    Gamify.onStreak(store.stats.streak);
    Gamify.onReview(cardById[id], grade, wasNew);
  }
}

function updateStreak() {
  const today = dayKey();
  const s = store.stats.streak;
  if (s.last === today) return;
  const yesterday = dayKey(now() - DAY);
  if (s.last === yesterday) s.current = (s.current || 0) + 1;
  else s.current = 1;
  s.last = today;
  s.best = Math.max(s.best || 0, s.current);
}

function previewLabel(id, grade) {
  const s = store.srs[id] || { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0, last: 0 };
  const n = computeNext(s, grade);
  if (grade === 0) return '10 min';
  if (n.interval <= 1) return '1 day';
  return n.interval + ' days';
}

function lectureMastery(lid) {
  const cards = cardsByLecture[lid] || [];
  if (!cards.length) return 0;
  let score = 0;
  for (const c of cards) {
    const s = srsOf(c.id);
    if (!s) continue;
    if (s.reps >= 3) score += 1;
    else if (s.reps >= 1) score += 0.55;
    else score += 0.2;
  }
  return score / cards.length;
}

function overallMastery() {
  if (!DB.cards.length) return 0;
  return DB.cards.reduce((acc, c) => {
    const s = srsOf(c.id);
    if (!s) return acc;
    return acc + (s.reps >= 3 ? 1 : s.reps >= 1 ? 0.55 : 0.2);
  }, 0) / DB.cards.length;
}

/* ---------------- mistake journal ---------------- */

const MISTAKE_TYPES = {
  quiz: { label: 'Quiz', icon: '📝', item: id => quizById[id], title: q => q && q.question },
  card: { label: 'Card', icon: '🃏', item: id => cardById[id], title: c => c && c.front },
  oral: { label: 'Oral', icon: '🎤', item: id => oralById[id], title: o => o && o.question },
  defense: { label: 'Defense', icon: '🛡️', item: id => defenseById[id], title: d => d && d.question },
};

let mistakeFilter = 'all';

function mistakeKey(type, id) { return type + ':' + id; }

function recordMistake(type, id, lecture, missed) {
  if (!type || !id) return;
  const key = mistakeKey(type, id);
  const existing = store.mistakes[key];
  if (!missed && !existing) return;
  const m = existing || { type, id, lecture: lecture || '', misses: 0, hits: 0, resolved: false, last: 0 };
  if (missed) {
    m.misses = (Number(m.misses) || 0) + 1;
    m.resolved = false;
    m.lecture = lecture || m.lecture || '';
  } else {
    m.hits = (Number(m.hits) || 0) + 1;
    if (m.hits >= 2) m.resolved = true;
  }
  m.last = now();
  store.mistakes[key] = m;
  save();
}

function mistakeEntries(opts) {
  const options = opts || {};
  const type = options.type || 'all';
  const unresolved = options.unresolved !== false;
  return Object.values(store.mistakes || {})
    .filter(m => m && MISTAKE_TYPES[m.type])
    .filter(m => type === 'all' || m.type === type)
    .filter(m => !unresolved || !m.resolved)
    .sort((a, b) => (Number(b.misses) || 0) - (Number(a.misses) || 0) || (b.last || 0) - (a.last || 0));
}

function mistakeCount(type) {
  return mistakeEntries({ type: type || 'all', unresolved: true }).length;
}

function mistakeItem(m) {
  const def = MISTAKE_TYPES[m.type];
  const item = def ? def.item(m.id) : null;
  return item || null;
}

function clearMistake(key) {
  delete store.mistakes[key];
  save();
}

function clearResolvedMistakes() {
  let n = 0;
  for (const [key, m] of Object.entries(store.mistakes || {})) {
    if (m && m.resolved) { delete store.mistakes[key]; n++; }
  }
  save();
  return n;
}

function drillTypeWithMostMistakes() {
  const types = ['quiz', 'card', 'oral', 'defense'];
  let best = null;
  for (const t of types) {
    const count = mistakeCount(t);
    if (count && (!best || count > best.n)) best = { type: t, n: count };
  }
  return best;
}

function startDrill(type) {
  const entries = mistakeEntries({ type, unresolved: true });
  if (!entries.length) { toast('No open mistakes of that type.'); return; }
  const ids = entries.map(m => m.id);
  if (type === 'quiz') startQuiz({ ids, mode: 'practice' });
  else if (type === 'card') startStudy({ cardIds: ids });
  else if (type === 'oral') startOral({ ids });
  else if (type === 'defense') startDefense({ ids });
}

function smartDrill() {
  const best = drillTypeWithMostMistakes();
  if (!best) { toast('No mistakes to drill yet. Do a quiz or an oral session first.'); return; }
  startDrill(best.type);
}

/* ---------------- session ---------------- */

let session = null;
let studySetup = { lectures: null, newLimit: null, reviewLimit: null };

function interleaveByLecture(cards) {
  const by = {};
  cards.forEach(c => { (by[c.lecture] = by[c.lecture] || []).push(c); });
  const keys = Object.keys(by);
  const out = [];
  let i = 0, added = true;
  while (added) {
    added = false;
    for (const k of keys) {
      if (by[k][i]) { out.push(by[k][i]); added = true; }
    }
    i++;
  }
  return out;
}

function interleave(a, b) {
  const out = [];
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i++) {
    if (a[i]) out.push(a[i]);
    if (b[i]) out.push(b[i]);
  }
  return out;
}

function buildSession(opts = {}) {
  const filter = opts.lectures || null;
  const explicit = Array.isArray(opts.cardIds) ? opts.cardIds.filter(id => cardById[id]) : null;
  if (explicit) {
    const queue = shuffle(explicit);
    return { queue, index: 0, revealed: false, numericChecked: false, results: [], relearned: new Set(), started: now(), lectures: filter, explicit: true };
  }
  const pool = DB.cards.filter(c => !filter || filter.includes(c.lecture));
  const due = pool.filter(c => isDue(c.id)).sort((a, b) => srsOf(a.id).due - srsOf(b.id));
  const fresh = interleaveByLecture(pool.filter(c => isNew(c.id)));
  const maxNew = opts.newLimit ?? store.settings.newPerDay;
  const maxReview = opts.reviewLimit ?? store.settings.reviewPerDay;
  const dueSel = due.slice(0, maxReview);
  const newSel = fresh.slice(0, maxNew);
  let queue = interleave(dueSel, newSel).map(c => c.id);
  let early = false;

  /* Nothing due and no new cards left? Offer the cards closest to their next
     due date as an early review instead of dead-ending the study tab. */
  if (!queue.length && pool.length) {
    const reviewed = pool
      .filter(c => srsOf(c.id))
      .sort((a, b) => (srsOf(a.id).due || 0) - (srsOf(b.id).due || 0));
    const untouched = interleaveByLecture(pool.filter(c => isNew(c.id)));
    const earlyLimit = Math.max(1, maxReview || 0, maxNew || 0);
    queue = reviewed.concat(untouched).slice(0, earlyLimit).map(c => c.id);
    early = queue.length > 0;
  }

  return { queue, index: 0, revealed: false, numericChecked: false, results: [], relearned: new Set(), started: now(), lectures: filter, explicit: false, early };
}

function startStudy(opts = {}) {
  session = buildSession(opts);
  if (!session.queue.length) {
    session = null;
    toast(opts.cardIds ? 'No cards in that drill.' : 'No cards found in that selection.');
    render();
    return;
  }
  if (session.early) toast('Nothing due yet — starting an early review.');
  navigate('study');
}

/* ---------------- router ---------------- */

const ROUTES = ['dashboard', 'arena', 'study', 'quiz', 'defense', 'oral', 'lab', 'reference', 'progress', 'settings'];
let currentRoute = 'dashboard';

function navigate(route) {
  if (location.hash === '#' + route) render();
  else location.hash = route;
}

function render() {
  stopOralTimer();
  stopExamTimer();
  stopDefenseTimer();
  const r = (location.hash || '#dashboard').slice(1);
  currentRoute = ROUTES.includes(r) ? r : 'dashboard';
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.route === currentRoute));
  const view = $('#view');
  view.innerHTML = views[currentRoute]();
  afterRender(currentRoute);
  prepareMath(view);
  if (window.Gamify) Gamify.refreshTopbar();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function afterRender(route) {
  if (route === 'oral') startOralTimer();
  if (route === 'quiz') startExamTimer();
  if (route === 'defense') startDefenseTimer();
  if (route === 'lab') drawLab();
  if (window.Gamify) Gamify.onRoute(route);
  if (route === 'reference') {
    const inp = $('#refSearch');
    if (inp && refQuery) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
}

/* ---------------- shared render helpers ---------------- */

function lectureChips(selected, action) {
  const all = !selected || !selected.length;
  let h = '<button class="chip ' + (all ? 'active' : '') + '" data-action="' + action + '" data-lecture="__all">All lectures</button>';
  for (const l of DB.lectures) {
    const on = selected && selected.includes(l.id);
    h += '<button class="chip ' + (on ? 'active' : '') + '" data-action="' + action + '" data-lecture="' + l.id + '">' + esc(l.id) + ' · ' + esc(l.short || l.title) + '</button>';
  }
  return h;
}

function parseSlideNumbers(source) {
  const text = String(source || '').replace(/[\u2013\u2014]/g, '-');
  const match = text.match(/slides?\s+([0-9][0-9,\s-]*)/i);
  if (!match) return [];
  const numbers = new Set();
  for (const part of match[1].split(',')) {
    const piece = part.trim();
    if (!piece) continue;
    const range = piece.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const from = parseInt(range[1], 10);
      const to = parseInt(range[2], 10);
      for (let n = Math.min(from, to); n <= Math.max(from, to) && n - from < 100; n++) numbers.add(n);
    } else {
      const n = parseInt(piece, 10);
      if (Number.isFinite(n)) numbers.add(n);
    }
  }
  return Array.from(numbers).filter(n => n > 0).sort((a, b) => a - b);
}

function slideDbFor(lecture) {
  return window.SLIDES && lecture && window.SLIDES[lecture] ? window.SLIDES[lecture] : null;
}

function hasSlidesFor(c) {
  const db = slideDbFor(c && c.lecture);
  if (!db) return false;
  return parseSlideNumbers(c.source).some(n => !!db.slides[String(n)]);
}

function sourceTag(c) {
  if (!store.settings.showSource || !c.source) return '';
  if (hasSlidesFor(c)) {
    return `<button type="button" class="badge source-badge" data-action="toggle-slide" data-lecture="${esc(c.lecture || '')}" data-source="${esc(c.source)}" aria-expanded="false" title="Show the lecture slide"><span class="source-eye" aria-hidden="true">▸</span> ${esc(c.source)}</button>`;
  }
  return '<span class="badge">' + esc(c.source) + '</span>';
}

let slideViewer = null;

function closeSlideViewer() {
  if (slideViewer && slideViewer.parentNode) slideViewer.parentNode.removeChild(slideViewer);
  slideViewer = null;
  document.querySelectorAll('[data-action="toggle-slide"][aria-expanded="true"]').forEach(el => el.setAttribute('aria-expanded', 'false'));
}

function openSlideViewer(lecture, source) {
  const numbers = parseSlideNumbers(source);
  const db = slideDbFor(lecture);
  const figures = numbers.map(n => {
    const src = db && db.slides[String(n)];
    if (!src) return '';
    return `<figure class="slide-figure"><img src="${src}" alt="${esc(lecture)} slide ${n}" loading="lazy"><figcaption>${esc(lecture)} · Slide ${n}</figcaption></figure>`;
  }).filter(Boolean);
  if (!figures.length) {
    toast('No slide images are bundled for ' + (lecture || 'this question') + '. Rebuild with the lecture PDFs to add them.');
    return;
  }
  closeSlideViewer();
  const multiple = figures.length > 1;
  slideViewer = document.createElement('div');
  slideViewer.className = 'slide-overlay';
  slideViewer.setAttribute('role', 'dialog');
  slideViewer.setAttribute('aria-modal', 'true');
  slideViewer.setAttribute('aria-label', 'Lecture slide for ' + source);
  slideViewer.innerHTML = `<div class="slide-dialog">
    <div class="slide-head">
      <div><span class="badge accent">${esc(lecture || 'Lecture')}</span> <strong>${esc(source)}</strong>${multiple ? ` <span class="hint">${figures.length} slides</span>` : ''}</div>
      <button type="button" class="btn btn-sm" data-action="close-slide">Close ✕</button>
    </div>
    <div class="slide-body${multiple ? ' multi' : ''}">${figures.join('')}</div>
    <p class="hint slide-foot">The image is the slide from the lecture PDF. Click outside or press Esc to close.</p>
  </div>`;
  document.body.appendChild(slideViewer);
}

function toggleSlide(el) {
  const lecture = el.dataset.lecture || '';
  const source = el.dataset.source || '';
  if (slideViewer && slideViewer.dataset.lecture === lecture && slideViewer.dataset.source === source) {
    closeSlideViewer();
    return;
  }
  openSlideViewer(lecture, source);
  if (slideViewer) {
    slideViewer.dataset.lecture = lecture;
    slideViewer.dataset.source = source;
    document.querySelectorAll('[data-action="toggle-slide"]').forEach(b => {
      b.setAttribute('aria-expanded', String(b === el));
    });
  }
}


function typeLabel(t) {
  return { basic: 'Recall', cloze: 'Fill the gap', formula: 'Formula', explain: 'Explain', numeric: 'Calculation', list: 'List' }[t] || 'Recall';
}

/* ---------------- dashboard ---------------- */

const PLAN = [
  { label: 'Days 1–2', task: 'Foundations', sub: 'L1 feedback & systems · L2 modelling', lectures: ['L1', 'L2'] },
  { label: 'Days 3–4', task: 'Simulation + Kalman', sub: 'L3 numerical simulation · L4 linear KF', lectures: ['L3', 'L4'] },
  { label: 'Days 5–7', task: 'Control deep dive', sub: 'L5 PID, LQR, MPC', lectures: ['L5'] },
  { label: 'Days 8–9', task: 'Sensor fusion', sub: 'L6 GPS/IMU and ball on plate', lectures: ['L6'] },
  { label: 'Day 10', task: 'Inverse kinematics', sub: 'L7 geometry and Newton', lectures: ['L7'] },
  { label: 'Days 11–12', task: 'Nonlinear estimation', sub: 'L8 EKF, UKF, particle filter', lectures: ['L8'] },
  { label: 'Days 13–15', task: 'Mixed review + mock orals', sub: 'Weak spots, full quiz, oral sessions', lectures: [] },
  { label: 'Final 2 days', task: 'Mock orals only', sub: 'Explain every key idea aloud', lectures: [] },
];

function dueForecast(days = 7) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const base = start.getTime();
  const counts = Array.from({ length: days }, () => 0);
  for (const c of DB.cards) {
    const s = store.srs[c.id];
    if (!s || !s.due) continue;
    const offset = Math.floor((s.due - base) / DAY);
    counts[Math.max(0, Math.min(days - 1, offset))]++;
  }
  return counts;
}

function forecastHtml() {
  const counts = dueForecast(7);
  const total = counts.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...counts);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return '<div class="panel-head"><div><h2>Next 7 days</h2><div class="panel-sub">Cards already scheduled in your SRS.</div></div><span class="badge">' + total + ' scheduled</span></div>' +
    '<div class="forecast">' + counts.map((n, i) => {
      const d = new Date(today.getTime() + i * DAY);
      const label = i === 0 ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' });
      return '<div class="forecast-col ' + (i === 0 ? 'today' : '') + '">' +
        '<div class="forecast-bar-wrap"><div class="forecast-bar" style="height:' + Math.round(100 * n / max) + '%"></div></div>' +
        '<div class="forecast-val">' + n + '</div><div class="forecast-label">' + label + '</div></div>';
    }).join('') + '</div>' +
    '<p class="hint" style="margin-top:.5rem">New cards are added on top as you learn them.</p>';
}

function planButton(step) {
  if (!step) return '';
  const cls = 'btn btn-sm ' + (step.primary ? 'btn-primary' : '');
  if (step.action === 'study') {
    return '<button class="' + cls + '" data-action="plan-study" data-lectures="' + (step.lectures || []).join(',') + '">' + esc(step.cta || 'Study') + '</button>';
  }
  if (step.action === 'review') {
    return '<button class="' + cls + '" data-action="start-study">' + esc(step.cta || 'Review') + '</button>';
  }
  if (step.action === 'drill') {
    return '<button class="' + cls + '" data-action="drill-smart">' + esc(step.cta || 'Drill') + '</button>';
  }
  if (step.action === 'quiz') {
    return '<button class="' + cls + '" data-action="start-quiz-lecture" data-lecture="' + esc(step.lecture || '') + '">' + esc(step.cta || 'Quiz') + '</button>';
  }
  return '<button class="' + cls + '" data-action="nav" data-route="' + esc(step.route || 'dashboard') + '">' + esc(step.cta || 'Open') + '</button>';
}

function buildExamPlan(examDays) {
  const lectures = DB.lectures.map(l => ({
    l,
    mastery: lectureMastery(l.id),
    weight: Math.max(0.1, Number(l.weight) || 1),
  }));
  const focus = lectures.slice().sort((a, b) => (b.weight * (1 - b.mastery)) - (a.weight * (1 - a.mastery)));
  const focusIds = focus.slice(0, 2).map(x => x.l.id);
  const weakest = focus[0];
  const due = dueCount();
  const fresh = newCount();
  const mistakes = mistakeCount();
  const totalWeight = lectures.reduce((a, x) => a + x.weight, 0) || 1;
  const coverage = lectures.reduce((a, x) => a + x.weight * x.mastery, 0) / totalWeight;

  if (examDays === null) {
    return {
      phase: 'No date set',
      headline: 'Add your exam date to turn this into an adaptive daily plan.',
      note: 'Until then, work through the lectures in order and keep the review queue clear.',
      steps: [
        { icon: '📅', title: 'Set the exam date', sub: 'Settings → Study schedule', route: 'settings', cta: 'Open settings', primary: true },
        { icon: '🃏', title: due ? 'Review ' + Math.min(due, store.settings.reviewPerDay) + ' due cards' : 'Start a small new-card session', sub: due ? 'Clear the spaced-repetition queue first.' : fresh + ' new cards are waiting.', action: 'review', cta: due ? 'Review' : 'Study' },
        { icon: '🛡️', title: 'Try the project-defense simulator', sub: 'Practise the individual Q&A early.', route: 'defense', cta: 'Defend' },
      ],
    };
  }

  if (examDays < 0) {
    return {
      phase: 'After the exam',
      headline: 'The exam date has passed. Keep the knowledge warm or archive your progress.',
      note: 'Reset the date in Settings to plan another exam.',
      steps: [
        { icon: '📚', title: 'Browse a weak lecture', sub: 'Use Reference or Progress to revisit.', route: 'progress', cta: 'Progress', primary: true },
        { icon: '🧪', title: 'Play in the lab', sub: 'PID, poles, Kalman and integrators.', route: 'lab', cta: 'Open lab' },
      ],
    };
  }

  if (examDays <= 3) {
    return {
      phase: 'Final ' + examDays + (examDays === 1 ? ' day' : ' days'),
      headline: 'No new material. Protect recall, fix mistakes and rehearse the Q&A.',
      note: 'Keep sessions short and spoken. Sleep matters more than one more card.',
      steps: [
        due
          ? { icon: '🃏', title: 'Review ' + due + ' due cards', sub: 'Only the cards the scheduler says are ready.', action: 'review', cta: 'Review', primary: true }
          : { icon: '🎤', title: 'Rehearse a mock oral', sub: 'Speak full answers out loud.', route: 'oral', cta: 'Oral', primary: true },
        mistakes
          ? { icon: '🎯', title: 'Drill ' + mistakes + ' open mistake' + (mistakes === 1 ? '' : 's'), sub: 'The highest-yield set right now.', action: 'drill', cta: 'Drill' }
          : { icon: '🛡️', title: 'Run a project defense', sub: 'Full Q&A with follow-ups.', route: 'defense', cta: 'Defend' },
        { icon: '🛡️', title: 'Project defense · ' + Math.min(6, DB.defense.length) + ' questions', sub: 'Rehearse the project story and trade-offs.', route: 'defense', cta: 'Defend' },
        { icon: '📚', title: 'Skim the formula sheet', sub: 'L' + weakest.l.num + ' is your weakest high-weight lecture.', route: 'reference', cta: 'Reference' },
      ],
    };
  }

  if (examDays <= 10) {
    return {
      phase: 'Consolidation',
      headline: 'Coverage is mostly there. Push the weakest high-weight lectures and start defending the project.',
      note: 'Reduce new cards, keep reviews current, and add one spoken session per day.',
      steps: [
        { icon: '🃏', title: due ? 'Review ' + due + ' due cards' : 'Review weak cards', sub: 'Keep the schedule from piling up.', action: 'review', cta: 'Review', primary: true },
        { icon: '📈', title: 'Study ' + focusIds.join(' + '), sub: 'Weighted mastery: ' + Math.round(coverage * 100) + '%. Lowest return on effort is here.', action: 'study', lectures: focusIds, cta: 'Study' },
        mistakes
          ? { icon: '🎯', title: 'Drill ' + mistakes + ' open mistake' + (mistakes === 1 ? '' : 's'), sub: 'Quiz misses, lapses and weak oral answers.', action: 'drill', cta: 'Drill' }
          : { icon: '✅', title: 'Quiz ' + weakest.l.id, sub: 'Check the lecture with questions.', action: 'quiz', lecture: weakest.l.id, cta: 'Quiz' },
        { icon: '🛡️', title: 'Project defense', sub: 'One full run, then review the rubric.', route: 'defense', cta: 'Defend' },
      ],
    };
  }

  return {
    phase: 'Coverage',
    headline: 'Build broad coverage first. The plan follows weight and current mastery, so the weakest high-value lecture comes first.',
    note: 'Aim for one focused lecture block plus the review queue each day.',
    steps: [
      { icon: '📈', title: 'Study ' + focusIds.join(' + '), sub: 'Lowest weighted mastery: ' + focus.slice(0, 2).map(x => x.l.id + ' ' + Math.round(x.mastery * 100) + '%').join(' · '), action: 'study', lectures: focusIds, cta: 'Study', primary: true },
      { icon: '🃏', title: due ? 'Review ' + due + ' due cards' : 'Start a new-card session', sub: due ? 'Keep the queue clear before adding more.' : fresh + ' new cards available.', action: 'review', cta: due ? 'Review' : 'Study' },
      { icon: '✅', title: 'Quiz ' + weakest.l.id, sub: 'Retrieval check after the study block.', action: 'quiz', lecture: weakest.l.id, cta: 'Quiz' },
      { icon: '🧪', title: 'Open the control lab', sub: 'Make the equations behave differently in front of you.', route: 'lab', cta: 'Lab' },
    ],
  };
}

function viewDashboard() {
  const due = dueCount(), fresh = newCount(), total = DB.cards.length;
  const learned = total - fresh;
  const examDays = daysUntil(store.settings.examDate);
  const streak = store.stats.streak.current || 0;
  const accuracy = store.stats.reviews ? Math.round(100 * store.stats.correct / store.stats.reviews) : 0;

  const plan = buildExamPlan(examDays);
  const first = plan.steps[0];

  return `
  <div class="stack" style="gap:1.1rem">
    <section class="hero">
      <div class="row-between" style="align-items:flex-start">
        <div>
          <div class="row" style="gap:.45rem;margin-bottom:.5rem">
            <span class="badge accent">AIS4001 · Cybernetics</span>
            ${examDays !== null ? `<span class="badge ${examDays < 0 ? 'bad' : examDays <= 7 ? 'warn' : 'good'}">${examDays < 0 ? 'Exam date passed' : examDays + ' days to exam'}</span>` : ''}
            ${streak ? `<span class="badge gold">🔥 ${streak}-day streak</span>` : ''}
          </div>
          <h1>Your exam trainer</h1>
          <p class="lead">Project-first preparation for the individual Q&amp;A: PID, LQR, Kalman filtering and the ball-on-a-plate, with every lecture covered.</p>
        </div>
        <div class="stack" style="min-width:180px">
          <button class="btn btn-primary btn-lg" data-action="start-study">Start today's review</button>
          <button class="btn" data-action="nav" data-route="oral">Mock oral exam</button>
        </div>
      </div>
    </section>

    <div class="grid grid-4">
      <div class="stat accent"><div class="k">${due}</div><div class="l">Due now</div></div>
      <div class="stat"><div class="k">${fresh}</div><div class="l">New cards</div></div>
      <div class="stat good"><div class="k">${learned}</div><div class="l">Cards started</div></div>
      <div class="stat"><div class="k">${accuracy}%</div><div class="l">Review accuracy</div></div>
    </div>

    ${window.Gamify ? Gamify.dashboardPanel() : ''}

    <div class="dash-grid">
      <div class="stack">
        <section class="panel">
          <div class="panel-head">
            <div><h2>Lecture mastery</h2><div class="panel-sub">Click a lecture to browse its notes.</div></div>
            <span class="badge">${Math.round(overallMastery() * 100)}% overall</span>
          </div>
          <div class="lecture-grid">
            ${DB.lectures.map(l => {
              const m = lectureMastery(l.id);
              const lc = (cardsByLecture[l.id] || []).length;
              const d = (cardsByLecture[l.id] || []).filter(c => isDue(c.id)).length;
              return `<div class="lecture-card" data-action="ref-lecture" data-lecture="${l.id}">
                <div class="lc-top"><span class="lc-title">${esc(l.id)} · ${esc(l.short || l.title)}</span><span class="badge ${m > .7 ? 'good' : m > .3 ? 'warn' : ''}">${Math.round(m * 100)}%</span></div>
                <div class="progress ${m > .7 ? 'good' : ''}"><span style="width:${Math.round(m * 100)}%"></span></div>
                <div class="lc-meta"><span>${lc} cards</span><span>${d} due</span></div>
              </div>`;
            }).join('')}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><div><h2>Exam plan</h2><div class="panel-sub">${esc(plan.headline)}</div></div><span class="phase-pill">${esc(plan.phase)}</span></div>
          <div class="plan-steps">
            ${plan.steps.map((step, i) => `<div class="plan-step">
              <div class="ps-index">${step.icon || (i + 1)}</div>
              <div class="ps-main"><div class="ps-title">${esc(step.title)}</div><div class="ps-sub">${esc(step.sub || '')}</div></div>
              <div class="ps-side">${planButton(step)}</div>
            </div>`).join('')}
          </div>
          <p class="hint plan-note">${esc(plan.note)}</p>
        </section>
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Quick start</h2></div>
          <div class="quick-actions">
            <button class="quick-action" data-action="start-study"><span class="qa-ico">🃏</span><span class="qa-title">Flashcards</span><span class="qa-sub">Spaced repetition</span></button>
            <button class="quick-action" data-action="nav" data-route="quiz"><span class="qa-ico">✅</span><span class="qa-title">Quiz</span><span class="qa-sub">MCQ + calculations</span></button>
            <button class="quick-action" data-action="nav" data-route="defense"><span class="qa-ico">🛡️</span><span class="qa-title">Project defense</span><span class="qa-sub">Individual Q&amp;A</span></button>
            <button class="quick-action" data-action="nav" data-route="oral"><span class="qa-ico">🎤</span><span class="qa-title">Oral exam</span><span class="qa-sub">Timed Q&amp;A</span></button>
            <button class="quick-action" data-action="nav" data-route="lab"><span class="qa-ico">🧪</span><span class="qa-title">Control lab</span><span class="qa-sub">PID, poles, Kalman</span></button>
            <button class="quick-action" data-action="nav" data-route="reference"><span class="qa-ico">📚</span><span class="qa-title">Reference</span><span class="qa-sub">Notes + formulas</span></button>
          </div>
        </section>

        <section class="panel accent">
          <div class="panel-head"><h2>Today's focus</h2></div>
          <p style="font-size:1.02rem;font-weight:700;margin-bottom:.25rem">${esc(first ? first.title : 'Review the plan')}</p>
          <p class="muted" style="font-size:.88rem">${esc(first ? first.sub || '' : '')}</p>
          ${first ? planButton({ ...first, primary: true }) : ''}
        </section>

        <section class="panel">${forecastHtml()}</section>

        <section class="panel">
          <div class="panel-head"><div><h2>Mistake journal</h2><div class="panel-sub">Quiz misses, lapses and weak spoken answers.</div></div><span class="badge ${mistakeCount() ? 'bad' : ''}">${mistakeCount()}</span></div>
          ${mistakeCount()
            ? `<p class="hint" style="margin-bottom:.5rem">${mistakeCount()} open item${mistakeCount() === 1 ? '' : 's'}. A focused drill is the highest-yield session right now.</p><button class="btn btn-primary btn-block" data-action="drill-smart">Drill my mistakes</button>`
            : '<p class="hint">Nothing open. Quiz and oral misses will collect here automatically.</p>'}
          <button class="btn btn-block" style="margin-top:.5rem" data-action="nav" data-route="progress">Open progress</button>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>How to use it</h2></div>
          <ol style="font-size:.88rem;color:var(--muted);margin:0;padding-left:1.1em">
            <li><strong>Read</strong> the lecture notes in Reference.</li>
            <li><strong>Recall</strong> with flashcards — grade honestly.</li>
            <li><strong>Apply</strong> with quizzes and calculation drills.</li>
            <li><strong>Speak</strong> in the oral and defense simulators.</li>
            <li><strong>Review</strong> weak spots and mistakes daily.</li>
          </ol>
        </section>
      </div>
    </div>
  </div>`;
}

/* ---------------- study ---------------- */

function studySetupView() {
  const sel = studySetup.lectures;
  const pool = DB.cards.filter(c => !sel || !sel.length || sel.includes(c.lecture));
  const due = pool.filter(c => isDue(c.id)).length;
  const fresh = pool.filter(c => isNew(c.id)).length;
  const newLimit = studySetup.newLimit ?? store.settings.newPerDay;
  const reviewLimit = studySetup.reviewLimit ?? store.settings.reviewPerDay;
  const nothingReady = due === 0 && fresh === 0;

  return `<div class="study-shell stack">
    <section class="panel pad-lg">
      <div class="panel-head"><div><h1 style="margin:0">Flashcards</h1><div class="panel-sub">Retrieval practice with SM-2 spaced repetition. Grade yourself honestly; the schedule does the rest.</div></div></div>
      <div class="grid grid-3" style="margin-bottom:1rem">
        <div class="stat accent"><div class="k">${due}</div><div class="l">Due in selection</div></div>
        <div class="stat"><div class="k">${fresh}</div><div class="l">New in selection</div></div>
        <div class="stat good"><div class="k">${store.stats.streak.current || 0}</div><div class="l">Day streak</div></div>
      </div>
      <h3>Lecture filter</h3>
      <div class="row" style="margin-bottom:1rem">${lectureChips(sel, 'study-filter')}</div>
      <div class="grid grid-2">
        <div class="field"><label for="newLimit">New cards this session</label><input id="newLimit" type="number" min="0" max="200" value="${newLimit}"></div>
        <div class="field"><label for="reviewLimit">Review cards this session</label><input id="reviewLimit" type="number" min="0" max="500" value="${reviewLimit}"></div>
      </div>
      <button class="btn btn-primary btn-lg btn-block" data-action="start-study-filtered">Start session</button>
      ${nothingReady ? '<p class="hint center" style="margin-top:.55rem">Nothing is due yet — start anyway for an early review.</p>' : ''}
      <p class="hint center" style="margin-top:.6rem">Keyboard: <span class="kbd">Space</span> reveal · <span class="kbd">1</span>–<span class="kbd">4</span> grade</p>
    </section>
  </div>`;
}

function viewStudy() {
  if (!session) return studySetupView();
  if (session.index >= session.queue.length) return sessionSummaryView();

  const card = cardById[session.queue[session.index]];
  if (!card) { session.index++; return viewStudy(); }
  const lec = lectureById[card.lecture];
  const pct = Math.round(100 * session.index / session.queue.length);

  let front = `<div class="fc-front">${card.front}</div>`;
  let body = '';
  let actions = '';

  if (!session.revealed) {
    if (card.type === 'numeric') {
      body = `<div class="numeric-box">
        <input id="numericAnswer" type="text" inputmode="decimal" placeholder="Your answer" autocomplete="off">
        ${card.unit ? `<span class="badge">${esc(card.unit)}</span>` : ''}
        <button class="btn btn-primary" data-action="check-numeric">Check</button>
      </div>`;
      if (card.hint) body += `<p class="hint" style="margin-top:.5rem">Hint: ${esc(card.hint)}</p>`;
    } else {
      actions = `<div class="fc-actions"><button class="btn btn-primary btn-lg" data-action="reveal">${card.type === 'explain' ? 'Reveal model answer' : 'Show answer'}</button></div>`;
    }
  } else {
    if (card.type === 'numeric' && session.numericChecked) {
      body += `<div class="feedback ${session.numericCorrect ? 'ok' : 'no'}">${session.numericCorrect ? 'Correct.' : 'Not quite.'} Correct answer: <strong>${esc(String(card.answer))}${card.unit ? ' ' + esc(card.unit) : ''}</strong></div>`;
    }
    body += `<div class="fc-back">${card.back || ''}${card.solution ? `<div class="formula left" style="margin-top:.7rem">${card.solution}</div>` : ''}</div>`;
    if (card.type === 'explain' && Array.isArray(card.rubric) && card.rubric.length) {
      body += `<div style="margin-top:.9rem"><div class="tiny muted" style="font-weight:800;text-transform:uppercase;letter-spacing:.06em;margin-bottom:.3rem">Did you say…</div><ul class="rubric">${card.rubric.map((r, i) => `<li><input type="checkbox" id="rub-${i}"><label for="rub-${i}">${r}</label></li>`).join('')}</ul></div>`;
    }
    if (card.explanation) body += `<div class="explanation"><strong>Why:</strong> ${card.explanation}</div>`;
    actions = `<div class="fc-actions"><div class="grade-row">
      <button class="grade-btn g0" data-action="grade" data-grade="0">Again<small>${previewLabel(card.id, 0)}</small></button>
      <button class="grade-btn g1" data-action="grade" data-grade="1">Hard<small>${previewLabel(card.id, 1)}</small></button>
      <button class="grade-btn g2" data-action="grade" data-grade="2">Good<small>${previewLabel(card.id, 2)}</small></button>
      <button class="grade-btn g3" data-action="grade" data-grade="3">Easy<small>${previewLabel(card.id, 3)}</small></button>
    </div></div>`;
  }

  return `<div class="study-shell">
    <div class="study-top">
      <button class="btn btn-sm btn-ghost" data-action="end-session">← End</button>
      <div class="study-progress"><div class="progress"><span style="width:${pct}%"></span></div></div>
      <span class="badge">${session.index + 1} / ${session.queue.length}</span>
    </div>
    <div class="flashcard">
      <div class="fc-meta">
        <span class="badge accent">${esc(card.lecture)} · ${esc(lec ? (lec.short || lec.title) : '')}</span>
        <span class="badge">${typeLabel(card.type)}</span>
        ${card.difficulty ? `<span class="badge ${card.difficulty === 3 ? 'bad' : card.difficulty === 2 ? 'warn' : 'good'}">${'●'.repeat(card.difficulty)}</span>` : ''}
        ${sourceTag(card)}
      </div>
      ${front}
      ${body}
      ${actions}
    </div>
    <p class="hint center" style="margin-top:.8rem">${session.early ? 'Early review — nothing is due yet. Grades still update the schedule.' : session.relearned.has(card.id) ? 'Relearning — this card will return once more.' : 'Answer out loud before revealing. That is what the oral exam asks for.'}</p>
  </div>`;
}

function sessionSummaryView() {
  if (window.Gamify) Gamify.onStudySession(session);
  const total = session.results.length;
  const good = session.results.filter(g => g > 0).length;
  const pct = total ? Math.round(100 * good / total) : 0;
  const mins = Math.max(1, Math.round((now() - session.started) / MIN));
  return `<div class="study-shell">
    <div class="session-summary panel pad-lg">
      <div class="big-score">${pct}%</div>
      <h2 style="margin-top:.4rem">Session complete</h2>
      <p class="muted">${good} of ${total} recalled · ${mins} min · ${dueCount()} cards now due overall</p>
      <div class="grid grid-3" style="margin:1.2rem 0">
        <div class="stat good"><div class="k">${good}</div><div class="l">Recalled</div></div>
        <div class="stat bad"><div class="k">${total - good}</div><div class="l">To relearn</div></div>
        <div class="stat accent"><div class="k">${store.stats.streak.current || 0}</div><div class="l">Day streak</div></div>
      </div>
      <div class="row" style="justify-content:center">
        <button class="btn btn-primary" data-action="new-session">New session</button>
        <button class="btn" data-action="nav" data-route="dashboard">Dashboard</button>
        <button class="btn" data-action="nav" data-route="oral">Mock oral</button>
      </div>
    </div>
  </div>`;
}

function revealCard() {
  if (!session) return;
  session.revealed = true;
  render();
}

function checkNumeric() {
  if (!session) return;
  const card = cardById[session.queue[session.index]];
  const inp = $('#numericAnswer');
  const raw = inp ? inp.value.replace(',', '.').trim() : '';
  const val = parseFloat(raw);
  const tol = card.tolerance != null ? card.tolerance : Math.max(Math.abs(card.answer) * 0.01, 1e-9);
  session.numericChecked = true;
  session.numericCorrect = Number.isFinite(val) && Math.abs(val - card.answer) <= tol;
  session.numericGiven = raw;
  session.revealed = true;
  render();
}

function doGrade(grade) {
  if (!session) return;
  const id = session.queue[session.index];
  gradeCard(id, grade);
  recordMistake('card', id, cardById[id] && cardById[id].lecture, grade === 0);
  session.results.push(grade);
  if (grade === 0 && !session.relearned.has(id)) {
    session.relearned.add(id);
    session.queue.push(id);
  }
  session.index++;
  session.revealed = false;
  session.numericChecked = false;
  session.numericCorrect = null;
  render();
}

/* ---------------- quiz ---------------- */

let quiz = null;
let quizSetup = { lectures: null, count: 10, type: 'mixed', mode: 'practice', minutesPerQuestion: 1.5 };

function viewQuiz() {
  if (!quiz) return quizSetupView();
  if (quiz.index >= quiz.questions.length && quiz.mode !== 'exam') return quizSummaryView();
  if (quiz.submitted) return quizSummaryView();
  return quizQuestionView();
}

function quizSetupView() {
  const sel = quizSetup.lectures;
  const pool = DB.quiz.filter(q => (!sel || !sel.length || sel.includes(q.lecture)) && (quizSetup.type === 'mixed' || q.type === quizSetup.type));
  return `<div class="quiz-shell stack">
    <section class="panel pad-lg">
      <div class="panel-head"><div><h1 style="margin:0">Quiz</h1><div class="panel-sub">Multiple choice and calculation drills with instant explanations, or a timed exam with feedback at the end.</div></div></div>
      <h3>Lecture filter</h3>
      <div class="row" style="margin-bottom:1rem">${lectureChips(sel, 'quiz-filter')}</div>
      <div class="grid grid-2">
        <div class="field"><label for="quizCount">Questions</label>
          <select id="quizCount">${[5, 10, 15, 20, 30, 40].map(n => `<option value="${n}" ${n === quizSetup.count ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </div>
        <div class="field"><label for="quizType">Type</label>
          <select id="quizType">
            <option value="mixed" ${quizSetup.type === 'mixed' ? 'selected' : ''}>Mixed</option>
            <option value="mcq" ${quizSetup.type === 'mcq' ? 'selected' : ''}>Multiple choice</option>
            <option value="numeric" ${quizSetup.type === 'numeric' ? 'selected' : ''}>Calculations</option>
          </select>
        </div>
        <div class="field"><label for="quizMode">Mode</label>
          <select id="quizMode">
            <option value="practice" ${quizSetup.mode === 'practice' ? 'selected' : ''}>Practice — instant feedback</option>
            <option value="exam" ${quizSetup.mode === 'exam' ? 'selected' : ''}>Exam — feedback at the end</option>
          </select>
        </div>
        <div class="field"><label for="quizMinutes">Exam time per question</label>
          <select id="quizMinutes">
            ${[1, 1.5, 2, 3].map(n => `<option value="${n}" ${n === quizSetup.minutesPerQuestion ? 'selected' : ''}>${n} min</option>`).join('')}
          </select>
        </div>
      </div>
      <p class="hint" style="margin-bottom:1rem">${pool.length} questions available. Multiple-choice options are shuffled, and calculation questions draw a random numeric variant.</p>
      <button class="btn btn-primary btn-lg btn-block" data-action="start-quiz" ${pool.length ? '' : 'disabled'}>Start ${quizSetup.mode === 'exam' ? 'exam' : 'quiz'}</button>
    </section>
  </div>`;
}

function prepareQuizQuestion(q) {
  let out = q;
  if (q.type === 'mcq' && Array.isArray(q.options)) {
    const pairs = q.options.map((text, i) => ({ text, correct: i === q.answer }));
    const shuffled = shuffle(pairs);
    out = { ...out, options: shuffled.map(p => p.text), answer: shuffled.findIndex(p => p.correct) };
  }
  const variants = window.NUMERIC_VARIANTS && window.NUMERIC_VARIANTS[q.id];
  if (q.type === 'numeric' && Array.isArray(variants) && variants.length) {
    const v = variants[Math.floor(Math.random() * variants.length)];
    out = {
      ...out,
      question: v.question || q.question,
      numeric: { ...(q.numeric || {}), ...(v.numeric || {}) },
      unit: v.unit || (v.numeric && v.numeric.unit) || out.unit || (out.numeric && out.numeric.unit),
      explanation: v.explanation || q.explanation,
      source: v.source || q.source,
    };
  }
  return out;
}

function numericUnit(q) {
  return (q && q.unit) || (q && q.numeric && q.numeric.unit) || '';
}

function startQuiz(opts = {}) {
  const sel = quizSetup.lectures;
  let pool;
  if (Array.isArray(opts.ids)) {
    pool = opts.ids.map(id => quizById[id]).filter(Boolean);
  } else {
    pool = DB.quiz.filter(q => (!sel || !sel.length || sel.includes(q.lecture)) && (quizSetup.type === 'mixed' || q.type === quizSetup.type));
  }
  const picked = opts.ids ? pool : shuffle(pool).slice(0, quizSetup.count);
  const qs = picked.map(prepareQuizQuestion);
  if (!qs.length) { toast('No questions in that selection.'); return; }
  const mode = opts.mode || quizSetup.mode;
  const minutes = Number(quizSetup.minutesPerQuestion) || 1.5;
  quiz = {
    questions: qs,
    index: 0,
    selected: null,
    checked: false,
    answers: [],
    started: now(),
    recorded: false,
    mode,
    responses: {},
    flags: new Set(),
    submitted: false,
    timePerQuestion: minutes,
    examEndsAt: mode === 'exam' ? now() + qs.length * minutes * MIN : null,
    examTimerId: null,
  };
  navigate('quiz');
}

function quizQuestionView() {
  if (quiz.mode === 'exam' && !quiz.submitted) return examQuestionView();
  const q = quiz.questions[quiz.index];
  const pct = Math.round(100 * quiz.index / quiz.questions.length);
  let body = '';
  if (q.type === 'numeric') {
    body = `<div class="numeric-box">
      <input id="quizNumeric" type="text" inputmode="decimal" placeholder="Your answer" autocomplete="off" ${quiz.checked ? 'disabled' : ''}>
      ${numericUnit(q) ? `<span class="badge">${esc(numericUnit(q))}</span>` : ''}
      ${quiz.checked ? '' : '<button class="btn btn-primary" data-action="quiz-submit">Submit</button>'}
    </div>`;
  } else {
    body = `<div class="quiz-options">${q.options.map((o, i) => {
      let cls = 'quiz-option';
      if (quiz.checked) {
        if (i === q.answer) cls += ' correct';
        else if (i === quiz.selected) cls += ' wrong';
      } else if (i === quiz.selected) cls += ' selected';
      return `<button type="button" class="${cls}" data-action="quiz-select" data-index="${i}" ${quiz.checked ? 'disabled' : ''}><span class="qo-key">${'ABCDEFGH'[i]}</span><span class="qo-text">${o}</span></button>`;
    }).join('')}</div>`;
  }
  const actions = quiz.checked
    ? `<div class="row" style="margin-top:1rem"><button class="btn btn-primary" data-action="quiz-next">${quiz.index + 1 >= quiz.questions.length ? 'See results' : 'Next question'}</button></div>`
    : (q.type === 'numeric' ? '' : `<div class="row" style="margin-top:1rem"><button class="btn btn-primary" data-action="quiz-submit" ${quiz.selected === null ? 'disabled' : ''}>Submit</button></div>`);

  return `<div class="quiz-shell">
    <div class="study-top"><button class="btn btn-sm btn-ghost" data-action="quit-quiz">← End</button><div class="study-progress"><div class="progress"><span style="width:${pct}%"></span></div></div><span class="badge">${quiz.index + 1} / ${quiz.questions.length}</span></div>
    <div class="panel pad-lg">
      <div class="fc-meta"><span class="badge accent">${esc(q.lecture)}</span><span class="badge">${q.type === 'numeric' ? 'Calculation' : 'Multiple choice'}</span>${sourceTag(q)}</div>
      <div class="quiz-question">${q.question}</div>
      ${body}
      ${quiz.checked ? `<div class="explanation"><strong>${quiz.lastCorrect ? 'Correct.' : 'Not quite.'}</strong> ${q.explanation || ''}</div>` : ''}
      ${actions}
    </div>
  </div>`;
}

function numericCorrect(q, given) {
  const target = q && q.numeric ? q.numeric.value : NaN;
  const tol = q && q.numeric && q.numeric.tolerance != null
    ? q.numeric.tolerance
    : Math.max(Math.abs(target || 0) * 0.01, 1e-9);
  return Number.isFinite(given) && Number.isFinite(target) && Math.abs(given - target) <= tol;
}

let examTimerId = null;

function examResponseAnswered(v) {
  return v !== undefined && v !== null && String(v).trim() !== '';
}

function examNavHtml() {
  return '<div class="exam-nav"><div class="row-between" style="margin-bottom:.45rem"><span class="tiny muted">Question navigator</span><span class="hint">Grey = unanswered · amber bar = flagged</span></div><div class="exam-nav-grid">' +
    quiz.questions.map((q, i) => {
      const cls = 'exam-nav-btn' +
        (quiz.index === i ? ' current' : '') +
        (examResponseAnswered(quiz.responses[i]) ? ' answered' : '') +
        (quiz.flags.has(i) ? ' flagged' : '');
      return '<button class="' + cls + '" data-action="quiz-exam-goto" data-index="' + i + '" title="Question ' + (i + 1) + '">' + (i + 1) + '</button>';
    }).join('') + '</div></div>';
}

function examQuestionView() {
  const q = quiz.questions[quiz.index];
  const total = quiz.questions.length;
  const pct = Math.round(100 * quiz.index / total);
  const given = quiz.responses[quiz.index];
  const flagged = quiz.flags.has(quiz.index);
  let body = '';
  if (q.type === 'numeric') {
    body = `<div class="numeric-box">
      <input id="quizNumeric" type="text" inputmode="decimal" placeholder="Your answer" autocomplete="off" value="${given === undefined ? '' : esc(String(given))}">
      ${numericUnit(q) ? `<span class="badge">${esc(numericUnit(q))}</span>` : ''}
    </div>`;
  } else {
    body = `<div class="quiz-options">${q.options.map((o, i) => {
      return `<button type="button" class="quiz-option ${given === i ? 'selected' : ''}" data-action="quiz-select" data-index="${i}"><span class="qo-key">${'ABCDEFGH'[i]}</span><span class="qo-text">${o}</span></button>`;
    }).join('')}</div>`;
  }
  const isLast = quiz.index + 1 >= total;
  return `<div class="quiz-shell">
    <div class="study-top"><button class="btn btn-sm btn-ghost" data-action="quit-quiz">← End</button><div class="study-progress"><div class="progress"><span style="width:${pct}%"></span></div></div><span class="badge">${quiz.index + 1} / ${total}</span></div>
    <div class="exam-toolbar"><span class="badge warn">Exam</span><span class="badge">${Object.values(quiz.responses).filter(examResponseAnswered).length}/${total} answered</span><span class="timer" id="examTimer">--:--</span></div>
    <div class="exam-note">Feedback and explanations are hidden until you submit. You can flag questions, jump around with the navigator, and change answers.</div>
    <div class="panel pad-lg">
      <div class="fc-meta"><span class="badge accent">${esc(q.lecture)}</span><span class="badge">${q.type === 'numeric' ? 'Calculation' : 'Multiple choice'}</span>${sourceTag(q)}<button class="btn btn-sm quiz-flag ${flagged ? 'on' : ''}" data-action="quiz-exam-flag">${flagged ? '⚑ Flagged' : '⚐ Flag'}</button></div>
      <div class="quiz-question">${q.question}</div>
      ${body}
      <div class="exam-actions">
        <button class="btn" data-action="quiz-exam-prev" ${quiz.index === 0 ? 'disabled' : ''}>← Previous</button>
        ${isLast ? '' : '<button class="btn btn-primary" data-action="quiz-exam-next">Next →</button>'}
        <span class="spacer"></span>
        <button class="btn btn-primary" data-action="quiz-exam-submit">Submit exam</button>
      </div>
      ${examNavHtml()}
    </div>
  </div>`;
}

function saveExamNumeric() {
  if (!quiz || quiz.mode !== 'exam' || quiz.submitted) return;
  const q = quiz.questions[quiz.index];
  if (q && q.type === 'numeric') {
    const inp = $('#quizNumeric');
    if (inp) quiz.responses[quiz.index] = inp.value;
  }
}

function examGoto(index) {
  if (!quiz || quiz.mode !== 'exam' || quiz.submitted) return;
  saveExamNumeric();
  quiz.index = clamp(index, 0, quiz.questions.length - 1);
  render();
}

function submitExam(auto) {
  if (!quiz || quiz.mode !== 'exam' || quiz.submitted) return;
  saveExamNumeric();
  stopExamTimer();
  quiz.answers = quiz.questions.map((q, i) => {
    const given = quiz.responses[i];
    const correct = q.type === 'numeric'
      ? numericCorrect(q, parseFloat(String(given === undefined ? '' : given).replace(',', '.')))
      : given === q.answer;
    return { id: q.id, correct, given };
  });
  quiz.answers.forEach((a, i) => {
    const q = quiz.questions[i];
    recordMistake('quiz', q.id, q.lecture, !a.correct);
    if (window.Gamify) Gamify.onQuizAnswer(q, a.correct);
  });
  quiz.submitted = true;
  quiz.checked = true;
  quiz.timeUsed = Math.max(0, Math.round((now() - quiz.started) / 1000));
  if (auto) toast('Time is up — exam submitted.');
  render();
}

function startExamTimer() {
  stopExamTimer();
  if (!quiz || quiz.mode !== 'exam' || quiz.submitted || !quiz.examEndsAt) return;
  const tick = () => {
    const el = $('#examTimer');
    if (!el || !quiz || quiz.mode !== 'exam') return;
    const left = Math.max(0, Math.ceil((quiz.examEndsAt - Date.now()) / 1000));
    el.textContent = fmtTime(left);
    el.classList.toggle('over', left <= 60);
    if (left <= 0) {
      stopExamTimer();
      submitExam(true);
    }
  };
  tick();
  examTimerId = setInterval(tick, 250);
}

function stopExamTimer() {
  if (examTimerId) { clearInterval(examTimerId); examTimerId = null; }
}

function submitQuiz() {
  if (!quiz || quiz.checked) return;
  const q = quiz.questions[quiz.index];
  let correct = false;
  let given = null;
  if (q.type === 'numeric') {
    const inp = $('#quizNumeric');
    const raw = inp ? inp.value.replace(',', '.').trim() : '';
    given = parseFloat(raw);
    correct = numericCorrect(q, given);
  } else {
    given = quiz.selected;
    correct = given === q.answer;
  }
  quiz.checked = true;
  quiz.lastCorrect = correct;
  quiz.answers.push({ id: q.id, correct, given });
  recordMistake('quiz', q.id, q.lecture, !correct);
  if (window.Gamify) Gamify.onQuizAnswer(q, correct);
  render();
}

function nextQuiz() {
  quiz.index++;
  quiz.selected = null;
  quiz.checked = false;
  quiz.lastCorrect = null;
  render();
}

function quizSummaryView() {
  const total = quiz.answers.length;
  const correct = quiz.answers.filter(a => a.correct).length;
  const pct = total ? Math.round(100 * correct / total) : 0;
  const isExam = quiz.mode === 'exam';
  const answered = quiz.questions.map((q, i) => ({ q, a: quiz.answers[i] || { correct: false, given: undefined } }));
  const wrong = answered.filter(x => !x.a.correct);
  if (!quiz.recorded) {
    store.stats.quizzes.unshift({ date: now(), total, correct, pct, mode: quiz.mode });
    store.stats.quizzes = store.stats.quizzes.slice(0, 60);
    save();
    quiz.recorded = true;
    if (window.Gamify) Gamify.onQuizComplete(quiz);
  }
  const reviewList = isExam ? answered : wrong;
  const title = isExam ? 'Exam complete' : 'Quiz complete';
  const timeLine = isExam && quiz.timeUsed != null ? ` · ${fmtTime(quiz.timeUsed)} used` : '';
  return `<div class="quiz-shell">
    <div class="panel pad-lg">
      <div class="center"><div class="big-score">${pct}%</div><h2 style="margin-top:.4rem">${title}</h2><p class="muted">${correct} of ${total} correct${timeLine}</p></div>
      ${reviewList.length ? `<h3 style="margin-top:1.2rem">${isExam ? 'Review all questions' : 'Review these'}</h3><div class="review-list">${reviewList.map(({ q, a }) => `<div class="review-item ${a.correct ? 'correct' : 'wrong'}">
        <div class="review-head"><span class="badge ${a.correct ? 'good' : 'bad'}">${a.correct ? 'Correct' : 'Wrong'}</span><span class="badge">${esc(q.lecture)}</span>${q.type === 'numeric' ? `<span class="badge">Your answer: ${esc(a.given === undefined || a.given === '' ? '—' : String(a.given))}${numericUnit(q) ? ' ' + esc(numericUnit(q)) : ''}</span>` : ''}${sourceTag(q)}</div>
        <div class="review-q">${q.question}</div>
        ${!a.correct && q.type !== 'numeric' && Array.isArray(q.options) ? `<div class="review-answer">Correct answer: <span class="good">${q.options[q.answer] || ''}</span></div>` : ''}
        ${!a.correct && q.type === 'numeric' ? `<div class="review-answer">Correct answer: <span class="good">${esc(String(q.numeric.value))}${numericUnit(q) ? ' ' + esc(numericUnit(q)) : ''}</span></div>` : ''}
        <div class="review-explain">${q.explanation || ''}</div>
      </div>`).join('')}</div>` : '<p class="center muted" style="margin-top:1rem">Perfect score. Move to the project defense.</p>'}
      <div class="row" style="justify-content:center;margin-top:1.2rem">
        <button class="btn btn-primary" data-action="restart-quiz">New quiz</button>
        <button class="btn" data-action="nav" data-route="defense">Project defense</button>
        <button class="btn" data-action="nav" data-route="dashboard">Dashboard</button>
      </div>
    </div>
  </div>`;
}

/* ---------------- oral ---------------- */

let oral = null;
let oralSetup = { lectures: null, count: 6, projectOnly: false };

function viewOral() {
  if (!oral) return oralSetupView();
  if (oral.index >= oral.questions.length) return oralSummaryView();
  return oralQuestionView();
}

function oralSetupView() {
  const sel = oralSetup.lectures;
  const pool = DB.oral.filter(o => (!sel || !sel.length || sel.includes(o.lecture)) && (!oralSetup.projectOnly || o.projectLink));
  return `<div class="oral-shell stack">
    <section class="panel pad-lg">
      <div class="panel-head"><div><h1 style="margin:0">Mock oral exam</h1><div class="panel-sub">A question, a timer, then the model answer and a rubric. Speak your answer out loud before revealing.</div></div></div>
      <h3>Lecture filter</h3>
      <div class="row" style="margin-bottom:1rem">${lectureChips(sel, 'oral-filter')}</div>
      <div class="grid grid-2">
        <div class="field"><label for="oralCount">Questions</label>
          <select id="oralCount">${[4, 6, 8, 10, 12].map(n => `<option value="${n}" ${n === oralSetup.count ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Focus</label>
          <label class="row" style="gap:.5rem;font-weight:600"><input type="checkbox" id="projectOnly" ${oralSetup.projectOnly ? 'checked' : ''}> Project-linked questions only</label>
        </div>
      </div>
      <p class="hint" style="margin-bottom:1rem">${pool.length} questions available. A 10–15 minute Q&amp;A is roughly 6–10 questions.</p>
      <button class="btn btn-primary btn-lg btn-block" data-action="start-oral" ${pool.length ? '' : 'disabled'}>Start mock oral</button>
    </section>
    <section class="panel">
      <h3>How to answer</h3>
      <ol style="font-size:.9rem;color:var(--muted);margin:0;padding-left:1.2em">
        <li><strong>Define</strong> the concept in one sentence.</li>
        <li><strong>Explain</strong> the mechanism or equation.</li>
        <li><strong>Connect</strong> it to your ball-on-plate project.</li>
        <li><strong>Mention</strong> one limitation or trade-off.</li>
      </ol>
    </section>
  </div>`;
}

function startOral(opts = {}) {
  const sel = oralSetup.lectures;
  const pool = Array.isArray(opts.ids)
    ? opts.ids.map(id => oralById[id]).filter(Boolean)
    : DB.oral.filter(o => (!sel || !sel.length || sel.includes(o.lecture)) && (!oralSetup.projectOnly || o.projectLink));
  const qs = opts.ids ? pool : shuffle(pool).slice(0, oralSetup.count);
  if (!qs.length) { toast('No questions in that selection.'); return; }
  oral = { questions: qs, index: 0, results: [], started: now(), revealed: false, elapsed: 0, timerId: null, timerStart: 0, recorded: false };
  navigate('oral');
}

function startOralTimer() {
  stopOralTimer();
  if (!oral || oral.revealed || oral.index >= oral.questions.length) return;
  oral.timerStart = Date.now() - (oral.elapsed || 0) * 1000;
  oral.timerId = setInterval(() => {
    const el = $('#oralTimer');
    if (!el) return;
    const sec = Math.floor((Date.now() - oral.timerStart) / 1000);
    oral.elapsed = sec;
    el.textContent = fmtTime(sec);
    const q = oral.questions[oral.index];
    el.classList.toggle('over', sec > (q.time || 90));
  }, 250);
}

function stopOralTimer() {
  if (oral && oral.timerId) { clearInterval(oral.timerId); oral.timerId = null; }
}

function oralQuestionView() {
  const q = oral.questions[oral.index];
  const pct = Math.round(100 * oral.index / oral.questions.length);
  const lec = lectureById[q.lecture];
  let body = '';
  if (!oral.revealed) {
    body = `<div class="row" style="margin-top:1.2rem"><button class="btn btn-primary btn-lg" data-action="oral-reveal">Reveal model answer</button><span class="hint">Aim for ${Math.round((q.time || 90) / 60 * 10) / 10} min</span></div>`;
  } else {
    body = `<div class="model-answer">
      <div class="ma-label">Model answer</div>
      <div>${q.modelAnswer}</div>
      ${q.rubric && q.rubric.length ? `<div style="margin-top:.9rem"><div class="ma-label">Rubric — tick what you said</div><ul class="rubric">${q.rubric.map((r, i) => `<li><input type="checkbox" id="orub-${i}"><label for="orub-${i}">${r}</label></li>`).join('')}</ul></div>` : ''}
      ${q.followups && q.followups.length ? `<div style="margin-top:1rem"><div class="ma-label">Likely follow-ups</div>${q.followups.map(f => `<details class="followup"><summary>${f.q}</summary><div class="fu-body">${f.a}</div></details>`).join('')}</div>` : ''}
    </div>
    <div class="fc-actions"><div class="grade-row">
      <button class="grade-btn g0" data-action="oral-grade" data-grade="0">Missed<small>0</small></button>
      <button class="grade-btn g1" data-action="oral-grade" data-grade="1">Weak<small>1</small></button>
      <button class="grade-btn g2" data-action="oral-grade" data-grade="2">Good<small>2</small></button>
      <button class="grade-btn g3" data-action="oral-grade" data-grade="3">Excellent<small>3</small></button>
    </div></div>`;
  }
  return `<div class="oral-shell">
    <div class="study-top"><button class="btn btn-sm btn-ghost" data-action="quit-oral">← End</button><div class="study-progress"><div class="progress"><span style="width:${pct}%"></span></div></div><span class="badge">${oral.index + 1} / ${oral.questions.length}</span></div>
    <div class="oral-card">
      <div class="oral-meta"><span class="badge accent">${esc(q.lecture)} · ${esc(lec ? (lec.short || lec.title) : '')}</span>${q.topic ? `<span class="badge">${esc(q.topic)}</span>` : ''}${q.projectLink ? '<span class="badge gold">Project</span>' : ''}${q.difficulty ? `<span class="badge ${q.difficulty === 3 ? 'bad' : q.difficulty === 2 ? 'warn' : 'good'}">${'●'.repeat(q.difficulty)}</span>` : ''}${sourceTag(q)}<span class="spacer"></span><span class="timer" id="oralTimer">${fmtTime(oral.elapsed || 0)}</span></div>
      <div class="oral-q">${q.question}</div>
      ${body}
    </div>
  </div>`;
}

function revealOral() {
  if (!oral) return;
  stopOralTimer();
  oral.revealed = true;
  render();
}

function gradeOral(grade) {
  if (!oral) return;
  const q = oral.questions[oral.index];
  const rub = $$('input[id^="orub-"]').filter(x => x.checked).length;
  oral.results.push({ id: q.id, grade, time: oral.elapsed || 0, rubric: rub });
  oral.index++;
  oral.revealed = false;
  oral.elapsed = 0;
  recordMistake('oral', q.id, q.lecture, grade <= 1);
  if (window.Gamify) Gamify.onOralAnswer(q, grade);
  render();
}

function oralSummaryView() {
  const total = oral.results.length;
  const avg = total ? oral.results.reduce((a, r) => a + r.grade, 0) / total : 0;
  const pct = Math.round(100 * avg / 3);
  const time = oral.results.reduce((a, r) => a + r.time, 0);
  if (!oral.recorded) {
    store.stats.orals.unshift({ date: now(), total, pct, time });
    store.stats.orals = store.stats.orals.slice(0, 60);
    save();
    oral.recorded = true;
    if (window.Gamify) Gamify.onOralComplete(oral);
  }
  return `<div class="oral-shell">
    <div class="panel pad-lg">
      <div class="center"><div class="big-score">${pct}%</div><h2 style="margin-top:.4rem">Mock oral complete</h2><p class="muted">${total} questions · ${fmtTime(time)} speaking time · average ${avg.toFixed(1)}/3</p></div>
      <div class="grid grid-3" style="margin:1.2rem 0">
        <div class="stat good"><div class="k">${oral.results.filter(r => r.grade >= 2).length}</div><div class="l">Good or better</div></div>
        <div class="stat warn"><div class="k">${oral.results.filter(r => r.grade === 1).length}</div><div class="l">Weak</div></div>
        <div class="stat bad"><div class="k">${oral.results.filter(r => r.grade === 0).length}</div><div class="l">Missed</div></div>
      </div>
      <div class="row" style="justify-content:center"><button class="btn btn-primary" data-action="restart-oral">New mock oral</button><button class="btn" data-action="nav" data-route="progress">Progress</button><button class="btn" data-action="nav" data-route="dashboard">Dashboard</button></div>
    </div>
  </div>`;
}

/* ---------------- project defense ---------------- */

let defense = null;
let defenseSetup = { count: 6, category: 'all', record: false };
let defenseMedia = null;

function defenseCategories() {
  return Array.from(new Set(DB.defense.map(d => d.category).filter(Boolean)));
}

function canRecordAudio() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

function viewDefense() {
  if (!defense) return defenseSetupView();
  if (defense.index >= defense.questions.length) return defenseSummaryView();
  return defenseQuestionView();
}

function defenseSetupView() {
  const cats = defenseCategories();
  const pool = DB.defense.filter(d => defenseSetup.category === 'all' || d.category === defenseSetup.category);
  return `<div class="defense-shell">
    <section class="panel pad-lg">
      <div class="panel-head"><div><h1 style="margin:0">Project defense</h1><div class="panel-sub">Rehearse the individual Q&amp;A: project decisions, model, controller, estimator, results and trade-offs. Speak the answer, then reveal the model answer and rubric.</div></div><span class="badge gold">${DB.defense.length} questions</span></div>
      <h3>Focus</h3>
      <div class="row" style="margin-bottom:1rem">
        <button class="chip ${defenseSetup.category === 'all' ? 'active' : ''}" data-action="defense-category" data-category="all">All categories</button>
        ${cats.map(c => `<button class="chip ${defenseSetup.category === c ? 'active' : ''}" data-action="defense-category" data-category="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
      <div class="grid grid-2">
        <div class="field"><label for="defenseCount">Questions</label>
          <select id="defenseCount">${[4, 6, 8, 10, 12].map(n => `<option value="${n}" ${n === defenseSetup.count ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </div>
        <div class="field"><label>Recording</label>
          <label class="row" style="gap:.5rem;font-weight:600"><input type="checkbox" id="defenseRecord" ${defenseSetup.record ? 'checked' : ''} ${canRecordAudio() ? '' : 'disabled'}> Record answers locally${canRecordAudio() ? '' : ' (not supported here)'}</label>
        </div>
      </div>
      <p class="hint" style="margin-bottom:1rem">${pool.length} questions available in this focus. A real Q&amp;A is 10–15 minutes, so 6–8 questions is realistic.</p>
      <button class="btn btn-primary btn-lg btn-block" data-action="start-defense" ${pool.length ? '' : 'disabled'}>Start project defense</button>
    </section>
    <section class="panel">
      <h3>Structure a strong answer</h3>
      <ol style="font-size:.9rem;color:var(--muted);margin:0;padding-left:1.2em">
        <li><strong>Decision</strong> — what you chose and the alternative.</li>
        <li><strong>Reason</strong> — the model, equation or constraint behind it.</li>
        <li><strong>Result</strong> — what happened in simulation or on hardware.</li>
        <li><strong>Limitation</strong> — what you would improve next.</li>
      </ol>
    </section>
  </div>`;
}

function startDefense(opts = {}) {
  const pool = Array.isArray(opts.ids)
    ? opts.ids.map(id => defenseById[id]).filter(Boolean)
    : DB.defense.filter(d => defenseSetup.category === 'all' || d.category === defenseSetup.category);
  const qs = opts.ids ? pool : shuffle(pool).slice(0, defenseSetup.count);
  if (!qs.length) { toast('No defense questions in that selection.'); return; }
  disposeDefense();
  defense = {
    questions: qs,
    index: 0,
    results: [],
    started: now(),
    revealed: false,
    elapsed: 0,
    timerId: null,
    timerStart: 0,
    recorded: false,
    recording: false,
    recordings: {},
    record: defenseSetup.record,
  };
  navigate('defense');
  if (defense.record) setTimeout(() => { if (defense && defense.record && !defense.revealed && canRecordAudio()) startDefenseRecording(); }, 250);
}

function startDefenseTimer() {
  stopDefenseTimer();
  if (!defense || defense.revealed || defense.index >= defense.questions.length) return;
  const q = defense.questions[defense.index];
  const limit = Number(q.time) || 120;
  defense.timerStart = Date.now() - (defense.elapsed || 0) * 1000;
  defense.timerId = setInterval(() => {
    if (!defense || defense.revealed || defense.index >= defense.questions.length) return;
    const el = $('#defenseTimer');
    if (!el) return;
    const sec = Math.floor((Date.now() - defense.timerStart) / 1000);
    defense.elapsed = sec;
    const left = Math.max(0, limit - sec);
    el.textContent = fmtTime(left);
    el.classList.toggle('over', left <= 15);
    if (left <= 0) {
      stopDefenseTimer();
      if (defenseMedia) stopDefenseRecording(false);
      defense.revealed = true;
      render();
    }
  }, 250);
}

function stopDefenseTimer() {
  if (defense && defense.timerId) { clearInterval(defense.timerId); defense.timerId = null; }
}

async function startDefenseRecording() {
  if (!defense || defense.revealed) return;
  if (defenseMedia || defense.recording) return;
  if (!canRecordAudio()) { toast('Audio recording is not supported in this browser.'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const media = { stream, recorder, chunks: [], discard: false };
    defenseMedia = media;
    recorder.ondataavailable = e => { if (e.data && e.data.size) media.chunks.push(e.data); };
    recorder.onstop = () => {
      const blob = new Blob(media.chunks, { type: media.recorder.mimeType || 'audio/webm' });
      if (defense) {
        defense.recording = false;
        if (!media.discard) {
          if (defense.recordings[defense.index]) URL.revokeObjectURL(defense.recordings[defense.index]);
          defense.recordings[defense.index] = URL.createObjectURL(blob);
        }
        render();
      }
      if (media.stream) media.stream.getTracks().forEach(t => t.stop());
      if (defenseMedia === media) defenseMedia = null;
    };
    recorder.start();
    defense.recording = true;
    render();
  } catch (e) {
    defense.recording = false;
    toast('Microphone permission was denied or unavailable.');
    render();
  }
}

function stopDefenseRecording(discard) {
  if (!defenseMedia) {
    if (defense) defense.recording = false;
    return;
  }
  defenseMedia.discard = !!discard;
  try { defenseMedia.recorder.stop(); } catch (e) { /* already stopped */ }
}

function disposeDefense() {
  stopDefenseTimer();
  if (defenseMedia) stopDefenseRecording(true);
  if (defense && defense.recordings) {
    Object.values(defense.recordings).forEach(url => { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } });
  }
  defense = null;
}

function defenseQuestionView() {
  const q = defense.questions[defense.index];
  const pct = Math.round(100 * defense.index / defense.questions.length);
  const lec = lectureById[q.lecture];
  const recordingUrl = defense.recordings[defense.index];
  let body;
  if (!defense.revealed) {
    body = `<div class="record-panel">
      <span class="rec-dot ${defense.recording ? 'live' : ''}"></span>
      <span class="record-status">${defense.recording ? 'Recording… speak your full answer.' : (recordingUrl ? 'A recording is saved for this question.' : 'Optional: record yourself and listen back.')}</span>
      <span class="spacer"></span>
      ${canRecordAudio()
        ? (defense.recording
          ? '<button class="btn btn-sm btn-danger" data-action="defense-stop-record">Stop recording</button>'
          : `<button class="btn btn-sm" data-action="defense-start-record">${recordingUrl ? 'Re-record' : 'Record answer'}</button>`)
        : '<span class="hint">Recording not supported here.</span>'}
    </div>
    <p class="defense-tip" style="margin-top:.7rem">Aim for about ${Math.round((q.time || 120) / 60 * 10) / 10} minutes. Answer out loud before revealing anything.</p>
    <div class="row" style="margin-top:1rem"><button class="btn btn-primary btn-lg" data-action="defense-reveal">Reveal model answer</button></div>`;
  } else {
    body = `<div class="model-answer">
      <div class="ma-label">Model answer</div>
      <div>${q.modelAnswer}</div>
      ${q.rubric && q.rubric.length ? `<div class="defense-rubric"><div class="ma-label">Rubric — tick what you actually said</div><ul class="rubric">${q.rubric.map((r, i) => `<li><input type="checkbox" id="drub-${i}"><label for="drub-${i}">${r}</label></li>`).join('')}</ul></div>` : ''}
      ${q.followups && q.followups.length ? `<div style="margin-top:1rem"><div class="ma-label">Likely follow-ups</div>${q.followups.map(f => `<details class="followup"><summary>${f.q}</summary><div class="fu-body">${f.a}</div></details>`).join('')}</div>` : ''}
      ${recordingUrl ? `<div class="audio-box"><div class="ma-label">Your answer</div><audio controls src="${recordingUrl}"></audio></div>` : ''}
    </div>
    <div class="fc-actions"><div class="grade-row">
      <button class="grade-btn g0" data-action="defense-grade" data-grade="0">Missed<small>0</small></button>
      <button class="grade-btn g1" data-action="defense-grade" data-grade="1">Weak<small>1</small></button>
      <button class="grade-btn g2" data-action="defense-grade" data-grade="2">Good<small>2</small></button>
      <button class="grade-btn g3" data-action="defense-grade" data-grade="3">Excellent<small>3</small></button>
    </div></div>`;
  }
  return `<div class="defense-shell">
    <div class="study-top"><button class="btn btn-sm btn-ghost" data-action="quit-defense">← End</button><div class="study-progress"><div class="progress"><span style="width:${pct}%"></span></div></div><span class="badge">${defense.index + 1} / ${defense.questions.length}</span></div>
    <div class="defense-card">
      <div class="defense-meta"><span class="badge gold">Project defense</span><span class="badge accent">${esc(q.lecture)} · ${esc(lec ? (lec.short || lec.title) : '')}</span><span class="badge">${esc(q.category || 'Project')}</span>${q.difficulty ? `<span class="badge ${q.difficulty === 3 ? 'bad' : q.difficulty === 2 ? 'warn' : 'good'}">${'●'.repeat(q.difficulty)}</span>` : ''}<span class="spacer"></span><span class="timer" id="defenseTimer">${fmtTime(Math.max(0, (q.time || 120) - (defense.elapsed || 0)))}</span></div>
      <div class="defense-q">${q.question}</div>
      ${body}
    </div>
  </div>`;
}

function revealDefense() {
  if (!defense) return;
  stopDefenseTimer();
  if (defenseMedia) stopDefenseRecording(false);
  defense.revealed = true;
  render();
}

function gradeDefense(grade) {
  if (!defense) return;
  const q = defense.questions[defense.index];
  const rub = $$('input[id^="drub-"]').filter(x => x.checked).length;
  defense.results.push({ id: q.id, grade, time: defense.elapsed || 0, rubric: rub, recorded: !!defense.recordings[defense.index] });
  recordMistake('defense', q.id, q.lecture, grade <= 1);
  if (window.Gamify) Gamify.onOralAnswer(q, grade);
  defense.index++;
  defense.revealed = false;
  defense.elapsed = 0;
  stopDefenseTimer();
  render();
  if (defense.record) setTimeout(() => { if (defense && defense.record && !defense.revealed && canRecordAudio()) startDefenseRecording(); }, 250);
}

function defenseSummaryView() {
  const total = defense.results.length;
  const avg = total ? defense.results.reduce((a, r) => a + r.grade, 0) / total : 0;
  const pct = Math.round(100 * avg / 3);
  const time = defense.results.reduce((a, r) => a + r.time, 0);
  const recorded = defense.results.filter(r => r.recorded).length;
  if (!defense.recorded) {
    store.stats.defenses.unshift({ date: now(), total, pct, time, recorded });
    store.stats.defenses = store.stats.defenses.slice(0, 60);
    save();
    defense.recorded = true;
    if (window.Gamify) Gamify.onOralComplete(defense);
  }
  return `<div class="defense-shell">
    <div class="panel pad-lg">
      <div class="center"><div class="big-score">${pct}%</div><h2 style="margin-top:.4rem">Project defense complete</h2><p class="muted">${total} questions · ${fmtTime(time)} speaking time · average ${avg.toFixed(1)}/3${recorded ? ' · ' + recorded + ' recorded' : ''}</p></div>
      <div class="grid grid-3" style="margin:1.2rem 0">
        <div class="stat good"><div class="k">${defense.results.filter(r => r.grade >= 2).length}</div><div class="l">Good or better</div></div>
        <div class="stat warn"><div class="k">${defense.results.filter(r => r.grade === 1).length}</div><div class="l">Weak</div></div>
        <div class="stat bad"><div class="k">${defense.results.filter(r => r.grade === 0).length}</div><div class="l">Missed</div></div>
      </div>
      <div class="review-list">${defense.results.map(r => {
        const q = defenseById[r.id];
        return `<div class="review-item ${r.grade >= 2 ? 'correct' : 'wrong'}"><div class="review-head"><span class="badge ${r.grade >= 2 ? 'good' : r.grade === 1 ? 'warn' : 'bad'}">${r.grade}/3</span><span class="badge">${esc(q ? q.category : '')}</span><span class="badge">${fmtTime(r.time)}</span></div><div class="review-q">${q ? q.question : r.id}</div></div>`;
      }).join('')}</div>
      <div class="row" style="justify-content:center;margin-top:1.2rem"><button class="btn btn-primary" data-action="restart-defense">New defense</button><button class="btn" data-action="drill-smart">Drill mistakes</button><button class="btn" data-action="nav" data-route="dashboard">Dashboard</button></div>
    </div>
  </div>`;
}

/* ---------------- reference ---------------- */

let refLecture = DB.lectures[0] ? DB.lectures[0].id : null;
let refQuery = '';

function viewReference() {
  const search = `<div class="row" style="margin-bottom:1rem"><input class="text-input" id="refSearch" placeholder="Search all lectures, formulas, concepts…" value="${esc(refQuery)}" style="flex:1"><button class="btn" data-action="print">Print / PDF</button></div>`;
  return `<div class="stack">
    ${search}
    <div class="ref-layout">
      <aside class="ref-side">
        <div class="panel flat" style="padding:.6rem">
          <div class="ref-nav">
            ${DB.lectures.map(l => `<button class="${refLecture === l.id && !refQuery ? 'active' : ''}" data-action="ref-lecture" data-lecture="${l.id}"><span>${esc(l.id)} · ${esc(l.short || l.title)}</span><span class="badge">${(cardsByLecture[l.id] || []).length}</span></button>`).join('')}
          </div>
        </div>
      </aside>
      <main id="refMain">${refMainHtml()}</main>
    </div>
  </div>`;
}

function refMainHtml() {
  if (refQuery.trim()) return refSearchHtml(refQuery.trim());
  const l = lectureById[refLecture];
  if (!l) return '<div class="empty">No lecture selected.</div>';
  const cards = cardsByLecture[l.id] || [];
  return `<div class="stack">
    <section class="panel pad-lg">
      <div class="row" style="margin-bottom:.4rem"><span class="badge accent">Lecture ${esc(l.id)}</span><span class="badge">${cards.length} cards</span><span class="badge">${Math.round(lectureMastery(l.id) * 100)}% mastery</span></div>
      <h1 style="margin-bottom:.3rem">${esc(l.title)}</h1>
      <p class="lead muted">${esc(l.tagline || '')}</p>
      ${l.examFocus ? `<div class="explanation" style="margin-top:.6rem"><strong>Exam focus:</strong> ${l.examFocus}</div>` : ''}
      <div class="row" style="margin-top:1rem">
        <button class="btn btn-primary" data-action="start-study-lecture" data-lecture="${l.id}">Study this lecture</button>
        <button class="btn" data-action="start-quiz-lecture" data-lecture="${l.id}">Quiz this lecture</button>
        <button class="btn" data-action="start-oral-lecture" data-lecture="${l.id}">Oral questions</button>
      </div>
    </section>

    ${l.keyTakeaways && l.keyTakeaways.length ? `<section class="panel"><h2>Key takeaways</h2><ul>${l.keyTakeaways.map(x => `<li>${x}</li>`).join('')}</ul></section>` : ''}

    ${l.coverage && l.coverage.length ? `<section class="panel"><h2>Coverage map</h2><p class="panel-sub">Every slide block is mapped to the notes below.</p><div class="scroll-x"><table class="coverage">${l.coverage.map(c => `<tr><td>${esc(c.slides)}</td><td>${esc(c.topic)}</td></tr>`).join('')}</table></div></section>` : ''}

    ${(l.sections || []).map(s => `<section class="panel">
      <h2>${esc(s.title)}</h2>
      ${(s.concepts || []).map(c => `<div class="concept">
        <div class="c-term">${esc(c.term)} ${sourceTag({ ...c, lecture: l.id })}</div>
        <div class="c-def">${md(c.definition)}</div>
        ${c.formula ? `<div class="formula">${c.formula}</div>` : ''}
        ${c.why ? `<div class="c-why"><strong>Why it matters:</strong> ${md(c.why)}</div>` : ''}
        ${c.project ? `<div class="c-project"><strong>In your project:</strong> ${md(c.project)}</div>` : ''}
        ${c.pitfalls && c.pitfalls.length ? `<div class="c-pit"><strong>Watch out:</strong> ${c.pitfalls.map(p => esc(p)).join(' · ')}</div>` : ''}
      </div>`).join('')}
    </section>`).join('')}

    ${l.formulas && l.formulas.length ? `<section class="panel"><h2>Formula sheet</h2><div class="scroll-x"><table class="formula-table"><thead><tr><th>Name</th><th>Expression</th><th>Meaning / when to use</th></tr></thead><tbody>${l.formulas.map(f => `<tr><td><strong>${esc(f.name)}</strong></td><td>${formulaHtml(f.expr)}</td><td>${f.meaning || ''}${f.when ? `<br><span class="hint">${esc(f.when)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div></section>` : ''}

    ${l.cheatSheet && l.cheatSheet.length ? `<section class="panel"><h2>One-page cheat sheet</h2><div class="cheat">${l.cheatSheet.map(b => `<div class="cheat-block"><h4>${esc(b.heading)}</h4><ul>${b.points.map(p => `<li>${p}</li>`).join('')}</ul></div>`).join('')}</div></section>` : ''}
  </div>`;
}

function refSearchHtml(q) {
  const needle = q.toLowerCase();
  const hits = [];
  for (const l of DB.lectures) {
    for (const s of l.sections || []) {
      for (const c of s.concepts || []) {
        const hay = [c.term, c.definition, c.why, c.project].join(' ').toLowerCase();
        if (hay.includes(needle)) hits.push({ lecture: l, section: s, concept: c });
      }
    }
    for (const f of l.formulas || []) {
      if ([f.name, f.meaning, f.when].join(' ').toLowerCase().includes(needle)) hits.push({ lecture: l, formula: f });
    }
  }
  const cardHits = DB.cards.filter(c => [c.front, c.back, c.explanation].join(' ').toLowerCase().includes(needle)).slice(0, 30);
  if (!hits.length && !cardHits.length) return `<div class="empty"><div class="e-ico">🔍</div>No matches for “${esc(q)}”.</div>`;
  return `<div class="stack">
    ${hits.length ? `<section class="panel"><h2>Concepts &amp; formulas <span class="badge">${hits.length}</span></h2>${hits.map(h => `<div class="concept"><div class="c-term">${esc(h.concept ? h.concept.term : h.formula.name)} <span class="badge accent">${esc(h.lecture.id)}</span></div>${h.concept ? `<div class="c-def">${md(h.concept.definition)}</div>${h.concept.formula ? `<div class="formula">${h.concept.formula}</div>` : ''}` : `<div class="formula">${formulaHtml(h.formula.expr)}</div><div class="c-def">${md(h.formula.meaning)}</div>`}</div>`).join('')}</section>` : ''}
    ${cardHits.length ? `<section class="panel"><h2>Flashcards <span class="badge">${cardHits.length}</span></h2>${cardHits.map(c => `<div class="concept"><div class="c-term">${c.front} <span class="badge accent">${esc(c.lecture)}</span></div><div class="c-def">${c.back || ''}</div></div>`).join('')}</section>` : ''}
  </div>`;
}

/* ---------------- interactive lab ---------------- */

function labSlider(id, label, min, max, step, value, unit) {
  return `<div class="lab-control">
    <div class="lab-control-top"><label for="${id}">${esc(label)}</label><output id="${id}Out">${value}${unit ? ' ' + unit : ''}</output></div>
    <input id="${id}" data-lab data-unit="${esc(unit || '')}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
  </div>`;
}

function labVal(id, fallback) {
  const el = document.getElementById(id);
  const n = el ? parseFloat(el.value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function setNodeHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function labTheme() {
  const cs = getComputedStyle(document.documentElement);
  const get = name => cs.getPropertyValue(name).trim() || '#888';
  return {
    text: get('--text'), muted: get('--muted'), border: get('--border-soft'),
    accent: get('--accent'), accent2: get('--accent-2'), accent3: get('--accent-3'),
    good: get('--good'), warn: get('--warn'), bad: get('--bad'), gold: get('--gold'),
  };
}

function labCtx(id, height) {
  const c = document.getElementById(id);
  if (!c) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(260, c.clientWidth || 600);
  const h = height || 240;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  c.style.height = h + 'px';
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h, colors: labTheme() };
}

function labDrawPlot(id, series, opts = {}) {
  const g = labCtx(id, opts.height || 240);
  if (!g) return;
  const { ctx, w, h, colors } = g;
  const pad = { l: 46, r: 14, t: 14, b: 28 };
  let xs = [];
  let ys = [];
  for (const s of series) for (const p of s.points) { xs.push(p[0]); ys.push(p[1]); }
  if (!xs.length) return;
  let xMin = Number.isFinite(opts.xMin) ? opts.xMin : Math.min(...xs);
  let xMax = Number.isFinite(opts.xMax) ? opts.xMax : Math.max(...xs);
  let yMin = Number.isFinite(opts.yMin) ? opts.yMin : Math.min(...ys);
  let yMax = Number.isFinite(opts.yMax) ? opts.yMax : Math.max(...ys);
  if (Number.isFinite(opts.yMin)) yMin = opts.yMin;
  if (Number.isFinite(opts.yMax)) yMax = opts.yMax;
  if (xMax === xMin) xMax = xMin + 1;
  if (yMax === yMin) yMax = yMin + 1;
  const X = x => pad.l + (x - xMin) / (xMax - xMin) * (w - pad.l - pad.r);
  const Y = y => h - pad.b - (y - yMin) / (yMax - yMin) * (h - pad.t - pad.b);

  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = '11px system-ui, sans-serif';
  for (let i = 0; i <= 4; i++) {
    const yy = pad.t + (h - pad.t - pad.b) * i / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(w - pad.r, yy); ctx.stroke();
    const val = yMax - (yMax - yMin) * i / 4;
    ctx.textAlign = 'right';
    ctx.fillText(Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(2), pad.l - 6, yy + 3);
  }
  for (let i = 0; i <= 4; i++) {
    const xx = pad.l + (w - pad.l - pad.r) * i / 4;
    ctx.beginPath(); ctx.moveTo(xx, pad.t); ctx.lineTo(xx, h - pad.b); ctx.stroke();
  }
  if (yMin < 0 && yMax > 0) {
    ctx.strokeStyle = colors.muted;
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(w - pad.r, Y(0)); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (xMin < 0 && xMax > 0) {
    ctx.strokeStyle = colors.muted;
    ctx.globalAlpha = 0.55;
    ctx.beginPath(); ctx.moveTo(X(0), pad.t); ctx.lineTo(X(0), h - pad.b); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  for (const s of series) {
    if (!s.points.length) continue;
    ctx.beginPath();
    s.points.forEach((p, i) => {
      const px = X(p[0]);
      const py = Y(p[1]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = s.color || colors.accent;
    ctx.lineWidth = s.width || 2;
    ctx.setLineDash(s.dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'left';
  ctx.fillText(opts.xLabel || '', pad.l, h - 8);
  ctx.textAlign = 'right';
  ctx.fillText(opts.yLabel || '', w - pad.r, h - 8);
}

function labDrawPoleMap(id, poles, wn) {
  const g = labCtx(id, 220);
  if (!g) return;
  const { ctx, w, h, colors } = g;
  const pad = { l: 38, r: 14, t: 14, b: 26 };
  const reMin = Math.min(-3 * wn, Math.min(...poles.map(p => p.re)) - 0.5);
  const reMax = 0.5;
  const imMax = Math.max(1.2 * wn, Math.max(...poles.map(p => Math.abs(p.im))) * 1.2, 0.5);
  const X = re => pad.l + (re - reMin) / (reMax - reMin) * (w - pad.l - pad.r);
  const Y = im => h - pad.b - (im + imMax) / (2 * imMax) * (h - pad.t - pad.b);

  ctx.strokeStyle = colors.border;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = '11px system-ui, sans-serif';
  for (let i = 0; i <= 4; i++) {
    const xx = pad.l + (w - pad.l - pad.r) * i / 4;
    ctx.beginPath(); ctx.moveTo(xx, pad.t); ctx.lineTo(xx, h - pad.b); ctx.stroke();
  }
  for (let i = 0; i <= 4; i++) {
    const yy = pad.t + (h - pad.t - pad.b) * i / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(w - pad.r, yy); ctx.stroke();
  }
  ctx.strokeStyle = colors.muted;
  ctx.globalAlpha = 0.7;
  ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(w - pad.r, Y(0)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(X(0), pad.t); ctx.lineTo(X(0), h - pad.b); ctx.stroke();
  ctx.globalAlpha = 1;

  for (const p of poles) {
    ctx.beginPath();
    ctx.arc(X(p.re), Y(p.im), 5, 0, Math.PI * 2);
    ctx.fillStyle = p.re < 0 ? colors.good : colors.bad;
    ctx.fill();
    ctx.strokeStyle = colors.text;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'left';
  ctx.fillText('Re', w - 34, h - 8);
  ctx.fillText('Im', pad.l + 4, pad.t + 10);
}

function drawPid() {
  const Kp = labVal('pidKp', 4);
  const Ki = labVal('pidKi', 1);
  const Kd = labVal('pidKd', 0.6);
  const dt = 0.005;
  const T = 8;
  const N = Math.round(T / dt);
  let x = 0, v = 0, ix = 0, prevE = 0;
  const points = [];
  let maxY = 0;
  for (let i = 0; i < N; i++) {
    const e = 1 - x;
    ix = clamp(ix + e * dt, -2, 2);
    const de = (e - prevE) / dt;
    prevE = e;
    const u = clamp(Kp * e + Ki * ix + Kd * de, -80, 80);
    const a = u - 0.8 * v;
    v += a * dt;
    x += v * dt;
    x = clamp(x, -20, 20);
    v = clamp(v, -100, 100);
    points.push([i * dt, x]);
    if (x > maxY) maxY = x;
  }
  const tail = points.slice(-200);
  const finalY = tail.reduce((a, p) => a + p[1], 0) / (tail.length || 1);
  let settle = T;
  for (let i = points.length - 1; i >= 0; i--) {
    if (Math.abs(points[i][1] - 1) > 0.02) { settle = Math.min(T, points[i][0] + dt); break; }
    if (i === 0) settle = 0;
  }
  const overshoot = Math.max(0, (maxY - 1) * 100);
  labDrawPlot('labPidCanvas', [
    { points: [[0, 1], [T, 1]], color: labTheme().muted, width: 1.5, dash: [6, 4] },
    { points, color: labTheme().accent, width: 2.4 },
  ], { xMin: 0, xMax: T, yMin: -0.2, yMax: Math.max(1.15, Math.min(2.4, maxY * 1.05)), xLabel: 't (s)', yLabel: 'position' });
  setNodeHtml('pidMetrics',
    '<span class="metric"><strong>' + overshoot.toFixed(1) + '%</strong><small>overshoot</small></span>' +
    '<span class="metric"><strong>' + (settle >= T ? '> 8 s' : settle.toFixed(2) + ' s') + '</strong><small>settling</small></span>' +
    '<span class="metric"><strong>' + (1 - finalY).toFixed(3) + '</strong><small>steady error</small></span>' +
    '<span class="metric"><strong>' + (maxY > 5 ? 'unstable' : 'stable') + '</strong><small>verdict</small></span>');
}

function drawPoles() {
  const zeta = labVal('poleZeta', 0.4);
  const wn = labVal('poleWn', 3);
  const disc = zeta * zeta - 1;
  let poles;
  if (disc > 1e-6) {
    const r = Math.sqrt(disc);
    poles = [{ re: -zeta * wn + wn * r, im: 0 }, { re: -zeta * wn - wn * r, im: 0 }];
  } else if (disc < -1e-6) {
    const im = wn * Math.sqrt(-disc);
    poles = [{ re: -zeta * wn, im }, { re: -zeta * wn, im: -im }];
  } else {
    poles = [{ re: -zeta * wn, im: 0 }, { re: -zeta * wn, im: 0 }];
  }
  labDrawPoleMap('labPoleCanvas', poles, wn);

  const dt = 0.005;
  const T = 12;
  const N = Math.round(T / dt);
  let y = 0, v = 0;
  const points = [];
  for (let i = 0; i < N; i++) {
    const a = wn * wn * (1 - y) - 2 * zeta * wn * v;
    v += a * dt;
    y += v * dt;
    points.push([i * dt, y]);
  }
  let maxY = 0;
  for (const p of points) if (p[1] > maxY) maxY = p[1];
  let settle = T;
  for (let i = points.length - 1; i >= 0; i--) {
    if (Math.abs(points[i][1] - 1) > 0.02) { settle = Math.min(T, points[i][0] + dt); break; }
    if (i === 0) settle = 0;
  }
  labDrawPlot('labPoleStep', [
    { points: [[0, 1], [T, 1]], color: labTheme().muted, width: 1.5, dash: [6, 4] },
    { points, color: labTheme().accent2, width: 2.2 },
  ], { xMin: 0, xMax: T, yMin: -0.1, yMax: Math.max(1.1, Math.min(2.2, maxY * 1.08)), xLabel: 't (s)', yLabel: 'step response' });
  setNodeHtml('poleMetrics',
    '<span class="metric"><strong>' + zeta.toFixed(2) + '</strong><small>ζ</small></span>' +
    '<span class="metric"><strong>' + wn.toFixed(1) + '</strong><small>ωn rad/s</small></span>' +
    '<span class="metric"><strong>' + (maxY > 1 ? ((maxY - 1) * 100).toFixed(1) + '%' : '0%') + '</strong><small>overshoot</small></span>' +
    '<span class="metric"><strong>' + (settle >= T ? '> 12 s' : settle.toFixed(2) + ' s') + '</strong><small>settling</small></span>');
}

function labGauss(x, mu, sigma) {
  const s = Math.max(1e-6, sigma);
  return Math.exp(-0.5 * Math.pow((x - mu) / s, 2)) / (s * Math.sqrt(2 * Math.PI));
}

function drawKalman() {
  const prior = labVal('kalPrior', 0);
  const P = labVal('kalP', 4);
  const y = labVal('kalY', 2);
  const R = labVal('kalR', 1);
  const K = P / (P + R);
  const post = prior + K * (y - prior);
  const postP = (1 - K) * P;
  const lo = Math.min(prior - 4 * Math.sqrt(P), y - 4 * Math.sqrt(R), post - 4 * Math.sqrt(postP));
  const hi = Math.max(prior + 4 * Math.sqrt(P), y + 4 * Math.sqrt(R), post + 4 * Math.sqrt(postP));
  const pts = [];
  const n = 220;
  for (let i = 0; i <= n; i++) {
    const x = lo + (hi - lo) * i / n;
    pts.push([x, labGauss(x, prior, Math.sqrt(P))]);
  }
  const meas = [];
  const posterior = [];
  for (let i = 0; i <= n; i++) {
    const x = lo + (hi - lo) * i / n;
    meas.push([x, labGauss(x, y, Math.sqrt(R))]);
    posterior.push([x, labGauss(x, post, Math.sqrt(postP))]);
  }
  const colors = labTheme();
  labDrawPlot('labKalmanCanvas', [
    { points: pts, color: colors.accent2, width: 2 },
    { points: meas, color: colors.warn, width: 2, dash: [5, 4] },
    { points: posterior, color: colors.good, width: 2.6 },
  ], { xMin: lo, xMax: hi, yMin: 0, yMax: Math.max(...pts.map(p => p[1]), ...meas.map(p => p[1]), ...posterior.map(p => p[1])) * 1.1, xLabel: 'state', yLabel: 'density' });
  setNodeHtml('kalmanMetrics',
    '<span class="metric"><strong>' + K.toFixed(3) + '</strong><small>Kalman gain</small></span>' +
    '<span class="metric"><strong>' + post.toFixed(2) + '</strong><small>posterior mean</small></span>' +
    '<span class="metric"><strong>' + postP.toFixed(3) + '</strong><small>posterior variance</small></span>' +
    '<span class="metric"><strong>' + (K > 0.5 ? 'sensor' : 'prior') + '</strong><small>trusts</small></span>');
}

function drawFusion() {
  const y1 = labVal('fusY1', 1);
  const s1 = labVal('fusS1', 1);
  const y2 = labVal('fusY2', 2);
  const s2 = labVal('fusS2', 2);
  const v1 = s1 * s1;
  const v2 = s2 * s2;
  const w1 = (1 / v1) / (1 / v1 + 1 / v2);
  const fused = w1 * y1 + (1 - w1) * y2;
  const fusedVar = 1 / (1 / v1 + 1 / v2);
  const sigma = Math.sqrt(fusedVar);
  const lo = Math.min(y1 - 4 * s1, y2 - 4 * s2, fused - 4 * sigma);
  const hi = Math.max(y1 + 4 * s1, y2 + 4 * s2, fused + 4 * sigma);
  const a = [], b = [], c = [];
  const n = 220;
  for (let i = 0; i <= n; i++) {
    const x = lo + (hi - lo) * i / n;
    a.push([x, labGauss(x, y1, s1)]);
    b.push([x, labGauss(x, y2, s2)]);
    c.push([x, labGauss(x, fused, sigma)]);
  }
  const colors = labTheme();
  labDrawPlot('labFusionCanvas', [
    { points: a, color: colors.accent2, width: 2 },
    { points: b, color: colors.warn, width: 2, dash: [5, 4] },
    { points: c, color: colors.good, width: 2.6 },
  ], { xMin: lo, xMax: hi, yMin: 0, yMax: Math.max(...a.map(p => p[1]), ...b.map(p => p[1]), ...c.map(p => p[1])) * 1.1, xLabel: 'measurement', yLabel: 'density' });
  setNodeHtml('fusionMetrics',
    '<span class="metric"><strong>' + w1.toFixed(3) + '</strong><small>weight 1</small></span>' +
    '<span class="metric"><strong>' + fused.toFixed(3) + '</strong><small>fused mean</small></span>' +
    '<span class="metric"><strong>' + fusedVar.toFixed(3) + '</strong><small>fused variance</small></span>' +
    '<span class="metric"><strong>' + sigma.toFixed(3) + '</strong><small>fused σ</small></span>');
}

function drawIntegrators() {
  const lambda = labVal('intLambda', -1);
  const dt = labVal('intDt', 0.2);
  const T = 3;
  const N = Math.round(T / dt);
  const exact = [], euler = [], rk4 = [];
  let xe = 1, xr = 1;
  for (let i = 0; i <= N; i++) {
    const t = i * dt;
    exact.push([t, Math.exp(lambda * t)]);
    euler.push([t, xe]);
    rk4.push([t, xr]);
    xe += dt * lambda * xe;
    const k1 = lambda * xr;
    const k2 = lambda * (xr + dt * k1 / 2);
    const k3 = lambda * (xr + dt * k2 / 2);
    const k4 = lambda * (xr + dt * k3);
    xr += dt * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  }
  const colors = labTheme();
  const all = exact.concat(euler, rk4).map(p => p[1]);
  labDrawPlot('labIntCanvas', [
    { points: exact, color: colors.muted, width: 2.4 },
    { points: euler, color: colors.warn, width: 2, dash: [5, 4] },
    { points: rk4, color: colors.good, width: 2.2 },
  ], { xMin: 0, xMax: T, yMin: Math.min(...all) - 0.05, yMax: Math.max(...all) + 0.05, xLabel: 't (s)', yLabel: 'x(t)' });
  const finalExact = exact[exact.length - 1][1];
  const eErr = Math.abs(euler[euler.length - 1][1] - finalExact);
  const rErr = Math.abs(rk4[rk4.length - 1][1] - finalExact);
  const ratio = rErr > 0 ? eErr / rErr : 0;
  setNodeHtml('intMetrics',
    '<span class="metric"><strong>' + eErr.toFixed(4) + '</strong><small>Euler error</small></span>' +
    '<span class="metric"><strong>' + rErr.toFixed(6) + '</strong><small>RK4 error</small></span>' +
    '<span class="metric"><strong>' + (ratio ? (ratio >= 10 ? Math.round(ratio) + '×' : ratio.toFixed(1) + '×') : '—') + '</strong><small>RK4 better by</small></span>' +
    '<span class="metric"><strong>' + N + '</strong><small>steps</small></span>');
}

function syncLabOutputs() {
  $$('input[data-lab]').forEach(inp => {
    const out = document.getElementById(inp.id + 'Out');
    if (out) out.textContent = inp.value + (inp.dataset.unit ? ' ' + inp.dataset.unit : '');
  });
}

function drawLab() {
  syncLabOutputs();
  if (document.getElementById('labPidCanvas')) drawPid();
  if (document.getElementById('labPoleCanvas')) drawPoles();
  if (document.getElementById('labKalmanCanvas')) drawKalman();
  if (document.getElementById('labFusionCanvas')) drawFusion();
  if (document.getElementById('labIntCanvas')) drawIntegrators();
}

function viewLab() {
  return `<div class="stack">
    <section class="hero"><h1 style="margin-bottom:.2rem">Control lab</h1><p class="lead">Move the parameters and watch the mathematics change. Every plot is computed live in the page; nothing leaves the browser.</p></section>

    <section class="panel lab-panel">
      <div class="panel-head"><div><h2>PID tuning</h2><div class="panel-sub">Second-order plant with friction. See overshoot, settling and steady error respond to each gain.</div></div><span class="badge accent">PID</span></div>
      <div class="lab-controls">
        ${labSlider('pidKp', 'Kp', 0, 20, 0.5, 4)}
        ${labSlider('pidKi', 'Ki', 0, 10, 0.1, 1)}
        ${labSlider('pidKd', 'Kd', 0, 5, 0.1, 0.6)}
      </div>
      <div class="lab-legend"><span><i class="legend-dot" style="background:var(--accent)"></i>ball position</span><span><i class="legend-dot" style="background:var(--muted)"></i>reference</span></div>
      <canvas id="labPidCanvas" class="lab-canvas" style="margin-top:.5rem"></canvas>
      <div class="lab-metrics" id="pidMetrics"></div>
    </section>

    <section class="panel lab-panel">
      <div class="panel-head"><div><h2>Second-order poles</h2><div class="panel-sub">Change ζ and ωn. Left plot: pole locations. Right plot: step response.</div></div><span class="badge accent-2">Poles</span></div>
      <div class="lab-controls">
        ${labSlider('poleZeta', 'ζ damping', 0.05, 2, 0.05, 0.4)}
        ${labSlider('poleWn', 'ωn (rad/s)', 0.5, 10, 0.1, 3)}
      </div>
      <div class="lab-plots" style="display:grid;grid-template-columns:minmax(220px,.8fr) 1.2fr;gap:.7rem">
        <canvas id="labPoleCanvas" class="lab-canvas" style="height:220px"></canvas>
        <canvas id="labPoleStep" class="lab-canvas" style="height:220px"></canvas>
      </div>
      <div class="lab-metrics" id="poleMetrics"></div>
    </section>

    <section class="panel lab-panel">
      <div class="panel-head"><div><h2>Kalman update</h2><div class="panel-sub">One scalar measurement. The posterior is the precision-weighted compromise.</div></div><span class="badge accent-3">Estimation</span></div>
      <div class="lab-controls">
        ${labSlider('kalPrior', 'prior mean', -5, 5, 0.1, 0)}
        ${labSlider('kalP', 'prior variance', 0.1, 10, 0.1, 4)}
        ${labSlider('kalY', 'measurement', -5, 5, 0.1, 2)}
        ${labSlider('kalR', 'measurement variance', 0.1, 10, 0.1, 1)}
      </div>
      <div class="lab-legend"><span><i class="legend-dot" style="background:var(--accent-2)"></i>prior</span><span><i class="legend-dot" style="background:var(--warn)"></i>measurement</span><span><i class="legend-dot" style="background:var(--good)"></i>posterior</span></div>
      <canvas id="labKalmanCanvas" class="lab-canvas" style="margin-top:.5rem"></canvas>
      <div class="lab-metrics" id="kalmanMetrics"></div>
    </section>

    <section class="panel lab-panel">
      <div class="panel-head"><div><h2>Sensor fusion</h2><div class="panel-sub">Two unbiased sensors with known σ. The fused variance is always smaller than either input.</div></div><span class="badge accent">Fusion</span></div>
      <div class="lab-controls">
        ${labSlider('fusY1', 'measurement 1', -5, 5, 0.1, 1)}
        ${labSlider('fusS1', 'σ₁', 0.1, 5, 0.1, 1)}
        ${labSlider('fusY2', 'measurement 2', -5, 5, 0.1, 2)}
        ${labSlider('fusS2', 'σ₂', 0.1, 5, 0.1, 2)}
      </div>
      <div class="lab-legend"><span><i class="legend-dot" style="background:var(--accent-2)"></i>sensor 1</span><span><i class="legend-dot" style="background:var(--warn)"></i>sensor 2</span><span><i class="legend-dot" style="background:var(--good)"></i>fused</span></div>
      <canvas id="labFusionCanvas" class="lab-canvas" style="margin-top:.5rem"></canvas>
      <div class="lab-metrics" id="fusionMetrics"></div>
    </section>

    <section class="panel lab-panel">
      <div class="panel-head"><div><h2>Euler vs RK4</h2><div class="panel-sub">Integrate ẋ = λx. Change the step and the stiffness and compare global error.</div></div><span class="badge accent-2">Simulation</span></div>
      <div class="lab-controls">
        ${labSlider('intLambda', 'λ', -2, 2, 0.1, -1)}
        ${labSlider('intDt', 'Δt (s)', 0.01, 0.5, 0.01, 0.2)}
      </div>
      <div class="lab-legend"><span><i class="legend-dot" style="background:var(--muted)"></i>exact</span><span><i class="legend-dot" style="background:var(--warn)"></i>Euler</span><span><i class="legend-dot" style="background:var(--good)"></i>RK4</span></div>
      <canvas id="labIntCanvas" class="lab-canvas" style="margin-top:.5rem"></canvas>
      <div class="lab-metrics" id="intMetrics"></div>
    </section>
  </div>`;
}

/* ---------------- progress ---------------- */

function viewProgress() {
  const total = DB.cards.length;
  const started = total - newCount();
  const mature = DB.cards.filter(c => (srsOf(c.id) || {}).reps >= 3).length;
  const due = dueCount();
  const accuracy = store.stats.reviews ? Math.round(100 * store.stats.correct / store.stats.reviews) : 0;
  const weak = DB.cards.filter(c => (srsOf(c.id) || {}).lapses > 0).sort((a, b) => (srsOf(b.id).lapses || 0) - (srsOf(a.id).lapses || 0)).slice(0, 10);
  const lastQuiz = store.stats.quizzes[0];
  const lastOral = store.stats.orals[0];
  const lastDefense = (store.stats.defenses || [])[0];
  const openMistakes = mistakeEntries({ type: mistakeFilter });
  const totalMistakes = mistakeCount();

  return `<div class="stack">
    <section class="hero"><h1 style="margin-bottom:.2rem">Progress</h1><p class="lead">What is solid, what is due, and what to fix next.</p></section>
    <div class="grid grid-4">
      <div class="stat accent"><div class="k">${Math.round(overallMastery() * 100)}%</div><div class="l">Overall mastery</div></div>
      <div class="stat"><div class="k">${started}/${total}</div><div class="l">Cards started</div></div>
      <div class="stat good"><div class="k">${mature}</div><div class="l">Mature cards</div></div>
      <div class="stat ${due ? 'warn' : ''}"><div class="k">${due}</div><div class="l">Due now</div></div>
    </div>

    <section class="panel">
      <div class="panel-head"><div><h2>Mistake journal</h2><div class="panel-sub">Quiz misses, lapsed cards, weak oral answers and defense misses collect here automatically.</div></div><div class="row" style="gap:.35rem"><span class="badge ${totalMistakes ? 'bad' : 'good'}">${totalMistakes} open</span><button class="btn btn-sm btn-primary" data-action="drill-smart" ${totalMistakes ? '' : 'disabled'}>Smart drill</button></div></div>
      <div class="mistake-toolbar">
        <div class="mistake-filters">
          ${['all', 'quiz', 'card', 'oral', 'defense'].map(t => `<button class="chip ${mistakeFilter === t ? 'active' : ''}" data-action="mistake-filter" data-type="${t}">${t === 'all' ? 'All' : MISTAKE_TYPES[t].label}</button>`).join('')}
        </div>
        <span class="spacer"></span>
        <button class="btn btn-sm" data-action="mistakes-clear-resolved">Clear resolved</button>
      </div>
      ${openMistakes.length ? `<div class="mistake-list">${openMistakes.map(m => {
        const def = MISTAKE_TYPES[m.type];
        const item = mistakeItem(m);
        const title = def && item ? def.title(item) : m.id;
        return `<div class="mistake-item">
          <div class="mi-icon">${def ? def.icon : '•'}</div>
          <div class="mi-main"><div class="mi-title">${title || m.id}</div><div class="mi-sub">${def ? def.label : m.type} · ${esc(m.lecture || '')} · ${m.misses} miss${m.misses === 1 ? '' : 'es'} · last ${new Date(m.last || now()).toLocaleDateString()}</div></div>
          <div class="mi-actions"><button class="btn btn-sm" data-action="drill-mistakes" data-type="${m.type}">Drill</button><button class="btn btn-sm btn-ghost" data-action="mistake-clear" data-key="${esc(mistakeKey(m.type, m.id))}">Clear</button></div>
        </div>`;
      }).join('')}</div>` : '<div class="mistake-empty">No open mistakes in this filter. Do a quiz or an oral session and missed items will appear here.</div>'}
    </section>

    <div class="dash-grid">
      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Mastery by lecture</h2><span class="badge">${accuracy}% review accuracy</span></div>
          ${DB.lectures.map(l => { const m = lectureMastery(l.id); return `<div class="mastery-row"><div class="mr-name">${esc(l.id)} · ${esc(l.short || l.title)}</div><div class="progress ${m > .7 ? 'good' : m < .3 ? 'warn' : ''}"><span style="width:${Math.round(m * 100)}%"></span></div><div class="mr-val">${Math.round(m * 100)}%</div></div>`; }).join('')}
        </section>

        <section class="panel">
          <div class="panel-head"><div><h2>Weak spots</h2><div class="panel-sub">Cards you have lapsed on. Review these first.</div></div>${weak.length ? `<button class="btn btn-sm" data-action="study-weak">Review weak</button>` : ''}</div>
          ${weak.length ? weak.map(c => `<div class="history-item"><span class="badge bad">${(srsOf(c.id) || {}).lapses}×</span><span style="flex:1">${c.front}</span><span class="badge">${esc(c.lecture)}</span></div>`).join('') : '<div class="empty" style="padding:1rem"><div class="e-ico">✨</div>No lapses recorded yet.</div>'}
        </section>
      </div>

      <div class="stack">
        <section class="panel">
          <div class="panel-head"><h2>Recent sessions</h2></div>
          ${lastQuiz ? `<div class="history-item"><span class="badge accent">Quiz${lastQuiz.mode === 'exam' ? ' · exam' : ''}</span><span style="flex:1">${lastQuiz.correct}/${lastQuiz.total}</span><span class="badge ${lastQuiz.pct >= 70 ? 'good' : 'warn'}">${lastQuiz.pct}%</span></div>` : ''}
          ${lastOral ? `<div class="history-item"><span class="badge gold">Oral</span><span style="flex:1">${lastOral.total} questions</span><span class="badge ${lastOral.pct >= 70 ? 'good' : 'warn'}">${lastOral.pct}%</span></div>` : ''}
          ${lastDefense ? `<div class="history-item"><span class="badge gold">Defense</span><span style="flex:1">${lastDefense.total} questions${lastDefense.recorded ? ' · ' + lastDefense.recorded + ' recorded' : ''}</span><span class="badge ${lastDefense.pct >= 70 ? 'good' : 'warn'}">${lastDefense.pct}%</span></div>` : ''}
          ${!lastQuiz && !lastOral && !lastDefense ? '<div class="empty" style="padding:1rem"><div class="e-ico">📈</div>Complete a quiz, mock oral or defense to see results here.</div>' : ''}
          <div class="divider"></div>
          <div class="row"><span class="badge">Reviews: ${store.stats.reviews}</span><span class="badge">Streak: ${store.stats.streak.current || 0}</span><span class="badge">Best: ${store.stats.streak.best || 0}</span></div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2>Data</h2></div>
          <div class="stack">
            <button class="btn btn-block" data-action="export">Export progress (.json)</button>
            <button class="btn btn-block" data-action="import">Import progress</button>
            <button class="btn btn-block btn-danger" data-action="reset">Reset all progress</button>
          </div>
          <p class="hint" style="margin-top:.6rem">Progress is stored in this browser only. Export before changing device.</p>
        </section>
      </div>
    </div>
  </div>`;
}

/* ---------------- settings ---------------- */

function viewSettings() {
  const s = store.settings;
  return `<div class="stack">
    <section class="hero"><h1 style="margin-bottom:.2rem">Settings</h1><p class="lead">Tune the schedule and appearance.</p></section>
    <div class="settings-grid">
      <section class="panel">
        <h2>Study schedule</h2>
        <div class="field"><label for="examDate">Exam date</label><input id="examDate" type="date" value="${esc(s.examDate || '')}"><span class="hint">Used for the countdown on the dashboard.</span></div>
        <div class="field"><label for="setNew">New cards per day</label><input id="setNew" type="number" min="0" max="200" value="${s.newPerDay}"></div>
        <div class="field"><label for="setReview">Review cards per session</label><input id="setReview" type="number" min="0" max="500" value="${s.reviewPerDay}"></div>
        <button class="btn btn-primary" data-action="save-settings">Save settings</button>
      </section>
      <section class="panel">
        <h2>Appearance</h2>
        <div class="field"><label>Theme</label>
          <input id="setTheme" type="hidden" value="${esc(s.theme)}">
          <div class="cosmetic-grid theme-grid">${(window.SCORING ? SCORING.THEMES : [{ id: 'dark', name: 'Midnight', level: 1, unlockHint: 'Default' }, { id: 'light', name: 'Paper', level: 1, unlockHint: 'Default' }]).map(t => {
            const level = window.Gamify ? Gamify.level() : 1;
            const locked = window.SCORING ? !SCORING.themeUnlocked(level, t.id) : level < t.level;
            return `<button type="button" class="cosmetic-option theme-option ${s.theme === t.id ? 'selected' : ''} ${locked ? 'locked' : ''}" data-action="pick-theme" data-theme="${esc(t.id)}" ${locked ? 'disabled aria-disabled="true"' : ''}>
              <span class="theme-swatch" data-theme="${esc(t.id)}" aria-hidden="true"><i style="background:var(--bg)"></i><i style="background:var(--panel)"></i><i style="background:var(--accent)"></i><i style="background:var(--text)"></i></span>
              <span class="co-name">${esc(t.name)}</span>
              <span class="co-hint">${locked ? '🔒 ' + esc(t.unlockHint) : (s.theme === t.id ? 'Applied' : 'Tap to apply')}</span>
            </button>`;
          }).join('')}</div>
          <span class="hint">All themes are shown. Locked themes stay visible and unlock as you level up in the Arena.</span>
        </div>
        <div class="field"><label>Source tags</label><label class="row" style="gap:.5rem;font-weight:600"><input type="checkbox" id="setSource" ${s.showSource ? 'checked' : ''}> Show source references on cards</label></div>
        <button class="btn btn-primary" data-action="save-settings">Save settings</button>
      </section>
      ${window.Gamify ? Gamify.settingsPanel() : ''}
      <section class="panel">
        <h2>About</h2>
        <p class="muted" style="font-size:.9rem">Built from the AIS4001 lecture PDFs: Feedback, Systems &amp; Robots; Modelling of Dynamical Systems; Numerical Simulation; Linear State Estimation; Feedback Control (PID/LQR/MPC); Sensor Fusion; Inverse Kinematics; Nonlinear State Estimation.</p>
        <p class="hint">Offline app. No account, no server, no tracking. Progress lives in localStorage.</p>
      </section>
      <section class="panel">
        <h2>Data</h2>
        <div class="stack">
          <button class="btn btn-block" data-action="export">Export progress</button>
          <button class="btn btn-block" data-action="import">Import progress</button>
          <button class="btn btn-block btn-danger" data-action="reset">Reset all progress</button>
        </div>
      </section>
    </div>
  </div>`;
}

/* ---------------- views map ---------------- */

const views = {
  dashboard: viewDashboard,
  arena: () => (window.Gamify ? Gamify.arenaView() : '<div class="empty">Arena is not loaded.</div>'),
  study: viewStudy,
  quiz: viewQuiz,
  defense: viewDefense,
  oral: viewOral,
  lab: viewLab,
  reference: viewReference,
  progress: viewProgress,
  settings: viewSettings,
};

/* ---------------- events ---------------- */

function toggleIn(list, id) {
  if (id === '__all') return null;
  const cur = list ? list.slice() : [];
  const i = cur.indexOf(id);
  if (i >= 0) cur.splice(i, 1);
  else cur.push(id);
  return cur.length ? cur : null;
}

function exportProgress() {
  const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'cybernetics-trainer-progress-' + dayKey() + '.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Progress exported.');
}

function importProgress() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'application/json,.json';
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(String(r.result));
        if (!data || typeof data !== 'object' || !data.srs) throw new Error('bad file');
        store = {
          ...defaultStore(), ...data,
          settings: { ...defaultStore().settings, ...(data.settings || {}) },
          stats: {
            ...defaultStore().stats, ...(data.stats || {}),
            quizzes: Array.isArray((data.stats || {}).quizzes) ? data.stats.quizzes : [],
            orals: Array.isArray((data.stats || {}).orals) ? data.stats.orals : [],
            defenses: Array.isArray((data.stats || {}).defenses) ? data.stats.defenses : [],
            streak: { ...defaultStore().stats.streak, ...((data.stats || {}).streak || {}) },
          },
          mistakes: data.mistakes && typeof data.mistakes === 'object' && !Array.isArray(data.mistakes) ? data.mistakes : {},
        };
        save();
        if (window.Gamify) Gamify.reinit({ importLegacy: !data.gamify });
        applyTheme();
        toast('Progress imported.');
        render();
      } catch (e) { toast('That file does not look like a progress export.'); }
    };
    r.readAsText(f);
  };
  inp.click();
}

function appLevel() {
  return window.Gamify && typeof Gamify.level === 'function' ? Gamify.level() : 1;
}

function applyTheme() {
  const level = appLevel();
  let id = store.settings.theme || 'dark';
  const themes = window.SCORING ? SCORING.THEMES : null;
  if (themes) {
    const known = themes.some(t => t.id === id);
    const t = SCORING.themeById(id);
    if (!known || !t || level < t.level) id = 'dark';
  } else if (id !== 'light') {
    id = 'dark';
  }
  document.documentElement.setAttribute('data-theme', id);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  const lec = el.dataset.lecture;

  if (a.startsWith('gamify-')) {
    if (window.Gamify) Gamify.handleAction(a, el);
    return;
  }

  switch (a) {
    case 'nav': navigate(el.dataset.route); break;
    case 'toggle-slide': toggleSlide(el); break;
    case 'close-slide': closeSlideViewer(); break;
    case 'ref-lecture':
      refLecture = lec; refQuery = ''; navigate('reference'); break;
    case 'study-filter': studySetup.lectures = toggleIn(studySetup.lectures, lec); render(); break;
    case 'quiz-filter': quizSetup.lectures = toggleIn(quizSetup.lectures, lec); render(); break;
    case 'oral-filter': oralSetup.lectures = toggleIn(oralSetup.lectures, lec); render(); break;
    case 'start-study': session = null; startStudy({}); break;
    case 'start-study-filtered': {
      const n = parseInt($('#newLimit') ? $('#newLimit').value : store.settings.newPerDay, 10);
      const r = parseInt($('#reviewLimit') ? $('#reviewLimit').value : store.settings.reviewPerDay, 10);
      startStudy({ lectures: studySetup.lectures, newLimit: Number.isFinite(n) ? n : store.settings.newPerDay, reviewLimit: Number.isFinite(r) ? r : store.settings.reviewPerDay });
      break;
    }
    case 'plan-study': startStudy({ lectures: (el.dataset.lectures || '').split(',').filter(Boolean) }); break;
    case 'start-study-lecture': startStudy({ lectures: [lec] }); break;
    case 'start-quiz-lecture': quiz = null; quizSetup.lectures = [lec]; navigate('quiz'); break;
    case 'start-oral-lecture': oral = null; oralSetup.lectures = [lec]; navigate('oral'); break;
    case 'reveal': revealCard(); break;
    case 'check-numeric': checkNumeric(); break;
    case 'grade': doGrade(parseInt(el.dataset.grade, 10)); break;
    case 'end-session': if (confirm('End this study session?')) { session = null; render(); } break;
    case 'new-session': session = null; render(); break;
    case 'study-weak': {
      const weak = DB.cards.filter(c => (srsOf(c.id) || {}).lapses > 0).map(c => c.id);
      if (!weak.length) { toast('No weak cards yet.'); break; }
      session = { queue: weak, index: 0, revealed: false, numericChecked: false, results: [], relearned: new Set(), started: now(), lectures: null };
      navigate('study');
      break;
    }
    case 'start-quiz': {
      quizSetup.count = parseInt($('#quizCount') ? $('#quizCount').value : 10, 10) || 10;
      quizSetup.type = $('#quizType') ? $('#quizType').value : 'mixed';
      quizSetup.mode = $('#quizMode') ? $('#quizMode').value : 'practice';
      quizSetup.minutesPerQuestion = parseFloat($('#quizMinutes') ? $('#quizMinutes').value : '1.5') || 1.5;
      startQuiz();
      break;
    }
    case 'quiz-select': {
      if (!quiz || quiz.checked || quiz.submitted) break;
      const index = parseInt(el.dataset.index, 10);
      if (quiz.mode === 'exam') { saveExamNumeric(); quiz.responses[quiz.index] = index; render(); }
      else { quiz.selected = index; render(); }
      break;
    }
    case 'quiz-submit': submitQuiz(); break;
    case 'quiz-next': nextQuiz(); break;
    case 'quiz-exam-next': saveExamNumeric(); examGoto(quiz.index + 1); break;
    case 'quiz-exam-prev': saveExamNumeric(); examGoto(quiz.index - 1); break;
    case 'quiz-exam-goto': examGoto(parseInt(el.dataset.index, 10)); break;
    case 'quiz-exam-submit': submitExam(false); break;
    case 'quiz-exam-flag':
      if (!quiz || quiz.submitted) break;
      if (quiz.flags.has(quiz.index)) quiz.flags.delete(quiz.index); else quiz.flags.add(quiz.index);
      render();
      break;
    case 'quit-quiz':
      if (!quiz) break;
      if (quiz.mode === 'exam' && !quiz.submitted) {
        if (confirm('Submit the exam with your current answers? Cancel discards it.')) submitExam(false);
        else { stopExamTimer(); quiz = null; render(); }
      } else if (confirm('End this quiz?')) { stopExamTimer(); quiz = null; render(); }
      break;
    case 'restart-quiz': stopExamTimer(); quiz = null; render(); break;
    case 'start-oral': {
      oralSetup.count = parseInt($('#oralCount') ? $('#oralCount').value : 6, 10) || 6;
      oralSetup.projectOnly = $('#projectOnly') ? $('#projectOnly').checked : false;
      startOral();
      break;
    }
    case 'oral-reveal': revealOral(); break;
    case 'oral-grade': gradeOral(parseInt(el.dataset.grade, 10)); break;
    case 'quit-oral': if (confirm('End this mock oral?')) { stopOralTimer(); oral = null; render(); } break;
    case 'restart-oral': oral = null; render(); break;
    case 'defense-category': defenseSetup.category = el.dataset.category || 'all'; render(); break;
    case 'start-defense': {
      defenseSetup.count = parseInt($('#defenseCount') ? $('#defenseCount').value : 6, 10) || 6;
      defenseSetup.record = $('#defenseRecord') ? $('#defenseRecord').checked : false;
      startDefense();
      break;
    }
    case 'defense-reveal': revealDefense(); break;
    case 'defense-start-record': startDefenseRecording(); break;
    case 'defense-stop-record': stopDefenseRecording(false); break;
    case 'defense-grade': gradeDefense(parseInt(el.dataset.grade, 10)); break;
    case 'quit-defense':
      if (confirm('End this project defense?')) { disposeDefense(); render(); }
      break;
    case 'restart-defense': disposeDefense(); render(); break;
    case 'drill-smart': smartDrill(); break;
    case 'drill-mistakes': startDrill(el.dataset.type); break;
    case 'mistake-filter': mistakeFilter = el.dataset.type || 'all'; render(); break;
    case 'mistake-clear': clearMistake(el.dataset.key); render(); break;
    case 'mistakes-clear-resolved': {
      const n = clearResolvedMistakes();
      toast(n ? 'Cleared ' + n + ' resolved mistake' + (n === 1 ? '' : 's') + '.' : 'No resolved mistakes to clear.');
      render();
      break;
    }
    case 'pick-theme': {
      const id = el.dataset.theme || '';
      const meta = window.SCORING ? SCORING.themeById(id) : null;
      const level = appLevel();
      const unlocked = !meta || (window.SCORING ? SCORING.themeUnlocked(level, id) : level >= meta.level);
      if (!unlocked) {
        toast('That theme is still locked — ' + (meta.unlockHint || 'keep studying.'));
        break;
      }
      store.settings.theme = id;
      save(); applyTheme(); render();
      toast((meta ? meta.name : 'Theme') + ' applied.');
      break;
    }
    case 'save-settings': {
      const date = $('#examDate') ? $('#examDate').value : '';
      const n = parseInt($('#setNew') ? $('#setNew').value : store.settings.newPerDay, 10);
      const r = parseInt($('#setReview') ? $('#setReview').value : store.settings.reviewPerDay, 10);
      const theme = $('#setTheme') ? $('#setTheme').value : store.settings.theme;
      const src = $('#setSource') ? $('#setSource').checked : store.settings.showSource;
      store.settings.examDate = date;
      store.settings.newPerDay = Number.isFinite(n) ? n : store.settings.newPerDay;
      store.settings.reviewPerDay = Number.isFinite(r) ? r : store.settings.reviewPerDay;
      const themeMeta = window.SCORING ? SCORING.themeById(theme) : null;
      if (!themeMeta || (window.SCORING ? !SCORING.themeUnlocked(appLevel(), theme) : appLevel() < themeMeta.level)) {
        if (themeMeta) toast('That theme is still locked.');
        store.settings.theme = 'dark';
      } else {
        store.settings.theme = theme;
      }
      store.settings.showSource = src;
      save(); applyTheme(); toast('Settings saved.'); render();
      break;
    }
    case 'export': exportProgress(); break;
    case 'import': importProgress(); break;
    case 'reset':
      if (confirm('Delete all local progress, scheduling and history? Your leaderboard profile stays on the server unless you delete it in the Arena. This cannot be undone.')) {
        store = defaultStore();
        if (window.Gamify) Gamify.resetLocal(); else save();
        applyTheme(); toast('Progress reset.'); render();
      }
      break;
    case 'print': window.print(); break;
    case 'toggle-theme': {
      const themes = (window.SCORING ? SCORING.THEMES : []).filter(t => appLevel() >= t.level);
      if (!themes.length) { store.settings.theme = store.settings.theme === 'light' ? 'dark' : 'light'; }
      else {
        const i = themes.findIndex(t => t.id === store.settings.theme);
        store.settings.theme = themes[(i + 1) % themes.length].id;
      }
      save(); applyTheme(); render();
      break;
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'refSearch') {
    refQuery = e.target.value;
    const main = $('#refMain');
    if (main) { main.innerHTML = refMainHtml(); prepareMath(main); }
    $$('.ref-nav button').forEach(b => b.classList.remove('active'));
    return;
  }
  if (e.target && e.target.id === 'quizNumeric' && quiz && quiz.mode === 'exam') {
    saveExamNumeric();
    return;
  }
  if (e.target && e.target.matches && e.target.matches('input[data-lab]')) {
    drawLab();
  }
});

document.addEventListener('click', (e) => {
  if (slideViewer && e.target === slideViewer) closeSlideViewer();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && slideViewer) {
    closeSlideViewer();
    return;
  }
  if (currentRoute === 'quiz' && quiz) {
    const typing = e.target && e.target.matches && e.target.matches('input,textarea,select');
    if (typing) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (quiz.mode === 'exam' && !quiz.submitted) {
          saveExamNumeric();
          if (quiz.index + 1 < quiz.questions.length) examGoto(quiz.index + 1);
          else submitExam(false);
        } else if (!quiz.checked) {
          submitQuiz();
        }
      }
      return;
    }
    if (quiz.mode === 'exam' && !quiz.submitted) {
      const q = quiz.questions[quiz.index];
      let idx = -1;
      if (/^[a-h]$/i.test(e.key)) idx = e.key.toLowerCase().charCodeAt(0) - 97;
      else if (/^[1-8]$/.test(e.key)) idx = parseInt(e.key, 10) - 1;
      if (idx >= 0 && q.type !== 'numeric' && idx < q.options.length) {
        e.preventDefault(); quiz.responses[quiz.index] = idx; render(); return;
      }
      if (e.key === 'ArrowRight') { e.preventDefault(); saveExamNumeric(); examGoto(quiz.index + 1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); saveExamNumeric(); examGoto(quiz.index - 1); return; }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        if (quiz.flags.has(quiz.index)) quiz.flags.delete(quiz.index); else quiz.flags.add(quiz.index);
        render(); return;
      }
      if (e.key === 'Enter') {
        e.preventDefault(); saveExamNumeric();
        if (quiz.index + 1 < quiz.questions.length) examGoto(quiz.index + 1);
        else submitExam(false);
      }
      return;
    }
    const q = quiz.questions[quiz.index];
    if (!quiz.checked) {
      let idx = -1;
      if (/^[a-h]$/i.test(e.key)) idx = e.key.toLowerCase().charCodeAt(0) - 97;
      else if (/^[1-8]$/.test(e.key)) idx = parseInt(e.key, 10) - 1;
      if (idx >= 0 && q.type !== 'numeric' && idx < q.options.length) {
        e.preventDefault(); quiz.selected = idx; render(); return;
      }
      if (e.key === 'Enter') { e.preventDefault(); submitQuiz(); }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); nextQuiz();
    }
    return;
  }
  if (currentRoute !== 'study' || !session) return;
  if (e.target && e.target.matches && e.target.matches('input,textarea,select')) return;
  if (e.key === ' ' || e.key === 'Enter') {
    if (!session.revealed) { e.preventDefault(); revealCard(); }
  }
  if (session.revealed && ['1', '2', '3', '4'].includes(e.key)) {
    e.preventDefault();
    doGrade(parseInt(e.key, 10) - 1);
  }
});

/* ---------------- init ---------------- */

window.addEventListener('hashchange', render);

(function init() {
  applyTheme();
  if (!location.hash) location.hash = 'dashboard';
  if (window.Gamify) {
    Gamify.init({
      getStore: () => store,
      save,
      toast,
      DB,
      lectureById,
      srsOf,
      lectureMastery,
      overallMastery,
      esc,
      dayKey,
      now,
      navigate,
      currentRoute: () => currentRoute,
      render,
    });
    applyTheme();
  }
  window.addEventListener('resize', () => { if (currentRoute === 'lab') drawLab(); });
  render();
})();
