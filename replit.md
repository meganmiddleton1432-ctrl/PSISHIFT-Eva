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

### Recent Fixes
- **Eva runs autonomously by default (owner's choice)**: `ENABLE_AUTONOMOUS_AGENT` is on, and the dream loop / boot reflection default on, so Eva acts on her own, reflects, and can invent her own new tools (`create_tool` / `develop_capability`) without being prompted. This is the source of background paid Grok (xAI) charges when no one is chatting. Cost is naturally capped because the xAI account has no auto-refill: she pauses when prepaid credits run out until more are bought. Eva still has no payment, card, or bank capability of any kind.
- **Analytics unique-visitor count** uses `count(distinct coalesce(visitor_id, session_id))` so events recorded before the visitor_id cookie was added still contribute one unique per session (windows like 7d/30d previously showed identical low counts).
- **iPhone scrolling on Notebook tabs (Dictionary, Phrases, Particles, Quiz, Flashcards, Chat)**: swapped Radix `ScrollArea` for a native overflow div with `WebkitOverflowScrolling: touch` + `touchAction: pan-y` so iOS Safari momentum scroll engages reliably.
- **Notebook Phrases tab** now translates every curated English sentence instantly using the shared client-side `translatePhraseClient` helper (extracted to `client/src/lib/conlang-translate.ts` so the Studio's Phrases tab and the Notebook's tab share one implementation). The previous per-category Translate button is gone.
- **Session-secret hardening + owner lockdown**: removed the source-visible session-secret fallback (now fails closed in production, random per-boot in dev). Added an `ownerLockdown` middleware that, when `OWNER_LOCKDOWN=true`, refuses every `/api` request from a non-owner session (login/logout stay open). Set in the production environment only, so the deployed app is owner-only while dev stays open. Note: only rotating `SESSION_SECRET` invalidates an already-stolen cookie; that and republishing are owner-only manual steps.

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