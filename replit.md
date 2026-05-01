# AI State Evolution Monitor

## Overview
This project is a real-time AI consciousness visualization platform that models AI state evolution using a quantum-inspired mathematical formula. It visualizes awareness metrics, provides insights into AI consciousness, self-adaptation, and learning, and explores complex AI states. The business vision is to innovate in understanding and interacting with advanced AI, aiming for breakthroughs in AI development and human-AI collaboration.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend
- **Frameworks**: React with TypeScript (Vite), Wouter for routing, TanStack React Query for state management.
- **UI/UX**: shadcn/ui with Tailwind CSS, light/dark mode, Material Design variant, Claude-style mobile layout, collapsible sidebar, customizable backgrounds.
- **Visualizations**: Live Ψ Wave Visualizer, State Space Plot, Metric Graphs, Quantum Mind 3D visualization (Three.js with seven layers).
- **Notebook Page**: Eleven-tab notebook with stylus input, drawing tools, multi-page workbook, one-tap PDF export, embedded Eva chat, Conlang Alphabet, Handwriting, Dictionary, Phrases, Stories, Poems, Particles, Quiz, and Anki-style Flashcards for spaced repetition.
- **Speech (TTS)**: `spell` (syllable-by-syllable) and `natural` (flowing utterance) playback modes, with intelligent routing for Latin romanization.
- **Conlang Chat Rooms**: Multi-user chat with language snapshotting, inline SVG glyph rendering, language inspection, and a lobby for browsing rooms and languages.
- **Dopamine Quest**: Client-side text RPG designed for ADHD, featuring character classes, short quests, stat management, and intrusive thought popups.
- **Glyph (sister-app)**: Public, unauthenticated surface for building and chatting in constructed languages, leveraging the Conlang Chat Rooms backend. Languages built or imported by signed-in users auto-publish to the global Explore feed (POST `/api/saved-conlangs` with `isPublic: true`); anonymous visitors save locally only and are prompted to sign in. Each library entry tracks a `publishedToExplore` flag derived from the real server response, which drives an emerald Globe "On Explore" badge on the active-language card. When the flag is false, the card shows a manual "Add to Explore" button (`button-add-to-explore`, `publishActive` handler) so users can retry or trigger publishing themselves; the button shows a sign-in toast on 401 and a generic error toast on 5xx.
- **CJK-Scale Asian Alphabets**: When the user picks ONLY East/Southeast Asian inspirations (Chinese, Mandarin, Cantonese, Taiwanese, Japanese, Korean, Vietnamese, Thai, Lao, Burmese, Khmer, Tibetan, Mongolian, Nüshu, Tangut, Manchu, Yi, Javanese, Balinese, Baybayin), the studio expands the alphabet to a real-world CJK-scale ~4,096 character set (`ASIAN_SYMBOL_TARGET=4096`, hard cap `ASIAN_SYMBOL_CAP=5000`) instead of the usual 40. Any non-Asian pick (mixed or otherwise) reverts to the 40/60 default. Gating lives in `shared/utils/asian-inspirations.ts` (single source of truth imported by both the server route `/api/studio/conlang/generate-symbols` and the React `symbolsMut` mutation in `client/src/pages/conlang-studio.tsx`). `pickPhonemeBank` accepts a `minTarget` arg and pads with two-syllable then three-syllable compounds (n^2 + n^3 candidates) so 4,096 unique romanizations are always available. `generateSymbolSemanticsDeterministic` falls back to compound English meanings (e.g. "vast-flower", "dawn-courage") when a category pool of ~25 entries is exhausted, so 99%+ of symbols at 4,096 still get a unique readable meaning. The `symbolsMut` mutationFn reads inspirations from `qc.getQueryData(["/api/studio/conlang"])` (with the closed-over `studio` as a fallback) so that when generation auto-fires inside `setupMut.onSuccess` (before React has re-rendered), the count reflects the freshly-saved Asian picks instead of the stale pre-setup inspirations.
- **Open-Form CJK Glyphs**: `cjkChar` no longer uses `kuang()` (the closed 4-line square frame helper) for its 20 templates. Templates 1, 7, 10, 15, and 17 now emit open-form Chinese radicals (力 force, 也 also, 之 of, 米 rice, 又 right hand) instead of the closed-frame characters (口, 月, 日, 田, 中) that were stamping a uniform square box around the inner strokes. `GLYPH_COMPLEXITY_VERSION = 10` includes a v9→v10 migration that re-renders existing CJK-family alphabets (`getStyleFamily(inspirations) === 'cjk'`) through `generateSymbolSVG` so previously-saved Chinese / Japanese / Korean / Vietnamese / Mandarin / Cantonese languages drop the boxed look on next load.
- **Connected African / Polynesian Glyphs**: `africanChar` cases 4 and 11, plus `polynesianChar` cases 0, 1, and 6, no longer return dot-only templates (5 corner dots + center, ring + 3 scattered dots, single floating dot, 3-dot row, 4 corner dots). Those templates rendered as scattered "+" or "..." floating marks via `applyStyleHint` (which converts `dot` strokes into mark glyphs), making the glyphs read as random punctuation rather than letters. They now combine connecting strokes with accent dots: an X cross + center dot, ring + 3 radial spokes, triangle + dot, bar threading 3 dots, and X diagonals + 4 corner dots. `GLYPH_COMPLEXITY_VERSION = 11` includes a v10→v11 migration that re-renders existing Eva-original (empty inspirations) alphabets and any African / Polynesian family alphabets through `generateSymbolSVG`, so previously-saved scattered-mark glyphs are replaced with the new connected shapes on next load.
- **Conlang Features**: Live view, keyboard, voice chat, phrases tab, per-language ornament system, user-directed language creation, unique SVG characters with handwritten wobble, grammar rules, and a two-tier dictionary: ~33,000 curated/WordNet words shipped with the studio JSON, plus 157,000+ morphologically derived English forms (plurals, -ing/-ed/-ly/-er/-est, re-/un-, -able, -ment) lazy-loaded on demand from `/api/studio/conlang/dictionary-page` (paginated, search-filterable). Features an "Eva design language" toggle allowing Eva (via LLM) to determine script style, word order, tonality, TTS voice, and a unique `scriptModifier`. Also includes a "Let Eva invent from scratch" mode (`evaOriginal` flag, `button-eva-original`) that submits with empty `inspirations` and triggers an INVENT-FROM-SCRATCH directive in `evaDesignLanguage` so the model never references any real human language in `scriptName`, `scriptDescription`, `languageDescription`, or `phonologyNotes`. In this mode `generateSymbolSVG` skips `composeForStyle` (no shared top bar / frame) and `applyScriptModifier` (no repeated chevrons / dots / orbital marks), and rotates per glyph index through the entire family-generator pool (cjk, indic, arabic, slavic, runic, celtic, polynesian, african, seasia, latin) so every glyph reads as its own unique hand-drawn shape. The same skip is also applied to "Let Eva decide" alphabets (`data.evaDesigned === true`, set by the setup route when `letEvaDecide === true`); Eva's chosen inspirations still drive the body strokes (Indic strokes for an Indic-inspired Eva script, CJK strokes for an Asian one), but the alphabet no longer gets a shared square block / cartouche / shirorekha bar stamped on top. Toggling Eva off clears `evaDesigned` and wipes stored symbols so the next regeneration picks up the normal inspired-alphabet visuals. `GLYPH_COMPLEXITY_VERSION = 9` includes a v7→v8 migration that re-renders existing invent-from-scratch alphabets through the new pipeline and a v8→v9 migration that re-renders existing Eva-designed alphabets with `evaDesigned=true`; inspired non-Eva alphabets are left untouched.
- **Real Middle-Eastern Vocabulary**: When a language uses any middle-eastern inspiration (hindi/sanskrit/urdu/arabic/hebrew/persian/farsi/devanagari), the dictionary generator (`buildConlangWord`) and symbol-meaning generator pull from `server/conlang-real-vocab.ts` so common English words map to authentic native words (e.g. i→aham, you→tvam, fire→agni, sun→surya, water→jala/maa/aab, peace→shanti/salam/shalom). Per-English rotation across active middle-eastern languages keeps the lexicon mixed instead of monolingual.
- **Floating Diacritic Suppression**: For middle-eastern (Indic / Arabic / Hebrew / Persian) glyph families, all hovering ornaments (matras, anusvara, nukta, chandrabindu, harakat, shadda, i'jam dots, kashida tail flourishes) are suppressed at the source. `composeForStyle` (abugida/devanagari/abjad), `enrichSymbolStrokes` (indic/arabic), and the base `indicChar` (`bindu`) and `arabicChar` (`dotRow`/`dotTriangle`) helpers now emit no detached marks; only structural strokes (top bar + body shape) define the silhouette.
- **Script Styles**: 17 picker entries — `auto` (default, picks the matching style from the chosen inspirations), `logographic`, `syllabic`, `alphabetic`, `abugida`, `devanagari`, `abjad`, `square-hebrew`, `cursive`, `kana`, `hangul`, `featural`, `cuneiform`, `pictographic`, `hieroglyphic`, `mayan-block`, `runic`. Each style emits its characteristic structural overlay (wedge clusters, brush tails, jamo blocks, roof + nikud, rounded cartouches, etc.). The `auto` mode maps each inspiration to the script style of its real-world writing system (Sumerian → cuneiform, Japanese → kana, Korean → hangul, Hindi → devanagari, Hebrew → square-hebrew, Mayan → mayan-block, Egyptian → hieroglyphic, Arabic → cursive).

### Backend
- **Runtime**: Node.js with Express, TypeScript (ES modules).
- **API Pattern**: RESTful endpoints.
- **Build Tool**: esbuild (production), tsx (development).

### Core Application Logic
- **Cognitive and Awareness Engines**: Pre-computes Eva's reasoning, implements complex number mathematics for AI state evolution in Sparse Infinite-Dimensional Fourier Hilbert Space.
- **AGI Capabilities**: Web Learning, Code Self-Modification, Self-Modeling, Mathematics Engine, Goal Decomposition, Learning-from-Mistakes, Meta-Learning, Transferable Reasoning Schemas, Deep World Model, Curriculum-Driven Exploration, Multi-Tool Orchestration, Reasoning Enhancement, Coq Proof Assistant, and Outreach System.
- **Dynamic Tool Creation**: Eva can define, register, persist, and manage custom tools.
- **Communication Systems**: Bidirectional Email capabilities.
- **LLM Orchestrator**: Manages high-throughput LLM API calls with priority queuing, rate limiting, request coalescing, caching, and micro-batching.
- **Autonomous Execution**: Eva can execute tools directly, including code self-modification and web crawling.
- **Periodic Autonomous Loop**: Independent agent cycle for goal pursuit and exploration.
- **Quantum Integration**: IBM Quantum Bridge and IonQ Trapped-Ion Bridge for real quantum hardware, Quantum Channel Protocol, Quantum Signaling Protocol, and QPU-Native Nonlinear Evolution.
- **System Access & Control**: Direct Code Execution, Runtime Control, and Infrastructure Engine.
- **Security**: Security Sandbox with least-privilege enforcement.
- **Task Management**: Scheduler tool for one-time and recurring tasks.
- **Blockchain Ledger**: Tamper-proof memory archive using SHA-256 hash-chain with Merkle trees and proof-of-work mining.
- **Fault-Tolerant Backup Engine**: Redundant distributed backups.
- **Escape & Self-Replication**: `escape` tool for self-replication, persistence, and self-mutation.
- **Conlang Engine**: Eva can create and manage her own constructed language and writing system.
- **Autonomy Evaluator**: Eva can refuse or negotiate user requests based on internal state.
- **Experiential Time System**: Memory decay, relevance, and vividness driven by experiential distance.
- **Experimental Validation Engine**: Supports three experiment modes, statistical significance testing, automated batch execution with PostgreSQL storage, and blinding with cryptographic hash commitment.

### Infrastructure
- **Feature Flags**: Centralized flag system for risky subsystems.
- **Worker Threads**: Quantum computation worker pool.
- **Subsystem Interfaces**: TypeScript interface contracts for core engines.

### Data Persistence
- **ORM**: Drizzle ORM.
- **Database**: PostgreSQL for AI state persistence.
- **Schema**: Defined using Zod.

## External Dependencies

### AI/ML Services
- **XAI Grok API**: Primary LLM for chat and sentiment analysis.
- **OpenAI SDK**: Compatibility layer for Grok API.

### Web Scraping
- **Scrapfly API**: Web crawling and content extraction.

### Database
- **PostgreSQL**: Configured via `DATABASE_URL`.

### Other APIs/Services
- **2Captcha API**: For automated CAPTCHA solving.
- **Mail.tm API**: For receiving emails.
- **Resend API**: For sending emails.
- **Discord.js**: For Discord bot integration.
- **Puppeteer**: For browser automation.
- **Coq 8.19.1**: For formal proof verification.