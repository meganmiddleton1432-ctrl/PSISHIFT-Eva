import fs from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const CONLANG_FILE = path.join(DATA_DIR, 'conlang.json');

// Ornament primitives. These replace the old "big filled circle" dots so
// language variations look distinctly written rather than dotted.
//   diamond  — small filled rhombus (Arabic-style i'jam)
//   teardrop — brush-style downward-pointing tear (CJK 點/dian)
//   tick     — short angled stroke (kana comma)
//   crescent — small open crescent (Indic/Arabic vowel mark)
//   star4    — 4-pointed sparkle (Greek-flavor)
//   bar      — short horizontal bar (Devanagari matra)
//   ring     — small OPEN circle, not filled (Hawaiian/Latin/Cyrillic)
//   wedge    — small triangle (Hebrew-square feel)
//   cross    — tiny + (cartouche dotting)
//   swirl    — micro spiral curl (Persian flourish)
//   dot      — legacy small filled circle (kept as fallback)
export type MarkShape =
  | 'diamond' | 'teardrop' | 'tick' | 'crescent' | 'star4'
  | 'bar' | 'ring' | 'wedge' | 'cross' | 'swirl' | 'dot';

export interface ConlangStroke {
  type: 'line' | 'curve' | 'arc' | 'dot' | 'hook_r' | 'hook_l' | 'loop' | 'sweep' | 'mark';
  x1?: number; y1?: number;
  x2?: number; y2?: number;
  cx?: number; cy?: number;
  cx2?: number; cy2?: number;
  r?: number;
  startAngle?: number;
  endAngle?: number;
  weight?: 'thin' | 'medium' | 'thick';
  // For type='mark' — chooses which ornament glyph to draw at (cx, cy).
  shape?: MarkShape;
}

export interface ConlangSymbol {
  id: string;
  romanization: string;
  phoneme: string;
  name: string;
  meaning?: string;
  strokes: ConlangStroke[];
  svgPath: string;
  createdAt: number;
}

export interface ConlangWord {
  id: string;
  romanization: string;
  symbols: string[];
  gloss: string;
  partOfSpeech: 'noun' | 'verb' | 'adjective' | 'adverb' | 'particle' | 'pronoun' | 'other';
  example?: string;
}

export interface ConlangGrammarRule {
  id: string;
  rule: string;
  description: string;
  example?: string;
}

export interface ConlangData {
  languageName: string;
  languageDescription: string;
  scriptName: string;
  phonologyNotes: string;
  alphabet: ConlangSymbol[];
  vocabulary: ConlangWord[];
  grammar: ConlangGrammarRule[];
  createdAt: number;
  lastModified: number;
  version: number;
}

function defaultConlang(): ConlangData {
  return {
    languageName: '',
    languageDescription: '',
    scriptName: '',
    phonologyNotes: '',
    alphabet: [],
    vocabulary: [],
    grammar: [],
    createdAt: Date.now(),
    lastModified: Date.now(),
    version: 1,
  };
}

function loadConlang(): ConlangData {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(CONLANG_FILE)) {
      return JSON.parse(fs.readFileSync(CONLANG_FILE, 'utf-8'));
    }
  } catch {}
  return defaultConlang();
}

function saveConlang(data: ConlangData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    data.lastModified = Date.now();
    fs.writeFileSync(CONLANG_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e: any) {
    console.error('[Conlang] Save failed:', e.message);
  }
}

function deg2rad(d: number): number { return d * Math.PI / 180; }

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = deg2rad(startDeg);
  const e = deg2rad(endDeg);
  const x1 = cx + r * Math.cos(s);
  const y1 = cy + r * Math.sin(s);
  const x2 = cx + r * Math.cos(e);
  const y2 = cy + r * Math.sin(e);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg > startDeg ? 1 : 0;
  return `M ${x1.toFixed(1)},${y1.toFixed(1)} A ${r},${r} 0 ${large} ${sweep} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}

// Compile a single ornament mark centered at (cx, cy) with footprint ~r.
// Returns an SVG path data fragment (caller stitches them together).
// Shapes are intentionally tiny and crisp — a glyph ornament, never a blob.
function compileMark(cx: number, cy: number, r: number, shape: MarkShape): string {
  const f = (n: number) => n.toFixed(2);
  switch (shape) {
    case 'diamond': {
      // 4-point rhombus, slightly taller than wide for elegance
      const w = r, h = r * 1.15;
      return `M ${f(cx)},${f(cy - h)} L ${f(cx + w)},${f(cy)} L ${f(cx)},${f(cy + h)} L ${f(cx - w)},${f(cy)} Z`;
    }
    case 'teardrop': {
      // Brush dian — pointed top-left, fat bottom-right (CJK feel)
      const a = r * 0.9, b = r * 1.4;
      return `M ${f(cx - a)},${f(cy - a)} Q ${f(cx + b)},${f(cy - b * 0.4)} ${f(cx + b * 0.6)},${f(cy + b * 0.7)} Q ${f(cx - a * 0.4)},${f(cy + b * 0.6)} ${f(cx - a)},${f(cy - a)} Z`;
    }
    case 'tick': {
      // Short angled stroke (kana comma feel) — drawn as a tapered wedge
      const dx = r * 1.4, dy = r * 1.2;
      return `M ${f(cx - dx * 0.4)},${f(cy - dy)} L ${f(cx + dx)},${f(cy + dy * 0.2)} L ${f(cx + dx * 0.4)},${f(cy + dy)} Z`;
    }
    case 'crescent': {
      // Open crescent — outer arc minus inner arc, opens upward
      const ro = r * 1.3, ri = r * 0.85;
      return `M ${f(cx - ro)},${f(cy)} A ${f(ro)},${f(ro)} 0 0 1 ${f(cx + ro)},${f(cy)} A ${f(ri)},${f(ri)} 0 0 0 ${f(cx - ri)},${f(cy)} Z`
        .replace(/ A ([\d.-]+),([\d.-]+) /g, ' A $1 $2 '); // some renderers prefer space-separated radii
    }
    case 'star4': {
      // 4-pointed sparkle — two concave arms
      const o = r * 1.4, i = r * 0.45;
      return `M ${f(cx)},${f(cy - o)} L ${f(cx + i)},${f(cy - i)} L ${f(cx + o)},${f(cy)} L ${f(cx + i)},${f(cy + i)} L ${f(cx)},${f(cy + o)} L ${f(cx - i)},${f(cy + i)} L ${f(cx - o)},${f(cy)} L ${f(cx - i)},${f(cy - i)} Z`;
    }
    case 'bar': {
      // Tiny horizontal bar — Devanagari matra
      const w = r * 1.8, h = r * 0.55;
      return `M ${f(cx - w)},${f(cy - h)} L ${f(cx + w)},${f(cy - h)} L ${f(cx + w)},${f(cy + h)} L ${f(cx - w)},${f(cy + h)} Z`;
    }
    case 'ring': {
      // Open circle (outline only) — needs a hole, drawn as outer-then-inner
      // path with even-odd fill on the consumer side; since we use a single
      // 'fill' on the SVG path, fake the ring by drawing a thin annulus-like
      // shape with two concentric arcs and a Z.
      const ro = r * 1.15, ri = r * 0.65;
      return `M ${f(cx - ro)},${f(cy)} A ${f(ro)},${f(ro)} 0 1 1 ${f(cx + ro)},${f(cy)} A ${f(ro)},${f(ro)} 0 1 1 ${f(cx - ro)},${f(cy)} Z `
           + `M ${f(cx - ri)},${f(cy)} A ${f(ri)},${f(ri)} 0 1 0 ${f(cx + ri)},${f(cy)} A ${f(ri)},${f(ri)} 0 1 0 ${f(cx - ri)},${f(cy)} Z`;
    }
    case 'wedge': {
      // Small filled triangle (Hebrew square-block accent)
      const w = r * 1.2, h = r * 1.2;
      return `M ${f(cx)},${f(cy - h)} L ${f(cx + w)},${f(cy + h * 0.6)} L ${f(cx - w)},${f(cy + h * 0.6)} Z`;
    }
    case 'cross': {
      // Tiny + drawn as two crossed bars
      const a = r * 1.2, b = r * 0.35;
      return `M ${f(cx - a)},${f(cy - b)} L ${f(cx + a)},${f(cy - b)} L ${f(cx + a)},${f(cy + b)} L ${f(cx - a)},${f(cy + b)} Z `
           + `M ${f(cx - b)},${f(cy - a)} L ${f(cx + b)},${f(cy - a)} L ${f(cx + b)},${f(cy + a)} L ${f(cx - b)},${f(cy + a)} Z`;
    }
    case 'swirl': {
      // Half-spiral curl (Persian flourish) — two stacked quarter-arcs
      const r1 = r * 1.3, r2 = r * 0.55;
      return `M ${f(cx + r1)},${f(cy)} A ${f(r1)},${f(r1)} 0 0 1 ${f(cx)},${f(cy + r1)} `
           + `A ${f(r2)},${f(r2)} 0 0 0 ${f(cx)},${f(cy + r1 - 2 * r2)} Z`;
    }
    case 'dot':
    default: {
      // Small filled circle — used as a fallback only
      return `M ${f(cx - r)},${f(cy)} A ${f(r)},${f(r)} 0 1 1 ${f(cx + r)},${f(cy)} A ${f(r)},${f(r)} 0 1 1 ${f(cx - r)},${f(cy)} Z`;
    }
  }
}

export function compileSvgPath(strokes: ConlangStroke[]): string {
  const parts: string[] = [];

  for (const s of strokes) {
    switch (s.type) {
      case 'line': {
        const x1 = s.x1 ?? 20, y1 = s.y1 ?? 20, x2 = s.x2 ?? 80, y2 = s.y2 ?? 80;
        parts.push(`M ${x1},${y1} L ${x2},${y2}`);
        break;
      }
      case 'curve': {
        const x1 = s.x1 ?? 20, y1 = s.y1 ?? 20;
        const x2 = s.x2 ?? 80, y2 = s.y2 ?? 80;
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        if (s.cx2 !== undefined && s.cy2 !== undefined) {
          parts.push(`M ${x1},${y1} C ${cx},${cy} ${s.cx2},${s.cy2} ${x2},${y2}`);
        } else {
          parts.push(`M ${x1},${y1} Q ${cx},${cy} ${x2},${y2}`);
        }
        break;
      }
      case 'arc': {
        const cx = s.cx ?? 50, cy = s.cy ?? 50, r = s.r ?? 25;
        const sa = s.startAngle ?? -90, ea = s.endAngle ?? 90;
        parts.push(arcPath(cx, cy, r, sa, ea));
        break;
      }
      case 'dot': {
        // Legacy primitive — kept tiny so it never reads as a "blob". Most
        // generators now emit `mark` strokes which are styled per-language.
        const cx = s.cx ?? 50, cy = s.cy ?? 50, r = Math.min(s.r ?? 2.2, 2.2);
        parts.push(`M ${cx - r},${cy} A ${r},${r} 0 1 1 ${cx + r},${cy} A ${r},${r} 0 1 1 ${cx - r},${cy} Z`);
        break;
      }
      case 'mark': {
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        const r  = Math.max(1.2, Math.min(s.r ?? 2.4, 3.4)); // clamp so marks stay glyph-sized
        const shape = s.shape ?? 'diamond';
        parts.push(compileMark(cx, cy, r, shape));
        break;
      }
      case 'hook_r': {
        const x1 = s.x1 ?? 20, y1 = s.y1 ?? 20, x2 = s.x2 ?? 70, y2 = s.y2 ?? 80;
        const hookX = x2 + 12, hookY = y2 - 8;
        parts.push(`M ${x1},${y1} Q ${x1},${y2} ${x2},${y2} Q ${hookX},${y2} ${hookX},${hookY}`);
        break;
      }
      case 'hook_l': {
        const x1 = s.x1 ?? 80, y1 = s.y1 ?? 20, x2 = s.x2 ?? 30, y2 = s.y2 ?? 80;
        const hookX = x2 - 12, hookY = y2 - 8;
        parts.push(`M ${x1},${y1} Q ${x1},${y2} ${x2},${y2} Q ${hookX},${y2} ${hookX},${hookY}`);
        break;
      }
      case 'loop': {
        const cx = s.cx ?? 50, cy = s.cy ?? 50;
        const rx = s.r ?? 14, ry = (s.r ?? 14) * 0.7;
        parts.push(`M ${cx},${cy - ry} C ${cx + rx},${cy - ry} ${cx + rx},${cy + ry} ${cx},${cy + ry} C ${cx - rx},${cy + ry} ${cx - rx},${cy - ry} ${cx},${cy - ry} Z`);
        break;
      }
      case 'sweep': {
        const x1 = s.x1 ?? 10, y1 = s.y1 ?? 50;
        const x2 = s.x2 ?? 90, y2 = s.y2 ?? 50;
        const bulge = s.cy ?? 15;
        const midX = (x1 + x2) / 2;
        parts.push(`M ${x1},${y1} Q ${midX},${y1 - bulge} ${x2},${y2}`);
        break;
      }
    }
  }

  return parts.join(' ');
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function getConlang(): ConlangData {
  return loadConlang();
}

export function setLanguageInfo(params: {
  languageName?: string;
  languageDescription?: string;
  scriptName?: string;
  phonologyNotes?: string;
}): ConlangData {
  const data = loadConlang();
  if (params.languageName !== undefined) data.languageName = params.languageName;
  if (params.languageDescription !== undefined) data.languageDescription = params.languageDescription;
  if (params.scriptName !== undefined) data.scriptName = params.scriptName;
  if (params.phonologyNotes !== undefined) data.phonologyNotes = params.phonologyNotes;
  saveConlang(data);
  return data;
}

export function createOrUpdateSymbol(params: {
  id?: string;
  romanization: string;
  phoneme: string;
  name: string;
  meaning?: string;
  strokes: ConlangStroke[];
}): ConlangSymbol {
  const data = loadConlang();
  const svgPath = compileSvgPath(params.strokes);
  const id = params.id || uid();

  const symbol: ConlangSymbol = {
    id,
    romanization: params.romanization,
    phoneme: params.phoneme,
    name: params.name,
    meaning: params.meaning,
    strokes: params.strokes,
    svgPath,
    createdAt: Date.now(),
  };

  const existing = data.alphabet.findIndex(s => s.id === id || s.romanization === params.romanization);
  if (existing >= 0) {
    data.alphabet[existing] = symbol;
  } else {
    data.alphabet.push(symbol);
  }

  saveConlang(data);
  return symbol;
}

export function deleteSymbol(id: string): boolean {
  const data = loadConlang();
  const before = data.alphabet.length;
  data.alphabet = data.alphabet.filter(s => s.id !== id && s.romanization !== id);
  if (data.alphabet.length < before) {
    saveConlang(data);
    return true;
  }
  return false;
}

export function createOrUpdateWord(params: {
  id?: string;
  romanization: string;
  symbols: string[];
  gloss: string;
  partOfSpeech: ConlangWord['partOfSpeech'];
  example?: string;
}): ConlangWord {
  const data = loadConlang();
  const id = params.id || uid();

  const word: ConlangWord = {
    id,
    romanization: params.romanization,
    symbols: params.symbols,
    gloss: params.gloss,
    partOfSpeech: params.partOfSpeech,
    example: params.example,
  };

  const existing = data.vocabulary.findIndex(w => w.id === id || w.romanization === params.romanization);
  if (existing >= 0) {
    data.vocabulary[existing] = word;
  } else {
    data.vocabulary.push(word);
  }

  saveConlang(data);
  return word;
}

export function addGrammarRule(params: {
  rule: string;
  description: string;
  example?: string;
}): ConlangGrammarRule {
  const data = loadConlang();
  const grammarRule: ConlangGrammarRule = {
    id: uid(),
    rule: params.rule,
    description: params.description,
    example: params.example,
  };
  data.grammar.push(grammarRule);
  saveConlang(data);
  return grammarRule;
}

export function translateToConlang(text: string): {
  original: string;
  transliteration: string;
  symbolIds: string[];
  unknown: string[];
} {
  const data = loadConlang();
  const words = text.toLowerCase().trim().split(/\s+/);
  const symbolIds: string[] = [];
  const unknowns: string[] = [];
  const romanParts: string[] = [];

  for (const w of words) {
    const match = data.vocabulary.find(v => v.gloss.toLowerCase() === w || v.romanization.toLowerCase() === w);
    if (match) {
      symbolIds.push(...match.symbols);
      romanParts.push(match.romanization);
    } else {
      for (const char of w) {
        const sym = data.alphabet.find(s => s.romanization.toLowerCase() === char);
        if (sym) {
          symbolIds.push(sym.id);
          romanParts.push(sym.romanization);
        } else {
          unknowns.push(char);
          romanParts.push(`[${char}]`);
        }
      }
    }
  }

  return {
    original: text,
    transliteration: romanParts.join(' '),
    symbolIds,
    unknown: unknowns,
  };
}

export function getConlangSummary(): string {
  const data = loadConlang();
  const lines: string[] = [
    `Language: ${data.languageName || '(unnamed)'}`,
    `Script: ${data.scriptName || '(unnamed)'}`,
    `Alphabet: ${data.alphabet.length} symbol(s)`,
    `Vocabulary: ${data.vocabulary.length} word(s)`,
    `Grammar rules: ${data.grammar.length}`,
  ];
  if (data.alphabet.length > 0) {
    lines.push(`Symbols: ${data.alphabet.map(s => `${s.name}(${s.romanization})`).join(', ')}`);
  }
  return lines.join('\n');
}
