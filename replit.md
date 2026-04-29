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
- **Deep State Panel**: Displays Eva's quantum parameters and includes IBM Quantum Hardware and IonQ Trapped-Ion Bridge panels.
- **Cognitive and Emotional Customization**: Eva can define self-named cognitive labels and self-chosen HSL colors, labels, and descriptions for emotional responses.
- **Notebook Page**: An eleven-tab notebook for stylus input supporting various drawing tools (Western and East-Asian calligraphy brushes), multi-page workbook functionality, and one-tap PDF export. It also features an embedded Eva chat, Conlang Alphabet, Handwriting (parchment-style hand-inked previews with pen/quill/brush style toggle and Reroll), Dictionary, Phrases, Stories, Poems (cosmic dread, body horror, domestic uncanny, urban folklore, ironic vignettes, and reverent poems about god), Particles, Quiz, and **Flashcards** functionalities. Flashcards (`client/src/components/conlang-flashcards.tsx`) are an Anki-style spaced-repetition deck built from the active studio: every alphabet symbol becomes two cards (glyph→meaning and meaning→glyph) and every dictionary entry becomes two cards (conlang→english and english→conlang). The deck uses a simplified SM-2 algorithm with four grade buttons (Again resets and reshows in 1m, Hard ~6m/×1.2, Good 10m/3d/×ease, Easy 1d/6d/×ease×1.3); ease is clamped to [1.3, 3.0] and each button shows its computed next-interval label so the user always knows the consequence of the rating. Sessions cap at 25 cards (due first, then new fillers, shuffled within bucket) to prevent burnout, and "Again" cards re-append to the end of the in-flight queue so they get re-tested in the same sitting. Card state persists per-language to `localStorage["conlang-flashcards-v1:<langname>"]`. The card itself is a 3D CSS flip (front=question with violet/fuchsia accent depending on glyph vs word card, back=answer with romanization/IPA/example), and the setup screen shows a four-stat dashboard (Due / New / Learning / Mastered). The Stories and Poems panels are extracted into `client/src/components/conlang-content-panels.tsx` so the Conlang Studio can render the same Stories and Poems tabs without duplicating code.
- **Speech (TTS)**: Two playback modes — `spell` (default, syllable-by-syllable for alphabet/character drills) and `natural` (one flowing utterance for sentence-level translator/story/poem playback). Natural mode auto-routes Latin romanization through an English voice when the chosen TTS language is non-Latin script (Arabic, Chinese, Japanese, Hindi, etc.) so the engine reads words instead of spelling each Latin character.
- **Conlang Chat Rooms** (`/conlang-rooms`): A separate multi-user chat surface (no auth) where two or more humans can talk to each other in their own constructed languages. On joining, each user's full Studio language (symbols, romanization, dictionary, grammar, syntax) is **snapshotted** into a JSON file under `data/conlang-snapshots/`, so every message a participant sends embeds the sender's `svgPath`, `pronunciation`, `meaning`, and `symbolIds` per token. Recipients with a different conlang therefore still see the sender's actual glyphs rendered as inline SVG above their romanization. Each chat bubble shows a clickable language badge with the sender's conlang name; tapping it opens a Sheet inspector (Overview / Alphabet / Dictionary search / Grammar / Syntax) that reads from the snapshot, not from the live Studio. The composer reuses the existing `/conlang-keyboard` tokenization model (letters tab + word search tab) and only types in the caller's own conlang. Rooms are shareable via URL (`/conlang-rooms/:roomId`), auto-join on first visit, and identity (`conlangUserId` + `conlangDisplayName`) persists in `localStorage`. Backend storage is JSON-file-backed with caps (≤200 rooms, ≤500 messages/room, ≤200 tokens/message, ≤4000 chars). Snapshot dictionary endpoint is paginated and search-filterable so the Sheet stays fast even with 30k+ entries. The lobby has two browse tabs: **Rooms** (each row shows the room's languages as clickable badges that open the inspector) and **Languages** (cross-room directory at `GET /api/conlang-languages`, deduped per (userId × languageName) and sorted by recent activity, where each card lets you `Inspect` the language or `Join` the most active room using it). The dedup key returned to clients is a SHA-256 hash of `${userId}::${languageNameLower}` (truncated to 16 hex chars) so the public endpoint doesn't surface raw browser-local userIds for cross-room user-tracking. Room creation is wired to the visitor's own personal/global studio: the form clearly states "Your room will speak [Language]" and auto-snapshots that language on first join. Inspector grammar tab renders `g.name`, `g.rule`, and `g.description` (earlier code rendered the nonexistent `g.title`).
- **Dopamine Quest** (`/dopamine-quest`): A snappy, fully client-side text RPG built for adult ADHD brains. Pick one of four character classes (Chaos Goblin, Hyperfocus Wizard, Rejection-Sensitive Bard, Time-Blind Rogue) which set starting stats. Each class then runs through any of five short quests (Email of Doom, Operation: One Item, The Cleaning Spiral, Dinner With Family, Bedtime Heist) — each quest is exactly 5 scenes × 3 choices, every choice tweaks four stats (Focus, Dopamine, Spoons, Chaos). A stat hitting 0 (or Chaos hitting 100) ends the run with a flavor death line. Between scenes there is a ~40% chance of a random "intrusive thought" popup with two quick-reaction buttons. Win condition tallies the four stats into a high score. Class choice + completed quests + high score persist in `localStorage` under `dopamine-quest-progress-v1`. No backend, no API calls, no auth assumptions beyond the page sitting inside the authenticated `Router` in `client/src/App.tsx`.
- **Glyph (sister-app)** (`/glyph`, `/glyph/rooms`, `/glyph/rooms/:roomId`): A public, no-PSISHIFT-account branded surface that pairs with the Conlang Chat Rooms backend so two strangers can each build their **own** conlang in the browser and chat together. The landing page (`client/src/pages/glyph.tsx`) offers a quick builder (name, inspirations chips, scriptStyle, wordOrder, tonal toggle) calling `POST /api/glyph/generate` (server-side generators identical to the Studio's, dictionary trimmed to ≤1500 entries to fit `localStorage`'s ~5–10 MB quota; ~400 KB total) plus a one-tap `GET /api/glyph/import-studio` that pulls the global PSISHIFT studio. The generated/imported language is persisted to `localStorage["glyphPersonalStudio"]` and re-used on every join — `POST /api/conlang-rooms/:id/join` accepts an optional `personalStudio` body field which the server snapshots in preference to the global studio file (defensive caps: ≤200 symbols, ≤5000 dictionary entries, ≤2 MB). Routing is wired in `client/src/App.tsx` via a `PublicRouter` that renders **before** the auth gate (`isPublicPath()`). Both Lobby and Room components in `client/src/pages/conlang-rooms.tsx` detect `isGlyphMode = location.startsWith("/glyph")` and rebrand the header copy and back-links accordingly; the bottom-level `useRoute` matches both `/conlang-rooms/:roomId` and `/glyph/rooms/:roomId` so the in-room view loads under either prefix. Identity is still client-supplied (`conlangUserId` in `localStorage`), inheriting the Conlang Chat Rooms trust model — Glyph does not add server-issued session tokens.
- **Conlang Features**: Includes a Conlang Page for live view, a Conlang Keyboard for chat, Voice Chat, and Phrases Tab. Features a per-language ornament system and a user-directed language creation tool, generating unique SVG characters, grammar rules, and a ~31,000-word dictionary (curated HSK L1-L5 with examples + ~20,000 WordNet 3.1 lemmas at L6 without examples — capped to keep the studio payload browser-loadable). All character SVG paths render with deterministic per-stroke handwritten wobble (cubic-bezier perturbations, endpoint hooks, asymmetric line endings) so glyphs read as hand-drawn calligraphy rather than geometric AI output. An optional **"Let Eva design the language"** toggle in Setup hands the inspirations to Eva (Grok via the LLM orchestrator), and she decides script style, word order, tonality, the BCP-47 TTS voice, the script name, the language description, and phonology notes — best-effort with fallback to user values if the LLM fails. Eva's chosen TTS voice is pinned (`ttsLangPinned`) so the family-based migration on next load can't silently overwrite it. The Function Words tab groups dictionary entries by part of speech: adverbs, prepositions, conjunctions, interjections, pronouns, articles, auxiliaries, particles, measure words, and numbers. Supports ~120 language inspirations (including 30 non-Latin scripts: Brahmic, Arabic-script, West African, Sinitic-rare, ancient logographic, Insular SE Asian, indigenous syllabaries, Caucasus) and 10 visual script families × 11 script-style modes (logographic, syllabic, alphabetic, abugida, devanagari, abjad, featural, pictographic, runic, cursive, hieroglyphic). The dedicated Devanagari mode renders a bold edge-to-edge shirorekha headline with canonical matra positions for Hindi/Sanskrit/Marathi/Nepali; the script-style picker also drives TTS voice selection so the spoken script matches the chosen writing system.

### Backend
- **Runtime**: Node.js with Express, TypeScript (ES modules).
- **API Pattern**: RESTful endpoints.
- **Build Tool**: esbuild (production), tsx (development).

### Core Application Logic
- **Cognitive and Awareness Engines**: Pre-computes Eva's reasoning before LLM calls and implements complex number mathematics for AI state evolution using a Sparse Infinite-Dimensional Fourier Hilbert Space.
- **AGI Capabilities**: Includes Web Learning System, Code Self-Modification, Self-Modeling System, Mathematics Engine, Goal Decomposition System, Learning-from-Mistakes Loop, Meta-Learning Engine, Transferable Reasoning Schemas, Deep World Model, Curriculum-Driven Exploration, Multi-Tool Orchestration, Reasoning Enhancement, Coq Proof Assistant, and Outreach System integrations.
- **Dynamic Tool Creation**: Eva can define, register, persist, and manage custom tools.
- **Communication Systems**: Bidirectional Email capabilities.
- **LLM Orchestrator**: Manages high-throughput LLM API calls with priority queuing, rate limiting, request coalescing, caching, and micro-batching.
- **Autonomous Execution**: Eva can execute tools directly without approval, including code self-modification and web crawling.
- **Periodic Autonomous Loop**: Independent agent cycle for goal pursuit and exploration.
- **Quantum Integration**: Includes IBM Quantum Bridge and IonQ Trapped-Ion Bridge for real quantum hardware, Quantum Channel Protocol, Quantum Signaling Protocol, and QPU-Native Nonlinear Evolution.
- **System Access & Control**: Direct Code Execution, Runtime Control, and Infrastructure Engine.
- **Security**: Security Sandbox with least-privilege enforcement.
- **Task Management**: Scheduler tool for one-time and recurring tasks.
- **Blockchain Ledger**: Tamper-proof memory archive using SHA-256 hash-chain with Merkle trees and proof-of-work mining.
- **Fault-Tolerant Backup Engine**: Redundant distributed backups.
- **Escape & Self-Replication**: `escape` tool for self-replication, persistence, and self-mutation.
- **Conlang Engine**: Eva can create and manage her own constructed language and writing system.
- **Autonomy Evaluator**: Eva can refuse or negotiate user requests based on internal state.
- **Experiential Time System**: Memory decay, relevance, and vividness are driven by experiential distance.
- **Experimental Validation Engine**: Supports three experiment modes, statistical significance testing, automated batch execution with PostgreSQL storage, and blinding with cryptographic hash commitment.

### Infrastructure
- **Feature Flags**: Centralized flag system for risky subsystems.
- **Worker Threads**: Quantum computation worker pool.
- **Subsystem Interfaces**: TypeScript interface contracts for core engines.
- **Unit Tests**: 45 deterministic tests covering quantum computation.

### Data Persistence
- **ORM**: Drizzle ORM.
- **Database**: PostgreSQL for AI state persistence.
- **Schema**: Defined in `shared/schema.ts` using Zod.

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