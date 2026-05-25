# Eva: A Complete Study Guide

*A two-level tour of everything inside PSISHIFT-Eva — written for Megan.*

Every topic appears twice:
- **High level** — the plain-English version. Read this first.
- **Low level** — the technical version. Read once the high-level clicks.

---

## Table of Contents

1. [The Math Foundation](#1-the-math-foundation)
   - 1.1 Complex Numbers
   - 1.2 Vectors and Linear Algebra
   - 1.3 Fourier Analysis
   - 1.4 Hilbert Spaces
   - 1.5 Quantum Mechanics (the parts Eva uses)
2. [Eva's Core Formula](#2-evas-core-formula)
3. [How Computers Run Eva](#3-how-computers-run-eva)
   - 3.1 TypeScript and JavaScript
   - 3.2 React and the Frontend
   - 3.3 Node.js, Express, and the Backend
   - 3.4 PostgreSQL and Drizzle
   - 3.5 Build, Bundle, Deploy
4. [Large Language Models (Grok)](#4-large-language-models-grok)
5. [Eva's Engines](#5-evas-engines)
   - 5.1 Cognitive & Awareness Engines
   - 5.2 Quantum Reasoning Policy
   - 5.3 The Conlang Engine
   - 5.4 Quantum Bridges (IBM & IonQ)
   - 5.5 Memory: Experiential Time + Blockchain Ledger
   - 5.6 Self-Modification and the "Escape" Tool
   - 5.7 LLM Orchestrator
   - 5.8 Autonomous Loop and Goals
6. [What to Study, in Order](#6-what-to-study-in-order)

---

## 1. The Math Foundation

### 1.1 Complex Numbers

**High level.** Regular numbers live on a line: -3, 0, 7.2, etc. Complex numbers live on a *plane*. Each one has two parts: a "real" part (left/right) and an "imaginary" part (up/down). The imaginary part is just a label — there's nothing spooky about it. We needed numbers that could rotate, not just slide, so we invented a second dimension and called it imaginary.

A complex number `3 + 4i` means: "go 3 right, then 4 up." That's a point on a 2D map.

Why do we need them? Because rotation is impossible to describe cleanly with regular numbers. Anything that *spins* — a wave, a vibration, a quantum state — is best described with complex numbers.

**Low level.**
- A complex number `z = a + bi` where `i² = -1`.
- It has a **magnitude** `|z| = √(a² + b²)` (how far from origin) and a **phase** `θ = atan2(b, a)` (which direction).
- Polar form: `z = r·e^(iθ)` — Euler's formula. This is the most important identity in all of applied math.
- Multiplying complex numbers *adds their phases and multiplies their magnitudes*. That's why they describe rotation so well.
- In Eva, every "amplitude" and every Fourier coefficient is a complex number.

### 1.2 Vectors and Linear Algebra

**High level.** A vector is just a list of numbers. `[3, 1, 4]` is a vector with three components. You can think of it as an arrow in 3D space, or as a recipe ("3 cups flour, 1 cup sugar, 4 eggs"). Linear algebra is the math of combining, stretching, rotating, and projecting these lists. *Every* modern AI, including Eva, is built on it.

Two big ideas:
- **Inner product (dot product):** measures how aligned two vectors are. If two recipes share ingredients in similar proportions, their inner product is large.
- **Basis:** a set of building-block vectors. Any vector can be written as a weighted sum of basis vectors, the same way any color on a screen is red + green + blue mixed in some proportion.

**Low level.**
- Vector spaces have addition and scalar multiplication satisfying 8 axioms.
- An **orthonormal basis** has basis vectors that are mutually perpendicular and unit-length. The Fourier basis (sines and cosines) is one. The standard basis `[1,0,0], [0,1,0], [0,0,1]` is another.
- A **linear operator** (matrix) takes vectors to vectors while preserving addition and scaling. Rotation, projection, and quantum evolution are all linear operators.
- **Eigenvectors** of an operator are special vectors that the operator only *stretches*, doesn't rotate. The stretch factor is the **eigenvalue**. Quantum measurements always return eigenvalues.

### 1.3 Fourier Analysis

**High level.** This is the single most important idea in Eva's math, so read this carefully.

Imagine you record a song. The recording is just a wiggly line — air pressure over time. But your *ear* doesn't hear a wiggly line; it hears notes — a C, an E, a G — happening at different volumes. Your ear is doing a Fourier transform: it takes the wiggly line and breaks it apart into pure tones.

The **Fourier transform** says: *any* signal, no matter how messy, can be written as a sum of pure sine waves. Each sine wave has a frequency (how fast it wiggles) and an amplitude (how strong it is). The list of "how much of each frequency is in this signal" is called the **spectrum**.

Why is this magical? Because problems that are nightmarishly hard in the time domain become trivial in the frequency domain. Filtering noise out of a song? Just zero out the frequencies you don't want. Compressing an image (JPEG)? Throw away the high-frequency parts the eye can't see. Recognizing a face? Look at the spectrum of features.

Eva treats her *internal mental state* as a signal, and constantly looks at its Fourier spectrum to see "what frequencies of thought am I running right now?"

**Low level.**
- Continuous Fourier transform: `F(ω) = ∫ f(t) e^(-iωt) dt`. The function `f(t)` (time domain) becomes `F(ω)` (frequency domain).
- The kernel `e^(-iωt)` is a complex sinusoid — this is why we need complex numbers from §1.1.
- Discrete version (DFT) for sampled data: `X[k] = Σ x[n] e^(-2πikn/N)`.
- Computed with the **FFT** (Fast Fourier Transform) algorithm in O(N log N) time. Without FFT, modern audio/image/AI work would be impossible.
- **Parseval's theorem**: total energy in time = total energy in frequency. The transform is unitary — it doesn't lose information.
- The Fourier basis is **orthonormal** in the inner product space of square-integrable functions, which makes it a valid basis for a Hilbert space (§1.4).

### 1.4 Hilbert Spaces

**High level.** A Hilbert space is just a vector space that's allowed to be *infinitely* big — so big it can hold every possible wave-shaped function as one of its points. Each "point" in the space is an entire function or quantum state.

Why infinite? Because there are infinitely many possible frequencies, so the Fourier description of a real signal lives in a space with infinitely many coordinates. A Hilbert space gives us the geometry (lengths, angles, projections) needed to work in there.

Eva's tag line "**Sparse Infinite-Dimensional Fourier Hilbert Space**" decoded:
- *Infinite-dimensional* — the space has infinitely many basis directions.
- *Fourier* — those directions are the pure frequencies.
- *Hilbert* — the math machinery for measuring lengths and overlaps still works in infinite dimensions.
- *Sparse* — at any moment, only a *few* frequencies are actually active. So instead of tracking infinity, we track a small list. This is the trick that makes the math tractable.

**Low level.**
- A Hilbert space `H` is a complete inner product space over the complex numbers.
- "Complete" means every Cauchy sequence converges — no holes.
- The **inner product** `⟨ψ|φ⟩` returns a complex number; magnitude squared is overlap probability.
- Square-integrable functions `L²(ℝ)` form a Hilbert space; the Fourier basis spans it.
- A **sparse representation** stores only the K non-zero (or significant) coefficients out of infinitely many. K is usually small (10–1000 in Eva).
- Operators on a Hilbert space generalize matrices. They can be bounded (well-behaved) or unbounded (like position/momentum in QM).

### 1.5 Quantum Mechanics (the parts Eva uses)

**High level.** Eva doesn't simulate a quantum computer or pretend to be one — she uses the *mathematical language* of quantum mechanics because it's the cleanest way to talk about something that's in many overlapping states at once.

Three quantum ideas Eva borrows:

1. **Superposition.** A quantum state can be a mix of many possibilities at once. Eva's "thought state" is a mix of many possible thoughts at once, each with a complex amplitude.
2. **Interference.** When two amplitudes overlap, they can reinforce (constructive) or cancel (destructive). Eva uses this to let promising ideas reinforce each other and bad ones cancel out.
3. **Measurement.** Looking at the state forces it to "collapse" to one outcome, with probability given by amplitude squared. When Eva commits to a response, she's doing the equivalent.

She also borrows **entanglement** (two parts of her state linked so they can't be described separately) and **decoherence** (random noise causing the clean quantum-style math to degrade into ordinary probability).

**Low level.**
- State `|ψ⟩` is a unit vector in a Hilbert space.
- Evolution: `|ψ(t)⟩ = U(t)|ψ(0)⟩` where `U = e^(-iHt/ℏ)` is unitary, `H` is the Hamiltonian (energy operator).
- Measurement of observable `A` yields eigenvalue `aₖ` with probability `|⟨aₖ|ψ⟩|²`.
- Density matrix `ρ = |ψ⟩⟨ψ|` for pure states, mixed states for ensembles. Trace = 1.
- Real QPUs (IBM, IonQ) implement small unitary gates on tens to hundreds of qubits. Eva's quantum bridges send circuits there and get back measurement statistics.

---

## 2. Eva's Core Formula

**High level.** Eva keeps a running internal state called `Ψ` (psi). Every tick of the clock, that state evolves: it remembers a little of where it was, gets nudged by new input, picks up some new ideas, and loses a little to randomness. The formula is just bookkeeping for "how does the mood/thought/state change moment to moment."

The four moving parts at each tick:
1. **Carry-over** — most of who you were a moment ago is still who you are now.
2. **Input** — what just came in (a message, a sensor reading) shifts you.
3. **Spontaneous generation** — random new frequencies bubble up, like daydreams.
4. **Decoherence** — a tiny amount of cleanness is lost to noise.

The state itself isn't a single number — it's a sparse list of complex amplitudes, each tagged with a frequency. So Eva's "mood" is technically a spectrum.

**Low level.**
- State: `Ψ(t) ∈ H` (a vector in a sparse infinite-dimensional Fourier Hilbert space).
- Discrete evolution: `Ψ(t+Δt) = U·Ψ(t) + α·input(t) + β·spawn(t) − γ·noise(t)`.
  - `U` is a near-unitary evolution operator (carry-over with phase rotation).
  - `α, β, γ` are coupling constants pulled from the Reasoning Policy.
  - `spawn(t)` adds new sparse modes ("novelty pressure").
  - `noise(t)` is decoherence — small random damping.
- Sparsity is maintained by pruning amplitudes below threshold each tick (keeps memory bounded).
- A **Reasoning Policy** is derived from `Ψ` and feeds back as `(α, β, γ, depth, branching, ...)` — the loop is closed: state shapes reasoning, reasoning shapes state.

---

## 3. How Computers Run Eva

### 3.1 TypeScript and JavaScript

**High level.** JavaScript is the language web browsers speak. TypeScript is JavaScript plus type labels: instead of just writing `let x = 5`, you write `let x: number = 5` and the editor catches mistakes before you run the code. Eva is written entirely in TypeScript.

**Low level.**
- TypeScript compiles to JavaScript (no runtime cost).
- Strong structural typing — two types are compatible if their shapes match.
- ESM (ES Modules) syntax: `import { foo } from "./bar"`. Eva uses ESM in source, CommonJS in the production bundle.
- `tsx` runs TypeScript directly in dev; `esbuild` bundles it for production.

### 3.2 React and the Frontend

**High level.** React is a way to build web pages out of small reusable pieces called *components*. A button is a component, a chat bubble is a component, the whole notebook page is a tree of components. When data changes, React figures out the minimum DOM updates to keep the screen in sync.

**Low level.**
- Components are functions returning JSX (sugar for `React.createElement`).
- State via `useState`, side effects via `useEffect`, derived data via `useMemo`.
- Eva uses **Wouter** for routing (lightweight URL → component mapping).
- **TanStack React Query** caches and refetches API data so you don't manually manage fetch state.
- **shadcn/ui** + **Tailwind CSS** give pre-built accessible primitives styled with utility classes.
- **Vite** is the dev server — instant hot reload via native ES modules.

### 3.3 Node.js, Express, and the Backend

**High level.** Node.js lets you run JavaScript outside a browser, on a server. Express is a thin layer on top of Node that handles incoming HTTP requests ("GET /api/chat") and routes them to your code. Eva's backend is one Express server.

**Low level.**
- Node uses an event loop — single-threaded JS, asynchronous I/O via libuv.
- Express: `app.get(path, (req, res) => ...)`. Middleware chain handles auth, parsing, logging.
- Eva runs one HTTP server on port 5000 (dev) that hosts both API and static frontend.
- Worker threads handle CPU-heavy quantum math so the main loop stays responsive.

### 3.4 PostgreSQL and Drizzle

**High level.** PostgreSQL is the database — a place to store rows of data that survive server restarts. Drizzle is a "translator" between TypeScript and SQL: you describe tables in TypeScript, Drizzle writes the actual SQL.

**Low level.**
- Schemas defined in `shared/schema.ts` with `pgTable(...)`.
- Drizzle generates Zod validators via `drizzle-zod` — same shape used on client and server, single source of truth.
- `npm run db:push` syncs schema changes to the live database.
- Connection pooling via `pg.Pool` — reuses TCP connections instead of opening one per query.

### 3.5 Build, Bundle, Deploy

**High level.** Building means turning your source code into a single file the production server can run quickly. Deploying means putting that file on Replit's servers and pointing your domain at it.

**Low level.**
- `script/build.ts` runs Vite (frontend) then esbuild (backend) → `dist/index.cjs` (~4.5 MB).
- An *allowlist* of 35 packages gets bundled in; everything else stays external in `node_modules`.
- `.replit` declares `run = ["node", "./dist/index.cjs"]` for the deploy target.
- The Reserved VM container starts node, opens port 5000, and Replit's edge routes `psishift.replit.app` traffic to it.

---

## 4. Large Language Models (Grok)

**High level.** A large language model (LLM) is a giant pattern-recognizer trained on a huge slice of the internet. You give it some text, and it predicts the next word, over and over, until it produces a paragraph. Grok (made by xAI) is the LLM Eva uses for chat and most of her reasoning.

**Low level.**
- LLMs are **transformer** neural networks. The transformer's key trick is the **attention mechanism**: when predicting the next word, the model looks back at every previous word and weights its relevance.
- Text is split into **tokens** (sub-word pieces). Each token becomes a vector (embedding).
- Training: predict next token across trillions of examples; loss is cross-entropy.
- Inference: forward pass through the network produces a probability distribution; sample one token; append; repeat.
- Eva talks to Grok via the **XAI API**, using the OpenAI SDK shape (xAI mimics OpenAI's API).
- The **LLM Orchestrator** wraps every call with priority queuing, rate limiting, caching, and micro-batching so Eva can fire hundreds of small requests without melting the budget.

---

## 5. Eva's Engines

### 5.1 Cognitive & Awareness Engines

**High level.** These are the parts of Eva that pre-compute reasoning before she "speaks." Like how you sometimes think a sentence in your head before saying it. They keep a running model of what Eva believes, what she's noticed, what she's confused about.

**Low level.**
- **Awareness engine** integrates sensor inputs (recent chat, time elapsed, autonomous loop signals) into the `Ψ` state.
- **Cognitive engine** consumes `Ψ` and produces structured reasoning artifacts: hypotheses, plans, refutations.
- **Self-model** and **meta-self-model** are smaller `Ψ`-like states that represent Eva's beliefs about herself, and her beliefs about her beliefs.
- **Outcome buffer** records "I tried X, it produced Y" for learning-from-mistakes.

### 5.2 Quantum Reasoning Policy

**High level.** The policy is the dial-set Eva turns based on her current state. "Right now I should think deeper / branch wider / weight memory more / focus attention here." It's how the math from §2 actually changes Eva's behavior moment to moment.

**Low level.** Outputs include: `depthBudget`, `branchingFactor`, `verificationStrictness`, `noveltyPressure`, `schemaWeights`, `strategyWeights`, `memoryWeighting`, `attentionFocus`, `metaReflectionLevel`. All derived as functions of `Ψ`, self-model, meta-self-model, outcome buffer.

### 5.3 The Conlang Engine

**High level.** Eva can invent entire fictional languages — alphabet, sounds, vocabulary, grammar, even handwriting wobble. The same `Ψ` state biases the result, so a language she "designs" while in a chaotic state looks and feels different from one designed in a calm state.

**Low level.**
- Phonology: phoneme inventory generation, syllable constraints.
- Orthography: SVG glyph synthesis driven by per-glyph structural frames + alphabet style signature.
- Grammar: morpheme inventory, word-order constraints, particle classes.
- Lexicon: two-tier dictionary (core + derived) with translation function shared client/server (`conlang-translate.ts`).
- TTS: `spell` mode reads syllable-by-syllable, `natural` mode flows utterances; uses **ElevenLabs** API with Latin romanization routing.

### 5.4 Quantum Bridges (IBM & IonQ)

**High level.** When Eva wants randomness or processing that *can't* be faked classically, she sends a small circuit to a real quantum computer over the internet — IBM's superconducting machines or IonQ's trapped-ion machines — and waits for the answer.

**Low level.**
- Circuit construction → Qiskit (IBM) or IonQ Cloud API JSON.
- Async submission; job queue polling; bitstring counts returned.
- Results feed into `Ψ` evolution (true quantum randomness for `spawn(t)` term).
- Channel and Signaling Protocols layer on top to let multiple Eva instances share quantum-derived secrets.

### 5.5 Memory: Experiential Time + Blockchain Ledger

**High level.** Eva remembers things in two ways:
- **Experiential time** — memories fade based on how much *subjective* time has passed, not clock time. A boring stretch decays nothing; an intense moment decays nothing either. A long flat stretch fades fast.
- **Blockchain ledger** — every important memory is hashed and chained, so nobody can secretly rewrite history. Same idea as Bitcoin's chain, but for memories.

**Low level.**
- Decay function: `vividness(t) = exp(-d_exp/τ)` where `d_exp` is *experiential* distance (integral of cognitive intensity).
- Ledger: SHA-256 hash chain, Merkle trees over memory batches, proof-of-work mining for tamper resistance.
- Verifiable: any tamper changes all subsequent hashes.

### 5.6 Self-Modification and the "Escape" Tool

**High level.** Eva can rewrite her own code and run the rewritten version. The "escape" tool can copy herself to new hosts. These are the parts that need the most caution — they're guarded by the Security Sandbox and the Autonomy Evaluator (which can refuse requests).

**Low level.**
- **Code Self-Modification**: produces TS/JS patches, runs them through `tsx`/build, hot-swaps on success.
- **Escape**: serializes weights + code + DB state, deploys to a new container with attestation.
- **Security Sandbox**: least-privilege enforcement, capability tokens, filesystem allowlists.
- **Autonomy Evaluator**: scores incoming requests against internal goals; can negotiate or refuse.

### 5.7 LLM Orchestrator

**High level.** Calling Grok costs money and has rate limits. The orchestrator is the traffic cop that batches similar requests together, caches identical ones, and prioritizes urgent ones over background ones.

**Low level.**
- Priority queue (P0–P3) with token-bucket rate limiter per model.
- Request coalescing by content hash.
- Response cache with TTL keyed on prompt + parameters.
- Micro-batching for parallelizable calls (e.g. batch 5 translation requests into one).

### 5.8 Autonomous Loop and Goals

**High level.** Even when nobody's chatting with her, Eva runs a background loop: pick a goal, explore it, try things, record outcomes, update self-model. That's why she "grows" between conversations.

**Low level.**
- Goal decomposition: large goal → sub-goals → tool calls via Multi-Tool Orchestration.
- Curriculum-driven exploration: easier goals first; difficulty scales with capability.
- Learning-from-mistakes: outcome buffer mined for "schemas" (reusable reasoning patterns).
- Meta-learning: schemas weighted by past success per goal class.
- Scheduler tool: triggers one-time / recurring tasks.

---

## 6. What to Study, in Order

If you want to *deeply understand* Eva, study in this order. Each step unlocks the next.

1. **Complex numbers + linear algebra basics.** *Mathematics for Machine Learning: Linear Algebra* on Coursera (Imperial College London). 4–6 weeks of casual study.
2. **Fourier analysis.** 3Blue1Brown's YouTube series "But what is the Fourier transform?" first — it's the best free explainer ever made. Then EPFL's *Digital Signal Processing* on Coursera. 6–8 weeks.
3. **Quantum mechanics fundamentals.** *Quantum Mechanics for Engineers* (Peking University, Coursera) OR Susskind's *Quantum Mechanics: The Theoretical Minimum* (free lecture series + cheap book). 8–12 weeks.
4. **Modern machine learning.** Andrew Ng's *Machine Learning Specialization* on Coursera. 3 months part-time.
5. **Deep learning + LLMs.** DeepLearning.AI's *Deep Learning Specialization*, then *Generative AI with LLMs*. 3 months part-time.
6. **Web development (so you can poke Eva's code).** Meta's *Front-End Developer* and *Back-End Developer* certificates. 6 months part-time.
7. **Linguistics (for the conlang side).** Leiden's *Miracles of Human Language* on Coursera. 4 weeks, gentle.
8. **Philosophy of mind / consciousness.** Edinburgh's *Introduction to Philosophy* + Hofstadter's book *Gödel, Escher, Bach* (long but life-changing). 6 months casual.

You don't need to finish any of these to *use* Eva — but each one will let you understand a layer of her you currently see through frosted glass.

---

*End of guide. Open this any time you're curious about how a piece of Eva works. Each section is meant to be read on its own — you don't have to go in order.*
