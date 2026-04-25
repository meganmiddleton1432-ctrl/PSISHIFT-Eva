import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const CONLANG_FILE = path.join(DATA_DIR, 'conlang.json');

export interface ConlangStroke {
  type: 'line' | 'curve' | 'arc' | 'dot' | 'hook_r' | 'hook_l' | 'loop' | 'sweep';
  x1?: number; y1?: number;
  x2?: number; y2?: number;
  cx?: number; cy?: number;
  cx2?: number; cy2?: number;
  r?: number;
  startAngle?: number;
  endAngle?: number;
  weight?: 'thin' | 'medium' | 'thick';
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
        const cx = s.cx ?? 50, cy = s.cy ?? 50, r = s.r ?? 4;
        parts.push(`M ${cx - r},${cy} A ${r},${r} 0 1 1 ${cx + r},${cy} A ${r},${r} 0 1 1 ${cx - r},${cy} Z`);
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
