/**
 * Per-language phoneme banks — these encode each natural language's
 * DISTINCTIVE syllable shapes so that a Japanese-inspired conlang actually
 * sounds Japanese, a Hawaiian-inspired one sounds Polynesian, etc.
 *
 * Each entry is [romanization, ttsText (Web-Speech-friendly), IPA-ish].
 * Banks are designed to be ~30-50 entries each so a single-language pick
 * has plenty of variety AND combining 2-3 picks still gives a clean blend.
 *
 * Used by pickPhonemeBank() in server/conlang-studio.ts. When the user
 * picks an inspiration that has a per-language bank, those entries take
 * priority over the generic family bank. Multiple matched languages are
 * INTERLEAVED so each flavour shows up in the final symbol set.
 */

export type PhonEntry = [string, string, string];

export const LANG_PHONEMES: Record<string, PhonEntry[]> = {
  // ── East Asian ────────────────────────────────────────────────────────
  // Japanese — pure CV (no clusters), syllable-final n, palatalized -ya/-yu/-yo.
  japanese: [
    ['ka','kah','/ka/'], ['ki','kee','/ki/'], ['ku','koo','/ku/'], ['ke','keh','/ke/'], ['ko','koh','/ko/'],
    ['sa','sah','/sa/'], ['shi','shee','/ʃi/'], ['su','soo','/su/'], ['se','seh','/se/'], ['so','soh','/so/'],
    ['ta','tah','/ta/'], ['chi','chee','/tʃi/'], ['tsu','tsoo','/tsu/'], ['te','teh','/te/'], ['to','toh','/to/'],
    ['na','nah','/na/'], ['ni','nee','/ni/'], ['nu','noo','/nu/'], ['ne','neh','/ne/'], ['no','noh','/no/'],
    ['ha','hah','/ha/'], ['hi','hee','/hi/'], ['fu','foo','/ɸu/'], ['he','heh','/he/'], ['ho','hoh','/ho/'],
    ['ma','mah','/ma/'], ['mi','mee','/mi/'], ['mu','moo','/mu/'], ['me','meh','/me/'], ['mo','moh','/mo/'],
    ['ya','yah','/ja/'], ['yu','yoo','/ju/'], ['yo','yoh','/jo/'],
    ['ra','rah','/ɾa/'], ['ri','ree','/ɾi/'], ['ru','roo','/ɾu/'], ['re','reh','/ɾe/'], ['ro','roh','/ɾo/'],
    ['wa','wah','/wa/'], ['wo','woh','/wo/'], ['n','en','/ɴ/'],
    ['kyo','kyoh','/kjo/'], ['sha','shah','/ʃa/'], ['cho','choh','/tʃo/'], ['ja','jah','/dʒa/'],
  ],

  // Korean — CV with rich final consonants -k -l -m -n -ng -p -t.
  korean: [
    ['ga','gah','/ka/'], ['na','nah','/na/'], ['da','dah','/ta/'], ['ra','rah','/ɾa/'], ['ma','mah','/ma/'],
    ['ba','bah','/pa/'], ['sa','sah','/sa/'], ['ja','jah','/tɕa/'], ['cha','chah','/tɕʰa/'],
    ['ka','kah','/kʰa/'], ['ta','tah','/tʰa/'], ['pa','pah','/pʰa/'], ['ha','hah','/ha/'],
    ['gak','gahk','/kak/'], ['kim','keem','/kim/'], ['nam','nahm','/nam/'], ['han','hahn','/han/'],
    ['mul','mool','/mul/'], ['bom','bohm','/pom/'], ['son','sohn','/son/'], ['jin','jeen','/tɕin/'],
    ['kang','kahng','/kaŋ/'], ['hong','hohng','/hoŋ/'], ['jong','johng','/tɕoŋ/'],
    ['gwang','gwahng','/kwaŋ/'], ['hwa','hwah','/hwa/'], ['twi','twee','/twi/'],
    ['seon','sun','/sʌn/'], ['eo','uh','/ʌ/'], ['eu','eu','/ɯ/'], ['ae','eh','/ɛ/'], ['oe','weh','/we/'],
    ['nyeon','nyun','/njʌn/'], ['ryeong','ryung','/ɾjʌŋ/'], ['myeong','myung','/mjʌŋ/'],
    ['pyeong','pyung','/pʰjʌŋ/'], ['hyeon','hyun','/hjʌn/'], ['gyeong','gyung','/kjʌŋ/'],
  ],

  // Mandarin — pinyin-style: tonal CV(N), distinctive palatals x/q/zh.
  mandarin: [
    ['ma','mah','/ma/'], ['mi','mee','/mi/'], ['mu','moo','/mu/'], ['mo','moh','/mo/'],
    ['ni','nee','/ni/'], ['na','nah','/na/'], ['nu','noo','/ny/'],
    ['ta','tah','/tʰa/'], ['ti','tee','/tʰi/'], ['tu','too','/tʰu/'],
    ['da','dah','/ta/'], ['di','dee','/ti/'], ['du','doo','/tu/'],
    ['shi','shrr','/ʂi/'], ['shu','shoo','/ʂu/'], ['sha','shah','/ʂa/'],
    ['xi','shee','/ɕi/'], ['xu','shyoo','/ɕy/'], ['xia','shyah','/ɕja/'], ['xie','shyeh','/ɕje/'],
    ['qi','chee','/tɕʰi/'], ['qu','chyoo','/tɕʰy/'], ['qing','ching','/tɕʰiŋ/'],
    ['zhi','jrr','/tʂi/'], ['zhu','joo','/tʂu/'], ['zhong','jong','/tʂoŋ/'],
    ['ji','jee','/tɕi/'], ['jiang','jyang','/tɕjaŋ/'], ['jian','jyen','/tɕjɛn/'],
    ['feng','fong','/fəŋ/'], ['ren','run','/ʐən/'], ['hao','how','/xau/'],
    ['hai','hi','/xai/'], ['hua','hwah','/xwa/'], ['huang','hwahng','/xwaŋ/'],
    ['lao','laow','/lau/'], ['lan','lahn','/lan/'], ['liang','lyang','/ljaŋ/'],
    ['guo','gwoh','/kwo/'], ['guang','gwahng','/kwaŋ/'], ['kong','kohng','/kʰoŋ/'],
    ['ying','ying','/iŋ/'], ['yan','yen','/jɛn/'], ['yuan','ywen','/ɥɛn/'],
  ],

  // Cantonese — many -ng / -k / -t finals; ng- onsets.
  cantonese: [
    ['ngo','ngoh','/ŋɔ/'], ['nei','nay','/nei/'], ['hou','hoh','/hou/'], ['mou','moh','/mou/'],
    ['sik','sek','/sɪk/'], ['jung','jung','/tsʊŋ/'], ['gwai','gwai','/kwai/'], ['lok','lohk','/lɔk/'],
    ['mat','maht','/mat/'], ['gam','gahm','/kam/'], ['dou','doh','/tou/'], ['fai','fai','/fai/'],
    ['hak','hahk','/hak/'], ['cheung','chyung','/tsʰœŋ/'], ['leung','lyung','/lœŋ/'],
    ['yeung','yung','/jœŋ/'], ['heung','hyung','/hœŋ/'], ['gei','gay','/kei/'],
    ['tai','tai','/tai/'], ['dai','dai','/tai/'], ['siu','siu','/siu/'], ['yiu','yiu','/jiu/'],
    ['fok','fohk','/fɔk/'], ['mok','mohk','/mɔk/'], ['kwok','kwohk','/kʰwɔk/'],
    ['ngan','ngahn','/ŋan/'], ['ngam','ngahm','/ŋam/'], ['ngok','ngohk','/ŋɔk/'],
    ['cheuk','chyuk','/tsʰœk/'], ['jyut','joot','/tsyt/'], ['syun','syun','/syn/'],
  ],

  // Vietnamese — monosyllabic, rich diphthongs, -ng/-nh finals.
  vietnamese: [
    ['ban','bahn','/ɓan/'], ['hai','high','/hai/'], ['com','kohm','/kɔm/'], ['ong','ohng','/ɔŋ/'],
    ['nguyen','nwen','/ŋwjen/'], ['thanh','tahn','/tʰaɲ/'], ['viet','vyet','/vjet/'],
    ['anh','ahn','/aɲ/'], ['em','em','/em/'], ['nha','nyah','/ɲa/'], ['nhi','nyee','/ɲi/'],
    ['phuc','fook','/fuk/'], ['phuong','fwung','/fɨəŋ/'], ['tuyet','twyet','/twiət/'],
    ['hieu','hyew','/hjew/'], ['minh','meen','/miɲ/'], ['linh','leen','/liɲ/'],
    ['trang','chahng','/ʈaŋ/'], ['truong','chwung','/ʈɨəŋ/'], ['duc','duck','/ɗuk/'],
    ['quan','kwahn','/kwan/'], ['quoc','kwohk','/kwok/'], ['quynh','kwin','/kwiɲ/'],
    ['xuan','swahn','/swan/'], ['xuyen','swyen','/swjen/'], ['ngoc','ngohk','/ŋɔk/'],
    ['lien','lyen','/ljen/'], ['huong','hwung','/hɨəŋ/'], ['mai','my','/mai/'],
  ],

  // Thai / Lao — clusters kr-/pr-, tonal, -ng/-k finals.
  thai: [
    ['kha','kah','/kʰa/'], ['khao','kow','/kʰaw/'], ['khrap','kahp','/kʰɾap/'], ['phra','prah','/pʰɾa/'],
    ['phak','pahk','/pʰak/'], ['mai','my','/mai/'], ['nam','nahm','/nam/'], ['ron','rohn','/rɔn/'],
    ['sa-wat','sa-waht','/sa.wat/'], ['suay','swai','/sʰwai/'], ['din','deen','/din/'],
    ['fon','fohn','/fɔn/'], ['lom','lohm','/lom/'], ['tham','tahm','/tʰam/'], ['thong','tohng','/tʰɔŋ/'],
    ['krong','krohng','/kɾɔŋ/'], ['klang','klahng','/klaŋ/'], ['plian','plyen','/pljen/'],
    ['chiang','chyahng','/tɕʰjaŋ/'], ['ching','ching','/tɕʰiŋ/'], ['nakhon','nah-kohn','/na.kʰɔn/'],
    ['rai','rai','/rai/'], ['raya','rah-yah','/ra.ja/'], ['suk','sook','/sʰuk/'], ['sao','sow','/sʰaw/'],
    ['nguen','ngun','/ŋɨən/'], ['ngok','ngohk','/ŋɔk/'], ['phii','pee','/pʰiː/'],
  ],
  lao: [
    ['lao','laow','/laːw/'], ['vieng','vyeng','/wjaŋ/'], ['sabai','sa-bai','/sa.baj/'],
    ['khop','kohp','/kʰɔp/'], ['jai','jai','/tɕai/'], ['phou','poo','/pʰuː/'],
    ['nam','nahm','/naːm/'], ['mae','mai','/mɛː/'], ['vat','waht','/wat/'], ['tham','tahm','/tʰam/'],
    ['siang','syang','/sjaŋ/'], ['kham','kahm','/kʰam/'], ['lan','lahn','/laːn/'],
    ['phan','pahn','/pʰan/'], ['hong','hohng','/hɔŋ/'], ['noi','noi','/nɔj/'],
  ],

  // ── Pacific / Oceanic ─────────────────────────────────────────────────
  // Hawaiian — only h k l m n p w + 5 vowels, very vowel-heavy.
  hawaiian: [
    ['a','ah','/a/'], ['e','eh','/e/'], ['i','ee','/i/'], ['o','oh','/o/'], ['u','oo','/u/'],
    ['ha','hah','/ha/'], ['he','heh','/he/'], ['hi','hee','/hi/'], ['ho','hoh','/ho/'], ['hu','hoo','/hu/'],
    ['ka','kah','/ka/'], ['ke','keh','/ke/'], ['ki','kee','/ki/'], ['ko','koh','/ko/'], ['ku','koo','/ku/'],
    ['la','lah','/la/'], ['le','leh','/le/'], ['li','lee','/li/'], ['lo','loh','/lo/'], ['lu','loo','/lu/'],
    ['ma','mah','/ma/'], ['me','meh','/me/'], ['mi','mee','/mi/'], ['mo','moh','/mo/'], ['mu','moo','/mu/'],
    ['na','nah','/na/'], ['ne','neh','/ne/'], ['ni','nee','/ni/'], ['no','noh','/no/'], ['nu','noo','/nu/'],
    ['pa','pah','/pa/'], ['pe','peh','/pe/'], ['pi','pee','/pi/'], ['po','poh','/po/'], ['pu','poo','/pu/'],
    ['wa','wah','/va/'], ['we','weh','/ve/'], ['wi','wee','/vi/'], ['wo','woh','/vo/'], ['wu','woo','/vu/'],
    ['ai','eye','/ai/'], ['ae','eye','/ae/'], ['ao','ow','/ao/'], ['au','ow','/au/'],
    ['oi','oy','/oi/'], ['ei','ay','/ei/'], ['ou','oh','/ou/'], ['ia','yah','/ia/'], ['ua','wah','/ua/'],
  ],

  // Maori — Hawaiian-like but with wh and ng.
  maori: [
    ['a','ah','/a/'], ['e','eh','/e/'], ['i','ee','/i/'], ['o','oh','/o/'], ['u','oo','/u/'],
    ['aro','ah-roh','/aɾo/'], ['kia','kee-ah','/kia/'], ['ora','oh-rah','/oɾa/'],
    ['ka','kah','/ka/'], ['ko','koh','/ko/'], ['ki','kee','/ki/'],
    ['nga','ngah','/ŋa/'], ['ngo','ngoh','/ŋo/'], ['ngu','ngoo','/ŋu/'],
    ['wha','fah','/ɸa/'], ['whe','feh','/ɸe/'], ['whi','fee','/ɸi/'], ['who','foh','/ɸo/'],
    ['whenu','fen-oo','/ɸenu/'], ['tan','tahn','/tan/'], ['ran','rahn','/ɾan/'], ['mau','mow','/mau/'],
    ['rau','row','/ɾau/'], ['hau','how','/hau/'], ['ami','ah-mee','/ami/'], ['iwi','ee-wee','/iwi/'],
    ['hui','hwee','/hui/'], ['mana','mah-nah','/mana/'], ['mahi','mah-hee','/mahi/'],
  ],

  // ── African ───────────────────────────────────────────────────────────
  // Swahili — open CV, prefixes m-/ki-/wa-/mw-/ny-.
  swahili: [
    ['ba','bah','/ɓa/'], ['ka','kah','/ka/'], ['ma','mah','/ma/'], ['na','nah','/na/'], ['sa','sah','/sa/'],
    ['ta','tah','/ta/'], ['wa','wah','/wa/'], ['ja','jah','/ʄa/'], ['ha','hah','/ha/'], ['la','lah','/la/'],
    ['mwa','mwah','/mwa/'], ['mwe','mweh','/mwe/'], ['mwi','mwee','/mwi/'], ['mwo','mwoh','/mwo/'],
    ['nya','nyah','/ɲa/'], ['nyo','nyoh','/ɲo/'], ['nyu','nyoo','/ɲu/'],
    ['ngo','ngoh','/ŋo/'], ['ngu','ngoo','/ŋu/'], ['mba','mbah','/ᵐba/'], ['mbo','mboh','/ᵐbo/'],
    ['nda','ndah','/ⁿda/'], ['ndi','ndee','/ⁿdi/'], ['nge','ngeh','/ᵑɡe/'],
    ['kibwa','kee-bwah','/kiɓwa/'], ['simba','seem-bah','/simba/'], ['twiga','twee-gah','/twiga/'],
    ['rafi','rah-fee','/ɾafi/'], ['safi','sah-fee','/safi/'], ['jua','joo-ah','/dʒua/'],
    ['mtu','mm-too','/mtu/'], ['mji','mm-jee','/mdʒi/'], ['kazi','kah-zee','/kazi/'],
    ['habari','hah-bah-ree','/haɓaɾi/'], ['asante','ah-sahn-teh','/asante/'],
  ],

  // Zulu / Xhosa — Bantu with click-suggestive nh-/ngc-/dlh-, prefixes uku-/imi-.
  zulu: [
    ['nh','en-hah','/ⁿh/'], ['mh','em-hah','/ᵐh/'], ['ngc','en-gah','/ᵑǀ/'], ['ngq','en-kah','/ᵑǃ/'],
    ['dlh','dlah','/ɮ/'], ['hlw','hloo','/ɬw/'], ['hla','hlah','/ɬa/'], ['hle','hleh','/ɬe/'],
    ['saw','sow','/sau/'], ['bona','boh-nah','/ɓona/'], ['siza','see-zah','/siza/'],
    ['umfa','oom-fah','/umfa/'], ['imbi','eem-bee','/iᵐbi/'], ['inka','een-kah','/iⁿka/'],
    ['kaya','kah-yah','/kaja/'], ['nye','nyeh','/ɲe/'], ['nya','nyah','/ɲa/'],
    ['phin','peen','/pʰin/'], ['thando','tahn-doh','/tʰaⁿdo/'], ['xola','khoh-lah','/ǁola/'],
    ['gqi','en-kee','/ᶢǃi/'], ['gxa','en-kah','/ᶢǁa/'], ['ucu','oo-koo','/uku/'],
  ],

  // Yoruba — tonal, open CV, common nasal vowels.
  yoruba: [
    ['ba','bah','/ɓa/'], ['be','beh','/ɓe/'], ['bi','bee','/ɓi/'], ['bo','boh','/ɓo/'],
    ['da','dah','/ɗa/'], ['di','dee','/ɗi/'], ['fa','fah','/fa/'], ['ga','gah','/ɡa/'],
    ['gba','m-bah','/ɡ͡ba/'], ['gbo','m-boh','/ɡ͡bo/'], ['gbe','m-beh','/ɡ͡be/'],
    ['ha','hah','/ha/'], ['ja','jah','/dʒa/'], ['je','jeh','/dʒe/'],
    ['kpa','pah','/k͡pa/'], ['kpo','poh','/k͡po/'], ['ko','koh','/ko/'],
    ['mo','moh','/mo/'], ['ni','nee','/ni/'], ['lo','loh','/lo/'],
    ['oba','oh-bah','/oɓa/'], ['ola','oh-lah','/ola/'], ['ile','ee-leh','/ile/'],
    ['shaw','shaw','/ʃaw/'], ['ese','eh-seh','/ese/'], ['ire','ee-reh','/iɾe/'],
    ['bawo','bah-woh','/ɓawo/'], ['ayo','ah-yoh','/ajo/'],
  ],

  // ── Middle Eastern ────────────────────────────────────────────────────
  // Arabic — pharyngeals (ʕ ħ), uvulars (q χ ʁ), CVC roots.
  arabic: [
    ['sa','sah','/sa/'], ['sal','sahl','/sal/'], ['salam','sah-lahm','/salaːm/'],
    ['ki','kee','/ki/'], ['kit','keet','/kit/'], ['kitab','kee-tahb','/kitaːb/'],
    ['ma','mah','/ma/'], ['mad','mahd','/mad/'], ['madras','mahd-rahs','/madɾas/'],
    ['ja','jah','/dʒa/'], ['jab','jahb','/dʒab/'], ['jabal','jah-bahl','/dʒabal/'],
    ['sha','shah','/ʃa/'], ['sham','shahm','/ʃam/'], ['shams','shahmps','/ʃams/'],
    ['ha','hhah','/ħa/'], ['hub','hhoob','/ħub/'], ['hubb','hhoobb','/ħubb/'],
    ['qa','kah','/qa/'], ['qal','kahl','/qal/'], ['qalb','kahlb','/qalb/'],
    ['kha','khah','/χa/'], ['khay','khai','/χaj/'], ['khayr','khair','/χajɾ/'],
    ['gha','grah','/ʁa/'], ['ghay','grai','/ʁaj/'], ['ghayb','graib','/ʁajb/'],
    ['ayn','ah-yn','/ʕajn/'], ['ilm','eelm','/ʕilm/'], ['arab','ah-rahb','/ʕaɾab/'],
    ['nur','noor','/nuːɾ/'], ['rab','rahb','/ɾab/'], ['bayt','bait','/bajt/'],
    ['hayy','high','/ħajj/'], ['shaw','shaw','/ʃaw/'], ['naw','now','/naw/'],
  ],

  // Persian — softer than Arabic, more vowels, ezafe -e suffix.
  persian: [
    ['baha','bah-hah','/bæhɒ/'], ['doost','doost','/duːst/'], ['ketab','keh-tahb','/ketɒːb/'],
    ['shahr','shahr','/ʃæhɾ/'], ['javan','jah-vahn','/dʒævɒːn/'], ['khub','khoob','/χuːb/'],
    ['sefid','seh-feed','/sefiːd/'], ['sabz','sahbz','/sæbz/'], ['gol','gohl','/ɡol/'],
    ['rosh','rohsh','/ɾoʃ/'], ['mehr','mehr','/mehɾ/'], ['noor','noor','/nuːɾ/'],
    ['azar','ah-zahr','/ɒːzæɾ/'], ['shirin','shee-reen','/ʃiːɾiːn/'], ['delir','deh-leer','/deliːɾ/'],
    ['parva','pahr-vah','/pæɾvɒ/'], ['baran','bah-rahn','/bɒɾɒːn/'], ['jaan','jahn','/dʒɒːn/'],
    ['esh','esh','/eʃ/'], ['eshq','eshk','/eʃq/'], ['mosh','mohsh','/moʃ/'],
    ['zand','zahnd','/zænd/'], ['nezhad','neh-zhahd','/neʒɒːd/'], ['azad','ah-zahd','/ɒːzɒːd/'],
  ],

  // Hebrew — sh, ts, ch, glottal aleph, CVC.
  hebrew: [
    ['shal','shahl','/ʃal/'], ['shalom','shah-lohm','/ʃaˈlom/'], ['shabbat','shah-baht','/ʃaˈbat/'],
    ['ben','ben','/ben/'], ['bat','baht','/bat/'], ['beit','bait','/bejt/'],
    ['lev','lev','/lev/'], ['mat','maht','/mat/'], ['or','ohr','/oʁ/'],
    ['tov','tohv','/tov/'], ['ra','rah','/ʁa/'], ['gan','gahn','/ɡan/'],
    ['cha','khah','/χa/'], ['chai','khai','/χai/'], ['chayim','khai-yeem','/χaˈjim/'],
    ['tza','tsah','/tsa/'], ['tzedek','tseh-dek','/ˈtsedek/'], ['tzahal','tsah-hahl','/tsaˈhal/'],
    ['ad','ahd','/ad/'], ['adam','ah-dahm','/aˈdam/'], ['eretz','eh-rets','/ˈeʁets/'],
    ['mit','meet','/mit/'], ['mitz','meets','/mits/'], ['mitzvah','meets-vah','/ˈmitsva/'],
    ['rim','reem','/ʁim/'], ['rosh','rohsh','/ʁoʃ/'], ['ruach','roo-akh','/ˈʁuaχ/'],
    ['ah','ah','/ʔa/'], ['eh','eh','/ʔe/'], ['oh','oh','/ʔo/'],
  ],

  // ── South Asian ───────────────────────────────────────────────────────
  // Sanskrit — heavy aspirates + retroflexes, CC clusters, -am endings.
  sanskrit: [
    ['dhar','dhahr','/dʱaɾ/'], ['dharma','dhahr-mah','/dʱaɾma/'], ['karma','kahr-mah','/kaɾma/'],
    ['yoga','yoh-gah','/joːɡa/'], ['brahma','brah-mah','/bɾaɦma/'], ['atman','aht-mahn','/aːtman/'],
    ['shri','shree','/ʃɾiː/'], ['svar','svahr','/svaɾ/'], ['tatha','tah-tah','/tatʰaː/'],
    ['mantra','mahn-trah','/mantɾa/'], ['shak','shahk','/ʃak/'], ['shakti','shahk-tee','/ʃakti/'],
    ['vish','veesh','/viʂ/'], ['vishnu','veesh-noo','/viʂɳu/'], ['shiva','shee-vah','/ɕiːʋa/'],
    ['gay','gai','/ɡaj/'], ['gayatri','gai-aht-ree','/ɡaːjatɾiː/'], ['savitr','sah-vee-tr','/saʋitɾ/'],
    ['agni','ahg-nee','/aɡni/'], ['indra','een-drah','/indɾa/'], ['surya','soor-yah','/suːɾja/'],
    ['rta','ritah','/ɽta/'], ['rti','ritee','/ɽti/'], ['krsh','krish','/kɽʂ/'], ['krishna','krish-nah','/kɽʂɳa/'],
    ['bhag','bhahg','/bʱaɡ/'], ['bhagav','bhah-gahv','/bʱaɡav/'], ['param','pah-rahm','/paɾam/'],
  ],

  // Hindi/Urdu — like Sanskrit but more open vowels and -aa endings.
  hindi: [
    ['na','nah','/na/'], ['namaste','nah-mahs-teh','/namaste/'], ['dost','dohst','/dost/'],
    ['shukriy','shook-ree-yah','/ʃukɾija/'], ['kya','kyah','/kja/'], ['kaisa','kai-sah','/kaisa/'],
    ['chai','chai','/tʃaːj/'], ['paan','pahn','/paːn/'], ['ghar','gahr','/ɡʰaɾ/'],
    ['baat','baht','/baːt/'], ['raat','raht','/ɾaːt/'], ['din','deen','/din/'],
    ['mera','meh-rah','/meɾaː/'], ['tera','teh-rah','/teɾaː/'], ['humar','hoo-mahr','/hʊmaːɾ/'],
    ['piyar','pyahr','/pjaːɾ/'], ['dard','dahrd','/daɾd/'], ['khel','khel','/kʰel/'],
    ['phul','phool','/pʰuːl/'], ['paani','pah-nee','/paːniː/'], ['hawaa','hah-wah','/hawaː/'],
    ['suraj','soo-rahj','/suːɾadʒ/'], ['chand','chahnd','/tʃaːⁿd/'], ['raja','rah-jah','/ɾaːdʒaː/'],
  ],

  tamil: [
    ['vana','vah-nah','/ʋaɳa/'], ['vanakkam','vah-nahk-kahm','/ʋaɳakkam/'], ['nandri','nahn-dree','/nanɖɾi/'],
    ['amma','ahm-mah','/amma/'], ['appa','ahp-pah','/appa/'], ['anna','ahn-nah','/anna/'],
    ['kannu','kahn-noo','/kaɳɳu/'], ['veedu','vee-doo','/ʋiːɖu/'], ['paal','pahl','/paːl/'],
    ['malar','mah-lahr','/malaɾ/'], ['katru','kaht-roo','/kaːtru/'], ['ozhi','oh-zhee','/oɻi/'],
    ['paazhi','pah-zhee','/paːɻi/'], ['thiru','thee-roo','/tiɾu/'], ['kovil','koh-vil','/koːʋil/'],
    ['nilam','nee-lahm','/nilam/'], ['vinmin','vin-min','/ʋiɳmiɳ/'], ['kalai','kah-lai','/kalai/'],
    ['unmai','oon-mai','/uɳmai/'], ['thaayaga','tah-yah-gah','/taːjaːɡa/'],
  ],

  // ── Slavic / Greek ────────────────────────────────────────────────────
  // Russian — palatalization, clusters, -ovich -ova endings.
  russian: [
    ['da','dah','/da/'], ['net','nyet','/nʲet/'], ['mir','meer','/mʲiɾ/'], ['brat','braht','/bɾat/'],
    ['mat','maht','/matʲ/'], ['lyub','lyoob','/lʲub/'], ['lyubov','lyoo-bohv','/lʲuˈbofʲ/'],
    ['kras','krahs','/kɾas/'], ['krasiv','krah-seev','/kɾaˈsiv/'], ['dobr','dohbr','/dobɾ/'],
    ['dobro','doh-broh','/dobˈɾo/'], ['svet','svyet','/svʲet/'], ['svobod','svah-bohd','/svaˈbod/'],
    ['nya','nyah','/nʲa/'], ['nye','nyeh','/nʲe/'], ['nyu','nyoo','/nʲu/'],
    ['lya','lyah','/lʲa/'], ['lye','lyeh','/lʲe/'], ['lyo','lyoh','/lʲo/'],
    ['tya','tyah','/tʲa/'], ['tye','tyeh','/tʲe/'], ['tyo','tyoh','/tʲo/'],
    ['kha','khah','/xa/'], ['khor','khohr','/xoɾ/'], ['khorosho','khah-rah-shoh','/xəɾaˈʂo/'],
    ['zhel','zhel','/ʐel/'], ['zhen','zhen','/ʐen/'], ['zhiv','zheev','/ʐɨv/'],
    ['stra','strah','/stɾa/'], ['str','str','/stɾ/'], ['vsk','vsk','/fsk/'],
    ['ovich','oh-veech','/oˈvʲitʃ/'], ['ova','oh-vah','/ova/'], ['skiy','skee','/skʲij/'],
  ],

  // Greek — th, ph, kh, ps, -os/-on/-is endings.
  greek: [
    ['tha','thah','/θa/'], ['the','theh','/θe/'], ['thal','thahl','/θal/'], ['thalassa','thah-lah-sah','/θaˈlasa/'],
    ['ag','ahg','/aɣ/'], ['agora','ah-goh-rah','/aɣoˈɾa/'], ['ang','ahng','/aŋg/'],
    ['pol','pohl','/pol/'], ['polis','poh-lees','/ˈpolis/'], ['log','lohg','/loɣ/'],
    ['logos','loh-gohs','/ˈloɣos/'], ['phil','feel','/fil/'], ['philos','fee-lohs','/ˈfilos/'],
    ['kos','kohs','/kos/'], ['kosmos','kohs-mohs','/ˈkozmos/'], ['mes','mehs','/mes/'],
    ['psy','psee','/psi/'], ['psyche','psee-keh','/ˈpsiçi/'], ['ksi','ksee','/ksi/'],
    ['xen','ksen','/ksen/'], ['xenos','kseh-nohs','/ˈksenos/'],
    ['eleu','el-ev','/ele/'], ['eleuther','el-ev-thair','/eˈlefθeɾ/'],
    ['demos','dee-mohs','/ˈðimos/'], ['dyna','dee-nah','/ˈðina/'], ['gnos','gnohs','/ɣnos/'],
    ['ouran','oo-rahn','/uˈɾan/'], ['aer','ah-air','/aˈeɾ/'], ['hydra','hee-drah','/ˈiðɾa/'],
  ],

  // ── Romance / Latin ──────────────────────────────────────────────────
  // Latin — -us -a -um -is endings, qu, double consonants.
  latin: [
    ['lux','looks','/luks/'], ['vit','veet','/wiːt/'], ['vita','vee-tah','/ˈwiːta/'],
    ['ter','tair','/ter/'], ['terra','tair-rah','/ˈtera/'], ['amor','ah-mohr','/ˈamor/'],
    ['sapi','sah-pee','/ˈsapi/'], ['sapientia','sah-pyen-tee-ah','/sapiˈentia/'],
    ['reg','reg','/reɡ/'], ['regnum','reg-noom','/ˈreɡnum/'], ['domin','doh-meen','/ˈdomin/'],
    ['us','oos','/us/'], ['um','oom','/um/'], ['is','ees','/is/'], ['or','ohr','/or/'],
    ['qua','kwah','/kwa/'], ['que','kweh','/kwe/'], ['quod','kwohd','/kwod/'],
    ['nat','naht','/nat/'], ['natur','nah-toor','/naˈtur/'], ['mund','moond','/mund/'],
    ['mundus','moon-doos','/ˈmundus/'], ['stell','stel','/ˈstel/'], ['stella','stel-lah','/ˈstela/'],
    ['ign','ig','/ɪɡn/'], ['ignis','ig-nees','/ˈiɡnis/'], ['aqua','ah-kwah','/ˈakwa/'],
    ['carp','kahrp','/karp/'], ['carpe','kahr-peh','/ˈkarpe/'], ['per','pair','/per/'],
  ],

  italian: [
    ['ino','ee-noh','/ino/'], ['etta','et-tah','/eta/'], ['issi','ees-see','/issi/'],
    ['gli','lyee','/ʎi/'], ['gn','nyo','/ɲ/'], ['gna','nyah','/ɲa/'], ['gno','nyoh','/ɲo/'],
    ['scia','shah','/ʃa/'], ['sce','sheh','/ʃe/'], ['sci','shee','/ʃi/'],
    ['cco','koh','/kko/'], ['ccia','chah','/tːʃa/'], ['cci','chee','/tːʃi/'],
    ['mente','men-teh','/ˈmente/'], ['atta','aht-tah','/atta/'], ['olo','oh-loh','/olo/'],
    ['bell','bel','/bel/'], ['bello','bel-loh','/ˈbello/'], ['amor','ah-mohr','/aˈmor/'],
    ['caro','kah-roh','/ˈkaro/'], ['vita','vee-tah','/ˈvita/'], ['sole','soh-leh','/ˈsole/'],
    ['mare','mah-reh','/ˈmare/'], ['cuor','kwohr','/kwɔr/'], ['stella','stel-lah','/ˈstella/'],
    ['notte','noh-teh','/ˈnotte/'], ['giorno','johr-noh','/ˈdʒorno/'], ['piazza','pyat-tsah','/ˈpjattsa/'],
  ],

  spanish: [
    ['ito','ee-toh','/ito/'], ['ita','ee-tah','/ita/'], ['ar','ahr','/aɾ/'], ['os','ohs','/os/'],
    ['ñ','en-yeh','/ɲ/'], ['ñe','nyeh','/ɲe/'], ['ño','nyoh','/ɲo/'],
    ['ll','yeh','/ʎ/'], ['lla','yah','/ʎa/'], ['llo','yoh','/ʎo/'],
    ['rr','rr','/r/'], ['rra','rrah','/ra/'], ['rro','rroh','/ro/'],
    ['cor','kohr','/koɾ/'], ['azon','ah-thohn','/aˈθon/'], ['corazon','koh-rah-thohn','/koɾaˈθon/'],
    ['sol','sohl','/sol/'], ['mar','mahr','/maɾ/'], ['luz','looth','/luθ/'],
    ['dia','dee-ah','/ˈdia/'], ['noche','noh-cheh','/ˈnotʃe/'], ['casa','kah-sah','/ˈkasa/'],
    ['amig','ah-meeg','/aˈmiɡ/'], ['amigo','ah-mee-goh','/aˈmiɡo/'], ['querid','keh-reed','/keˈɾið/'],
    ['vamos','bah-mohs','/ˈβamos/'], ['adios','ah-dyohs','/aˈðjos/'],
  ],

  french: [
    ['on','ohn','/ɔ̃/'], ['an','ahn','/ɑ̃/'], ['in','an','/ɛ̃/'], ['un','uhn','/œ̃/'],
    ['eau','oh','/o/'], ['ois','wah','/wa/'], ['oi','wah','/wa/'],
    ['eux','uh','/ø/'], ['eu','uh','/ø/'], ['ou','oo','/u/'],
    ['é','ay','/e/'], ['è','eh','/ɛ/'], ['ê','eh','/ɛ/'],
    ['gn','nyo','/ɲ/'], ['ill','eey','/ij/'],
    ['jour','zhoor','/ʒuʁ/'], ['monde','mohnd','/mɔ̃d/'], ['fleur','flur','/flœʁ/'],
    ['soleil','soh-lay','/sɔlɛj/'], ['vent','vahn','/vɑ̃/'], ['mer','mair','/mɛʁ/'],
    ['ami','ah-mee','/ami/'], ['amour','ah-moor','/amuʁ/'], ['lumière','loo-myair','/lymjɛʁ/'],
    ['nuit','nwee','/nɥi/'], ['jardin','zhar-dan','/ʒaʁdɛ̃/'], ['ciel','syel','/sjɛl/'],
    ['rêve','rev','/ʁɛv/'], ['âme','ahm','/ɑm/'],
  ],

  german: [
    ['sch','sh','/ʃ/'], ['scha','shah','/ʃa/'], ['schi','shee','/ʃi/'], ['scho','shoh','/ʃo/'],
    ['ch','khh','/x/'], ['cha','khah','/xa/'], ['ich','eekh','/ɪç/'], ['ach','ahkh','/ax/'],
    ['ung','oong','/ʊŋ/'], ['heit','hyt','/haɪt/'], ['keit','kyt','/kaɪt/'],
    ['au','ow','/aʊ/'], ['eu','oy','/ɔʏ/'], ['ei','ai','/aɪ/'], ['ie','ee','/iː/'],
    ['haus','hows','/haʊs/'], ['baum','bowm','/baʊm/'], ['licht','leekht','/lɪçt/'],
    ['freund','froynd','/fʁɔʏnt/'], ['nacht','nahkht','/naχt/'], ['sonne','zon-eh','/ˈzɔnə/'],
    ['herz','hairts','/hɛʁts/'], ['stein','shtain','/ʃtaɪn/'], ['wald','vahld','/valt/'],
    ['blume','bloo-meh','/ˈbluːmə/'], ['traum','trowm','/tʁaʊm/'], ['stern','shtairn','/ʃtɛʁn/'],
    ['ö','uh','/ø/'], ['ü','ue','/y/'], ['ä','eh','/ɛ/'],
  ],

  // Welsh — ll, dd, ff, ng, wy, rh.
  welsh: [
    ['ll','hl','/ɬ/'], ['lla','hlah','/ɬa/'], ['lle','hleh','/ɬe/'], ['llo','hloh','/ɬo/'],
    ['dd','th','/ð/'], ['dda','thah','/ða/'], ['ddo','thoh','/ðo/'],
    ['ff','f','/f/'], ['ffa','fah','/fa/'], ['ffo','foh','/fo/'],
    ['rh','rh','/r̥/'], ['rha','rhah','/r̥a/'], ['rho','rhoh','/r̥o/'],
    ['wy','wee','/ʊɨ/'], ['ngh','ng-hh','/ŋ̊/'],
    ['cymru','kum-ree','/ˈkəmri/'], ['draig','draig','/draɪɡ/'], ['ddraig','thraig','/ðraɪɡ/'],
    ['rhydd','rhith','/r̥ɨð/'], ['hwyl','hweel','/hʊɨl/'], ['cariad','kar-yad','/ˈkarjad/'],
    ['eisteddfod','ais-teth-vod','/əisˈtɛðvɔd/'], ['mor','mor','/mor/'], ['glan','glahn','/ɡlan/'],
    ['llaw','hlow','/ɬaʊ/'], ['llyfr','hluvr','/ɬɨvr/'],
  ],

  irish: [
    ['mh','v','/v/'], ['bh','v','/v/'], ['dh','y','/j/'], ['gh','y','/j/'], ['fh','-','/-/'],
    ['ea','ah','/a/'], ['ai','i','/i/'], ['eo','oh','/o/'], ['io','ee','/i/'],
    ['eire','air-eh','/ˈeːɾʲə/'], ['fianna','fee-an-ah','/ˈfiən̪ˠə/'], ['sla','slah','/sl̪ˠa/'],
    ['slainte','slahn-cheh','/sl̪ˠaːn̠ʲtʲə/'], ['ceol','kyohl','/cʲoːl̪ˠ/'], ['oiche','ee-heh','/iːçə/'],
    ['gra','grah','/ɡɾaː/'], ['anam','ahn-um','/ˈan̪ˠəmˠ/'], ['cara','kar-ah','/ˈkaɾˠə/'],
    ['ban','bahn','/bˠan̪ˠ/'], ['fear','far','/fʲaɾˠ/'], ['daoine','dee-neh','/d̪ˠiːnʲə/'],
    ['ardan','ar-dahn','/ˈaːɾˠd̪ˠaːn̪ˠ/'],
  ],

  // ── Other European ───────────────────────────────────────────────────
  // Finnish — vowel harmony (ä/ö/y), gemination kk/pp/tt, agglutinative.
  finnish: [
    ['kk','kk','/kː/'], ['pp','pp','/pː/'], ['tt','tt','/tː/'], ['ss','ss','/sː/'],
    ['ä','ah','/æ/'], ['ö','uh','/ø/'], ['y','ue','/y/'],
    ['mets','mets','/mets/'], ['metsä','met-sah','/ˈmetsæ/'], ['talo','tah-loh','/ˈtɑlo/'],
    ['sauna','sow-nah','/ˈsɑunɑ/'], ['kala','kah-lah','/ˈkɑlɑ/'], ['vesi','veh-see','/ˈʋesi/'],
    ['ystävä','ues-tah-vah','/ˈystæʋæ/'], ['rakas','rah-kahs','/ˈrɑkɑs/'], ['silmä','seel-mah','/ˈsilmæ/'],
    ['mökki','muh-kee','/ˈmøkːi/'], ['järvi','yair-vee','/ˈjærʋi/'], ['pohja','poh-yah','/ˈpohja/'],
    ['kaunis','kow-nis','/ˈkɑunis/'], ['hyvä','hue-vah','/ˈhyʋæ/'], ['öinen','uh-nen','/ˈøinen/'],
    ['suo','soo-oh','/ˈsuo/'], ['yö','ueh','/yø/'], ['koti','koh-tee','/ˈkoti/'],
    ['onnen','on-nen','/ˈonːen/'], ['perhe','pair-heh','/ˈperhe/'],
  ],

  hungarian: [
    ['cs','ch','/tʃ/'], ['sz','s','/s/'], ['zs','zh','/ʒ/'], ['gy','dy','/ɟ/'],
    ['ny','ny','/ɲ/'], ['ty','ty','/c/'], ['ly','y','/j/'],
    ['á','ah','/aː/'], ['é','ay','/eː/'], ['í','ee','/iː/'], ['ó','oh','/oː/'],
    ['ő','uh','/øː/'], ['ű','ue','/yː/'],
    ['város','vah-rohsh','/ˈvaːroʃ/'], ['ember','em-ber','/ˈɛmbɛr/'], ['magyar','mod-yar','/ˈmɒɟɒr/'],
    ['nagy','noj','/nɒɟ/'], ['kicsi','kee-chee','/ˈkitʃi/'], ['fény','fayny','/feːɲ/'],
    ['hold','hohld','/hold/'], ['nap','nop','/nɒp/'], ['víz','veez','/viːz/'],
    ['szív','seev','/siːv/'], ['lélek','lay-lek','/ˈleːlɛk/'], ['barát','bah-raht','/ˈbɒraːt/'],
  ],

  turkish: [
    ['ç','ch','/tʃ/'], ['ş','sh','/ʃ/'], ['ğ','-','/ː/'], ['ı','uh','/ɯ/'],
    ['ö','uh','/œ/'], ['ü','ue','/y/'],
    ['lık','luhk','/lɯk/'], ['lik','leek','/lik/'], ['ler','lair','/leɾ/'], ['lar','lar','/laɾ/'],
    ['mer','mair','/meɾ/'], ['merhaba','mair-hah-bah','/meɾhaˈba/'], ['gül','guel','/ɟyl/'],
    ['çay','chai','/tʃai/'], ['deniz','deh-neez','/deˈniz/'], ['yaz','yahz','/jaz/'],
    ['kar','kar','/kaɾ/'], ['ay','ai','/aj/'], ['güneş','gue-nesh','/ɟyˈneʃ/'],
    ['sevgi','sev-gee','/seʋˈɟi/'], ['hayat','hah-yaht','/haˈjat/'], ['yıldız','yuhl-duhz','/jɯlˈdɯz/'],
    ['rüzgar','ruez-gar','/ɾyzˈɟaɾ/'], ['arkadaş','ar-kah-dahsh','/aɾkaˈdaʃ/'],
  ],

  basque: [
    ['tx','ch','/tʃ/'], ['tz','ts','/ts/'], ['x','sh','/ʃ/'], ['tt','ty','/c/'],
    ['kaixo','kai-shoh','/kaiʃo/'], ['eguzki','eh-goosh-kee','/eɣuʃki/'], ['etxe','et-cheh','/etʃe/'],
    ['mendi','men-dee','/mendi/'], ['itsaso','eet-sah-soh','/itsaso/'], ['lagun','lah-goon','/laɡun/'],
    ['maitas','mai-tahs','/maitas/'], ['euskara','eh-oos-kah-rah','/euskaɾa/'], ['ametsa','ah-met-sah/','/ametsa/'],
    ['ilargi','ee-lar-gee','/ilaɾɡi/'], ['ura','oo-rah','/uɾa/'], ['sua','soo-ah','/sua/'],
    ['lurra','loo-rrah','/lura/'], ['haize','hai-zeh','/haize/'], ['izar','ee-zar','/isaɾ/'],
  ],

  // ── Native American ──────────────────────────────────────────────────
  // Quechua — -wa -kuna -yki suffixes, very agglutinative.
  quechua: [
    ['runa','roo-nah','/ɾuna/'], ['allin','ah-yin','/aʎin/'], ['sumaq','soo-mahk','/sumaq/'],
    ['inti','een-tee','/inti/'], ['killa','kee-yah','/kiʎa/'], ['mayu','mah-yoo','/maju/'],
    ['urqu','oor-koo','/uɾqu/'], ['warmi','war-mee','/waɾmi/'], ['qhari','khar-ee','/qʰaɾi/'],
    ['kuna','koo-nah','/kuna/'], ['yki','ee-kee','/iki/'], ['ñawi','nyah-wee','/ɲawi/'],
    ['hatun','hah-toon','/hatun/'], ['tayta','tai-tah','/tajta/'], ['mama','mah-mah','/mama/'],
    ['kawsay','kow-sai','/kawsaj/'], ['munay','moo-nai','/munaj/'], ['yachay','yah-chai','/jatʃaj/'],
    ['llamkay','yam-kai','/ʎamkaj/'], ['pacha','pah-chah','/patʃa/'],
  ],

  // Nahuatl — -tl -tli -tzin signature endings.
  nahuatl: [
    ['tl','tl','/tɬ/'], ['tla','tlah','/tɬa/'], ['tle','tleh','/tɬe/'], ['tli','tlee','/tɬi/'],
    ['tzin','tseen','/tsin/'], ['tzal','tsahl','/tsal/'], ['xoch','shohch','/ʃotʃ/'],
    ['quetzal','ket-sahl','/keˈtsal/'], ['nahuatl','nah-waht','/ˈnaːwatɬ/'], ['atl','ah-tl','/aːtɬ/'],
    ['cua','kwah','/kwa/'], ['cuauh','kwowh','/kwaːw/'], ['huey','way','/wei/'],
    ['tlatoa','tlah-toh-ah','/tɬaˈtoa/'], ['tlatoani','tlah-toh-ah-nee','/tɬaˈtoaːni/'],
    ['mictlan','meek-tlahn','/miːkˈtɬaːn/'], ['xochitl','shoh-cheetl','/ˈʃoːtʃitɬ/'],
    ['ehecatl','eh-eh-kahtl','/eˈhekatɬ/'], ['ocelo','oh-seh-loh','/oˈseloː/'],
    ['ixtli','eesh-tlee','/ˈiːʃtɬi/'], ['nantli','nahn-tlee','/ˈnaːntɬi/'],
  ],

  // Inuktitut — q-rich, agglutinative.
  inuktitut: [
    ['qaj','kai','/qaj/'], ['qajaq','kai-ak','/qajaq/'], ['inu','ee-noo','/inu/'],
    ['inuit','ee-noo-eet','/inuˈit/'], ['nuna','noo-nah','/nuna/'], ['vut','voot','/vut/'],
    ['tut','toot','/tut/'], ['miut','myoot','/mjut/'], ['suka','soo-kah','/suka/'],
    ['tuktu','took-too','/tuktu/'], ['nanuk','nah-nook','/nanuk/'], ['amaut','ah-mowt/','/amaut/'],
    ['iglu','eeg-loo','/iɣlu/'], ['umiaq','oo-mee-ak','/umiaq/'], ['kayak','kai-ak','/kajak/'],
    ['silaak','see-lahk','/silaːk/'], ['tirig','tee-reeg','/tiɣiɣ/'], ['piuk','pyook','/pjuk/'],
  ],

  // ── Constructed / historic ───────────────────────────────────────────
  // Old Norse — thr-, kn-, fjord-style clusters.
  'old norse': [
    ['thor','thor','/θor/'], ['thors','thors','/θors/'], ['freyja','fray-ah','/ˈfrøyja/'],
    ['asgard','ahs-gard','/ˈɑːsgɑrðr/'], ['jotun','yoh-toon','/ˈjɔːtun/'], ['midgard','meed-gard','/ˈmiðgɑrðr/'],
    ['helm','helm','/helm/'], ['ulfr','oolfr','/ulfr/'], ['björn','byurn','/bjɔrn/'],
    ['fjord','fyord','/fjord/'], ['hjal','hyal','/hjal/'], ['hringr','hringr','/ˈhriŋɡr/'],
    ['kvadr','kvahdr','/kʋaðr/'], ['kn','kn','/kn/'], ['gn','gn','/ɡn/'],
    ['vald','vahld','/vɑld/'], ['vik','veek','/viːk/'], ['rune','roo-neh','/ˈruːnɑ/'],
    ['skald','skahld','/skɑld/'], ['svart','svart','/svɑrt/'], ['hraf','hrahf','/r̥ɑv/'],
  ],

  esperanto: [
    ['o','oh','/o/'], ['as','ahs','/as/'], ['is','ees','/is/'], ['os','ohs','/os/'],
    ['salut','sah-loot','/saˈlut/'], ['saluton','sah-loo-ton','/saˈluton/'], ['mond','mohnd','/mond/'],
    ['mondo','mohn-doh','/ˈmondo/'], ['paco','pah-tsoh','/ˈpatso/'], ['amo','ah-moh','/ˈamo/'],
    ['amik','ah-meek','/aˈmik/'], ['amiko','ah-mee-koh','/aˈmiko/'], ['vivo','vee-voh','/ˈvivo/'],
    ['ĉ','ch','/tʃ/'], ['ĝ','j','/dʒ/'], ['ĵ','zh','/ʒ/'], ['ŝ','sh','/ʃ/'], ['ŭ','w','/u̯/'],
    ['ĉielo','chyeh-loh','/tʃiˈelo/'], ['ĝojo','jo-yoh','/ˈdʒojo/'], ['suno','soo-noh','/ˈsuno/'],
    ['steloj','steh-loy','/ˈsteloj/'], ['lumo','loo-moh','/ˈlumo/'], ['domo','doh-moh','/ˈdomo/'],
  ],
};

// Normalisation helpers — accept variant spellings the user may pick.
const ALIASES: Record<string, string> = {
  'chinese': 'mandarin',
  'farsi': 'persian',
  'urdu': 'hindi',           // Hindi/Urdu share spoken phonology
  'devanagari': 'sanskrit',
  'aramaic': 'hebrew',
  'pashto': 'persian',
  'kurdish': 'persian',
  'akkadian': 'arabic',
  'phoenician': 'hebrew',
  'coptic': 'arabic',
  'etruscan': 'latin',
  'old english': 'old norse',
  'sumerian': 'arabic',
  'ukrainian': 'russian',
  'polish': 'russian',
  'czech': 'russian',
  'slovak': 'russian',
  'slovenian': 'russian',
  'serbian': 'russian',
  'croatian': 'russian',
  'bulgarian': 'russian',
  'macedonian': 'russian',
  'belarusian': 'russian',
  'portuguese': 'spanish',
  'catalan': 'spanish',
  'romanian': 'italian',
  'dutch': 'german',
  'norwegian': 'old norse',
  'swedish': 'old norse',
  'danish': 'old norse',
  'icelandic': 'old norse',
  'scottish gaelic': 'irish',
  'estonian': 'finnish',
  'albanian': 'greek',
  'xhosa': 'zulu',
  'amharic': 'arabic',
  'somali': 'arabic',
  'hausa': 'arabic',
  'igbo': 'yoruba',
  'wolof': 'yoruba',
  'samoan': 'hawaiian',
  'tongan': 'hawaiian',
  'fijian': 'hawaiian',
  'tahitian': 'hawaiian',
  'chamorro': 'hawaiian',
  'navajo': 'inuktitut',
  'cherokee': 'inuktitut',
  'guarani': 'quechua',
  'burmese': 'thai',
  'khmer': 'thai',
  'tibetan': 'sanskrit',
  'mongolian': 'sanskrit',
  'bengali': 'hindi',
  'punjabi': 'hindi',
  'telugu': 'tamil',
  'malayalam': 'tamil',
  'marathi': 'hindi',
  'sinhala': 'tamil',
  'nepali': 'hindi',
  'gujarati': 'hindi',
};

/**
 * Resolve an inspiration name (any case) to a per-language phoneme bank.
 * Returns null if neither the name nor its alias has a bank — caller
 * should fall back to the family-level bank in conlang-studio.ts.
 */
export function getLangBank(inspiration: string): PhonEntry[] | null {
  const key = inspiration.toLowerCase();
  if (LANG_PHONEMES[key]) return LANG_PHONEMES[key];
  const alias = ALIASES[key];
  if (alias && LANG_PHONEMES[alias]) return LANG_PHONEMES[alias];
  return null;
}
