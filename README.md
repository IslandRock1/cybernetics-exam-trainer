# Cybernetics Exam Trainer — AIS4001

Offline, single-file study app for **AIS4001 Cybernetics and Robot Control**.

> The course material (lecture PDFs and the extracted lecture transcripts) is
> not included in this repository. What is here is the trainer itself and the
> optional Arena server.

**Hosted instance:** <https://cyberneticsleaderboard.oysteinmb.no> — the app and
the shared leaderboard.

- **Dashboard** — exam-aware adaptive plan, review forecast, lecture mastery and a mistake summary.
- **Arena** — optional leaderboard with XP, levels, badges, daily quests, titles, themes, banners, avatar frames and badge showcases.
- **Study** — SM-2 spaced-repetition flashcards with keyboard grading.
- **Quiz** — practice mode with instant feedback, a timed exam mode, shuffled options and numeric variants. Every question can open the lecture slide it came from.
- **Slide viewer** — source tags on cards, quiz questions and reference concepts open the original PDF slide. Questions that cite several slides show all of them.
- **Defense** — project-defense simulator for the individual Q&A, with optional local audio recording.
- **Oral exam** — timed questions, model answers, rubrics and follow-ups.
- **Lab** — interactive PID, pole map, Kalman update, sensor-fusion and Euler/RK4 playgrounds.
- **Reference** — full lecture notes, key takeaways, formula sheets and cheat sheets, with formulas typeset by KaTeX.
- **Progress** — mistake journal, weak spots, recent sessions, import/export and reset.

## Study features

- **Adaptive plan** — uses the exam date, lecture weights and current mastery. It moves from coverage to consolidation to a final-72-hours review and points at the weakest high-weight lectures.
- **Review forecast** — the next seven days of scheduled cards.
- **Mistake journal** — quiz misses, card lapses, weak oral answers and defense misses are collected automatically. A smart drill starts the largest open set, and every entry can be drilled or cleared.
- **Exam mode** — choose a time per question; get a countdown, question navigator, flags and answer changes, with feedback and explanations only after submission.
- **Project defense** — 32 project-specific questions across model, PID, LQR, MPC, Kalman, fusion, implementation and results. Optional microphone recording is local only; nothing is uploaded.
- **Control lab** — move sliders and watch a damped plant, the s-plane, a scalar Kalman update, inverse-variance fusion and Euler/RK4 error update live.

## Arena and gamification

The trainer remains offline-first. The Arena is optional and only needs the
small server in `server/`.

- **XP** from reviews, quiz answers, orals, daily quests and session bonuses.
- **Levels** with a smooth curve and cybernetics-themed titles (Loop Closer,
  Kalman Keeper, Cybernetics Oracle, …).
- **Badges** for study, quiz, oral, defense, mastery, accuracy, streak and level milestones.
- **Daily quests** that rotate each day.
- **Cosmetics** — unlockable app themes (Nebula, Deep Forest, Ember, Solar),
  profile banners, avatar frames and a three-badge showcase. All cosmetics are
  visible in the gallery, including the locked ones and their unlock requirements.
  Pink Glow is a pink image banner with white text; Bullseye and Sharpshooter
  unlock from quiz accuracy (90% across your last 100 answers, with at least 20
  answers needed). Cosmetics are chosen in the Arena and sync to the leaderboard
  profile.
- **Badge showcase** — pick up to three earned badges. They appear on your profile
  and next to your name on the podium and leaderboard.
- **Leaderboard** boards for all-time XP, this week, per lecture, accuracy and
  streak, with a top-three podium. Accuracy is a moving window over the last
  100 quiz answers.
- **Offline queue** — XP earned while the server is down is stored locally and
  synced when it returns.
- **Nickname + recovery code** — no passwords. The recovery code restores the
  profile on another device.

Existing progress is imported as **streak and badges only**; it does not earn
retroactive XP. XP starts from the first time you use the gamified build.

Scores are trusted by the server. It deduplicates and validates events, but it
does not verify that the XP was actually earned. It is an honor-system board.

> The progress export includes your leaderboard token and recovery code. Treat
> the exported JSON as a secret and do not post it publicly.

This leaderboard is **separate from the Robotics Arena**: it has its own server,
port (`8086`), database and player profiles.

### Joining

If the app is served by the server, the API URL is detected automatically. That
is the case for the hosted instance at
<https://cyberneticsleaderboard.oysteinmb.no>. If you open
`Cybernetics_Exam_Trainer.html` as a local file, enter
`https://cyberneticsleaderboard.oysteinmb.no` (or your own server URL) in
**Settings → Arena & leaderboard**.

## LaTeX and formulas

Math is rendered with a bundled copy of **KaTeX**, so it works fully offline.

- New content can write `$...$` for inline math and `$$...$$` for display math
  in any text field: concepts, cards, quiz explanations, oral answers or notes.
- The legacy helpers still work and now emit LaTeX: `F.m(...)`,
  `F.frac(a, b)`, `F.mat([...])` and `F.vec(...)`.
- Existing `<span class="math">…</span>` markup and Unicode formulas are
  converted automatically at render time.
- `node trainer/validate.js` parses every generated expression with KaTeX and
  fails on syntax errors.

## Content

| Module | Topic |
|---|---|
| L1 | Feedback, systems and robots |
| L2 | Modelling of dynamical systems |
| L3 | Numerical simulation |
| L4 | Linear state estimation (Kalman filter) |
| L5 | Feedback control (PID, LQR, MPC) |
| L6 | Sensor fusion |
| L7 | Inverse kinematics |
| L8 | Nonlinear state estimation (EKF, UKF, particle filter) |

## Requirements

- **Python 3.8+** to build the single-file app.
- **Node.js 24+** for the Arena server, the validator and the tests.

## Build

```powershell
# from the Cybernetics folder
python trainer/extract_slides.py   # optional: render the lecture PDFs to WebP
python trainer/build.py
```

`extract_slides.py` needs the lecture PDFs (which are not in the repository)
plus `PyMuPDF` and `Pillow`. It writes `trainer/slides/`, which `build.py`
inlines into the single-file app. If the folder is absent the app still builds;
the slide viewer then shows the source label without an image.

This reads `styles.css`, `arena.css`, `enhancements.css`, the bundled KaTeX
runtime in `vendor/katex/`, `data/*.js`, `scoring.js`, `gamify.js`,
`config.json` and `app.js`, then writes `../Cybernetics_Exam_Trainer.html` with
everything inlined, including KaTeX fonts as base64 WOFF2 and any generated
slide images. The study app needs no server, account or internet connection.

`config.json` can set a default API base:

```json
{
  "apiBase": "",
  "appName": "Cybernetics Arena",
  "port": 8086
}
```

Leave it blank to use the page origin automatically (as the hosted instance
does), or override it in Settings. The default server port is **8086**.

## Server

```powershell
# from the project root
node server/server.js
```

Then open <http://localhost:8086> — or the hosted instance at
<https://cyberneticsleaderboard.oysteinmb.no>. See `server/README.md` for the
LAN setup, firewall rule, admin key, backup and troubleshooting.

## Validate

```powershell
# from the Cybernetics folder
node trainer/validate.js
```

The validator checks lecture/card/quiz/oral/defense IDs, section references,
answer indices, numeric answers, numeric-variant coverage and LaTeX parse
errors, then prints a per-lecture count table.

## Tests

```powershell
node --test server/test
```

This covers the server API and the shared scoring rules (levels, XP, quests,
badges). It uses an in-memory database.
