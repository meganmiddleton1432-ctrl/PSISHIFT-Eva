import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import { compileSvgPath, type ConlangStroke } from './conlang-engine';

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

// ── Seeded deterministic character generator ────────────────────────────────

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 16), 0x45d9f3b) ^ ((s ^ (s >>> 16)) >>> 16)) >>> 0;
    return s / 0xffffffff;
  };
}

function chooseStrokeType(
  rnd: () => number,
  hasChinese: boolean,
  hasCurved: boolean,
  hasAngular: boolean
): ConlangStroke['type'] {
  const r = rnd();
  if (hasChinese) {
    const pick = ['line', 'line', 'line', 'curve', 'dot', 'hook_r', 'hook_l'];
    return pick[Math.floor(r * pick.length)] as ConlangStroke['type'];
  }
  if (hasCurved) {
    const pick = ['curve', 'curve', 'arc', 'sweep', 'loop', 'dot'];
    return pick[Math.floor(r * pick.length)] as ConlangStroke['type'];
  }
  if (hasAngular) {
    const pick = ['line', 'line', 'arc', 'hook_r', 'hook_l'];
    return pick[Math.floor(r * pick.length)] as ConlangStroke['type'];
  }
  const all: ConlangStroke['type'][] = ['line', 'curve', 'arc', 'dot', 'hook_r', 'hook_l', 'loop', 'sweep'];
  return all[Math.floor(r * all.length)];
}

function snap(x: number, grid = 5): number {
  return Math.round(x / grid) * grid;
}

function generateStroke(
  type: ConlangStroke['type'],
  rnd: () => number,
  strokeIdx: number,
  totalStrokes: number
): ConlangStroke {
  // Divide the 100×100 viewBox into horizontal bands per stroke
  const bandH = 80 / totalStrokes;
  const bandY = 10 + strokeIdx * bandH;
  const midY = snap(bandY + bandH / 2);
  const weight: ConlangStroke['weight'] = strokeIdx === 0 ? 'thick' : (rnd() > 0.6 ? 'thin' : 'medium');

  switch (type) {
    case 'line': {
      const horiz = rnd() > 0.35;
      const x1 = snap(12 + rnd() * 20), x2 = snap(68 + rnd() * 20);
      const y1 = snap(bandY + rnd() * bandH * 0.4);
      const y2 = horiz ? y1 : snap(bandY + bandH * 0.6 + rnd() * bandH * 0.4);
      return { type, x1, y1, x2, y2, weight };
    }
    case 'curve': {
      const x1 = snap(10 + rnd() * 15), y1 = snap(bandY + rnd() * bandH * 0.3);
      const x2 = snap(70 + rnd() * 20), y2 = snap(bandY + bandH * 0.6 + rnd() * bandH * 0.3);
      const cx = snap(30 + rnd() * 40), cy = snap(bandY + rnd() * bandH);
      return { type, x1, y1, x2, y2, cx, cy, weight };
    }
    case 'arc': {
      const cx = snap(30 + rnd() * 40), cy = midY;
      const r = snap(12 + rnd() * 18, 2);
      const startAngle = snap(-180 + rnd() * 60, 15);
      const endAngle = snap(0 + rnd() * 120, 15);
      return { type, cx, cy, r, startAngle, endAngle, weight };
    }
    case 'dot': {
      const cx = snap(25 + rnd() * 50), cy = midY;
      const r = 3 + Math.floor(rnd() * 3);
      return { type, cx, cy, r, weight: 'thick' };
    }
    case 'hook_r': {
      const x1 = snap(15 + rnd() * 15), y1 = snap(bandY + rnd() * bandH * 0.2);
      const x2 = snap(55 + rnd() * 20), y2 = snap(bandY + bandH * 0.7);
      return { type, x1, y1, x2, y2, weight };
    }
    case 'hook_l': {
      const x1 = snap(70 + rnd() * 15), y1 = snap(bandY + rnd() * bandH * 0.2);
      const x2 = snap(20 + rnd() * 20), y2 = snap(bandY + bandH * 0.7);
      return { type, x1, y1, x2, y2, weight };
    }
    case 'loop': {
      const cx = snap(30 + rnd() * 40), cy = midY;
      const r = snap(8 + rnd() * 12, 2);
      return { type, cx, cy, r, weight };
    }
    case 'sweep': {
      const x1 = snap(10 + rnd() * 10), y1 = snap(bandY + rnd() * bandH * 0.3);
      const x2 = snap(70 + rnd() * 20), y2 = snap(bandY + bandH * 0.7);
      const cx = snap(20 + rnd() * 30), cy = snap(bandY + bandH * 0.5);
      return { type, x1, y1, x2, y2, cx, cy, weight };
    }
    default:
      return { type: 'line', x1: 15, y1: midY, x2: 85, y2: midY, weight: 'medium' };
  }
}

export function generateSymbolSVG(
  index: number,
  inspirations: string[]
): { strokes: ConlangStroke[]; svgPath: string } {
  const rnd = seededRng(index * 7919 + 31337);
  const hasChinese = inspirations.some(i => ['Chinese', 'Mandarin', 'Cantonese', 'Japanese', 'Korean'].includes(i));
  const hasCurved = inspirations.some(i => ['Arabic', 'Persian', 'Sanskrit', 'Hindi'].includes(i));
  const hasAngular = inspirations.some(i => ['Russian', 'Greek', 'Hebrew', 'Finnish'].includes(i));

  const strokeCount = 2 + Math.floor(rnd() * 3);
  const strokes: ConlangStroke[] = [];

  for (let s = 0; s < strokeCount; s++) {
    const type = chooseStrokeType(rnd, hasChinese, hasCurved, hasAngular);
    strokes.push(generateStroke(type, rnd, s, strokeCount));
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
  const prompt = `Design ${count} unique alphabet symbols for a constructed language inspired by: ${inspStr}.
Script style: ${scriptStyle} (${scriptStyle === 'logographic' ? 'each symbol = a concept/morpheme' : scriptStyle === 'syllabic' ? 'each symbol = a syllable sound' : 'each symbol = a phoneme'}).

Return a JSON array of exactly ${count} objects:
[
  {
    "romanization": "short 1-3 char romanized form (e.g. 'ka', 'zu', 'mir')",
    "meaning": "core concept(s) this symbol represents (e.g. 'water, flow, movement')",
    "phoneme": "IPA notation (e.g. '/kɑː/')",
    "ttsText": "how to pronounce it in English-readable phonetics (e.g. 'kah', 'zee', 'meer')",
    "category": "nature|action|concept|quantity|grammar|emotion|time|space"
  }
]

Requirements:
- Each romanization must be unique and pronounceable
- Spread categories evenly
- Inspiration languages: ${inspStr} — let these influence phonology (e.g. Chinese inspiration → tonal syllables like 'ma', 'ba', 'xi'; Sanskrit → 'cha', 'bha', 'kri'; Russian → 'zhe', 'shch', 'vra')
- Make ttsText very clear and easy to say aloud`;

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

// ── Dictionary generation ──────────────────────────────────────────────────

export async function generateDictionary(
  languageName: string,
  inspirations: string[],
  symbols: StudioSymbol[],
  wordOrder: string
): Promise<DictionaryEntry[]> {
  const romList = symbols.slice(0, 20).map(s => `${s.romanization}(${s.meaning.split(',')[0].trim()})`).join(', ');
  const levelCounts = [20, 20, 20, 20, 20, 20];
  const levelThemes = [
    'L1: basic greetings, numbers 1-10, colors, body parts, family members — very high frequency',
    'L2: common verbs, weather, food/drink, household items, time words (today, now, yesterday)',
    'L3: emotions, abstract nouns, prepositions, conjunctions, nature/environment words',
    'L4: professional/academic vocabulary, complex verbs, nuanced adjectives, philosophical concepts',
    'L5: rare vocabulary, specialized domains (science, art, politics), idiomatic expressions',
    'L6: archaic forms, poetic vocabulary, technical/philosophical terms, highly nuanced distinctions',
  ];

  const allWords: DictionaryEntry[] = [];

  for (let level = 1; level <= 6; level++) {
    const count = levelCounts[level - 1];
    const theme = levelThemes[level - 1];
    const prompt = `Create ${count} vocabulary words for Level ${level} of a conlang called "${languageName}" (inspired by ${inspirations.join(', ')}, word order: ${wordOrder}).

Available root syllables from the alphabet (use 1-3 of these combined to form words): ${romList}

${theme}

Return a JSON array of ${count} objects:
[
  {
    "id": "w${level}001",
    "word": "romanized word (combine 1-3 root syllables or invent short forms)",
    "english": "English translation",
    "level": ${level},
    "partOfSpeech": "noun|verb|adjective|adverb|particle|pronoun|number|conjunction|interjection",
    "pronunciation": "clear phonetic pronunciation guide (e.g. 'kah-MEE-ro')",
    "symbolIds": [],
    "example": {
      "conlang": "example sentence using this word (romanized)",
      "english": "English translation of example"
    }
  }
]

Make words feel like they belong to the same language family. Use the inspiration languages to influence sounds.`;

    try {
      const levelWords = await askGrokJSON<DictionaryEntry[]>(prompt, 2500);
      levelWords.forEach((w, i) => {
        w.id = `w${level}${String(i + 1).padStart(3, '0')}`;
        w.level = level as 1 | 2 | 3 | 4 | 5 | 6;
      });
      allWords.push(...levelWords);
    } catch (e: any) {
      console.error(`[ConlangStudio] Dictionary L${level} generation failed:`, e.message);
    }
  }

  return allWords;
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
