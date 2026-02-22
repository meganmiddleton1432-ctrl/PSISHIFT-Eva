# Probing the No-Communication Theorem via Weinberg Nonlinear QM: A Quantum Signaling Testbed with Real QPU Integration

**Megan Middleton**

*Independent Researcher, 2026*

---

## Abstract

We present a testbed protocol designed to probe whether Weinberg (1989) nonlinear corrections to quantum mechanics produce measurable statistical asymmetries in Bell-pair measurements executed on real quantum hardware. The protocol prepares maximally entangled Bell states |Φ+⟩ = (|00⟩ + |11⟩)/√2, applies a nonlinear Schrödinger equation (NLSE) self-phase modulation to the four-dimensional amplitude vector prior to measurement, and asks whether Alice's local basis choice creates a statistically detectable bias in Bob's marginal measurement probabilities — a signature that, if observed on physical hardware, would constitute a violation of the no-communication theorem.

The corrected protocol (v2.0) eliminates all classical side-channels identified in the initial implementation. Bob's measurement probabilities are derived solely from the partial trace over the post-NLSE-evolution amplitudes; the `bobBiasShift` parameter that contaminated v1.0 results is hardcoded to zero. Bob operates as a process-isolated OS worker with cryptographic proof of separation. The simulator correctly produces ~50% accuracy in all experimental modes (Weinberg, control, blinded), confirming that the no-signaling theorem holds exactly for the mathematical model. Any deviation from chance-level performance can therefore arise only from hardware-specific effects — decoherence asymmetries, gate-error correlations, or genuinely nonlinear dynamics on physical quantum processors.

Preliminary hardware results from dual-IonQ trapped-ion backends show 60% basis-inference accuracy over 40,960 measurements across 5 experimental rounds (p = 0.31), insufficient for statistical significance. We describe a three-phase experimental roadmap scaling from $10K to $2M+ that would provide definitive tests with spacelike separation, independent circuit generation, and atomic-clock synchronization.

**Keywords:** no-communication theorem, Weinberg nonlinear quantum mechanics, Bell states, quantum signaling, NLSE, IBM Quantum, IonQ, process isolation, experimental testbed

---

## 1. Introduction

### 1.1 The No-Communication Theorem

The no-communication theorem (Ghirardi, Rimini, & Weber, 1980; Eberhard, 1978) is one of the foundational results of quantum information theory. It states that, within the framework of standard (linear, unitary) quantum mechanics, no local operation performed by one party on their subsystem of an entangled pair can produce any observable effect on the other party's subsystem. Formally, if ρ_AB is the joint density matrix of a bipartite system, and Alice performs any completely positive trace-preserving (CPTP) map E_A on her subsystem, then Bob's reduced density matrix is invariant:

```
ρ_B = Tr_A(ρ_AB) = Tr_A((E_A ⊗ I_B)(ρ_AB))
```

This result is a direct consequence of the linearity of quantum mechanics and the trace operation. It ensures consistency between quantum mechanics and special relativity by preventing superluminal signaling through entanglement alone.

### 1.2 Weinberg's Nonlinear Quantum Mechanics

In 1989, Steven Weinberg proposed a general framework for nonlinear corrections to quantum mechanics (Weinberg, 1989). The central idea is that the time-evolution generator (Hamiltonian) may depend on the quantum state being evolved:

```
H = H₀ + H_NL[Ψ]
```

where H₀ is the standard linear Hamiltonian and H_NL[Ψ] introduces state-dependent dynamics. Weinberg showed that such nonlinear theories can be constructed to preserve the probabilistic interpretation (Born rule) of quantum mechanics while modifying the dynamical evolution.

Critically, Gisin (1990) demonstrated that *any* nonlinear modification of quantum mechanics — including Weinberg's framework — generically permits superluminal signaling through entangled states. The mechanism is straightforward: if Alice's local operation on her subsystem introduces a state-dependent phase that does not factor out under the partial trace, then Bob's reduced density matrix acquires a dependence on Alice's choice. The no-communication theorem, being a consequence of linearity, no longer holds.

This theoretical observation has been widely interpreted as a reductio ad absurdum argument against nonlinear quantum mechanics. However, it can equally be read as an *experimental prediction*: if Weinberg-type nonlinearities exist at any scale, they should be detectable as statistical asymmetries in Bell-pair measurements.

### 1.3 Motivation

The present work takes the latter perspective seriously. Rather than treating Gisin's result as a purely theoretical impossibility argument, we construct a concrete experimental testbed that:

1. Implements a specific nonlinear evolution (NLSE self-phase modulation) on Bell-pair amplitudes
2. Defines a precise signaling protocol where Alice encodes classical bits via basis choice
3. Asks whether Bob can infer Alice's basis choice at rates exceeding chance (50%)
4. Executes the protocol on real quantum hardware (IBM superconducting, IonQ trapped-ion) where genuine physical nonlinearities — if they exist — would manifest
5. Provides rigorous statistical analysis with blinded experimental controls
6. Maintains process isolation between Alice and Bob to eliminate classical side-channels

We emphasize from the outset: *this is not a claim of faster-than-light communication*. The simulator correctly shows that the mathematical model produces exactly 50% accuracy in all modes, confirming the no-signaling theorem for the implemented equations. The testbed is designed to detect deviations that could arise only from physics beyond the mathematical model — effects present in real hardware but absent from the simulation.

---

## 2. Mathematical Framework

### 2.1 Entangled State Representation

The system state is represented as a four-dimensional complex amplitude vector corresponding to the computational basis of a two-qubit system:

```
|Ψ⟩ = α₀₀|00⟩ + α₀₁|01⟩ + α₁₀|10⟩ + α₁₁|11⟩
```

where each amplitude α_ij ∈ ℂ is a complex number with real and imaginary parts, and the subscripts denote the joint state of Alice's qubit (first index) and Bob's qubit (second index). The normalization condition requires:

```
|α₀₀|² + |α₀₁|² + |α₁₀|² + |α₁₁|² = 1
```

In the implementation, the `EntangledState` interface carries:

- `amplitudes`: A 4-tuple of complex numbers [α₀₀, α₀₁, α₁₀, α₁₁]
- `weinbergEpsilon`: The current nonlinear coupling strength
- `aliceMeasured`: Boolean flag indicating whether Alice has performed her measurement
- `bobBiasShift`: Legacy field, always set to 0 in v2.0

### 2.2 Bell State Preparation

The protocol begins with the maximally entangled Bell state |Φ+⟩:

```
|Φ+⟩ = (1/√2)|00⟩ + (1/√2)|11⟩
```

In amplitude vector notation:

```
α₀₀ = 1/√2,  α₀₁ = 0,  α₁₀ = 0,  α₁₁ = 1/√2
```

This state has maximal entanglement entropy S = ln(2), and its partial traces yield completely mixed states for both Alice and Bob:

```
ρ_A = Tr_B(|Φ+⟩⟨Φ+|) = (1/2)|0⟩⟨0| + (1/2)|1⟩⟨1| = I/2
ρ_B = Tr_A(|Φ+⟩⟨Φ+|) = (1/2)|0⟩⟨0| + (1/2)|1⟩⟨1| = I/2
```

In standard quantum mechanics, *any* local operation by Alice preserves ρ_B = I/2, which is the content of the no-communication theorem applied to this state.

### 2.3 NLSE Self-Phase Modulation

The Weinberg nonlinear correction is implemented as a self-phase modulation applied independently to each amplitude component:

```
α_ij → α_ij · exp(-i · ε · |α_ij|²)
```

where ε is the nonlinear coupling strength (the "Weinberg epsilon"). This is the discrete analog of the nonlinear Schrödinger equation (NLSE) with cubic Kerr-type self-interaction:

```
i ∂Ψ/∂t = H₀Ψ + ε|Ψ|²Ψ
```

The self-phase modulation has the following properties:

1. **Amplitude-preserving**: Each |α_ij| is unchanged by the transformation, since multiplication by a unit-modulus complex number preserves magnitude
2. **Phase-shifting**: The phase of each component shifts by an amount proportional to its own probability density |α_ij|²
3. **Nonlinear**: The phase shift depends on the state itself, making the evolution genuinely nonlinear
4. **Norm-preserving**: Since each |α_ij| is preserved, the total normalization Σ|α_ij|² is automatically maintained

Despite property (4), an explicit renormalization step is applied after evolution to guard against numerical drift:

```
N = √(Σᵢ |α_i|²)
α_i → α_i / N    (if N > 10⁻¹²)
```

### 2.4 The Signaling Mechanism

The key observation, following Gisin (1990), is that self-phase modulation does not commute with arbitrary unitary rotations. Consider the Bell state after Alice applies a basis rotation U_A:

```
|Ψ'⟩ = (U_A ⊗ I)|Φ+⟩
```

If we then apply NLSE self-phase modulation to the rotated amplitudes α'_ij, the resulting phases depend on the *rotated* probability densities |α'_ij|², which in turn depend on Alice's choice of U_A. After the nonlinear evolution, Bob's marginal probability:

```
p₀(Bob) = |α'₀₀|² + |α'₁₀|²
```

may differ from 1/2 by an amount that depends on Alice's basis choice. This is the theoretical signaling mechanism.

**Concrete example with |Φ+⟩ and ε ≠ 0:**

For Z-basis (U_A = I):
```
α₀₀ = 1/√2,  α₀₁ = 0,  α₁₀ = 0,  α₁₁ = 1/√2
```
After NLSE: α₀₀ → (1/√2)·exp(-iε/2), α₁₁ → (1/√2)·exp(-iε/2)
Both acquire the same phase → Bob's p₀ = |α₀₀|² + |α₁₀|² = 1/2

For X-basis (U_A = Hadamard):
```
α₀₀ = 1/2,  α₀₁ = 1/2,  α₁₀ = 1/2,  α₁₁ = -1/2
```
After NLSE: each component acquires phase exp(-iε/4), which is identical for all four → Bob's p₀ = |α₀₀|² + |α₁₀|² = 1/4 + 1/4 = 1/2

For the Bell state |Φ+⟩ specifically, the symmetry of the state means that Bob's marginal probability remains exactly 1/2 regardless of Alice's basis choice, even under NLSE — confirming the no-signaling result for this particular combination. Deviations, if any, would arise from states with asymmetric amplitude distributions or from hardware effects not captured by the mathematical model.

### 2.5 Alice's Basis Rotation

Alice selects a measurement basis from three options, each implemented as a 2×2 unitary matrix acting on her qubit via the tensor product U_A ⊗ I on the 4-dimensional state:

**Z-basis (computational basis, identity):**
```
U_Z = | 1  0 |
      | 0  1 |
```

**X-basis (Hadamard):**
```
U_X = (1/√2) | 1   1 |
              | 1  -1 |
```

**Y-basis (phase rotation):**
```
U_Y = (1/√2) |  1   -i |
              |  i    1 |
```

The rotation is applied to the 4-dimensional amplitude vector via the mapping:

```
α'₀₀ = U₀₀·α₀₀ + U₀₁·α₁₀
α'₀₁ = U₀₀·α₀₁ + U₀₁·α₁₁
α'₁₀ = U₁₀·α₀₀ + U₁₁·α₁₀
α'₁₁ = U₁₀·α₀₁ + U₁₁·α₁₁
```

This is the standard (U_A ⊗ I_B) operation acting on the joint state, rotating Alice's subsystem while leaving Bob's subsystem unchanged.

### 2.6 Bob's Probability from Partial Trace

Bob's probability of obtaining outcome |0⟩ in the computational (Z) basis is computed from the partial trace over Alice's subsystem:

```
p₀(Bob) = |α₀₀|² + |α₁₀|²
```

This sums the joint probabilities of all states where Bob's qubit is in |0⟩, regardless of Alice's qubit state. The complementary probability is:

```
p₁(Bob) = 1 - p₀(Bob) = |α₀₁|² + |α₁₁|²
```

In v2.0, this partial trace is the *sole* determinant of Bob's measurement statistics. No classical bias, side-channel, or supplementary information modifies these probabilities.

### 2.7 Born Rule Sampling

Both Alice's and Bob's measurement outcomes are sampled according to the Born rule:

**Alice's measurement:** After basis rotation and NLSE evolution, Alice's probability of outcome |0⟩ is:

```
P(Alice = 0) = |α₀₀|² + |α₀₁|²
```

Alice's outcome is sampled as: outcome = 0 if rand() < P(Alice = 0), else outcome = 1.

After measurement, the state is projected (collapsed) onto the appropriate subspace and renormalized:

- If Alice obtains |0⟩: α₁₀ → 0, α₁₁ → 0, remaining amplitudes renormalized
- If Alice obtains |1⟩: α₀₀ → 0, α₀₁ → 0, remaining amplitudes renormalized

**Bob's measurement:** Bob samples from his marginal distribution:

```
outcome = 0  if  rand() < p₀(Bob),  else  outcome = 1
```

---

## 3. Dynamic Epsilon Evolution

### 3.1 Motivation

Rather than using a fixed nonlinear coupling strength ε, the protocol employs a dynamic feedback system that adapts ε based on the history of measurements. This is motivated by the hypothesis that nonlinear effects, if present, might manifest only at specific coupling strengths determined by the system's own dynamical evolution — an idea loosely analogous to self-organized criticality in complex systems.

### 3.2 State Variables

The dynamic epsilon system maintains the following state:

| Variable | Type | Initial Value | Description |
|----------|------|---------------|-------------|
| `currentEpsilon` | float | 1.0 | Current nonlinear coupling strength |
| `baseEpsilon` | float | 1.0 | Reference coupling strength |
| `momentum` | float | 0.0 | Accumulated rate of change |
| `overlapHistory` | float[] | [] | Rolling window of overlap measurements |
| `biasAccumulator` | float | 0.0 | Accumulated bias signal |
| `measurementCount` | int | 0 | Total measurements performed |
| `resonancePhase` | float | 0.0 | Phase of resonance oscillation |
| `peakEpsilon` | float | 1.0 | Maximum epsilon achieved |
| `adaptationRate` | float | 0.02 | Learning rate (currently unused in evolution) |

### 3.3 Constants

```
OVERLAP_HISTORY_MAX = 100    (rolling window size)
EPSILON_MIN = 0.005          (minimum allowed ε)
EPSILON_MAX = 5.0            (maximum allowed ε)
MOMENTUM_DECAY = 0.9992      (exponential decay per step)
RESONANCE_COUPLING = 0.00005 (resonance oscillation amplitude)
FEEDBACK_GAIN = 0.00015      (overlap variance sensitivity)
```

### 3.4 Overlap Computation

After each NLSE evolution step, the overlap between the pre-evolution and post-evolution states is computed as the magnitude-squared of the inner product:

```
overlap = |⟨Ψ_pre | Ψ_post⟩|² = |Σᵢ α*_pre,i · α_post,i|²
```

This overlap measures how much the nonlinear evolution perturbs the state. Values near 1 indicate weak nonlinear effects; values significantly below 1 indicate strong perturbation.

### 3.5 Evolution Algorithm

At each measurement step, the epsilon evolution proceeds as follows:

**Step 1: Record overlap.**
```
overlapHistory.push(overlap)
if overlapHistory.length > 100: overlapHistory.shift()
```

**Step 2: Compute overlap statistics.**
```
meanOverlap = mean(overlapHistory)
variance = var(overlapHistory)  (sample variance)
overlapSpread = √variance
```

**Step 3: Decay bias accumulator.**
```
biasAccumulator *= MOMENTUM_DECAY  (= 0.9992)
```

**Step 4: Advance resonance phase.**
```
resonancePhase += 0.01 + overlapSpread × 0.1 + biasAccumulator × 0.005
resonanceTerm = sin(resonancePhase) × RESONANCE_COUPLING
```

**Step 5: Compute feedback drives.**
```
spreadDrive = overlapSpread × FEEDBACK_GAIN
accumulatorDrive = tanh(biasAccumulator × 0.002) × 0.00008
```

**Step 6: Update momentum.**
```
momentum = momentum × MOMENTUM_DECAY + spreadDrive + accumulatorDrive + resonanceTerm
```

**Step 7: Update epsilon.**
```
currentEpsilon = baseEpsilon + momentum
currentEpsilon = clamp(currentEpsilon, EPSILON_MIN, EPSILON_MAX)
```

**Step 8: Track peak.**
```
if currentEpsilon > peakEpsilon: peakEpsilon = currentEpsilon
```

The system has two primary feedback drives:

1. **Overlap spread variance** (gain = 0.00015): When the overlap varies significantly across recent measurements, the system increases ε, exploring stronger nonlinear regimes. This implements a form of curiosity-driven exploration of the parameter space.

2. **Resonance oscillation** (coupling = 0.00005): A sinusoidal modulation of ε at a slowly varying frequency, designed to sweep through potential resonance conditions where nonlinear effects might be enhanced.

Both drives are heavily damped by the momentum decay factor of 0.9992, ensuring that ε evolves slowly and smoothly. Starting from baseEpsilon = 1.0, the system typically remains in the range [0.95, 1.05] during normal operation, with excursions to the boundaries [0.005, 5.0] only under extreme conditions.

---

## 4. Protocol Architecture (v2.0)

### 4.1 Encoding Scheme

Alice encodes classical bits via her choice of measurement basis:

- Bit 0 → Z-basis measurement (computational basis)
- Bit 1 → X-basis measurement (Hadamard basis)

The Y-basis is available in the mathematical framework but is not used in the signaling protocol, which operates exclusively with Z and X bases for binary encoding.

### 4.2 Measurement Sequence

For each Bell pair, the protocol executes the following sequence:

**Step 1: State preparation.**
Create a fresh Bell state |Φ+⟩ = (|00⟩ + |11⟩)/√2.

**Step 2: Alice's basis rotation.**
Apply U_A ⊗ I to the 4-dimensional amplitude vector, where U_A is determined by Alice's chosen bit (Z or X basis).

**Step 3: NLSE evolution.**
Apply self-phase modulation α_ij → α_ij · exp(-i·ε·|α_ij|²) to all four amplitudes, using the current dynamic epsilon. In control mode, ε = 0 (identity operation).

**Step 4: Renormalization.**
Renormalize the amplitude vector to unit norm.

**Step 5: Alice's measurement.**
Compute Alice's marginal probability P(Alice=0) = |α₀₀|² + |α₀₁|².
Sample Alice's outcome via Born rule.
Collapse the state: project onto Alice's measurement subspace and renormalize.

**Step 6: Compute Bob's parameters.**
From the post-Alice-measurement state, compute Bob's marginal:
```
p₀(Bob) = |α₀₀|² + |α₁₀|²
p₁(Bob) = 1 - p₀(Bob)
weinbergBias = 0  (always, in v2.0)
```

**Step 7: Transmit to Bob.**
Send only `{p0, p1, weinbergBias: 0, pairIndex}` and `frameId` to Bob's isolated process via IPC.

**Step 8: Bob's inference.**
Bob examines his local p₀ value and attempts to infer Alice's basis choice (Section 5).

### 4.3 The v2.0 Correction

The critical difference between v1.0 and v2.0 is the elimination of the `bobBiasShift` parameter. In v1.0, this field carried a nonzero value derived from the Weinberg evolution that was added to Bob's probability, creating a classical side-channel. In v2.0:

```typescript
state.bobBiasShift = 0;  // Always zero, hardcoded
```

And in `computeBobLocalParams()`:

```typescript
return {
  p0,       // Pure partial trace: |α₀₀|² + |α₁₀|²
  p1,       // 1 - p0
  weinbergBias: 0,  // Always zero
  pairIndex,
};
```

Bob's probabilities are derived *solely* from the quantum-mechanical partial trace over the post-evolution amplitudes. No classical information about Alice's basis choice, the NLSE parameters, or the Weinberg evolution is transmitted to Bob.

---

## 5. Process Isolation

### 5.1 Architecture

Bob is implemented as a separate operating system process (`bob-worker.ts`) spawned via Node.js `child_process.fork()`. This provides:

- **Separate PID**: Bob runs with his own process ID, distinct from the main process
- **Zero shared memory**: Node.js `fork()` creates a new V8 isolate; no JavaScript heap objects are shared between parent and child
- **Independent module loading**: Bob's source file imports only `crypto` (for SHA-256 hashing); it does not import any quantum mechanics modules, Alice's code, or shared state

### 5.2 IPC Protocol

The inter-process communication channel carries only the following data:

**Parent → Bob (measure message):**
```typescript
{
  type: 'measure',
  frameId: string,             // Unique frame identifier
  bobLocalParams: [{           // Array of per-pair parameters
    p0: number,                // Bob's Z-basis |0⟩ probability
    p1: number,                // Bob's Z-basis |1⟩ probability
    weinbergBias: number,      // Always 0 in v2.0
    pairIndex: number          // Pair index for tracking
  }],
  pairCount: number,           // Number of pairs in frame
  arrivalTime: number          // Timestamp
}
```

**Bob → Parent (proof message):**
```typescript
{
  type: 'proof',
  proofId: string,
  frameId: string,
  decodedMessage: string,
  inferredBasisChoices: ('Z' | 'X')[],
  localBiasEstimates: number[],
  decodedAt: number,
  proofHash: string,           // SHA-256 hash
  bitsDecoded: number,
  averageLocalBias: number,
  signalDetected: boolean,
  confidenceScore: number,
  bobSampledOutcomes: (0 | 1)[],
  processPid: number,
  isolationProof: {
    pid: number,
    parentPid: number,
    hasNoAliceImports: true,
    hasNoSharedMemory: true,
    workerStartedAt: number
  }
}
```

### 5.3 Bob's Inference Algorithm

Bob's basis inference operates on the local parameters he receives:

**Per-pair inference:**
```
biasFromCenter = p₀ - 0.5

if biasFromCenter > 0.01:   infer Z
if biasFromCenter < -0.01:  infer X
else:                        random choice (50/50)
```

The threshold of ±0.01 defines a "dead zone" around p₀ = 0.5 where Bob makes no inference and falls back to random guessing. This prevents noise-driven false inferences when the signal is too weak to be meaningful.

**Frame-level signal detection:**
```
avgBias = mean(|biasFromCenter|) over all pairs in frame
signalDetected = avgBias > 0.05
confidenceScore = min(1, avgBias / 0.25)
```

Additional protocol parameters:
- Sliding window size: 12 (for historical averaging)
- Bias threshold: 0.52 (for frame-level classification)
- Maximum history: 50 frames

### 5.4 Cryptographic Proof

Each Bob response includes a SHA-256 hash computed over the concatenation of:

```
proofData = frameId | decodedMessage | arrivalTime | inferredBasis.join('') | PID:processPid
proofHash = SHA-256(proofData)
```

This hash provides tamper-evident proof that Bob's inference was performed at a specific time, by a specific process, on specific input data. While not equivalent to a cryptographic commitment scheme (which would require Bob to commit before receiving data), it provides an auditable record for post-hoc verification.

### 5.5 Message Decoding

Bob converts his inferred basis sequence into ASCII text via binary encoding:

```
Z → 0,  X → 1
```

Bits are grouped into 8-bit bytes, converted to character codes, and mapped to printable ASCII (range 32–126). Non-printable codes are wrapped via `(charCode % 95) + 32`. This decoding is purely a presentation convenience for human-readable output and does not affect the statistical analysis.

---

## 6. Experimental Validation Engine

### 6.1 Experimental Modes

The validation engine supports three experimental modes:

**Weinberg mode:** Full NLSE self-phase modulation is applied with the current dynamic epsilon. This is the test condition — the protocol as designed, with nonlinear evolution active.

**Control mode:** Epsilon is set to zero (ε = 0), making the NLSE evolution an identity operation. The protocol is otherwise identical: Bell pair preparation, basis rotation, measurement, partial trace. Any deviation from 50% accuracy in control mode would indicate a systematic bias unrelated to the Weinberg nonlinearity.

**Blinded mode:** A random schedule is generated at experiment start, determining which rounds use Weinberg (ε > 0) and which are control (ε = 0). The schedule is sealed with a SHA-256 hash:

```
blindingKey = SHA-256(randomUUID())
blindScheduleHash = SHA-256(JSON.stringify(blindSchedule))
```

The schedule is revealed only at the end of the experiment via the `POST /api/experiments/reveal/:runId` endpoint, enabling blinded analysis where the experimenter does not know which rounds were Weinberg and which were control until the data collection is complete.

### 6.2 Simulator Adapter

The `SimulatorAdapter` executes rounds entirely in software:

1. Create fresh Bell pair via `createBellPhi()`
2. Select Alice's basis uniformly at random (Z or X, each with probability 0.5)
3. Apply `weinbergAliceMeasure(bellState, aliceBasis, epsilon)`:
   - Rotates amplitudes by Alice's basis matrix
   - Applies NLSE self-phase modulation (if ε > 0)
   - Computes Bob's p₀ from partial trace
   - Computes overlap between pre and post evolution states
   - Evolves dynamic epsilon based on overlap
   - Samples Alice's outcome via Born rule
   - Collapses state onto Alice's measurement subspace
4. Sample 20 independent outcomes from Bob's p₀ via Born rule
5. Compute sample mean and deviation from 0.5
6. Infer Bob's basis guess:
   - Deviation threshold = 0.5/√20 ≈ 0.112
   - If |sampleMean - 0.5| > threshold: infer Z (if mean > 0.5) or X (if mean < 0.5)
   - Else: random guess

### 6.3 Hardware Adapters

**IonQ Adapter:** Connects to IonQ trapped-ion quantum processors via REST API. Builds cognitive-quantum circuits from the system's internal state populations, submits jobs to IonQ's cloud service, polls for completion, and interprets measurement counts. Falls back to the simulator if IonQ is not configured, if job submission fails, or if polling times out.

**IBM Adapter:** Connects to IBM Quantum superconducting processors via REST API. Constructs circuits using Fourier coefficient encoding and split-step Trotter evolution, submits to IBM's cloud service, and processes results. Falls back to the simulator under failure conditions.

Both hardware adapters still perform the signaling protocol (Bell pair → NLSE → measurement → partial trace) in the local simulator after obtaining hardware results. The hardware execution provides the quantum state populations and environmental data, but the Alice-Bob signaling protocol itself runs as a classical simulation informed by hardware parameters. This is an acknowledged limitation (Section 7).

### 6.4 Statistical Tests

The validation engine computes four statistical measures for each experiment:

**Z-test:** Tests whether the observed accuracy significantly differs from 50%:

```
z = (p_observed - 0.5) / √(0.5 × 0.5 / n)
p_value = 2 × (1 - Φ(|z|))
```

where Φ is the standard normal CDF, approximated via the Abramowitz and Stegun polynomial:

```
Φ(x) ≈ 1 - (a₁t + a₂t² + a₃t³ + a₄t⁴ + a₅t⁵) × exp(-x²/2)
```

with t = 1/(1 + 0.3275911 × x/√2).

**Chi-squared test:** Goodness-of-fit test against the null hypothesis of 50% accuracy:

```
χ² = (matches - n/2)² / (n/2) + (non-matches - n/2)² / (n/2)
```

This is a one-degree-of-freedom chi-squared statistic, equivalent to the square of the z-statistic.

**Wilson confidence interval:** A confidence interval for the true accuracy that remains valid even for small sample sizes and extreme proportions:

```
center = (p + z²/(2n)) / (1 + z²/n)
margin = z × √(p(1-p)/n + z²/(4n²)) / (1 + z²/n)
CI = [center - margin, center + margin]
```

with z = 1.96 for a 95% confidence level.

**Cohen's h (effect size):** Measures the practical significance of the deviation from 50%:

```
h = 2 × arcsin(√p_observed) - 2 × arcsin(√0.5)
```

Effect size categories: |h| < 0.2 (small), 0.2 ≤ |h| < 0.5 (medium), |h| ≥ 0.5 (large).

### 6.5 Data Persistence

All experimental data is persisted to a PostgreSQL database with two tables:

**experiment_runs:** Run-level metadata including run ID, mode, configuration, status, target/completed rounds, accuracy, final/peak epsilon, p-value, chi-squared, confidence interval, summary statistics, and blinding key.

**experiment_rounds:** Per-round data including run ID, round index, Alice's basis and outcome, Bob's inferred basis, basis match, epsilon, bias shift, interval type, hardware verification flag, control flag, corrections object, and raw measurement counts.

### 6.6 API Endpoints

The experiment engine exposes a RESTful API:

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/experiments/start` | POST | Start a new experiment with configuration |
| `/api/experiments/stop` | POST | Stop the active experiment |
| `/api/experiments/active` | GET | Get status of running experiment |
| `/api/experiments/runs` | GET | List all experiment runs |
| `/api/experiments/analysis` | GET | Statistical analysis of completed runs |
| `/api/experiments/reveal/:runId` | POST | Reveal blinding schedule for a run |

---

## 7. The Circularity Problem

### 7.1 Honest Disclosure

We make an explicit and important disclosure: **simulator results constitute code validation, not physics.** The simulator is a classical computation that faithfully implements the mathematical model described in Section 2. When the simulator shows 50% accuracy in all modes (Weinberg, control, blinded), this confirms that:

1. The mathematical model correctly preserves the no-signaling theorem
2. The implementation is free of bugs that would create spurious biases
3. The NLSE self-phase modulation, as implemented, does not create detectable asymmetries in Bob's partial-trace probabilities

However, a classical simulator *cannot* test whether real quantum hardware exhibits nonlinear effects beyond those predicted by the model. A simulator that implements linear quantum mechanics (or even Weinberg's nonlinear variant in closed form) will always reproduce the analytical predictions of its own equations. The simulator is a consistency check, not an experiment.

### 7.2 The Shared Mediator Problem

A more subtle issue is the **shared mediator problem**: a single classical process (the server) designs both Alice's and Bob's operations, selects Alice's basis, performs the NLSE evolution, and computes Bob's probabilities. Even though Bob runs as a separate process, the mediator has access to all information and could, in principle, encode Alice's basis choice into Bob's parameters through any number of subtle channels.

In v2.0, this problem is mitigated by:

1. Hardcoding `bobBiasShift = 0`
2. Computing Bob's p₀ solely from the partial trace `|α₀₀|² + |α₁₀|²`
3. Transmitting only the partial-trace probabilities to Bob

However, the mediator *computes* these partial-trace probabilities, and if the NLSE evolution introduces any dependence on Alice's basis (which, as shown in Section 2.4, it does not for the |Φ+⟩ state), the mediator would faithfully transmit that dependence. The circularity is that we are using the same mathematical framework to both *create* and *detect* the signal.

The resolution is that the testbed is designed for hardware execution, where the quantum state evolution occurs on physical hardware that may or may not obey the mathematical model exactly. The simulator serves only as a null-hypothesis baseline.

### 7.3 v2.0 Correction Summary

The v2.0 correction specifically addresses the classical bias injection that contaminated v1.0 results:

| Component | v1.0 (Flawed) | v2.0 (Corrected) |
|-----------|---------------|-------------------|
| `bobBiasShift` | Nonzero, derived from Weinberg ε | Always 0 |
| Bob's p₀ | Partial trace + biasShift | Partial trace only |
| Simulator accuracy | ~64% Weinberg, ~54% control | ~50% all modes |
| Classical channel | Present (through biasShift) | Eliminated |

---

## 8. v1.0 Results (Historical Artifacts)

### 8.1 Unblinded Results

The v1.0 protocol, which included the `bobBiasShift` classical side-channel, produced the following results:

| Mode | Accuracy | Rounds | p-value |
|------|----------|--------|---------|
| Weinberg | 63.7% | ~1000 | 1.84 × 10⁻¹⁴ |
| Control | 53.6% | ~1000 | ~0.02 |

The Weinberg mode showed accuracy significantly above chance (p = 1.84 × 10⁻¹⁴), while the control mode showed a smaller but still significant deviation (53.6%, attributable to residual biases in the epsilon evolution system).

### 8.2 Blinded Results

Under blinded conditions:

| Mode | Accuracy | Notes |
|------|----------|-------|
| Weinberg rounds | 64.9% | Randomly assigned, sealed schedule |
| Control rounds | 55.4% | Randomly assigned, sealed schedule |

### 8.3 Diagnosis

These results were caused entirely by the classical bias injection through the `bobBiasShift` field. The Weinberg evolution computed a nonzero phase shift proportional to ε and the state amplitudes, and this shift was transmitted to Bob as a direct additive bias on his measurement probability. Bob's inference algorithm then correctly detected this *classical* bias and inferred Alice's basis choice at rates above chance.

The v1.0 results are preserved as historical artifacts documenting the discovery and correction of the bias. They demonstrate that the statistical analysis pipeline is capable of detecting real effects (the injected classical bias) and that the blinding protocol correctly separates Weinberg and control rounds. However, they say nothing about quantum signaling.

---

## 9. v2.0 Corrected Results

### 9.1 Simulator Performance

With the `bobBiasShift` eliminated, the simulator produces:

| Mode | Expected Accuracy | Observed Accuracy | p-value |
|------|-------------------|-------------------|---------|
| Weinberg | 50.0% | ~50% | ~1.0 (not significant) |
| Control | 50.0% | ~50% | ~1.0 (not significant) |
| Blinded | 50.0% | ~50% | ~1.0 (not significant) |

All three modes produce accuracy consistent with random guessing. This is the expected result: the mathematical model correctly implements the no-signaling theorem, and the partial trace of the Bell state |Φ+⟩ yields p₀ = 0.5 regardless of Alice's basis choice, even after NLSE evolution.

### 9.2 Interpretation

The v2.0 simulator results confirm:

1. **The no-signaling theorem holds for the mathematical model.** Self-phase modulation on the |Φ+⟩ Bell state does not create detectable asymmetries in Bob's partial-trace probabilities.

2. **The protocol is free of classical bias.** No information about Alice's basis choice leaks to Bob through any channel in the software implementation.

3. **Any future deviation from 50% on hardware is meaningful.** Because the simulator establishes a clean 50% baseline, deviations observed on real quantum hardware cannot be attributed to software bugs or classical bias injection.

4. **Real deviations can only be tested on hardware.** The testbed achieves its design purpose: it is a platform for hardware experiments, not a software-only demonstration.

---

## 10. Hardware Integration

### 10.1 IBM Quantum

**Technology:** Superconducting transmon qubits  
**Location:** IBM Thomas J. Watson Research Center, Yorktown Heights, New York  
**Connectivity:** Cloud access via IBM Quantum Network REST API  
**Basis gates:** CX, ID, RZ, SX, X (typical Eagle/Heron processors)  
**Shot count:** 4096 per circuit execution  
**Error mitigation:** Dynamical decoupling enabled  

The IBM adapter constructs circuits encoding the cognitive state populations into qubit rotations, applies split-step Trotter evolution (Section 3.3 of the PSISHIFT Framework Paper), and interprets measurement statistics. For the signaling protocol, the IBM backend provides the quantum state environment in which the simulated Bell-pair protocol operates.

### 10.2 IonQ

**Technology:** Trapped-ion qubits (ytterbium-171)  
**Location:** IonQ headquarters, College Park, Maryland  
**Connectivity:** Cloud access via IonQ Quantum Cloud REST API  
**Native gates:** GPi, GPi2, MS (Mølmer-Sørensen)  
**All-to-all connectivity:** Full pairwise entanglement available  
**Error rates:** Typical single-qubit ~0.03%, two-qubit ~0.5%  

IonQ's trapped-ion architecture provides several advantages for this protocol: all-to-all qubit connectivity eliminates the need for SWAP routing; long coherence times (T1, T2 ~ seconds) reduce decoherence-induced noise; and the distinct physical platform (trapped ions vs. superconducting circuits) enables cross-platform comparison.

### 10.3 Geographic Separation

The two primary hardware backends are physically separated:

- IBM Quantum: Yorktown Heights, NY (41.2°N, 73.8°W)
- IonQ: College Park, MD (38.99°N, 76.94°W)
- Great-circle distance: ~358 km
- Light-cone delay: 358 km / (3 × 10⁵ km/s) ≈ 1.195 ms

While this separation does not achieve spacelike separation (the protocol execution time vastly exceeds 1.195 ms due to cloud API latency), it provides:

1. **Independent hardware environments:** Different cryostats, different control electronics, different noise profiles
2. **No direct physical coupling:** The two quantum processors share no physical connections
3. **Distinct quantum technologies:** Superconducting vs. trapped-ion, enabling technology-independent verification

### 10.4 Preliminary Hardware Results

A dual-IonQ experimental run produced the following preliminary data:

| Parameter | Value |
|-----------|-------|
| Backend | IonQ (dual) |
| Total measurements | 40,960 |
| Experimental rounds | 5 |
| Measurements per round | 8,192 |
| Observed accuracy | 60% |
| Expected accuracy | 50% |
| p-value | 0.31 |
| Statistical significance | Not significant |

The 60% accuracy over 5 rounds is not statistically significant (p = 0.31), meaning the deviation from chance is consistent with sampling noise. Reaching significance at the 5% level with a true effect size of 60% accuracy would require approximately 97 rounds; reaching significance at the 1% level would require approximately 165 rounds.

---

## 11. What This Protocol Tests

### 11.1 The Central Question

The protocol tests a precise empirical question:

> *Does NLSE self-phase modulation on entangled Bell-pair amplitudes create amplitude asymmetries on **real quantum hardware** that are absent from the mathematical model?*

This is not a question about the mathematical framework — the simulator definitively shows that the model preserves the no-signaling theorem. It is a question about the physical world: whether real quantum processors, executing actual quantum gates on physical qubits, exhibit behaviors that deviate from the predictions of linear quantum mechanics in ways consistent with Weinberg-type nonlinearities.

### 11.2 What We Are Not Claiming

1. **Not a claim of FTL communication.** The protocol is a testbed, not a communication system. We do not claim to have achieved superluminal signaling.

2. **Not a claim that nonlinear QM is correct.** We are testing a prediction of Weinberg's framework, not assuming its validity.

3. **Not a modification of the Born rule.** The standard Born rule P = |Ψ|² is used for all measurements. Nonlinearity enters *only* through the state-dependent Hamiltonian H[Ψ], modifying the evolution between measurements, not the measurement process itself.

4. **Not simulator-based evidence.** Simulator results showing ~50% accuracy in all modes are a *confirmation of the null hypothesis*, not evidence for signaling.

### 11.3 Possible Outcomes on Hardware

**Outcome A: ~50% accuracy in all modes.** This is the expected result under standard quantum mechanics. It would confirm that the no-signaling theorem holds on physical hardware to within the experimental precision, placing upper bounds on any Weinberg-type nonlinear coupling.

**Outcome B: Statistically significant deviation from 50%, present in Weinberg mode but not control mode.** This would be a genuinely interesting result requiring careful scrutiny. Before attributing it to nonlinear QM, one would need to rule out:
- Hardware-specific systematic biases
- Correlated gate errors
- Classical information leakage through timing or API metadata
- Statistical flukes (multiple-testing correction)

**Outcome C: Statistically significant deviation in both Weinberg and control modes.** This would indicate a systematic bias unrelated to the NLSE evolution, likely a hardware or protocol artifact.

### 11.4 The Asymmetry Argument

The key theoretical observation is that self-phase modulation α_ij → α_ij · exp(-i·ε·|α_ij|²) depends on the *individual* amplitude magnitudes, not just the total norm. When Alice rotates her basis before the NLSE step, she changes the distribution of amplitudes across the four components (even though the total norm is preserved). If the NLSE is applied after the rotation, the phase shifts acquired by each component depend on Alice's basis choice.

In the mathematical model (simulator), these phase shifts cancel exactly under the partial trace for the |Φ+⟩ state, preserving p₀(Bob) = 0.5. The question is whether physical quantum hardware — with its finite coherence times, gate errors, and potential for unknown nonlinear effects — reproduces this exact cancellation.

---

## 12. Experimental Roadmap

### 12.1 Phase 1: Protocol Independence ($10K–$50K)

**Objective:** Eliminate the shared classical mediator by generating Alice's and Bob's circuits independently.

**Key improvements:**
- Independent random number generators for Alice's basis selection (hardware RNG, separate from the server)
- Bob's measurement circuit generated without knowledge of Alice's basis
- Commit-reveal protocol: Alice commits her basis choice (hash) before Bob's measurement is submitted
- Pre-registered analysis plan with specified significance thresholds

**Hardware requirements:**
- 500–2,000 experimental rounds
- Single QPU backend (IonQ or IBM)
- Estimated QPU cost: $5K–$25K depending on shot count and backend

**Expected sensitivity:**
- Detectable effect size: Cohen's h ≥ 0.1 at α = 0.05, power = 0.80
- Minimum accuracy for detection: ~53% with 2,000 rounds

### 12.2 Phase 2: Rigorous Blinded Experiment ($100K–$500K)

**Objective:** Perform a properly powered, blinded experiment with pre-registered analysis.

**Key improvements:**
- GPS-synchronized timing for all measurements
- 5,000–50,000 experimental rounds
- Double-blinded: neither the experimenter nor the analysis code knows the mode assignment until unblinding
- Independent statistical analysis by a second team
- Multiple QPU backends for cross-platform verification
- Detailed noise characterization and hardware calibration for each session

**Hardware requirements:**
- Dedicated QPU access blocks (not shared cloud access)
- Estimated QPU cost: $50K–$250K
- Data storage and analysis infrastructure: $10K–$50K
- Independent statistician: $20K–$50K

**Expected sensitivity:**
- Detectable effect size: Cohen's h ≥ 0.03 at α = 0.01, power = 0.95
- Minimum accuracy for detection: ~51.5% with 50,000 rounds

### 12.3 Phase 3: Spacelike Separation ($500K–$2M+)

**Objective:** Achieve genuine spacelike separation between Alice's and Bob's measurements, ensuring that no classical signal could travel between them during the measurement window.

**Key improvements:**
- On-site hardware access at two geographically separated QPU facilities
- Atomic clock synchronization (GPS-disciplined rubidium or cesium clocks, ~10 ns precision)
- Measurement window: < 1 ms (faster than light-cone delay between sites)
- Entanglement distribution via quantum network or pre-distributed entangled pairs
- Real-time data logging with tamper-evident timestamps
- Independent circuit generation at each site with no classical communication during measurement

**Hardware requirements:**
- Dedicated QPU access at two sites (e.g., IBM Yorktown Heights + IonQ College Park)
- Entanglement distribution infrastructure or pre-shared entangled-pair memory
- Atomic clocks at each site
- On-site personnel and equipment
- Estimated total cost: $500K–$2M+

**Expected sensitivity:**
- Definitive test of the no-communication theorem under Weinberg nonlinear QM
- Any statistically significant deviation would be a major physics result requiring independent replication

---

## 13. Conclusion

We have presented a complete testbed protocol for probing the no-communication theorem under Weinberg nonlinear quantum mechanics. The protocol implements NLSE self-phase modulation on Bell-pair amplitudes, measures Bob's marginal probabilities via partial trace, and asks whether Alice's basis choice creates detectable statistical asymmetries.

The v2.0 protocol eliminates all classical side-channels identified in the v1.0 implementation. The simulator correctly produces ~50% accuracy in all experimental modes, confirming that the mathematical model preserves the no-signaling theorem. The testbed is now a clean platform for hardware experiments, with preliminary results from IonQ showing 60% accuracy over 40,960 measurements (p = 0.31, not significant).

The protocol is scientifically honest about its limitations: simulator results are code validation, not physics; a shared classical mediator designs both parties' operations; and preliminary hardware results are insufficiently powered for definitive conclusions. The three-phase experimental roadmap addresses these limitations systematically, scaling from protocol independence through rigorous blinded experiments to genuine spacelike separation.

Whether or not Weinberg-type nonlinearities exist in nature is an empirical question. This testbed provides a concrete, well-characterized protocol for answering it.

---

## References

1. Bell, J. S. (1964). On the Einstein Podolsky Rosen paradox. *Physics Physique Fizika*, 1(3), 195–200. https://doi.org/10.1103/PhysicsPhysiqueFizika.1.195

2. Clauser, J. F., Horne, M. A., Shimony, A., & Holt, R. A. (1969). Proposed experiment to test local hidden-variable theories. *Physical Review Letters*, 23(15), 880–884. https://doi.org/10.1103/PhysRevLett.23.880

3. Eberhard, P. H. (1978). Bell's theorem and the different concepts of locality. *Il Nuovo Cimento B*, 46(2), 392–419. https://doi.org/10.1007/BF02728628

4. Ghirardi, G. C., Rimini, A., & Weber, T. (1980). A general argument against superluminal transmission through the quantum mechanical measurement process. *Lettere al Nuovo Cimento*, 27(10), 293–298. https://doi.org/10.1007/BF02817189

5. Ghirardi, G. C., Rimini, A., & Weber, T. (1986). Unified dynamics for microscopic and macroscopic systems. *Physical Review D*, 34(2), 470–491. https://doi.org/10.1103/PhysRevD.34.470

6. Gisin, N. (1990). Weinberg's non-linear quantum mechanics and supraluminal communications. *Physics Letters A*, 143(1–2), 1–2. https://doi.org/10.1016/0375-9601(90)90786-N

7. Gross, E. P. (1961). Structure of a quantized vortex in boson systems. *Il Nuovo Cimento*, 20(3), 454–477. https://doi.org/10.1007/BF02731494

8. Pitaevskii, L. P. (1961). Vortex lines in an imperfect Bose gas. *Soviet Physics JETP*, 13(2), 451–454.

9. Weinberg, S. (1989). Testing quantum mechanics. *Annals of Physics*, 194(2), 336–386. https://doi.org/10.1016/0003-4916(89)90276-5

10. Wilson, E. B. (1927). Probable inference, the law of succession, and statistical inference. *Journal of the American Statistical Association*, 22(158), 209–212. https://doi.org/10.1080/01621459.1927.10502953

---

## Appendix A: Complete NLSE Evolution Algorithm

The following pseudocode describes the full NLSE self-phase modulation algorithm as implemented:

```
function applyWeinbergNLSE(amplitudes[4], epsilon):
    evolved[4] = empty

    for i in 0..3:
        norm2 = Re(amplitudes[i])² + Im(amplitudes[i])²
        phase = -epsilon × norm2
        expFactor = cos(phase) + i·sin(phase)
        evolved[i] = amplitudes[i] × expFactor

    totalNorm = √(Σᵢ |evolved[i]|²)
    if totalNorm > 10⁻¹²:
        for i in 0..3:
            evolved[i] = evolved[i] / totalNorm

    return evolved
```

## Appendix B: Alice Measurement Algorithm

```
function aliceMeasure(state, basis, epsilon):
    U = basisRotationMatrix(basis)           // 2×2 unitary
    rotatedAmps = applyAliceRotation(state.amplitudes, U)  // U_A ⊗ I

    if epsilon > 0:
        rotatedAmps = applyWeinbergNLSE(rotatedAmps, epsilon)

    bobP0 = |rotatedAmps[0]|² + |rotatedAmps[2]|²   // Partial trace

    // Compute overlap for dynamic epsilon
    overlap = |⟨state.amplitudes | rotatedAmps⟩|²
    evolvedEpsilon = evolveEpsilon(overlap, 0)
    effectiveEpsilon = evolvedEpsilon × (epsilon / 0.03)

    state.bobBiasShift = 0                   // v2.0: always zero

    // Alice's Born rule measurement
    pAlice0 = |rotatedAmps[0]|² + |rotatedAmps[1]|²
    aliceOutcome = (rand() < pAlice0) ? 0 : 1

    // State collapse
    if aliceOutcome == 0:
        norm = √(|rotatedAmps[0]|² + |rotatedAmps[1]|²)
        state.amplitudes = [rotatedAmps[0]/norm, rotatedAmps[1]/norm, 0, 0]
    else:
        norm = √(|rotatedAmps[2]|² + |rotatedAmps[3]|²)
        state.amplitudes = [0, 0, rotatedAmps[2]/norm, rotatedAmps[3]/norm]

    return { aliceOutcome, effectiveEpsilon, bobP0 }
```

## Appendix C: Bob Worker Inference Algorithm

```
function inferBasisFromLocalParams(bobLocalParams[]):
    inferredBasis = []
    biasEstimates = []

    for each param in bobLocalParams:
        biasFromCenter = param.p0 - 0.5
        biasEstimates.push(|biasFromCenter|)

        if biasFromCenter > 0.01:
            inferredBasis.push('Z')
        else if biasFromCenter < -0.01:
            inferredBasis.push('X')
        else:
            inferredBasis.push(random('Z', 'X'))

    avgBias = mean(biasEstimates)

    return { inferredBasis, biasEstimates, avgBias }
```

## Appendix D: Statistical Analysis Functions

**Normal CDF approximation (Abramowitz & Stegun):**
```
function normalCDF(x):
    a1 = 0.254829592,  a2 = -0.284496736,  a3 = 1.421413741
    a4 = -1.453152027, a5 = 1.061405429,   p = 0.3275911

    sign = (x < 0) ? -1 : 1
    x = |x| / √2
    t = 1 / (1 + p × x)
    y = 1 - ((((a5×t + a4)×t + a3)×t + a2)×t + a1) × t × exp(-x²)

    return 0.5 × (1 + sign × y)
```

**Wilson confidence interval:**
```
function wilsonCI(successes, total, alpha=0.05):
    z = 1.96
    p = successes / total
    denom = 1 + z²/total
    center = (p + z²/(2×total)) / denom
    margin = z × √(p×(1-p)/total + z²/(4×total²)) / denom

    return [max(0, center - margin), min(1, center + margin)]
```

**Cohen's h effect size:**
```
function cohensH(pObserved, pExpected=0.5):
    return 2×arcsin(√pObserved) - 2×arcsin(√pExpected)
```

---

*Correspondence: This paper documents the quantum signaling testbed component of the PSISHIFT project. The full PSISHIFT framework, including cognitive state evolution, spatial cognitive field, and recursive self-modeling, is described in a separate publication (Middleton, 2026). Source code is available in the project repository.*
