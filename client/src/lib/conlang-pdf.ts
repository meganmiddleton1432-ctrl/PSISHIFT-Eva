import { jsPDF } from 'jspdf';
import {
  renderGlyphToStandaloneSvg,
  type ConlangStroke,
} from './glyph-render';
import {
  type GlyphRenderProfile,
  deriveProfileFromLanguageName,
} from '@shared/glyph-profile';

// ── Types (kept loose so this lib doesn't depend on the page module) ─────

export interface PdfStudioSymbol {
  id: string;
  romanization: string;
  meaning: string;
  phoneme: string;
  ttsText: string;
  category: string;
  svgPath: string;
  strokes?: ConlangStroke[];
}
export interface PdfDictionaryEntry {
  id: string; word: string; english: string; level: number;
  partOfSpeech: string; pronunciation: string; symbolIds: string[];
  example?: { conlang: string; english: string };
}
export interface PdfGrammarRule {
  id: string; category: string; name: string; rule: string;
  description: string; example?: { conlang: string; english: string };
}
export interface PdfParticle {
  id: string; symbolId: string; romanization: string; pronunciation: string;
  function: string; whenToUse: string; position: string;
  examples: { conlang: string; english: string }[];
}
export interface PdfStudio {
  languageName: string;
  languageDescription?: string;
  inspirations?: string[];
  scriptStyle?: string;
  wordOrder?: string;
  symbols?: PdfStudioSymbol[];
  grammar?: PdfGrammarRule[];
  dictionary?: PdfDictionaryEntry[];
  particles?: PdfParticle[];
  renderProfile?: GlyphRenderProfile;
}

// ── Glyph rasterization ──────────────────────────────────────────────────
//
// jsPDF doesn't render arbitrary SVG paths well, so each glyph is drawn
// into an off-screen <canvas> first and added as a PNG. Rendered with
// transparent-look-on-white at 4× the visible PDF size for crispness.

function glyphToPng(
  sym: PdfStudioSymbol,
  profile: GlyphRenderProfile,
  px = 256,
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Prefer the new hand-drawn pipeline when stroke data is present;
    // otherwise fall back to the legacy single-path SVG so older saved
    // languages still print something.
    let svg: string;
    if (sym.strokes && sym.strokes.length > 0) {
      svg = renderGlyphToStandaloneSvg(sym.strokes, profile, px);
    } else if (sym.svgPath) {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${px}" height="${px}">
        <path d="${sym.svgPath}" fill="none" stroke="${profile.inkColor}" stroke-width="3.2"
              stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    } else { resolve(''); return; }
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = px; canvas.height = px;
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); resolve(''); return; }
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, px, px);
      ctx.drawImage(img, 0, 0, px, px);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = e => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
  });
}

function profileFor(studio: PdfStudio): GlyphRenderProfile {
  return studio.renderProfile
    ?? deriveProfileFromLanguageName(studio.languageName ?? '', studio.scriptStyle);
}

async function preRender(
  studio: PdfStudio,
  px = 256,
): Promise<Map<string, string>> {
  const symbols = studio.symbols ?? [];
  const profile = profileFor(studio);
  const out = new Map<string, string>();
  await Promise.all(symbols.map(async s => {
    try { out.set(s.id, await glyphToPng(s, profile, px)); } catch { /* skip */ }
  }));
  return out;
}

// ── Document helpers ─────────────────────────────────────────────────────

const PAGE = { w: 612, h: 792, margin: 48 };
type Doc = jsPDF;

function newDoc(title: string): Doc {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  doc.setProperties({ title, subject: 'Conlang Studio export', creator: 'PSISHIFT-Eva Conlang Studio' });
  return doc;
}

function header(doc: Doc, title: string, subtitle?: string): number {
  doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(30);
  doc.text(title, PAGE.margin, 60);
  if (subtitle) {
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(110);
    doc.text(subtitle, PAGE.margin, 78);
  }
  doc.setDrawColor(220).setLineWidth(0.5);
  doc.line(PAGE.margin, subtitle ? 88 : 70, PAGE.w - PAGE.margin, subtitle ? 88 : 70);
  doc.setTextColor(0);
  return subtitle ? 110 : 92;
}

function footer(doc: Doc, langName: string) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(150);
    doc.text(`${langName} · Conlang Studio`, PAGE.margin, PAGE.h - 24);
    doc.text(`page ${i} of ${pages}`, PAGE.w - PAGE.margin, PAGE.h - 24, { align: 'right' });
    doc.setTextColor(0);
  }
}

function ensureSpace(doc: Doc, y: number, needed: number, langName: string, contTitle: string, contSub?: string): number {
  if (y + needed > PAGE.h - 56) {
    doc.addPage();
    return header(doc, contTitle || langName, contSub);
  }
  return y;
}

function safe(s: string | undefined | null): string {
  return (s ?? '').toString();
}

function fileSafe(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'conlang';
}

// ── Section: Cover ───────────────────────────────────────────────────────
//
// The cover doubles as a quick-reference card: language name big, the
// "memorable signature" — script style, word order, top inspirations, and
// a few hero glyphs — all visible at a glance.

async function drawCover(doc: Doc, studio: PdfStudio, glyphPngs: Map<string, string>) {
  const y0 = 120;
  doc.setFont('helvetica', 'bold').setFontSize(36).setTextColor(20);
  doc.text(studio.languageName || 'Conlang', PAGE.w / 2, y0, { align: 'center' });

  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(110);
  doc.text('A constructed language reference', PAGE.w / 2, y0 + 22, { align: 'center' });

  // Hero glyph row — first 6 symbols centered
  const heroes = (studio.symbols || []).slice(0, 6);
  const heroSize = 56, gap = 14;
  const totalW = heroes.length * heroSize + (heroes.length - 1) * gap;
  const startX = (PAGE.w - totalW) / 2;
  for (let i = 0; i < heroes.length; i++) {
    const png = glyphPngs.get(heroes[i].id);
    if (png) doc.addImage(png, 'PNG', startX + i * (heroSize + gap), y0 + 56, heroSize, heroSize);
  }

  // At-a-glance box
  let by = y0 + 56 + heroSize + 36;
  doc.setDrawColor(220).setLineWidth(0.5);
  doc.roundedRect(PAGE.margin + 20, by, PAGE.w - 2 * PAGE.margin - 40, 150, 8, 8);
  by += 24;
  const lh = 18;
  const labelX = PAGE.margin + 40;
  const valueX = PAGE.margin + 160;
  doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(80);
  doc.text('Script style', labelX, by);
  doc.text('Word order', labelX, by + lh);
  doc.text('Inspirations', labelX, by + lh * 2);
  doc.text('Symbols', labelX, by + lh * 3);
  doc.text('Vocabulary', labelX, by + lh * 4);
  doc.text('Grammar rules', labelX, by + lh * 5);

  doc.setFont('helvetica', 'normal').setTextColor(30);
  doc.text(safe(studio.scriptStyle) || '—', valueX, by);
  doc.text(safe(studio.wordOrder) || '—', valueX, by + lh);
  const inspText = (studio.inspirations || []).slice(0, 6).join(', ') || '—';
  doc.text(doc.splitTextToSize(inspText, PAGE.w - valueX - PAGE.margin - 40), valueX, by + lh * 2);
  doc.text(String(studio.symbols?.length ?? 0), valueX, by + lh * 3);
  doc.text(String(studio.dictionary?.length ?? 0), valueX, by + lh * 4);
  doc.text(String(studio.grammar?.length ?? 0), valueX, by + lh * 5);

  // Description
  if (studio.languageDescription) {
    by += 150 + 24;
    doc.setFont('helvetica', 'italic').setFontSize(10).setTextColor(90);
    const lines = doc.splitTextToSize(studio.languageDescription, PAGE.w - 2 * PAGE.margin - 60);
    doc.text(lines, PAGE.w / 2, by, { align: 'center' });
  }
  doc.setTextColor(0);
}

// ── Section: Alphabet / Characters ───────────────────────────────────────
//
// FORMAT: 5×6 flashcard grid per page. Each cell is glyph-on-top + bold
// romanization + small phoneme + one-word meaning. The grid is the most
// memorizable layout — it mirrors how alphabets are taught everywhere
// (think Devanagari charts, hiragana posters, kana tables).

async function drawAlphabetGrid(doc: Doc, studio: PdfStudio, glyphPngs: Map<string, string>, startNew = false) {
  const symbols = studio.symbols || [];
  if (symbols.length === 0) {
    if (startNew) doc.addPage();
    let y = header(doc, studio.languageName || 'Conlang', 'Alphabet & Phonology');
    doc.setFont('helvetica', 'italic').setFontSize(11).setTextColor(120);
    doc.text('No characters generated yet.', PAGE.margin, y + 20);
    doc.setTextColor(0);
    return;
  }
  // Group by category so the chart reads like a real syllabary.
  const cats = Array.from(new Set(symbols.map(s => s.category || 'core')));
  const cols = 5, rowsPerPage = 6, perPage = cols * rowsPerPage;
  const cellW = (PAGE.w - 2 * PAGE.margin) / cols;
  const cellH = 110;
  let firstPage = !startNew;

  for (const cat of cats) {
    const inCat = symbols.filter(s => (s.category || 'core') === cat);
    if (!inCat.length) continue;
    if (!firstPage) doc.addPage();
    firstPage = false;
    let y = header(doc, studio.languageName || 'Conlang', `Alphabet — ${cat} (${inCat.length})`);
    let i = 0;
    while (i < inCat.length) {
      const onPage = Math.min(perPage, inCat.length - i);
      const rows = Math.ceil(onPage / cols);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols && i < inCat.length; c++) {
          const sym = inCat[i++];
          const x = PAGE.margin + c * cellW;
          const cy = y + r * cellH;
          // Cell border
          doc.setDrawColor(225).setLineWidth(0.5);
          doc.roundedRect(x + 4, cy + 4, cellW - 8, cellH - 8, 6, 6);
          // Glyph
          const png = glyphPngs.get(sym.id);
          if (png) doc.addImage(png, 'PNG', x + (cellW - 60) / 2, cy + 10, 60, 60);
          // Roman
          doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(20);
          doc.text(safe(sym.romanization), x + cellW / 2, cy + 84, { align: 'center' });
          // Phoneme
          doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(120);
          doc.text(safe(sym.phoneme), x + cellW / 2, cy + 96, { align: 'center' });
          // Meaning (first word, truncated)
          const meaning = safe(sym.meaning).split(',')[0].trim();
          if (meaning) {
            doc.setFontSize(7).setTextColor(150);
            doc.text(meaning.slice(0, 16), x + cellW / 2, cy + 105, { align: 'center' });
          }
          doc.setTextColor(0);
        }
      }
      i = i; // (loop already advanced)
      if (i < inCat.length) {
        doc.addPage();
        y = header(doc, studio.languageName || 'Conlang', `Alphabet — ${cat} (continued)`);
      }
    }
  }
}

// ── Section: Grammar ─────────────────────────────────────────────────────
//
// FORMAT: numbered cheat-sheet. Each rule = bold name → indented body →
// italic example. Numbering aids spaced-recall and gives the learner a
// stable index to refer back to ("rule 7 says...").

function drawGrammar(doc: Doc, studio: PdfStudio, startNew = false) {
  if (startNew) doc.addPage();
  let y = header(doc, studio.languageName || 'Conlang', `Grammar — ${studio.grammar?.length ?? 0} rules`);
  const rules = studio.grammar || [];
  if (rules.length === 0) {
    doc.setFont('helvetica', 'italic').setFontSize(11).setTextColor(120);
    doc.text('No grammar rules generated yet.', PAGE.margin, y + 20);
    doc.setTextColor(0);
    return;
  }
  // Group by category for memorability
  const cats = Array.from(new Set(rules.map(r => r.category || 'general')));
  let n = 0;
  for (const cat of cats) {
    y = ensureSpace(doc, y, 36, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Grammar — ${cat}`);
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(110);
    doc.text(cat.toUpperCase(), PAGE.margin, y);
    y += 6;
    doc.setDrawColor(220).line(PAGE.margin, y, PAGE.w - PAGE.margin, y);
    y += 14;
    for (const r of rules.filter(x => (x.category || 'general') === cat)) {
      n++;
      const titleLine = `${n}. ${safe(r.name) || safe(r.rule)}`;
      const bodyLines = doc.splitTextToSize(safe(r.description) || safe(r.rule), PAGE.w - 2 * PAGE.margin - 24);
      const exLines = r.example?.conlang ? doc.splitTextToSize(`${r.example.conlang}  →  ${r.example.english}`, PAGE.w - 2 * PAGE.margin - 24) : [];
      const blockH = 18 + bodyLines.length * 12 + (exLines.length ? exLines.length * 11 + 6 : 0) + 12;
      y = ensureSpace(doc, y, blockH, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Grammar — ${cat} (continued)`);
      doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(20);
      doc.text(titleLine, PAGE.margin, y);
      y += 14;
      doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(60);
      doc.text(bodyLines, PAGE.margin + 18, y);
      y += bodyLines.length * 12 + 2;
      if (exLines.length) {
        doc.setFont('helvetica', 'italic').setFontSize(9).setTextColor(110);
        doc.text(exLines, PAGE.margin + 18, y);
        y += exLines.length * 11 + 4;
      }
      doc.setTextColor(0);
      y += 8;
    }
    y += 10;
  }
}

// ── Section: Dictionary ──────────────────────────────────────────────────
//
// FORMAT: A→Z table grouped by difficulty level. Each row: glyph(s) ·
// bold word · phonetics · POS · gloss · example. This is the standard
// language-learning lookup format — the user can run a finger down the
// "english" column to find a word fast.

async function drawDictionary(doc: Doc, studio: PdfStudio, glyphPngs: Map<string, string>, startNew = false) {
  if (startNew) doc.addPage();
  let y = header(doc, studio.languageName || 'Conlang', `Dictionary — ${studio.dictionary?.length ?? 0} words`);
  const dict = (studio.dictionary || []).slice().sort((a, b) => {
    if (a.level !== b.level) return a.level - b.level;
    return safe(a.english).toLowerCase().localeCompare(safe(b.english).toLowerCase());
  });
  if (dict.length === 0) {
    doc.setFont('helvetica', 'italic').setFontSize(11).setTextColor(120);
    doc.text('No vocabulary generated yet.', PAGE.margin, y + 20);
    doc.setTextColor(0);
    return;
  }
  const symMap = new Map((studio.symbols || []).map(s => [s.id, s]));
  let lastLevel = -1;
  const rowH = 36;
  for (const e of dict) {
    if (e.level !== lastLevel) {
      y = ensureSpace(doc, y, 32, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Dictionary — level ${e.level}`);
      doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(110);
      doc.text(`Level ${e.level}`, PAGE.margin, y);
      y += 6;
      doc.setDrawColor(220).line(PAGE.margin, y, PAGE.w - PAGE.margin, y);
      y += 14;
      lastLevel = e.level;
    }
    y = ensureSpace(doc, y, rowH, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Dictionary — level ${e.level} (cont.)`);

    // Glyph column — first up to 3 glyphs
    const glyphIds = (e.symbolIds || []).slice(0, 3);
    let gx = PAGE.margin;
    for (const id of glyphIds) {
      const png = glyphPngs.get(id);
      if (png) doc.addImage(png, 'PNG', gx, y - 12, 24, 24);
      gx += 26;
    }
    const colTextX = PAGE.margin + 90;
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(20);
    doc.text(safe(e.word), colTextX, y);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(120);
    doc.text(`/${safe(e.pronunciation)}/`, colTextX, y + 12);
    doc.setFont('helvetica', 'italic').setFontSize(8).setTextColor(150);
    doc.text(safe(e.partOfSpeech), colTextX, y + 22);

    const englishX = colTextX + 160;
    doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(20);
    doc.text(safe(e.english), englishX, y);
    if (e.example?.conlang) {
      doc.setFont('helvetica', 'italic').setFontSize(8).setTextColor(110);
      const ex = doc.splitTextToSize(`${e.example.conlang} — ${e.example.english}`, PAGE.w - englishX - PAGE.margin);
      doc.text(ex, englishX, y + 12);
    }
    doc.setTextColor(0);
    doc.setDrawColor(240).setLineWidth(0.3);
    doc.line(PAGE.margin, y + rowH - 8, PAGE.w - PAGE.margin, y + rowH - 8);
    y += rowH;
  }
}

// ── Section: Function Words ──────────────────────────────────────────────
//
// FORMAT: grouped by part-of-speech. Same row layout as dictionary but
// with closed-class POS groupings (pronouns, articles, prepositions, ...).

async function drawFunctionWords(doc: Doc, studio: PdfStudio, glyphPngs: Map<string, string>, startNew = false) {
  if (startNew) doc.addPage();
  const FW_GROUPS: { pos: string; label: string }[] = [
    { pos: 'pronoun',     label: 'Pronouns' },
    { pos: 'article',     label: 'Articles' },
    { pos: 'preposition', label: 'Prepositions' },
    { pos: 'conjunction', label: 'Conjunctions' },
    { pos: 'modal',       label: 'Modal helpers' },
    { pos: 'numeral',     label: 'Numbers' },
    { pos: 'particle',    label: 'Particles' },
    { pos: 'auxiliary',   label: 'Auxiliaries' },
  ];
  let y = header(doc, studio.languageName || 'Conlang', 'Function words');
  const dict = studio.dictionary || [];
  const present = FW_GROUPS.filter(g => dict.some(e => e.partOfSpeech === g.pos));
  if (present.length === 0) {
    doc.setFont('helvetica', 'italic').setFontSize(11).setTextColor(120);
    doc.text('No function words to show — generate the dictionary first.', PAGE.margin, y + 20);
    doc.setTextColor(0);
    return;
  }
  const rowH = 22;
  for (const g of present) {
    const entries = dict.filter(e => e.partOfSpeech === g.pos)
      .sort((a, b) => safe(a.english).localeCompare(safe(b.english)));
    y = ensureSpace(doc, y, 32, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Function words — ${g.label}`);
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(110);
    doc.text(`${g.label}  (${entries.length})`, PAGE.margin, y);
    y += 6;
    doc.setDrawColor(220).line(PAGE.margin, y, PAGE.w - PAGE.margin, y);
    y += 12;
    for (const e of entries) {
      y = ensureSpace(doc, y, rowH, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Function words — ${g.label} (cont.)`);
      // glyphs
      let gx = PAGE.margin;
      for (const id of (e.symbolIds || []).slice(0, 2)) {
        const png = glyphPngs.get(id);
        if (png) doc.addImage(png, 'PNG', gx, y - 12, 18, 18);
        gx += 20;
      }
      const wordX = PAGE.margin + 60;
      doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(20);
      doc.text(safe(e.word), wordX, y);
      doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(120);
      doc.text(`/${safe(e.pronunciation)}/`, wordX + 80, y);
      doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(20);
      doc.text(safe(e.english), wordX + 180, y);
      doc.setTextColor(0);
      y += rowH;
    }
    y += 6;
  }
}

// ── Section: Particles ───────────────────────────────────────────────────

async function drawParticles(doc: Doc, studio: PdfStudio, glyphPngs: Map<string, string>, startNew = false) {
  if (startNew) doc.addPage();
  let y = header(doc, studio.languageName || 'Conlang', `Particles — ${studio.particles?.length ?? 0} entries`);
  const particles = studio.particles || [];
  if (particles.length === 0) {
    doc.setFont('helvetica', 'italic').setFontSize(11).setTextColor(120);
    doc.text('No particles defined yet.', PAGE.margin, y + 20);
    doc.setTextColor(0);
    return;
  }
  for (const p of particles) {
    const exLines = (p.examples || []).slice(0, 3).flatMap(ex =>
      doc.splitTextToSize(`${ex.conlang}  →  ${ex.english}`, PAGE.w - 2 * PAGE.margin - 60)
    );
    const blockH = 18 + 12 + 14 + (exLines.length ? exLines.length * 11 + 8 : 0) + 12;
    y = ensureSpace(doc, y, blockH, studio.languageName || 'Conlang', studio.languageName || 'Conlang', 'Particles (cont.)');
    const png = glyphPngs.get(p.symbolId);
    if (png) doc.addImage(png, 'PNG', PAGE.margin, y - 12, 36, 36);
    doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(20);
    doc.text(safe(p.romanization), PAGE.margin + 48, y);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(120);
    doc.text(`/${safe(p.pronunciation)}/   ·   ${safe(p.position)}`, PAGE.margin + 48, y + 12);
    y += 28;
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(60);
    const fnLines = doc.splitTextToSize(safe(p.function), PAGE.w - 2 * PAGE.margin - 12);
    doc.text(fnLines, PAGE.margin + 48, y);
    y += fnLines.length * 12 + 2;
    if (p.whenToUse) {
      doc.setFont('helvetica', 'italic').setFontSize(9).setTextColor(110);
      const wuLines = doc.splitTextToSize(`Use when: ${p.whenToUse}`, PAGE.w - 2 * PAGE.margin - 12);
      doc.text(wuLines, PAGE.margin + 48, y);
      y += wuLines.length * 11 + 2;
    }
    if (exLines.length) {
      doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(80);
      doc.text(exLines, PAGE.margin + 48, y);
      y += exLines.length * 11;
    }
    doc.setTextColor(0);
    doc.setDrawColor(230).line(PAGE.margin, y + 4, PAGE.w - PAGE.margin, y + 4);
    y += 18;
  }
}

// ── Section: Phrases ─────────────────────────────────────────────────────
//
// FORMAT: large-print conversation card. Each phrase = English question
// → translated reply, with a divider between cards. Optimized for
// flashcard-style memorization and oral practice.

async function drawPhrases(
  doc: Doc,
  studio: PdfStudio,
  glyphPngs: Map<string, string>,
  phraseCategories: { id: string; label: string; phrases: string[] }[],
  translateFn: (en: string) => { conlang: string; pronunciation: string; symbolIds: string[] },
  startNew = false,
) {
  if (startNew) doc.addPage();
  let y = header(doc, studio.languageName || 'Conlang', 'Conversational phrases');
  if ((studio.dictionary?.length ?? 0) === 0 || (studio.symbols?.length ?? 0) === 0) {
    doc.setFont('helvetica', 'italic').setFontSize(11).setTextColor(120);
    doc.text('Generate alphabet + dictionary first to populate phrases.', PAGE.margin, y + 20);
    doc.setTextColor(0);
    return;
  }
  for (const cat of phraseCategories) {
    y = ensureSpace(doc, y, 32, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Phrases — ${cat.label}`);
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(110);
    doc.text(cat.label, PAGE.margin, y);
    y += 6;
    doc.setDrawColor(220).line(PAGE.margin, y, PAGE.w - PAGE.margin, y);
    y += 14;
    for (const en of cat.phrases) {
      const t = translateFn(en);
      const conlangLines = doc.splitTextToSize(t.conlang || '—', PAGE.w - 2 * PAGE.margin - 12);
      const pronLines = t.pronunciation ? doc.splitTextToSize(`/${t.pronunciation}/`, PAGE.w - 2 * PAGE.margin - 12) : [];
      const blockH = 14 + conlangLines.length * 13 + (pronLines.length ? pronLines.length * 10 + 4 : 0) + 14;
      y = ensureSpace(doc, y, blockH, studio.languageName || 'Conlang', studio.languageName || 'Conlang', `Phrases — ${cat.label} (cont.)`);
      doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(120);
      doc.text(en, PAGE.margin, y);
      y += 14;
      doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(20);
      doc.text(conlangLines, PAGE.margin + 12, y);
      y += conlangLines.length * 13;
      if (pronLines.length) {
        doc.setFont('helvetica', 'italic').setFontSize(9).setTextColor(110);
        doc.text(pronLines, PAGE.margin + 12, y);
        y += pronLines.length * 10 + 2;
      }
      doc.setDrawColor(240).line(PAGE.margin, y + 2, PAGE.w - PAGE.margin, y + 2);
      y += 12;
      doc.setTextColor(0);
    }
    y += 6;
  }
}

// ── Public entry points ──────────────────────────────────────────────────

export async function downloadAlphabetPdf(studio: PdfStudio): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Alphabet`);
  const pngs = await preRender(studio);
  await drawAlphabetGrid(doc, studio, pngs);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-alphabet.pdf`);
}

export async function downloadGrammarPdf(studio: PdfStudio): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Grammar`);
  drawGrammar(doc, studio);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-grammar.pdf`);
}

export async function downloadParticlesPdf(studio: PdfStudio): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Particles`);
  const pngs = await preRender(studio, 128);
  await drawParticles(doc, studio, pngs);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-particles.pdf`);
}

export async function downloadDictionaryPdf(studio: PdfStudio): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Dictionary`);
  const pngs = await preRender(studio, 96);
  await drawDictionary(doc, studio, pngs);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-dictionary.pdf`);
}

export async function downloadFunctionWordsPdf(studio: PdfStudio): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Function words`);
  const pngs = await preRender(studio, 96);
  await drawFunctionWords(doc, studio, pngs);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-function-words.pdf`);
}

export async function downloadPhrasesPdf(
  studio: PdfStudio,
  phraseCategories: { id: string; label: string; phrases: string[] }[],
  translateFn: (en: string) => { conlang: string; pronunciation: string; symbolIds: string[] },
): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Phrases`);
  const pngs = await preRender(studio, 128);
  await drawPhrases(doc, studio, pngs, phraseCategories, translateFn);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-phrases.pdf`);
}

// One mega-PDF with everything in memorable order: cover → alphabet →
// grammar → particles → function-words → dictionary → phrases.
export async function downloadFullReferencePdf(
  studio: PdfStudio,
  phraseCategories: { id: string; label: string; phrases: string[] }[],
  translateFn: (en: string) => { conlang: string; pronunciation: string; symbolIds: string[] },
): Promise<void> {
  const doc = newDoc(`${studio.languageName} — Reference`);
  const pngs = await preRender(studio, 192);
  await drawCover(doc, studio, pngs);
  await drawAlphabetGrid(doc, studio, pngs, true);
  drawGrammar(doc, studio, true);
  await drawParticles(doc, studio, pngs, true);
  await drawFunctionWords(doc, studio, pngs, true);
  await drawDictionary(doc, studio, pngs, true);
  await drawPhrases(doc, studio, pngs, phraseCategories, translateFn, true);
  footer(doc, studio.languageName || 'Conlang');
  doc.save(`${fileSafe(studio.languageName)}-reference.pdf`);
}
