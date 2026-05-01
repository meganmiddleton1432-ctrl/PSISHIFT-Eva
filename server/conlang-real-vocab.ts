// Real-word vocabulary for "middle eastern" inspirations.
//
// When the user picks Hindi / Sanskrit / Urdu / Arabic / Hebrew / Persian (or
// a mix of them), the conlang generator uses these tables to look up real
// translations instead of pairing random syllables with random meanings.
//
// Keys are lowercase English source words (matching the HSK + function-word
// list); values are real romanized translations. Each table is intentionally
// modest (~110 entries) and covers the high-frequency vocabulary that shows
// up first in the alphabet (40 chars) and the early dictionary tiers.
//
// Sources are common-knowledge dictionary forms; transliterations follow the
// convention the rest of conlang-studio uses (lowercase ASCII, no diacritics
// so the deterministic syllable joiner doesn't choke).

export type MiddleEasternLang =
  | 'hindi' | 'sanskrit' | 'urdu' | 'arabic' | 'hebrew' | 'persian';

const HINDI: Record<string, string> = {
  // Pronouns
  i: 'main', you: 'tum', we: 'hum', they: 've', he: 'vah', she: 'vah', it: 'yah',
  // Verbs
  see: 'dekh', eat: 'khaa', drink: 'pii', go: 'jaa', come: 'aa',
  sleep: 'so', speak: 'bol', love: 'pyaar', give: 'de', take: 'le',
  read: 'parh', write: 'likh', sing: 'gaa', dance: 'naach', run: 'daur',
  walk: 'chal', sit: 'baith', stand: 'kharha', listen: 'sun', watch: 'dekh',
  // Nature / common nouns
  water: 'paani', fire: 'aag', earth: 'zameen', sky: 'aakaash',
  sun: 'suraj', moon: 'chaand', star: 'taara', cloud: 'baadal',
  rain: 'baarish', wind: 'hawa', mountain: 'pahaad', river: 'nadi',
  sea: 'samudra', tree: 'ped', flower: 'phool', leaf: 'patta',
  // People / things
  person: 'insaan', mother: 'maa', father: 'pita',
  food: 'khaana', house: 'ghar', book: 'kitaab', bird: 'chidiya',
  road: 'sadak', friend: 'dost', name: 'naam', heart: 'dil',
  hand: 'haath', eye: 'aankh', head: 'sir', foot: 'pair',
  // Adjectives
  big: 'bada', small: 'chhota', good: 'achha', bad: 'bura',
  beautiful: 'sundar', hot: 'garam', cold: 'thanda', new: 'naya',
  old: 'puraana', white: 'safed', black: 'kaala', red: 'laal',
  blue: 'neela', green: 'hara', sweet: 'meetha', fast: 'tez',
  slow: 'dhima',
  // Numbers
  one: 'ek', two: 'do', three: 'teen', four: 'chaar', five: 'paanch',
  six: 'chhe', seven: 'saat', eight: 'aath', nine: 'nau', ten: 'das',
  // Time / space
  day: 'din', night: 'raat', morning: 'subah', evening: 'shaam',
  year: 'saal', time: 'samay', now: 'abhi', here: 'yahaan', there: 'vahaan',
  // Particles / function
  yes: 'haan', no: 'nahin', and: 'aur', but: 'lekin', or: 'ya',
  if: 'agar', because: 'kyunki', with: 'saath', in: 'mein',
  on: 'par', from: 'se', to: 'ko', not: 'nahin',
  // Concepts
  truth: 'sach', peace: 'shanti', joy: 'khushi',
};

const SANSKRIT: Record<string, string> = {
  i: 'aham', you: 'tvam', we: 'vayam', they: 'te', he: 'sah', she: 'saa', it: 'tat',
  see: 'pashya', eat: 'khaada', drink: 'pibaa', go: 'gam', come: 'aagaccha',
  sleep: 'svap', speak: 'vada', love: 'preman', give: 'dadaati', take: 'grhanaati',
  read: 'pathati', write: 'likhati', sing: 'gayati', dance: 'nrtyati',
  walk: 'gacchati', sit: 'asate', stand: 'tisthati', listen: 'shrnoti', watch: 'pashyati',
  water: 'jala', fire: 'agni', earth: 'prithvi', sky: 'akasha',
  sun: 'surya', moon: 'chandra', star: 'tara', cloud: 'megha',
  rain: 'varsha', wind: 'vayu', mountain: 'parvata', river: 'nadi',
  sea: 'sagara', tree: 'vrksha', flower: 'pushpa', leaf: 'patra',
  person: 'manava', mother: 'mata', father: 'pitr',
  food: 'anna', house: 'griha', book: 'pustaka', bird: 'khaga',
  road: 'marga', friend: 'mitra', name: 'nama', heart: 'hridaya',
  hand: 'hasta', eye: 'netra', head: 'shira', foot: 'pada',
  big: 'mahat', small: 'alpa', good: 'shobhana', bad: 'durjana',
  beautiful: 'sundara', hot: 'ushna', cold: 'shita', new: 'nava',
  old: 'puratana', white: 'shveta', black: 'krishna', red: 'rakta',
  blue: 'nila', green: 'harita', sweet: 'madhura', fast: 'ksipra',
  slow: 'manda',
  one: 'eka', two: 'dvi', three: 'tri', four: 'catur', five: 'panca',
  six: 'shash', seven: 'sapta', eight: 'ashta', nine: 'nava', ten: 'dasha',
  day: 'divasa', night: 'ratri', morning: 'pratah', evening: 'sayam',
  year: 'varsha', time: 'kala', now: 'idanim', here: 'atra', there: 'tatra',
  yes: 'astu', no: 'na', and: 'cha', but: 'kintu', or: 'va',
  if: 'yadi', because: 'yatah', with: 'saha', in: 'antar',
  on: 'upari', from: 'apa', to: 'prati', not: 'na',
  truth: 'satya', peace: 'shanti', joy: 'ananda',
};

const URDU: Record<string, string> = {
  i: 'main', you: 'tum', we: 'hum', they: 'woh', he: 'woh', she: 'woh', it: 'yeh',
  see: 'dekho', eat: 'khao', drink: 'piyo', go: 'jao', come: 'aao',
  sleep: 'so', speak: 'bolo', love: 'mohabbat', give: 'do', take: 'lo',
  read: 'parho', write: 'likho', sing: 'gao', dance: 'nacho',
  walk: 'chalo', sit: 'baitho', stand: 'utho', listen: 'suno', watch: 'dekho',
  water: 'paani', fire: 'aag', earth: 'zameen', sky: 'aasmaan',
  sun: 'sooraj', moon: 'chaand', star: 'sitara', cloud: 'baadal',
  rain: 'baarish', wind: 'hawa', mountain: 'pahaar', river: 'darya',
  sea: 'samandar', tree: 'darakht', flower: 'phool', leaf: 'patta',
  person: 'insaan', mother: 'ammi', father: 'abbu',
  food: 'khaana', house: 'ghar', book: 'kitaab', bird: 'parinda',
  road: 'raasta', friend: 'dost', name: 'naam', heart: 'dil',
  hand: 'haath', eye: 'aankh', head: 'sar', foot: 'pair',
  big: 'bada', small: 'chhota', good: 'accha', bad: 'bura',
  beautiful: 'khoobsoorat', hot: 'garam', cold: 'thanda', new: 'naya',
  old: 'purana', white: 'safed', black: 'kala', red: 'laal',
  blue: 'neela', green: 'sabz', sweet: 'meetha', fast: 'tez',
  slow: 'dheema',
  one: 'aik', two: 'do', three: 'teen', four: 'chaar', five: 'paanch',
  six: 'chhe', seven: 'saat', eight: 'aath', nine: 'nau', ten: 'das',
  day: 'din', night: 'raat', morning: 'subah', evening: 'shaam',
  year: 'saal', time: 'waqt', now: 'abhi', here: 'yahaan', there: 'wahaan',
  yes: 'haan', no: 'nahin', and: 'aur', but: 'magar', or: 'ya',
  if: 'agar', because: 'kyunke', with: 'saath', in: 'mein',
  on: 'par', from: 'se', to: 'ko', not: 'nahin',
  truth: 'sach', peace: 'aman', joy: 'khushi',
};

const ARABIC: Record<string, string> = {
  i: 'ana', you: 'anta', we: 'nahnu', they: 'hum', he: 'huwa', she: 'hiya', it: 'hu',
  see: 'ara', eat: 'akul', drink: 'ashrab', go: 'athhab', come: 'ata',
  sleep: 'anaam', speak: 'atakallam', love: 'hubb', give: 'uti', take: 'ahkudh',
  read: 'aqra', write: 'aktub', sing: 'ughanni', dance: 'arqus',
  walk: 'amshi', sit: 'ajlis', stand: 'aqif', listen: 'astamie', watch: 'ushaahid',
  water: 'maa', fire: 'naar', earth: 'ard', sky: 'samaa',
  sun: 'shams', moon: 'qamar', star: 'najm', cloud: 'sahaba',
  rain: 'matar', wind: 'reeh', mountain: 'jabal', river: 'nahr',
  sea: 'bahr', tree: 'shajara', flower: 'zahra', leaf: 'waraqa',
  person: 'shakhs', mother: 'umm', father: 'ab',
  food: 'taeaam', house: 'bayt', book: 'kitaab', bird: 'tayr',
  road: 'tariq', friend: 'sadiq', name: 'ism', heart: 'qalb',
  hand: 'yad', eye: 'ayn', head: 'ras', foot: 'qadam',
  big: 'kabir', small: 'saghir', good: 'jayyid', bad: 'sayyi',
  beautiful: 'jamil', hot: 'har', cold: 'barid', new: 'jadid',
  old: 'qadim', white: 'abyad', black: 'aswad', red: 'ahmar',
  blue: 'azraq', green: 'akhdar', sweet: 'hilw', fast: 'sari',
  slow: 'batee',
  one: 'wahid', two: 'ithnan', three: 'thalatha', four: 'arba', five: 'khamsa',
  six: 'sitta', seven: 'sabea', eight: 'thamaniya', nine: 'tisea', ten: 'ashara',
  day: 'yawm', night: 'layl', morning: 'sabah', evening: 'masaa',
  year: 'sana', time: 'waqt', now: 'alaan', here: 'huna', there: 'hunaak',
  yes: 'naam', no: 'la', and: 'wa', but: 'lakin', or: 'aw',
  if: 'idha', because: 'liana', with: 'maa', in: 'fi',
  on: 'ala', from: 'min', to: 'ila', not: 'la',
  truth: 'haqq', peace: 'salaam', joy: 'farah',
};

const HEBREW: Record<string, string> = {
  i: 'ani', you: 'ata', we: 'anachnu', they: 'hem', he: 'hu', she: 'hi', it: 'ze',
  see: 'roeh', eat: 'okhel', drink: 'shoteh', go: 'holekh', come: 'ba',
  sleep: 'yashen', speak: 'medaber', love: 'ahava', give: 'noten', take: 'lokeach',
  read: 'koreh', write: 'kotev', sing: 'shar', dance: 'roked',
  walk: 'holekh', sit: 'yoshev', stand: 'omed', listen: 'mazin', watch: 'tzofeh',
  water: 'mayim', fire: 'esh', earth: 'eretz', sky: 'shamayim',
  sun: 'shemesh', moon: 'yareach', star: 'kokhav', cloud: 'anan',
  rain: 'geshem', wind: 'ruach', mountain: 'har', river: 'nahar',
  sea: 'yam', tree: 'etz', flower: 'perach', leaf: 'aleh',
  person: 'adam', mother: 'ima', father: 'aba',
  food: 'okhel', house: 'bayit', book: 'sefer', bird: 'tzipor',
  road: 'derekh', friend: 'chaver', name: 'shem', heart: 'lev',
  hand: 'yad', eye: 'ayin', head: 'rosh', foot: 'regel',
  big: 'gadol', small: 'katan', good: 'tov', bad: 'ra',
  beautiful: 'yafeh', hot: 'cham', cold: 'kar', new: 'chadash',
  old: 'yashan', white: 'lavan', black: 'shachor', red: 'adom',
  blue: 'kachol', green: 'yarok', sweet: 'matok', fast: 'mahir',
  slow: 'iti',
  one: 'echad', two: 'shtayim', three: 'shalosh', four: 'arba', five: 'chamesh',
  six: 'shesh', seven: 'sheva', eight: 'shmone', nine: 'tesha', ten: 'eser',
  day: 'yom', night: 'lailah', morning: 'boker', evening: 'erev',
  year: 'shana', time: 'zman', now: 'akhshav', here: 'kan', there: 'sham',
  yes: 'ken', no: 'lo', and: 've', but: 'aval', or: 'o',
  if: 'im', because: 'ki', with: 'im', in: 'be',
  on: 'al', from: 'mi', to: 'el', not: 'lo',
  truth: 'emet', peace: 'shalom', joy: 'simcha',
};

const PERSIAN: Record<string, string> = {
  i: 'man', you: 'to', we: 'ma', they: 'anha', he: 'u', she: 'u', it: 'an',
  see: 'binam', eat: 'khoram', drink: 'nusham', go: 'ravam', come: 'ayam',
  sleep: 'khabam', speak: 'guyam', love: 'eshq', give: 'daham', take: 'giram',
  read: 'khanam', write: 'nevisam', sing: 'sarayam', dance: 'raqsam',
  walk: 'ravam', sit: 'neshinam', stand: 'istam', listen: 'shenavam', watch: 'binam',
  water: 'ab', fire: 'atash', earth: 'zamin', sky: 'aseman',
  sun: 'khorshid', moon: 'mah', star: 'setareh', cloud: 'abr',
  rain: 'baran', wind: 'baad', mountain: 'kuh', river: 'rud',
  sea: 'darya', tree: 'derakht', flower: 'gol', leaf: 'barg',
  person: 'shakhs', mother: 'madar', father: 'pedar',
  food: 'ghaza', house: 'khane', book: 'ketab', bird: 'parande',
  road: 'rah', friend: 'dust', name: 'nam', heart: 'del',
  hand: 'dast', eye: 'cheshm', head: 'sar', foot: 'pa',
  big: 'bozorg', small: 'kuchak', good: 'khub', bad: 'bad',
  beautiful: 'ziba', hot: 'garm', cold: 'sard', new: 'now',
  old: 'kohne', white: 'sefid', black: 'siyah', red: 'ghermez',
  blue: 'abi', green: 'sabz', sweet: 'shirin', fast: 'tond',
  slow: 'ahesteh',
  one: 'yek', two: 'do', three: 'se', four: 'chahar', five: 'panj',
  six: 'shesh', seven: 'haft', eight: 'hasht', nine: 'noh', ten: 'dah',
  day: 'ruz', night: 'shab', morning: 'sobh', evening: 'asr',
  year: 'sal', time: 'zaman', now: 'aknun', here: 'inja', there: 'anja',
  yes: 'baleh', no: 'na', and: 'va', but: 'amma', or: 'ya',
  if: 'agar', because: 'zira', with: 'ba', in: 'dar',
  on: 'ru', from: 'az', to: 'be', not: 'na',
  truth: 'haqiqat', peace: 'solh', joy: 'shadi',
};

const TABLES: Record<MiddleEasternLang, Record<string, string>> = {
  hindi: HINDI,
  sanskrit: SANSKRIT,
  urdu: URDU,
  arabic: ARABIC,
  hebrew: HEBREW,
  persian: PERSIAN,
};

const ME_KEYS: ReadonlySet<string> = new Set<string>([
  'hindi', 'sanskrit', 'urdu', 'arabic', 'hebrew', 'persian',
  // Aliases that the studio routes here too.
  'farsi', 'devanagari',
]);

function normaliseLang(name: string): MiddleEasternLang | null {
  const k = name.toLowerCase().trim();
  if (k === 'farsi') return 'persian';
  if (k === 'devanagari') return 'hindi';
  if (k === 'hindi' || k === 'sanskrit' || k === 'urdu'
   || k === 'arabic' || k === 'hebrew' || k === 'persian') return k;
  return null;
}

/** True when at least one inspiration is one of the middle-eastern keys. */
export function hasMiddleEasternInspiration(inspirations: string[]): boolean {
  return inspirations.some(i => ME_KEYS.has(i.toLowerCase().trim()));
}

/** Active middle-eastern languages, in the order the user picked them. */
export function activeMiddleEasternLangs(inspirations: string[]): MiddleEasternLang[] {
  const out: MiddleEasternLang[] = [];
  const seen = new Set<MiddleEasternLang>();
  for (const ins of inspirations) {
    const l = normaliseLang(ins);
    if (l && !seen.has(l)) { seen.add(l); out.push(l); }
  }
  return out;
}

/**
 * Look up the real translation of an English source word, biased toward the
 * first matching active language so a Hindi-only pick stays Hindi-flavored
 * but a Hindi+Arabic mix yields a real mix.
 */
export function lookupRealWord(
  english: string,
  inspirations: string[],
  rotation = 0,
): { rom: string; lang: MiddleEasternLang } | null {
  const langs = activeMiddleEasternLangs(inspirations);
  if (langs.length === 0) return null;
  const key = english.toLowerCase().trim();
  if (!key) return null;
  // Try each active language in order, but rotate the start so different
  // English words pull from different languages when several are picked.
  const len = langs.length;
  for (let i = 0; i < len; i++) {
    const lang = langs[(rotation + i) % len];
    const rom = TABLES[lang][key];
    if (rom) return { rom, lang };
  }
  return null;
}

/**
 * Reverse lookup: given a romanization (e.g. "raja"), find the real English
 * meaning in any active middle-eastern language. Used by the alphabet
 * generator so picked syllables that happen to BE real words get their real
 * meaning instead of a random one.
 */
export function lookupMeaningByRoman(
  rom: string,
  inspirations: string[],
): { english: string; lang: MiddleEasternLang } | null {
  const langs = activeMiddleEasternLangs(inspirations);
  if (langs.length === 0) return null;
  const key = rom.toLowerCase().trim();
  if (!key) return null;
  for (const lang of langs) {
    const table = TABLES[lang];
    for (const en in table) {
      if (table[en] === key) return { english: en, lang };
    }
  }
  return null;
}

/**
 * Syllabify a romanization for pronunciation display. Splits after each
 * vowel run (a, e, i, o, u). "raja" -> ["ra", "ja"]; "salaam" -> ["sa","laam"].
 */
export function syllabifyRom(word: string): string[] {
  const syls: string[] = [];
  let cur = '';
  const isVowel = (c: string) => /[aeiou]/i.test(c);
  for (let i = 0; i < word.length; i++) {
    cur += word[i];
    const here = isVowel(word[i]);
    const next = i + 1 < word.length ? isVowel(word[i + 1]) : false;
    if (here && !next && i + 1 < word.length) {
      syls.push(cur);
      cur = '';
    }
  }
  if (cur) {
    if (syls.length > 0) syls[syls.length - 1] += cur;
    else syls.push(cur);
  }
  return syls.length > 0 ? syls : [word];
}
