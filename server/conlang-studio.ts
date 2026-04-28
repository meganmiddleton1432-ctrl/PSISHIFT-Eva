import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import { compileSvgPath, type ConlangStroke } from './conlang-engine';
import { getHskWordlist, type HskWord } from './hsk-wordlist';

const DATA_DIR = path.join(process.cwd(), 'data');
const STUDIO_FILE = path.join(DATA_DIR, 'conlang-studio.json');

// ── Types ──────────────────────────────────────────────────────────────────

export interface StudioSymbol {
  id: string;
  romanization: string;   // 1-3 syllable pronunciation e.g. "ka", "miru"
  meaning: string;         // Core concept e.g. "water, flow, movement"
  phoneme: string;         // IPA e.g. /kɑː/
  ttsText: string;         // Text fed to TTS engine
  category: string;        // nature | action | concept | quantity | grammar
  strokes: ConlangStroke[];
  svgPath: string;
}

export interface DictionaryEntry {
  id: string;
  word: string;            // romanized conlang word
  english: string;         // English translation
  level: 1 | 2 | 3 | 4 | 5 | 6;
  partOfSpeech: string;
  pronunciation: string;   // full pronunciation guide
  symbolIds: string[];     // which alphabet symbols compose this
  example: { conlang: string; english: string };
}

export interface GrammarRule {
  id: string;
  category: string;        // word-order | negation | tense | case | agreement | etc.
  name: string;
  rule: string;
  description: string;
  example: { conlang: string; english: string };
}

export interface ConlangStudioData {
  id: string;
  languageName: string;
  languageDescription: string;
  inspirations: string[];
  scriptStyle: 'logographic' | 'syllabic' | 'alphabetic';
  wordOrder: string;
  toneLanguage: boolean;
  phonologyNotes: string;
  ttsLang: string;          // BCP-47 for TTS voice
  symbols: StudioSymbol[];
  grammar: GrammarRule[];
  dictionary: DictionaryEntry[];
  status: 'setup' | 'symbols' | 'grammar' | 'dictionary' | 'complete';
  createdAt: number;
  lastModified: number;
}

// ── Persistence ────────────────────────────────────────────────────────────

function defaultStudio(): ConlangStudioData {
  return {
    id: `studio-${Date.now()}`,
    languageName: '',
    languageDescription: '',
    inspirations: [],
    scriptStyle: 'syllabic',
    wordOrder: 'SOV',
    toneLanguage: false,
    phonologyNotes: '',
    ttsLang: 'en-US',
    symbols: [],
    grammar: [],
    dictionary: [],
    status: 'setup',
    createdAt: Date.now(),
    lastModified: Date.now(),
  };
}

export function loadStudio(): ConlangStudioData {
  try {
    if (fs.existsSync(STUDIO_FILE)) {
      const raw = fs.readFileSync(STUDIO_FILE, 'utf-8');
      return JSON.parse(raw) as ConlangStudioData;
    }
  } catch (e: any) {
    console.error('[ConlangStudio] Load failed:', e.message);
  }
  return defaultStudio();
}

export function saveStudio(data: ConlangStudioData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    data.lastModified = Date.now();
    fs.writeFileSync(STUDIO_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e: any) {
    console.error('[ConlangStudio] Save failed:', e.message);
  }
}

export function resetStudio(): ConlangStudioData {
  const fresh = defaultStudio();
  saveStudio(fresh);
  return fresh;
}

// ── TTS language mapping ────────────────────────────────────────────────────

const INSPIRATION_TO_TTS: Record<string, string> = {
  'Chinese': 'zh-CN',
  'Mandarin': 'zh-CN',
  'Cantonese': 'zh-TW',
  'Japanese': 'ja-JP',
  'Korean': 'ko-KR',
  'Russian': 'ru-RU',
  'Sanskrit': 'hi-IN',
  'Hindi': 'hi-IN',
  'Arabic': 'ar-SA',
  'Persian': 'fa-IR',
  'Greek': 'el-GR',
  'Latin': 'it-IT',
  'Hawaiian': 'en-US',
  'Swahili': 'sw-KE',
  'Finnish': 'fi-FI',
  'Turkish': 'tr-TR',
};

export function pickTtsLang(inspirations: string[]): string {
  for (const insp of inspirations) {
    if (INSPIRATION_TO_TTS[insp]) return INSPIRATION_TO_TTS[insp];
  }
  return 'en-US';
}

// ── Seeded RNG ─────────────────────────────────────────────────────────────

function seededRng(seed: number) {
  let s = (seed ^ 0xdeadbeef) >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 16), 0x45d9f3b) ^ ((s ^ (s >>> 16)) >>> 16)) >>> 0;
    return s / 0xffffffff;
  };
}

function v(base: number, range: number, rnd: () => number): number {
  return Math.round(base + (rnd() * 2 - 1) * range);
}

// ── Script-family character templates ──────────────────────────────────────
// Each family has 14 distinct templates (index % 14) so 40 chars stay varied.
// Templates are fixed-coordinate strokes that look like the script family,
// with small seeded variation applied to make each unique.

type TStroke = ConlangStroke;

function cjkChar(tpl: number, rnd: () => number): TStroke[] {
  // Chinese / Japanese / Korean — structured box, balanced strokes
  const d = () => v(0, 4, rnd); // small positional drift
  switch (tpl % 14) {
    case 0: return [ // 三 — three horizontals
      { type:'line', x1:20+d(), y1:28,    x2:80+d(), y2:28,    weight:'thick'  },
      { type:'line', x1:15+d(), y1:50,    x2:85+d(), y2:50,    weight:'medium' },
      { type:'line', x1:20+d(), y1:72,    x2:80+d(), y2:72,    weight:'medium' },
    ];
    case 1: return [ // 口 — square box
      { type:'line', x1:25+d(), y1:22,    x2:75+d(), y2:22,    weight:'medium' },
      { type:'line', x1:75+d(), y1:22,    x2:75+d(), y2:78,    weight:'medium' },
      { type:'line', x1:25+d(), y1:78,    x2:75+d(), y2:78,    weight:'medium' },
      { type:'line', x1:25+d(), y1:22,    x2:25+d(), y2:78,    weight:'medium' },
    ];
    case 2: return [ // 十 — cross
      { type:'line', x1:18+d(), y1:40+d(), x2:82+d(), y2:40+d(), weight:'thick'  },
      { type:'line', x1:50+d(), y1:18+d(), x2:50+d(), y2:82+d(), weight:'medium' },
    ];
    case 3: return [ // 人 — falling pair
      { type:'line', x1:50+d(), y1:18,    x2:18+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:50+d(), y1:18,    x2:82+d(), y2:78,    weight:'medium' },
    ];
    case 4: return [ // 主 — dot + vertical + two horizontals
      { type:'dot',  cx:50+d(), cy:20,                           r:4,   weight:'thick'  },
      { type:'line', x1:50+d(), y1:20,    x2:50+d(), y2:78,    weight:'medium' },
      { type:'line', x1:22+d(), y1:44,    x2:78+d(), y2:44,    weight:'medium' },
      { type:'line', x1:18+d(), y1:78,    x2:82+d(), y2:78,    weight:'thick'  },
    ];
    case 5: return [ // 子 — hook + top bar
      { type:'line',   x1:20+d(), y1:28,  x2:80+d(), y2:28,    weight:'thick'  },
      { type:'hook_r', x1:50+d(), y1:28,  x2:50+d(), y2:78,    weight:'medium' },
    ];
    case 6: return [ // 土 — vertical + bar top + bar bottom
      { type:'line', x1:28+d(), y1:22,    x2:72+d(), y2:22,    weight:'thick'  },
      { type:'line', x1:50+d(), y1:22,    x2:50+d(), y2:78,    weight:'medium' },
      { type:'line', x1:18+d(), y1:78,    x2:82+d(), y2:78,    weight:'thick'  },
    ];
    case 7: return [ // 月 — arc + inner line
      { type:'arc',  cx:50+d(), cy:50,   r:28+d(), startAngle:-80, endAngle:80,  weight:'medium' },
      { type:'line', x1:30+d(), y1:50,   x2:70+d(), y2:50,    weight:'thin'   },
    ];
    case 8: return [ // 山 — three verticals
      { type:'line', x1:20+d(), y1:78,    x2:20+d(), y2:35+d(), weight:'medium' },
      { type:'line', x1:50+d(), y1:78,    x2:50+d(), y2:18+d(), weight:'thick'  },
      { type:'line', x1:80+d(), y1:78,    x2:80+d(), y2:35+d(), weight:'medium' },
      { type:'line', x1:15+d(), y1:78,    x2:85+d(), y2:78,    weight:'medium' },
    ];
    case 9: return [ // 工 — I-beam
      { type:'line', x1:18+d(), y1:25,    x2:82+d(), y2:25,    weight:'thick'  },
      { type:'line', x1:50+d(), y1:25,    x2:50+d(), y2:75,    weight:'medium' },
      { type:'line', x1:18+d(), y1:75,    x2:82+d(), y2:75,    weight:'thick'  },
    ];
    case 10: return [ // 日 — box with middle bar
      { type:'line', x1:28+d(), y1:20,    x2:72+d(), y2:20,    weight:'medium' },
      { type:'line', x1:72+d(), y1:20,    x2:72+d(), y2:80,    weight:'medium' },
      { type:'line', x1:28+d(), y1:80,    x2:72+d(), y2:80,    weight:'medium' },
      { type:'line', x1:28+d(), y1:20,    x2:28+d(), y2:80,    weight:'medium' },
      { type:'line', x1:28+d(), y1:50,    x2:72+d(), y2:50,    weight:'thin'   },
    ];
    case 11: return [ // 木 — cross + flanking diagonals
      { type:'line', x1:18+d(), y1:42+d(), x2:82+d(), y2:42+d(), weight:'thick'  },
      { type:'line', x1:50+d(), y1:18+d(), x2:50+d(), y2:82+d(), weight:'medium' },
      { type:'line', x1:50+d(), y1:58+d(), x2:22+d(), y2:80+d(), weight:'thin'   },
      { type:'line', x1:50+d(), y1:58+d(), x2:78+d(), y2:80+d(), weight:'thin'   },
    ];
    case 12: return [ // 女 — sweep + two horizontals
      { type:'sweep', x1:20+d(), y1:38,   x2:80+d(), y2:62,    cx:50+d(), cy:30+d(), weight:'thick'  },
      { type:'line',  x1:15+d(), y1:50,   x2:85+d(), y2:50,    weight:'medium' },
      { type:'line',  x1:22+d(), y1:75,   x2:78+d(), y2:75,    weight:'thin'   },
    ];
    default: return [ // 水 — vertical with three diagonal pairs
      { type:'line', x1:50+d(), y1:18,    x2:50+d(), y2:82,    weight:'thick'  },
      { type:'line', x1:50+d(), y1:35,    x2:25+d(), y2:55,    weight:'thin'   },
      { type:'line', x1:50+d(), y1:35,    x2:75+d(), y2:55,    weight:'thin'   },
      { type:'line', x1:50+d(), y1:55,    x2:18+d(), y2:80,    weight:'thin'   },
      { type:'line', x1:50+d(), y1:55,    x2:82+d(), y2:80,    weight:'thin'   },
    ];
  }
}

function indicChar(tpl: number, rnd: () => number): TStroke[] {
  // Sanskrit / Hindi / Devanagari — TOP BAR is the signature feature
  const d = () => v(0, 3, rnd);
  const topBar: TStroke = { type:'line', x1:12+d(), y1:28, x2:88+d(), y2:28, weight:'thick' };
  switch (tpl % 14) {
    case 0: return [ topBar, // क — bar + hanging vertical + small arc
      { type:'line', x1:50+d(), y1:28,    x2:50+d(), y2:78,    weight:'medium' },
      { type:'arc',  cx:65+d(), cy:52,    r:15,   startAngle:-90, endAngle:90,  weight:'medium' },
    ];
    case 1: return [ topBar, // ग — bar + hanging loop left
      { type:'line', x1:38+d(), y1:28,    x2:38+d(), y2:78,    weight:'medium' },
      { type:'arc',  cx:55+d(), cy:60,    r:18,   startAngle:-100, endAngle:80, weight:'medium' },
    ];
    case 2: return [ topBar, // ट — bar + box below
      { type:'line', x1:30+d(), y1:28,    x2:30+d(), y2:75,    weight:'medium' },
      { type:'line', x1:30+d(), y1:75,    x2:70+d(), y2:75,    weight:'medium' },
      { type:'line', x1:70+d(), y1:28,    x2:70+d(), y2:75,    weight:'medium' },
    ];
    case 3: return [ topBar, // ण — bar + hook + dot
      { type:'hook_r', x1:50+d(), y1:28,  x2:50+d(), y2:75,    weight:'medium' },
      { type:'dot',   cx:70+d(), cy:55,              r:4,        weight:'thick'  },
    ];
    case 4: return [ topBar, // ध — bar + two hanging curves
      { type:'arc',  cx:38+d(), cy:55,    r:18,   startAngle:-90, endAngle:90,  weight:'medium' },
      { type:'arc',  cx:65+d(), cy:58,    r:15,   startAngle:-90, endAngle:85,  weight:'medium' },
    ];
    case 5: return [ topBar, // फ — bar + loop + vertical
      { type:'loop', cx:50+d(), cy:58,    r:18,                weight:'medium' },
      { type:'line', x1:50+d(), y1:28,    x2:50+d(), y2:82,    weight:'thin'   },
    ];
    case 6: return [ topBar, // झ — bar + S-curve below
      { type:'curve', x1:30+d(), y1:28,  x2:70+d(), y2:78,  cx:70+d(), cy:48, weight:'medium' },
      { type:'dot',   cx:35+d(), cy:60,              r:4,        weight:'thick'  },
    ];
    case 7: return [ topBar, // भ — bar + square hook
      { type:'line', x1:35+d(), y1:28,    x2:35+d(), y2:75,    weight:'medium' },
      { type:'line', x1:35+d(), y1:75,    x2:65+d(), y2:75,    weight:'medium' },
      { type:'line', x1:65+d(), y1:55,    x2:65+d(), y2:28,    weight:'thin'   },
    ];
    case 8: return [ topBar, // ष — bar + three downward curves
      { type:'arc',  cx:32+d(), cy:55,    r:14,   startAngle:-90, endAngle:90,  weight:'thin'   },
      { type:'arc',  cx:50+d(), cy:58,    r:14,   startAngle:-90, endAngle:90,  weight:'medium' },
      { type:'arc',  cx:68+d(), cy:55,    r:14,   startAngle:-90, endAngle:90,  weight:'thin'   },
    ];
    case 9: return [ topBar, // ञ — bar + descending sweep + hook
      { type:'sweep', x1:25+d(), y1:28,  x2:75+d(), y2:72,  cx:30+d(), cy:55,  weight:'medium' },
      { type:'hook_l', x1:75+d(), y1:45, x2:55+d(), y2:75,                     weight:'thin'   },
    ];
    case 10: return [ topBar, // ह — bar + large open arc + small arc
      { type:'arc',  cx:50+d(), cy:52,    r:24,   startAngle:-110, endAngle:60,  weight:'medium' },
      { type:'arc',  cx:62+d(), cy:44,    r:10,   startAngle:-70,  endAngle:100, weight:'thin'   },
    ];
    case 11: return [ topBar, // ख — bar + cross below
      { type:'line', x1:50+d(), y1:28,    x2:50+d(), y2:80,    weight:'medium' },
      { type:'line', x1:22+d(), y1:54,    x2:78+d(), y2:54,    weight:'thin'   },
      { type:'dot',  cx:50+d(), cy:80,               r:4,        weight:'thick'  },
    ];
    case 12: return [ topBar, // घ — bar + two loops
      { type:'loop', cx:36+d(), cy:56,    r:16,                weight:'medium' },
      { type:'loop', cx:64+d(), cy:60,    r:12,                weight:'thin'   },
    ];
    default: return [ topBar, // ल — bar + leftward arc with dot
      { type:'arc',  cx:45+d(), cy:58,    r:22,   startAngle:-90, endAngle:120,  weight:'medium' },
      { type:'dot',  cx:68+d(), cy:42,               r:4,         weight:'thick'  },
    ];
  }
}

function arabicChar(tpl: number, rnd: () => number): TStroke[] {
  // Arabic / Persian — flowing sweeps + diacritical dots
  const d = () => v(0, 4, rnd);
  const dots = (n: number, cx: number, cy: number): TStroke[] => {
    const result: TStroke[] = [];
    for (let i = 0; i < n; i++) result.push({ type:'dot', cx: cx + i * 10 + d(), cy: cy + d(), r: 3, weight:'thick' });
    return result;
  };
  switch (tpl % 14) {
    case 0: return [ // ب style — baseline sweep + 1 dot below
      { type:'sweep', x1:12+d(), y1:52,  x2:88+d(), y2:52,  cx:50+d(), cy:62,  weight:'thick'  },
      ...dots(1, 44, 68),
    ];
    case 1: return [ // ت style — sweep + 2 dots above
      { type:'sweep', x1:12+d(), y1:52,  x2:88+d(), y2:52,  cx:50+d(), cy:62,  weight:'thick'  },
      ...dots(2, 38, 35),
    ];
    case 2: return [ // ث style — sweep + 3 dots above
      { type:'sweep', x1:12+d(), y1:52,  x2:88+d(), y2:52,  cx:50+d(), cy:62,  weight:'thick'  },
      ...dots(3, 30, 33),
    ];
    case 3: return [ // ع style — open loop + tail
      { type:'arc',   cx:45+d(), cy:48,  r:20, startAngle:-120, endAngle:120,   weight:'thick'  },
      { type:'sweep', x1:65+d(), y1:55,  x2:88+d(), y2:68,  cx:80+d(), cy:55,  weight:'medium' },
    ];
    case 4: return [ // ق style — double-hump + 2 dots
      { type:'arc',   cx:35+d(), cy:48,  r:16, startAngle:-100, endAngle:90,    weight:'medium' },
      { type:'arc',   cx:62+d(), cy:48,  r:16, startAngle:-90,  endAngle:100,   weight:'medium' },
      ...dots(2, 38, 75),
    ];
    case 5: return [ // ل style — tall hook + base
      { type:'sweep', x1:12+d(), y1:75,  x2:70+d(), y2:75,  cx:25+d(), cy:30,  weight:'thick'  },
      { type:'sweep', x1:70+d(), y1:75,  x2:88+d(), y2:65,  cx:80+d(), cy:70,  weight:'medium' },
    ];
    case 6: return [ // م style — circle + tail
      { type:'loop',  cx:42+d(), cy:55,  r:18,                                  weight:'thick'  },
      { type:'sweep', x1:60+d(), y1:55,  x2:88+d(), y2:68,  cx:78+d(), cy:52,  weight:'medium' },
    ];
    case 7: return [ // ص style — D-shape + tail + dot
      { type:'arc',   cx:42+d(), cy:52,  r:22, startAngle:-90, endAngle:90,     weight:'thick'  },
      { type:'line',  x1:42+d(), y1:30,  x2:42+d(), y2:74,                     weight:'medium' },
      { type:'sweep', x1:64+d(), y1:52,  x2:88+d(), y2:65,  cx:80+d(), cy:52,  weight:'medium' },
    ];
    case 8: return [ // غ style — open arc + dot above
      { type:'arc',   cx:50+d(), cy:55,  r:22, startAngle:-120, endAngle:90,    weight:'thick'  },
      { type:'sweep', x1:72+d(), y1:55,  x2:88+d(), y2:68,  cx:84+d(), cy:60,  weight:'medium' },
      ...dots(1, 44, 28),
    ];
    case 9: return [ // ز style — diagonal drop + loop
      { type:'sweep', x1:50+d(), y1:25,  x2:70+d(), y2:65,  cx:68+d(), cy:38,  weight:'thick'  },
      { type:'arc',   cx:52+d(), cy:65,  r:14, startAngle: 90, endAngle:-90,    weight:'medium' },
    ];
    case 10: return [ // ك style — two-level stroke
      { type:'sweep', x1:12+d(), y1:52,  x2:72+d(), y2:52,  cx:40+d(), cy:62,  weight:'thick'  },
      { type:'line',  x1:72+d(), y1:38,  x2:72+d(), y2:68,                     weight:'medium' },
      { type:'line',  x1:55+d(), y1:38,  x2:85+d(), y2:38,                     weight:'thin'   },
    ];
    case 11: return [ // ن style — half-circle + dot
      { type:'arc',   cx:50+d(), cy:58,  r:24, startAngle:-180, endAngle:0,     weight:'thick'  },
      ...dots(1, 46, 30),
    ];
    case 12: return [ // ش style — three-finger sweep + 3 dots
      { type:'curve', x1:22+d(), y1:55,  x2:78+d(), y2:55,  cx:50+d(), cy:72,  weight:'thick'  },
      ...dots(3, 30, 33),
    ];
    default: return [ // ط style — closed loop with inner dot
      { type:'loop',  cx:45+d(), cy:52,  r:22,                                  weight:'thick'  },
      { type:'line',  x1:67+d(), y1:38,  x2:88+d(), y2:38,                     weight:'medium' },
      { type:'line',  x1:88+d(), y1:38,  x2:88+d(), y2:68,                     weight:'medium' },
    ];
  }
}

function slavicChar(tpl: number, rnd: () => number): TStroke[] {
  // Russian / Greek — angular letterforms, serif-style
  const d = () => v(0, 4, rnd);
  switch (tpl % 14) {
    case 0: return [ // Г — top bar + left vertical
      { type:'line', x1:22+d(), y1:22,  x2:78+d(), y2:22,    weight:'thick'  },
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'medium' },
    ];
    case 1: return [ // Д — arch + two descenders
      { type:'arc',  cx:50+d(), cy:48,  r:26, startAngle:-180, endAngle:0,     weight:'medium' },
      { type:'line', x1:24+d(), y1:74,  x2:14+d(), y2:84,                     weight:'thin'   },
      { type:'line', x1:76+d(), y1:74,  x2:86+d(), y2:84,                     weight:'thin'   },
      { type:'line', x1:24+d(), y1:74,  x2:76+d(), y2:74,                     weight:'medium' },
    ];
    case 2: return [ // Ж — two K shapes mirrored
      { type:'line', x1:50+d(), y1:20,  x2:50+d(), y2:80,    weight:'thick'  },
      { type:'line', x1:50+d(), y1:38,  x2:22+d(), y2:20,    weight:'medium' },
      { type:'line', x1:50+d(), y1:38,  x2:22+d(), y2:80,    weight:'medium' },
      { type:'line', x1:50+d(), y1:38,  x2:78+d(), y2:20,    weight:'medium' },
      { type:'line', x1:50+d(), y1:38,  x2:78+d(), y2:80,    weight:'medium' },
    ];
    case 3: return [ // Щ — three verticals + bottom bar + hook
      { type:'line', x1:20+d(), y1:22,  x2:20+d(), y2:75,    weight:'medium' },
      { type:'line', x1:50+d(), y1:22,  x2:50+d(), y2:75,    weight:'medium' },
      { type:'line', x1:80+d(), y1:22,  x2:80+d(), y2:75,    weight:'medium' },
      { type:'line', x1:20+d(), y1:75,  x2:80+d(), y2:75,    weight:'thick'  },
      { type:'line', x1:80+d(), y1:75,  x2:88+d(), y2:82,    weight:'thin'   },
    ];
    case 4: return [ // Ф — vertical + circle
      { type:'line', x1:50+d(), y1:18,  x2:50+d(), y2:82,    weight:'medium' },
      { type:'loop', cx:50+d(), cy:50,  r:22,                 weight:'thick'  },
    ];
    case 5: return [ // Ц — two verticals + bottom hook
      { type:'line', x1:28+d(), y1:22,  x2:28+d(), y2:75,    weight:'medium' },
      { type:'line', x1:72+d(), y1:22,  x2:72+d(), y2:75,    weight:'medium' },
      { type:'line', x1:28+d(), y1:75,  x2:72+d(), y2:75,    weight:'thick'  },
      { type:'line', x1:72+d(), y1:75,  x2:82+d(), y2:85,    weight:'thin'   },
    ];
    case 6: return [ // Ш — three verticals + base
      { type:'line', x1:20+d(), y1:22,  x2:20+d(), y2:78,    weight:'medium' },
      { type:'line', x1:50+d(), y1:22,  x2:50+d(), y2:78,    weight:'medium' },
      { type:'line', x1:80+d(), y1:22,  x2:80+d(), y2:78,    weight:'medium' },
      { type:'line', x1:20+d(), y1:78,  x2:80+d(), y2:78,    weight:'thick'  },
    ];
    case 7: return [ // Λ — inverted V
      { type:'line', x1:50+d(), y1:18,  x2:18+d(), y2:80,    weight:'thick'  },
      { type:'line', x1:50+d(), y1:18,  x2:82+d(), y2:80,    weight:'thick'  },
    ];
    case 8: return [ // Σ — angled S
      { type:'line', x1:72+d(), y1:22,  x2:22+d(), y2:22,    weight:'thick'  },
      { type:'line', x1:22+d(), y1:22,  x2:60+d(), y2:50,    weight:'medium' },
      { type:'line', x1:60+d(), y1:50,  x2:22+d(), y2:78,    weight:'medium' },
      { type:'line', x1:22+d(), y1:78,  x2:72+d(), y2:78,    weight:'thick'  },
    ];
    case 9: return [ // Ψ — trident
      { type:'line', x1:50+d(), y1:20,  x2:50+d(), y2:80,    weight:'thick'  },
      { type:'arc',  cx:50+d(), cy:44,  r:22, startAngle:-180, endAngle:0,    weight:'medium' },
      { type:'line', x1:18+d(), y1:44,  x2:18+d(), y2:22,    weight:'thin'   },
      { type:'line', x1:82+d(), y1:44,  x2:82+d(), y2:22,    weight:'thin'   },
    ];
    case 10: return [ // Ю — vertical + circle right
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:22+d(), y1:50,  x2:40+d(), y2:50,    weight:'thin'   },
      { type:'arc',  cx:60+d(), cy:50,  r:22, startAngle:-180, endAngle:180,  weight:'medium' },
    ];
    case 11: return [ // Й — N + top arc
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'medium' },
      { type:'line', x1:78+d(), y1:22,  x2:78+d(), y2:78,    weight:'medium' },
      { type:'line', x1:22+d(), y1:22,  x2:78+d(), y2:78,    weight:'medium' },
      { type:'arc',  cx:50+d(), cy:18,  r:18, startAngle:-150, endAngle:-30,  weight:'thin'   },
    ];
    case 12: return [ // Π — pi
      { type:'line', x1:18+d(), y1:22,  x2:82+d(), y2:22,    weight:'thick'  },
      { type:'line', x1:28+d(), y1:22,  x2:28+d(), y2:82,    weight:'medium' },
      { type:'line', x1:72+d(), y1:22,  x2:72+d(), y2:82,    weight:'medium' },
    ];
    default: return [ // Ω — omega
      { type:'arc',  cx:50+d(), cy:46,  r:26, startAngle:-180, endAngle:0,    weight:'thick'  },
      { type:'line', x1:24+d(), y1:72,  x2:18+d(), y2:82,                     weight:'medium' },
      { type:'line', x1:76+d(), y1:72,  x2:82+d(), y2:82,                     weight:'medium' },
      { type:'line', x1:18+d(), y1:82,  x2:40+d(), y2:82,                     weight:'thin'   },
      { type:'line', x1:60+d(), y1:82,  x2:82+d(), y2:82,                     weight:'thin'   },
    ];
  }
}

function latinChar(tpl: number, rnd: () => number): TStroke[] {
  // Hawaiian / Swahili / Finnish / Turkish / Latin — simpler alphabetic forms
  const d = () => v(0, 4, rnd);
  switch (tpl % 14) {
    case 0: return [
      { type:'arc',  cx:50+d(), cy:50,  r:26, startAngle:-90,  endAngle:270,  weight:'medium' },
    ];
    case 1: return [
      { type:'line', x1:25+d(), y1:22,  x2:50+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:75+d(), y1:22,  x2:50+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:32+d(), y1:52,  x2:68+d(), y2:52,    weight:'thin'   },
    ];
    case 2: return [
      { type:'arc',  cx:48+d(), cy:44,  r:22, startAngle:-90,  endAngle:200,  weight:'medium' },
      { type:'line', x1:26+d(), y1:44,  x2:26+d(), y2:80,    weight:'medium' },
    ];
    case 3: return [
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'thick'  },
      { type:'arc',  cx:46+d(), cy:40,  r:22, startAngle:-90,  endAngle:90,   weight:'medium' },
      { type:'arc',  cx:46+d(), cy:64,  r:20, startAngle:-90,  endAngle:90,   weight:'medium' },
    ];
    case 4: return [
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'medium' },
      { type:'line', x1:78+d(), y1:22,  x2:78+d(), y2:78,    weight:'medium' },
      { type:'line', x1:22+d(), y1:50,  x2:78+d(), y2:50,    weight:'thick'  },
    ];
    case 5: return [
      { type:'arc',  cx:52+d(), cy:38,  r:18, startAngle:-90,  endAngle:90,   weight:'medium' },
      { type:'line', x1:34+d(), y1:38,  x2:34+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:34+d(), y1:78,  x2:78+d(), y2:78,    weight:'medium' },
    ];
    case 6: return [
      { type:'sweep', x1:20+d(), y1:22, x2:80+d(), y2:22, cx:50+d(), cy:15,  weight:'thick'  },
      { type:'line',  x1:20+d(), y1:22, x2:50+d(), y2:78,                     weight:'medium' },
      { type:'line',  x1:80+d(), y1:22, x2:50+d(), y2:78,                     weight:'medium' },
    ];
    case 7: return [
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'medium' },
      { type:'line', x1:22+d(), y1:22,  x2:78+d(), y2:48,    weight:'thick'  },
      { type:'line', x1:22+d(), y1:48,  x2:72+d(), y2:48,    weight:'medium' },
    ];
    case 8: return [
      { type:'line', x1:22+d(), y1:22,  x2:78+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:78+d(), y1:22,  x2:22+d(), y2:78,    weight:'thick'  },
    ];
    case 9: return [
      { type:'arc',  cx:50+d(), cy:42,  r:20, startAngle:-90,  endAngle:270,  weight:'medium' },
      { type:'line', x1:50+d(), y1:62,  x2:50+d(), y2:85,    weight:'thick'  },
    ];
    case 10: return [
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'thick'  },
      { type:'line', x1:22+d(), y1:22,  x2:78+d(), y2:22,    weight:'medium' },
      { type:'line', x1:22+d(), y1:50,  x2:65+d(), y2:50,    weight:'medium' },
    ];
    case 11: return [
      { type:'line', x1:22+d(), y1:78,  x2:50+d(), y2:22,    weight:'thick'  },
      { type:'line', x1:78+d(), y1:78,  x2:50+d(), y2:22,    weight:'thick'  },
      { type:'line', x1:22+d(), y1:78,  x2:78+d(), y2:78,    weight:'medium' },
    ];
    case 12: return [
      { type:'arc',  cx:52+d(), cy:62,  r:20, startAngle:-90,  endAngle:210,  weight:'medium' },
      { type:'line', x1:52+d(), y1:22,  x2:52+d(), y2:62,    weight:'thick'  },
      { type:'line', x1:32+d(), y1:44,  x2:72+d(), y2:44,    weight:'thin'   },
    ];
    default: return [
      { type:'line', x1:22+d(), y1:22,  x2:22+d(), y2:78,    weight:'medium' },
      { type:'arc',  cx:52+d(), cy:50,  r:28, startAngle:-90,  endAngle:90,   weight:'medium' },
    ];
  }
}

// ── Style family picker ────────────────────────────────────────────────────

type StyleFamily = 'cjk' | 'indic' | 'arabic' | 'slavic' | 'latin' | 'mixed';

function getStyleFamily(inspirations: string[]): StyleFamily {
  const cjk     = ['Chinese','Mandarin','Cantonese','Japanese','Korean'];
  const indic   = ['Sanskrit','Hindi','Devanagari'];
  const arabic  = ['Arabic','Persian','Hebrew'];
  const slavic  = ['Russian','Greek'];

  const scores: Record<StyleFamily, number> = { cjk:0, indic:0, arabic:0, slavic:0, latin:0, mixed:0 };
  for (const insp of inspirations) {
    if (cjk.includes(insp))    scores.cjk++;
    else if (indic.includes(insp))  scores.indic++;
    else if (arabic.includes(insp)) scores.arabic++;
    else if (slavic.includes(insp)) scores.slavic++;
    else scores.latin++;
  }
  const top = (Object.entries(scores) as [StyleFamily, number][]).sort((a,b) => b[1]-a[1])[0];
  // If multiple families have equal high scores, mix
  const highest = top[1];
  const winners = (Object.entries(scores) as [StyleFamily, number][]).filter(([,v]) => v === highest && v > 0);
  if (winners.length > 1) return 'mixed';
  return highest > 0 ? top[0] : 'latin';
}

export function generateSymbolSVG(
  index: number,
  inspirations: string[]
): { strokes: ConlangStroke[]; svgPath: string } {
  const rnd = seededRng(index * 6521 + 98317);
  const family = getStyleFamily(inspirations);
  const tpl = index % 14;

  let strokes: ConlangStroke[];

  if (family === 'cjk') {
    strokes = cjkChar(tpl, rnd);
  } else if (family === 'indic') {
    strokes = indicChar(tpl, rnd);
  } else if (family === 'arabic') {
    strokes = arabicChar(tpl, rnd);
  } else if (family === 'slavic') {
    strokes = slavicChar(tpl, rnd);
  } else if (family === 'mixed') {
    // Alternate between two dominant families for a blended feel
    const families: ((t: number, r: () => number) => ConlangStroke[])[] = [];
    if (inspirations.some(i => ['Chinese','Mandarin','Cantonese','Japanese','Korean'].includes(i))) families.push(cjkChar);
    if (inspirations.some(i => ['Sanskrit','Hindi'].includes(i))) families.push(indicChar);
    if (inspirations.some(i => ['Arabic','Persian','Hebrew'].includes(i))) families.push(arabicChar);
    if (inspirations.some(i => ['Russian','Greek'].includes(i))) families.push(slavicChar);
    if (families.length === 0) families.push(latinChar);
    strokes = families[index % families.length](tpl, rnd);
  } else {
    strokes = latinChar(tpl, rnd);
  }

  return { strokes, svgPath: compileSvgPath(strokes) };
}

// ── Grok client for structured generation ──────────────────────────────────

function getStudioClient(): OpenAI {
  return new OpenAI({
    baseURL: 'https://api.x.ai/v1',
    apiKey: process.env.XAI_API_KEY,
  });
}

async function askGrokJSON<T>(prompt: string, maxTokens = 4000): Promise<T> {
  const client = getStudioClient();
  const response = await client.chat.completions.create({
    model: 'grok-4-1-fast',
    messages: [
      {
        role: 'system',
        content: 'You are a linguistic expert and conlang designer. Respond ONLY with valid JSON — no prose, no markdown fences, no explanation. Output exactly the JSON structure requested.',
      },
      { role: 'user', content: prompt },
    ],
    max_completion_tokens: maxTokens,
    temperature: 0.8,
  });
  const raw = response.choices[0]?.message?.content?.trim() ?? '[]';
  // Strip markdown fences if present
  const cleaned = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  return JSON.parse(cleaned) as T;
}

// ── Symbol semantic generation ─────────────────────────────────────────────

export async function generateSymbolSemantics(
  inspirations: string[],
  scriptStyle: string,
  count = 40
): Promise<Array<{ romanization: string; meaning: string; phoneme: string; ttsText: string; category: string }>> {
  const inspStr = inspirations.join(', ') || 'mixed world languages';
  const prompt = `You are designing the phonology of a TRULY NOVEL constructed language inspired by: ${inspStr}.
Script style: ${scriptStyle} (${scriptStyle === 'logographic' ? 'each symbol = a concept/morpheme' : scriptStyle === 'syllabic' ? 'each symbol = a syllable sound' : 'each symbol = a phoneme'}).

CRITICAL: Do NOT use boring English-like syllables (ka, ki, ku, ke, ko, ma, mi, etc). Invent EXOTIC, novel phonemes that feel ALIEN and DISTINCT. Draw from the most interesting sounds in world languages:

EXOTIC CONSONANT INVENTORY to draw from:
- Aspirated stops: kha, pha, tha, bhi, dhu, gha
- Retroflex sounds: ʈra, ɖu, ɳe, ʂi (write as 'tra', 'dru', 'nra', 'sri')
- Uvular sounds: qa, qo, χu, ʁi (write as 'qha', 'qro', 'khri', 'ghre')
- Pharyngeal: ħa, ʕu (write as 'hra', 'arh')
- Ejectives: p'a, t'i, k'o (write as "pa'", "ti'", "ko'")
- Lateral fricatives: ɬa, ɮu (write as 'thla', 'zlu')
- Palatalized: kya, tyu, nyo, mwi
- Labiovelars: kwo, gwa, ngwi
- Click-influenced: !ka, |to, ǁsi (write as 'tska', 'tlo', 'tsri')
- Nasalized vowels: ã, õ, ũ (write as 'an', 'on', 'un')
- Front-rounded: ø, y, œ (write as 'eu', 'ue', 'oe')

Generate ${count} symbols with sounds that NO English speaker has ever heard combined this way. Be creative!

Return a JSON array of exactly ${count} objects:
[
  {
    "romanization": "novel 2-5 char romanization using rare letter combos (e.g. 'kha', 'thlu', 'qrim', 'zhre', 'mwon', 'ngyu', 'tska')",
    "meaning": "core concept this symbol represents (e.g. 'water that remembers', 'silent observation', 'inner light')",
    "phoneme": "IPA notation showing the actual sound (e.g. '/k͡xa/', '/ɬu/', '/qrɪm/', '/ʐe/', '/m͡wo/')",
    "ttsText": "what to feed Web Speech API so it speaks the sound aloud — must be SPELLED so an English TTS engine produces an exotic-sounding result. Examples: 'kha' → 'kha', 'thlu' → 'thloo', 'qrim' → 'krrim', 'zhre' → 'zhray', 'mwon' → 'mwon', 'ngyu' → 'ngyoo', 'tska' → 'tska'. AVOID plain English syllables like 'kah' or 'mee'.",
    "category": "nature|action|concept|quantity|grammar|emotion|time|space"
  }
]

ABSOLUTE REQUIREMENTS:
- NEVER use pure English syllables like ka/ki/ku/ke/ko, ma/mi/mo, ta/ti/to alone — they must have additional consonants, clusters, or modifications
- Each romanization MUST be globally unique across all ${count} symbols
- At least 60% of symbols must contain consonant clusters (kh, th, zh, ng, mw, ts, kw, qr, thl, etc) or unusual vowel sequences
- Spread the 8 categories roughly evenly (about ${Math.ceil(count / 8)} per category)
- Meanings should be poetic and evocative, not boring (prefer "moonlight on stone" over "rock")
- ttsText must be carefully spelled so the speech engine produces an audibly exotic result when read aloud`;

  return askGrokJSON<Array<{ romanization: string; meaning: string; phoneme: string; ttsText: string; category: string }>>(prompt, 2000);
}

// ── Grammar generation ─────────────────────────────────────────────────────

export async function generateGrammarRules(
  languageName: string,
  inspirations: string[],
  wordOrder: string,
  toneLanguage: boolean
): Promise<GrammarRule[]> {
  const prompt = `Design 24 grammar rules for a constructed language called "${languageName}", inspired by ${inspirations.join(', ')}.
Word order: ${wordOrder}. Tone language: ${toneLanguage ? 'yes (uses tones to distinguish meaning)' : 'no'}.

Return a JSON array of 24 rule objects:
[
  {
    "id": "g001",
    "category": "word-order|negation|tense|aspect|case|agreement|particles|pronouns|numbers|questions|pluralization|possession|comparison|conditionals|evidentiality",
    "name": "Short rule name (3-6 words)",
    "rule": "The actual grammatical rule in 1-2 sentences",
    "description": "Detailed explanation (2-4 sentences) with linguistic reasoning",
    "example": {
      "conlang": "example sentence in romanized conlang",
      "english": "English translation"
    }
  }
]

Make rules internally consistent. Use a variety of categories. The language should feel coherent and natural-ish.`;

  return askGrokJSON<GrammarRule[]>(prompt, 3000);
}

// ── Dictionary generation (deterministic, no LLM) ──────────────────────────

// Seeded RNG (Mulberry32) for reproducible word generation
function mulberry32(seed: number) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// Build a conlang word from English using deterministic syllable composition
function buildConlangWord(
  english: string,
  symbols: StudioSymbol[],
  pos: string,
  level: number
): { word: string; pronunciation: string; symbolIds: string[] } {
  if (symbols.length === 0) {
    return { word: english, pronunciation: english.toUpperCase(), symbolIds: [] };
  }

  const seed = hashString(english + ':' + level);
  const rnd = mulberry32(seed);

  // Number of syllables based on POS and length:
  //   short function words → 1 syllable
  //   common content words → 2 syllables
  //   complex/advanced words → 2-3 syllables
  let numSyl: number;
  if (pos === 'pronoun' || pos === 'preposition' || pos === 'conjunction' || pos === 'particle' || pos === 'number') {
    numSyl = 1 + (rnd() < 0.3 ? 1 : 0);
  } else if (english.length <= 4) {
    numSyl = 1 + Math.floor(rnd() * 2); // 1-2
  } else if (english.length <= 7) {
    numSyl = 2 + (rnd() < 0.4 ? 1 : 0); // 2-3
  } else {
    numSyl = 2 + Math.floor(rnd() * 2); // 2-3
  }

  const pickedIdx: number[] = [];
  for (let i = 0; i < numSyl; i++) {
    const idx = Math.floor(rnd() * symbols.length);
    pickedIdx.push(idx);
  }

  const syllables = pickedIdx.map(i => symbols[i].romanization);
  const symbolIds = pickedIdx.map(i => symbols[i].id);
  const word = syllables.join('');

  // Pronunciation: insert hyphens between syllables, capitalize the stressed one
  const stressIdx = numSyl > 1 ? Math.floor(rnd() * numSyl) : 0;
  const pronParts = syllables.map((s, i) =>
    i === stressIdx ? s.toUpperCase() : s.toLowerCase()
  );
  const pronunciation = pronParts.join('-');

  return { word, pronunciation, symbolIds };
}

// Deterministic example sentence using simple templates per POS
function buildExample(
  word: string,
  english: string,
  pos: string,
  symbols: StudioSymbol[],
  rnd: () => number
): { conlang: string; english: string } {
  const r1 = symbols.length ? symbols[Math.floor(rnd() * symbols.length)].romanization : 'va';
  const r2 = symbols.length ? symbols[Math.floor(rnd() * symbols.length)].romanization : 'lo';

  switch (pos) {
    case 'verb':
      return {
        conlang: `${r1} ${word}.`,
        english: `I ${english}.`,
      };
    case 'adjective':
      return {
        conlang: `${r1} ${word}.`,
        english: `It is ${english}.`,
      };
    case 'adverb':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `It moves ${english}.`,
      };
    case 'pronoun':
      return {
        conlang: `${word} ${r1}.`,
        english: `${english.charAt(0).toUpperCase() + english.slice(1)} sees.`,
      };
    case 'preposition':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `It rests ${english} the place.`,
      };
    case 'conjunction':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `Day ${english} night.`,
      };
    case 'number':
      return {
        conlang: `${word} ${r1}.`,
        english: `${english.charAt(0).toUpperCase() + english.slice(1)} stars.`,
      };
    case 'interjection':
      return {
        conlang: `${word}!`,
        english: `${english.charAt(0).toUpperCase() + english.slice(1)}!`,
      };
    case 'measure':
      return {
        conlang: `${r1} ${word} ${r2}.`,
        english: `One ${english} of water.`,
      };
    default: // noun
      return {
        conlang: `${r1} ${word}.`,
        english: `The ${english}.`,
      };
  }
}

export async function generateDictionary(
  _languageName: string,
  _inspirations: string[],
  symbols: StudioSymbol[],
  _wordOrder: string
): Promise<DictionaryEntry[]> {
  const wordlist: HskWord[] = getHskWordlist();
  const out: DictionaryEntry[] = [];

  // Per-level counters for stable IDs
  const levelCounters: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

  for (const hsk of wordlist) {
    const built = buildConlangWord(hsk.en, symbols, hsk.pos, hsk.level);
    const exampleRnd = mulberry32(hashString(hsk.en + ':ex'));
    const example = buildExample(built.word, hsk.en, hsk.pos, symbols, exampleRnd);

    levelCounters[hsk.level] = (levelCounters[hsk.level] ?? 0) + 1;
    const idNum = String(levelCounters[hsk.level]).padStart(4, '0');

    out.push({
      id: `w${hsk.level}${idNum}`,
      word: built.word,
      english: hsk.en,
      level: hsk.level,
      partOfSpeech: hsk.pos,
      pronunciation: built.pronunciation,
      symbolIds: built.symbolIds,
      example,
    });
  }

  console.log(`[ConlangStudio] Generated ${out.length} dictionary entries deterministically`);
  return out;
}

// ── URL content fetcher ────────────────────────────────────────────────────

export async function fetchUrlText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ConlangStudio/1.0)' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  // Strip HTML tags
  const text = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, 3000);
}

// ── Text translator ────────────────────────────────────────────────────────

export interface TranslatedToken {
  original: string;
  conlang: string;
  pronunciation: string;
  english: string;
  symbolIds: string[];
  known: boolean;        // found in dictionary
}

export function translateText(text: string, data: ConlangStudioData): TranslatedToken[] {
  // Build lookup map
  const byEnglish = new Map<string, DictionaryEntry>();
  for (const entry of data.dictionary) {
    byEnglish.set(entry.english.toLowerCase(), entry);
    // Also index individual words of multi-word entries
    entry.english.toLowerCase().split(/\s+/).forEach(w => {
      if (!byEnglish.has(w)) byEnglish.set(w, entry);
    });
  }

  const tokens = text.split(/(\s+|[.,!?;:'"()[\]{}\-—])/);
  const result: TranslatedToken[] = [];

  for (const token of tokens) {
    if (!token || /^\s+$/.test(token)) {
      result.push({ original: token, conlang: token, pronunciation: '', english: '', symbolIds: [], known: false });
      continue;
    }
    if (/^[.,!?;:'"()[\]{}\-—]$/.test(token)) {
      result.push({ original: token, conlang: token, pronunciation: '', english: '', symbolIds: [], known: false });
      continue;
    }

    const key = token.toLowerCase().replace(/[^a-z]/g, '');
    const match = byEnglish.get(key);
    if (match) {
      result.push({
        original: token,
        conlang: match.word,
        pronunciation: match.pronunciation,
        english: match.english,
        symbolIds: match.symbolIds,
        known: true,
      });
    } else {
      // Transliterate: map English letters to romanizations of symbols
      const symbolMap = new Map(data.symbols.map(s => [s.romanization[0], s]));
      let transliterated = '';
      for (const ch of key.slice(0, 8)) {
        const sym = symbolMap.get(ch);
        if (sym) transliterated += sym.romanization;
        else transliterated += ch;
      }
      result.push({
        original: token,
        conlang: transliterated || token,
        pronunciation: transliterated,
        english: token,
        symbolIds: [],
        known: false,
      });
    }
  }

  return result;
}
