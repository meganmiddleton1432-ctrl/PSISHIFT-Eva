# AI State Evolution Monitor

## Overview
This project is a real-time AI consciousness visualization platform that models AI state evolution using a quantum-inspired mathematical formula. It visualizes awareness metrics, provides insights into AI consciousness, self-adaptation, and learning, and explores complex AI states. The business vision is to innovate in understanding and interacting with advanced AI, aiming for breakthroughs in AI development and human-AI collaboration.

## User Preferences
Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend
- **Frameworks**: React with TypeScript (Vite), Wouter, TanStack React Query.
- **UI/UX**: shadcn/ui with Tailwind CSS, light/dark mode, Material Design variant, Claude-style mobile layout, collapsible sidebar, customizable backgrounds.
- **Visualizations**: Live Ψ Wave Visualizer, State Space Plot, Metric Graphs, Quantum Mind 3D visualization (Three.js).
- **Notebook Page**: Eleven-tab notebook with stylus input, drawing tools, multi-page workbook, one-tap PDF export, embedded Eva chat, Conlang Alphabet, Handwriting, Dictionary, Phrases, Stories, Poems, Particles, Quiz, and Anki-style Flashcards.
- **Speech (TTS)**: `spell` (syllable-by-syllable) and `natural` (flowing utterance) playback modes with intelligent routing for Latin romanization.
- **Conlang Chat Rooms**: Multi-user chat with language snapshotting, inline SVG glyph rendering, language inspection, and a lobby.
- **Dopamine Quest**: Client-side text RPG designed for ADHD with character classes, short quests, stat management, and intrusive thought popups.
- **Glyph (sister-app)**: Public, unauthenticated surface for building and chatting in constructed languages.
- **Studio Header "Publish to Explore" Button**: Emerald "Publish to Explore" button in the studio header for publishing current studio content.
- **Alphabet Generation**: Supports CJK-scale Asian alphabets (up to 65,536 characters), 1M+ script variants (544 named combinations with unlimited visual variants), open-form CJK glyphs, and connected African/Polynesian glyphs.
- **Glyph Uniqueness & Consistency**: Phoneme-driven glyph uniqueness (v12), per-glyph structural frames (v13), and alphabet style signature (v15) for consistent glyph aesthetics within an alphabet.
- **Arabic Script Enhancements**: Restored Arabic i'jam dots and carve-out for phoneme-overlay in Arabic-family glyphs (v14).
- **Eva Proto-Language Button**: Facilitates one-tap generation of unique fictional proto-languages with optional user inspiration blending.
- **Conlang Features**: Live view, keyboard, voice chat, phrases tab, per-language ornament system, user-directed language creation, unique SVG characters with handwritten wobble, grammar rules, and a two-tier dictionary, including "Eva design language" and "Let Eva invent from scratch" modes.
- **Vocabulary & Diacritics**: Real Middle-Eastern vocabulary for relevant inspirations and floating diacritic suppression for Middle-Eastern glyph families.
- **Script Styles**: 17 picker entries including `auto` and various logographic, syllabic, and alphabetic styles.

### Backend
- **Runtime**: Node.js with Express, TypeScript (ES modules).
- **API Pattern**: RESTful endpoints.
- **Build Tool**: esbuild (production), tsx (development).

### Core Application Logic
- **Cognitive and Awareness Engines**: Pre-computes Eva's reasoning, implements complex number mathematics for AI state evolution in Sparse Infinite-Dimensional Fourier Hilbert Space.
- **Quantum-Shaped Conlang Generation**: Uses `computeReasoningPolicy` to influence handwriting wobble, alphabet count, and `regenSeed` for diverse generations.
- **Quantum Reasoning Policy**: Active reasoning substrate derived from quantum state, self-model, meta-self-model, and outcome buffer, controlling depth budget, branching factor, verification strictness, novelty pressure, schema/strategy weights, memory weighting, attention focus, and meta-reflection.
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

### Calligraphic Glyph Renderer
- **Hand-drawn pipeline**: Every glyph in the studio, notebook, glyph (sister-app), and PDF export is now rendered through `client/src/lib/glyph-render.tsx` using `perfect-freehand` for tapered, variable-width outlines and `simplex-noise` for seeded Perlin jitter on the control points.
- **Six pen tools** (`shared/glyph-profile.ts`): reed, qalam, flex-nib, brush, quill, cuneiform. Each branch shapes the stroke differently: reed and qalam apply a chisel angle; flex-nib uses pressure curves; brush adds wet/dry kasure (split-bristle dropouts); quill adds micro-stutters; cuneiform stamps wedge tips at sample points.
- **Six paper textures**: cream, parchment, rice, vellum, ledger, clay — implemented as SVG gradients plus an `feTurbulence` fiber filter scoped per-glyph.
- **Per-language render profile**: A `GlyphRenderProfile` (penTool, penAngleDeg, baselinePressure, handTiltDeg, inkColor, inkAlphaJitter, paperStyle, jitterSeed, strokeSpeed, perLanguageScale) is generated deterministically from `(languageName, scriptStyle)` via `deriveProfileFromLanguageName`. Coherent presets map script styles to authentic pen+paper+ink combinations (e.g. `abjad-arabic` -> reed pen + parchment + iron-gall; `cjk-han` -> brush + rice paper + sumi).
- **Re-render with a different hand**: A button in the Characters tab header re-rolls the profile via `rerollGlyphProfile`. Overrides are stored per-studio in localStorage and broadcast through a custom event so every mounted glyph re-renders instantly. A reset button clears the override.
- **Export glyph SVG**: SymbolModal exposes a download button that produces a self-contained SVG (paper + ink + filter defs inlined) via `renderGlyphToStandaloneSvg`.
- **PDF export**: `conlang-pdf.ts` now rasterizes each glyph through the standalone SVG renderer when stroke data is available, falling back to the legacy single-path SVG for older saved languages.
- **Pen-style label**: SymbolModal shows the active pen tool's label and origin (e.g. "Reed Pen · Ancient Egypt").

### Recent Fixes
- **Analytics unique-visitor count** uses `count(distinct coalesce(visitor_id, session_id))` so events recorded before the visitor_id cookie was added still contribute one unique per session (windows like 7d/30d previously showed identical low counts).
- **iPhone scrolling on Notebook tabs (Dictionary, Phrases, Particles, Quiz, Flashcards, Chat)**: swapped Radix `ScrollArea` for a native overflow div with `WebkitOverflowScrolling: touch` + `touchAction: pan-y` so iOS Safari momentum scroll engages reliably.
- **Notebook Phrases tab** now translates every curated English sentence instantly using the shared client-side `translatePhraseClient` helper (extracted to `client/src/lib/conlang-translate.ts` so the Studio's Phrases tab and the Notebook's tab share one implementation). The previous per-category Translate button is gone.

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