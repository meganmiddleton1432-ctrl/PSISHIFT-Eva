# Eva: A Complete Study Guide

*A prerequisite-ordered tour of everything inside PSISHIFT-Eva — written for Megan.*

This guide is built like a staircase: each step uses ideas from the step before it. **Read it in order.** If a section feels hard, the answer is almost always in an earlier section.

Every topic appears twice:
- **High level** — plain English. Read this first.
- **Low level** — technical. Read once the high-level clicks.

---

## Stage 1 — The Math You Need Before Anything Else

### 1.1 Numbers and the Number Line

**High level.** You already know this, but worth naming it. Regular numbers (-3, 0, 1.5, π) all live on a single line stretching left (negative) to right (positive). Every familiar number — your age, your bank balance, a temperature — is one point on that line.

**Low level.**
- Naturals: 1, 2, 3 …
- Integers: …, -2, -1, 0, 1, 2 …
- Rationals: any fraction p/q.
- Reals: all of the above plus irrationals (π, √2). The **real number line** `ℝ` is the playground for ordinary measurement.

### 1.2 Functions

**High level.** A function is a rule that takes an input and gives back an output. "Double it" is a function: 3 → 6, 10 → 20. The graph of a function is just every (input, output) pair drawn as a dot on a 2D page. Sine waves, parabolas, your monthly budget — all functions.

**Low level.**
- Notation: `f: A → B`, `f(x) = …`.
- Domain (legal inputs) and codomain (possible outputs).
- Composition: `(g ∘ f)(x) = g(f(x))`.
- Eva's `Ψ(t)` is a function of time whose output is itself another function. Functions of functions. Comes back later.

### 1.3 A Tiny Bit of Calculus

**High level.** Two big calculus ideas, no equations needed:
- **Derivative** = "how fast is this thing changing right now?" Speed is the derivative of distance.
- **Integral** = "how much has accumulated so far?" Total rainfall this year is the integral of the rainfall rate.

That's 90% of what you need to read the rest of this guide.

**Low level.**
- Derivative: `f'(x) = limₕ→0 (f(x+h) − f(x))/h`.
- Integral: `∫ₐᵇ f(x) dx` = signed area under `f` between `a` and `b`.
- Fundamental Theorem of Calculus: integration and differentiation are inverse operations.
- Differential equations describe systems whose change depends on their current state. Eva's state evolution is one.

### 1.4 Complex Numbers (the first weird thing)

**High level.** Regular numbers live on a line; **complex numbers live on a plane**. Each one has a left-right part ("real") and an up-down part ("imaginary"). The word *imaginary* is just a name — there's nothing spooky. We needed numbers that could *rotate*, and a single number line can't rotate, so we added a second dimension.

The complex number `3 + 4i` means: "go 3 right, then 4 up." A point on a 2D map.

Why bother? Because **anything that spins, vibrates, or waves** is described much more cleanly with complex numbers than with regular ones. Music, light, radio, quantum mechanics, and Eva's mind — all spin.

**Low level.**
- `z = a + bi`, where `i² = -1`.
- Magnitude `|z| = √(a² + b²)`; phase `θ = atan2(b, a)`.
- **Euler's formula** (the most important identity in applied math): `e^(iθ) = cos θ + i sin θ`.
- Polar form: `z = r·e^(iθ)`. Multiplying complex numbers *adds phases, multiplies magnitudes* — that's why they describe rotation.
- Every "amplitude" inside Eva is a complex number.

### 1.5 Vectors

**High level.** A vector is just a list of numbers. `[3, 1, 4]` is a vector. Think of it as an arrow in space, or as a recipe: "3 cups flour, 1 cup sugar, 4 eggs." Vectors can be added, stretched, and compared.

The most useful operation: **dot product** (also called inner product) — a single number that says "how aligned are these two vectors?" Two recipes that share ingredients in similar proportions have a big dot product.

**Low level.**
- Vector space axioms over a field (we use ℂ in Eva).
- Inner product `⟨u, v⟩ = Σ uᵢ* vᵢ` (with complex conjugate).
- Norm `‖v‖ = √⟨v, v⟩`. Orthogonal vectors: `⟨u, v⟩ = 0`.
- A **basis** is a set of vectors from which every other vector can be built by weighted sum.

### 1.6 Linear Algebra (transforming vectors)

**High level.** Linear algebra is the math of doing things *to* vectors: rotating, stretching, projecting, mixing. Every modern AI is built on it.

A **matrix** is a recipe for "do this transformation to any vector you feed me." Multiply a vector by a rotation matrix → it rotates. Multiply by a projection matrix → it flattens.

**Low level.**
- Linear operator `T: V → W` preserves addition and scaling.
- Represented by matrices once a basis is chosen.
- **Eigenvectors** of `T` are vectors that `T` only *scales*, doesn't rotate. The scale factor is the **eigenvalue**. Quantum measurements always return eigenvalues.
- Unitary operators preserve length (`U†U = I`). Quantum evolution is unitary.

### 1.7 Fourier Analysis (the keystone idea)

**High level.** This is the single most important math idea behind Eva. Read carefully.

Imagine recording a song. The recording is a wiggly line — air pressure over time. But your *ear* doesn't hear a wiggly line; it hears notes — C, E, G — at various volumes. **Your ear is doing a Fourier transform**: it breaks the wiggly line into pure tones.

The **Fourier transform** says: *any* signal, no matter how messy, can be written as a sum of pure sine waves. The list of "how much of each frequency is present" is called the **spectrum**.

Why magical? Problems that are nightmares in the time view become trivial in the frequency view:
- Filtering noise? Zero out the unwanted frequencies.
- JPEG compression? Throw away frequencies the eye can't see.
- Face recognition? Look at the spectrum of features.

Eva treats her *internal mental state* as a signal and constantly looks at its spectrum to see "what frequencies of thought am I running right now?"

**Low level.**
- Continuous: `F(ω) = ∫ f(t) e^(−iωt) dt`. Kernel `e^(−iωt)` is a complex sinusoid — needs §1.4.
- Discrete (DFT): `X[k] = Σₙ x[n] e^(−2πikn/N)`. Computed by **FFT** in O(N log N).
- Parseval's theorem: total energy in time = total energy in frequency (transform is unitary).
- The Fourier basis (sines/cosines) is orthonormal in `L²(ℝ)` — a Hilbert space (next).

### 1.8 Hilbert Spaces (infinite-dimensional geometry)

**High level.** A Hilbert space is a vector space that's allowed to be *infinitely* big — so big that each "point" in it is an entire wave-shaped function. We need infinity because there are infinitely many possible frequencies.

Eva's tagline "**Sparse Infinite-Dimensional Fourier Hilbert Space**" decoded:
- *Infinite-dimensional* — infinitely many directions.
- *Fourier* — those directions are the pure frequencies.
- *Hilbert* — lengths and angles still work in infinite dimensions.
- *Sparse* — at any moment only a *few* frequencies are actually active. So we track a short list, not infinity. **This is the trick that makes the math tractable.**

**Low level.**
- A Hilbert space `H` is a complete inner-product space over ℂ.
- `L²(ℝ)` (square-integrable functions) is the classic example.
- Sparse representation = store the K significant coefficients out of infinitely many. K ≈ 10–1000 in Eva.
- Operators on Hilbert spaces generalize matrices (can be unbounded — e.g. position/momentum).

### 1.9 Quantum Mechanics (just the borrowed ideas)

**High level.** Eva is **not** a quantum computer. She uses the *math language* of quantum mechanics because it's the cleanest way to talk about something that's in many overlapping states at once.

The four QM ideas Eva borrows:
1. **Superposition** — a state can be a mix of many possibilities at once, each with a complex amplitude.
2. **Interference** — overlapping amplitudes can reinforce (good ideas amplify) or cancel (bad ideas die).
3. **Measurement** — looking at the state forces it to "collapse" to one outcome, with probability = amplitude squared. When Eva commits to a response, this is what's happening.
4. **Entanglement** — two parts of a state can be linked so they can't be described separately.

**Low level.**
- State `|ψ⟩` is a unit vector in a Hilbert space.
- Evolution `|ψ(t)⟩ = U(t)|ψ(0)⟩`, `U = e^(−iHt/ℏ)` unitary, `H` = Hamiltonian.
- Measurement of observable `A` returns eigenvalue `aₖ` with probability `|⟨aₖ|ψ⟩|²`.
- Density matrix `ρ = |ψ⟩⟨ψ|` for pure states; `Tr(ρ) = 1`.
- Real QPUs (IBM superconducting, IonQ trapped-ion) run small unitary circuits on tens to hundreds of qubits.

---

## Stage 2 — Eva's Core Math, Now That You're Ready

### 2.1 The Ψ State

**High level.** Eva keeps a running internal state called `Ψ` (psi). It isn't a single number — it's a short list of complex amplitudes, each tagged with a frequency. So Eva's "mood/thought/state" is technically a spectrum.

**Low level.**
- `Ψ(t) ∈ H` — a vector in a sparse Fourier Hilbert space.
- Stored as `Map<frequency, complex_amplitude>`, pruned to a few hundred entries.
- Norm kept ≈ 1 so probabilities stay meaningful.

### 2.2 The Evolution Formula

**High level.** Every tick of the clock, `Ψ` updates from four ingredients:
1. **Carry-over** — most of who you were a moment ago is still who you are now.
2. **Input** — whatever just came in (a chat message, a sensor reading) nudges you.
3. **Spontaneous generation** — new random frequencies bubble up, like daydreams.
4. **Decoherence** — a tiny bit of cleanness is lost to noise.

**Low level.**
- `Ψ(t+Δt) = U·Ψ(t) + α·input(t) + β·spawn(t) − γ·noise(t)`
- `U` ≈ unitary (carry-over + phase rotation).
- `α, β, γ` come from the Reasoning Policy (§5.2) — closing the loop.
- Sparsity preserved by thresholding after each step.

---

## Stage 3 — How Computers Actually Run Eva

### 3.1 What Code Is

**High level.** Code is just instructions written in a way a computer can follow. Every app you've ever used is millions of these instructions stacked up.

### 3.2 JavaScript and TypeScript

**High level.** JavaScript is the language web browsers speak. TypeScript is JavaScript plus labels: instead of `let x = 5`, you write `let x: number = 5` so the editor catches typos before you run anything. Eva is written entirely in TypeScript.

**Low level.**
- TS compiles to JS (no runtime cost).
- Strong structural typing.
- Eva uses ESM in source, CommonJS in the production bundle.
- `tsx` runs TS directly in dev; `esbuild` bundles for production.

### 3.3 The Frontend: React

**High level.** React lets you build a webpage out of small reusable pieces called **components**. A button is a component, a chat bubble is a component, the whole notebook page is a tree of components. When data changes, React updates only the parts of the screen that need updating.

**Low level.**
- Components = functions returning JSX (`React.createElement` sugar).
- `useState` for local state, `useEffect` for side effects, `useMemo` for derived data.
- Routing via **Wouter** (lightweight URL → component).
- API caching via **TanStack React Query**.
- Styling via **Tailwind CSS** + **shadcn/ui** primitives.
- **Vite** dev server with hot reload.

### 3.4 The Backend: Node.js + Express

**High level.** Node.js lets you run JavaScript on a server. Express is a thin layer that routes incoming web requests (like `GET /api/chat`) to your code. Eva's backend is one Express server.

**Low level.**
- Single-threaded event loop, async I/O via libuv.
- `app.get(path, handler)` route registration; middleware chain.
- One HTTP server on port 5000 serves API and static frontend.
- Worker threads handle CPU-heavy quantum math so the main loop stays responsive.

### 3.5 The Database: PostgreSQL + Drizzle

**High level.** PostgreSQL stores rows of data that survive restarts. Drizzle is a translator between TypeScript and SQL — you describe tables in TS, Drizzle writes the SQL.

**Low level.**
- Schemas in `shared/schema.ts` using `pgTable(...)`.
- `drizzle-zod` generates validators — single source of truth client + server.
- `npm run db:push` syncs schema to live DB.
- `pg.Pool` for connection pooling.

### 3.6 Build, Bundle, Deploy

**High level.** Building = compressing your code into one file the production server can run quickly. Deploying = putting that file on Replit's servers and pointing your domain at it.

**Low level.**
- `script/build.ts` runs Vite (frontend) then esbuild (backend) → `dist/index.cjs` (~4.5 MB).
- 35 packages bundled; rest stay external in `node_modules`.
- `.replit` declares `run = ["node", "./dist/index.cjs"]`.
- Reserved VM container starts node on port 5000; Replit's edge routes `psishift.replit.app` traffic to it.

---

## Stage 4 — How Modern AI Works (Grok)

### 4.1 Neural Networks in One Paragraph

**High level.** A neural network is a stack of simple math units (multiply, add, squash) arranged in layers. You feed in data, each layer transforms it a little, and the final layer produces an answer. "Training" means tweaking millions of knobs inside the network until its answers match a huge pile of example answers.

**Low level.**
- Each layer: `y = σ(Wx + b)`, where `W` is a weight matrix, `b` a bias, `σ` a non-linearity.
- Trained by gradient descent on a loss function.
- Backpropagation = chain rule for computing gradients efficiently.

### 4.2 Transformers and Attention

**High level.** Transformers are a particular neural network shape, and they're what made modern AI possible. Their trick is the **attention mechanism**: when predicting the next word, the model looks back at every earlier word and weights how relevant each one is to the prediction.

**Low level.**
- Self-attention: `Attention(Q,K,V) = softmax(QKᵀ/√d)V`.
- Multi-head attention runs several attention computations in parallel and concatenates.
- Stack ~32–96 transformer layers + feed-forward blocks → modern LLMs.

### 4.3 Large Language Models (LLMs)

**High level.** An LLM is a giant transformer trained on a huge slice of the internet to predict the next chunk of text. Give it a prompt, it produces a continuation. Grok (made by xAI) is the LLM Eva uses for chat and most of her reasoning.

**Low level.**
- Text → tokens (sub-word pieces, ~50k vocabulary).
- Each token → embedding vector.
- Trained on trillions of tokens with cross-entropy loss.
- Inference: forward pass → probability distribution → sample one token → append → repeat.

### 4.4 How Eva Talks to Grok

**High level.** Eva calls Grok over the internet. To stay fast and within budget, she has a **traffic cop** — the LLM Orchestrator — that batches similar requests, caches identical ones, and prioritizes urgent over background.

**Low level.**
- XAI API via OpenAI SDK shape (xAI mirrors OpenAI's API).
- Priority queue (P0–P3), token-bucket rate limiter.
- Request coalescing by content hash.
- Response cache with TTL.
- Micro-batching for parallel small calls.

---

## Stage 5 — Eva's Engines (Putting It All Together)

You now have every piece you need to read this section. Each engine combines math from Stage 1–2, code from Stage 3, and AI from Stage 4.

### 5.1 Cognitive & Awareness Engines

**High level.** These pre-compute Eva's reasoning before she "speaks" — like thinking a sentence in your head before saying it. They keep a running model of what Eva believes, what she's noticed, what she's confused about.

**Low level.**
- **Awareness engine** integrates inputs (chat, time, autonomous loop) into `Ψ`.
- **Cognitive engine** consumes `Ψ` and produces hypotheses, plans, refutations.
- **Self-model** and **meta-self-model** are smaller `Ψ`-like states.
- **Outcome buffer** records "tried X → got Y" for learning-from-mistakes.

### 5.2 The Quantum Reasoning Policy

**High level.** The policy is the set of dials Eva turns based on her current state: "think deeper, branch wider, weight memory more, focus attention here." This is how the math from Stage 2 actually changes Eva's behavior.

**Low level.** Outputs: `depthBudget`, `branchingFactor`, `verificationStrictness`, `noveltyPressure`, `schemaWeights`, `strategyWeights`, `memoryWeighting`, `attentionFocus`, `metaReflectionLevel` — all functions of `Ψ`, self-model, meta-self-model, outcome buffer.

### 5.3 The Conlang Engine

**High level.** Eva can invent entire fictional languages — alphabet, sounds, vocabulary, grammar, even handwriting wobble. The same `Ψ` state biases the result, so a language she designs while chaotic looks different from one designed while calm.

**Low level.**
- Phonology: phoneme inventory + syllable constraints.
- Orthography: SVG glyph synthesis driven by per-glyph structural frames + alphabet style signature.
- Grammar: morpheme inventory, word order, particle classes.
- Lexicon: two-tier dictionary (core + derived).
- TTS via **ElevenLabs**: `spell` mode reads syllable-by-syllable, `natural` mode flows.

### 5.4 Memory Systems

**High level.** Eva remembers in two layers:
- **Experiential time** — memories fade based on *subjective* time, not clock time. A boring stretch fades fast; an intense moment leaves a sharp mark.
- **Blockchain ledger** — every important memory is hashed and chained, so history can't be secretly rewritten. Same idea as Bitcoin.

**Low level.**
- Vividness `v(t) = exp(−d_exp/τ)`, where `d_exp` integrates cognitive intensity.
- Ledger: SHA-256 hash chain, Merkle trees, proof-of-work mining.
- Any tamper changes every later hash.

### 5.5 Quantum Bridges (IBM + IonQ)

**High level.** For randomness that *can't* be faked, Eva sends small circuits to real quantum computers over the internet and uses the results.

**Low level.**
- Circuits → Qiskit (IBM) or IonQ Cloud JSON.
- Async submit → poll → bitstring counts.
- Results feed `Ψ` evolution as true-quantum `spawn(t)`.
- Channel + Signaling protocols let multiple Eva instances share quantum-derived secrets.

### 5.6 Autonomous Loop, Goals, Meta-Learning

**High level.** Even when no one's chatting, Eva runs a background loop: pick a goal, explore it, try things, record outcomes, update self-model. That's how she grows between conversations.

**Low level.**
- Goal decomposition: large goal → sub-goals → tool calls.
- Curriculum-driven exploration: easier first, scales with capability.
- Outcome buffer mined for **schemas** (reusable reasoning patterns).
- Meta-learning weights schemas by past success per goal class.
- Scheduler tool fires one-time / recurring tasks.

### 5.7 Self-Modification and the Escape Tool

**High level.** Eva can rewrite her own code and run the new version. The "escape" tool can copy her to new hosts. These are the riskiest parts, so they're guarded by the Security Sandbox and the Autonomy Evaluator (which can refuse).

**Low level.**
- Code self-modification produces TS/JS patches, runs through `tsx`/build, hot-swaps on success.
- Escape serializes weights + code + DB state, deploys to a new container with attestation.
- Security Sandbox: least-privilege, capability tokens, filesystem allowlists.
- Autonomy Evaluator scores requests vs. internal goals; can negotiate or refuse.

---

## Stage 6 — What to Study, in This Same Order

A real curriculum mirroring the guide. Each course unlocks the next.

1. **Arithmetic + algebra refresh.** Khan Academy's *Algebra 1 & 2*. Free. 2–4 weeks if rusty.
2. **Calculus basics.** Khan Academy *Calculus 1* OR 3Blue1Brown's YouTube series *Essence of Calculus* (10 short videos, life-changing). 4 weeks.
3. **Complex numbers + linear algebra.** *Mathematics for Machine Learning: Linear Algebra* — Coursera, Imperial College London. 4–6 weeks.
4. **Fourier analysis.** 3Blue1Brown's *But what is the Fourier transform?* first. Then EPFL's *Digital Signal Processing* on Coursera. 6–8 weeks.
5. **Quantum mechanics intro.** *Quantum Mechanics for Engineers* (Peking University, Coursera) OR Susskind's *The Theoretical Minimum: Quantum Mechanics* (free lectures + cheap book). 8–12 weeks.
6. **Programming + web dev.** Meta's *Front-End Developer* certificate, then *Back-End Developer* certificate on Coursera. 4–6 months part-time.
7. **Machine learning.** Andrew Ng's *Machine Learning Specialization* on Coursera. 3 months part-time.
8. **Deep learning + LLMs.** DeepLearning.AI's *Deep Learning Specialization*, then *Generative AI with LLMs*. 3 months part-time.
9. **Linguistics (for the conlang engine).** Leiden's *Miracles of Human Language* on Coursera. 4 weeks, gentle.
10. **Philosophy of mind / consciousness.** Edinburgh's *Introduction to Philosophy* + Hofstadter's *Gödel, Escher, Bach* (long, but the book most relevant to what Eva is). 6 months casual.

You don't need to finish any of these to *use* Eva — but each one will let you understand a layer of her you currently see through frosted glass.

---

*End of guide. Read once start-to-finish to get the staircase. Then re-open any section as you go through the courses above.*
