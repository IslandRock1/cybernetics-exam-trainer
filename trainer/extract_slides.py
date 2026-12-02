#!/usr/bin/env python3
"""Render the lecture PDFs to small WebP slide images for the trainer.

The PDFs are lecture material and are not part of the repository. Run this
script on a machine that has them (and PyMuPDF + Pillow installed):

    python trainer/extract_slides.py

It writes ``trainer/slides/L1/001.webp`` ... plus ``index.json``. The build
script inlines the images into the single-file app when this folder exists.

The PDFs contain animation overlays: several pages share one slide number. We
keep the last page for each number, which is the fully built slide.
"""
from __future__ import annotations

import io
import json
import re
from pathlib import Path

try:
    import pymupdf
except ImportError:  # pragma: no cover - helpful message for a missing dep
    import fitz as pymupdf  # type: ignore

from PIL import Image

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
OUT = BASE / "slides"

PDFS = {
    "L1": "Lecture_1_AIS4001.pdf",
    "L2": "Lecture_2_AIS4001.pdf",
    "L3": "Lecture_3_AIS4001.pdf",
    "L4": "Lecture_4_AIS2026.pdf",
    "L5": "Lecture_Note___Feedback_Control.pdf",
    "L6": "Lecture_6_AIS4001.pdf",
    "L7": "Lecture_7_Inverse_Kinematics.pdf",
    "L8": "Lecture_Note___Nonlinear_State_Estimation (1).pdf",
}

TARGET_WIDTH = 900
WEBP_QUALITY = 62


def slide_number(page: pymupdf.Page) -> int | None:
    """Read the printed slide number from a page, if it has one.

    Two formats occur in the handouts: ``12 / 43`` at the bottom, or just
    ``12``. Only look at blocks near the bottom of the page so a number in the
    body text is never mistaken for the slide number.
    """
    height = page.rect.height
    for block in page.get_text("blocks"):
        x0, y0, x1, y1, text, *_ = block
        if y0 < height * 0.82:
            continue
        flat = " ".join(str(text).split())
        match = re.search(r"(?:^|\s)(\d{1,3})\s*/\s*\d{1,3}\s*$", flat)
        if match:
            return int(match.group(1))
        if re.fullmatch(r"\d{1,3}", flat):
            return int(flat)
    return None


def render(page: pymupdf.Page) -> bytes:
    zoom = TARGET_WIDTH / page.rect.width
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
    image = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
    # Keep a comfortable maximum height while preserving the slide aspect.
    image.thumbnail((TARGET_WIDTH, 1000), Image.LANCZOS)
    buf = io.BytesIO()
    image.save(buf, "WEBP", quality=WEBP_QUALITY, method=6)
    return buf.getvalue()


def main() -> None:
    if not OUT.exists():
        OUT.mkdir(parents=True)
    index: dict[str, dict[str, object]] = {}
    total_bytes = 0
    total_slides = 0

    for lecture, filename in PDFS.items():
        pdf_path = ROOT / filename
        if not pdf_path.exists():
            print(f"{lecture}: missing {filename} (skipped)")
            continue
        doc = pymupdf.open(pdf_path)
        pages: dict[int, int] = {}
        for i, page in enumerate(doc):
            number = slide_number(page)
            if number is not None:
                pages[number] = i
        if not pages:
            print(f"{lecture}: no printed slide numbers found (skipped)")
            continue

        lecture_dir = OUT / lecture
        lecture_dir.mkdir(parents=True, exist_ok=True)
        slides: dict[str, str] = {}
        lecture_bytes = 0
        for number in sorted(pages):
            data = render(doc[pages[number]])
            name = f"{number:03d}.webp"
            (lecture_dir / name).write_bytes(data)
            slides[str(number)] = f"{lecture}/{name}"
            total_bytes += len(data)
            lecture_bytes += len(data)
        index[lecture] = {
            "lecture": lecture,
            "count": len(slides),
            "slides": slides,
        }
        total_slides += len(slides)
        print(f"{lecture}: {len(slides)} slides, {lecture_bytes // 1024} KB")

    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {total_slides} slides, {total_bytes / 1024 / 1024:.2f} MB, to {OUT}")


if __name__ == "__main__":
    main()
