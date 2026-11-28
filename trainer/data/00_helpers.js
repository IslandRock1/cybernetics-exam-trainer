/* Shared helpers and global data arrays.
   Every lecture file pushes into these arrays, so file order does not matter.

   The F helpers build LaTeX instead of hand-made HTML. Existing content can
   keep using F.m / F.frac / F.mat: their arguments are converted from the
   HTML-and-Unicode style used in the lecture files into LaTeX, then rendered
   by KaTeX (bundled in vendor/katex). New content can also write $...$ or
   $$...$$ directly in any text field. */

window.LECTURES = window.LECTURES || [];
window.CARDS = window.CARDS || [];
window.QUIZ = window.QUIZ || [];
window.ORAL = window.ORAL || [];

(function () {
  'use strict';

  const OPEN = '\u0001';

  /* Unicode symbols that map directly to a LaTeX command. */
  const SYMBOLS = {
    '\u2212': '-', '\u2013': '-', '\u2014': '-',
    '\u00D7': '\\times', '\u00B7': '\\cdot', '\u00B1': '\\pm',
    '\u2192': '\\to', '\u2190': '\\leftarrow', '\u2194': '\\leftrightarrow',
    '\u21A6': '\\mapsto', '\u21D2': '\\Rightarrow', '\u21D4': '\\Leftrightarrow',
    '\u2248': '\\approx', '\u2264': '\\leq', '\u2265': '\\geq',
    '\u2260': '\\neq', '\u226A': '\\ll', '\u226B': '\\gg',
    '\u2272': '\\lesssim', '\u223C': '\\sim', '\u221D': '\\propto',
    '\u221E': '\\infty', '\u2202': '\\partial', '\u2207': '\\nabla',
    '\u222B': '\\int', '\u2211': '\\sum', '\u221A': '\\surd',
    '\u2016': '\\|', '\u2208': '\\in', '\u2200': '\\forall', '\u2203': '\\exists',
    '\u2026': '\\dots', '\u00B0': '^{\\circ}', '\u2032': "'",
    '\u00BD': '\\tfrac{1}{2}',
    '\u2113': '\\ell', '\u211D': '\\mathbb{R}',
    '\u2112': '\\mathcal{L}',
    '\uD835\uDC9E': '\\mathcal{C}', '\uD835\uDCAA': '\\mathcal{O}',
    '\u201C': '"', '\u201D': '"', '\u2018': "'", '\u2019': "'",
    /* Greek */
    '\u03B1': '\\alpha', '\u03B2': '\\beta', '\u03B3': '\\gamma', '\u03B4': '\\delta',
    '\u03B5': '\\varepsilon', '\u03B6': '\\zeta', '\u03B7': '\\eta', '\u03B8': '\\theta',
    '\u03B9': '\\iota', '\u03BA': '\\kappa', '\u03BB': '\\lambda', '\u03BC': '\\mu',
    '\u03BD': '\\nu', '\u03BE': '\\xi', '\u03C0': '\\pi', '\u03C1': '\\rho',
    '\u03C2': '\\varsigma', '\u03C3': '\\sigma', '\u03C4': '\\tau', '\u03C5': '\\upsilon',
    '\u03C6': '\\phi', '\u03D5': '\\phi', '\u03C7': '\\chi', '\u03C8': '\\psi',
    '\u03C9': '\\omega',
    '\u0393': '\\Gamma', '\u0394': '\\Delta', '\u0398': '\\Theta', '\u039B': '\\Lambda',
    '\u039E': '\\Xi', '\u03A0': '\\Pi', '\u03A3': '\\Sigma', '\u03A5': '\\Upsilon',
    '\u03A6': '\\Phi', '\u03A8': '\\Psi', '\u03A9': '\\Omega',
    /* Precomposed accented letters */
    '\u1E8B': '\\dot{x}', '\u1E8F': '\\dot{y}', '\u1E8D': '\\ddot{x}', '\u1E8A': '\\dot{X}',
    '\u1E91': '\\hat{z}', '\u0177': '\\hat{y}', '\u0233': '\\bar{y}',
    '\u1E1F': '\\dot{f}', '\u1E45': '\\dot{n}', '\u1E57': '\\dot{p}',
    '\u00FF': '\\ddot{y}', '\u03AE': '\\acute{\\eta}',
  };

  /* Superscript and subscript digits/letters used in the lecture files. */
  const SUP = {
    '\u2070': '0', '\u00B9': '1', '\u00B2': '2', '\u00B3': '3', '\u2074': '4',
    '\u2075': '5', '\u2076': '6', '\u2077': '7', '\u2078': '8', '\u2079': '9',
    '\u207A': '+', '\u207B': '-', '\u207C': '=', '\u207D': '(', '\u207E': ')',
    '\u207F': 'n', '\u2071': 'i', '\u1D40': 'T', '\u1D57': 't', '\u1D56': 'p',
    '\u02E3': 'x', '\u02B8': 'y',
  };
  const SUB = {
    '\u2080': '0', '\u2081': '1', '\u2082': '2', '\u2083': '3', '\u2084': '4',
    '\u2085': '5', '\u2086': '6', '\u2087': '7', '\u2088': '8', '\u2089': '9',
    '\u208A': '+', '\u208B': '-', '\u208C': '=', '\u2096': 'k', '\u209A': 'p',
    '\u2098': 'm', '\u2099': 'n', '\u1D62': 'i', '\u1D65': 'v', '\u2090': 'a',
    '\u2091': 'e', '\u2092': 'o', '\u2093': 'x', '\u2095': 'h', '\u2097': 'l',
    '\u209B': 's', '\u209C': 't', '\u1D64': 'u', '\u1D63': 'r', '\u2C7C': 'j',
  };

  const ACCENTS = {
    '\u0302': 'hat', '\u0303': 'tilde', '\u0304': 'bar',
    '\u0305': 'overline', '\u0307': 'dot', '\u0308': 'ddot', '\u20D7': 'vec',
  };

  /* A control word must end before the next letter. Keep a trailing space on
     plain commands so "Δt" becomes "\Delta t" rather than "\Deltat". */
  for (const key of Object.keys(SYMBOLS)) {
    if (/^\\[A-Za-z]+$/.test(SYMBOLS[key])) SYMBOLS[key] += ' ';
  }

  const SUP_RUN = /[\u2070\u00B9\u00B2\u00B3\u2074-\u2079\u207A-\u207E\u207F\u2071\u1D40\u1D57\u1D56\u02E3\u02B8]+/g;
  const SUB_RUN = /[\u2080-\u208C\u2090-\u209C\u1D62-\u1D65\u2C7C]+/g;
  const ACCENT_RE = /([^\u0300-\u036F\u20D7])([\u0302\u0303\u0304\u0305\u0307\u0308\u20D7])/g;

  function decodeEntities(value) {
    let t = String(value);
    t = t.replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch (e) { return m; }
    });
    t = t.replace(/&#(\d+);/g, (m, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch (e) { return m; }
    });
    return t
      .replace(/&nbsp;/gi, '\u0001NBSP\u0001')
      .replace(/&minus;/gi, '-')
      .replace(/&times;/gi, '\u00D7')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '\u0001LT\u0001')
      .replace(/&gt;/gi, '\u0001GT\u0001')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'");
  }

  /**
   * Convert the HTML/Unicode math style used in the data files into LaTeX
   * source (without delimiters).
   */
  function tex(value) {
    if (value === null || value === undefined) return '';
    let t = decodeEntities(value);

    /* Protect structure before escaping literal LaTeX characters. */
    t = t
      .replace(/<br\s*\/?>/gi, OPEN + 'BR' + OPEN)
      .replace(/<sub\b[^>]*>/gi, OPEN + 'SUB' + OPEN)
      .replace(/<\/sub>/gi, OPEN + 'ESUB' + OPEN)
      .replace(/<sup\b[^>]*>/gi, OPEN + 'SUP' + OPEN)
      .replace(/<\/sup>/gi, OPEN + 'ESUP' + OPEN)
      .replace(/<(strong|b)\b[^>]*>/gi, OPEN + 'BOLD' + OPEN)
      .replace(/<\/(strong|b)>/gi, OPEN + 'EBOLD' + OPEN)
      .replace(/<(em|i)\b[^>]*>/gi, OPEN + 'ITAL' + OPEN)
      .replace(/<\/(em|i)>/gi, OPEN + 'EITAL' + OPEN)
      .replace(/<[^>]*>/g, '');

    /* "Distributed as" is written with a tilde in the notes. */
    t = t.replace(/~/g, OPEN + 'SIM' + OPEN);

    /* Escape characters that are special in LaTeX math mode. */
    t = t.replace(/[\\{}%#&_^~$]/g, c => '\\' + c);

    /* Put the protected structure back as LaTeX. */
    t = t
      .replace(/\u0001SUB\u0001/g, '_{')
      .replace(/\u0001ESUB\u0001/g, '}')
      .replace(/\u0001SUP\u0001/g, '^{')
      .replace(/\u0001ESUP\u0001/g, '}')
      .replace(/\u0001BOLD\u0001/g, '\\mathbf{')
      .replace(/\u0001EBOLD\u0001/g, '}')
      .replace(/\u0001ITAL\u0001/g, '\\mathit{')
      .replace(/\u0001EITAL\u0001/g, '}')
      .replace(/\u0001BR\u0001/g, '\\\\')
      .replace(/\u0001NBSP\u0001/g, '\\;')
      .replace(/\u0001LT\u0001/g, '\\lt ')
      .replace(/\u0001GT\u0001/g, '\\gt ')
      .replace(/\u0001SIM\u0001/g, '\\sim ');

    /* \sqrt: handle √(...), √((...)x) and √x before the general symbol map. */
    t = t
      .replace(/\u221A\s*\(((?:[^()]|\([^()]*\))*)\)/g, (m, inner) => '\\sqrt{' + inner + '}')
      .replace(/\u221A\s*([A-Za-z0-9])/g, (m, ch) => '\\sqrt{' + ch + '}');

    /* Combining accents: x + U+0302 becomes \hat{x}. */
    t = t.replace(ACCENT_RE, (m, base, mark) => {
      const b = SYMBOLS[base] || base;
      return '\\' + ACCENTS[mark] + '{' + b + '}';
    });

    /* Runs of Unicode super/subscripts become real groups. */
    t = t.replace(SUP_RUN, run => '^{' + Array.from(run).map(ch => SUP[ch] || ch).join('') + '}');
    t = t.replace(SUB_RUN, run => '_{' + Array.from(run).map(ch => SUB[ch] || ch).join('') + '}');

    /* Remaining Unicode symbols. */
    t = t.replace(/[^\x00-\x7F]/gu, ch => SYMBOLS[ch] || ch);

    /* Stray angle brackets are relations, not HTML tags. */
    t = t.replace(/</g, '\\lt ').replace(/>/g, '\\gt ');

    return t;
  }

  function inline(value) {
    const body = tex(value);
    return body ? '$\\displaystyle ' + body + '$' : '';
  }

  window.F = {
    tex: tex,
    inline: inline,
    m: inline,
    vec: inline,
    frac: (a, b) => '$\\displaystyle \\frac{' + tex(a) + '}{' + tex(b) + '}$',
    mat: (rows) => '$\\displaystyle \\begin{bmatrix}' +
      (rows || []).map(row => tex(row)).join(' \\\\ ') +
      '\\end{bmatrix}$',
  };
})();
