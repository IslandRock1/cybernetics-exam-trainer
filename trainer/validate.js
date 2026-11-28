const fs = require('fs');
const path = require('path');

global.window = global;
const dataDir = path.join(__dirname, 'data');
const files = fs.readdirSync(dataDir).filter(f => f.endsWith('.js')).sort();
for (const f of files) {
  const code = fs.readFileSync(path.join(dataDir, f), 'utf8');
  try {
    new Function('window', code)(global.window);
  } catch (e) {
    console.error(`SYNTAX/RUNTIME ERROR in ${f}: ${e.message}`);
    process.exit(1);
  }
}

const { LECTURES, CARDS, QUIZ, ORAL, DEFENSE, NUMERIC_VARIANTS } = global.window;
const errors = [];
const warn = [];

function check(cond, msg) { if (!cond) errors.push(msg); }

check(LECTURES.length === 8, `Expected 8 lectures, got ${LECTURES.length}`);
const lecIds = new Set();
for (const l of LECTURES) {
  check(!lecIds.has(l.id), `Duplicate lecture id ${l.id}`);
  lecIds.add(l.id);
  for (const k of ['num', 'title', 'short', 'tagline', 'weight', 'examFocus', 'coverage', 'keyTakeaways', 'sections', 'formulas', 'cheatSheet']) {
    check(l[k] !== undefined && l[k] !== null, `${l.id} missing ${k}`);
  }
  check(Array.isArray(l.sections) && l.sections.length > 0, `${l.id} has no sections`);
  const secIds = new Set();
  for (const s of l.sections || []) {
    check(!secIds.has(s.id), `${l.id} duplicate section ${s.id}`);
    secIds.add(s.id);
    check(Array.isArray(s.concepts) && s.concepts.length > 0, `${l.id}/${s.id} has no concepts`);
    for (const c of s.concepts || []) {
      check(!!c.term, `${l.id}/${s.id} concept missing term`);
      check(!!c.definition, `${l.id}/${s.id} concept "${c.term}" missing definition`);
    }
  }
}

const cardIds = new Set();
for (const c of CARDS) {
  check(!cardIds.has(c.id), `Duplicate card id ${c.id}`);
  cardIds.add(c.id);
  check(lecIds.has(c.lecture), `Card ${c.id} bad lecture ${c.lecture}`);
  check(!!c.front && !!c.back, `Card ${c.id} missing front/back`);
  const lec = LECTURES.find(l => l.id === c.lecture);
  check(lec && lec.sections.some(s => s.id === c.section), `Card ${c.id} bad section ${c.section}`);
  if (c.type === 'numeric') {
    check(typeof c.answer === 'number' || typeof c.numeric?.value === 'number', `Numeric card ${c.id} has no numeric answer`);
  }
}

const quizIds = new Set();
for (const q of QUIZ) {
  check(!quizIds.has(q.id), `Duplicate quiz id ${q.id}`);
  quizIds.add(q.id);
  check(lecIds.has(q.lecture), `Quiz ${q.id} bad lecture ${q.lecture}`);
  check(!!q.question && !!q.explanation, `Quiz ${q.id} missing question/explanation`);
  if (q.type === 'mcq') {
    check(Array.isArray(q.options) && q.options.length >= 2, `Quiz ${q.id} bad options`);
    check(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `Quiz ${q.id} answer index out of range`);
  } else if (q.type === 'numeric') {
    check(q.numeric && typeof q.numeric.value === 'number', `Numeric quiz ${q.id} missing numeric.value`);
  }
}

const oralIds = new Set();
for (const o of ORAL) {
  check(!oralIds.has(o.id), `Duplicate oral id ${o.id}`);
  oralIds.add(o.id);
  check(lecIds.has(o.lecture), `Oral ${o.id} bad lecture ${o.lecture}`);
  check(!!o.question && !!o.modelAnswer, `Oral ${o.id} missing question/modelAnswer`);
  check(Array.isArray(o.rubric) && o.rubric.length >= 3, `Oral ${o.id} rubric too short`);
  check(Array.isArray(o.followups) && o.followups.length >= 1, `Oral ${o.id} no followups`);
  check(typeof o.time === 'number' && o.time > 0, `Oral ${o.id} bad time`);
}

const defenseIds = new Set();
for (const d of DEFENSE || []) {
  check(!defenseIds.has(d.id), `Duplicate defense id ${d.id}`);
  defenseIds.add(d.id);
  check(lecIds.has(d.lecture), `Defense ${d.id} bad lecture ${d.lecture}`);
  check(!!d.category, `Defense ${d.id} missing category`);
  check(!!d.question && !!d.modelAnswer, `Defense ${d.id} missing question/modelAnswer`);
  check(Array.isArray(d.rubric) && d.rubric.length >= 3, `Defense ${d.id} rubric too short`);
  check(Array.isArray(d.followups) && d.followups.length >= 1, `Defense ${d.id} no followups`);
  check(typeof d.time === 'number' && d.time > 0, `Defense ${d.id} bad time`);
}

/* Numeric variants must point at a real numeric question. */
for (const [id, variants] of Object.entries(NUMERIC_VARIANTS || {})) {
  const q = QUIZ.find(x => x.id === id);
  check(!!q, `Numeric variant for unknown quiz ${id}`);
  if (q) check(q.type === 'numeric', `Numeric variant for non-numeric quiz ${id}`);
  check(Array.isArray(variants) && variants.length >= 2, `Numeric variants for ${id} too few`);
  for (const v of variants || []) {
    check(!!v.question, `Numeric variant ${id} missing question`);
    check(v.numeric && typeof v.numeric.value === 'number', `Numeric variant ${id} missing numeric.value`);
    check(!!v.explanation, `Numeric variant ${id} missing explanation`);
  }
}

const per = {};
for (const l of LECTURES) {
  per[l.id] = {
    title: l.short,
    concepts: l.sections.reduce((a, s) => a + s.concepts.length, 0),
    formulas: (l.formulas || []).length,
    cards: CARDS.filter(c => c.lecture === l.id).length,
    quiz: QUIZ.filter(q => q.lecture === l.id).length,
    oral: ORAL.filter(o => o.lecture === l.id).length,
    defense: (DEFENSE || []).filter(d => d.lecture === l.id).length,
  };
}

/* ---------------- LaTeX checks ---------------- */

let katex = null;
try {
  katex = require('./vendor/katex/katex.min.js');
} catch (e) {
  warn.push('KaTeX runtime not found; LaTeX checks were skipped.');
}

if (katex) {
  let mathCount = 0;
  const mathErrors = [];

  function checkTex(body, where) {
    if (!body || !body.trim()) return;
    mathCount++;
    try {
      katex.renderToString(body, { throwOnError: true, strict: false });
    } catch (e) {
      mathErrors.push(`${where}: ${e.message}\n    ${body}`);
    }
  }

  function checkMathString(value, where) {
    const delimited = value.match(/\$\$[\s\S]+?\$\$|\$[^$]+?\$/g) || [];
    for (const segment of delimited) {
      checkTex(segment.startsWith('$$') ? segment.slice(2, -2) : segment.slice(1, -1), where);
    }
    const span = /<span class="math">([\s\S]*?)<\/span>/g;
    let match;
    while ((match = span.exec(value))) {
      checkTex(global.window.F.tex(match[1]), where + ' [span.math]');
    }
  }

  function walkMath(value, where, seen) {
    if (value === null || value === undefined) return;
    if (typeof value === 'string') return checkMathString(value, where);
    if (typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((item, i) => walkMath(item, `${where}[${i}]`, seen));
      return;
    }
    for (const key of Object.keys(value)) walkMath(value[key], `${where}.${key}`, seen);
  }

  const seen = new Set();
  walkMath(LECTURES, 'LECTURES', seen);
  walkMath(CARDS, 'CARDS', seen);
  walkMath(QUIZ, 'QUIZ', seen);
  walkMath(ORAL, 'ORAL', seen);
  walkMath(DEFENSE || [], 'DEFENSE', seen);
  walkMath(NUMERIC_VARIANTS || {}, 'NUMERIC_VARIANTS', seen);

  for (const l of LECTURES) {
    for (const s of l.sections || []) {
      for (const c of s.concepts || []) {
        if (c.formula && !c.formula.includes('$')) {
          checkMathString(global.window.F.inline(c.formula), `${l.id}/${s.id}/${c.term}`);
        }
      }
    }
  }

  /* Raw formula/solution fields that are converted at render time. */
  function checkRawFields(value, where, seen) {
    if (value === null || value === undefined) return;
    if (typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((item, i) => checkRawFields(item, `${where}[${i}]`, seen));
      return;
    }
    for (const key of Object.keys(value)) {
      const item = value[key];
      if (typeof item === 'string' && /^(formula|expr|solution)$/.test(key) &&
          !item.includes('$') && !item.includes('class="math"')) {
        checkTex(global.window.F.tex(item), `${where}.${key}`);
      } else {
        checkRawFields(item, `${where}.${key}`, seen);
      }
    }
  }

  checkRawFields(LECTURES, 'LECTURES', new Set());
  checkRawFields(CARDS, 'CARDS', new Set());
  checkRawFields(QUIZ, 'QUIZ', new Set());
  checkRawFields(ORAL, 'ORAL', new Set());
  checkRawFields(DEFENSE || [], 'DEFENSE', new Set());

  if (mathErrors.length) {
    errors.push(...mathErrors.map(e => 'LaTeX parse error — ' + e));
  }
  console.log(`KaTeX: ${mathCount} expressions checked, ${mathErrors.length} error(s).`);
}

console.table(per);
console.log(`TOTAL: ${LECTURES.length} lectures, ${CARDS.length} cards, ${QUIZ.length} quiz, ${ORAL.length} oral`);

if (warn.length) console.log('WARNINGS:\n' + warn.join('\n'));
if (errors.length) {
  console.error(`\n${errors.length} ERROR(S):\n` + errors.join('\n'));
  process.exit(1);
}
console.log('All integrity checks passed.');
