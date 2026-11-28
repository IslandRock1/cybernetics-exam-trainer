#!/usr/bin/env python3
"""Build the single-file offline Cybernetics Exam Trainer.

Reads styles.css, arena.css, enhancements.css, the bundled KaTeX runtime,
data/*.js, scoring.js, gamify.js, config.json and app.js, then writes
../Cybernetics_Exam_Trainer.html with everything inlined.
"""
from pathlib import Path
import base64
import json
import re

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
KATEX = BASE / "vendor" / "katex"

DATA_FILES = sorted((BASE / "data").glob("*.js"))


def inline_katex_fonts(css: str) -> str:
    """Replace the external KaTeX font URLs with base64 WOFF2 data URIs."""
    pattern = re.compile(
        r'src:url\(fonts/([^)]+?)\.woff2\) format\("woff2"\),'
        r'url\([^)]+?\) format\("woff"\),'
        r'url\([^)]+?\) format\("truetype"\)'
    )

    def replace(match: re.Match) -> str:
        name = match.group(1)
        font = KATEX / "fonts" / f"{name}.woff2"
        if not font.exists():
            return match.group(0)
        encoded = base64.b64encode(font.read_bytes()).decode("ascii")
        return f'src:url(data:font/woff2;base64,{encoded}) format("woff2")'

    return pattern.sub(replace, css)


styles = (
    (BASE / "styles.css").read_text(encoding="utf-8")
    + "\n\n"
    + (BASE / "arena.css").read_text(encoding="utf-8")
    + "\n\n"
    + (BASE / "enhancements.css").read_text(encoding="utf-8")
    + "\n\n"
    + inline_katex_fonts((KATEX / "katex.min.css").read_text(encoding="utf-8"))
)
data = "\n\n".join(f.read_text(encoding="utf-8") for f in DATA_FILES)
katex = (KATEX / "katex.min.js").read_text(encoding="utf-8")
auto_render = (KATEX / "auto-render.min.js").read_text(encoding="utf-8")
scoring = (BASE / "scoring.js").read_text(encoding="utf-8")
gamify = (BASE / "gamify.js").read_text(encoding="utf-8")
app = (BASE / "app.js").read_text(encoding="utf-8")

config_path = BASE / "config.json"
config = {}
if config_path.exists():
    config = json.loads(config_path.read_text(encoding="utf-8"))
config_json = json.dumps(config, ensure_ascii=False, separators=(",", ":"))

html = f"""<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Offline exam trainer for AIS4001 Cybernetics and Robot Control.">
<title>Cybernetics Exam Trainer — AIS4001</title>
<style>
{styles}
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <div class="brand">
      <div class="brand-mark">Σ</div>
      <div>Cybernetics Trainer<small>AIS4001 · exam prep</small></div>
    </div>
    <nav class="tabs" aria-label="Main navigation">
      <button class="tab" data-action="nav" data-route="dashboard">Dashboard</button>
      <button class="tab" data-action="nav" data-route="arena">Arena</button>
      <button class="tab" data-action="nav" data-route="study">Study</button>
      <button class="tab" data-action="nav" data-route="quiz">Quiz</button>
      <button class="tab" data-action="nav" data-route="defense">Defense</button>
      <button class="tab" data-action="nav" data-route="oral">Oral exam</button>
      <button class="tab" data-action="nav" data-route="lab">Lab</button>
      <button class="tab" data-action="nav" data-route="reference">Reference</button>
      <button class="tab" data-action="nav" data-route="progress">Progress</button>
    </nav>
    <div class="top-actions">
      <button class="xp-pill" id="xpPill" data-action="nav" data-route="arena" title="Arena" aria-label="Arena level and XP"></button>
      <button class="btn btn-icon" data-action="toggle-theme" title="Toggle light / dark" aria-label="Toggle theme">◐</button>
      <button class="btn btn-icon" data-action="nav" data-route="settings" title="Settings" aria-label="Settings">⚙</button>
    </div>
  </div>
</header>

<main id="view" class="view"></main>

<footer class="footer">
  Built from the AIS4001 lecture PDFs. Offline-first · progress saved in this browser · leaderboard optional.
</footer>

<script>
{katex}
</script>
<script>
{auto_render}
</script>
<script>
window.TRAINER_CONFIG = {config_json};
</script>
<script>
{data}
</script>
<script>
{scoring}
</script>
<script>
{gamify}
</script>
<script>
{app}
</script>
</body>
</html>
"""

out = ROOT / "Cybernetics_Exam_Trainer.html"
out.write_text(html, encoding="utf-8")
print(f"Wrote {out} ({out.stat().st_size:,} bytes)")
